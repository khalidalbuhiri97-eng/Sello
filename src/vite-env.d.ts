interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly VITE_META_APP_ID?: string;
  readonly VITE_META_EMBEDDED_SIGNUP_CONFIG_ID?: string;
  readonly VITE_META_GRAPH_API_VERSION?: string;
  readonly [key: string]: string | boolean | undefined;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}


declare module '*.css';
