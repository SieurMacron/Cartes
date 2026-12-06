import { supabase } from './supabase.js';

export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

export async function pushState() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission === 'granted') {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg && await reg.pushManager.getSubscription();
      return sub ? 'granted' : 'default';
    } catch { return 'default'; }
  }
  return 'default';
}

function b64ToU8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function enablePush() {
  if (!('Notification' in window) || !('PushManager' in window)) {
    throw new Error(isIOS() ? 'Installez d’abord l’application sur l’écran d’accueil.' : 'Notifications non disponibles sur ce téléphone.');
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notifications refusées. Vous pouvez les autoriser dans les réglages du téléphone.');
  const reg = await navigator.serviceWorker.ready;
  const { data, error } = await supabase.functions.invoke('push', { body: { action: 'vapid' } });
  if (error || !data?.key) throw new Error('Serveur de notifications indisponible, réessayez plus tard.');
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(data.key) });
  const j = sub.toJSON();
  const { data: u } = await supabase.auth.getUser();
  const { error: e2 } = await supabase.from('push_subscriptions').upsert({
    endpoint: j.endpoint, player: u.user.id, p256dh: j.keys.p256dh, auth: j.keys.auth,
  });
  if (e2) throw new Error(e2.message);
}

export async function testPush() {
  const { data, error } = await supabase.functions.invoke('push', { body: { action: 'test' } });
  if (error) throw new Error('Échec de l’envoi');
  return data.sent;
}
