create table if not exists public.gv_youtube_mp3_downloads (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 youtube_url text not null,
 status text not null default 'queued' check(status in ('queued','processing','ready','failed','expired')),
 title text,duration_seconds integer,file_path text,error_message text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),expires_at timestamptz
);
create index if not exists gv_youtube_mp3_downloads_user_created_idx on public.gv_youtube_mp3_downloads(user_id,created_at desc);
create index if not exists gv_youtube_mp3_downloads_expiry_idx on public.gv_youtube_mp3_downloads(expires_at) where status='ready';
alter table public.gv_youtube_mp3_downloads enable row level security;
drop policy if exists "GV MP3 users read own requests" on public.gv_youtube_mp3_downloads;
create policy "GV MP3 users read own requests" on public.gv_youtube_mp3_downloads for select to authenticated
 using(user_id=auth.uid() and (auth.jwt()->'app_metadata'->>'app_role')='admin');
drop policy if exists "GV MP3 users create own requests" on public.gv_youtube_mp3_downloads;
create policy "GV MP3 users create own requests" on public.gv_youtube_mp3_downloads for insert to authenticated
 with check(user_id=auth.uid() and (auth.jwt()->'app_metadata'->>'app_role')='admin');
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('gv-youtube-mp3-temp','gv-youtube-mp3-temp',false,262144000,array['audio/mpeg'])
 on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "GV MP3 users read own temporary audio" on storage.objects;
create policy "GV MP3 users read own temporary audio" on storage.objects for select to authenticated
 using(bucket_id='gv-youtube-mp3-temp' and (storage.foldername(name))[1]=auth.uid()::text and (auth.jwt()->'app_metadata'->>'app_role')='admin');
