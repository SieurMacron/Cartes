// Petits effets sonores générés par le téléphone (aucun fichier à télécharger).
let ctx = null;
let muted = localStorage.getItem('muted') === '1';

export function isMuted() { return muted; }
export function setMuted(m) { muted = m; localStorage.setItem('muted', m ? '1' : '0'); }

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  // sur iPhone, le son peut être « suspendu » ou « interrompu » (appel, passage en arrière-plan…)
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}

// Sur iPhone, les sons d'une page web sont coupés quand le bouton silencieux est activé,
// sauf si la page se déclare en « lecture ». On le fait seulement pendant l'ouverture d'un paquet.
function setSession(type) {
  try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* ignore */ }
}

let primed = false;
function prime(a) {
  if (primed || !a) return;
  // un son vide joué pendant un toucher débloque définitivement l'audio sur iPhone
  const b = a.createBuffer(1, 1, 22050);
  const s = a.createBufferSource();
  s.buffer = b; s.connect(a.destination); s.start(0);
  primed = true;
}

// À appeler lors d'un geste de l'utilisateur (toucher) avant de jouer des sons.
export function unlockAudio() {
  if (muted) return;
  setSession('playback');
  prime(ac());
}

// À appeler quand les sons ne sont plus nécessaires (fin de l'ouverture).
export function releaseAudio() { setSession('auto'); }

// Dès le premier toucher dans l'application, l'audio est préparé.
if (typeof document !== 'undefined') {
  const first = () => { if (!muted) prime(ac()); };
  document.addEventListener('touchend', first, { passive: true });
  document.addEventListener('click', first, { passive: true });
}

function noise(a, dur, { freq = 1200, q = 0.8, gain = 0.4, type = 'bandpass', sweepTo } = {}) {
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, a.currentTime + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(gain, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start();
}

function tone(a, freq, dur, { type = 'sine', gain = 0.3, to, delay = 0 } = {}) {
  const o = a.createOscillator();
  const g = a.createGain();
  const t0 = a.currentTime + delay;
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0); o.stop(t0 + dur + 0.05);
}

export function vibrate(pattern) {
  try { navigator.vibrate && navigator.vibrate(pattern); } catch { /* ignore */ }
}

export const sfx = {
  rip() { const a = !muted && ac(); if (a) noise(a, 0.45, { freq: 2500, q: 0.6, gain: 0.5, sweepTo: 600 }); vibrate(40); },
  tear(step) {
    const a = !muted && ac();
    if (a) noise(a, 0.16 + step * 0.05, { freq: 2200 + step * 400, q: 0.7, gain: 0.25 + step * 0.08, sweepTo: 900 });
    vibrate(15 + step * 10);
  },
  flip() { const a = !muted && ac(); if (a) noise(a, 0.18, { freq: 3000, q: 1.2, gain: 0.25, sweepTo: 1200 }); },
  rise(rarity) {
    const a = !muted && ac(); if (!a) return;
    const base = rarity === 'legendaire' ? 180 : 240;
    tone(a, base, rarity === 'legendaire' ? 1.1 : 0.7, { type: 'triangle', gain: 0.18, to: base * 3 });
  },
  impact(rarity) {
    const a = !muted && ac();
    const big = rarity === 'legendaire';
    if (a) {
      tone(a, big ? 90 : 120, big ? 0.9 : 0.5, { type: 'sine', gain: 0.7, to: 35 });
      noise(a, big ? 0.6 : 0.35, { freq: 300, q: 0.5, gain: big ? 0.6 : 0.4, type: 'lowpass' });
    }
    vibrate(big ? [80, 40, 120] : rarity === 'epique' ? [60, 30, 60] : 40);
  },
  chip() { const a = !muted && ac(); if (a) tone(a, 660, 0.12, { type: 'triangle', gain: 0.15, to: 880 }); },
  sparkle(rarity) {
    const a = !muted && ac(); if (!a) return;
    const notes = rarity === 'legendaire' ? [784, 988, 1175, 1568] : rarity === 'epique' ? [659, 880, 1047] : [880, 1175];
    notes.forEach((f, i) => tone(a, f, 0.5, { type: 'sine', gain: 0.12, delay: i * 0.09 }));
  },
};
