import { useEffect, useState } from 'react';
import { imageUrl } from './images.js';

// Transforme une photo en simple contour (détection des bords), pour les cartes manquantes.
const mem = new Map();

export function compute(img) {
  const W = 260;
  const H = Math.max(1, Math.round(W * img.naturalHeight / img.naturalWidth));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, W, H);
  const src = ctx.getImageData(0, 0, W, H).data;
  // niveaux de gris légèrement lissés
  const g = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = src[i * 4] * 0.299 + src[i * 4 + 1] * 0.587 + src[i * 4 + 2] * 0.114;
  const b = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += g[(y + dy) * W + x + dx];
    b[y * W + x] = s / 9;
  }
  // gradient de Sobel
  const m = new Float32Array(W * H);
  const vals = [];
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const p = (dx, dy) => b[(y + dy) * W + x + dx];
    const gx = -p(-1, -1) - 2 * p(-1, 0) - p(-1, 1) + p(1, -1) + 2 * p(1, 0) + p(1, 1);
    const gy = -p(-1, -1) - 2 * p(0, -1) - p(1, -1) + p(-1, 1) + 2 * p(0, 1) + p(1, 1);
    const v = Math.hypot(gx, gy);
    m[y * W + x] = v;
    vals.push(v);
  }
  vals.sort((a, z) => a - z);
  const t = Math.max(18, vals[Math.floor(vals.length * 0.86)] || 0);
  const out = ctx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    const a = Math.max(0, Math.min(1, (m[i] - t) / t));
    out.data[i * 4] = 183; out.data[i * 4 + 1] = 208; out.data[i * 4 + 2] = 222;
    out.data[i * 4 + 3] = Math.round(a * 255);
  }
  ctx.putImageData(out, 0, 0);
  return c.toDataURL('image/png');
}

export function outlineUrl(path) {
  if (!path) return Promise.resolve(null);
  if (!mem.has(path)) {
    const p = imageUrl(path).then((u) => new Promise((ok, ko) => {
      const img = new Image();
      img.onload = () => { try { ok(compute(img)); } catch (e) { ko(e); } };
      img.onerror = ko;
      img.src = u;
    }));
    p.catch(() => mem.delete(path));
    mem.set(path, p);
  }
  return mem.get(path);
}

export function useOutline(path) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (path) outlineUrl(path).then((u) => alive && setUrl(u)).catch(() => {});
    return () => { alive = false; };
  }, [path]);
  return url;
}
