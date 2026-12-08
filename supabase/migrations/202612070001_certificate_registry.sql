begin;

alter table public.certificates enable row level security;
alter table public.profiles enable row level security;

revoke all on public.certificates from public, anon, authenticated;
grant select on public.certificates to authenticated;
create policy registry_student_read on public.certificates for select to authenticated
 using (not deleted and lower(btrim(email)) = lower(nullif(auth.jwt()->>'email','')));
-- Restrictive policies also constrain any pre-existing permissive policies.
create policy registry_student_limit on public.certificates as restrictive for select to public
 using (auth.uid() is not null and not deleted and lower(btrim(email)) = lower(nullif(auth.jwt()->>'email','')));

revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
grant insert (id,email,full_name,avatar_url), update (id,email,full_name,avatar_url)
 on public.profiles to authenticated;
create policy registry_profile_limit on public.profiles as restrictive for all to public
 using (id = auth.uid()) with check (id = auth.uid());
create policy registry_profile_read on public.profiles for select to authenticated using (id = auth.uid());
create policy registry_profile_insert on public.profiles for insert to authenticated with check (id = auth.uid());
create policy registry_profile_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create function public.registry_holder(holder_email text, holder_name text)
returns setof public.certificates language sql stable security invoker set search_path = '' as $$
 select c.* from public.certificates c where not c.deleted and btrim(holder_email) <> ''
 and lower(btrim(c.email)) = lower(btrim(holder_email))
 and (holder_name is null or lower(btrim(c.name)) = lower(btrim(holder_name)))
$$;
revoke all on function public.registry_holder(text,text) from public, anon, authenticated;
grant execute on function public.registry_holder(text,text) to service_role;

create function public.my_registry_certificates()
returns setof public.certificates language sql stable security invoker set search_path = '' as $$
 select c.* from public.certificates c where not c.deleted
 and lower(btrim(c.email)) = lower(nullif(auth.jwt()->>'email',''))
$$;
revoke all on function public.my_registry_certificates() from public, anon;
grant execute on function public.my_registry_certificates() to authenticated;

create function public.registry_count(syllabus_ids integer[] default null)
returns bigint language sql stable security definer set search_path = '' as $$
 select count(*) from public.certificates where not deleted and
 (syllabus_ids is null or (syllabus_id = any(syllabus_ids) and status = 'active'))
$$;
revoke all on function public.registry_count(integer[]) from public;
grant execute on function public.registry_count(integer[]) to anon, authenticated, service_role;

create function public.registry_review_profiles(course_id integer)
returns table(review_id text, full_name text, avatar_url text)
language sql stable security definer set search_path = '' as $$
 select r.id::text, p.full_name::text, p.avatar_url::text from public.reviews r
 join public.profiles p on p.email = r.email
 where r.status = 'approved' and r.syllabus_id = course_id
$$;
revoke all on function public.registry_review_profiles(integer) from public;
grant execute on function public.registry_review_profiles(integer) to anon, authenticated;
commit;
