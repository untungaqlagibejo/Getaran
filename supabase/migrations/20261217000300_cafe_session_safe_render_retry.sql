create or replace function public.gv_cafe_requeue_render_job(p_job_id uuid)
returns boolean
language plpgsql
security definer
set search_path=public
as $$
declare
  requeued_id uuid;
begin
  if auth.uid() is null or (auth.jwt()->'app_metadata'->>'app_role') <> 'admin' then
    raise exception 'Akses admin tidak diizinkan.';
  end if;

  update public.gv_cafe_render_jobs
  set status='queued',
      progress=0,
      output_path=null,
      output_url=null,
      error_message=null,
      started_at=null,
      finished_at=null,
      lipsync_status='skipped',
      lipsync_progress=100,
      lipsync_error=null
  where id=p_job_id
    and user_id=auth.uid()
    and status='failed'
  returning id into requeued_id;

  return requeued_id is not null;
end;
$$;

revoke all on function public.gv_cafe_requeue_render_job(uuid) from public, anon;
grant execute on function public.gv_cafe_requeue_render_job(uuid) to authenticated;
