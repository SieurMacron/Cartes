import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store.jsx';
import { RARITY, RARITIES } from '../config.js';
import { Card, FamilyIcon } from '../components/Card.jsx';
import Sheet from '../components/Sheet.jsx';
import { rpc } from '../supabase.js';

const SORTS = { rarete: 'Rareté', nom: 'Nom', date: 'Obtention', qty: 'Quantité' };

export default function Collection() {
  const st = useStore();
  const { activeCards, mine, theirs, other, famByName, data, uid } = st;
  const [who, setWho] = useState('me');
  const [rarity, setRarity] = useState('all');
  const [fam, setFam] = useState('all');
  const [sort, setSort] = useState('rarete');
  const [only, setOnly] = useState('all');
  const [detail, setDetail] = useState(null);
  const [family, setFamily] = useState(null);
  const coll = who === 'me' ? mine : theirs;
  // Les badges « Nouveau » restent visibles pendant cette visite, puis disparaissent.
  const newAtOpen = useRef(new Set(Object.values(mine).filter((r) => r.is_new && r.qty > 0).map((r) => r.card_id)));
  useEffect(() => {
    const ids = [...newAtOpen.current];
    if (!ids.length) return;
    const t = setTimeout(() => rpc('mark_seen', { card_ids: ids }).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, []);

  const stats = st.stats(who === 'me' ? uid : other?.id);
  const width = Math.min(116, Math.floor((window.innerWidth - 36 - 20) / 3));

  const list = useMemo(() => {
    let l = activeCards.filter((c) => (rarity === 'all' || c.rarity === rarity) && (fam === 'all' || (c.families || []).includes(fam)));
    const owned = (c) => (coll[c.id]?.qty || 0) > 0;
    if (only === 'have') l = l.filter(owned);
    if (only === 'missing') l = l.filter((c) => !owned(c));
    const cmp = {
      rarete: (a, b) => RARITY[b.rarity].rank - RARITY[a.rarity].rank || a.name.localeCompare(b.name, 'fr'),
      nom: (a, b) => a.name.localeCompare(b.name, 'fr'),
      date: (a, b) => (coll[b.id]?.first_at || '').localeCompare(coll[a.id]?.first_at || ''),
      qty: (a, b) => (coll[b.id]?.qty || 0) - (coll[a.id]?.qty || 0),
    }[sort];
    return [...l].sort((a, b) => (owned(b) - owned(a)) || cmp(a, b));
  }, [activeCards, coll, rarity, fam, sort, only]);

  // Seules les familles réellement utilisées par des cartes du jeu sont proposées.
  const famNames = Object.keys(stats.fam).sort((a, b) => a.localeCompare(b, 'fr'));
  const famStats = fam !== 'all' ? stats.fam[fam] : null;
  useEffect(() => { if (fam !== 'all' && !stats.fam[fam]) setFam('all'); }, [fam, stats.fam]);
  const pct = stats.count ? Math.round((stats.distinct / stats.count) * 100) : 0;

  return (
    <div className="screen" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="row">
        <h1 className="screen-title" style={{ flex: 1 }}>Collection</h1>
        {other && (
          <div className="tabs">
            <button className={who === 'me' ? 'on' : ''} onClick={() => setWho('me')}>La mienne</button>
            <button className={who === 'other' ? 'on' : ''} onClick={() => setWho('other')}>{other.display_name}</button>
          </div>
        )}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div className="row sub" style={{ justifyContent: 'space-between' }}>
          <span><strong style={{ color: 'var(--cream)' }}>{stats.distinct}</strong> / {stats.count} cartes</span><span>{pct} %</span>
        </div>
        <div className="bar"><div style={{ width: pct + '%' }} /></div>
        {famStats && <div className="sub">Famille {fam} : {famStats.have} / {famStats.total}{famStats.have === famStats.total ? ' · complète !' : ''}</div>}
      </div>
      {famNames.length > 0 && (
        <div className="fam-tiles">
          {famNames.map((f) => {
            const x = stats.fam[f];
            return (
              <button key={f} className={'fam-tile ' + (x.have === x.total ? 'done' : '')} onClick={() => setFamily(f)}>
                <FamilyIcon family={famByName[f] || { name: f }} />
                <span>{f}</span>
                <span className="sub" style={{ fontSize: 12 }}>{x.have}/{x.total}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="chips">
        <button className={'chip ' + (rarity === 'all' ? 'on' : '')} onClick={() => setRarity('all')}>Toutes</button>
        {RARITIES.map((r) => (
          <button key={r} className={'chip ' + (rarity === r ? 'on' : '')} onClick={() => setRarity(r)}>
            {RARITY[r].plural} <span style={{ opacity: .7 }}>{stats.byRarity[r].have}/{stats.byRarity[r].total}</span>
          </button>
        ))}
      </div>
      <div className="row">
        <select className="select" style={{ flex: 1, minWidth: 0 }} value={fam} onChange={(e) => setFam(e.target.value)} aria-label="Famille">
          <option value="all">Toutes les familles</option>
          {famNames.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
        <select className="select" style={{ width: 120 }} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Tri">
          {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div className="chips">
        {[['all', 'Tout'], ['have', 'Obtenues'], ['missing', 'Manquantes']].map(([k, v]) => (
          <button key={k} className={'chip ' + (only === k ? 'on' : '')} onClick={() => setOnly(k)}>{v}</button>
        ))}
      </div>
      {list.length === 0 && <p className="empty">{activeCards.length === 0 ? 'Aucune carte dans le jeu pour l’instant.' : 'Aucune carte pour ces filtres.'}</p>}
      <div className="grid3" style={{ paddingTop: 8, paddingBottom: 12 }}>
        {list.map((c) => {
          const r = coll[c.id];
          const owned = (r?.qty || 0) > 0;
          return (
            <Card key={c.id} card={c} width={width} owned={owned} count={r?.qty || 0}
              isNew={who === 'me' && newAtOpen.current.has(c.id)} famByName={famByName}
              onClick={owned ? () => setDetail(c) : undefined} />
          );
        })}
      </div>
      {family && <FamilyView name={family} coll={coll} whoName={who === 'me' ? null : other?.display_name}
        onClose={() => setFamily(null)} onOpen={(c) => setDetail(c)} />}
      {detail && <CardDetail card={detail} mineView={who === 'me'} onClose={() => setDetail(null)} />}
    </div>
  );
}

export function CardDetail({ card, mineView, onClose }) {
  const { mine, theirs, famByName, other, notify, load } = useStore();
  const [giving, setGiving] = useState(false);
  const [n, setN] = useState(1);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const qty = (mineView ? mine : theirs)[card.id]?.qty || 0;
  const myQty = mine[card.id]?.qty || 0;
  const w = Math.round(Math.min(280, window.innerWidth - 80, (window.innerHeight * 0.5) / 1.5));
  async function give() {
    setBusy(true);
    try {
      await rpc('give_card', { to_player: other.id, card: card.id, n, msg });
      notify(`Carte donnée à ${other.display_name}`);
      load(); onClose();
    } catch (e) { notify(e.message, 'err'); } finally { setBusy(false); }
  }
  return (
    <Sheet title={card.name} onClose={onClose}>
      <div style={{ display: 'flex', justifyContent: 'center', padding: '10px 0' }}>
        <Card card={card} width={w} famByName={famByName} count={qty} />
      </div>
      <p className="sub center">{RARITY[card.rarity].label} · {qty} exemplaire{qty > 1 ? 's' : ''}{!mineView ? ` (vous : ${myQty})` : ''}</p>
      {mineView && other && myQty > 0 && !giving && (
        <button className="btn ghost" onClick={() => setGiving(true)}>Donner à {other.display_name}</button>
      )}
      {mineView && myQty >= 10 && <p className="sub center">Vous pouvez fusionner cette carte depuis l'écran Paquets.</p>}
      {giving && (
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="stepper">
            <button onClick={() => setN(Math.max(1, n - 1))} aria-label="Moins">−</button>
            <b>{n}</b>
            <button onClick={() => setN(Math.min(myQty, n + 1))} aria-label="Plus">+</button>
          </div>
          <label className="field">Message (facultatif)<input value={msg} maxLength={140} onChange={(e) => setMsg(e.target.value)} /></label>
          <button className="btn" disabled={busy} onClick={give}>Donner {n > 1 ? `${n} exemplaires` : 'la carte'}</button>
        </div>
      )}
    </Sheet>
  );
}

function FamilyView({ name, coll, whoName, onClose, onOpen }) {
  const { activeCards, famByName } = useStore();
  const cards = activeCards.filter((c) => (c.families || []).includes(name))
    .sort((a, b) => RARITY[a.rarity].rank - RARITY[b.rarity].rank || a.name.localeCompare(b.name, 'fr'));
  const owned = (c) => (coll[c.id]?.qty || 0) > 0;
  const have = cards.filter(owned).length;
  const width = Math.min(150, Math.floor((window.innerWidth - 36 - 14) / 2));
  return (
    <Sheet title={name} onClose={onClose}>
      <div className="row">
        <FamilyIcon family={famByName[name] || { name }} size={40} />
        <div style={{ flex: 1 }}>
          <b>{have} / {cards.length} cartes{whoName ? ` (${whoName})` : ''}</b>
          <div className="bar" style={{ marginTop: 6 }}><div style={{ width: (cards.length ? have / cards.length * 100 : 0) + '%' }} /></div>
        </div>
      </div>
      {RARITIES.map((r) => {
        const list = cards.filter((c) => c.rarity === r);
        if (!list.length) return null;
        return (
          <div key={r} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <b style={{ color: RARITY[r].text }}>{RARITY[r].plural} · {list.filter(owned).length}/{list.length}</b>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '20px 14px', justifyItems: 'center', paddingBottom: 8 }}>
              {list.map((c) => owned(c)
                ? <Card key={c.id} card={c} width={width} count={coll[c.id].qty} famByName={famByName} onClick={whoName ? undefined : () => onOpen(c)} />
                : <Card key={c.id} card={c} width={width} owned={false} ghost famByName={famByName} />)}
            </div>
          </div>
        );
      })}
    </Sheet>
  );
}
