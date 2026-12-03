/* ==========================================================================
   Site & Cloud Configuration — Sayed Salah Al-Hadidi Sanctuary
   --------------------------------------------------------------------------
   1. Works immediately in Local Mode (IndexedDB) without any setup.
   2. To activate Cloud Storage (Supabase) for live GitHub + Vercel/Netlify:
      - Paste your Supabase Project URL and Anon Key below.
      - Run supabase/setup.sql once in your Supabase SQL Editor.
      - Create one Author account in Supabase Auth with the email below
        and password:  "salah-pin-" + YOUR_PIN  (e.g. "salah-pin-1950").
   ========================================================================== */

export const SITE_CONFIG = {
  // Paste your Supabase credentials here when deploying to Vercel / Netlify:
  supabaseUrl: '',       // e.g. 'https://your-project-id.supabase.co'
  supabaseAnonKey: '',   // e.g. 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...'

  // Storage bucket names (created automatically by supabase/setup.sql)
  audioBucket: 'voice-recordings',
  mediaBucket: 'author-media',

  // Author Auth identity mapped transparently behind Sayed Salah's simple PIN
  authorEmail: 'author@salah-al-hadidi.site',
  pinPasswordPrefix: 'salah-pin-',

  // Default PIN for local mode (Sayed Salah can change it anytime inside Studio)
  // Default PIN: 1950 (4–6 numeric digits)
  defaultPin: '1950'
};

export function isCloudConfigured() {
  return Boolean(
    SITE_CONFIG.supabaseUrl &&
    SITE_CONFIG.supabaseAnonKey &&
    SITE_CONFIG.supabaseUrl.startsWith('https://')
  );
}
