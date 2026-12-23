-- Neither browser role can preview or apply a registrar cleanup directly.
begin;
set local lock_timeout = '4s';

create function public.certificate_duplicate_preview()
returns jsonb language sql stable security invoker set search_path = '' as $$
  with normalized as (
    select id, created_at, syllabus_id, issue_date, certificate_code, status,
      lower(btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g'))) as student,
      lower(regexp_replace(email, '^[[:space:]]+|[[:space:]]+$', '', 'g')) as address
    from public.certificates
    where deleted is false and syllabus_id is not null
  ), ranked as (
    select *,
      first_value(id) over cohort as keeper,
      count(*) over cohort as copies,
      bool_and(created_at is not null) over cohort as dated
    from normalized
    where student <> '' and address <> ''
      -- These shared import placeholders are missing identities in lib/certificate.ts.
      and address not in ('unknown@gmail.com', 'student@example.com')
    window cohort as (
      partition by student, address, syllabus_id
      order by created_at desc nulls last, id desc
      rows between unbounded preceding and unbounded following
    )
  ), keepers as (
    -- Rank before testing completeness. Never fall back to an older active copy.
    select r.*, c.certificate_image,
      case
        -- Same public URL prefix as the project's legacy certificateFile imports.
        when starts_with(c.certificate_image, 'https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/certificates/')
          then substr(c.certificate_image, length('https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/certificates/') + 1)
        when c.certificate_image !~* '^https?:' then regexp_replace(ltrim(c.certificate_image, '/'), '^certificates/', '')
      end as object_key
    from ranked r join public.certificates c using (id)
    where r.copies > 1 and r.id = r.keeper
  ), decisions as (
    select k.keeper, k.certificate_image, o.id as object_id, o.updated_at as object_time,
      coalesce(k.dated and lower(btrim(k.status)) = 'active'
        and k.issue_date is not null and btrim(k.certificate_code) <> ''
        and k.address ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
        and k.object_key !~ '(^|/)(\.{1,2}|)(/|$)'
        and o.id is not null and o.metadata->>'mimetype' in ('image/jpeg','image/png','image/webp')
        and o.metadata->>'size' ~ '^[1-9][0-9]*$', false) as eligible
    from keepers k left join lateral (
      select id, updated_at, metadata from storage.objects
      where bucket_id = 'certificates' and name = k.object_key
        and archived_at is null and is_delete_marker is not true
      order by updated_at desc, id desc limit 1
    ) o on true
  ), matches as (
    select r.*, d.certificate_image, d.eligible, d.object_id, d.object_time
    from ranked r join decisions d using (keeper)
  )
  select jsonb_build_object(
    'ids', coalesce(jsonb_agg(id order by id) filter (where eligible and id <> keeper), '[]'::jsonb),
    'reviewIds', coalesce(jsonb_agg(id order by id) filter (where not eligible), '[]'::jsonb),
    'reviewGroups', count(*) filter (where not eligible and id = keeper),
    'groups', count(*) filter (where id = keeper),
    'keeperImages', coalesce(jsonb_agg(certificate_image order by id) filter (where eligible and id = keeper), '[]'::jsonb),
    'objectIds', coalesce(jsonb_agg(object_id) filter (where eligible and id = keeper), '[]'::jsonb),
    -- Bind confirmation to the exact matches, even if the count stays the same.
    'version', encode(sha256(convert_to(coalesce(
      jsonb_agg(jsonb_build_array(id, keeper, student, address, syllabus_id, created_at, issue_date, certificate_code, status,
        object_id, object_time, certificate_image) order by id) filter (where eligible),
        '[]'::jsonb)::text, 'UTF8')), 'hex')
  )
  from matches;
$$;

create function public.trash_older_certificate_duplicates(p_version text, p_count integer)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  preview jsonb;
  moved integer;
begin
  if p_count is null or p_count < 1 or p_version is null then return null; end if;
  -- Share 039's reservation lock so a new regeneration cannot select a retiring row.
  if not pg_try_advisory_xact_lock(394011, 1) then return null; end if;
  -- Only the short confirmation transaction serializes writers. Never wait on
  -- an in-flight issue/edit, and never take the lock while the dialog is open.
  lock table public.certificates in share row exclusive mode nowait;
  -- Protect the keeper objects against concurrent storage removal until commit.
  perform 1 from storage.objects o
    where o.id in (
      select value::uuid from jsonb_array_elements_text(public.certificate_duplicate_preview()->'objectIds')
    ) for share nowait;
  preview := public.certificate_duplicate_preview();
  if preview->>'version' is distinct from p_version
    or jsonb_array_length(preview->'ids') <> p_count then
    return null;
  end if;
  if exists (
    select from public.certificate_job_items
    where state in ('queued', 'running')
      and target_id in (select value::integer from jsonb_array_elements_text(preview->'ids'))
  ) then return null; end if;

  update public.certificates
     set deleted = true, updated_at = now()
   where deleted is false
     and id in (select value::integer from jsonb_array_elements_text(preview->'ids'));
  get diagnostics moved = row_count;
  if moved <> p_count then
    raise exception 'Certificate cleanup changed during confirmation';
  end if;
  return moved;
end;
$$;

revoke all on function public.certificate_duplicate_preview(),
  public.trash_older_certificate_duplicates(text, integer) from public, anon, authenticated;
grant execute on function public.certificate_duplicate_preview(),
  public.trash_older_certificate_duplicates(text, integer) to service_role;
notify pgrst, 'reload schema';
commit;
