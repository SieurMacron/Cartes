import { lazy, Suspense, useEffect, useState } from 'react';
import { supabase } from './supabase.js';
import { StoreProvider, useStore } from './store.jsx';
import Login from './screens/Login.jsx';
import Packs from './screens/Packs.jsx';
import Collection from './screens/Collection.jsx';
import Trades from './screens/Trades.jsx';
import Leaderboard from './screens/Leaderboard.jsx';
import More from './screens/More.jsx';
import Events from './screens/Events.jsx';
const Admin = lazy(() => import('./screens/Admin.jsx'));
import { IconPacks, IconBook, IconSwap, IconTrophy, IconMore } from './components/Icons.jsx';
import Intro, { IntroLogo } from './components/Intro.jsx';
import { DEFAULT_LOGO, useLogo } from './images.js';

// L'animation d'ouverture ne se joue qu'une fois par lancement de l'application.
let introPlayed = false;

function authErrorFromUrl() {
  const p = new URLSearchParams(location.hash.slice(1) || location.search.slice(1));
  const d = p.get('error_description');
  if (!d) return null;
  history.replaceState(null, '', location.pathname);
  if (/database error/i.test(d)) return 'Cette adresse Gmail n’est pas autorisée à jouer. Demandez à l’administrateur de l’ajouter.';
  return d.replace(/\+/g, ' ');
}

export default function App() {
  const [session, setSession] = useState(undefined);
  const [authError] = useState(authErrorFromUrl);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  if (session === undefined) return <Splash />;
  if (!session) return <Login error={authError} />;
  return (
    <StoreProvider key={session.user.id} session={session}>
      <Main />
    </StoreProvider>
  );
}

// Écran d'attente : le logo au centre, à la même place que le début de l'animation d'ouverture.
function Splash() {
  return (
    <div className="screen splash-logo" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'radial-gradient(circle at 50% 50%, #263A4D 0%, var(--navy) 70%)', position: 'fixed', inset: 0 }}>
      <IntroLogo logo={DEFAULT_LOGO} />
    </div>
  );
}

function Main() {
  const st = useStore();
  const [tab, setTab] = useState('paquets');
  const [events, setEvents] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [intro, setIntro] = useState(!introPlayed);
  const logo = useLogo(st.data?.settings.logo_path);

  useEffect(() => {
    if (!st.toast) return;
    const t = setTimeout(() => st.setToast(null), 3500);
    return () => clearTimeout(t);
  }, [st.toast]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (st.data) document.title = st.appName; }, [st.data, st.appName]);

  if (!st.data) {
    if (st.error) {
      return (
        <div className="screen" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
          <p className="error center">{st.error}</p>
          <button className="btn" onClick={st.load}>Réessayer</button>
          <button className="btn ghost" onClick={() => supabase.auth.signOut()}>Se déconnecter</button>
        </div>
      );
    }
    return <Splash />;
  }

  const pending = st.data.trades.filter((t) => t.status === 'pending' && t.to_player === st.uid).length;
  const TABS = [
    ['paquets', 'Paquets', IconPacks, st.myPacks.length],
    ['collection', 'Collection', IconBook, 0],
    ['echanges', 'Échanges', IconSwap, pending],
    ['classements', 'Classements', IconTrophy, 0],
    ['plus', 'Plus', IconMore, 0],
  ];

  return (
    <div className="app">
      {st.error && <div style={{ background: '#5a2b2b', color: '#fff', fontSize: 13, padding: 'calc(var(--safe-top) + 6px) 12px 6px', textAlign: 'center' }}>Hors connexion : affichage des dernières données connues.</div>}
      {tab === 'paquets' && <Packs openEvents={() => setEvents(true)} />}
      {tab === 'collection' && <Collection />}
      {tab === 'echanges' && <Trades />}
      {tab === 'classements' && <Leaderboard />}
      {tab === 'plus' && <More openAdmin={() => setAdmin(true)} openEvents={() => setEvents(true)} />}
      <nav className="nav">
        {TABS.map(([k, label, Icon, badge]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            <Icon />{label}
            {badge > 0 && <span className="dot">{badge > 99 ? '99+' : badge}</span>}
          </button>
        ))}
      </nav>
      {events && <Events onClose={() => setEvents(false)} />}
      {admin && <Suspense fallback={<div className="overlay"><p className="sub">Chargement…</p></div>}><Admin onClose={() => setAdmin(false)} /></Suspense>}
      {intro && <Intro logo={logo} onDone={() => { introPlayed = true; setIntro(false); }} />}
      {st.toast && <div key={st.toast.at} className={'toast ' + (st.toast.kind === 'err' ? 'err' : '')}>{st.toast.msg}</div>}
    </div>
  );
}
