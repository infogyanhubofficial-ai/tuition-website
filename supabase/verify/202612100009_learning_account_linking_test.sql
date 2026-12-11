BEGIN;

DO $$
DECLARE
    test_user uuid := gen_random_uuid();

    wrong_user uuid :=
        '22222222-2222-4222-8222-222222222222';

    test_email text :=
        'linking-test-' || gen_random_uuid()::text || '@example.com';

    guest_hash text :=
        replace(gen_random_uuid()::text, '-', '') ||
        replace(gen_random_uuid()::text, '-', '');

    online_order uuid;
    physical_order uuid;
    recording_order uuid;
    enrollment uuid;
    deleted_order uuid;

BEGIN

    -- TEST 01: Create temporary verified user.

    INSERT INTO auth.users (
        id,
        email,
        email_confirmed_at,
        raw_app_meta_data,
        raw_user_meta_data
    )
    VALUES (
        test_user,
        test_email,
        now(),
        '{"provider":"google"}'::jsonb,
        '{"full_name":"Account Linking Test"}'::jsonb
    );

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE id = test_user
        AND role = 'student'
    ) THEN
        RAISE EXCEPTION 'Automatic profile creation failed';
    END IF;

    RAISE NOTICE 'PASS 01: Automatic profile creation';

    -- TEST 02: Create guest online order.

    online_order := public.reserve_guest_learning_order(
        'online',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        'Test Student',
        test_email,
        '9800000001',
        guest_hash,
        'Account linking test'
    );

    SELECT enrollment_id INTO enrollment
    FROM public.orders_v2
    WHERE id = online_order;

    IF online_order IS NULL OR enrollment IS NULL THEN
        RAISE EXCEPTION 'Online reservation failed';
    END IF;

    RAISE NOTICE 'PASS 02: Guest online order created';

    -- TEST 03: Create guest physical order.

    physical_order := public.reserve_guest_learning_order(
        'physical',
        'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        'Test Student',
        test_email,
        '9800000001',
        guest_hash,
        'Account linking test'
    );

    IF physical_order IS NULL THEN
        RAISE EXCEPTION 'Physical reservation failed';
    END IF;

    RAISE NOTICE 'PASS 03: Guest physical order created';

    -- TEST 04: Create guest recording order.

    recording_order := public.reserve_guest_recording_order(
        test_email,
        'Test Recording ' || gen_random_uuid()::text,
        999,
        'Test Student',
        '9800000001',
        guest_hash
    );

    IF recording_order IS NULL THEN
        RAISE EXCEPTION 'Recording reservation failed';
    END IF;

    RAISE NOTICE 'PASS 04: Guest recording order created';

    -- TEST 05: Verify guest access to all orders.

    IF public.verify_guest_order_access(
        online_order, guest_hash
    ) IS NOT TRUE
    OR public.verify_guest_order_access(
        physical_order, guest_hash
    ) IS NOT TRUE
    OR public.verify_guest_order_access(
        recording_order, guest_hash
    ) IS NOT TRUE THEN
        RAISE EXCEPTION 'Guest access failed';
    END IF;

    RAISE NOTICE 'PASS 05: All guest orders accessible';

    -- Create deleted order for protection test.

    deleted_order := public.reserve_guest_recording_order(
        test_email,
        'Deleted Test ' || gen_random_uuid()::text,
        999,
        'Test Student',
        '9800000001',
        guest_hash
    );

    UPDATE public.orders_v2
    SET deleted = true
    WHERE id = deleted_order;

    -- TEST 06: Wrong account cannot claim orders.

    PERFORM set_config(
        'request.jwt.claim.sub',
        wrong_user::text,
        true
    );

    PERFORM public.link_guest_bookings();

    IF EXISTS (
        SELECT 1
        FROM public.orders_v2
        WHERE id IN (
            online_order,
            physical_order,
            recording_order
        )
        AND user_id IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'Wrong account claimed orders';
    END IF;

    RAISE NOTICE 'PASS 06: Wrong account blocked';

    -- Link orders using correct verified account.

    PERFORM set_config(
        'request.jwt.claim.sub',
        test_user::text,
        true
    );

    PERFORM public.link_guest_bookings();

    -- TEST 07: Online order linked.

    IF NOT EXISTS (
        SELECT 1 FROM public.orders_v2
        WHERE id = online_order
        AND user_id = test_user
    ) THEN
        RAISE EXCEPTION 'Online order linking failed';
    END IF;

    RAISE NOTICE 'PASS 07: Online order linked';

    -- TEST 08: Online enrollment linked.

    IF NOT EXISTS (
        SELECT 1 FROM public.enrollments_v2
        WHERE id = enrollment
        AND user_id = test_user
    ) THEN
        RAISE EXCEPTION 'Enrollment linking failed';
    END IF;

    RAISE NOTICE 'PASS 08: Online enrollment linked';

    -- TEST 09: Physical order linked.

    IF NOT EXISTS (
        SELECT 1 FROM public.orders_v2
        WHERE id = physical_order
        AND user_id = test_user
    ) THEN
        RAISE EXCEPTION 'Physical order linking failed';
    END IF;

    RAISE NOTICE 'PASS 09: Physical order linked';

    -- TEST 10: Recording order linked.

    IF NOT EXISTS (
        SELECT 1 FROM public.orders_v2
        WHERE id = recording_order
        AND user_id = test_user
    ) THEN
        RAISE EXCEPTION 'Recording order linking failed';
    END IF;

    RAISE NOTICE 'PASS 10: Recording order linked';

    -- TEST 11: Deleted order must remain unclaimed.

    IF NOT EXISTS (
        SELECT 1 FROM public.orders_v2
        WHERE id = deleted_order
        AND user_id IS NULL
        AND deleted = true
    ) THEN
        RAISE EXCEPTION 'Deleted order protection failed';
    END IF;

    RAISE NOTICE 'PASS 11: Deleted order protected';

    -- TEST 12: Guest access blocked after linking.

    IF public.verify_guest_order_access(
        online_order, guest_hash
    ) IS DISTINCT FROM false
    OR public.verify_guest_order_access(
        physical_order, guest_hash
    ) IS DISTINCT FROM false
    OR public.verify_guest_order_access(
        recording_order, guest_hash
    ) IS DISTINCT FROM false THEN
        RAISE EXCEPTION 'Guest access remains active';
    END IF;

    RAISE NOTICE 'PASS 12: Guest access blocked after linking';

    -- TEST 13: Repeated linking preserves ownership.

    PERFORM public.link_guest_bookings();

    IF (
        SELECT COUNT(*)
        FROM public.orders_v2
        WHERE id IN (
            online_order,
            physical_order,
            recording_order
        )
        AND user_id = test_user
    ) <> 3 THEN
        RAISE EXCEPTION 'Repeated linking failed';
    END IF;

    RAISE NOTICE 'PASS 13: Repeated linking safe';

END;
$$;

ROLLBACK;