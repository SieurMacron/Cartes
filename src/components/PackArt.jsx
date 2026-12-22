import { RARITY } from '../config.js';

// Paquet de cartes façon sachet métallisé : soudures crantées en haut et en bas,
// corps bombé avec reflet, logo imprimé en relief.
const W = 186, H = 270, SEAL = 20, TEETH = 22;
const teeth = (top) => {
  const pts = [];
  for (let i = 0; i <= TEETH; i++) {
    const x = (i / TEETH) * 100;
    pts.push(`${x}% ${top ? (i % 2 ? 0 : 3) : (i % 2 ? SEAL : SEAL - 3)}px`);
  }
  return top
    ? `polygon(${pts.join(', ')}, 100% 100%, 0% 100%)`
    : `polygon(0% 0%, 100% 0%, ${pts.reverse().join(', ')})`;
};
const TOP = teeth(true), BOTTOM = teeth(false);

export default function PackArt({ logo, kind, name }) {
  const mask = logo ? { WebkitMaskImage: `url("${logo}")`, maskImage: `url("${logo}")` } : null;
  return (
    <div className="pk" style={{ width: W, height: H }}>
      <div className="pk-body" style={{ top: SEAL - 4, bottom: SEAL - 4 }}>
        <div className="pk-pattern" />
        <div className="pk-sheen" />
        <div className="pk-emblem">
          <div className="pk-ring" />
          {mask && <div className="pk-logo" style={mask} />}
        </div>
        {name && <div className="pk-name">{name}</div>}
        {kind && kind !== 'standard' && (
          <svg className="pk-gem" viewBox="0 0 40 44" aria-label={'Paquet ' + RARITY[kind].label}>
            <polygon points="20,5 33,17 20,38 7,17" fill={RARITY[kind].color} />
            <polygon points="20,5 7,17 20,19" fill={RARITY[kind].light} />
            <polygon points="7,17 20,19 20,38" fill={RARITY[kind].dark} />
          </svg>
        )}
      </div>
      <div className="pk-seal" style={{ top: 0, height: SEAL, clipPath: TOP }} />
      <div className="pk-seal bottom" style={{ bottom: 0, height: SEAL, clipPath: BOTTOM }} />
    </div>
  );
}
