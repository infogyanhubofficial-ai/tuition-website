-- Only run on the disposable local fixtures. No production records required.
BEGIN;
SET LOCAL plpgsql.check_asserts = on;
DO $$
BEGIN
  IF inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet OR inet_server_port() <> 56317
     OR current_database() NOT IN ('rcsynthetic','ghpreview') THEN
    RAISE EXCEPTION 'Local story fixture required';
  END IF;
  ASSERT NOT has_table_privilege('anon','public.gyanhub_stories','INSERT,UPDATE,DELETE');
  ASSERT NOT has_sequence_privilege('authenticated','public.gyanhub_stories_id_seq','UPDATE');
END $$;
INSERT INTO auth.users(id,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
SELECT ('37000000-0000-4000-8000-00000000000'||i)::uuid,'story'||i||'@example.invalid',now(),'{}','{}'
FROM generate_series(1,3) AS i;
UPDATE public.profiles SET role='admin' WHERE id='37000000-0000-4000-8000-000000000003';
INSERT INTO public.gyanhub_stories(title,slug,excerpt,content,category,cover_image_url,author_name,status,is_approved)
VALUES ('Published','qa037-live','','','QA','','Reviewer','published',true),
       ('Not approved','qa037-wait','','','QA','','Reviewer','published',false),
       ('Draft','qa037-private','','','QA','','Reviewer','draft',true);

SET LOCAL ROLE anon;
DO $$ BEGIN
  ASSERT (SELECT array_agg(slug) FROM public.gyanhub_stories WHERE slug LIKE 'qa037-%')=ARRAY['qa037-live']::varchar[];
END $$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '37000000-0000-4000-8000-000000000001';
DO $$
DECLARE draft integer;
BEGIN
  ASSERT NOT public.is_admin();
  ASSERT NOT EXISTS(SELECT FROM public.gyanhub_stories WHERE slug='qa037-wait');
  INSERT INTO public.gyanhub_stories(id,author_id,status,title,content,views_count,slug)
    VALUES(-370,auth.uid(),'draft','','',99,'qa037-reserved') RETURNING id INTO STRICT draft;
  ASSERT draft > 0 AND EXISTS(SELECT FROM public.gyanhub_stories WHERE id=draft
    AND views_count=0 AND slug LIKE 'draft-%');
  INSERT INTO public.gyanhub_stories(author_id,status,title,content)
    VALUES(auth.uid(),'draft','','') RETURNING id INTO STRICT draft;
  UPDATE public.gyanhub_stories SET title='QA037 author',content='<p>शिक्षा</p>',category='QA',excerpt='Text'
    WHERE id=draft;
  ASSERT EXISTS(SELECT FROM public.gyanhub_stories WHERE id=draft AND content='<p>शिक्षा</p>'
    AND slug LIKE 'draft-%' AND NOT is_approved AND NOT featured AND published_at IS NULL);
  BEGIN
    UPDATE public.gyanhub_stories SET views_count=99 WHERE id=draft;
    RAISE EXCEPTION 'Writer changed counters';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.gyanhub_stories SET featured=true WHERE id=draft;
    RAISE EXCEPTION 'Writer featured a draft';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.gyanhub_stories SET status='published',is_approved=true WHERE id=draft;
    RAISE EXCEPTION 'Self approval allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.gyanhub_stories SET author_id='37000000-0000-4000-8000-000000000002' WHERE id=draft;
    RAISE EXCEPTION 'Ownership change allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.gyanhub_stories(author_id,status,title,content,is_approved)
      VALUES(auth.uid(),'draft','','',true);
    RAISE EXCEPTION 'Approved draft inserted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.gyanhub_stories(author_id,status,title,content)
      VALUES('37000000-0000-4000-8000-000000000002','draft','','');
    RAISE EXCEPTION 'Other author insert allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  DELETE FROM public.gyanhub_stories WHERE id=draft;
  ASSERT NOT FOUND;
END $$;
SET LOCAL request.jwt.claim.sub = '37000000-0000-4000-8000-000000000002';
DO $$ BEGIN
  ASSERT NOT EXISTS(SELECT FROM public.gyanhub_stories WHERE title='QA037 author');
  UPDATE public.gyanhub_stories SET title='Other writer' WHERE title='QA037 author';
  ASSERT NOT FOUND;
END $$;
SET LOCAL request.jwt.claim.sub = '37000000-0000-4000-8000-000000000003';
DO $$ BEGIN
  ASSERT public.is_admin();
  INSERT INTO public.gyanhub_stories(author_id,status,title,content) VALUES(auth.uid(),'draft','','');
  UPDATE public.gyanhub_stories SET status='published',is_approved=true,slug='qa037-approved',
    author_name='QA Author',published_at=now() WHERE title='QA037 author';
  ASSERT FOUND;
  ASSERT EXISTS(SELECT FROM public.gyanhub_stories WHERE slug='qa037-wait');
END $$;
SET LOCAL request.jwt.claim.sub = '37000000-0000-4000-8000-000000000001';
DO $$ BEGIN
  UPDATE public.gyanhub_stories SET content='Changed' WHERE slug='qa037-approved';
  ASSERT NOT FOUND;
END $$;
RESET ROLE;
SET LOCAL request.jwt.claim.sub = '';
SET LOCAL ROLE anon;
DO $$ BEGIN
  ASSERT EXISTS(SELECT FROM public.gyanhub_stories WHERE slug='qa037-approved' AND content='<p>शिक्षा</p>');
  ASSERT (SELECT count(*) FROM public.gyanhub_stories WHERE slug LIKE 'qa037-%')=2;
  RAISE NOTICE 'PASS story role and publication matrix';
END $$;
ROLLBACK;
