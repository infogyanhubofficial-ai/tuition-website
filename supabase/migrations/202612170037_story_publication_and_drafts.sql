-- Candidate 037. Review the target catalog against docs/STORY_SECURITY_037.md first.
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE public.gyanhub_stories IN ACCESS EXCLUSIVE MODE;

-- Fail closed on a missing restrictive policy or an unexpected replacement.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid
    WHERE c.oid='public.gyanhub_stories'::regclass AND c.relrowsecurity
      AND p.polname='published_story' AND NOT p.polpermissive AND p.polcmd='r'
      AND p.polroles = ARRAY[0::oid]
  ) OR EXISTS (
    SELECT FROM pg_policy
    WHERE polrelid='public.gyanhub_stories'::regclass
      AND polname NOT IN ('published_story','Allow public read access','Admin_God_Mode','admin_all')
  ) OR has_column_privilege('authenticated','public.profiles','role','UPDATE')
    OR has_column_privilege('authenticated','public.profiles','role','INSERT') THEN
    RAISE EXCEPTION 'Review current story RLS before applying 037';
  END IF;
END $$;

-- Keep the existing admin policies and the existing restrictive read boundary.
ALTER POLICY published_story ON public.gyanhub_stories USING (
  (status='published' AND is_approved IS TRUE)
  OR author_id=(SELECT auth.uid())
  OR (SELECT public.is_admin())
);

REVOKE ALL ON public.gyanhub_stories FROM anon;
GRANT SELECT ON public.gyanhub_stories TO anon;
REVOKE ALL ON SEQUENCE public.gyanhub_stories_id_seq FROM anon;
REVOKE UPDATE ON SEQUENCE public.gyanhub_stories_id_seq FROM authenticated;

-- The current editor creates an empty draft and only autosaves the four writing fields.
-- Keep required publication columns NOT NULL and supply placeholders only for new drafts.
CREATE FUNCTION public.guard_story_draft_037() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user <> 'authenticated' THEN RETURN NEW; END IF;
  IF public.is_admin() THEN
    -- An administrator can also use the blank author form. Leave moderation writes intact.
    IF TG_OP='INSERT' AND NEW.status='draft' AND NEW.author_id=auth.uid() AND NEW.slug IS NULL THEN
      NEW.slug := 'draft-' || gen_random_uuid()::text;
      NEW.excerpt := coalesce(NEW.excerpt, '');
      NEW.category := coalesce(NEW.category, '');
      NEW.cover_image_url := coalesce(NEW.cover_image_url, '');
      NEW.author_name := coalesce(NEW.author_name, 'Contributor');
      NEW.published_at := NULL;
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='INSERT' AND NEW.status='draft' AND NEW.author_id=auth.uid() THEN
    -- Never let a writer reserve an arbitrary future primary key. Sequence gaps are expected.
    NEW.id := nextval('public.gyanhub_stories_id_seq'::regclass);
    NEW.slug := 'draft-' || gen_random_uuid()::text;
    NEW.excerpt := coalesce(NEW.excerpt, '');
    NEW.category := coalesce(NEW.category, '');
    NEW.cover_image_url := '';
    NEW.author_name := 'Contributor';
    NEW.author_avatar_url := NULL;
    NEW.author_role := NULL;
    NEW.author_profession := NULL;
    NEW.author_bio := NULL;
    NEW.published_at := NULL;
    NEW.created_at := now();
    NEW.updated_at := now();
    NEW.read_time_minutes := 5;
    NEW.views_count := 0;
    NEW.likes_count := 0;
    NEW.comments_count := 0;
    NEW.shares_count := 0;
  ELSIF TG_OP='UPDATE' AND OLD.status='draft' AND OLD.author_id=auth.uid() THEN
    IF (to_jsonb(NEW) - ARRAY['title','category','excerpt','content','updated_at'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['title','category','excerpt','content','updated_at']) THEN
      RAISE EXCEPTION 'Only article fields can be edited by the writer' USING ERRCODE='42501';
    END IF;
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_story_draft_037() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_story_draft_037 BEFORE INSERT OR UPDATE ON public.gyanhub_stories
FOR EACH ROW EXECUTE FUNCTION public.guard_story_draft_037();

CREATE POLICY own_story_draft_insert ON public.gyanhub_stories FOR INSERT TO authenticated
WITH CHECK (author_id=(SELECT auth.uid()) AND status='draft'
            AND is_approved IS FALSE AND featured IS FALSE);
CREATE POLICY own_story_draft_update ON public.gyanhub_stories FOR UPDATE TO authenticated
USING (author_id=(SELECT auth.uid()) AND status='draft' AND is_approved IS FALSE AND featured IS FALSE)
WITH CHECK (author_id=(SELECT auth.uid()) AND status='draft' AND is_approved IS FALSE AND featured IS FALSE);
COMMIT;
