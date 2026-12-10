BEGIN TRANSACTION READ ONLY;

WITH checks AS (

    SELECT
        'Anonymous certificate access blocked' AS test,
        NOT has_any_column_privilege(
            'anon','public.certificates','SELECT'
        ) AS passed

    UNION ALL SELECT
        'Anonymous profile access blocked',
        NOT has_any_column_privilege(
            'anon','public.profiles','SELECT'
        )

    UNION ALL SELECT
        'Student role modification blocked',
        NOT has_column_privilege(
            'authenticated','public.profiles','role','UPDATE'
        )

    UNION ALL SELECT
        'Student premium modification blocked',
        NOT has_column_privilege(
            'authenticated','public.profiles',
            'subscription_tier','UPDATE'
        )

    UNION ALL SELECT
        'Student premium expiry modification blocked',
        NOT has_column_privilege(
            'authenticated','public.profiles',
            'premium_expires_at','UPDATE'
        )

    UNION ALL SELECT
        'Verified email function exists',
        to_regprocedure(
            'public.is_verified_email(text)'
        ) IS NOT NULL

    UNION ALL SELECT
        'Anonymous verified email RPC blocked',
        NOT has_function_privilege(
            'anon','public.is_verified_email(text)','EXECUTE'
        )

    UNION ALL SELECT
        'Anonymous order access blocked',
        NOT has_any_column_privilege(
            'anon','public.orders_v2','SELECT'
        )

    UNION ALL SELECT
        'Anonymous enrollment access blocked',
        NOT has_any_column_privilege(
            'anon','public.enrollments_v2','SELECT'
        )

    UNION ALL SELECT
        'Anonymous CRM access blocked',
        NOT has_any_column_privilege(
            'anon','public.crm_leads','SELECT'
        )

    UNION ALL SELECT
        'CRM RLS enabled',
        EXISTS (
            SELECT 1
            FROM pg_class
            WHERE oid = 'public.crm_leads'::regclass
            AND relrowsecurity
        )

    UNION ALL SELECT
        'CRM restrictive policy exists',
        EXISTS (
            SELECT 1 FROM pg_policies
            WHERE schemaname = 'public'
            AND tablename = 'crm_leads'
            AND policyname = 'command_only_leads'
            AND permissive = 'RESTRICTIVE'
        )

    UNION ALL SELECT
        'Anonymous order truncate blocked',
        NOT has_table_privilege(
            'anon','public.orders_v2','TRUNCATE'
        )

    UNION ALL SELECT
        'Authenticated order truncate blocked',
        NOT has_table_privilege(
            'authenticated','public.orders_v2','TRUNCATE'
        )

    UNION ALL SELECT
        'Anonymous recording link blocked',
        NOT has_column_privilege(
            'anon','public.recordings','recording_link','SELECT'
        )

    UNION ALL SELECT
        'Authenticated recording link blocked',
        NOT has_column_privilege(
            'authenticated','public.recordings',
            'recording_link','SELECT'
        )

    UNION ALL SELECT
        'Direct classroom link blocked',
        NOT has_column_privilege(
            'authenticated','public.course_batches_v2',
            'google_classroom_link','SELECT'
        )

    UNION ALL SELECT
        'Direct WhatsApp group link blocked',
        NOT has_column_privilege(
            'authenticated','public.course_batches_v2',
            'whatsapp_group_link','SELECT'
        )

    UNION ALL SELECT
        'Direct online class link blocked',
        NOT has_column_privilege(
            'authenticated','public.course_batches_v2',
            'online_class_link','SELECT'
        )

    UNION ALL SELECT
        'Certificate bucket private',
        EXISTS (
            SELECT 1 FROM storage.buckets
            WHERE id = 'certificates'
            AND public IS FALSE
        )

    UNION ALL SELECT
        'Order proof bucket private',
        EXISTS (
            SELECT 1 FROM storage.buckets
            WHERE id = 'order-proofs'
            AND public IS FALSE
        )

    UNION ALL SELECT
        'Anonymous export access blocked',
        NOT has_any_column_privilege(
            'anon','public.orders_syllabus_15_export','SELECT'
        )

    UNION ALL SELECT
        'Authenticated export access blocked',
        NOT has_any_column_privilege(
            'authenticated',
            'public.orders_syllabus_15_export','SELECT'
        )

    UNION ALL SELECT
        'Anonymous booking RPC blocked',
        NOT has_function_privilege(
            'anon',
            'public.reserve_learning_order(text,uuid,text,text,text,uuid,text)',
            'EXECUTE'
        )

    UNION ALL SELECT
        'Authenticated booking RPC blocked',
        NOT has_function_privilege(
            'authenticated',
            'public.reserve_learning_order(text,uuid,text,text,text,uuid,text)'
                ::text,
            'EXECUTE'
        )

    UNION ALL SELECT
        'Server booking RPC available',
        has_function_privilege(
            'service_role',
            'public.reserve_learning_order(text,uuid,text,text,text,uuid,text)',
            'EXECUTE'
        )

    UNION ALL SELECT
        'Direct recording purchase RPC blocked',
        NOT has_function_privilege(
            'authenticated',
            'public.reserve_recording_order(uuid,text,text,numeric,text,text)',
            'EXECUTE'
        )

    UNION ALL SELECT
        'Direct checkout RPC blocked',
        NOT has_function_privilege(
            'authenticated',
            'public.my_checkout_orders(text,uuid,text)',
            'EXECUTE'
        )

    UNION ALL SELECT
        'Student classroom RPC available',
        has_function_privilege(
            'authenticated',
            'public.student_learning_batches()','EXECUTE'
        )

    UNION ALL SELECT
        'Anonymous classroom RPC blocked',
        NOT has_function_privilege(
            'anon',
            'public.student_learning_batches()','EXECUTE'
        )

    UNION ALL SELECT
        'Guest linking available to students',
        has_function_privilege(
            'authenticated',
            'public.link_guest_bookings()','EXECUTE'
        )

    UNION ALL SELECT
        'Anonymous guest linking blocked',
        NOT has_function_privilege(
            'anon',
            'public.link_guest_bookings()','EXECUTE'
        )

    UNION ALL SELECT
        'Direct premium activation blocked',
        NOT has_function_privilege(
            'authenticated',
            'public.activate_premium_subscription(uuid,uuid,integer)',
            'EXECUTE'
        )

)
SELECT
    test,
    CASE WHEN passed IS TRUE
        THEN 'PASS'
        ELSE 'FAIL'
    END AS result
FROM checks
ORDER BY passed ASC NULLS FIRST, test;

ROLLBACK;