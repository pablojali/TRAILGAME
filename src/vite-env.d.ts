/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Supabase project URL, e.g. https://abcd.supabase.co (optional; see docs/SUPABASE_SETUP.md). */
  readonly VITE_SUPABASE_URL?: string
  /** Supabase anon/publishable key. Never a service-role or secret key. */
  readonly VITE_SUPABASE_ANON_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** package.json's version and the build's short commit id (vite.config.ts), for the launch screen. */
declare const __APP_VERSION__: string
declare const __APP_BUILD__: string
