BEGIN;

CREATE OR REPLACE FUNCTION public.desk_validate_plain_note(
    addition text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
    SELECT coalesce(
        length(btrim(addition)) BETWEEN 1 AND 4000
        AND public.desk_plain_note(addition),
        false
    );
$function$;

REVOKE ALL ON FUNCTION public.desk_validate_plain_note(text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.desk_validate_plain_note(text)
TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;