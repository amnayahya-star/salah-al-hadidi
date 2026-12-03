/* ==========================================================================
   Author PIN Authentication Layer
   - Local Mode: Salted SHA-256 PIN verification (4–6 numeric digits)
   - Cloud Mode (Supabase): Transparently maps Sayed Salah's simple PIN to
     a real Supabase Auth JWT session protected by Row-Level Security (RLS).
   ========================================================================== */

import { SITE_CONFIG, isCloudConfigured } from './config.js';

const STORAGE_KEY_PIN_HASH = 'salah_author_pin_hash_v1';
const STORAGE_KEY_SESSION = 'salah_author_session_v1';
const PIN_SALT = 'salah-al-hadidi-clear-sky-v1::';

async function sha256(text) {
  if (window.crypto?.subtle) {
    const buf = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback hash if crypto.subtle unavailable
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function readStoredSession() {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY_SESSION) ||
      sessionStorage.getItem(STORAGE_KEY_SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed.expiresAt && Date.now() > parsed.expiresAt) {
      clearStoredSession();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function saveStoredSession(session, rememberDevice) {
  clearStoredSession();
  const target = rememberDevice ? localStorage : sessionStorage;
  target.setItem(STORAGE_KEY_SESSION, JSON.stringify(session));
}

function clearStoredSession() {
  localStorage.removeItem(STORAGE_KEY_SESSION);
  sessionStorage.removeItem(STORAGE_KEY_SESSION);
}

export const AuthorAuth = {
  async ensureLocalPinInitialized() {
    if (!localStorage.getItem(STORAGE_KEY_PIN_HASH)) {
      const hash = await sha256(PIN_SALT + SITE_CONFIG.defaultPin);
      localStorage.setItem(STORAGE_KEY_PIN_HASH, hash);
    }
  },

  isAuthenticated() {
    const session = readStoredSession();
    return Boolean(session && session.authenticated);
  },

  getAccessToken() {
    const session = readStoredSession();
    return session?.accessToken || null;
  },

  async verifyPin(pin, rememberDevice = true) {
    const cleanPin = String(pin || '').trim();
    if (!/^\d{4,6}$/.test(cleanPin)) {
      return { ok: false, reason: 'FORMAT' };
    }

    // Cloud Mode: Real Supabase Auth sign-in behind the simple PIN
    if (isCloudConfigured()) {
      const candidates = [`${SITE_CONFIG.pinPasswordPrefix}${cleanPin}`];
      if (cleanPin.length >= 6) {
        candidates.push(cleanPin);
      }

      try {
        for (const password of candidates) {
          const res = await fetch(
            `${SITE_CONFIG.supabaseUrl}/auth/v1/token?grant_type=password`,
            {
              method: 'POST',
              headers: {
                apikey: SITE_CONFIG.supabaseAnonKey,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                email: SITE_CONFIG.authorEmail,
                password
              })
            }
          );

          if (res.ok) {
            const data = await res.json();
            const expiresInMs = (data.expires_in || 3600) * 1000;
            saveStoredSession(
              {
                authenticated: true,
                mode: 'cloud',
                accessToken: data.access_token,
                refreshToken: data.refresh_token,
                expiresAt: Date.now() + expiresInMs - 60_000
              },
              rememberDevice
            );
            return { ok: true, mode: 'cloud' };
          }
        }
        return { ok: false, reason: 'INVALID' };
      } catch {
        return { ok: false, reason: 'NETWORK' };
      }
    }

    // Local Mode: Verify against salted SHA-256 PIN hash
    await this.ensureLocalPinInitialized();
    const expectedHash = localStorage.getItem(STORAGE_KEY_PIN_HASH);
    const candidateHash = await sha256(PIN_SALT + cleanPin);
    if (candidateHash !== expectedHash) {
      return { ok: false, reason: 'INVALID' };
    }

    saveStoredSession(
      {
        authenticated: true,
        mode: 'local',
        expiresAt: rememberDevice ? Date.now() + 30 * 24 * 3600 * 1000 : null
      },
      rememberDevice
    );
    return { ok: true, mode: 'local' };
  },

  async changePin(currentPin, newPin) {
    const cleanNew = String(newPin || '').trim();
    if (!/^\d{4,6}$/.test(cleanNew)) {
      return { ok: false, reason: 'FORMAT' };
    }

    if (isCloudConfigured()) {
      const token = this.getAccessToken();
      if (!token) return { ok: false, reason: 'UNAUTHORIZED' };
      try {
        const res = await fetch(`${SITE_CONFIG.supabaseUrl}/auth/v1/user`, {
          method: 'PUT',
          headers: {
            apikey: SITE_CONFIG.supabaseAnonKey,
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            password: `${SITE_CONFIG.pinPasswordPrefix}${cleanNew}`
          })
        });
        if (!res.ok) return { ok: false, reason: 'FAILED' };
        return { ok: true };
      } catch {
        return { ok: false, reason: 'NETWORK' };
      }
    }

    const check = await this.verifyPin(currentPin, true);
    if (!check.ok) return { ok: false, reason: 'INVALID_CURRENT' };

    const nextHash = await sha256(PIN_SALT + cleanNew);
    localStorage.setItem(STORAGE_KEY_PIN_HASH, nextHash);
    return { ok: true };
  },

  logout() {
    clearStoredSession();
  }
};
