import { useEffect } from 'react';
import { useStore } from '../store.jsx';
import { supabase } from '../supabase.js';
import Sheet from '../components/Sheet.jsx';

export default function Events({ onClose }) {
  const { data, uid, load } = useStore();
  useEffect(() => {
    if (data.events.some((e) => !e.read)) {
      supabase.from('events').update({ read: true }).eq('player', uid).eq('read', false).then(() => load());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const fmt = (d) => new Date(d).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <Sheet title="Notifications" onClose={onClose}>
      {data.events.length === 0 && <p className="empty">Rien pour l'instant.</p>}
      {data.events.map((e) => (
        <div key={e.id} className="list-item" style={{ alignItems: 'flex-start' }}>
          <span style={{ width: 10, height: 10, borderRadius: 5, marginTop: 6, background: e.read ? 'transparent' : '#F2C230', flex: 'none' }} />
          <div style={{ flex: 1 }}>
            <b>{e.title}</b>
            {e.body && (e.kind === 'maj' || e.kind === 'hebdo'
              ? <p style={{ marginTop: 2 }}>{e.body}</p>
              : <p style={{ fontStyle: 'italic', marginTop: 2 }}>« {e.body} »</p>)}
            <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>{fmt(e.created_at)}</div>
          </div>
        </div>
      ))}
    </Sheet>
  );
}
