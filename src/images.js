import { useEffect, useState } from 'react';
import { supabase } from './supabase.js';

// Les images sont privées : on les télécharge avec la session, puis on les garde
// dans le cache du téléphone pour qu'elles s'affichent aussi hors connexion.
const CACHE = 'images-v1';
const mem = new Map();

export function imageUrl(path) {
  if (!path) return Promise.resolve(null);
  if (mem.has(path)) return mem.get(path);
  const p = (async () => {
    const key = new URL('__img/' + path, document.baseURI).href;
    let res = null;
    let cache = null;
    try { cache = await caches.open(CACHE); res = await cache.match(key); } catch { /* pas de cache */ }
    if (!res) {
      const { data, error } = await supabase.storage.from('images').download(path);
      if (error) throw error;
      res = new Response(data, { headers: { 'Content-Type': data.type || 'image/jpeg' } });
      if (cache) await cache.put(key, res.clone());
    }
    return URL.createObjectURL(await res.blob());
  })();
  p.catch(() => mem.delete(path));
  mem.set(path, p);
  return p;
}

export function useImage(path) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (path) imageUrl(path).then((u) => alive && setUrl(u)).catch(() => {});
    return () => { alive = false; };
  }, [path]);
  return url;
}

export function prefetch(paths) {
  let i = 0;
  const list = [...new Set(paths.filter(Boolean))];
  const next = () => {
    if (i >= list.length) return;
    imageUrl(list[i++]).catch(() => {}).finally(() => setTimeout(next, 30));
  };
  next(); next(); next();
}

// Logo du jeu : celui choisi dans l'administration, sinon le logo fourni avec l'application.
export const DEFAULT_LOGO = new URL('logo.png', document.baseURI).href;
export function useLogo(path) {
  const custom = useImage(path);
  return path ? custom : DEFAULT_LOGO;
}
