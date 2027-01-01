import { useEffect, useState } from 'react';
import { useStore } from '../store.jsx';
import { rpc } from '../supabase.js';
import { RARITY } from '../config.js';
import { useLogo } from '../images.js';
import Opening from './Opening.jsx';
import PackArt from '../components/PackArt.jsx';
import Sheet from '../components/Sheet.jsx';
import { Card, Gem } from '../components/Card.jsx';
import { IconBell, IconGift } from '../components/Icons.jsx';
import { pushState, enablePush } from '../push.js';
import { unlockAudio } from '../sound.js';

function nextMonday(startIso) {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const start = startIso ? new Date(startIso) : null;
  if (start && start > now) {
    return start.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short' }) + ' 8:00';
  }
  // cherche le prochain lundi 8:00 heure de Paris (pas de 1 h sur 8 jours)
  for (let h = 1; h <= 24 * 8; h++) {
    const d = new Date(Math.floor(now.getTime() / 3600000) * 3600000 + h * 3600000);
    const parts = fmt.formatToParts(d);
    const wd = parts.find((p) => p.type === 'weekday')?.value;
    const hr = parts.find((p) => p.type === 'hour')?.value;
    if (wd && wd.startsWith('lun') && hr === '08') {
      const diff = d - now;
      if (diff < 24 * 3600000) {
        const hh = Math.floor(diff / 3600000), mm = Math.floor((diff % 3600000) / 60000);
        return `dans ${hh} h ${String(mm).padStart(2, '0')}`;
      }
      return 'lun. 8:00';
    }
  }
  return 'lundi 8:00';
}

export default function Packs({ openEvents }) {
  const st = useStore();
  const { data, myPacks, other, load, notify, famByName, mine, cardById } = st;
  const logo = useLogo(data.settings.logo_path);
  const [opening, setOpening] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [push, setPush] = useState('unknown');
  const [openedIds, setOpenedIds] = useState([]);
  useEffect(() => { pushState().then(setPush); }, []);

  const standard = myPacks.filter((p) => p.kind === 'standard');
  const special = myPacks.filter((p) => p.kind !== 'standard');
  const unread = data.events.filter((e) => !e.read);
  const gift = unread.find((e) => e.kind === 'maj') || unread.find((e) => e.kind === 'cadeau');
  const fusible = Object.values(mine).filter((r) => r.qty >= 10 && cardById[r.card_id]);

  async function open(pack) {
    if (!pack || busy) return;
    unlockAudio();
    setBusy(true);
    try {
      const results = await st.openPack(pack);
      setOpenedIds((ids) => [...ids, pack.id]);
      setOpening({ pack, results });
    } catch (e) {
      notify(e.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  function closeOpening() { setOpening(null); setOpenedIds([]); load(); }
  const remaining = myPacks.filter((p) => !openedIds.includes(p.id));
  const nextPack = remaining.find((p) => p.kind === 'standard') || remaining[0];

  return (
    <div className="screen" style={{ display: 'flex', flexDirection: 'column', background: 'radial-gradient(circle at 50% 38%, #2B4257 0%, #1E2F3F 60%)' }}>
      <div className="row">
        <span className="spacer" />
        <button aria-label="Notifications" onClick={openEvents} style={{ position: 'relative', width: 44, height: 44, border: 'none', background: 'none', color: 'var(--light)' }}>
          <IconBell />
          {unread.length > 0 && <span style={{ position: 'absolute', top: 6, right: 6, width: 10, height: 10, borderRadius: 5, background: '#F2C230' }} />}
        </button>
      </div>
      <div className="center">
        <h1 style={{ fontSize: 34, fontWeight: 800 }}>Ouvrir un paquet</h1>
        <p className="sub" style={{ marginTop: 6, fontSize: 15 }}>Découvrez 5 nouvelles cartes</p>
      </div>

      {gift && (
        <button className="banner" style={{ marginTop: 16, border: 'none', color: 'var(--cream)', textAlign: 'left' }} onClick={openEvents}>
          <IconGift />
          <div style={{ flex: 1, lineHeight: 1.3 }}><strong>{gift.title}</strong>{gift.body && <><br /><span style={{ opacity: .9 }}>{gift.kind === 'maj' ? gift.body : `« ${gift.body} »`}</span></>}</div>
        </button>
      )}

      {push === 'default' && (
        <div className="panel row" style={{ marginTop: 12 }}>
          <span style={{ flex: 1, fontSize: 14 }}>Activez les notifications pour savoir quand un paquet arrive.</span>
          <button className="btn small" onClick={async () => { try { await enablePush(); setPush('granted'); notify('Notifications activées'); } catch (e) { notify(e.message, 'err'); setPush(await pushState()); } }}>Activer</button>
        </div>
      )}

      <div style={{ flex: 1, minHeight: 320, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
        <div className="halo" />
        <button className="floaty" onClick={() => open(standard[0] || special[0])} disabled={!myPacks.length || busy}
          style={{ background: 'none', border: 'none', padding: 0, opacity: myPacks.length ? 1 : 0.4 }} aria-label="Ouvrir un paquet">
          <div className="pk-3d"><PackArt logo={logo} name={st.appName} /></div>
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        <button className="btn big" disabled={!myPacks.length || busy} onClick={() => open(standard[0] || special[0])}>
          {busy ? 'Ouverture…' : 'Ouvrir'}
        </button>
        {special.length > 0 && (
          <div className="chips" style={{ maxWidth: '100%' }}>
            {special.map((p) => (
              <button key={p.id} className="chip row" style={{ gap: 6 }} onClick={() => open(p)}>
                <Gem rarity={p.kind} style={{ width: 18, height: 20 }} /> Paquet {RARITY[p.kind].label.toLowerCase()}
              </button>
            ))}
          </div>
        )}
        <div className="row">
          <div className="stat"><b>{myPacks.length}</b><span>{myPacks.length > 1 ? 'paquets disponibles' : 'paquet disponible'}</span></div>
          <div className="stat"><b>{nextMonday(data.settings.weekly_start)}</b><span>prochain paquet</span></div>
        </div>
        <div className="row">
          <button className="btn ghost small" style={{ height: 44 }} onClick={() => setSheet('gift')}>Offrir des paquets</button>
          <button className="btn ghost small" style={{ height: 44 }} onClick={() => setSheet('fuse')}>Fusionner{fusible.length ? ` (${fusible.length})` : ''}</button>
        </div>
      </div>

      {sheet === 'gift' && <GiftSheet onClose={() => setSheet(null)} />}
      {sheet === 'fuse' && <FuseSheet onClose={() => setSheet(null)} onOpen={(p) => { setSheet(null); open(p); }} />}
      {opening && (
        <Opening key={opening.pack.id} results={opening.results} pack={opening.pack} onClose={closeOpening}
          onNext={nextPack ? () => open(nextPack) : null}
          nextLabel={nextPack ? `Ouvrir le suivant (${remaining.length})` : null} />
      )}
    </div>
  );
}

function GiftSheet({ onClose }) {
  const { other, myPacks, notify, load } = useStore();
  const [mode, setMode] = useState('unlock');
  const [n, setN] = useState(1);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  if (!other) {
    return <Sheet title="Offrir des paquets" onClose={onClose}><p className="empty">L'autre joueur ne s'est pas encore connecté à l'application.</p></Sheet>;
  }
  async function send() {
    setBusy(true);
    try {
      if (mode === 'unlock') {
        await rpc('gift_packs', { to_player: other.id, n, msg });
        notify(`${n} ${n > 1 ? 'paquets offerts' : 'paquet offert'} à ${other.display_name} !`);
      } else {
        const own = [...myPacks].reverse().slice(0, n);
        for (const p of own) await rpc('give_pack', { pack_id: p.id, to_player: other.id, msg });
        notify(`${own.length > 1 ? own.length + ' paquets donnés' : 'Paquet donné'} à ${other.display_name}`);
      }
      load();
      onClose();
    } catch (e) { notify(e.message, 'err'); } finally { setBusy(false); }
  }
  const max = mode === 'unlock' ? 50 : myPacks.length;
  return (
    <Sheet title={`Offrir à ${other.display_name}`} onClose={onClose}>
      <div className="tabs">
        <button className={mode === 'unlock' ? 'on' : ''} onClick={() => { setMode('unlock'); setN(1); }}>Débloquer des paquets</button>
        <button className={mode === 'give' ? 'on' : ''} onClick={() => { setMode('give'); setN(1); }}>Donner les miens</button>
      </div>
      <p className="sub">{mode === 'unlock'
        ? `Crée de nouveaux paquets pour ${other.display_name}. Vous gardez les vôtres.`
        : `Vous donnez des paquets que vous possédez (${myPacks.length} disponibles).`}</p>
      {max > 0 ? (
        <div className="stepper">
          <button onClick={() => setN(Math.max(1, n - 1))} aria-label="Moins">−</button>
          <b>{Math.min(n, max)}</b>
          <button onClick={() => setN(Math.min(max, n + 1))} aria-label="Plus">+</button>
        </div>
      ) : <p className="empty">Vous n'avez aucun paquet à donner.</p>}
      <label className="field">Petit message (facultatif)
        <input value={msg} maxLength={140} onChange={(e) => setMsg(e.target.value)} placeholder="Joyeux Noël !" />
      </label>
      <button className="btn big" disabled={busy || max === 0} onClick={send}>{busy ? 'Envoi…' : mode === 'unlock' ? 'Débloquer' : 'Donner'}</button>
    </Sheet>
  );
}

function FuseSheet({ onClose, onOpen }) {
  const { mine, cardById, famByName, notify, load } = useStore();
  const [can, setCan] = useState({});
  const [busy, setBusy] = useState(false);
  const list = Object.values(mine).filter((r) => r.qty >= 10 && cardById[r.card_id])
    .sort((a, b) => RARITY[cardById[b.card_id].rarity].rank - RARITY[cardById[a.card_id].rarity].rank);
  useEffect(() => {
    const rs = [...new Set(list.map((r) => cardById[r.card_id].rarity))];
    Promise.all(rs.map((r) => rpc('can_fuse', { r }).then((v) => [r, v]).catch(() => [r, false])))
      .then((pairs) => setCan(Object.fromEntries(pairs)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function fuse(cardId) {
    setBusy(true);
    try {
      const packId = await rpc('fuse', { card: cardId });
      await load();
      const rarity = cardById[cardId].rarity;
      notify(`Paquet ${RARITY[rarity].label.toLowerCase()} obtenu !`);
      onOpen({ id: packId, kind: rarity });
    } catch (e) { notify(e.message, 'err'); } finally { setBusy(false); }
  }
  return (
    <Sheet title="Fusionner" onClose={onClose}>
      <p className="sub">10 exemplaires d'une même carte donnent un paquet qui contient une carte de même rareté que vous n'avez pas encore.</p>
      {list.length === 0 && <p className="empty">Aucune carte en 10 exemplaires pour l'instant.</p>}
      {list.map((r) => {
        const c = cardById[r.card_id];
        const ok = can[c.rarity];
        return (
          <div key={r.card_id} className="list-item">
            <Card card={c} width={64} famByName={famByName} />
            <div style={{ flex: 1 }}>
              <b>{c.name}</b>
              <div className="sub">×{r.qty} · {RARITY[c.rarity].label}</div>
              {ok === false && <div className="sub" style={{ color: '#f3a6a6' }}>Vous avez déjà toutes les cartes {RARITY[c.rarity].plural.toLowerCase()}.</div>}
            </div>
            <button className="btn small" disabled={busy || !ok} onClick={() => fuse(r.card_id)}>Fusionner</button>
          </div>
        );
      })}
    </Sheet>
  );
}
