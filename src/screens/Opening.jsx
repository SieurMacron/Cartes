import { useEffect, useMemo, useRef, useState } from 'react';
import { Card } from '../components/Card.jsx';
import TearPack, { STEPS } from '../components/TearPack.jsx';
import { RARITY } from '../config.js';
import { sfx, unlockAudio, releaseAudio } from '../sound.js';
import { useStore } from '../store.jsx';
import { useLogo } from '../images.js';

const FULL = { gem: 2, fams: 99, desc: true, title: true, illu: true };
const EMPTY = { gem: 0, fams: 0, desc: false, title: false, illu: false };

export default function Opening({ results, pack, onClose, onNext, nextLabel }) {
  const { cardById, famByName, data, appName } = useStore();
  const logo = useLogo(data.settings.logo_path);
  // Les cartes les plus rares sont révélées en dernier.
  const items = useMemo(() => results
    .map((r, i) => ({ ...r, card: cardById[r.id], i }))
    .filter((r) => r.card)
    .sort((a, b) => RARITY[a.card.rarity].rank - RARITY[b.card.rarity].rank || a.i - b.i), [results, cardById]);

  const [phase, setPhase] = useState('pack'); // pack | tearing | card | summary
  const [torn, setTorn] = useState(0);
  const [flying, setFlying] = useState(false);
  const [falling, setFalling] = useState(false);
  const [emerge, setEmerge] = useState(0);
  const [idx, setIdx] = useState(0);
  const [step, setStep] = useState('back'); // back | anim | shown
  const [reveal, setReveal] = useState(EMPTY);
  const [fx, setFx] = useState({ cls: 'deal', burst: 0, smoke: false, quake: false });
  const timers = useRef([]);
  const width = Math.min(250, Math.round(window.innerWidth * 0.64));
  const fs = width / 25;

  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => () => { clear(); releaseAudio(); }, []);
  const run = (steps) => {
    clear();
    let t = 0;
    for (const [d, fn] of steps) { t += d; timers.current.push(setTimeout(fn, t)); }
  };

  const item = items[idx];
  const rarity = item?.card.rarity;
  const color = rarity ? RARITY[rarity].color : '#fff';

  // Chaque toucher déchire un morceau de plus ; au dernier, le haut est arraché.
  function tear() {
    unlockAudio();
    if (flying) return;
    const n = torn + 1;
    setTorn(n);
    if (n < STEPS) { sfx.tear(n); return; }
    sfx.tear(STEPS);
    setPhase('tearing');
    // Le haut s'envole, les cartes bleues sortent du paquet, le paquet tombe, puis la première carte vient au centre.
    run([
      [350, () => { setFlying(true); sfx.rip(); }],
      [60, () => { setEmerge(1); sfx.flip(); }],
      [650, () => setFalling(true)],
      [500, () => setEmerge(2)],
      [650, () => { setPhase('card'); setStep('back'); setFx({ cls: '', burst: 0, smoke: false, quake: false }); }],
    ]);
  }

  function flip() {
    if (step !== 'back') return;
    setStep('anim');
    sfx.flip();
    const r = rarity;
    setFx({ cls: 'flip', burst: 0, smoke: false, quake: false });
    if (r === 'commune') {
      setReveal(FULL);
      run([[550, () => setStep('shown')]]);
      return;
    }
    setReveal(EMPTY);
    const impact = () => {
      sfx.impact(r);
      setFx((f) => ({ ...f, cls: 'jolt', burst: f.burst + 1, smoke: true, quake: r === 'legendaire' }));
    };
    if (r === 'rare') {
      run([
        [650, () => { setReveal((v) => ({ ...v, gem: 1 })); sfx.rise(r); }],
        [450, () => setReveal((v) => ({ ...v, gem: 2 }))],
        [320, () => { impact(); setReveal(FULL); sfx.sparkle(r); }],
        [900, () => setStep('shown')],
      ]);
      return;
    }
    const k = r === 'legendaire' ? 1.5 : 1;
    const fams = item.card.families?.length || 0;
    const steps = [
      [700 * k, () => { setReveal((v) => ({ ...v, gem: 1 })); sfx.rise(r); }],
      [750 * k, () => setReveal((v) => ({ ...v, gem: 2 }))],
      [320, impact],
    ];
    for (let i = 1; i <= fams; i++) {
      steps.push([(i === 1 ? 900 : 650) * k, () => { setReveal((v) => ({ ...v, fams: i })); sfx.chip(); }]);
    }
    steps.push([900 * k, () => setReveal((v) => ({ ...v, desc: true }))]);
    steps.push([1500 * k, () => { setReveal((v) => ({ ...v, title: true, illu: true })); sfx.sparkle(r); }]);
    steps.push([1800, () => setStep('shown')]);
    run(steps);
  }

  function skip() {
    clear();
    setReveal(FULL);
    setStep('shown');
    setFx((f) => ({ ...f, cls: '', quake: false }));
  }

  function next() {
    clear();
    if (idx + 1 >= items.length) { setPhase('summary'); return; }
    setIdx(idx + 1);
    setReveal(EMPTY);
    setStep('back');
    setFx({ cls: 'deal', burst: 0, smoke: false, quake: false });
  }

  function tapStage() {
    if (phase === 'pack') return tear();
    if (phase !== 'card') return;
    if (step === 'back') return flip();
    if (step === 'shown') return next();
  }

  const n = rarity === 'legendaire' ? 22 : rarity === 'epique' ? 16 : 10;
  const kind = pack?.kind && pack.kind !== 'standard' ? pack.kind : null;

  return (
    <div className={'overlay ' + (fx.quake ? 'quake' : '')}>
      <div className="row" style={{ minHeight: 44 }}>
        {phase === 'card' && <span className="sub">Carte {idx + 1} / {items.length}</span>}
        <span className="spacer" />
        {phase === 'card' && step === 'anim' && <button className="btn ghost small" onClick={skip}>Passer</button>}
        {phase === 'card' && step !== 'anim' && idx < items.length - 1 && (
          <button className="btn ghost small" onClick={() => { clear(); setPhase('summary'); }}>Tout voir</button>
        )}
      </div>

      {phase === 'summary' ? (
        <div className="stage" style={{ flexDirection: 'column', gap: 20, justifyContent: 'flex-start', paddingTop: 10, overflowY: 'auto' }}>
          <h2 style={{ fontSize: 24 }}>Votre paquet</h2>
          <div className="summary">
            {items.map((it) => (
              <Card key={it.i} card={it.card} width={Math.min(108, (window.innerWidth - 60) / 3)} isNew={it.first} famByName={famByName} className="fade-in" />
            ))}
          </div>
        </div>
      ) : (
        <div className="stage" onClick={tapStage}>
          {(phase === 'pack' || phase === 'tearing') && (
            <div style={{ position: 'relative' }}>
              <div className="halo" style={{ left: -57, top: -15 }} />
              <TearPack torn={torn} flying={flying} falling={falling} emerge={emerge} count={items.length} cardW={width} logo={logo} kind={kind} name={appName} />
            </div>
          )}

          {phase === 'card' && item && (
            <>
              {fx.smoke && (
                <div className="smoke" aria-hidden="true" style={{ width: width * 1.4, height: width * 1.9, opacity: step === 'shown' ? 0.55 : 1 }}>
                  {[[0.0, 0.12, 0.62, 0], [0.42, 0.3, 0.6, 0.65], [0.12, 0.58, 0.66, 1.3], [0.38, 0.02, 0.55, 1.95]].map(([x, y, s, d], i) => (
                    <span key={i} className="puff" style={{ left: x * width * 1.4, top: y * width * 1.9, width: s * width, height: s * width, background: color, animationDelay: d + 's' }} />
                  ))}
                </div>
              )}
              <div key={idx} className={fx.cls}
                style={{ position: 'relative', filter: fx.smoke ? `drop-shadow(0 0 ${rarity === 'legendaire' ? 26 : 16}px ${color})` : 'none', transition: 'filter .8s ease' }}>
                {step === 'back' ? (
                  <div className="card-back" style={{ width, height: width * 1.5 }}>
                    <div className="logo-slot">{logo && <img src={logo} alt="" />}</div>
                  </div>
                ) : (
                  <Card card={item.card} width={width} famByName={famByName} reveal={reveal} isNew={step === 'shown' && item.first} />
                )}
                {fx.burst > 0 && (
                  <div key={fx.burst} className="sparks" style={{ left: 1.7 * fs, top: 1.9 * fs }} aria-hidden="true">
                    {Array.from({ length: n }, (_, i) => (
                      <div key={i} style={{ transform: `rotate(${Math.round(i * 360 / n + (i % 3) * 7)}deg)` }}>
                        <span className="spark" style={{ background: color, boxShadow: `0 0 8px ${color}`, animationDuration: (0.6 + (i % 4) * 0.15) + 's' }} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      <div className="center" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, minHeight: 90 }}>
        {phase === 'pack' && <p className="sub">{torn === 0 ? 'Touchez le paquet plusieurs fois pour le déchirer' : 'Encore !'}</p>}
        {phase === 'card' && step === 'back' && <p className="sub">Touchez la carte pour la retourner</p>}
        {phase === 'card' && step === 'shown' && (
          <>
            <p className="sub" style={{ color: RARITY[rarity].text, fontWeight: 700 }}>{RARITY[rarity].label}{item.first ? ' · nouvelle carte !' : ''}</p>
            <button className="btn big" onClick={next}>{idx + 1 >= items.length ? 'Voir le paquet' : 'Suivante'}</button>
          </>
        )}
        {phase === 'summary' && (
          <div className="row">
            {onNext && <button className="btn big" style={{ minWidth: 0 }} onClick={onNext}>{nextLabel || 'Ouvrir le suivant'}</button>}
            <button className={'btn ' + (onNext ? 'ghost' : 'big')} style={{ height: 54 }} onClick={onClose}>Terminé</button>
          </div>
        )}
      </div>
    </div>
  );
}
