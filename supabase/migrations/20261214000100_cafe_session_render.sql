create table if not exists public.gv_cafe_render_jobs (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 title text not null,
 audio_path text not null,
 clip_paths jsonb not null,
 status text not null default 'queued' check(status in ('queued','processing','completed','failed')),
 progress integer not null default 0 check(progress between 0 and 100),
 output_path text,
 error_message text,
 created_at timestamptz not null default now(),
 started_at timestamptz,
 finished_at timestamptz
);
create index if not exists gv_cafe_render_jobs_user_created_idx on public.gv_cafe_render_jobs(user_id,created_at desc);
alter table public.gv_cafe_render_jobs enable row level security;
drop policy if exists "Cafe render admin read own jobs" on public.gv_cafe_render_jobs;
create policy "Cafe render admin read own jobs" on public.gv_cafe_render_jobs for select to authenticated using(user_id=auth.uid() and (auth.jwt()->'app_metadata'->>'app_role')='admin');
drop policy if exists "Cafe render admin create own jobs" on public.gv_cafe_render_jobs;
create policy "Cafe render admin create own jobs" on public.gv_cafe_render_jobs for insert to authenticated with check(user_id=auth.uid() and (auth.jwt()->'app_metadata'->>'app_role')='admin');
create or replace function public.gv_cafe_claim_render_job(p_job_id uuid)
returns table(id uuid,user_id uuid,title text,audio_path text,clip_paths jsonb)
language plpgsql security definer set search_path=public as $$
begin
 return query update public.gv_cafe_render_jobs j set status='processing',progress=greatest(j.progress,1),started_at=coalesce(j.started_at,now())
 where j.id=p_job_id and j.status='queued'
 returning j.id,j.user_id,j.title,j.audio_path,j.clip_paths;
end; $$;
revoke all on function public.gv_cafe_claim_render_job(uuid) from public,anon,authenticated;
grant execute on function public.gv_cafe_claim_render_job(uuid) to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
('gv-cafe-session-assets','gv-cafe-session-assets',false,524288000,array['audio/mpeg','audio/wav','audio/mp4','audio/x-m4a','audio/aac','audio/ogg','audio/flac','video/mp4','video/quicktime','video/webm'))
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
('gv-cafe-session-rendered','gv-cafe-session-rendered',false,524288000,array['video/mp4'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "Cafe Session upload own assets" on storage.objects;
create policy "Cafe Session upload own assets" on storage.objects for insert to authenticated with check(bucket_id='gv-cafe-session-assets' and (storage.foldername(name))[1]=auth.uid()::text and (auth.jwt()->'app_metadata'->>'app_role')='admin');
drop policy if exists "Cafe Session read own assets" on storage.objects;
create policy "Cafe Session read own assets" on storage.objects for select to authenticated using(bucket_id='gv-cafe-session-assets' and (storage.foldername(name))[1]=auth.uid()::text and (auth.jwt()->'app_metadata'->>'app_role')='admin');
drop policy if exists "Cafe Session read own rendered videos" on storage.objects;
create policy "Cafe Session read own rendered videos" on storage.objects for select to authenticated using(bucket_id='gv-cafe-session-rendered' and (storage.foldername(name))[1]=auth.uid()::text and (auth.jwt()->'app_metadata'->>'app_role')='admin');
