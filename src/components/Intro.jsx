import { useEffect, useRef, useState } from 'react';

// Animation d'ouverture : le logo apparaît en grand au centre de l'écran,
// puis rétrécit jusqu'à se poser exactement sur le logo du paquet.
// La position du logo du paquet est relue à chaque image, pour tomber pile dessus
// même si la page bouge pendant le chargement ; le logo du paquet reste caché
// jusqu'à l'arrivée, puis les deux s'échangent sur la même image.
const size = () => Math.min(window.innerWidth * 0.7, 320);
const DURATION = 1250;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function IntroLogo({ logo, style, innerRef }) {
  return <div ref={innerRef} className="intro-logo" style={{ width: size(), height: size(), WebkitMaskImage: `url("${logo}")`, maskImage: `url("${logo}")`, ...style }} />;
}

export default function Intro({ logo, onDone }) {
  const [stage, setStage] = useState(0); // 0 au centre, 1 vers le paquet
  const ref = useRef(null);
  useEffect(() => {
    document.body.classList.add('intro-running');
    let raf = 0;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      document.body.classList.remove('intro-running');
      onDone();
    };
    const start = setTimeout(() => {
      const target = () => document.querySelector('.pk-emblem');
      if (!target()) { finish(); return; }
      setStage(1);
      const t0 = performance.now();
      const s = size();
      const frame = (now) => {
        const el = target();
        if (!el || !ref.current) { finish(); return; }
        const r = el.getBoundingClientRect();
        const c = ref.current.parentElement.getBoundingClientRect(); // centre de départ du logo
        const t = Math.min(1, (now - t0) / DURATION);
        const p = ease(t);
        const x = (r.left + r.width / 2 - (c.left + c.width / 2)) * p;
        const y = (r.top + r.height / 2 - (c.top + c.height / 2)) * p;
        const k = 1 + (r.width / s - 1) * p;
        ref.current.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
        if (t < 1) raf = requestAnimationFrame(frame);
        else finish();
      };
      raf = requestAnimationFrame(frame);
    }, 900);
    return () => { clearTimeout(start); cancelAnimationFrame(raf); document.body.classList.remove('intro-running'); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={'intro stage-' + stage} aria-hidden="true">
      <div className="intro-bg" />
      <div className="intro-center">
        <IntroLogo logo={logo} innerRef={ref} />
      </div>
    </div>
  );
}
