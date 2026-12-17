insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('gv-cafe-session-rendered','gv-cafe-session-rendered',false,524288000,array['video/mp4'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "Cafe Session read own rendered videos" on storage.objects;
create policy "Cafe Session read own rendered videos"
on storage.objects for select to authenticated
using (
  bucket_id='gv-cafe-session-rendered'
  and (storage.foldername(name))[1]=auth.uid()::text
  and (auth.jwt()->'app_metadata'->>'app_role')='admin'
);
