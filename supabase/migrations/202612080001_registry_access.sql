-- =====================================================
-- GYANHUB: REGISTRY AND STORAGE SECURITY
-- Migration: 202612080001
-- Prerequisite: 202612070001_certificate_registry.sql
-- Corrected version
-- =====================================================

BEGIN;


-- =====================================================
-- 1. VERIFY REQUIRED DEPENDENCIES
-- =====================================================

DO $$
BEGIN
    IF to_regprocedure(
        'public.is_verified_email(text)'
    ) IS NULL

    OR to_regprocedure(
        'public.is_admin()'
    ) IS NULL

    OR to_regprocedure(
        'public.registry_count(integer[])'
    ) IS NULL

    OR to_regprocedure(
        'public.registry_holder(text,text)'
    ) IS NULL

    OR to_regprocedure(
        'public.my_registry_certificates()'
    ) IS NULL

    OR NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
        AND tablename = 'certificates'
        AND policyname = 'registry_student_limit'
        AND permissive = 'RESTRICTIVE'
    )

    OR NOT EXISTS (
        SELECT 1
        FROM storage.buckets
        WHERE id = 'certificates'
    )

    OR NOT EXISTS (
        SELECT 1
        FROM pg_trigger
        WHERE tgrelid = 'public.certificates'::regclass
        AND tgname = 'trigger_sync_syllabus_to_cert'
        AND tgenabled IN ('O', 'A')
    )

    THEN
        RAISE EXCEPTION
        'Unexpected registry baseline. Apply and verify migration 1 first.';
    END IF;
END $$;


-- =====================================================
-- 2. CERTIFICATE OWNERSHIP SECURITY
-- =====================================================

DROP POLICY IF EXISTS registry_real_holder
ON public.certificates;

CREATE POLICY registry_real_holder
ON public.certificates
AS RESTRICTIVE
FOR SELECT TO authenticated
USING (
    public.is_admin()
    OR (
        deleted IS FALSE
        AND public.is_verified_email(email)
    )
);


-- =====================================================
-- 3. PRESERVE FIRST MIGRATION FUNCTIONS
-- =====================================================

-- The following functions are already defined securely
-- in migration 202612070001:
--
-- public.registry_holder(text,text)
-- public.my_registry_certificates()
-- public.is_verified_email(text)
--
-- Do not redefine them using legacy JWT email matching.


REVOKE ALL ON FUNCTION public.registry_holder(text,text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.registry_holder(text,text)
TO service_role;


REVOKE ALL ON FUNCTION public.my_registry_certificates()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.my_registry_certificates()
TO authenticated;


-- =====================================================
-- 4. CERTIFICATE LOOKUP PERFORMANCE
-- =====================================================

CREATE INDEX IF NOT EXISTS
certificates_visible_holder_date_idx
ON public.certificates (
    lower(btrim(email)),
    issue_date DESC NULLS LAST,
    id DESC
)
WHERE deleted IS FALSE;


-- =====================================================
-- 5. PRIVATE CERTIFICATE STORAGE
-- =====================================================

DROP POLICY IF EXISTS registry_private_objects
ON storage.objects;

CREATE POLICY registry_private_objects
ON storage.objects
AS RESTRICTIVE
FOR ALL TO anon, authenticated
USING (
    bucket_id <> 'certificates'
)
WITH CHECK (
    bucket_id <> 'certificates'
);

UPDATE storage.buckets
SET public = FALSE
WHERE id = 'certificates';


-- =====================================================
-- 6. ENABLE STUDENT CHAT SECURITY
-- =====================================================

ALTER TABLE public.messages
ENABLE ROW LEVEL SECURITY;


-- =====================================================
-- 7. REMOVE LEGACY CHAT PERMISSIONS
-- =====================================================

REVOKE ALL ON TABLE public.messages
FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
    target_columns text;
BEGIN
    SELECT string_agg(
        quote_ident(column_name),
        ', '
    )
    INTO target_columns
    FROM information_schema.columns
    WHERE table_schema = 'public'
    AND table_name = 'messages';

    IF target_columns IS NOT NULL THEN
        EXECUTE format(
            'REVOKE SELECT (%1$s),
             INSERT (%1$s),
             UPDATE (%1$s),
             REFERENCES (%1$s)
             ON TABLE public.messages
             FROM PUBLIC, anon, authenticated',
            target_columns
        );
    END IF;
END $$;


-- Authenticated users can read and send messages.
-- Row-level policies determine permitted records.

GRANT SELECT, INSERT
ON TABLE public.messages
TO authenticated;


-- Trusted server operations retain management access.

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.messages
TO service_role;


-- =====================================================
-- 8. REMOVE PREVIOUS CHAT POLICIES
-- =====================================================

DROP POLICY IF EXISTS student_chat_read
ON public.messages;

DROP POLICY IF EXISTS student_chat_insert
ON public.messages;

DROP POLICY IF EXISTS student_chat_read_allow
ON public.messages;

DROP POLICY IF EXISTS student_chat_insert_allow
ON public.messages;

DROP POLICY IF EXISTS student_chat_update_guard
ON public.messages;

DROP POLICY IF EXISTS student_chat_delete_guard
ON public.messages;

DROP POLICY IF EXISTS student_chat_visitor_block
ON public.messages;


-- =====================================================
-- 9. BLOCK ANONYMOUS CHAT ACCESS
-- =====================================================

CREATE POLICY student_chat_visitor_block
ON public.messages
AS RESTRICTIVE
FOR ALL TO anon
USING (FALSE)
WITH CHECK (FALSE);


-- =====================================================
-- 10. STUDENT CHAT READ ACCESS
-- =====================================================

-- Students can read only their own conversations.
-- Administrators can read all conversations.

CREATE POLICY student_chat_read
ON public.messages
AS RESTRICTIVE
FOR SELECT TO authenticated
USING (
    auth.uid() IS NOT NULL
    AND (
        user_id = auth.uid()
        OR public.is_admin()
    )
);


CREATE POLICY student_chat_read_allow
ON public.messages
FOR SELECT TO authenticated
USING (
    auth.uid() IS NOT NULL
    AND (
        user_id = auth.uid()
        OR public.is_admin()
    )
);


-- =====================================================
-- 11. STUDENT CHAT INSERT ACCESS
-- =====================================================

-- Students cannot impersonate administrators or
-- submit messages under another student's account.

CREATE POLICY student_chat_insert
ON public.messages
AS RESTRICTIVE
FOR INSERT TO authenticated
WITH CHECK (
    auth.uid() IS NOT NULL
    AND (
        (
            user_id = auth.uid()
            AND sender_role = 'student'
        )
        OR public.is_admin()
    )
);


CREATE POLICY student_chat_insert_allow
ON public.messages
FOR INSERT TO authenticated
WITH CHECK (
    auth.uid() IS NOT NULL
    AND (
        (
            user_id = auth.uid()
            AND sender_role = 'student'
        )
        OR public.is_admin()
    )
);


-- =====================================================
-- 12. PREVENT UNAUTHORIZED CHAT MODIFICATION
-- =====================================================

CREATE POLICY student_chat_update_guard
ON public.messages
AS RESTRICTIVE
FOR UPDATE TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());


CREATE POLICY student_chat_delete_guard
ON public.messages
AS RESTRICTIVE
FOR DELETE TO authenticated
USING (public.is_admin());


-- No UPDATE or DELETE grants are provided to
-- authenticated clients. Trusted server operations
-- handle message modification and deletion.


-- =====================================================
-- 13. PRIVATE PAYMENT PROOF STORAGE
-- =====================================================

INSERT INTO storage.buckets (
    id,
    name,
    public
)
VALUES (
    'order-proofs',
    'order-proofs',
    FALSE
)
ON CONFLICT (id)
DO UPDATE SET public = FALSE;


DROP POLICY IF EXISTS private_order_proofs
ON storage.objects;

CREATE POLICY private_order_proofs
ON storage.objects
AS RESTRICTIVE
FOR ALL TO anon, authenticated
USING (
    bucket_id <> 'order-proofs'
)
WITH CHECK (
    bucket_id <> 'order-proofs'
);


-- =====================================================
-- 14. VERIFY SECURITY CONFIGURATION
-- =====================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM storage.buckets
        WHERE id = 'certificates'
        AND public IS FALSE
    ) THEN
        RAISE EXCEPTION
        'Certificate storage is not private.';
    END IF;


    IF NOT EXISTS (
        SELECT 1
        FROM storage.buckets
        WHERE id = 'order-proofs'
        AND public IS FALSE
    ) THEN
        RAISE EXCEPTION
        'Payment proof storage is not private.';
    END IF;


    IF has_table_privilege(
        'anon',
        'public.messages',
        'SELECT'
    )
    OR has_any_column_privilege(
        'anon',
        'public.messages',
        'SELECT'
    )
    OR has_any_column_privilege(
        'anon',
        'public.messages',
        'INSERT'
    ) THEN
        RAISE EXCEPTION
        'Anonymous chat permissions remain enabled.';
    END IF;


    IF has_table_privilege(
        'authenticated',
        'public.messages',
        'DELETE'
    )
    OR has_any_column_privilege(
        'authenticated',
        'public.messages',
        'UPDATE'
    )
    OR has_table_privilege(
        'authenticated',
        'public.messages',
        'TRUNCATE'
    ) THEN
        RAISE EXCEPTION
        'Unsafe authenticated chat permissions remain.';
    END IF;

END $$;


-- =====================================================
-- END MIGRATION
-- =====================================================

COMMIT;