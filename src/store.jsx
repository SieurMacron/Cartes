import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase, rpc } from './supabase.js';
import { prefetch } from './images.js';
import { RARITY } from './config.js';

export const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

const SNAP = 'snapshot-v1';
const PENDING = 'pending-opens-v1';

// Paquets ouverts hors connexion, en attente de validation par le serveur.
const readPending = () => { try { return JSON.parse(localStorage.getItem(PENDING) || '[]'); } catch { return []; } };
const writePending = (l) => { try { localStorage.setItem(PENDING, JSON.stringify(l)); } catch { /* ignore */ } };
const isNetworkError = (e) => !navigator.onLine || /connexion internet|fetch|network|load failed/i.test(e?.message || '');

async function flushPending() {
  const list = readPending();
  if (!list.length) return;
  const rest = [];
  for (let i = 0; i < list.length; i++) {
    try {
      await rpc('open_pack', { pack_id: list[i] });
    } catch (e) {
      if (isNetworkError(e)) { rest.push(...list.slice(i)); break; }
      // paquet déjà validé ou introuvable : rien à refaire
    }
  }
  writePending(rest);
}

function readSnap(uid) {
  try {
    const s = JSON.parse(localStorage.getItem(SNAP) || 'null');
    return s && s.uid === uid ? s.data : null;
  } catch { return null; }
}

export function StoreProvider({ session, children }) {
  const uid = session.user.id;
  const [data, setData] = useState(() => readSnap(uid));
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const loading = useRef(false);
  const again = useRef(false);

  const load = useCallback(async () => {
    if (loading.current) { again.current = true; return; }
    loading.current = true;
    try {
      await flushPending();
      await rpc('claim_weekly').catch(() => 0);
      await rpc('preroll_packs').catch(() => 0);
      const q = (t, sel = '*') => supabase.from(t).select(sel);
      const [players, settings, cards, families, collection, packs, trades, events] = await Promise.all([
        q('players'), q('app_settings'), q('cards').order('id'), q('families').order('name'),
        q('collection'), q('packs').is('opened_at', null).order('created_at'),
        q('trades').order('created_at', { ascending: false }).limit(100),
        q('events').order('created_at', { ascending: false }).limit(60),
      ]);
      for (const r of [players, settings, cards, families, collection, packs, trades, events]) if (r.error) throw r.error;
      const me = players.data.find((p) => p.id === uid);
      if (!me) throw new Error('Votre compte n’est pas autorisé.');
      const next = {
        me,
        players: players.data,
        settings: Object.fromEntries(settings.data.map((s) => [s.key, s.value])),
        cards: cards.data,
        families: families.data,
        collection: collection.data,
        packs: packs.data,
        trades: trades.data,
        events: events.data,
        loadedAt: Date.now(),
      };
      setData(next);
      setError(null);
      try { localStorage.setItem(SNAP, JSON.stringify({ uid, data: next })); } catch { /* plein */ }
      const owned = new Set(collection.data.filter((c) => c.qty > 0).map((c) => c.card_id));
      // photos des cartes déjà possédées et de celles des paquets à ouvrir (pour l'ouverture hors connexion)
      for (const pk of packs.data) if (pk.owner === uid) (pk.contents || []).forEach((id) => owned.add(id));
      prefetch([
        ...cards.data.filter((c) => owned.has(c.id)).map((c) => c.photo_path),
        ...families.data.map((f) => f.icon_path),
        next.settings.logo_path,
      ]);
      const unread = events.data.filter((e) => !e.read).length;
      try { navigator.setAppBadge && (unread ? navigator.setAppBadge(unread) : navigator.clearAppBadge()); } catch { /* ignore */ }
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      loading.current = false;
      if (again.current) { again.current = false; load(); }
    }
  }, [uid]);

  useEffect(() => {
    load();
    let t = null;
    const soon = () => { clearTimeout(t); t = setTimeout(load, 400); };
    const ch = supabase.channel('jeu')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'packs' }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trades' }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'collection' }, soon)
      .subscribe();
    const vis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('online', load);
    return () => {
      supabase.removeChannel(ch);
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('online', load);
    };
  }, [load]);

  // Ouvre un paquet : en ligne via le serveur ; hors connexion avec le contenu tiré à l'avance.
  const openPack = useCallback(async (pack) => {
    if (navigator.onLine) {
      try {
        return await rpc('open_pack', { pack_id: pack.id });
      } catch (e) {
        if (!isNetworkError(e)) throw e;
      }
    }
    const cur = data;
    const pk = cur?.packs.find((p) => p.id === pack.id) || pack;
    if (!pk.contents || !pk.contents.length) {
      throw new Error('Pas de connexion : ce paquet doit d\u2019abord être préparé en ligne (ouvrez l\u2019application une fois connecté).');
    }
    const coll = cur.collection.map((r) => ({ ...r }));
    const results = pk.contents.map((id) => {
      let row = coll.find((r) => r.player === uid && r.card_id === id);
      const first = !row || row.qty === 0;
      if (!row) { row = { player: uid, card_id: id, qty: 0, first_at: new Date().toISOString(), is_new: true }; coll.push(row); }
      row.qty += 1;
      if (first) row.is_new = true;
      return { id, first };
    });
    const next = { ...cur, collection: coll, packs: cur.packs.filter((p) => p.id !== pk.id) };
    setData(next);
    try { localStorage.setItem(SNAP, JSON.stringify({ uid, data: next })); } catch { /* plein */ }
    writePending([...readPending(), pk.id]);
    return results;
  }, [data, uid]);

  const value = useMemo(() => {
    if (!data) return { data: null, error, load, toast, setToast };
    const other = data.players.find((p) => p.id !== uid) || null;
    const cardById = Object.fromEntries(data.cards.map((c) => [c.id, c]));
    const famByName = Object.fromEntries(data.families.map((f) => [f.name, f]));
    const collOf = (pid) => {
      const m = {};
      for (const r of data.collection) if (r.player === pid) m[r.card_id] = r;
      return m;
    };
    const mine = collOf(uid);
    const theirs = other ? collOf(other.id) : {};
    const myPacks = data.packs.filter((p) => p.owner === uid);
    const otherPacks = other ? data.packs.filter((p) => p.owner === other.id).length : 0;
    // Cartes du jeu : seules les cartes complètes (photo + famille) peuvent être obtenues et comptent dans les collections.
    const activeCards = data.cards.filter(isDrawable);
    return {
      data, error, load, toast, setToast, uid, other, cardById, famByName, mine, theirs, collOf,
      myPacks, otherPacks, activeCards,
      appName: (data.settings.app_name || 'Cartes'),
      isAdmin: data.me.is_admin,
      stats: (pid) => computeStats(activeCards, collOf(pid), data.settings.points),
      notify: (msg, kind = 'ok') => setToast({ msg, kind, at: Date.now() }),
      openPack,
      pendingOpens: readPending().length,
    };
  }, [data, error, load, toast, uid, openPack]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const isDrawable = (c) => c.active && !!c.photo_path && (c.families || []).length > 0;

export function computeStats(cards, coll, points) {
  const pts = points || { commune: 1, rare: 3, epique: 10, legendaire: 25 };
  let score = 0, distinct = 0, total = 0;
  const byRarity = {};
  for (const r of Object.keys(RARITY)) byRarity[r] = { have: 0, total: 0 };
  const fam = {};
  for (const c of cards) {
    const owned = (coll[c.id]?.qty || 0) > 0;
    byRarity[c.rarity].total++;
    if (owned) {
      byRarity[c.rarity].have++;
      distinct++;
      score += pts[c.rarity] || 0;
      total += coll[c.id].qty;
    }
    for (const f of c.families || []) {
      fam[f] = fam[f] || { have: 0, total: 0 };
      fam[f].total++;
      if (owned) fam[f].have++;
    }
  }
  const famDone = Object.values(fam).filter((f) => f.total > 0 && f.have === f.total).length;
  return { score, distinct, total, byRarity, fam, famDone, count: cards.length };
}
