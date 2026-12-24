create table if not exists public.gv_youtube_mp3_downloads (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 youtube_url text not null,
 status text not null default 'queued' check(status in ('queued','processing','ready','failed','expired')),
 title text,duration_seconds integer,drive_file_id text,error_message text,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),expires_at timestamptz
);
alter table public.gv_youtube_mp3_downloads add column if not exists drive_file_id text;
alter table public.gv_youtube_mp3_downloads enable row level security;
drop policy if exists "GV MP3 users read own requests" on public.gv_youtube_mp3_downloads;
create policy "GV MP3 users read own requests" on public.gv_youtube_mp3_downloads for select to authenticated
 using(user_id=auth.uid() and (auth.jwt()->'app_metadata'->>'app_role')='admin');
drop policy if exists "GV MP3 users create own requests" on public.gv_youtube_mp3_downloads;
create policy "GV MP3 users create own requests" on public.gv_youtube_mp3_downloads for insert to authenticated
 with check(user_id=auth.uid() and (auth.jwt()->'app_metadata'->>'app_role')='admin');
