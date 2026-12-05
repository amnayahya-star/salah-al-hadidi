/* ==========================================================================
   Main Application Controller — Sayed Salah Al-Hadidi Digital Sanctuary
   - Clean Public Visitor Experience (Zero clutter, Footer-only Author Gate)
   - Numeric PIN Auth Gate (4–6 digits) + Author Mode Bar
   - Private (Author-Only) vs. Public voice entries
   - Direct Deep-Link Sharing (?voice=<id>) with Web Share API / Clipboard
   - Hybrid Local IndexedDB + Live Supabase Cloud Backend
   ========================================================================== */

import { TRANSLATIONS } from './i18n.js';
import { SanctuaryStorage } from './storage.js';
import { AuthorAuth } from './auth.js';
import { isCloudConfigured } from './config.js';
import {
  SanctuaryAudioPlayer,
  VoiceRecorderController,
  formatTime,
  normalizeWaveform
} from './audioEngine.js';

const state = {
  lang: localStorage.getItem('salah_lang') || 'ar',
  isAuthor: false,
  activeCategory: 'all',
  searchQuery: '',
  highlightedVoiceId: null,
  voices: [],
  books: [],
  player: {
    track: null,
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    playbackRate: 1
  },
  studioSelectedCat: 'reflections',
  studioSelectedVis: 'public', // 'public' | 'private'
  pendingBlob: null,
  pendingDuration: 0,
  pendingWaveform: null,
  editingBookId: null,
  pendingBookCoverFile: null,
  bookCoverCleared: false,
  pinBuffer: ''
};

const ICONS = {
  play: `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v14l11-7-11-7z"/></svg>`,
  pause: `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`,
  playLarge: `<svg width="42" height="42" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v14l11-7-11-7z"/></svg>`,
  pauseLarge: `<svg width="42" height="42" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>`,
  cloud: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>`,
  person: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M20 21a8 8 0 0 0-16 0"/></svg>`,
  share: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>`,
  lock: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  unlock: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>`,
  edit: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  trash: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>`,
  pillars: [
    `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>`,
    `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg>`,
    `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>`
  ]
};

let audioPlayer;
let voiceRecorder;

/* --------------------------------------------------------------------------
   Helpers
   -------------------------------------------------------------------------- */
function t(path) {
  const parts = path.split('.');
  let cur = TRANSLATIONS[state.lang];
  for (const p of parts) {
    if (cur == null) return path;
    cur = cur[p];
  }
  return cur;
}

function getEntryTitle(entry) {
  return state.lang === 'en' ? entry.titleEn || entry.titleAr : entry.titleAr || entry.titleEn;
}

function getEntryNote(entry) {
  return state.lang === 'en' ? entry.noteEn || entry.noteAr || '' : entry.noteAr || entry.noteEn || '';
}

function getEntryPerson(entry) {
  return state.lang === 'en' ? entry.personEn || entry.personAr || '' : entry.personAr || entry.personEn || '';
}

function formatDate(iso) {
  try {
    return new Intl.DateTimeFormat(state.lang === 'ar' ? 'ar-IQ' : 'en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(message) {
  const shelf = document.getElementById('toastShelf');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  shelf.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(-6px)';
    el.style.transition = 'all 0.3s ease';
    setTimeout(() => el.remove(), 320);
  }, 3800);
}

/* --------------------------------------------------------------------------
   Author Mode & Data Refresh
   -------------------------------------------------------------------------- */
async function syncAuthorModeUI() {
  state.isAuthor = AuthorAuth.isAuthenticated();
  document.body.classList.toggle('is-author-mode', state.isAuthor);

  if (!state.isAuthor && state.activeCategory === 'private') {
    state.activeCategory = 'all';
  }

  const [voices, books] = await Promise.all([
    SanctuaryStorage.getVoices(state.isAuthor),
    SanctuaryStorage.getBooks()
  ]);
  state.voices = voices;
  state.books = books;

  updateStorageStatusPill();
  renderCategoryTabs();
  renderHeroFeatured();
  renderVoiceGrid();
  renderBooksGrid();
}

function updateStorageStatusPill() {
  const pill = document.getElementById('storageStatusPill');
  if (!pill) return;
  const cloud = isCloudConfigured();
  pill.className = `storage-status-pill ${cloud ? 'is-cloud' : 'is-local'}`;
  pill.textContent = cloud ? t('studio.storageCloudBadge') : t('studio.storageLocalBadge');

  const localHint = document.getElementById('pinLocalHint');
  if (localHint) {
    localHint.style.display = cloud ? 'none' : 'block';
  }
}

/* --------------------------------------------------------------------------
   Direct Deep-Link Share (?voice=<id>)
   -------------------------------------------------------------------------- */
async function shareVoiceEntry(entry) {
  if (!entry) return;
  if (entry.isPrivate) {
    showToast(t('sanctuary.sharePrivateToast'));
    return;
  }

  const url = `${window.location.origin}${window.location.pathname}?voice=${encodeURIComponent(entry.id)}`;
  const title = `${getEntryTitle(entry)} — ${t('brandName')}`;
  const text = getEntryNote(entry) || title;

  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch {
      // User dismissed or unsupported, fall through to clipboard
    }
  }

  try {
    await navigator.clipboard.writeText(url);
    showToast(t('sanctuary.shareCopiedToast'));
  } catch {
    const temp = document.createElement('input');
    temp.value = url;
    document.body.appendChild(temp);
    temp.select();
    document.execCommand('copy');
    temp.remove();
    showToast(t('sanctuary.shareCopiedToast'));
  }
}

function handleSharedVoiceDeepLink() {
  const params = new URLSearchParams(window.location.search);
  const voiceId = params.get('voice');
  if (!voiceId) return;

  const target = state.voices.find((v) => v.id === voiceId);
  if (!target) return;

  state.highlightedVoiceId = voiceId;
  state.activeCategory = 'all';
  renderCategoryTabs();
  renderVoiceGrid();

  setTimeout(() => {
    const card = document.querySelector(`[data-card-id="${CSS.escape(voiceId)}"]`);
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      showToast(t('sanctuary.sharedHighlightToast'));
    }
  }, 450);
}

/* --------------------------------------------------------------------------
   Apply Language & RTL/LTR
   -------------------------------------------------------------------------- */
function applyLanguage() {
  const isAr = state.lang === 'ar';
  document.documentElement.lang = state.lang;
  document.documentElement.dir = isAr ? 'rtl' : 'ltr';
  document.title = t('siteTitle');

  document.querySelector('.brand-mark')?.setAttribute('aria-label', t('brandName'));
  const portraitImg = document.getElementById('authorPortraitImg');
  if (portraitImg) {
    portraitImg.alt = isAr
      ? 'مكتب السيد صلاح الحديدي المطل على السماء الزرقاء'
      : 'Sayed Salah Al-Hadidi’s literary study overlooking a clear blue sky';
  }

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const val = t(key);
    if (typeof val === 'string') el.textContent = val;
  });

  document.getElementById('voiceSearchInput').placeholder = t('sanctuary.searchPlaceholder');
  document.getElementById('contactName').placeholder = t('contact.formNamePh');
  document.getElementById('contactEmail').placeholder = t('contact.formEmailPh');
  document.getElementById('contactMessage').placeholder = t('contact.formMessagePh');
  document.getElementById('voiceTitleInput').placeholder = t('studio.titlePh');
  document.getElementById('voicePersonInput').placeholder = t('studio.personPh');

  const topicSel = document.getElementById('contactTopic');
  topicSel.innerHTML = Object.entries(t('contact.topics'))
    .map(([k, label]) => `<option value="${k}">${label}</option>`)
    .join('');

  const moodSel = document.getElementById('voiceMoodSelect');
  moodSel.innerHTML = Object.entries(t('studio.skyMoods'))
    .map(([k, label]) => `<option value="${k}">${label}</option>`)
    .join('');

  document.getElementById('bioPillars').innerHTML = t('about.pillars')
    .map(
      (p, idx) => `
      <div class="pillar-card">
        <div class="pillar-icon">${ICONS.pillars[idx]}</div>
        <h3 class="pillar-title">${p.title}</h3>
        <p class="pillar-desc">${p.desc}</p>
      </div>`
    )
    .join('');

  document.getElementById('contactHighlights').innerHTML = t('contact.highlights')
    .map(
      (item) => `
      <li style="display:flex;align-items:center;gap:10px;">
        <span style="width:7px;height:7px;border-radius:50%;background:var(--gold-accent);flex-shrink:0;"></span>
        <span>${item}</span>
      </li>`
    )
    .join('');

  updateStorageStatusPill();
  renderCategoryTabs();
  renderHeroFeatured();
  renderVoiceGrid();
  renderBooksGrid();
  syncPlayerUI();
}

/* --------------------------------------------------------------------------
   Render Hero Featured Voice Card (Always picks newest PUBLIC entry)
   -------------------------------------------------------------------------- */
function renderHeroFeatured() {
  const container = document.getElementById('heroFeaturedCard');
  const featured = state.voices.find((v) => !v.isPrivate) || state.voices[0];
  if (!featured) {
    container.style.display = 'none';
    return;
  }
  container.style.display = 'block';

  const isCurrent = state.player.track?.id === featured.id;
  const isPlaying = isCurrent && state.player.isPlaying;
  const progressRatio = isCurrent && state.player.duration > 0
    ? state.player.currentTime / state.player.duration
    : 0;
  const moodLabel = t(`studio.skyMoods.${featured.skyMood || 'noon'}`);
  const bars = featured.waveform?.length ? featured.waveform : normalizeWaveform([], 26);

  container.innerHTML = `
    <div class="featured-label-row">
      <span class="featured-pill">${t('hero.featuredPill')}</span>
      <span class="featured-sky-tag">${ICONS.cloud} ${moodLabel}</span>
    </div>
    <h2 class="featured-title">${escapeHtml(getEntryTitle(featured))}</h2>
    <p class="featured-excerpt">${escapeHtml(getEntryNote(featured) || t('sanctuary.recordedTag'))}</p>
    <div class="featured-player-box">
      <button type="button" class="play-circle-btn ${isPlaying ? 'is-playing' : ''}" data-play-id="${featured.id}" aria-label="Play">
        ${isPlaying ? ICONS.pause : ICONS.play}
      </button>
      <div class="waveform-bars" data-wave-id="${featured.id}">
        ${bars
          .slice(0, 26)
          .map((h, i) => {
            const filled = i / 26 <= progressRatio;
            return `<span class="wave-bar ${filled ? 'is-filled' : ''}" style="height:${Math.max(18, h)}%"></span>`;
          })
          .join('')}
      </div>
      <span class="voice-duration">${formatTime(isCurrent ? state.player.currentTime : featured.duration)}</span>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;margin-top:14px;font-size:0.82rem;color:var(--ink-muted);gap:8px;flex-wrap:wrap;">
      <span>${t(`sanctuary.cats.${featured.category}`)} • ${formatDate(featured.createdAt)}</span>
      <div style="display:flex;align-items:center;gap:4px;">
        <button type="button" class="card-action-link" data-share-id="${featured.id}">
          ${ICONS.share} <span>${t('sanctuary.shareBtn')}</span>
        </button>
        <button type="button" class="card-action-link" data-cinema-id="${featured.id}">
          ${ICONS.cloud} <span>${t('sanctuary.skyModeBtn')}</span>
        </button>
      </div>
    </div>
  `;
}

/* --------------------------------------------------------------------------
   Render Category Filter Tabs (Adds "Private" shelf ONLY when Author Unlocked)
   -------------------------------------------------------------------------- */
function renderCategoryTabs() {
  const cats = state.isAuthor
    ? ['all', 'reflections', 'stories', 'memories', 'munajat', 'private']
    : ['all', 'reflections', 'stories', 'memories', 'munajat'];

  const container = document.getElementById('categoryTabs');
  container.innerHTML = cats
    .map((cat) => {
      let count = 0;
      if (cat === 'all') count = state.voices.length;
      else if (cat === 'private') count = state.voices.filter((v) => v.isPrivate).length;
      else count = state.voices.filter((v) => v.category === cat).length;

      const active = state.activeCategory === cat ? 'is-active' : '';
      return `
        <button type="button" class="cat-tab ${active}" role="tab" aria-selected="${active ? 'true' : 'false'}" data-filter-cat="${cat}">
          ${cat === 'private' ? ICONS.lock : ''}
          <span>${t(`sanctuary.cats.${cat}`)}</span>
          <span class="cat-count">${count}</span>
        </button>`;
    })
    .join('');
}

/* --------------------------------------------------------------------------
   Render Voice Sanctuary Grid
   -------------------------------------------------------------------------- */
function renderVoiceGrid() {
  const grid = document.getElementById('voiceGrid');
  const q = state.searchQuery.trim().toLowerCase();

  const filtered = state.voices.filter((entry) => {
    if (!state.isAuthor && entry.isPrivate) return false;
    if (state.activeCategory === 'private') {
      if (!entry.isPrivate) return false;
    } else if (state.activeCategory !== 'all' && entry.category !== state.activeCategory) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      entry.titleAr,
      entry.titleEn,
      entry.noteAr,
      entry.noteEn,
      entry.personAr,
      entry.personEn
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div style="grid-column:1/-1;text-align:center;padding:56px 24px;background:var(--bg-surface);border-radius:var(--radius-lg);border:1px dashed var(--border-medium);">
        <h3 class="font-serif" style="font-size:1.5rem;margin-bottom:8px;">${t('sanctuary.emptyTitle')}</h3>
        <p style="color:var(--ink-secondary);max-width:460px;margin-inline:auto;margin-bottom:20px;">${t('sanctuary.emptyDesc')}</p>
        ${
          state.isAuthor
            ? `<button type="button" class="btn btn--primary btn--sm" id="emptyStateRecordBtn">${t('sanctuary.recordCta')}</button>`
            : ''
        }
      </div>`;
    document.getElementById('emptyStateRecordBtn')?.addEventListener('click', () => openStudioModal('record'));
    return;
  }

  grid.innerHTML = filtered
    .map((entry) => {
      const isCurrent = state.player.track?.id === entry.id;
      const isPlaying = isCurrent && state.player.isPlaying;
      const ratio = isCurrent && state.player.duration > 0
        ? state.player.currentTime / state.player.duration
        : 0;
      const bars = entry.waveform?.length ? entry.waveform : normalizeWaveform([], 30);
      const person = getEntryPerson(entry);
      const moodLabel = t(`studio.skyMoods.${entry.skyMood || 'morning'}`);
      const isHighlighted = state.highlightedVoiceId === entry.id;

      return `
        <article class="voice-card ${isPlaying ? 'is-playing' : ''} ${entry.isPrivate ? 'is-private-entry' : ''} ${isHighlighted ? 'is-shared-highlight' : ''}" data-card-id="${entry.id}">
          <div class="voice-card-meta">
            <div class="voice-meta-left">
              <span class="voice-category-badge" data-cat="${entry.category}">
                ${t(`sanctuary.cats.${entry.category}`)}
              </span>
              ${
                entry.isPrivate
                  ? `<span class="voice-private-badge">${ICONS.lock} ${t('sanctuary.privateBadge')}</span>`
                  : entry.isSample
                  ? `<span class="voice-sample-tag">${t('sanctuary.sampleTag')}</span>`
                  : `<span class="voice-recorded-tag">${t('sanctuary.recordedTag')}</span>`
              }
            </div>
            <span class="voice-date">${formatDate(entry.createdAt)}</span>
          </div>

          <div class="voice-card-body">
            <h3>${escapeHtml(getEntryTitle(entry))}</h3>
            ${getEntryNote(entry) ? `<p class="voice-card-note">${escapeHtml(getEntryNote(entry))}</p>` : ''}
            <div class="voice-tags-row">
              <span class="voice-chip">${ICONS.cloud} ${moodLabel}</span>
              ${person ? `<span class="voice-chip">${ICONS.person} ${escapeHtml(person)}</span>` : ''}
            </div>
          </div>

          <div class="voice-player-strip">
            <button type="button" class="play-circle-btn ${isPlaying ? 'is-playing' : ''}" data-play-id="${entry.id}" aria-label="Play">
              ${isPlaying ? ICONS.pause : ICONS.play}
            </button>
            <div class="waveform-bars" data-wave-id="${entry.id}" title="Seek">
              ${bars
                .map((h, i) => {
                  const filled = i / bars.length <= ratio;
                  const pulse = isPlaying && Math.abs(i / bars.length - ratio) < 0.06;
                  return `<span class="wave-bar ${filled ? 'is-filled' : ''} ${pulse ? 'is-active-pulse' : ''}" style="height:${Math.max(18, h)}%"></span>`;
                })
                .join('')}
            </div>
            <span class="voice-duration">${formatTime(isCurrent ? state.player.currentTime : entry.duration)}</span>
          </div>

          <div class="voice-card-actions">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <button type="button" class="card-action-link" data-cinema-id="${entry.id}">
                ${ICONS.cloud}
                <span>${t('sanctuary.skyModeBtn')}</span>
              </button>
              ${
                !entry.isPrivate
                  ? `<button type="button" class="card-action-link" data-share-id="${entry.id}">
                      ${ICONS.share}
                      <span>${t('sanctuary.shareBtn')}</span>
                    </button>`
                  : ''
              }
            </div>

            ${
              state.isAuthor
                ? `<div style="display:flex;align-items:center;gap:4px;">
                    <button type="button" class="card-action-link" data-toggle-privacy-id="${entry.id}">
                      ${entry.isPrivate ? ICONS.unlock : ICONS.lock}
                      <span>${entry.isPrivate ? t('sanctuary.makePublicBtn') : t('sanctuary.makePrivateBtn')}</span>
                    </button>
                    <button type="button" class="card-action-link card-action-danger" data-delete-id="${entry.id}">
                      ${ICONS.trash}
                      <span>${t('sanctuary.deleteBtn')}</span>
                    </button>
                  </div>`
                : ''
            }
          </div>
        </article>`;
    })
    .join('');
}

/* --------------------------------------------------------------------------
   Render Books Library Grid & Studio Quick-Manage Books List
   -------------------------------------------------------------------------- */
function isCustomBookCover(cover) {
  return Boolean(cover && !cover.startsWith('assets/images/book-art-'));
}

function resolveDisplayCover(cover) {
  const src = cover || 'assets/images/book-art-1.jpg';
  if (/^assets\/images\/book-art-[1-3]\.jpg$/i.test(src)) {
    return src.replace(/\.jpg$/i, '.webp');
  }
  return src;
}

function renderBooksGrid() {
  const grid = document.getElementById('booksGrid');

  if (state.books.length === 0) {
    grid.innerHTML = `
      <div style="grid-column:1/-1;text-align:center;padding:52px 24px;background:var(--bg-surface);border-radius:var(--radius-lg);border:1px dashed var(--border-medium);">
        <h3 class="font-serif" style="font-size:1.5rem;margin-bottom:8px;">${t('books.emptyTitle')}</h3>
        <p style="color:var(--ink-secondary);max-width:460px;margin-inline:auto;margin-bottom:20px;">${t('books.emptyDesc')}</p>
        ${
          state.isAuthor
            ? `<button type="button" class="btn btn--primary btn--sm" id="emptyBooksAddBtn">${t('books.addBookBtn')}</button>`
            : ''
        }
      </div>`;
    document.getElementById('emptyBooksAddBtn')?.addEventListener('click', () => {
      resetBookForm();
      openStudioModal('books');
    });
    renderStudioBooksList();
    return;
  }

  grid.innerHTML = state.books
    .map((book) => {
      const title = state.lang === 'en' ? book.titleEn || book.titleAr : book.titleAr;
      const desc = state.lang === 'en' ? book.descEn || book.descAr : book.descAr;
      const cover = book.cover || 'assets/images/book-art-1.jpg';
      const displayCover = resolveDisplayCover(cover);
      const customCover = isCustomBookCover(cover);
      return `
        <article class="book-card">
          <div class="book-cover-stage ${customCover ? 'has-custom-cover' : ''}">
            <img src="${displayCover}" alt="${escapeHtml(title)}" loading="lazy" decoding="async" />
            <div class="book-cover-overlay"></div>
            <div class="book-cover-spine"></div>
            <div class="book-cover-typography">
              <div class="book-cover-author">${t('brandName')}</div>
              <div class="book-cover-title">${escapeHtml(title)}</div>
              <div class="book-cover-year">
                <span>${escapeHtml(book.year || '')}</span>
                <span>${escapeHtml(book.pages || '—')} ${t('books.pagesLabel')}</span>
              </div>
            </div>
          </div>
          <div class="book-info">
            <span class="voice-sample-tag" style="display:inline-block;margin-bottom:8px;">
              ${book.isSample ? t('books.sampleBookTag') : t('books.customBookTag')}
            </span>
            <h3>${escapeHtml(title)}</h3>
            <p>${escapeHtml(desc)}</p>
            <div class="book-card-footer">
              <button type="button" class="btn btn--outline btn--sm" data-book-id="${book.id}">
                ${t('books.readMore')}
              </button>
              ${
                state.isAuthor
                  ? `<div class="book-author-actions">
                      <button type="button" class="card-action-link" data-edit-book-id="${book.id}">
                        ${ICONS.edit}
                        <span>${t('books.editBtn')}</span>
                      </button>
                      <button type="button" class="card-action-link card-action-danger" data-delete-book-id="${book.id}">
                        ${ICONS.trash}
                        <span>${t('books.deleteBtn')}</span>
                      </button>
                    </div>`
                  : ''
              }
            </div>
          </div>
        </article>`;
    })
    .join('');

  renderStudioBooksList();
}

function renderStudioBooksList() {
  const wrap = document.getElementById('studioBooksListWrap');
  const listEl = document.getElementById('studioBooksList');
  if (!wrap || !listEl) return;

  if (state.books.length === 0) {
    wrap.style.display = 'none';
    return;
  }

  wrap.style.display = 'block';
  listEl.innerHTML = state.books
    .map((book) => {
      const title = state.lang === 'en' ? book.titleEn || book.titleAr : book.titleAr;
      const cover = resolveDisplayCover(book.cover);
      return `
        <div class="studio-book-row">
          <div class="studio-book-row-left">
            <img src="${cover}" alt="" class="studio-book-mini-cover" loading="lazy" decoding="async" />
            <div style="min-width:0;">
              <div class="studio-book-row-title">${escapeHtml(title)}</div>
              <div class="studio-book-row-meta">${escapeHtml(book.year || '—')} • ${escapeHtml(book.pages || '—')} ${t('books.pagesLabel')}</div>
            </div>
          </div>
          <div class="book-author-actions">
            <button type="button" class="card-action-link" data-edit-book-id="${book.id}">
              ${ICONS.edit}
              <span>${t('books.editBtn')}</span>
            </button>
            <button type="button" class="card-action-link card-action-danger" data-delete-book-id="${book.id}">
              ${ICONS.trash}
              <span>${t('books.deleteBtn')}</span>
            </button>
          </div>
        </div>`;
    })
    .join('');
}

function setBookCoverPreview(url) {
  const img = document.getElementById('bookCoverPreviewImg');
  const placeholder = document.getElementById('bookCoverPlaceholder');
  const clearBtn = document.getElementById('bookCoverClearBtn');
  if (!img || !placeholder || !clearBtn) return;

  if (url) {
    img.src = url;
    img.style.display = 'block';
    placeholder.style.display = 'none';
    clearBtn.style.display = 'inline-flex';
  } else {
    img.src = '';
    img.style.display = 'none';
    placeholder.style.display = 'block';
    clearBtn.style.display = 'none';
  }
}

function resetBookForm() {
  state.editingBookId = null;
  state.pendingBookCoverFile = null;
  state.bookCoverCleared = false;
  document.getElementById('addBookForm')?.reset();
  const coverInput = document.getElementById('bookCoverInput');
  if (coverInput) coverInput.value = '';
  setBookCoverPreview('');

  const banner = document.getElementById('bookEditBanner');
  if (banner) banner.style.display = 'none';

  const submitBtn = document.getElementById('saveBookSubmitBtn');
  if (submitBtn) {
    submitBtn.innerHTML = `<span data-i18n="studio.addBookSave">${t('studio.addBookSave')}</span>`;
  }
}

function startEditBook(bookId) {
  const book = state.books.find((b) => b.id === bookId);
  if (!book) return;

  state.editingBookId = book.id;
  state.pendingBookCoverFile = null;
  state.bookCoverCleared = false;

  document.getElementById('bookTitleArInput').value = book.titleAr || '';
  document.getElementById('bookTitleEnInput').value = book.titleEn || '';
  document.getElementById('bookYearInput').value = book.year || '';
  document.getElementById('bookPagesInput').value = book.pages || '';
  document.getElementById('bookDescInput').value = book.descAr || '';
  document.getElementById('bookExcerptInput').value = book.excerptAr || '';

  const coverInput = document.getElementById('bookCoverInput');
  if (coverInput) coverInput.value = '';
  setBookCoverPreview(isCustomBookCover(book.cover) ? book.cover : '');

  const banner = document.getElementById('bookEditBanner');
  document.getElementById('bookEditBannerTitle').textContent = ` ${book.titleAr}`;
  banner.style.display = 'flex';

  const submitBtn = document.getElementById('saveBookSubmitBtn');
  submitBtn.innerHTML = `<span>${t('studio.editBookSave')}</span>`;

  openStudioModal('books');
  document.querySelector('#studioModal .modal-dialog')?.scrollTo({ top: 0, behavior: 'smooth' });
}

/* --------------------------------------------------------------------------
   Sync Global Sticky Player & Sky Cinema UI
   -------------------------------------------------------------------------- */
function syncPlayerUI() {
  const { track, isPlaying, currentTime, duration, playbackRate } = state.player;
  const sticky = document.getElementById('stickyPlayer');

  if (!track) {
    sticky.classList.remove('is-visible');
    document.body.classList.remove('has-active-player');
    return;
  }

  sticky.classList.add('is-visible');
  document.body.classList.add('has-active-player');

  const title = getEntryTitle(track);
  const sub = `${t(`sanctuary.cats.${track.category}`)} • ${
    track.isSample ? t('player.sampleNotice') : t('player.liveNotice')
  }`;

  document.getElementById('stickyTitle').textContent = title;
  document.getElementById('stickySub').textContent = sub;
  document.getElementById('stickyPlayToggle').innerHTML = isPlaying ? ICONS.pause : ICONS.play;
  document.getElementById('stickyTimeCur').textContent = formatTime(currentTime);
  document.getElementById('stickyTimeDur').textContent = formatTime(duration);
  document.getElementById('stickySpeedBtn').textContent = `${playbackRate}x`;

  const pct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  document.getElementById('stickySeekRange').value = String(pct);

  const cinema = document.getElementById('skyCinemaModal');
  if (cinema.classList.contains('is-open')) {
    document.getElementById('cinemaTitle').textContent = title;
    document.getElementById('cinemaNote').textContent = getEntryNote(track) || t('hero.quote');
    document.getElementById('cinemaCatBadge').textContent = t(`sanctuary.cats.${track.category}`);
    document.getElementById('cinemaNotice').textContent = track.isSample
      ? t('player.sampleNotice')
      : t('player.liveNotice');
    document.getElementById('cinemaTimeCur').textContent = formatTime(currentTime);
    document.getElementById('cinemaTimeDur').textContent = formatTime(duration);
    document.getElementById('cinemaSeekRange').value = String(pct);
    const orb = document.getElementById('cinemaPlayOrb');
    orb.innerHTML = isPlaying ? ICONS.pauseLarge : ICONS.playLarge;
    orb.classList.toggle('is-playing', isPlaying);
  }

  updateCardWaveProgress(track.id, isPlaying, duration > 0 ? currentTime / duration : 0, currentTime);
}

function updateCardWaveProgress(trackId, isPlaying, ratio, currentTime) {
  document.querySelectorAll('[data-play-id]').forEach((btn) => {
    const id = btn.getAttribute('data-play-id');
    const active = id === trackId && isPlaying;
    btn.classList.toggle('is-playing', active);
    btn.innerHTML = active ? ICONS.pause : ICONS.play;
  });

  document.querySelectorAll('.voice-card').forEach((card) => {
    const id = card.getAttribute('data-card-id');
    card.classList.toggle('is-playing', id === trackId && isPlaying);
  });

  document.querySelectorAll(`[data-wave-id="${trackId}"]`).forEach((waveEl) => {
    const bars = waveEl.querySelectorAll('.wave-bar');
    bars.forEach((bar, i) => {
      const pos = i / bars.length;
      bar.classList.toggle('is-filled', pos <= ratio);
      bar.classList.toggle('is-active-pulse', isPlaying && Math.abs(pos - ratio) < 0.06);
    });
    const durEl = waveEl.parentElement?.querySelector('.voice-duration');
    if (durEl) durEl.textContent = formatTime(currentTime);
  });
}

/* --------------------------------------------------------------------------
   Numeric PIN Gate Modal Controller
   -------------------------------------------------------------------------- */
function renderPinDots(isError = false) {
  const dotsWrap = document.getElementById('pinDots');
  dotsWrap.classList.toggle('is-error', isError);
  const dots = dotsWrap.querySelectorAll('.pin-dot');
  dots.forEach((dot, idx) => {
    dot.classList.toggle('is-filled', idx < state.pinBuffer.length);
  });
}

function openPinGateModal() {
  if (AuthorAuth.isAuthenticated()) {
    openStudioModal('record');
    return;
  }
  state.pinBuffer = '';
  document.getElementById('pinErrorMsg').textContent = '';
  renderPinDots(false);
  updateStorageStatusPill();

  const modal = document.getElementById('pinGateModal');
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
}

function closePinGateModal() {
  state.pinBuffer = '';
  const modal = document.getElementById('pinGateModal');
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
}

async function submitPinAttempt() {
  const errEl = document.getElementById('pinErrorMsg');
  const remember = document.getElementById('pinRememberCheck').checked;
  const result = await AuthorAuth.verifyPin(state.pinBuffer, remember);

  if (!result.ok) {
    if (result.reason === 'FORMAT') errEl.textContent = t('gate.errorFormat');
    else if (result.reason === 'NETWORK') errEl.textContent = t('gate.errorNetwork');
    else errEl.textContent = t('gate.errorInvalid');
    renderPinDots(true);
    setTimeout(() => {
      state.pinBuffer = '';
      renderPinDots(false);
    }, 520);
    return;
  }

  closePinGateModal();
  await syncAuthorModeUI();
  showToast(t('gate.welcomeToast'));
  openStudioModal('record');
}

function setupPinGate() {
  document.getElementById('pinKeypad').addEventListener('click', (e) => {
    const digitBtn = e.target.closest('[data-digit]');
    if (digitBtn && state.pinBuffer.length < 6) {
      state.pinBuffer += digitBtn.getAttribute('data-digit');
      document.getElementById('pinErrorMsg').textContent = '';
      renderPinDots(false);
    }
  });

  document.getElementById('pinClearBtn').addEventListener('click', () => {
    state.pinBuffer = '';
    document.getElementById('pinErrorMsg').textContent = '';
    renderPinDots(false);
  });

  document.getElementById('pinBackspaceBtn').addEventListener('click', () => {
    state.pinBuffer = state.pinBuffer.slice(0, -1);
    renderPinDots(false);
  });

  document.getElementById('pinSubmitBtn').addEventListener('click', submitPinAttempt);
  document.getElementById('closePinGateBtn').addEventListener('click', closePinGateModal);
  document.getElementById('pinGateModal').addEventListener('click', (e) => {
    if (e.target.id === 'pinGateModal') closePinGateModal();
  });

  // Physical keyboard support while PIN modal is open (supports both 0-9 and Arabic ٠-٩)
  window.addEventListener('keydown', (e) => {
    const pinModal = document.getElementById('pinGateModal');
    if (!pinModal.classList.contains('is-open')) return;
    const normalizedDigit = e.key.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    if (/^\d$/.test(normalizedDigit) && state.pinBuffer.length < 6) {
      state.pinBuffer += normalizedDigit;
      document.getElementById('pinErrorMsg').textContent = '';
      renderPinDots(false);
    } else if (e.key === 'Backspace') {
      state.pinBuffer = state.pinBuffer.slice(0, -1);
      renderPinDots(false);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      submitPinAttempt();
    }
  });
}

/* --------------------------------------------------------------------------
   Modals: Sky Cinema, Studio, Book Reader
   -------------------------------------------------------------------------- */
function openSkyCinema(trackId) {
  let track = state.voices.find((v) => v.id === trackId) || state.player.track || state.voices[0];
  if (!track) return;
  if (state.player.track?.id !== track.id) {
    audioPlayer.playTrack(track);
  }
  const modal = document.getElementById('skyCinemaModal');
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');

  const cinemaVid = document.getElementById('cinemaSkyVideo');
  if (cinemaVid && shouldLoadAmbientVideo()) {
    hydrateSkyVideoSources(cinemaVid);
    cinemaVid.play().then(() => cinemaVid.classList.add('is-ready')).catch(() => {});
  }
  syncPlayerUI();
}

function closeSkyCinema() {
  const modal = document.getElementById('skyCinemaModal');
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
  document.getElementById('cinemaSkyVideo')?.pause();
}

function openStudioModal(initialTab = 'record') {
  if (!AuthorAuth.isAuthenticated()) {
    openPinGateModal();
    return;
  }
  const modal = document.getElementById('studioModal');
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  switchStudioTab(initialTab);
}

function closeStudioModal() {
  if (voiceRecorder && (voiceRecorder.state === 'recording' || voiceRecorder.state === 'paused')) {
    voiceRecorder.reset();
  }
  const modal = document.getElementById('studioModal');
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
}

function switchStudioTab(tabName) {
  document.querySelectorAll('.studio-tab').forEach((btn) => {
    btn.classList.toggle('is-active', btn.getAttribute('data-studio-tab') === tabName);
  });
  document.getElementById('studioPaneRecord').style.display = tabName === 'record' ? 'block' : 'none';
  document.getElementById('studioPaneBooks').style.display = tabName === 'books' ? 'block' : 'none';
  document.getElementById('studioPaneBackup').style.display = tabName === 'backup' ? 'block' : 'none';
}

function openBookModal(bookId) {
  const book = state.books.find((b) => b.id === bookId);
  if (!book) return;
  const title = state.lang === 'en' ? book.titleEn || book.titleAr : book.titleAr;
  const desc = state.lang === 'en' ? book.descEn || book.descAr : book.descAr;
  const excerpt = state.lang === 'en' ? book.excerptEn || book.excerptAr : book.excerptAr;

  document.getElementById('bookModalBadge').textContent = book.isSample
    ? t('books.sampleBookTag')
    : t('books.customBookTag');
  document.getElementById('bookModalTitle').textContent = title;
  document.getElementById('bookModalMeta').textContent = `${t('brandName')} • ${book.year || ''} • ${book.pages || '—'} ${t('books.pagesLabel')}`;
  document.getElementById('bookModalDesc').textContent = desc;
  document.getElementById('bookModalExcerpt').textContent = excerpt || t('hero.quote');

  const modal = document.getElementById('bookModal');
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
}

function closeBookModal() {
  const modal = document.getElementById('bookModal');
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
}

/* --------------------------------------------------------------------------
   Studio Recorder, Visibility, Books, PIN Change & Portrait
   -------------------------------------------------------------------------- */
function setupVoiceStudio() {
  const canvas = document.getElementById('liveWaveCanvas');
  const recBtn = document.getElementById('recMainBtn');
  const recTimer = document.getElementById('recTimer');
  const recStatus = document.getElementById('recStatusText');
  const activeCtrls = document.getElementById('recActiveControls');
  const pauseBtn = document.getElementById('recPauseBtn');
  const stopBtn = document.getElementById('recStopBtn');
  const previewBox = document.getElementById('recPreviewBox');
  const previewAudio = document.getElementById('recPreviewAudio');
  const retryBtn = document.getElementById('recRetryBtn');
  const fileInput = document.getElementById('audioFileInput');
  const uploadedName = document.getElementById('uploadedFileName');

  voiceRecorder = new VoiceRecorderController(canvas, (info) => {
    recTimer.textContent = formatTime(info.elapsedSec);
    if (info.state === 'recording') {
      recBtn.classList.add('is-recording');
      canvas.classList.add('is-active');
      recStatus.textContent = t('studio.recordingNow');
      activeCtrls.style.display = 'flex';
      pauseBtn.textContent = t('studio.btnPause');
      previewBox.style.display = 'none';
    } else if (info.state === 'paused') {
      recBtn.classList.remove('is-recording');
      canvas.classList.add('is-active');
      recStatus.textContent = t('studio.pausedNow');
      pauseBtn.textContent = t('studio.btnResume');
    } else if (info.state === 'ready' && info.blob) {
      recBtn.classList.remove('is-recording');
      canvas.classList.remove('is-active');
      activeCtrls.style.display = 'none';
      recStatus.textContent = t('studio.recordedReady');
      state.pendingBlob = info.blob;
      state.pendingDuration = info.elapsedSec;
      state.pendingWaveform = info.waveform;
      previewAudio.src = URL.createObjectURL(info.blob);
      previewBox.style.display = 'flex';
    } else {
      recBtn.classList.remove('is-recording');
      canvas.classList.remove('is-active');
      activeCtrls.style.display = 'none';
      previewBox.style.display = 'none';
      recStatus.textContent = t('studio.readyToRecord');
    }
  });

  recBtn.addEventListener('click', async () => {
    if (voiceRecorder.state === 'idle' || voiceRecorder.state === 'ready') {
      audioPlayer.pause();
      uploadedName.textContent = '';
      try {
        await voiceRecorder.start();
      } catch {
        showToast(t('studio.micDeniedToast'));
      }
    } else if (voiceRecorder.state === 'recording' || voiceRecorder.state === 'paused') {
      voiceRecorder.stop();
    }
  });

  pauseBtn.addEventListener('click', () => {
    if (voiceRecorder.state === 'recording') voiceRecorder.pause();
    else if (voiceRecorder.state === 'paused') voiceRecorder.resume();
  });

  stopBtn.addEventListener('click', () => voiceRecorder.stop());

  retryBtn.addEventListener('click', () => {
    state.pendingBlob = null;
    state.pendingDuration = 0;
    state.pendingWaveform = null;
    uploadedName.textContent = '';
    voiceRecorder.reset();
  });

  fileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    voiceRecorder.reset();
    state.pendingBlob = file;
    state.pendingWaveform = normalizeWaveform([], 30);
    uploadedName.textContent = file.name;

    const url = URL.createObjectURL(file);
    previewAudio.src = url;
    previewBox.style.display = 'flex';
    recStatus.textContent = t('studio.recordedReady');

    const tempAudio = new Audio(url);
    tempAudio.addEventListener('loadedmetadata', () => {
      state.pendingDuration = Math.max(1, Math.round(tempAudio.duration || 60));
      recTimer.textContent = formatTime(state.pendingDuration);
    });
  });

  // Category one-tap picker
  document.getElementById('studioCatPicker').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-cat]');
    if (!btn) return;
    state.studioSelectedCat = btn.getAttribute('data-pick-cat');
    document.querySelectorAll('[data-pick-cat]').forEach((b) => {
      b.classList.toggle('is-selected', b === btn);
    });
  });

  // Public / Private visibility picker
  document.getElementById('studioVisPicker').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-vis]');
    if (!btn) return;
    state.studioSelectedVis = btn.getAttribute('data-vis');
    document.querySelectorAll('[data-vis]').forEach((b) => {
      b.classList.toggle('is-selected', b === btn);
    });
  });

  // Publish Voice Entry
  document.getElementById('publishVoiceForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.pendingBlob) {
      showToast(t('studio.needAudioToast'));
      return;
    }

    const submitBtn = document.getElementById('publishVoiceBtn');
    const prevLabel = submitBtn.innerHTML;
    submitBtn.disabled = true;
    if (isCloudConfigured()) {
      submitBtn.textContent = t('studio.uploadingCloudText');
    }

    try {
      const rawTitle = document.getElementById('voiceTitleInput').value.trim();
      const rawPerson = document.getElementById('voicePersonInput').value.trim();
      const skyMood = document.getElementById('voiceMoodSelect').value || 'morning';
      const cat = state.studioSelectedCat;
      const isPrivate = state.studioSelectedVis === 'private';
      const nowIso = new Date().toISOString();

      const autoDateAr = new Intl.DateTimeFormat('ar-IQ', { day: 'numeric', month: 'long' }).format(new Date());
      const autoDateEn = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' }).format(new Date());

      const titleAr = rawTitle || `${TRANSLATIONS.ar.studio.autoTitlePrefix[cat]} — ${autoDateAr}`;
      const titleEn = rawTitle || `${TRANSLATIONS.en.studio.autoTitlePrefix[cat]} — ${autoDateEn}`;

      const entry = {
        id: `voice-${Date.now()}`,
        category: cat,
        titleAr,
        titleEn,
        noteAr: rawPerson ? `${TRANSLATIONS.ar.sanctuary.personPrefix} ${rawPerson}` : '',
        noteEn: rawPerson ? `${TRANSLATIONS.en.sanctuary.personPrefix} ${rawPerson}` : '',
        personAr: rawPerson,
        personEn: rawPerson,
        skyMood,
        duration: Math.max(1, state.pendingDuration || 10),
        createdAt: nowIso,
        isPrivate,
        isSample: false,
        audioBlob: state.pendingBlob,
        waveform: state.pendingWaveform || normalizeWaveform([], 30)
      };

      await SanctuaryStorage.saveVoice(entry);
      await syncAuthorModeUI();

      e.target.reset();
      state.pendingBlob = null;
      state.pendingDuration = 0;
      state.pendingWaveform = null;
      uploadedName.textContent = '';
      voiceRecorder.reset();

      closeStudioModal();
      showToast(t('studio.publishedToast'));
      document.getElementById('sanctuary').scrollIntoView({ behavior: 'smooth' });
    } catch {
      showToast(t('gate.errorNetwork'));
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = prevLabel;
    }
  });

  // Book Cover Image Picker & Clear
  document.getElementById('bookCoverInput').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    state.pendingBookCoverFile = file;
    state.bookCoverCleared = false;
    setBookCoverPreview(URL.createObjectURL(file));
  });

  document.getElementById('bookCoverClearBtn').addEventListener('click', () => {
    state.pendingBookCoverFile = null;
    state.bookCoverCleared = true;
    document.getElementById('bookCoverInput').value = '';
    setBookCoverPreview('');
  });

  document.getElementById('cancelBookEditBtn').addEventListener('click', resetBookForm);

  // Add or Edit Book Form (with Cloud Cover Upload)
  document.getElementById('addBookForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById('saveBookSubmitBtn');
    const prevHtml = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.textContent = t('studio.savingBookText');

    try {
      const isEditing = Boolean(state.editingBookId);
      const existing = isEditing ? state.books.find((b) => b.id === state.editingBookId) : null;
      const bookId = existing?.id || `book-${Date.now()}`;

      const titleAr = document.getElementById('bookTitleArInput').value.trim();
      const titleEn = document.getElementById('bookTitleEnInput').value.trim() || titleAr;
      const year = document.getElementById('bookYearInput').value.trim() || String(new Date().getFullYear());
      const pages = document.getElementById('bookPagesInput').value.trim() || '200';
      const descAr = document.getElementById('bookDescInput').value.trim();
      const excerptAr = document.getElementById('bookExcerptInput').value.trim();

      const artIndex = (state.books.length % 3) + 1;
      let cover = existing?.cover || `assets/images/book-art-${artIndex}.jpg`;

      if (state.pendingBookCoverFile) {
        cover = await SanctuaryStorage.uploadBookCover(bookId, state.pendingBookCoverFile);
      } else if (state.bookCoverCleared) {
        cover = `assets/images/book-art-${artIndex}.jpg`;
      }

      const book = {
        id: bookId,
        titleAr,
        titleEn,
        year,
        pages,
        cover,
        isSample: false,
        descAr,
        descEn: existing && existing.descEn && existing.descAr === descAr ? existing.descEn : descAr,
        excerptAr,
        excerptEn: existing && existing.excerptEn && existing.excerptAr === excerptAr ? existing.excerptEn : excerptAr
      };

      await SanctuaryStorage.saveBook(book);
      await syncAuthorModeUI();
      resetBookForm();
      closeStudioModal();
      showToast(isEditing ? t('studio.bookUpdatedToast') : t('studio.bookAddedToast'));
      document.getElementById('books').scrollIntoView({ behavior: 'smooth' });
    } catch {
      showToast(t('gate.errorNetwork'));
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = prevHtml;
    }
  });

  // Change PIN Form
  document.getElementById('changePinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const currentPin = document.getElementById('currentPinInput').value.trim();
    const newPin = document.getElementById('newPinInput').value.trim();

    const res = await AuthorAuth.changePin(currentPin, newPin);
    if (!res.ok) {
      if (res.reason === 'FORMAT') showToast(t('studio.pinInvalidFormatToast'));
      else showToast(t('studio.pinInvalidCurrentToast'));
      return;
    }
    e.target.reset();
    showToast(t('studio.pinChangedToast'));
  });

  // Export Backup JSON
  document.getElementById('exportBackupBtn').addEventListener('click', async () => {
    const json = await SanctuaryStorage.exportArchiveJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `salah-al-hadidi-sanctuary-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  // Restore Samples
  document.getElementById('restoreSamplesBtn').addEventListener('click', async () => {
    await SanctuaryStorage.restoreSamples();
    await syncAuthorModeUI();
    showToast(state.lang === 'ar' ? 'تمّت استعادة النماذج الافتراضية.' : 'Sample entries restored.');
  });

  // Custom Portrait Upload
  document.getElementById('portraitFileInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const savedUrl = await SanctuaryStorage.savePortrait(file);
    document.getElementById('authorPortraitImg').src = savedUrl;
    showToast(t('studio.portraitUpdatedToast'));
  });
}

/* --------------------------------------------------------------------------
   Global Event Listeners
   -------------------------------------------------------------------------- */
function bindEvents() {
  const header = document.getElementById('siteHeader');
  const onScroll = () => {
    header.classList.toggle('is-scrolled', window.scrollY > 36);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const toggleLang = () => {
    state.lang = state.lang === 'ar' ? 'en' : 'ar';
    localStorage.setItem('salah_lang', state.lang);
    applyLanguage();
  };
  document.getElementById('langToggleBtn').addEventListener('click', toggleLang);
  document.getElementById('mobileLangBtn').addEventListener('click', () => {
    toggleLang();
    closeMobileDrawer();
  });

  // Mobile Drawer
  const drawer = document.getElementById('mobileDrawer');
  const closeMobileDrawer = () => {
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
  };
  document.getElementById('mobileMenuBtn').addEventListener('click', () => {
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
  });
  document.getElementById('closeMobileDrawerBtn').addEventListener('click', closeMobileDrawer);
  drawer.addEventListener('click', (e) => {
    if (e.target === drawer) closeMobileDrawer();
  });
  document.querySelectorAll('.mobile-nav-link').forEach((a) =>
    a.addEventListener('click', closeMobileDrawer)
  );
  document.getElementById('mobileStudioBtn').addEventListener('click', () => {
    closeMobileDrawer();
    openStudioModal('record');
  });

  // Discreet Footer Author Gate + Author Bar Controls
  document.getElementById('authorGateFooterBtn').addEventListener('click', openPinGateModal);
  document.getElementById('authorBarRecordBtn').addEventListener('click', () => openStudioModal('record'));
  document.getElementById('authorBarBooksBtn').addEventListener('click', () => {
    resetBookForm();
    openStudioModal('books');
  });
  document.getElementById('authorBarSettingsBtn').addEventListener('click', () => openStudioModal('backup'));
  document.getElementById('authorBarLockBtn').addEventListener('click', async () => {
    AuthorAuth.logout();
    resetBookForm();
    closeStudioModal();
    await syncAuthorModeUI();
    showToast(t('footer.lockedToast'));
  });

  document.getElementById('sanctuaryRecordBtn').addEventListener('click', () => openStudioModal('record'));
  document.getElementById('addBookOpenBtn').addEventListener('click', () => {
    resetBookForm();
    openStudioModal('books');
  });
  document.getElementById('closeStudioBtn').addEventListener('click', closeStudioModal);
  document.getElementById('studioModal').addEventListener('click', (e) => {
    if (e.target.id === 'studioModal') closeStudioModal();
  });

  document.querySelectorAll('.studio-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchStudioTab(btn.getAttribute('data-studio-tab')));
  });

  // Category filter tabs & Footer category jumps
  document.getElementById('categoryTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter-cat]');
    if (!btn) return;
    state.activeCategory = btn.getAttribute('data-filter-cat');
    renderCategoryTabs();
    renderVoiceGrid();
  });

  document.querySelectorAll('.footer-cat-jump').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeCategory = btn.getAttribute('data-cat');
      renderCategoryTabs();
      renderVoiceGrid();
      document.getElementById('sanctuary').scrollIntoView({ behavior: 'smooth' });
    });
  });

  document.getElementById('voiceSearchInput').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderVoiceGrid();
  });

  // Delegated Actions (Play, Seek, Sky Mode, Share, Privacy Toggle, Delete, Book Reader)
  document.body.addEventListener('click', async (e) => {
    const playBtn = e.target.closest('[data-play-id]');
    if (playBtn) {
      const id = playBtn.getAttribute('data-play-id');
      const track = state.voices.find((v) => v.id === id);
      if (track) audioPlayer.playTrack(track);
      return;
    }

    const waveEl = e.target.closest('[data-wave-id]');
    if (waveEl) {
      const id = waveEl.getAttribute('data-wave-id');
      const track = state.voices.find((v) => v.id === id);
      if (!track) return;
      const rect = waveEl.getBoundingClientRect();
      let clickRatio = (e.clientX - rect.left) / rect.width;
      if (document.documentElement.dir === 'rtl') clickRatio = 1 - clickRatio;
      clickRatio = Math.max(0, Math.min(1, clickRatio));
      if (state.player.track?.id !== track.id) audioPlayer.playTrack(track);
      audioPlayer.seek(clickRatio * (state.player.duration || track.duration || 60));
      return;
    }

    const cinemaBtn = e.target.closest('[data-cinema-id]');
    if (cinemaBtn) {
      openSkyCinema(cinemaBtn.getAttribute('data-cinema-id'));
      return;
    }

    const shareBtn = e.target.closest('[data-share-id]');
    if (shareBtn) {
      const id = shareBtn.getAttribute('data-share-id');
      const entry = state.voices.find((v) => v.id === id);
      if (entry) shareVoiceEntry(entry);
      return;
    }

    const privacyBtn = e.target.closest('[data-toggle-privacy-id]');
    if (privacyBtn && state.isAuthor) {
      const id = privacyBtn.getAttribute('data-toggle-privacy-id');
      const entry = state.voices.find((v) => v.id === id);
      if (!entry) return;
      const updated = await SanctuaryStorage.toggleVoicePrivacy(entry);
      await syncAuthorModeUI();
      showToast(
        updated.isPrivate
          ? t('sanctuary.privacyUpdatedPrivate')
          : t('sanctuary.privacyUpdatedPublic')
      );
      return;
    }

    const delBtn = e.target.closest('[data-delete-id]');
    if (delBtn && state.isAuthor) {
      const id = delBtn.getAttribute('data-delete-id');
      const entry = state.voices.find((v) => v.id === id);
      if (!entry || !confirm(t('sanctuary.confirmDelete'))) return;
      if (state.player.track?.id === id) audioPlayer.stop();
      await SanctuaryStorage.deleteVoice(entry);
      await syncAuthorModeUI();
      return;
    }

    const editBookBtn = e.target.closest('[data-edit-book-id]');
    if (editBookBtn && state.isAuthor) {
      startEditBook(editBookBtn.getAttribute('data-edit-book-id'));
      return;
    }

    const delBookBtn = e.target.closest('[data-delete-book-id]');
    if (delBookBtn && state.isAuthor) {
      const id = delBookBtn.getAttribute('data-delete-book-id');
      const book = state.books.find((b) => b.id === id);
      if (!book || !confirm(t('books.confirmDelete'))) return;
      try {
        await SanctuaryStorage.deleteBook(book);
        if (state.editingBookId === id) resetBookForm();
        await syncAuthorModeUI();
        showToast(t('studio.bookDeletedToast'));
      } catch {
        showToast(t('gate.errorNetwork'));
      }
      return;
    }

    const bookBtn = e.target.closest('[data-book-id]');
    if (bookBtn) {
      openBookModal(bookBtn.getAttribute('data-book-id'));
    }
  });

  // Sticky Player Controls
  document.getElementById('stickyPlayToggle').addEventListener('click', () => {
    if (state.player.isPlaying) audioPlayer.pause();
    else audioPlayer.resume();
  });
  document.getElementById('stickyBack15').addEventListener('click', () => audioPlayer.skip(-15));
  document.getElementById('stickyFwd15').addEventListener('click', () => audioPlayer.skip(15));
  document.getElementById('stickySpeedBtn').addEventListener('click', () => audioPlayer.cycleSpeed());
  document.getElementById('stickyCloseBtn').addEventListener('click', () => audioPlayer.stop());
  document.getElementById('stickySkyModeBtn').addEventListener('click', () => openSkyCinema());
  document.getElementById('stickyShareBtn').addEventListener('click', () => {
    if (state.player.track) shareVoiceEntry(state.player.track);
  });
  document.getElementById('openSkyCinemaHeroBtn').addEventListener('click', () => openSkyCinema());

  document.getElementById('stickySeekRange').addEventListener('input', (e) => {
    const pct = Number(e.target.value) / 100;
    audioPlayer.seek(pct * state.player.duration);
  });

  // Sky Cinema Controls
  document.getElementById('closeSkyCinemaBtn').addEventListener('click', closeSkyCinema);
  document.getElementById('cinemaShareBtn').addEventListener('click', () => {
    if (state.player.track) shareVoiceEntry(state.player.track);
  });
  document.getElementById('cinemaPlayOrb').addEventListener('click', () => {
    if (state.player.isPlaying) audioPlayer.pause();
    else audioPlayer.resume();
  });
  document.getElementById('cinemaSeekRange').addEventListener('input', (e) => {
    const pct = Number(e.target.value) / 100;
    audioPlayer.seek(pct * state.player.duration);
  });

  // Book Modal Close
  document.getElementById('closeBookModalBtn').addEventListener('click', closeBookModal);
  document.getElementById('bookModalDoneBtn').addEventListener('click', closeBookModal);
  document.getElementById('bookModal').addEventListener('click', (e) => {
    if (e.target.id === 'bookModal') closeBookModal();
  });

  // Contact Form Submission
  document.getElementById('contactForm').addEventListener('submit', (e) => {
    e.preventDefault();
    e.target.reset();
    showToast(t('contact.sentToast'));
  });

  // Hash shortcut /#author opens PIN gate directly
  const checkAuthorHash = () => {
    if (window.location.hash === '#author') {
      openPinGateModal();
    }
  };
  window.addEventListener('hashchange', checkAuthorHash);
  checkAuthorHash();

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeSkyCinema();
      closeStudioModal();
      closePinGateModal();
      closeBookModal();
      closeMobileDrawer();
    }
  });
}

function setupScrollReveal() {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 }
  );
  document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));
}

function shouldLoadAmbientVideo() {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return false;
  }
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (conn) {
    if (conn.saveData) return false;
    if (conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g') return false;
  }
  return true;
}

function hydrateSkyVideoSources(videoEl) {
  if (!videoEl || videoEl.dataset.hydrated === '1') return;
  const webm = videoEl.dataset.srcWebm;
  const mp4 = videoEl.dataset.srcMp4;
  const canWebm = Boolean(webm && videoEl.canPlayType && videoEl.canPlayType('video/webm; codecs="vp9"'));
  const primarySrc = canWebm ? webm : mp4;
  if (!primarySrc) return;

  videoEl.muted = true;
  videoEl.defaultMuted = true;
  videoEl.playsInline = true;
  videoEl.preload = 'auto';

  if (canWebm && mp4) {
    videoEl.addEventListener(
      'error',
      () => {
        if (videoEl.dataset.fallbackTried === '1') return;
        videoEl.dataset.fallbackTried = '1';
        videoEl.src = mp4;
        videoEl.play().catch(() => {});
      },
      { once: true }
    );
  }

  videoEl.src = primarySrc;
  videoEl.dataset.hydrated = '1';
}

function setupSkyVideos() {
  const heroVideo = document.getElementById('heroSkyVideo');
  if (!heroVideo || !shouldLoadAmbientVideo()) return;

  const heroSection = heroVideo.closest('.hero');
  let heroInView = true;

  const markReady = () => {
    heroVideo.classList.add('is-ready');
    heroSection?.classList.add('is-video-playing');
  };

  heroVideo.addEventListener('playing', markReady, { once: true });
  heroVideo.addEventListener('loadeddata', markReady, { once: true });
  heroVideo.addEventListener('canplay', markReady, { once: true });

  const startHeroVideo = () => {
    hydrateSkyVideoSources(heroVideo);
    if (heroVideo.readyState >= 2) {
      markReady();
    }
    if (heroInView && !document.hidden) {
      heroVideo.play().then(markReady).catch(() => {});
    }
  };

  // Defer video network fetch slightly so hero image, fonts, and cloud data paint first
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(startHeroVideo, { timeout: 250 });
  } else {
    window.setTimeout(startHeroVideo, 120);
  }

  // Save CPU/battery by pausing hero video when scrolled out of view or tab is hidden
  if (heroSection && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          heroInView = entry.isIntersecting;
          if (heroVideo.dataset.hydrated !== '1') return;
          if (heroInView && !document.hidden) {
            heroVideo.play().catch(() => {});
          } else {
            heroVideo.pause();
          }
        });
      },
      { threshold: 0.05 }
    );
    io.observe(heroSection);
  }

  document.addEventListener('visibilitychange', () => {
    if (heroVideo.dataset.hydrated !== '1') return;
    if (document.hidden) {
      heroVideo.pause();
    } else if (heroInView) {
      heroVideo.play().catch(() => {});
    }
  });
}

/* --------------------------------------------------------------------------
   Boot Sequence
   -------------------------------------------------------------------------- */
async function init() {
  await SanctuaryStorage.init();

  audioPlayer = new SanctuaryAudioPlayer((playerState) => {
    state.player = playerState;
    syncPlayerUI();
  });

  setupPinGate();
  setupVoiceStudio();
  bindEvents();
  applyLanguage();
  setupScrollReveal();
  setupSkyVideos();

  // Fetch cloud portrait + voices + books in parallel instead of blocking first paint
  const [savedPortrait] = await Promise.all([
    SanctuaryStorage.getPortrait(),
    syncAuthorModeUI()
  ]);

  if (savedPortrait) {
    document.getElementById('authorPortraitImg').src = savedPortrait;
  }

  handleSharedVoiceDeepLink();
}

init();
