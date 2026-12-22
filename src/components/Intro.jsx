import { useEffect, useState } from 'react';

// Animation d'ouverture : le logo apparaît en grand au centre de l'écran,
// puis rétrécit jusqu'à se poser exactement sur le logo du paquet.
const size = () => Math.min(window.innerWidth * 0.7, 320);

export function IntroLogo({ logo, style }) {
  return <div className="intro-logo" style={{ width: size(), height: size(), WebkitMaskImage: `url("${logo}")`, maskImage: `url("${logo}")`, ...style }} />;
}

export default function Intro({ logo, onDone }) {
  const [stage, setStage] = useState(0); // 0 au centre, 1 vers le paquet, 2 fondu final
  const [move, setMove] = useState(null);
  useEffect(() => {
    const timers = [];
    timers.push(setTimeout(() => {
      const el = document.querySelector('.pk-emblem');
      if (!el) { onDone(); return; }
      const r = el.getBoundingClientRect();
      const s = size();
      setMove({
        x: r.left + r.width / 2 - window.innerWidth / 2,
        y: r.top + r.height / 2 - window.innerHeight / 2,
        k: r.width / s,
      });
      setStage(1);
    }, 900));
    timers.push(setTimeout(() => setStage(2), 900 + 1250));
    timers.push(setTimeout(onDone, 900 + 1250 + 450));
    return () => timers.forEach(clearTimeout);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const transform = move && stage >= 1 ? `translate(${move.x}px, ${move.y}px) scale(${move.k})` : 'none';
  return (
    <div className={'intro stage-' + stage} aria-hidden="true">
      <div className="intro-bg" />
      <div className="intro-center">
        <IntroLogo logo={logo} style={{ transform }} />
      </div>
    </div>
  );
}
