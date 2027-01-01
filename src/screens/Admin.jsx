import { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { useStore, isDrawable } from '../store.jsx';
import { supabase, rpc } from '../supabase.js';
import { RARITY, RARITIES, BASE } from '../config.js';
import { Card, Photo, FamilyIcon, iconStyle } from '../components/Card.jsx';
import { useImage } from '../images.js';
import Sheet from '../components/Sheet.jsx';

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const RAR = { commune: 'commune', communes: 'commune', rare: 'rare', rares: 'rare', epique: 'epique', epiques: 'epique', legendaire: 'legendaire', legendaires: 'legendaire' };

async function sha(file) {
  const buf = await file.arrayBuffer();
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function resize(file, maxSide, type = 'image/jpeg', quality = 0.85) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('Image illisible : ' + file.name)); i.src = url; });
    const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob(ok, type, quality));
  } finally { URL.revokeObjectURL(url); }
}

async function upload(path, blob, type) {
  const { error } = await supabase.storage.from('images').upload(path, blob, { upsert: true, contentType: type, cacheControl: '31536000' });
  if (error) throw new Error('Envoi impossible (' + path + ') : ' + error.message);
}

const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';

export default function Admin({ onClose }) {
  const [tab, setTab] = useState('import');
  return (
    <div className="overlay" style={{ padding: 0, background: 'var(--navy)' }}>
      {/* En-tête fixe : le titre et les onglets restent toujours visibles. */}
      <div className="admin-head">
        <div className="row">
          <h1 className="screen-title" style={{ flex: 1 }}>Administration</h1>
          <button className="x" onClick={onClose} aria-label="Fermer">×</button>
        </div>
        <div className="tabs admin-tabs">
          {[['import', 'Import'], ['cartes', 'Cartes'], ['familles', 'Familles'], ['reglages', 'Réglages'], ['outils', 'Outils']].map(([k, v]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{v}</button>
          ))}
        </div>
      </div>
      <div className="screen" style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 16 }}>
        {tab === 'import' && <Import />}
        {tab === 'cartes' && <Cards />}
        {tab === 'familles' && <Families />}
        {tab === 'reglages' && <Settings />}
        {tab === 'outils' && <Tools />}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ import
function Import() {
  const { data, load, notify } = useStore();
  const [sheet, setSheet] = useState(null);
  const [photos, setPhotos] = useState({});
  const [progress, setProgress] = useState(null);
  const [report, setReport] = useState(null);

  async function readExcel(file) {
    try {
      const wb = XLSX.read(await file.arrayBuffer());
      const pick = (name) => wb.SheetNames.find((n) => norm(n) === name);
      const cardsName = pick('cartes') || wb.SheetNames.find((n) => norm(n) !== 'familles' && norm(n) !== "mode d'emploi");
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[cardsName], { defval: '' });
      const famRows = pick('familles') ? XLSX.utils.sheet_to_json(wb.Sheets[pick('familles')], { defval: '' }) : [];
      // Garde les retours à la ligne des cellules (Alt+Entrée), en retirant les caractères parasites d'Excel.
      const clean = (v) => String(v).replace(/_x000D_/g, '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim()).join('\n').trim();
      const get = (r, ...keys) => { for (const k of Object.keys(r)) if (keys.includes(norm(k))) return clean(r[k]); return ''; };
      const cards = [], errors = [], seen = new Set();
      rows.forEach((r, i) => {
        const name = get(r, 'nom');
        if (!name) return;
        const line = i + 2;
        const id = get(r, 'id');
        const rarity = RAR[norm(get(r, 'rarete'))];
        const families = [get(r, 'famille 1'), get(r, 'famille 2'), get(r, 'famille 3')].filter(Boolean);
        const photo = get(r, 'photo', 'lien de la photo');
        if (!id) errors.push(`Ligne ${line} : ID manquant`);
        else if (seen.has(id)) errors.push(`Ligne ${line} : ID ${id} en double`);
        if (!rarity) errors.push(`Ligne ${line} (${name}) : rareté invalide « ${get(r, 'rarete')} »`);
        if (!families.length) errors.push(`Ligne ${line} (${name}) : Famille 1 manquante`);
        seen.add(id);
        cards.push({ id, name, description: get(r, 'description'), rarity, families: [...new Set(families)], photo, line });
      });
      const fams = famRows.map((r) => ({ name: get(r, 'famille'), icon: get(r, 'icone') })).filter((f) => f.name);
      for (const c of cards) for (const f of c.families) if (!fams.find((x) => x.name === f)) fams.push({ name: f, icon: '' });
      setSheet({ file: file.name, cards, fams, errors });
      setReport(null);
    } catch (e) {
      notify('Lecture du tableur impossible : ' + e.message, 'err');
    }
  }

  function addPhotos(files) {
    const m = { ...photos };
    for (const f of files) m[norm(f.name)] = f;
    setPhotos(m);
  }

  const plan = useMemo(() => {
    if (!sheet) return null;
    const existing = Object.fromEntries(data.cards.map((c) => [c.id, c]));
    const nouveaux = sheet.cards.filter((c) => !existing[c.id]);
    const modifies = sheet.cards.filter((c) => existing[c.id] && (
      existing[c.id].name !== c.name || existing[c.id].description !== c.description || existing[c.id].rarity !== c.rarity
      || (existing[c.id].families || []).join('|') !== c.families.join('|') || !existing[c.id].active));
    const sansPhoto = sheet.cards.filter((c) => !c.photo || !photos[norm(c.photo)]);
    const rank = { commune: 1, rare: 2, epique: 3, legendaire: 4 };
    const montees = sheet.cards.filter((c) => existing[c.id] && rank[c.rarity] > rank[existing[c.id].rarity]);
    const manquantes = sansPhoto.filter((c) => !existing[c.id]?.photo_path);
    const absentes = data.cards.filter((c) => c.active && !sheet.cards.find((x) => x.id === c.id));
    const iconsMissing = sheet.fams.filter((f) => f.icon && !photos[norm(f.icon)] && !data.families.find((x) => x.name === f.name)?.icon_path);
    const keep = new Set(sheet.fams.map((f) => f.name));
    for (const c of absentes) (c.families || []).forEach((f) => keep.add(f));
    const famRemoved = data.families.filter((f) => !keep.has(f.name)).map((f) => f.name);
    return { nouveaux, modifies, manquantes, absentes, iconsMissing, famRemoved, montees, existing };
  }, [sheet, photos, data.cards]);

  async function run() {
    if (!sheet || sheet.errors.length) return;
    const tasks = sheet.cards.length + sheet.fams.length;
    let done = 0;
    const step = (label) => setProgress({ done: ++done, total: tasks, label });
    setProgress({ done: 0, total: tasks, label: 'Préparation…' });
    try {
      // familles
      const famRows = [];
      for (const f of sheet.fams) {
        const prev = data.families.find((x) => x.name === f.name);
        let icon_path = prev?.icon_path || null;
        const file = f.icon && photos[norm(f.icon)];
        if (file) {
          const path = `familles/${slug(f.name)}-${await sha(file)}.png`;
          if (path !== icon_path) { await upload(path, await resize(file, 400, 'image/png'), 'image/png'); icon_path = path; }
        }
        famRows.push({ name: f.name, icon_path, updated_at: new Date().toISOString() });
        step('Famille ' + f.name);
      }
      const { error: fe } = await supabase.from('families').upsert(famRows);
      if (fe) throw fe;
      // Les familles qui ne sont plus dans le tableur (ni utilisées par une carte conservée) sont supprimées.
      const keep = new Set(famRows.map((f) => f.name));
      for (const c of data.cards) if (!sheet.cards.find((x) => x.id === c.id)) (c.families || []).forEach((f) => keep.add(f));
      const removed = data.families.filter((f) => !keep.has(f.name)).map((f) => f.name);
      if (removed.length) {
        const { error: de } = await supabase.from('families').delete().in('name', removed);
        if (de) throw de;
      }
      // cartes
      const rows = [];
      for (const c of sheet.cards) {
        const prev = plan.existing[c.id];
        let photo_path = prev?.photo_path || null;
        const file = c.photo && photos[norm(c.photo)];
        if (file) {
          const path = `cartes/${slug(c.id)}-${await sha(file)}.jpg`;
          if (path !== photo_path) { await upload(path, await resize(file, 1100), 'image/jpeg'); photo_path = path; }
        }
        rows.push({ id: c.id, name: c.name, description: c.description, rarity: c.rarity, families: c.families, photo_path });
        step('Carte ' + c.name);
      }
      // Le serveur enregistre les cartes, retire des collections celles qui montent en rareté
      // et envoie aux joueurs la notification de mise à jour.
      const res = await rpc('admin_import_cards', { rows });
      setReport(`Import terminé : ${res.added} carte(s) ajoutée(s) au jeu, ${res.changed} changement(s) de rareté ou de famille, ${res.upgraded} carte(s) montée(s) en rareté${plan.famRemoved.length ? `, familles supprimées : ${plan.famRemoved.join(', ')}` : ''}. ${res.notified ? 'Les joueurs ont été notifiés.' : 'Aucun changement à notifier.'}`);
      setSheet(null); setPhotos({});
      await load();
    } catch (e) {
      notify(e.message || String(e), 'err');
    } finally {
      setProgress(null);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <b>1. Le tableur</b>
        <span className="sub">Ajoutez des lignes dans le tableur, puis importez-le ici. Les collections ne sont jamais effacées.</span>
        <label className="btn ghost small" style={{ alignSelf: 'flex-start' }}>
          Choisir le fichier Excel
          <input type="file" accept=".xlsx,.xls" hidden onChange={(e) => e.target.files[0] && readExcel(e.target.files[0])} />
        </label>
        {sheet && <span className="sub">{sheet.file} : {sheet.cards.length} cartes, {sheet.fams.length} familles</span>}
        <a className="sub" href={BASE + 'Cartes-modele.xlsx'} download style={{ color: 'var(--light)' }}>Télécharger le modèle vide</a>
      </div>

      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <b>2. Les photos et icônes</b>
        <span className="sub">Sélectionnez toutes les images du dossier (vous pouvez en ajouter en plusieurs fois). {Object.keys(photos).length} image(s) choisie(s).</span>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label className="btn ghost small">Choisir des images
            <input type="file" accept="image/*" multiple hidden onChange={(e) => addPhotos(e.target.files)} />
          </label>
          <label className="btn ghost small">Choisir un dossier
            <input type="file" multiple hidden webkitdirectory="" onChange={(e) => addPhotos([...e.target.files].filter((f) => f.type.startsWith('image/')))} />
          </label>
        </div>
      </div>

      {sheet && plan && (
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <b>3. Vérification</b>
          {sheet.errors.length > 0 && (
            <div className="error" style={{ fontSize: 14 }}>
              <b>À corriger dans le tableur :</b>
              <ul style={{ margin: '4px 0', paddingLeft: 18 }}>{sheet.errors.slice(0, 30).map((e) => <li key={e}>{e}</li>)}</ul>
            </div>
          )}
          <span>{plan.nouveaux.length} nouvelle(s) carte(s), {plan.modifies.length} modifiée(s)</span>
          {plan.montees.length > 0 && <span className="sub" style={{ color: '#f3a6a6' }}>Rareté supérieure pour : {plan.montees.map((c) => c.name).join(', ')}. Ces cartes seront retirées des collections des joueurs.</span>}
          {plan.manquantes.length > 0 && <span className="sub" style={{ color: '#F2C230' }}>Photo introuvable pour : {plan.manquantes.map((c) => c.name).join(', ')} (ces cartes ne sortiront pas des paquets tant qu'elles n'ont pas de photo)</span>}
          {plan.iconsMissing.length > 0 && <span className="sub" style={{ color: '#F2C230' }}>Icône introuvable pour : {plan.iconsMissing.map((f) => f.name).join(', ')}</span>}
          {plan.famRemoved.length > 0 && <span className="sub">Familles qui seront supprimées : {plan.famRemoved.join(', ')}</span>}
          {plan.absentes.length > 0 && <span className="sub">{plan.absentes.length} carte(s) déjà dans le jeu ne sont pas dans ce tableur : elles sont conservées.</span>}
          <button className="btn" disabled={!!progress || sheet.errors.length > 0} onClick={run}>Importer</button>
        </div>
      )}
      {progress && (
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="sub">{progress.label}</span>
          <div className="bar"><div style={{ width: (progress.done / Math.max(1, progress.total)) * 100 + '%' }} /></div>
          <span className="sub">Ne fermez pas l'application pendant l'import.</span>
        </div>
      )}
      {report && <div className="panel">{report} Vous pouvez ajuster le cadrage des photos dans l'onglet Cartes.</div>}
    </div>
  );
}

// ------------------------------------------------------------------ cartes & cadrage
function Cards() {
  const { data, famByName } = useStore();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const list = data.cards.filter((c) => !q || norm(c.name).includes(norm(q)) || norm(c.id).includes(norm(q)));
  const w = Math.min(108, Math.floor((window.innerWidth - 56) / 3));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <input className="select" placeholder="Rechercher" value={q} onChange={(e) => setQ(e.target.value)} />
      <span className="sub">{data.cards.length} cartes, dont {data.cards.filter(isDrawable).length} dans les paquets. Les cartes sans photo ou sans famille sont grisées : elles ne sortent pas des paquets. Touchez une carte pour ajuster sa photo.</span>
      <div className="grid3">
        {list.map((c) => (
          <div key={c.id} style={{ opacity: isDrawable(c) ? 1 : 0.4, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <Card card={c} width={w} famByName={famByName} onClick={() => setEdit(c)} />
            <span className="sub" style={{ fontSize: 11, textAlign: 'center' }}>{c.id}{!c.active ? ' · retirée' : !c.photo_path ? ' · sans photo' : !(c.families || []).length ? ' · sans famille' : ''}</span>
          </div>
        ))}
      </div>
      {edit && <CropEditor card={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function CropEditor({ card, onClose }) {
  const { famByName, load, notify } = useStore();
  const [crop, setCrop] = useState({ x: 50, y: 50, zoom: 1, ...(card.crop || {}) });
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  const drag = useRef(null);
  const onDown = (e) => { drag.current = { x: e.clientX, y: e.clientY, c: crop }; e.currentTarget.setPointerCapture(e.pointerId); };
  const onMove = (e) => {
    if (!drag.current) return;
    const r = box.current.getBoundingClientRect();
    const dx = (e.clientX - drag.current.x) / r.width * 100 / crop.zoom;
    const dy = (e.clientY - drag.current.y) / r.height * 100 / crop.zoom;
    const cl = (v) => Math.max(0, Math.min(100, v));
    setCrop({ ...drag.current.c, x: cl(drag.current.c.x - dx * 1.5), y: cl(drag.current.c.y - dy * 1.5) });
  };
  const onUp = () => { drag.current = null; };

  async function save(extra = {}) {
    setBusy(true);
    const { error } = await supabase.from('cards').update({ crop, updated_at: new Date().toISOString(), ...extra }).eq('id', card.id);
    setBusy(false);
    if (error) return notify(error.message, 'err');
    notify('Enregistré'); load(); onClose();
  }
  async function replacePhoto(file) {
    setBusy(true);
    try {
      const path = `cartes/${slug(card.id)}-${await sha(file)}.jpg`;
      await upload(path, await resize(file, 1100), 'image/jpeg');
      await save({ photo_path: path });
    } catch (e) { notify(e.message, 'err'); setBusy(false); }
  }
  return (
    <Sheet title={card.name} onClose={onClose}>
      <span className="sub">Faites glisser la photo pour la déplacer, utilisez le curseur pour zoomer.</span>
      <div ref={box} className="crop-box" style={{ aspectRatio: '21.54 / 16.04' }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <Photo card={card} crop={crop} />
      </div>
      <label className="field">Zoom
        <input type="range" min="1" max="3" step="0.02" value={crop.zoom} onChange={(e) => setCrop({ ...crop, zoom: Number(e.target.value) })} style={{ height: 30, padding: 0 }} />
      </label>
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <Card card={card} crop={crop} width={180} famByName={famByName} />
      </div>
      <button className="btn" disabled={busy} onClick={() => save()}>Enregistrer le cadrage</button>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn ghost small" onClick={() => setCrop({ x: 50, y: 50, zoom: 1 })}>Recentrer</button>
        <label className="btn ghost small">Changer la photo
          <input type="file" accept="image/*" hidden onChange={(e) => e.target.files[0] && replacePhoto(e.target.files[0])} />
        </label>
        <button className="btn ghost small" disabled={busy} onClick={() => save({ active: !card.active })}>{card.active ? 'Retirer des paquets' : 'Remettre dans les paquets'}</button>
      </div>
      <span className="sub">« Retirer des paquets » : la carte ne sort plus des paquets mais reste dans les collections.</span>
    </Sheet>
  );
}

// ------------------------------------------------------------------ familles
function Families() {
  const { data } = useStore();
  const [edit, setEdit] = useState(null);
  const used = (name) => data.cards.filter((c) => (c.families || []).includes(name)).length;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span className="sub">Touchez une famille pour centrer son icône.</span>
      {data.families.length === 0 && <p className="empty">Aucune famille. Importez votre tableur.</p>}
      {data.families.map((f) => (
        <button key={f.name} className="list-item" style={{ background: 'none', border: 'none', borderBottom: '1px solid #2B4257', color: 'var(--cream)', textAlign: 'left', width: '100%' }} onClick={() => setEdit(f)}>
          <FamilyIcon family={f} size={44} />
          <span style={{ flex: 1 }}><b>{f.name}</b><div className="sub">{used(f.name)} carte(s){f.icon_path ? '' : ' · pas d\u2019icône'}</div></span>
          <span className="sub">Modifier ›</span>
        </button>
      ))}
      {edit && <FamilyEditor family={edit} count={used(edit.name)} onClose={() => setEdit(null)} />}
    </div>
  );
}

function FamilyEditor({ family, count, onClose }) {
  const { load, notify } = useStore();
  const url = useImage(family.icon_path);
  const [crop, setCrop] = useState({ x: 50, y: 50, zoom: 1, ...(family.crop || {}) });
  const [emoji, setEmoji] = useState(family.emoji || '');
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  const drag = useRef(null);
  const onDown = (e) => { drag.current = { x: e.clientX, y: e.clientY, c: crop }; e.currentTarget.setPointerCapture(e.pointerId); };
  const onMove = (e) => {
    if (!drag.current) return;
    const r = box.current.getBoundingClientRect();
    const cl = (v) => Math.max(0, Math.min(100, v));
    const k = 150 / crop.zoom;
    setCrop({ ...drag.current.c, x: cl(drag.current.c.x - (e.clientX - drag.current.x) / r.width * k), y: cl(drag.current.c.y - (e.clientY - drag.current.y) / r.height * k) });
  };
  const onUp = () => { drag.current = null; };
  async function save(extra = {}) {
    setBusy(true);
    const { error } = await supabase.from('families').update({ crop, emoji: emoji.trim() || null, updated_at: new Date().toISOString(), ...extra }).eq('name', family.name);
    setBusy(false);
    if (error) return notify(error.message, 'err');
    notify('Enregistré'); load(); onClose();
  }
  async function replace(file) {
    setBusy(true);
    try {
      const path = `familles/${slug(family.name)}-${await sha(file)}.png`;
      await upload(path, await resize(file, 400, 'image/png'), 'image/png');
      await save({ icon_path: path });
    } catch (e) { notify(e.message, 'err'); setBusy(false); }
  }
  async function remove() {
    if (!confirm(`Supprimer la famille « ${family.name} » ?`)) return;
    const { error } = await supabase.from('families').delete().eq('name', family.name);
    if (error) return notify(error.message, 'err');
    notify('Famille supprimée'); load(); onClose();
  }
  return (
    <Sheet title={family.name} onClose={onClose}>
      <label className="field">Emoji (remplace l'image ; laissez vide pour utiliser l'image)
        <input value={emoji} onChange={(e) => setEmoji(e.target.value)} placeholder="🐑" style={{ fontSize: 24 }} />
      </label>
      {emoji.trim() && <div className="row" style={{ justifyContent: 'center' }}><span className="fam-chip on" style={{ fontSize: 16 }}><FamilyIcon family={{ ...family, emoji }} />{family.name}</span></div>}
      <span className="sub">Image : faites-la glisser pour la centrer dans le rond, utilisez le curseur pour zoomer.</span>
      <div ref={box} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        style={{ width: 220, height: 220, margin: '0 auto', borderRadius: '50%', overflow: 'hidden', background: 'var(--blue)', border: '4px solid var(--brown)', touchAction: 'none', cursor: 'grab', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 80, fontWeight: 800 }}>
        {url ? <img src={url} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none', ...iconStyle(crop) }} /> : family.name.charAt(0).toUpperCase()}
      </div>
      <label className="field">Zoom
        <input type="range" min="1" max="4" step="0.02" value={crop.zoom} onChange={(e) => setCrop({ ...crop, zoom: Number(e.target.value) })} style={{ height: 30, padding: 0 }} />
      </label>
      <div className="row" style={{ justifyContent: 'center' }}>
        <span className="fam-chip on" style={{ fontSize: 16 }}><FamilyIcon family={family} crop={crop} />{family.name}</span>
      </div>
      <button className="btn" disabled={busy} onClick={() => save()}>Enregistrer</button>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn ghost small" onClick={() => setCrop({ x: 50, y: 50, zoom: 1 })}>Recentrer</button>
        <label className="btn ghost small">Changer l'icône
          <input type="file" accept="image/*" hidden onChange={(e) => e.target.files[0] && replace(e.target.files[0])} />
        </label>
        {count === 0 && <button className="btn danger small" onClick={remove}>Supprimer</button>}
      </div>
    </Sheet>
  );
}

// ------------------------------------------------------------------ réglages
function Settings() {
  const { data, load, notify } = useStore();
  const [name, setName] = useState(data.settings.app_name || 'Cartes');
  const [emails, setEmails] = useState(null);
  const [ne, setNe] = useState({ email: '', display_name: '', is_admin: false });
  const [busy, setBusy] = useState(false);

  async function setSetting(key, value) {
    const { error } = await supabase.from('app_settings').upsert({ key, value });
    if (error) throw error;
  }
  async function loadEmails() {
    const { data: rows } = await supabase.from('allowed_emails').select('*').order('created_at');
    setEmails(rows || []);
  }
  useEffect(() => { loadEmails(); }, []);

  async function saveName() {
    try { await setSetting('app_name', name.trim() || 'Cartes'); notify('Nom enregistré'); load(); } catch (e) { notify(e.message, 'err'); }
  }
  async function logo(file) {
    setBusy(true);
    try {
      const path = `app/logo-${await sha(file)}.png`;
      await upload(path, await resize(file, 600, 'image/png'), 'image/png');
      await setSetting('logo_path', path);
      notify('Logo enregistré'); load();
    } catch (e) { notify(e.message, 'err'); } finally { setBusy(false); }
  }
  async function addEmail() {
    const email = ne.email.trim().toLowerCase();
    if (!email.includes('@') || !ne.display_name.trim()) return notify('Adresse et prénom requis', 'err');
    const { error } = await supabase.from('allowed_emails').insert({ ...ne, email, display_name: ne.display_name.trim() });
    if (error) return notify(error.message, 'err');
    setNe({ email: '', display_name: '', is_admin: false }); loadEmails();
    notify('Adresse ajoutée. Pensez à l’ajouter aussi dans les utilisateurs test de Google Cloud.');
  }
  async function delEmail(email) {
    if (!confirm('Retirer ' + email + ' ? (son compte existant n’est pas supprimé)')) return;
    await supabase.from('allowed_emails').delete().eq('email', email); loadEmails();
  }
  async function rename(p, v) {
    const { error } = await supabase.from('players').update({ display_name: v }).eq('id', p.id);
    if (error) notify(error.message, 'err'); else { notify('Prénom modifié'); load(); }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label className="field">Nom du jeu<input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <button className="btn small" onClick={saveName}>Enregistrer le nom</button>
      </div>
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <b>Logo</b>
        <span className="sub">PNG carré à fond transparent de préférence. Il apparaît sur les paquets et au dos des cartes.</span>
        <label className="btn ghost small" style={{ alignSelf: 'flex-start' }}>{busy ? 'Envoi…' : 'Choisir le logo'}
          <input type="file" accept="image/*" hidden onChange={(e) => e.target.files[0] && logo(e.target.files[0])} />
        </label>
      </div>
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <b>Joueurs</b>
        {data.players.map((p) => (
          <div key={p.id} className="row">
            <input className="select" style={{ flex: 1 }} defaultValue={p.display_name} onBlur={(e) => e.target.value.trim() && e.target.value !== p.display_name && rename(p, e.target.value.trim())} />
            <span className="sub" style={{ fontSize: 12 }}>{p.email}</span>
          </div>
        ))}
      </div>
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <b>Adresses autorisées</b>
        <span className="sub">Seules ces adresses Gmail peuvent se connecter.</span>
        {(emails || []).map((e) => (
          <div key={e.email} className="row">
            <span style={{ flex: 1, fontSize: 14 }}>{e.display_name} · {e.email}{e.is_admin ? ' (admin)' : ''}</span>
            {!e.is_admin && <button className="btn ghost small" onClick={() => delEmail(e.email)}>Retirer</button>}
          </div>
        ))}
        <input className="select" placeholder="adresse@gmail.com" type="email" value={ne.email} onChange={(e) => setNe({ ...ne, email: e.target.value })} />
        <input className="select" placeholder="Prénom affiché" value={ne.display_name} onChange={(e) => setNe({ ...ne, display_name: e.target.value })} />
        <button className="btn small" onClick={addEmail}>Ajouter</button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ outils
function Tools() {
  const { data, cardById, load, notify } = useStore();
  const [sim, setSim] = useState(null);
  const [who, setWho] = useState(data.players[0]?.id);
  const [n, setN] = useState(5);
  const [card, setCard] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (fn, msg) => { setBusy(true); try { await fn(); notify(msg); load(); } catch (e) { notify(e.message, 'err'); } finally { setBusy(false); } };
  const player = data.players.find((p) => p.id === who);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <b>Tester les probabilités</b>
        <button className="btn small" disabled={busy} onClick={async () => { setBusy(true); try { setSim(await rpc('admin_simulate', { n: 10000 })); } catch (e) { notify(e.message, 'err'); } setBusy(false); }}>Simuler 10 000 paquets</button>
        {sim && RARITIES.map((r) => {
          const tot = Object.values(sim).reduce((a, b) => a + b, 0);
          return <div key={r} className="row"><span style={{ flex: 1, color: RARITY[r].text }}>{RARITY[r].plural}</span><span>{sim[r]} cartes · {(sim[r] / tot * 100).toFixed(1)} %</span></div>;
        })}
        {sim && <span className="sub">Attendu : communes 73 %, rares 22 %, épiques 4 %, légendaires 1 %.</span>}
      </div>
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <b>Joueur</b>
        <select className="select" value={who} onChange={(e) => setWho(e.target.value)}>
          {data.players.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
        </select>
        <div className="row">
          <input className="select" type="number" min="1" max="100" value={n} onChange={(e) => setN(Number(e.target.value))} style={{ width: 80 }} />
          <button className="btn small" disabled={busy} onClick={() => act(() => rpc('admin_give_packs', { p: who, n }), `${n} paquets ajoutés`)}>Donner des paquets</button>
        </div>
        <div className="row">
          <select className="select" style={{ flex: 1, minWidth: 0 }} value={card} onChange={(e) => setCard(e.target.value)}>
            <option value="">Choisir une carte…</option>
            {data.cards.map((c) => <option key={c.id} value={c.id}>{c.id} · {c.name}</option>)}
          </select>
          <button className="btn small" disabled={busy || !card} onClick={() => act(() => rpc('admin_give_card', { p: who, card, n: 1 }), `« ${cardById[card]?.name} » donnée`)}>Donner</button>
        </div>
        <button className="btn danger small" disabled={busy} onClick={() => {
          const v = prompt(`Tout effacer pour ${player?.display_name} (collection, paquets, échanges) et redonner 3 paquets de bienvenue ? Tapez son prénom pour confirmer.`);
          if (v && v.trim().toLowerCase() === player?.display_name.toLowerCase()) act(() => rpc('admin_reset_player', { p: who }), 'Compte remis à zéro');
        }}>Remettre ce joueur à zéro</button>
      </div>
    </div>
  );
}
