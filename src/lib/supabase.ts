import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseKey = (
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || ''
).trim();

const configured = !!supabaseUrl && !!supabaseKey && /^https:\/\//.test(supabaseUrl);
export const supabaseEnvStatus = {
  hasUrl: !!supabaseUrl,
  hasAnonKey: !!supabaseKey,
  isConfigured: configured,
  urlPreview: supabaseUrl ? `${supabaseUrl.slice(0,28)}...` : '',
};
let client: SupabaseClient | null = null;
export function getSupabaseClient(): SupabaseClient {
  if (!configured) throw new Error('Supabase environment variables are missing.');
  if (!client) client = createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      // Each browser tab keeps its own Supabase session so admin and tenant accounts
      // can stay signed in independently in separate tabs of the same browser.
      storage: window.sessionStorage,
      storageKey: 'sello-tab-auth-session',
    },
    global: { headers: { 'x-application-name': 'sello-saas' } },
  });
  return client;
}
