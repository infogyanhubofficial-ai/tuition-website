-- Existing feedback, including unrated reviews, keeps its moderation history.
begin;
set local lock_timeout = '4s';
set local statement_timeout = '20s';

alter table public.reviews add column private_feedback boolean not null default false;

create function public.guard_course_review_038() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.syllabus_id is not null and (new.overall_rating is null or new.overall_rating not between 1 and 5) then
      raise exception 'Overall course rating required' using errcode = '23514';
    end if;
  elsif old.private_feedback and not new.private_feedback then
    raise exception 'Private feedback cannot be published' using errcode = '23514';
  end if;
  if new.private_feedback and (new.status is null or new.status not in ('pending','rejected')
     or new.name is not null or new.email is not null or new.testimonial is not null) then
    raise exception 'Private feedback cannot be attributed or published' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.guard_course_review_038() from public, anon, authenticated;
create trigger guard_course_review_038 before insert or update on public.reviews
for each row execute function public.guard_course_review_038();

-- Course submissions use the session-checked server route. Keep general feedback open.
create policy course_review_server_038 on public.reviews as restrictive
for insert to anon, authenticated with check (syllabus_id is null or public.is_admin());

-- The approved-row policy alone would expose private columns in direct REST reads.
revoke select on public.reviews from anon, authenticated;
grant select (id, created_at, name, overall_rating, tutor_rating, content_rating,
  skill_improvement_rating, materials_rating, liked_most, testimonial, would_recommend,
  status, syllabus_id, tutor_id) on public.reviews to anon, authenticated;
notify pgrst, 'reload schema';
commit;
