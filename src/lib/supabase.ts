import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

const isPlaceholderUrl =
  !supabaseUrl ||
  supabaseUrl.includes('your-project-id') ||
  supabaseUrl.includes('MY_') ||
  !supabaseUrl.startsWith('http');

const isPlaceholderKey =
  !supabaseAnonKey ||
  supabaseAnonKey.includes('your-supabase-anon-key') ||
  supabaseAnonKey.includes('MY_');

export const supabaseEnvStatus = {
  hasUrl: !isPlaceholderUrl,
  hasAnonKey: !isPlaceholderKey,
  isConfigured: !isPlaceholderUrl && !isPlaceholderKey,
  urlPreview: supabaseUrl ? `${supabaseUrl.slice(0, 28)}...` : '',
};

let clientInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!supabaseEnvStatus.isConfigured) {
    throw new Error('لم يتم ضبط متغيرات البيئة VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY.');
  }
  if (!clientInstance) {
    clientInstance = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return clientInstance;
}

export interface ServiceErrorInfo {
  message: string;
  isMissingTable: boolean;
  isRlsOrAuth: boolean;
}

export function classifySupabaseError(err: unknown): ServiceErrorInfo {
  const raw =
    err && typeof err === 'object'
      ? (err as { code?: string; message?: string; details?: string })
      : { message: String(err) };

  const code = raw.code ?? '';
  const msg = raw.message ?? 'حدث خطأ غير متوقع أثناء الاتصال بقاعدة البيانات';

  const isMissingTable =
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('Could not find the table');

  const isRlsOrAuth =
    code === '42501' ||
    msg.toLowerCase().includes('row-level security') ||
    msg.toLowerCase().includes('jwt') ||
    msg.toLowerCase().includes('apikey');

  return {
    message: msg,
    isMissingTable,
    isRlsOrAuth,
  };
}
