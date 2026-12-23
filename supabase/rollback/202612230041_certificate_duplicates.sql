-- Removes only the feature. Restore any previously trashed records individually
-- through the registrar, so unrelated deletions and later edits are preserved.
begin;
drop function if exists public.trash_older_certificate_duplicates(text, integer);
drop function if exists public.certificate_duplicate_preview();
notify pgrst, 'reload schema';
commit;
