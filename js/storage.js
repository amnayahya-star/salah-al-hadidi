/* ==========================================================================
   Hybrid Storage Engine — Local IndexedDB + Live Supabase Cloud Backend
   - Automatically uses Supabase PostgreSQL + Storage when configured in
     js/config.js (ready for GitHub + Vercel / Netlify).
   - Falls back smoothly to IndexedDB for instant offline/local usage.
   - Supports Public vs. Author-Only Private recordings (isPrivate).
   ========================================================================== */

import { SEED_VOICE_ENTRIES, SEED_BOOKS } from './i18n.js';
import { SITE_CONFIG, isCloudConfigured } from './config.js';
import { AuthorAuth } from './auth.js';

const DB_NAME = 'SalahAlHadidiSanctuaryDB';
const DB_VERSION = 1;
const STORE_VOICES = 'voices';
const STORE_BOOKS = 'books';
const STORE_META = 'meta';

/* --------------------------------------------------------------------------
   IndexedDB Helpers (Local Mode)
   -------------------------------------------------------------------------- */
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_VOICES)) {
        db.createObjectStore(STORE_VOICES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BOOKS)) {
        db.createObjectStore(STORE_BOOKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetAll(storeName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(storeName, item) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(item);
    tx.oncomplete = () => resolve(item);
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(storeName, id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGetMeta(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).get(key);
    req.onsuccess = () => resolve(req.result ? req.result.value : null);
    req.onerror = () => reject(req.error);
  });
}

async function idbSetMeta(key, value) {
  return idbPut(STORE_META, { key, value });
}

/* --------------------------------------------------------------------------
   Supabase REST + Storage Helpers (Cloud Production Mode)
   -------------------------------------------------------------------------- */
function supabaseHeaders(extra = {}) {
  const token = AuthorAuth.getAccessToken();
  const headers = {
    apikey: SITE_CONFIG.supabaseAnonKey,
    ...extra
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  } else if (SITE_CONFIG.supabaseAnonKey.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${SITE_CONFIG.supabaseAnonKey}`;
  }
  return headers;
}

function mapVoiceFromCloud(row) {
  return {
    id: row.id,
    category: row.category,
    titleAr: row.title_ar,
    titleEn: row.title_en,
    noteAr: row.note_ar || '',
    noteEn: row.note_en || '',
    personAr: row.person_ar || '',
    personEn: row.person_en || '',
    skyMood: row.sky_mood || 'morning',
    duration: row.duration || 60,
    audioUrl: row.audio_url || '',
    storagePath: row.storage_path || '',
    waveform: Array.isArray(row.waveform) ? row.waveform : [],
    isPrivate: Boolean(row.is_private),
    isSample: Boolean(row.is_sample),
    samplePreset: row.sample_preset || 'skyMorning',
    createdAt: row.created_at
  };
}

function mapVoiceToCloud(entry) {
  return {
    id: entry.id,
    category: entry.category,
    title_ar: entry.titleAr,
    title_en: entry.titleEn || entry.titleAr,
    note_ar: entry.noteAr || '',
    note_en: entry.noteEn || '',
    person_ar: entry.personAr || '',
    person_en: entry.personEn || '',
    sky_mood: entry.skyMood || 'morning',
    duration: Math.round(entry.duration || 60),
    audio_url: entry.audioUrl || null,
    storage_path: entry.storagePath || null,
    waveform: entry.waveform || [],
    is_private: Boolean(entry.isPrivate),
    is_sample: Boolean(entry.isSample),
    sample_preset: entry.samplePreset || null,
    created_at: entry.createdAt || new Date().toISOString()
  };
}

function mapBookFromCloud(row) {
  return {
    id: row.id,
    titleAr: row.title_ar,
    titleEn: row.title_en || row.title_ar,
    year: row.year || '',
    pages: row.pages || '',
    cover: row.cover || 'assets/images/book-art-1.jpg',
    descAr: row.desc_ar || '',
    descEn: row.desc_en || row.desc_ar || '',
    excerptAr: row.excerpt_ar || '',
    excerptEn: row.excerpt_en || row.excerpt_ar || '',
    isSample: Boolean(row.is_sample)
  };
}

function mapBookToCloud(book) {
  return {
    id: book.id,
    title_ar: book.titleAr,
    title_en: book.titleEn || book.titleAr,
    year: book.year || '',
    pages: book.pages || '',
    cover: book.cover || 'assets/images/book-art-1.jpg',
    desc_ar: book.descAr || '',
    desc_en: book.descEn || book.descAr || '',
    excerpt_ar: book.excerptAr || '',
    excerpt_en: book.excerptEn || book.excerptAr || '',
    is_sample: Boolean(book.isSample)
  };
}

function inferAudioExt(blob) {
  const mime = (blob?.type || '').toLowerCase();
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  if (mime.includes('mp4') || mime.includes('m4a')) return 'm4a';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('ogg')) return 'ogg';
  return 'webm';
}

async function uploadToSupabaseBucket(bucket, path, blob) {
  const res = await fetch(
    `${SITE_CONFIG.supabaseUrl}/storage/v1/object/${bucket}/${path}`,
    {
      method: 'POST',
      headers: supabaseHeaders({
        'Content-Type': blob.type || 'application/octet-stream',
        'x-upsert': 'true'
      }),
      body: blob
    }
  );
  if (!res.ok) {
    throw new Error(`Cloud upload failed (${res.status})`);
  }
  return `${SITE_CONFIG.supabaseUrl}/storage/v1/object/public/${bucket}/${path}`;
}

/* --------------------------------------------------------------------------
   Unified Public API
   -------------------------------------------------------------------------- */
export const SanctuaryStorage = {
  isCloudMode() {
    return isCloudConfigured();
  },

  async init() {
    await AuthorAuth.ensureLocalPinInitialized();
    if (isCloudConfigured()) return;

    const seeded = await idbGetMeta('seeded_v1');
    if (!seeded) {
      for (const entry of SEED_VOICE_ENTRIES) {
        await idbPut(STORE_VOICES, { ...entry, isPrivate: false });
      }
      for (const book of SEED_BOOKS) {
        await idbPut(STORE_BOOKS, book);
      }
      await idbSetMeta('seeded_v1', true);
    }
  },

  async getVoices(includePrivate = false) {
    if (isCloudConfigured()) {
      const res = await fetch(
        `${SITE_CONFIG.supabaseUrl}/rest/v1/voices?select=*&order=created_at.desc`,
        { headers: supabaseHeaders() }
      );
      if (!res.ok) return SEED_VOICE_ENTRIES.map((v) => ({ ...v, isPrivate: false }));
      const rows = await res.json();
      if (!rows || rows.length === 0) {
        return SEED_VOICE_ENTRIES.map((v) => ({ ...v, isPrivate: false }));
      }
      const mapped = rows.map(mapVoiceFromCloud);
      return includePrivate ? mapped : mapped.filter((v) => !v.isPrivate);
    }

    const list = await idbGetAll(STORE_VOICES);
    const sorted = list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return includePrivate ? sorted : sorted.filter((v) => !v.isPrivate);
  },

  async saveVoice(entry) {
    if (isCloudConfigured()) {
      let audioUrl = entry.audioUrl || null;
      let storagePath = entry.storagePath || null;

      if (entry.audioBlob instanceof Blob) {
        const ext = inferAudioExt(entry.audioBlob);
        storagePath = `${entry.id}.${ext}`;
        audioUrl = await uploadToSupabaseBucket(
          SITE_CONFIG.audioBucket,
          storagePath,
          entry.audioBlob
        );
      }

      const payload = mapVoiceToCloud({ ...entry, audioUrl, storagePath });
      const res = await fetch(`${SITE_CONFIG.supabaseUrl}/rest/v1/voices`, {
        method: 'POST',
        headers: supabaseHeaders({
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates'
        }),
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('Failed to save voice to Supabase');
      return { ...entry, audioUrl, storagePath };
    }

    return idbPut(STORE_VOICES, entry);
  },

  async toggleVoicePrivacy(entry) {
    const updated = { ...entry, isPrivate: !entry.isPrivate };
    if (isCloudConfigured()) {
      const res = await fetch(
        `${SITE_CONFIG.supabaseUrl}/rest/v1/voices?id=eq.${encodeURIComponent(entry.id)}`,
        {
          method: 'PATCH',
          headers: supabaseHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ is_private: updated.isPrivate })
        }
      );
      if (!res.ok) throw new Error('Failed to update privacy');
      return updated;
    }
    return idbPut(STORE_VOICES, updated);
  },

  async deleteVoice(entry) {
    const id = typeof entry === 'string' ? entry : entry.id;
    if (isCloudConfigured()) {
      if (entry?.storagePath) {
        await fetch(
          `${SITE_CONFIG.supabaseUrl}/storage/v1/object/${SITE_CONFIG.audioBucket}/${entry.storagePath}`,
          { method: 'DELETE', headers: supabaseHeaders() }
        ).catch(() => {});
      }
      await fetch(
        `${SITE_CONFIG.supabaseUrl}/rest/v1/voices?id=eq.${encodeURIComponent(id)}`,
        { method: 'DELETE', headers: supabaseHeaders() }
      );
      return;
    }
    return idbDelete(STORE_VOICES, id);
  },

  async getBooks() {
    if (isCloudConfigured()) {
      try {
        const res = await fetch(
          `${SITE_CONFIG.supabaseUrl}/rest/v1/books?select=*&order=year.desc`,
          { headers: supabaseHeaders() }
        );
        if (!res.ok) return SEED_BOOKS;
        const rows = await res.json();
        if (rows.length > 0) return rows.map(mapBookFromCloud);

        const initialized = await getCloudMeta('books_initialized');
        return initialized === 'true' ? [] : SEED_BOOKS;
      } catch {
        return SEED_BOOKS;
      }
    }

    const list = await idbGetAll(STORE_BOOKS);
    return list.sort((a, b) => Number(b.year || 0) - Number(a.year || 0));
  },

  async uploadBookCover(bookId, file) {
    if (!file) return '';
    if (isCloudConfigured()) {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      return uploadToSupabaseBucket(
        SITE_CONFIG.mediaBucket,
        `book-covers/${bookId}-${Date.now()}.${ext}`,
        file
      );
    }
    return blobToDataUrl(file);
  },

  async saveBook(book) {
    if (isCloudConfigured()) {
      await ensureCloudBooksInitialized(book.id);
      const res = await fetch(`${SITE_CONFIG.supabaseUrl}/rest/v1/books`, {
        method: 'POST',
        headers: supabaseHeaders({
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates'
        }),
        body: JSON.stringify(mapBookToCloud(book))
      });
      if (!res.ok) throw new Error('Failed to save book');
      return book;
    }
    return idbPut(STORE_BOOKS, book);
  },

  async deleteBook(book) {
    const id = typeof book === 'string' ? book : book.id;
    if (isCloudConfigured()) {
      await ensureCloudBooksInitialized(id);

      // Delete custom cover from Supabase Storage if applicable
      const coverUrl = typeof book === 'object' ? book.cover || '' : '';
      const marker = `/storage/v1/object/public/${SITE_CONFIG.mediaBucket}/`;
      if (coverUrl.includes(marker)) {
        const storagePath = coverUrl.split(marker)[1];
        if (storagePath) {
          await fetch(
            `${SITE_CONFIG.supabaseUrl}/storage/v1/object/${SITE_CONFIG.mediaBucket}/${storagePath}`,
            { method: 'DELETE', headers: supabaseHeaders() }
          ).catch(() => {});
        }
      }

      const res = await fetch(
        `${SITE_CONFIG.supabaseUrl}/rest/v1/books?id=eq.${encodeURIComponent(id)}`,
        { method: 'DELETE', headers: supabaseHeaders() }
      );
      if (!res.ok) throw new Error('Failed to delete book');
      return;
    }
    return idbDelete(STORE_BOOKS, id);
  },

  async getPortrait() {
    if (isCloudConfigured()) {
      try {
        const res = await fetch(
          `${SITE_CONFIG.supabaseUrl}/rest/v1/site_meta?key=eq.author_portrait&select=value`,
          { headers: supabaseHeaders() }
        );
        if (!res.ok) return null;
        const rows = await res.json();
        return rows?.[0]?.value || null;
      } catch {
        return null;
      }
    }
    return idbGetMeta('author_portrait');
  },

  async savePortrait(fileOrDataUrl) {
    if (isCloudConfigured() && fileOrDataUrl instanceof File) {
      const ext = (fileOrDataUrl.name.split('.').pop() || 'jpg').toLowerCase();
      const publicUrl = await uploadToSupabaseBucket(
        SITE_CONFIG.mediaBucket,
        `portrait-${Date.now()}.${ext}`,
        fileOrDataUrl
      );
      await fetch(`${SITE_CONFIG.supabaseUrl}/rest/v1/site_meta`, {
        method: 'POST',
        headers: supabaseHeaders({
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates'
        }),
        body: JSON.stringify({ key: 'author_portrait', value: publicUrl })
      });
      return publicUrl;
    }

    const dataUrl =
      fileOrDataUrl instanceof Blob ? await blobToDataUrl(fileOrDataUrl) : fileOrDataUrl;
    await idbSetMeta('author_portrait', dataUrl);
    return dataUrl;
  },

  async restoreSamples() {
    for (const entry of SEED_VOICE_ENTRIES) {
      await this.saveVoice({ ...entry, isPrivate: false });
    }
    for (const book of SEED_BOOKS) {
      await this.saveBook(book);
    }
  },

  async exportArchiveJSON() {
    const voices = await this.getVoices(true);
    const books = await this.getBooks();
    const serializedVoices = await Promise.all(
      voices.map(async (v) => {
        if (v.audioBlob instanceof Blob) {
          const dataUrl = await blobToDataUrl(v.audioBlob);
          const { audioBlob, ...rest } = v;
          return { ...rest, audioDataUrl: dataUrl };
        }
        return v;
      })
    );
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        author: 'Sayed Salah Al-Hadidi',
        storageMode: isCloudConfigured() ? 'supabase' : 'local-indexeddb',
        voices: serializedVoices,
        books
      },
      null,
      2
    );
  }
};

async function getCloudMeta(key) {
  try {
    const res = await fetch(
      `${SITE_CONFIG.supabaseUrl}/rest/v1/site_meta?key=eq.${encodeURIComponent(key)}&select=value`,
      { headers: supabaseHeaders() }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    return rows?.[0]?.value || null;
  } catch {
    return null;
  }
}

async function setCloudMeta(key, value) {
  await fetch(`${SITE_CONFIG.supabaseUrl}/rest/v1/site_meta`, {
    method: 'POST',
    headers: supabaseHeaders({
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates'
    }),
    body: JSON.stringify({ key, value })
  });
}

async function ensureCloudBooksInitialized(excludeId = null) {
  const initialized = await getCloudMeta('books_initialized');
  if (initialized === 'true') return;

  const existingRes = await fetch(
    `${SITE_CONFIG.supabaseUrl}/rest/v1/books?select=id`,
    { headers: supabaseHeaders() }
  );
  const existing = existingRes.ok ? await existingRes.json() : [];

  if (existing.length === 0) {
    const toSeed = SEED_BOOKS.filter((b) => b.id !== excludeId).map(mapBookToCloud);
    if (toSeed.length > 0) {
      await fetch(`${SITE_CONFIG.supabaseUrl}/rest/v1/books`, {
        method: 'POST',
        headers: supabaseHeaders({
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates'
        }),
        body: JSON.stringify(toSeed)
      });
    }
  }
  await setCloudMeta('books_initialized', 'true');
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
