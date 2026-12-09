import { RARITY } from '../config.js';

// Paquet dont le haut se déchire morceau par morceau, de gauche à droite.
// torn : nombre de morceaux déjà déchirés (0 à STEPS) ; flying : le haut est arraché ; falling : le paquet tombe.
export const STEPS = 4;
const W = 186, H = 270, Y = 40, TEETH = 16;
const zig = Array.from({ length: TEETH + 1 }, (_, i) => [Math.round((i * W) / TEETH), Y + (i % 2 ? 5 : -5)]);
const pts = (a) => a.map(([x, y]) => `${x}px ${y}px`).join(', ');
// le corps remonte de 3 px sous le haut pour qu'aucune ligne ne soit visible tant que le paquet est intact
const BODY = `polygon(${pts(zig.map(([x, y]) => [x, y - 3]))}, ${W}px ${H}px, 0px ${H}px)`;
const per = TEETH / STEPS;
const SEGMENTS = Array.from({ length: STEPS }, (_, s) => {
  const part = zig.slice(s * per, (s + 1) * per + 1);
  const x0 = part[0][0], x1 = part[part.length - 1][0];
  return `polygon(${x0}px 0px, ${x1}px 0px, ${pts([...part].reverse())})`;
});

function Face({ logo, kind }) {
  return (
    <div className="pack" style={{ boxShadow: 'none' }}>
      <div className="pack-logo">{logo ? <img src={logo} alt="" /> : 'LOGO'}</div>
      {kind && <svg className="pack-gem" viewBox="0 0 40 44"><polygon points="20,5 33,17 20,38 7,17" fill={RARITY[kind].color} /></svg>}
    </div>
  );
}

export default function TearPack({ torn, flying, falling, logo, kind }) {
  const progress = flying ? 100 : Math.round((torn / STEPS) * 100);
  return (
    <div className="tp" style={{ width: W, height: H }}>
      <div className={'tp-body ' + (falling ? 'fall' : '')}>
        <div className={torn === 0 ? 'floaty' : torn % 2 ? 'tp-jolt-a' : 'tp-jolt-b'} style={{ width: W, height: H, position: 'relative' }}>
          <div className="tp-glow" style={{ top: Y - 14, clipPath: `inset(0 ${100 - progress}% 0 0)`, opacity: torn || flying ? 1 : 0 }} />
          {flying && <div className="tp-burst" style={{ top: Y - 60 }} />}
          <div className="tp-piece" style={{ clipPath: BODY }}><Face logo={logo} kind={kind} /></div>
          {SEGMENTS.map((clip, i) => {
            // un morceau déchiré est tiré vers le haut ; plus il a été déchiré tôt, plus il monte.
            const lifted = i < torn;
            const lift = lifted ? 7 + (torn - 1 - i) * 6 : 0;
            const rot = lifted ? (i % 2 ? 1.5 : -1.5) - (torn - 1 - i) * 1.2 : 0;
            const style = flying
              ? { clipPath: clip, transform: `translate(${(i - 1.5) * 30}px, -340px) rotate(${(i - 1.5) * 25}deg)`, opacity: 0, transition: `transform .8s cubic-bezier(.4,0,.9,.6) ${i * 0.05}s, opacity .8s ease-in ${i * 0.05}s` }
              : { clipPath: clip, transform: `translateY(${-lift}px) rotate(${rot}deg)`, transformOrigin: `${((i + 0.5) / STEPS) * 100}% ${Y}px` };
            return <div key={i} className="tp-piece tp-seg" style={style}><Face logo={logo} kind={kind} /></div>;
          })}
        </div>
      </div>
    </div>
  );
}
