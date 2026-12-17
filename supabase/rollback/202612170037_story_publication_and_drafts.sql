-- Emergency rollback of author writes only. Retain the approval boundary and least privilege.
-- No story is removed or rewritten. Review the target catalog and obtain approval first.
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.gyanhub_stories IN ACCESS EXCLUSIVE MODE;
DROP POLICY own_story_draft_insert ON public.gyanhub_stories;
DROP POLICY own_story_draft_update ON public.gyanhub_stories;
DROP TRIGGER guard_story_draft_037 ON public.gyanhub_stories;
DROP FUNCTION public.guard_story_draft_037();
COMMIT;
