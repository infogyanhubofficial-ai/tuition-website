BEGIN;

DO $$
DECLARE
    test_case record;
    test_key text;
    i integer;
BEGIN
    FOR test_case IN
        SELECT * FROM (VALUES
            ('guest_session', 30),
            ('booking', 10),
            ('recording_checkout', 10),
            ('payment_proof', 5),
            ('order_lookup', 60),
            ('guest_session_ip', 300),
            ('booking_ip', 100),
            ('recording_checkout_ip', 100),
            ('payment_proof_ip', 50),
            ('order_lookup_ip', 600)
        ) AS tests(scope, max_requests)
    LOOP
        test_key := replace(gen_random_uuid()::text, '-', '')
                 || replace(gen_random_uuid()::text, '-', '');

        FOR i IN 1..test_case.max_requests LOOP
            IF public.consume_checkout_rate_limit(
                test_case.scope,
                test_key
            ) IS DISTINCT FROM true THEN
                RAISE EXCEPTION
                    'FAIL: % rejected request %',
                    test_case.scope, i;
            END IF;
        END LOOP;

        IF public.consume_checkout_rate_limit(
            test_case.scope,
            test_key
        ) IS DISTINCT FROM false THEN
            RAISE EXCEPTION
                'FAIL: % exceeded maximum limit',
                test_case.scope;
        END IF;

        RAISE NOTICE 'PASS: % - limit % enforced',
            test_case.scope,
            test_case.max_requests;
    END LOOP;
END;
$$;

-- Verify RPC permissions

SELECT
    has_function_privilege(
        'anon',
        'public.consume_checkout_rate_limit(text,text)',
        'EXECUTE'
    ) AS anon_access,

    has_function_privilege(
        'authenticated',
        'public.consume_checkout_rate_limit(text,text)',
        'EXECUTE'
    ) AS authenticated_access,

    has_function_privilege(
        'service_role',
        'public.consume_checkout_rate_limit(text,text)',
        'EXECUTE'
    ) AS service_role_access;

ROLLBACK;