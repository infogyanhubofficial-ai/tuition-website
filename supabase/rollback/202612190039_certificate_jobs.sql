-- Only for an unused installation. Once any numbers are reserved, keep
-- the ledger and roll forward, including when reverting the web release.
begin;
set local lock_timeout='4s';
lock table public.certificate_jobs, public.certificate_job_items in access exclusive mode;
do $$ begin
  if exists(select from public.certificate_jobs) then
    raise exception 'Jobs exist. Keep all number reservations and roll forward.';
  end if;
end $$;
drop function public.certificate_job_progress(uuid);
drop function public.retry_certificate_items(uuid,integer);
drop function public.finish_certificate_item(uuid,integer,uuid,text,boolean);
drop function public.claim_certificate_item(uuid);
drop function public.start_certificate_job(uuid,text,jsonb);
drop table public.certificate_job_items;
drop table public.certificate_jobs;
notify pgrst, 'reload schema';
commit;
