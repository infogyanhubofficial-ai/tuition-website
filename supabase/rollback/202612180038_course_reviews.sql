-- Revert only before any new confidential submissions. Never discard their privacy marker.
begin;
set local lock_timeout = '4s';
lock table public.reviews in access exclusive mode;
do $$ begin
  if exists (select from public.reviews where private_feedback) then
    raise exception 'Retain privacy protections and roll forward';
  end if;
end $$;
drop policy course_review_server_038 on public.reviews;
drop trigger guard_course_review_038 on public.reviews;
drop function public.guard_course_review_038();
revoke select (id, created_at, name, overall_rating, tutor_rating, content_rating,
  skill_improvement_rating, materials_rating, liked_most, testimonial, would_recommend,
  status, syllabus_id, tutor_id) on public.reviews from anon, authenticated;
grant select on public.reviews to anon, authenticated;
alter table public.reviews drop column private_feedback;
commit;
