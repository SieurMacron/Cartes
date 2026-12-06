import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
});

// Appelle une fonction de la base et renvoie le résultat, ou lève une erreur en français.
export async function rpc(name, args = {}) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(cleanError(error.message));
  return data;
}

export function cleanError(msg = '') {
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Pas de connexion internet.';
  return msg.replace(/^.*?ERROR:\s*/, '');
}
