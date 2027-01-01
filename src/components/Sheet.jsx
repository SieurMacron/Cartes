import { useEffect } from 'react';

// Nombre de fenêtres ouvertes : tant qu'il y en a une, l'écran derrière ne défile plus (iPhone).
let open = 0;

export default function Sheet({ title, onClose, children }) {
  useEffect(() => {
    open += 1;
    document.body.classList.add('sheet-open');
    return () => {
      open -= 1;
      if (open <= 0) { open = 0; document.body.classList.remove('sheet-open'); }
    };
  }, []);
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="x" onClick={onClose} aria-label="Fermer">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
