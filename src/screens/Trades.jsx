import { useMemo, useState } from 'react';
import { useStore } from '../store.jsx';
import { rpc } from '../supabase.js';
import { RARITY } from '../config.js';
import { Gem, Photo } from '../components/Card.jsx';
import Sheet from '../components/Sheet.jsx';

const STATUS = { pending: 'En attente', accepted: 'Accepté', refused: 'Refusé', cancelled: 'Annulé', failed: 'Impossible (cartes plus disponibles)' };

function Items({ items }) {
  const { cardById } = useStore();
  if (!items.length) return <span className="sub">rien</span>;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {items.map((it) => {
        const c = cardById[it.card_id];
        return (
          <span key={it.card_id} className="mini">
            <span style={{ position: 'relative', width: 34, height: 34, borderRadius: 8, overflow: 'hidden', flex: 'none' }}><Photo card={c} /></span>
            <Gem rarity={c?.rarity} style={{ width: 16, height: 18 }} />
            {c?.name || it.card_id}{it.qty > 1 ? ` ×${it.qty}` : ''}
          </span>
        );
      })}
    </div>
  );
}

export default function Trades() {
  const { data, uid, other, notify, load } = useStore();
  const [tab, setTab] = useState('recus');
  const [compose, setCompose] = useState(false);
  const [busy, setBusy] = useState(null);
  const name = (id) => data.players.find((p) => p.id === id)?.display_name || '?';
  const list = data.trades.filter((t) => (tab === 'recus' ? t.to_player === uid : t.from_player === uid));

  async function respond(t, accept) {
    setBusy(t.id);
    try {
      const r = await rpc('respond_trade', { trade_id: t.id, accept });
      notify(r === 'accepted' ? 'Échange accepté !' : r === 'refused' ? 'Échange refusé' : r === 'cancelled' ? 'Échange annulé' : 'Échange impossible : les cartes ne sont plus disponibles', r === 'failed' ? 'err' : 'ok');
      load();
    } catch (e) { notify(e.message, 'err'); } finally { setBusy(null); }
  }

  return (
    <div className="screen" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h1 className="screen-title">Échanges</h1>
      <button className="btn" disabled={!other} onClick={() => setCompose(true)}>Proposer un échange ou donner</button>
      {!other && <p className="sub">L'autre joueur ne s'est pas encore connecté.</p>}
      <div className="tabs">
        <button className={tab === 'recus' ? 'on' : ''} onClick={() => setTab('recus')}>Reçus</button>
        <button className={tab === 'envoyes' ? 'on' : ''} onClick={() => setTab('envoyes')}>Envoyés</button>
      </div>
      {list.length === 0 && <p className="empty">Aucun échange.</p>}
      {list.map((t) => (
        <div key={t.id} className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10, opacity: t.status === 'pending' ? 1 : 0.7 }}>
          <div className="row">
            <b style={{ flex: 1 }}>{tab === 'recus' ? `${name(t.from_player)} propose` : `Vous proposez à ${name(t.to_player)}`}</b>
            <span className="sub">{STATUS[t.status]}</span>
          </div>
          <div className="sub">{tab === 'recus' ? 'Vous recevez' : 'Vous donnez'}</div>
          <Items items={t.offer} />
          <div className="sub">{tab === 'recus' ? 'En échange de' : 'Vous demandez'}</div>
          <Items items={t.request} />
          {t.message && <p style={{ fontStyle: 'italic' }}>« {t.message} »</p>}
          {t.status === 'pending' && (
            <div className="row">
              {tab === 'recus' ? (
                <>
                  <button className="btn small" disabled={busy === t.id} onClick={() => respond(t, true)}>Accepter</button>
                  <button className="btn ghost small" disabled={busy === t.id} onClick={() => respond(t, false)}>Refuser</button>
                </>
              ) : (
                <button className="btn ghost small" disabled={busy === t.id} onClick={() => respond(t, false)}>Annuler</button>
              )}
            </div>
          )}
        </div>
      ))}
      {compose && <Composer onClose={() => setCompose(false)} />}
    </div>
  );
}

function Picker({ coll, picked, setPicked, label }) {
  const { cardById } = useStore();
  const [q, setQ] = useState('');
  const rows = useMemo(() => Object.values(coll)
    .filter((r) => r.qty > 0 && cardById[r.card_id])
    .filter((r) => !q || cardById[r.card_id].name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => RARITY[cardById[b.card_id].rarity].rank - RARITY[cardById[a.card_id].rarity].rank
      || cardById[a.card_id].name.localeCompare(cardById[b.card_id].name, 'fr')), [coll, q, cardById]);
  const set = (id, v) => setPicked((p) => { const n = { ...p }; if (v > 0) n[id] = v; else delete n[id]; return n; });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <b>{label}</b>
      <input className="select" placeholder="Rechercher une carte" value={q} onChange={(e) => setQ(e.target.value)} />
      <div style={{ maxHeight: 260, overflowY: 'auto' }}>
        {rows.length === 0 && <p className="empty">Aucune carte.</p>}
        {rows.map((r) => {
          const c = cardById[r.card_id];
          const v = picked[r.card_id] || 0;
          return (
            <div key={r.card_id} className="list-item" style={{ padding: '8px 0' }}>
              <span style={{ position: 'relative', width: 40, height: 40, borderRadius: 8, overflow: 'hidden', flex: 'none' }}><Photo card={c} /></span>
              <Gem rarity={c.rarity} style={{ width: 18, height: 20 }} />
              <span style={{ flex: 1, fontSize: 14 }}>{c.name} <span className="sub">×{r.qty}</span></span>
              <div className="qty-ctl">
                <button onClick={() => set(r.card_id, Math.max(0, v - 1))} aria-label="Moins">−</button>
                <b style={{ minWidth: 18, textAlign: 'center' }}>{v}</b>
                <button onClick={() => set(r.card_id, Math.min(r.qty, v + 1))} aria-label="Plus">+</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Composer({ onClose }) {
  const { mine, theirs, other, notify, load } = useStore();
  const [give, setGive] = useState({});
  const [ask, setAsk] = useState({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const toItems = (o) => Object.entries(o).map(([card_id, qty]) => ({ card_id, qty }));
  const offer = toItems(give), request = toItems(ask);
  const isGift = offer.length > 0 && request.length === 0;

  async function send() {
    setBusy(true);
    try {
      if (isGift) {
        for (const it of offer) await rpc('give_card', { to_player: other.id, card: it.card_id, n: it.qty, msg });
        notify(`Cartes données à ${other.display_name}`);
      } else {
        await rpc('propose_trade', { to_player: other.id, offer, request, msg });
        notify('Proposition envoyée');
      }
      load(); onClose();
    } catch (e) { notify(e.message, 'err'); } finally { setBusy(false); }
  }

  return (
    <Sheet title={`Avec ${other.display_name}`} onClose={onClose}>
      <Picker coll={mine} picked={give} setPicked={setGive} label="Je donne" />
      <Picker coll={theirs} picked={ask} setPicked={setAsk} label={`Je demande à ${other.display_name}`} />
      <label className="field">Message (facultatif)<input value={msg} maxLength={140} onChange={(e) => setMsg(e.target.value)} /></label>
      <p className="sub">{isGift ? 'Vous ne demandez rien : les cartes seront données directement.' : 'L’échange se fera quand l’autre l’acceptera.'}</p>
      <button className="btn big" disabled={busy || (!offer.length && !request.length)} onClick={send}>
        {isGift ? 'Donner' : 'Envoyer la proposition'}
      </button>
    </Sheet>
  );
}
