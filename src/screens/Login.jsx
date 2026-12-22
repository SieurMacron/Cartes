import { useState } from 'react';
import { supabase } from '../supabase.js';
import { BASE } from '../config.js';
import { DEFAULT_LOGO } from '../images.js';
import PackArt from '../components/PackArt.jsx';

export default function Login({ error }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(error || null);
  async function go() {
    setBusy(true);
    const { error: e } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: location.origin + BASE, queryParams: { prompt: 'select_account' } },
    });
    if (e) { setErr(e.message); setBusy(false); }
  }
  return (
    <div className="screen" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 24, background: 'radial-gradient(circle at 50% 38%, #2B4257 0%, #1E2F3F 60%)' }}>
      <div className="floaty"><div className="pk-3d"><PackArt logo={DEFAULT_LOGO} /></div></div>
      <h1 style={{ fontSize: 30, fontWeight: 800 }}>Bienvenue</h1>
      <p className="sub center" style={{ maxWidth: 300 }}>Connectez-vous avec votre compte Google pour retrouver votre collection.</p>
      <button className="btn big" disabled={busy} onClick={go}>{busy ? 'Connexion…' : 'Se connecter avec Google'}</button>
      {err && <p className="error center" style={{ maxWidth: 320 }}>{err}</p>}
    </div>
  );
}
