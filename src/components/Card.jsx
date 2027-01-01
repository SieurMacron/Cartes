import { RARITY } from '../config.js';
import { useImage } from '../images.js';

export function Gem({ rarity, style, className }) {
  const g = RARITY[rarity] || RARITY.commune;
  return (
    <svg className={'gem ' + (className || '')} style={style} viewBox="0 0 40 44" role="img" aria-label={'Rareté : ' + g.label}>
      <circle cx="20" cy="21" r="18.5" fill="#1E2F3F" stroke="#8A5A3A" strokeWidth="3" />
      <polygon points="20,5 33,17 20,38 7,17" fill={g.color} />
      <polygon points="20,5 7,17 20,19" fill={g.light} />
      <polygon points="20,5 33,17 20,19" fill={g.color} />
      <polygon points="7,17 20,19 20,38" fill={g.dark} />
      <polygon points="20,8 24,13 20,15 16,13" fill="#FFFFFF" opacity="0.55" />
    </svg>
  );
}

export const iconStyle = (c) => {
  const k = c || { x: 50, y: 50, zoom: 1 };
  return { objectPosition: `${k.x}% ${k.y}%`, transform: `scale(${k.zoom || 1})`, transformOrigin: `${k.x}% ${k.y}%` };
};

// Icône d'une famille : son emoji, ou une image fournie avec l'application (« img:… »),
// sinon l'image importée, sinon l'initiale.
export function FamilyIcon({ family, size, crop }) {
  const emoji = (family?.emoji || '').trim();
  const bundled = emoji.startsWith('img:') ? new URL(emoji.slice(4), document.baseURI).href : null;
  const url = useImage(emoji ? null : family?.icon_path);
  const name = family?.name || '?';
  const style = size ? { width: size, height: size, fontSize: size * 0.62 } : undefined;
  if (emoji && !bundled) {
    return <span className="fam-icon fam-emoji" style={style} role="img" aria-label={name}>{emoji}</span>;
  }
  return (
    <span className="fam-icon" style={style}>
      {bundled ? <img src={bundled} alt="" draggable={false} />
        : url ? <img src={url} alt="" draggable={false} style={iconStyle(crop || family?.crop)} />
        : name.charAt(0).toUpperCase()}
    </span>
  );
}

// hidden : carte manquante, l'illustration n'est pas téléchargée ni montrée.
export function Photo({ card, className, style, crop, hidden }) {
  const url = useImage(hidden ? null : card?.photo_path);
  const c = crop || card?.crop || { x: 50, y: 50, zoom: 1 };
  return (
    <div className={'photo ' + (className || '')} style={style}>
      {url ? (
        <img src={url} alt={card?.name || ''} draggable={false}
          style={{ objectPosition: `${c.x}% ${c.y}%`, transform: `scale(${c.zoom || 1})`, transformOrigin: `${c.x}% ${c.y}%` }} />
      ) : (
        <div className="photo-empty" aria-hidden="true">
          <svg width="30%" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 17l-5-5-9 8" /></svg>
        </div>
      )}
    </div>
  );
}

// reveal : { gem: 0|1|2, fams: n, desc, title, illu } — utilisé pendant l'ouverture.
// ghost : carte manquante montrée avec sa rareté et « ?? », sans son illustration.
export function Card({ card, width = 250, owned = true, ghost = false, count = 0, isNew = false, famByName = {}, reveal, onClick, crop, className = '' }) {
  const rarity = card?.rarity || 'commune';
  const r = reveal || { gem: 2, fams: 99, desc: true, title: true, illu: true };
  const style = { width, height: Math.round(width * 1.5), fontSize: width / 25 };
  const Tag = onClick ? 'button' : 'div';
  const gemStage = r.gem ?? 2;
  return (
    <Tag className={`card ${className} ${onClick ? 'card-btn' : ''}`} style={style} onClick={onClick}
      aria-label={owned && card ? card.name : ghost && card ? 'Carte manquante, ' + RARITY[rarity].label : 'Carte inconnue'}>
      {(owned || ghost) && card ? (
        <div className={'card-frame' + (ghost ? ' ghost' : '')}>
          <div className="card-inner">
            <div className="card-title" style={{ opacity: r.title ? 1 : 0 }}>
              <span>{ghost ? '??' : card.name}</span>
            </div>
            <div className="card-illu">
              {ghost
                ? <div className="photo ghost-illu"><span>?</span></div>
                : <Photo card={card} crop={crop} className={'card-photo ' + (r.illu ? 'on' : '')} />}
              {ghost && <span className="ghost-rarity" style={{ background: RARITY[rarity].color }}>{RARITY[rarity].label}</span>}
            </div>
            <div className="card-fams">
              {(card.families || []).map((f, i) => (
                <span key={f} className={'fam-chip ' + (i < r.fams ? 'on' : '')}>
                  <FamilyIcon family={famByName[f] || { name: f }} />{f}
                </span>
              ))}
            </div>
            <div className="card-desc" style={{ opacity: r.desc ? 1 : 0 }}>
              <p>{ghost ? '??' : card.description}</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="card-locked"><span>?</span></div>
      )}
      <Gem rarity={rarity} className={'card-gem stage-' + gemStage} />
      {owned && count > 1 && <span className="card-count">×{count}</span>}
      {owned && isNew && <span className="card-new">NOUVEAU</span>}
    </Tag>
  );
}
