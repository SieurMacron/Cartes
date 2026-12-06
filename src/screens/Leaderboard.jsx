import { useStore } from '../store.jsx';
import { RARITY, RARITIES } from '../config.js';
import { FamilyIcon } from '../components/Card.jsx';

export default function Leaderboard() {
  const st = useStore();
  const { data, famByName } = st;
  const players = data.players.map((p) => ({ p, s: st.stats(p.id) }));
  const best = (f) => Math.max(...players.map(({ s }) => f(s)));
  const rows = [
    ['Points', (s) => s.score, 'Commune 1 · Rare 3 · Épique 10 · Légendaire 25'],
    ['Cartes différentes', (s) => s.distinct],
    ['Cartes au total', (s) => s.total],
    ['Familles complètes', (s) => s.famDone],
    ...RARITIES.map((r) => [RARITY[r].plural, (s) => s.byRarity[r].have]),
  ];
  const fams = Object.keys(players[0]?.s.fam || {}).sort((a, b) => a.localeCompare(b, 'fr'));
  return (
    <div className="screen" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h1 className="screen-title">Classements</h1>
      <div className="panel" style={{ padding: '4px 12px' }}>
        <table className="lb">
          <thead><tr><th></th>{players.map(({ p }) => <th key={p.id}>{p.display_name}</th>)}</tr></thead>
          <tbody>
            {rows.map(([label, f, hint]) => {
              const b = best(f);
              return (
                <tr key={label}>
                  <td>{label}{hint && <div className="sub" style={{ fontSize: 11 }}>{hint}</div>}</td>
                  {players.map(({ p, s }) => <td key={p.id} className={players.length > 1 && f(s) === b && b > 0 ? 'lead' : ''}>{f(s)}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <h2 style={{ fontSize: 20 }}>Par famille</h2>
      {fams.length === 0 && <p className="empty">Pas encore de familles.</p>}
      {fams.map((f) => (
        <div key={f} className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="row"><FamilyIcon family={famByName[f] || { name: f }} size={26} /><b style={{ flex: 1 }}>{f}</b><span className="sub">{players[0].s.fam[f].total} cartes</span></div>
          {players.map(({ p, s }) => {
            const x = s.fam[f];
            const pct = Math.round((x.have / x.total) * 100);
            return (
              <div key={p.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div className="row sub" style={{ justifyContent: 'space-between' }}><span>{p.display_name}</span><span>{x.have}/{x.total}{x.have === x.total ? ' ✓' : ''}</span></div>
                <div className="bar"><div style={{ width: pct + '%' }} /></div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
