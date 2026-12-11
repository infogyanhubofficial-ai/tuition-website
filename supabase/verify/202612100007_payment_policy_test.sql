BEGIN;

DO $$
DECLARE
    test_order uuid;
    test_email text;
    test_hash text;
    test_batch uuid :=
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    result numeric;
BEGIN
    test_email :=
        'policy-test-' || gen_random_uuid()::text
        || '@example.com';

    test_hash :=
        replace(gen_random_uuid()::text, '-', '')
        || replace(gen_random_uuid()::text, '-', '');

    -- Prepare upcoming online course.

    UPDATE public.course_batches_v2
    SET start_datetime = now() + interval '7 days'
    WHERE id = test_batch;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Test batch not found';
    END IF;

    test_order := public.reserve_guest_learning_order(
        'online',
        test_batch,
        'Payment Policy Test',
        test_email,
        '9800000000',
        test_hash,
        'Local test'
    );

    -- TEST 1: Upcoming course accepts deposit.

    result := public.submit_checkout_payment_proof(
        test_order, NULL, test_hash,
        400, gen_random_uuid()
    );

    IF result IS DISTINCT FROM 400 THEN
        RAISE EXCEPTION 'FAIL: Upcoming course deposit';
    END IF;

    RAISE NOTICE 'PASS 1: Upcoming course deposit accepted';

    UPDATE public.orders_v2
    SET pending_amount = 0
    WHERE id = test_order;

    -- TEST 2: Started course rejects deposit.

    UPDATE public.course_batches_v2
    SET start_datetime = now() - interval '1 day'
    WHERE id = test_batch;

    result := public.submit_checkout_payment_proof(
        test_order, NULL, test_hash,
        400, gen_random_uuid()
    );

    IF result IS NOT NULL THEN
        RAISE EXCEPTION 'FAIL: Started course accepted deposit';
    END IF;

    RAISE NOTICE 'PASS 2: Started course deposit rejected';

    -- TEST 3: Started course accepts full payment.

    result := public.submit_checkout_payment_proof(
        test_order, NULL, test_hash,
        4000, gen_random_uuid()
    );

    IF result IS DISTINCT FROM 4000 THEN
        RAISE EXCEPTION 'FAIL: Started course full payment';
    END IF;

    RAISE NOTICE 'PASS 3: Started course full payment accepted';

    UPDATE public.orders_v2
    SET pending_amount = 0
    WHERE id = test_order;

    -- TEST 4: Missing start date rejects deposit.

    UPDATE public.course_batches_v2
    SET start_datetime = NULL
    WHERE id = test_batch;

    result := public.submit_checkout_payment_proof(
        test_order, NULL, test_hash,
        400, gen_random_uuid()
    );

    IF result IS NOT NULL THEN
        RAISE EXCEPTION 'FAIL: Missing start date';
    END IF;

    RAISE NOTICE 'PASS 4: Missing start date deposit rejected';

    -- TEST 5: Previously paid deposit cannot be repeated.

    UPDATE public.course_batches_v2
    SET start_datetime = now() + interval '7 days'
    WHERE id = test_batch;

    UPDATE public.orders_v2
    SET paid_amount = 400,
        pending_amount = 0
    WHERE id = test_order;

    result := public.submit_checkout_payment_proof(
        test_order, NULL, test_hash,
        400, gen_random_uuid()
    );

    IF result IS NOT NULL THEN
        RAISE EXCEPTION 'FAIL: Repeated deposit accepted';
    END IF;

    RAISE NOTICE 'PASS 5: Repeated deposit rejected';

    -- TEST 6: Remaining balance accepted.

    result := public.submit_checkout_payment_proof(
        test_order, NULL, test_hash,
        3600, gen_random_uuid()
    );

    IF result IS DISTINCT FROM 3600 THEN
        RAISE EXCEPTION 'FAIL: Remaining balance payment';
    END IF;

    RAISE NOTICE 'PASS 6: Full remaining balance accepted';

END;
$$;

ROLLBACK;