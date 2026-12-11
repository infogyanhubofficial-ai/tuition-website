BEGIN;

DO $$
DECLARE
    student_a uuid :=
        '11111111-1111-4111-8111-111111111111';

    student_b uuid :=
        '22222222-2222-4222-8222-222222222222';

    guest_hash text :=
        replace(gen_random_uuid()::text, '-', '') ||
        replace(gen_random_uuid()::text, '-', '');

    target uuid;
    owner_id uuid;
    item_name text :=
        'Account Linking Test ' || gen_random_uuid()::text;

BEGIN
    -- Create a guest recording order.

    target := public.reserve_guest_recording_order(
        'student-a@example.com',
        item_name,
        999,
        'Test Student A',
        '9800000001',
        guest_hash
    );

    IF target IS NULL THEN
        RAISE EXCEPTION 'Guest order creation failed';
    END IF;

    RAISE NOTICE 'PASS 01: Guest order created';

    -- Confirm initial guest access.

    IF public.verify_guest_order_access(
        target, guest_hash
    ) IS NOT TRUE THEN
        RAISE EXCEPTION 'Guest access failed';
    END IF;

    RAISE NOTICE 'PASS 02: Guest access valid';

    -- Wrong account attempts linking.

    PERFORM set_config(
        'request.jwt.claim.sub',
        student_b::text,
        true
    );

    PERFORM public.link_guest_bookings();

    SELECT user_id INTO owner_id
    FROM public.orders_v2
    WHERE id = target;

    IF owner_id IS NOT NULL THEN
        RAISE EXCEPTION 'Wrong account claimed order';
    END IF;

    RAISE NOTICE 'PASS 03: Wrong account blocked';

    -- Correct account attempts linking.

    PERFORM set_config(
        'request.jwt.claim.sub',
        student_a::text,
        true
    );

    PERFORM public.link_guest_bookings();

    SELECT user_id INTO owner_id
    FROM public.orders_v2
    WHERE id = target;

    IF owner_id IS DISTINCT FROM student_a THEN
        RAISE EXCEPTION 'Correct account linking failed';
    END IF;

    RAISE NOTICE 'PASS 04: Correct account linked';

    -- Guest access must stop after linking.

    IF public.verify_guest_order_access(
        target, guest_hash
    ) IS DISTINCT FROM false THEN
        RAISE EXCEPTION 'Guest access remains active';
    END IF;

    RAISE NOTICE 'PASS 05: Guest access blocked after linking';

    -- Repeated linking.

    PERFORM public.link_guest_bookings();

    SELECT user_id INTO owner_id
    FROM public.orders_v2
    WHERE id = target;

    IF owner_id IS DISTINCT FROM student_a THEN
        RAISE EXCEPTION 'Repeated linking failed';
    END IF;

    RAISE NOTICE 'PASS 06: Repeated linking preserves owner';

    -- Wrong account cannot overwrite ownership.

    PERFORM set_config(
        'request.jwt.claim.sub',
        student_b::text,
        true
    );

    PERFORM public.link_guest_bookings();

    SELECT user_id INTO owner_id
    FROM public.orders_v2
    WHERE id = target;

    IF owner_id IS DISTINCT FROM student_a THEN
        RAISE EXCEPTION 'Existing ownership changed';
    END IF;

    RAISE NOTICE 'PASS 07: Existing ownership protected';

END;
$$;

ROLLBACK;