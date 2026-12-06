import { useEffect, useState } from 'react';
import { useStore } from '../store.jsx';
import { supabase } from '../supabase.js';
import { pushState, enablePush, testPush, isStandalone, isIOS } from '../push.js';
import { isMuted, setMuted } from '../sound.js';

export default function More({ openAdmin, openEvents }) {
  const { data, isAdmin, notify } = useStore();
  const [push, setPush] = useState('unknown');
  const [muted, setM] = useState(isMuted());
  useEffect(() => { pushState().then(setPush); }, []);
  const standalone = isStandalone();
  return (
    <div className="screen" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h1 className="screen-title">Plus</h1>
      <div className="panel">
        <b>{data.me.display_name}</b>
        <div className="sub">{data.me.email}</div>
      </div>
      <button className="btn ghost" onClick={openEvents}>Notifications reçues</button>

      <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <b>Notifications sur le téléphone</b>
        {push === 'granted' && <><span className="sub">Activées.</span><button className="btn small ghost" onClick={async () => { try { const n = await testPush(); notify(n ? 'Notification de test envoyée' : 'Aucun appareil abonné', n ? 'ok' : 'err'); } catch (e) { notify(e.message, 'err'); } }}>Envoyer un test</button></>}
        {push === 'default' && <button className="btn small" onClick={async () => { try { await enablePush(); setPush('granted'); notify('Notifications activées'); } catch (e) { notify(e.message, 'err'); } }}>Activer les notifications</button>}
        {push === 'denied' && <span className="sub">Refusées. Autorisez-les dans les réglages du téléphone, rubrique Notifications.</span>}
        {push === 'unsupported' && <span className="sub">{isIOS() && !standalone ? 'Sur iPhone, installez d’abord l’application sur l’écran d’accueil (voir ci-dessous).' : 'Non disponibles sur ce navigateur.'}</span>}
      </div>

      <div className="panel row">
        <span style={{ flex: 1 }}><b>Sons</b><div className="sub">Effets sonores pendant l'ouverture</div></span>
        <button className="btn small ghost" onClick={() => { setMuted(!muted); setM(!muted); }}>{muted ? 'Coupés' : 'Activés'}</button>
      </div>

      {!standalone && (
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <b>Installer l'application</b>
          {isIOS() ? (
            <span className="sub">Dans Safari, touchez le bouton Partager (carré avec une flèche), puis « Sur l'écran d'accueil ». Ouvrez ensuite l'application depuis son icône.</span>
          ) : (
            <span className="sub">Dans Chrome, ouvrez le menu ⋮ puis « Installer l'application » ou « Ajouter à l'écran d'accueil ».</span>
          )}
        </div>
      )}

      {isAdmin && <button className="btn brown" onClick={openAdmin}>Administration</button>}
      <button className="btn ghost" onClick={() => { localStorage.removeItem('snapshot-v1'); supabase.auth.signOut(); }}>Se déconnecter</button>
    </div>
  );
}
