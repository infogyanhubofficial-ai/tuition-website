# Story access change 037

**Proposed for review. Applied only to two disposable local databases.** The configured production login rejected authentication before the authorized read-only catalog check. No live result is available. The December 16 public schema reproduces both defects. A later live fix or a missing migration could change the conclusion. Do not label either observation a confirmed production vulnerability.

## What was reproduced

The snapshot has RLS enabled on `public.gyanhub_stories`. A permissive SELECT allows all rows, limited by the restrictive `published_story` policy. That policy allowed any published status, its author or a profile administrator. A row with published status and false approval was visible to the anonymous API role even though the patched reader and metadata hid it. RLS and table privileges both matter. See [PostgreSQL policy combination](https://www.postgresql.org/docs/current/sql-createpolicy.html) and [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

The table granted SELECT, INSERT, UPDATE, DELETE and MAINTAIN to both web roles. Both had sequence SELECT, UPDATE and USAGE. Only admin policies allowed writes. A signed-in author's actual blank insert returned 42501. Granting a policy alone would leave the unique slug and required excerpt, category, cover and byline unsatisfied. The author FK points to auth.users with ON DELETE SET NULL. The snapshot has a single-featured trigger, two existing admin paths (profile helper and a legacy email claim), and no separate story likes or views tables. The historical migrations available here do not establish a later author-write policy.

## Scope

* Anonymous SELECT requires published status and true approval. Keep the existing author and profile-admin read exceptions. The owner can still see their own history. Existing approved published records need no conversion. No historical approval is inferred.
* Remove anonymous table writes and sequence privileges and authenticated sequence UPDATE. Leave both admin policies, the featured trigger and the profile role boundary in place. A Supabase administrator and the staff command cookie are separate identities. The legacy email policy does not independently override the restrictive read rule. Verify the intended moderator accounts have the correct profile role.
* Only an authenticated owner can create and edit an unapproved, unfeatured draft under the new policies. No author DELETE, publish, approve, transfer or feature action is added. The invoker trigger normalizes byline, cover, counters, publication time and draft slug. It replaces writer-supplied IDs with a sequence value, so ordinary inserts may consume two sequence values. IDs are not contiguous. Only title, category, excerpt and content are editable. The server timestamps changes.
* The editor checks the owner, locks unavailable records and verifies that autosave actually updated a row. The reader and metadata still apply both public filters. Render-time HTML sanitization and active syllabus filtering remain independent. No saved body is rewritten.
* Moderation by a profile admin was tested through Supabase and SQL. The existing stories admin page uses demo records. Publishing through that UI, likes and analytics remain outside this proof. Assign real byline, final slug, cover and publication date when moderating. Do not use the service key in a browser.

## Required target comparison before approval

Use authorized catalog access only. Keep output private, especially policy literals. Obtain a fresh schema-only export if the connection remains unavailable. The following inspection reads no application rows.

```sql
BEGIN READ ONLY;
SET LOCAL statement_timeout = '8s';
SELECT table_name,column_name,data_type,is_nullable,column_default
FROM information_schema.columns
WHERE table_schema='public' AND table_name IN ('gyanhub_stories','story_likes','story_views')
ORDER BY table_name,ordinal_position;
SELECT relname,relrowsecurity,relforcerowsecurity,relacl FROM pg_class
WHERE relnamespace='public'::regnamespace AND relname IN
 ('gyanhub_stories','gyanhub_stories_id_seq','story_likes','story_views');
SELECT tablename,policyname,permissive,roles,cmd,qual,with_check FROM pg_policies
WHERE schemaname='public' AND tablename IN ('gyanhub_stories','story_likes','story_views');
SELECT conname,pg_get_constraintdef(oid) FROM pg_constraint
WHERE conrelid=to_regclass('public.gyanhub_stories');
SELECT tgname,pg_get_triggerdef(oid),md5(pg_get_functiondef(tgfoid)) FROM pg_trigger
WHERE tgrelid=to_regclass('public.gyanhub_stories') AND NOT tgisinternal;
ROLLBACK;
```

1. Compare the policy bodies and targets, grants including column grants, keys, defaults, role helper and trigger behavior against the above model. Resolve any differences before using 037. The migration guard checks only some of these conditions. Do not replace a newer fix. Confirm how previously published rows without explicit approval should be handled with the content owner. No backfill is authorized.
2. On a clean **isolated** replica run the migration with stop-on-error, then `supabase/verify/202612170037_story_access.sql`. The latter rejects other hosts, ports and database names, creates only synthetic users and rolls back. Retest anonymous, two different authors and a profile admin through real Auth and REST. Check the new draft, saved copy, read-only states, direct reads and metadata. Rehearse the rollback. Sequence increments survive test rollbacks.
3. Obtain separate approval for the exact target and migration. Take a schema backup, schedule the short exclusive lock and stop on any preflight difference or timeout. The transaction makes no content updates. Retest via permitted checks only. A push, hosted preview or production rollout also needs separate approval.
4. If the author editor malfunctions, stop author writes with the reviewed script in `supabase/rollback/202612170037_story_publication_and_drafts.sql` after approval. It removes only the two new policies and the guard. It deliberately retains the approved-read restriction and narrowed grants. A full restoration of the old policies would reopen the observed exposure. Use a separately reviewed forward correction if a legitimate moderator loses access.
