-- =====================================================
-- GYANHUB: CERTIFICATE REGISTRY SECURITY
-- Migration: 202612070001
-- Corrected version
-- =====================================================

BEGIN;


-- =====================================================
-- 1. ENABLE ROW LEVEL SECURITY
-- =====================================================

ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;


-- =====================================================
-- 2. VERIFIED EMAIL OWNERSHIP FUNCTION
-- =====================================================

CREATE OR REPLACE FUNCTION public.is_verified_email(
    candidate_email text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT COALESCE(
        auth.uid() IS NOT NULL
        AND lower(btrim(candidate_email)) NOT IN (
            '',
            'unknown@gmail.com',
            'student@example.com'
        )
        AND EXISTS (
            SELECT 1
            FROM auth.users u
            WHERE u.id = auth.uid()
            AND u.email_confirmed_at IS NOT NULL
            AND lower(btrim(u.email)) =
                lower(btrim(candidate_email))
        ),
        FALSE
    );
$$;

REVOKE ALL ON FUNCTION public.is_verified_email(text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_verified_email(text)
TO authenticated, service_role;


-- =====================================================
-- 3. ADMIN FUNCTION HARDENING
-- =====================================================

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = auth.uid()
        AND role = 'admin'
    );
$$;

REVOKE ALL ON FUNCTION public.is_admin()
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.is_admin()
TO anon, authenticated, service_role;


-- =====================================================
-- 4. REMOVE LEGACY TABLE AND COLUMN PERMISSIONS
-- =====================================================

REVOKE ALL ON public.certificates
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON public.profiles
FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
    target_table text;
    target_columns text;
BEGIN
    FOREACH target_table IN ARRAY
        ARRAY['certificates', 'profiles']
    LOOP
        SELECT string_agg(
            quote_ident(column_name),
            ', '
        )
        INTO target_columns
        FROM information_schema.columns
        WHERE table_schema = 'public'
        AND table_name = target_table;

        IF target_columns IS NOT NULL THEN
            EXECUTE format(
                'REVOKE SELECT (%1$s),
                 INSERT (%1$s),
                 UPDATE (%1$s),
                 REFERENCES (%1$s)
                 ON TABLE public.%2$I
                 FROM PUBLIC, anon, authenticated',
                target_columns,
                target_table
            );
        END IF;
    END LOOP;
END $$;


-- =====================================================
-- 5. CERTIFICATE PERMISSIONS
-- =====================================================

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.certificates TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.certificates TO service_role;


-- =====================================================
-- 6. REMOVE PREVIOUS CERTIFICATE POLICIES
-- =====================================================

DROP POLICY IF EXISTS registry_student_read
ON public.certificates;

DROP POLICY IF EXISTS registry_student_limit
ON public.certificates;

DROP POLICY IF EXISTS registry_admin_access
ON public.certificates;

DROP POLICY IF EXISTS registry_visitor_block
ON public.certificates;

DROP POLICY IF EXISTS registry_certificate_insert_guard
ON public.certificates;

DROP POLICY IF EXISTS registry_certificate_update_guard
ON public.certificates;

DROP POLICY IF EXISTS registry_certificate_delete_guard
ON public.certificates;


-- =====================================================
-- 7. CERTIFICATE ACCESS POLICIES
-- =====================================================

-- Administrators can manage certificates.

CREATE POLICY registry_admin_access
ON public.certificates
FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());


-- Students can read their own certificates.

CREATE POLICY registry_student_read
ON public.certificates
FOR SELECT TO authenticated
USING (
    deleted IS FALSE
    AND public.is_verified_email(email)
);


-- Prevent legacy policies from exposing other certificates.

CREATE POLICY registry_student_limit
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


-- Visitors cannot access certificate tables directly.
-- Public verification must use the server-side API.

CREATE POLICY registry_visitor_block
ON public.certificates
AS RESTRICTIVE
FOR ALL TO anon
USING (FALSE)
WITH CHECK (FALSE);


-- Only administrators can create certificates.

CREATE POLICY registry_certificate_insert_guard
ON public.certificates
AS RESTRICTIVE
FOR INSERT TO authenticated
WITH CHECK (public.is_admin());


-- Only administrators can update certificates.

CREATE POLICY registry_certificate_update_guard
ON public.certificates
AS RESTRICTIVE
FOR UPDATE TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());


-- Only administrators can delete certificates.

CREATE POLICY registry_certificate_delete_guard
ON public.certificates
AS RESTRICTIVE
FOR DELETE TO authenticated
USING (public.is_admin());


-- =====================================================
-- 8. PROFILE PERMISSIONS
-- =====================================================

GRANT SELECT
ON public.profiles
TO authenticated;

-- Students cannot change role, email or premium status.

GRANT UPDATE (full_name, avatar_url)
ON public.profiles
TO authenticated;

-- Trusted server operations retain profile management.

GRANT SELECT, INSERT, UPDATE, DELETE
ON public.profiles
TO service_role;


-- =====================================================
-- 9. REMOVE PREVIOUS PROFILE POLICIES
-- =====================================================

DROP POLICY IF EXISTS registry_profile_limit
ON public.profiles;

DROP POLICY IF EXISTS registry_profile_read
ON public.profiles;

DROP POLICY IF EXISTS registry_profile_insert
ON public.profiles;

DROP POLICY IF EXISTS registry_profile_update
ON public.profiles;

DROP POLICY IF EXISTS registry_profile_visitor_block
ON public.profiles;


-- =====================================================
-- 10. PROFILE SECURITY POLICIES
-- =====================================================

CREATE POLICY registry_profile_limit
ON public.profiles
AS RESTRICTIVE
FOR ALL TO authenticated
USING (
    id = auth.uid()
    OR public.is_admin()
)
WITH CHECK (
    id = auth.uid()
    OR public.is_admin()
);


CREATE POLICY registry_profile_read
ON public.profiles
FOR SELECT TO authenticated
USING (
    id = auth.uid()
    OR public.is_admin()
);


CREATE POLICY registry_profile_update
ON public.profiles
FOR UPDATE TO authenticated
USING (
    id = auth.uid()
    OR public.is_admin()
)
WITH CHECK (
    id = auth.uid()
    OR public.is_admin()
);


CREATE POLICY registry_profile_visitor_block
ON public.profiles
AS RESTRICTIVE
FOR ALL TO anon
USING (FALSE)
WITH CHECK (FALSE);


-- =====================================================
-- 11. SERVER-SIDE CERTIFICATE HOLDER LOOKUP
-- =====================================================

CREATE OR REPLACE FUNCTION public.registry_holder(
    holder_email text,
    holder_name text
)
RETURNS SETOF public.certificates
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT c.*
    FROM public.certificates c
    WHERE c.deleted IS FALSE

    AND lower(btrim(holder_email)) NOT IN (
        '',
        'unknown@gmail.com',
        'student@example.com'
    )

    AND lower(btrim(c.email)) =
        lower(btrim(holder_email))

    AND (
        holder_name IS NULL
        OR lower(btrim(c.name)) =
           lower(btrim(holder_name))
    )

    ORDER BY
        c.issue_date DESC NULLS LAST,
        c.id DESC;
$$;

REVOKE ALL ON FUNCTION public.registry_holder(text,text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.registry_holder(text,text)
TO service_role;


-- =====================================================
-- 12. STUDENT CERTIFICATE DASHBOARD
-- =====================================================

CREATE OR REPLACE FUNCTION public.my_registry_certificates()
RETURNS SETOF public.certificates
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT c.*
    FROM public.certificates c
    WHERE c.deleted IS FALSE
    AND public.is_verified_email(c.email)

    ORDER BY
        c.issue_date DESC NULLS LAST,
        c.id DESC;
$$;

REVOKE ALL ON FUNCTION public.my_registry_certificates()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.my_registry_certificates()
TO authenticated;


-- =====================================================
-- 13. PUBLIC CERTIFICATE COUNT
-- =====================================================

CREATE OR REPLACE FUNCTION public.registry_count(
    syllabus_ids integer[] DEFAULT NULL
)
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT count(*)
    FROM public.certificates
    WHERE deleted IS FALSE
    AND (
        syllabus_ids IS NULL
        OR (
            syllabus_id = ANY(syllabus_ids)
            AND status = 'active'
        )
    );
$$;

REVOKE ALL ON FUNCTION public.registry_count(integer[])
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.registry_count(integer[])
TO anon, authenticated, service_role;


-- =====================================================
-- 14. PUBLIC REVIEW PRIVACY
-- =====================================================

CREATE OR REPLACE FUNCTION public.registry_review_profiles(
    course_id integer
)
RETURNS TABLE (
    review_id text,
    full_name text,
    avatar_url text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT
        r.id::text,
        r.name::text,
        NULL::text AS avatar_url

    FROM public.reviews r
    WHERE r.status = 'approved'
    AND r.syllabus_id = course_id;
$$;

REVOKE ALL ON FUNCTION public.registry_review_profiles(integer)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.registry_review_profiles(integer)
TO anon, authenticated, service_role;


-- =====================================================
-- 15. DISABLE UNUSED PREMIUM RPC ACCESS
-- =====================================================

REVOKE EXECUTE ON FUNCTION
public.activate_premium_subscription(uuid,uuid,integer)
FROM PUBLIC, anon, authenticated;


-- =====================================================
-- 16. MIGRATION COMPLETED
-- =====================================================

COMMIT;