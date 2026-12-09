import { RARITY } from '../config.js';

// Paquet en deux morceaux (le haut et le corps) séparés par une ligne de déchirure en dents de scie.
// stage : 0 = intact, 1 à 3 = la déchirure progresse de gauche à droite, 4 = le haut s'envole, 5 = le corps tombe.
const W = 186, H = 270, Y = 40, N = 14;
const zig = Array.from({ length: N + 1 }, (_, i) => [Math.round((i * W) / N), Y + (i % 2 ? 5 : -5)]);
const pts = (a) => a.map(([x, y]) => `${x}px ${y}px`).join(', ');
const TOP = `polygon(0px 0px, ${W}px 0px, ${pts([...zig].reverse())})`;
// le corps remonte de 3 px sous le haut pour qu'aucune ligne ne soit visible tant que le paquet est intact
const BODY = `polygon(${pts(zig.map(([x, y]) => [x, y - 3]))}, ${W}px ${H}px, 0px ${H}px)`;
const PROGRESS = [0, 34, 68, 100, 100, 100];

function Face({ logo, kind }) {
  return (
    <div className="pack" style={{ boxShadow: 'none' }}>
      <div className="pack-logo">{logo ? <img src={logo} alt="" /> : 'LOGO'}</div>
      {kind && <svg className="pack-gem" viewBox="0 0 40 44"><polygon points="20,5 33,17 20,38 7,17" fill={RARITY[kind].color} /></svg>}
    </div>
  );
}

export default function TearPack({ stage, logo, kind }) {
  const p = PROGRESS[stage] || 0;
  return (
    <div className="tp" style={{ width: W, height: H }}>
      <div className={'tp-body ' + (stage >= 5 ? 'fall' : '')}>
        <div className={stage >= 1 && stage <= 4 ? (stage % 2 ? 'tp-jolt-a' : 'tp-jolt-b') : stage === 0 ? 'floaty' : ''} style={{ width: W, height: H, position: 'relative' }}>
          <div className="tp-glow" style={{ top: Y - 14, clipPath: `inset(0 ${100 - p}% 0 0)`, opacity: stage ? 1 : 0 }} />
          {stage >= 4 && <div className="tp-burst" style={{ top: Y - 60 }} />}
          <div className="tp-piece" style={{ clipPath: BODY }}><Face logo={logo} kind={kind} /></div>
          <div className={'tp-piece tp-top s' + Math.min(stage, 4)} style={{ clipPath: TOP }}><Face logo={logo} kind={kind} /></div>
        </div>
      </div>
    </div>
  );
}
