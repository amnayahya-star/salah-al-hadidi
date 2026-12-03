-- ============================================================================
-- Supabase Production Setup — Sayed Salah Al-Hadidi Voice Sanctuary
-- Run this entire script ONCE inside Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- 1. Voice Recordings Table (Reflections, Stories, Memories, Munajat)
create table if not exists public.voices (
  id text primary key,
  category text not null check (category in ('reflections', 'stories', 'memories', 'munajat')),
  title_ar text not null,
  title_en text,
  note_ar text default '',
  note_en text default '',
  person_ar text default '',
  person_en text default '',
  sky_mood text default 'morning',
  duration integer default 60,
  audio_url text,
  storage_path text,
  waveform jsonb default '[]'::jsonb,
  is_private boolean not null default false,
  is_sample boolean not null default false,
  sample_preset text,
  created_at timestamptz not null default now()
);

-- 2. Published Books Table
create table if not exists public.books (
  id text primary key,
  title_ar text not null,
  title_en text,
  year text,
  pages text,
  cover text,
  desc_ar text default '',
  desc_en text default '',
  excerpt_ar text default '',
  excerpt_en text default '',
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

-- 3. Author Profile / Portrait Metadata Table
create table if not exists public.site_meta (
  key text primary key,
  value text,
  updated_at timestamptz not null default now()
);

-- 4. Enable Row-Level Security (RLS) so visitors can ONLY listen to public items
grant usage on schema public to anon, authenticated;
grant select on public.voices, public.books, public.site_meta to anon;
grant select, insert, update, delete on public.voices, public.books, public.site_meta to authenticated;

alter table public.voices enable row level security;
alter table public.books enable row level security;
alter table public.site_meta enable row level security;

-- Public visitors can read ONLY non-private voice recordings
drop policy if exists "Public can listen to public voices" on public.voices;
create policy "Public can listen to public voices"
  on public.voices for select
  using (is_private = false or auth.role() = 'authenticated');

-- Only the signed-in Author (Sayed Salah) can add, edit, or delete recordings
drop policy if exists "Author manages all voices" on public.voices;
create policy "Author manages all voices"
  on public.voices for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

-- Public visitors can read all books & portrait
drop policy if exists "Public can read books" on public.books;
create policy "Public can read books"
  on public.books for select
  using (true);

drop policy if exists "Author manages books" on public.books;
create policy "Author manages books"
  on public.books for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

drop policy if exists "Public can read site meta" on public.site_meta;
create policy "Public can read site meta"
  on public.site_meta for select
  using (true);

drop policy if exists "Author manages site meta" on public.site_meta;
create policy "Author manages site meta"
  on public.site_meta for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

-- 5. Storage Buckets for Audio Recordings & Author Portrait
insert into storage.buckets (id, name, public)
values ('voice-recordings', 'voice-recordings', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('author-media', 'author-media', true)
on conflict (id) do nothing;

-- Public read access for uploaded audio & portrait media
drop policy if exists "Public audio stream access" on storage.objects;
create policy "Public audio stream access"
  on storage.objects for select
  using (bucket_id in ('voice-recordings', 'author-media'));

-- Only signed-in Author can upload, update, or delete audio & media files
drop policy if exists "Author uploads audio and media" on storage.objects;
create policy "Author uploads audio and media"
  on storage.objects for insert
  with check (
    bucket_id in ('voice-recordings', 'author-media')
    and auth.role() = 'authenticated'
  );

drop policy if exists "Author updates audio and media" on storage.objects;
create policy "Author updates audio and media"
  on storage.objects for update
  using (
    bucket_id in ('voice-recordings', 'author-media')
    and auth.role() = 'authenticated'
  );

drop policy if exists "Author deletes audio and media" on storage.objects;
create policy "Author deletes audio and media"
  on storage.objects for delete
  using (
    bucket_id in ('voice-recordings', 'author-media')
    and auth.role() = 'authenticated'
  );
