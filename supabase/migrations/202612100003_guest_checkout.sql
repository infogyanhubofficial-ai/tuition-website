
BEGIN;

-- =====================================================
-- 1. FIX AUTHENTICATED RECORDING RESERVATION
-- =====================================================

CREATE OR REPLACE FUNCTION public.reserve_recording_order(
    owner uuid,
    address text,
    item_name text,
    fee numeric,
    learner text,
    phone text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
    target uuid;
BEGIN
    address := lower(btrim(address));

    IF owner IS NULL
        OR address IS NULL
        OR address IN (
            '',
            'unknown@gmail.com',
            'student@example.com'
        )
        OR fee IS NULL
        OR fee <= 0
        OR fee::text IN ('NaN', 'Infinity', '-Infinity')
        OR nullif(btrim(item_name), '') IS NULL
        OR nullif(btrim(learner), '') IS NULL
        OR nullif(btrim(phone), '') IS NULL
        OR NOT public.server_verified_email(owner, address)
    THEN
        RAISE EXCEPTION 'Invalid recording reservation';
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended(owner::text || item_name, 0)
    );

    SELECT o.id INTO target
    FROM public.orders_v2 o
    WHERE o.user_id = owner
        AND o.order_name = item_name
        AND o.order_type = 'recording'
        AND o.deleted IS NOT TRUE
        AND o.remaining_amount > 0
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT 1;

    IF target IS NULL THEN
        INSERT INTO public.orders_v2 (
            user_id,
            order_type,
            order_name,
            locked_price,
            paid_amount,
            full_name,
            email,
            whatsapp_number,
            status
        )
        VALUES (
            owner,
            'recording',
            item_name,
            fee,
            0,
            btrim(learner),
            address,
            btrim(phone),
            'pending'
        )
        RETURNING id INTO target;
    END IF;

    RETURN target;
END;
$function$;


-- =====================================================
-- 2. PRIVATE GUEST CHECKOUT AUTHORIZATION TABLE
-- =====================================================

CREATE TABLE public.guest_checkout_sessions (
    order_id uuid PRIMARY KEY
        REFERENCES public.orders_v2(id) ON DELETE CASCADE,

    session_hash text NOT NULL
        CHECK (session_hash ~ '^[a-f0-9]{64}$'),

    created_at timestamptz NOT NULL DEFAULT now(),

    expires_at timestamptz NOT NULL
        DEFAULT (now() + interval '24 hours'),

    revoked_at timestamptz,

    CONSTRAINT guest_checkout_valid_expiry
        CHECK (expires_at > created_at)
);

ALTER TABLE public.guest_checkout_sessions
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.guest_checkout_sessions
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.guest_checkout_sessions
TO service_role;

CREATE INDEX guest_checkout_session_hash_idx
ON public.guest_checkout_sessions(session_hash);

CREATE INDEX guest_checkout_expiry_idx
ON public.guest_checkout_sessions(expires_at);


-- =====================================================
-- 3. GUEST RECORDING ORDER RESERVATION
-- =====================================================

CREATE OR REPLACE FUNCTION public.reserve_guest_recording_order(
    address text,
    item_name text,
    fee numeric,
    learner text,
    phone text,
    checkout_hash text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
    target uuid;
BEGIN
    address := lower(btrim(address));
    item_name := btrim(item_name);

    IF address IS NULL
        OR address IN (
            '',
            'unknown@gmail.com',
            'student@example.com'
        )
        OR length(address) > 254
        OR address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
        OR fee IS NULL
        OR fee <= 0
        OR fee::text IN ('NaN', 'Infinity', '-Infinity')
        OR nullif(item_name, '') IS NULL
        OR length(item_name) > 254
        OR nullif(btrim(learner), '') IS NULL
        OR length(learner) > 254
        OR nullif(btrim(phone), '') IS NULL
        OR length(phone) > 254
        OR checkout_hash IS NULL
        OR checkout_hash !~ '^[a-f0-9]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid guest reservation';
    END IF;

    -- Serialize requests from the same guest session.

    PERFORM pg_advisory_xact_lock(
        hashtextextended(checkout_hash, 0)
    );

    -- Reuse only an order authorized for this session.

    SELECT o.id INTO target
    FROM public.orders_v2 o
    JOIN public.guest_checkout_sessions g
        ON g.order_id = o.id
    WHERE g.session_hash = checkout_hash
        AND g.expires_at > now()
        AND g.revoked_at IS NULL
        AND o.user_id IS NULL
        AND o.deleted IS NOT TRUE
        AND o.order_type = 'recording'
        AND o.order_name = item_name
        AND lower(btrim(o.email)) = address
        AND o.remaining_amount > 0
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT 1;

    IF target IS NOT NULL THEN
        RETURN target;
    END IF;

    -- Never authorize an existing order using email alone.

    INSERT INTO public.orders_v2 (
        user_id,
        order_type,
        order_name,
        locked_price,
        paid_amount,
        full_name,
        email,
        whatsapp_number,
        status
    )
    VALUES (
        NULL,
        'recording',
        item_name,
        fee,
        0,
        btrim(learner),
        address,
        btrim(phone),
        'pending'
    )
    RETURNING id INTO target;

    INSERT INTO public.guest_checkout_sessions (
        order_id,
        session_hash
    )
    VALUES (
        target,
        checkout_hash
    );

    RETURN target;
END;
$function$;


-- =====================================================
-- 4. GUEST ONLINE AND PHYSICAL COURSE RESERVATION
-- =====================================================

CREATE OR REPLACE FUNCTION public.reserve_guest_learning_order(
    kind text,
    item uuid,
    learner text,
    address text,
    phone text,
    checkout_hash text,
    note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
    target uuid;
    enrollment uuid;
    lead uuid;
    batch public.course_batches_v2%rowtype;
    physical public.physicalcourses%rowtype;
    title text;
    fee numeric;
BEGIN
    address := lower(btrim(address));

    -- Validate guest booking details.

    IF kind IS NULL
        OR kind NOT IN ('online', 'physical')
        OR item IS NULL
        OR address IS NULL
        OR address IN (
            '',
            'unknown@gmail.com',
            'student@example.com'
        )
        OR length(address) > 254
        OR address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
        OR nullif(btrim(learner), '') IS NULL
        OR length(learner) > 254
        OR nullif(btrim(phone), '') IS NULL
        OR length(phone) > 254
        OR length(note) > 2000
        OR checkout_hash IS NULL
        OR checkout_hash !~ '^[a-f0-9]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid guest reservation';
    END IF;

    -- Use the same transaction lock as the existing
    -- authenticated learning reservation function.

    PERFORM pg_advisory_xact_lock(
        hashtextextended(
            kind || item::text || address,
            0
        )
    );

    -- =================================================
    -- 4A. ONLINE COURSE RESERVATION
    -- =================================================

    IF kind = 'online' THEN

        SELECT * INTO STRICT batch
        FROM public.course_batches_v2
        WHERE id = item
            AND is_active;

        -- Retrieve authoritative course title and fee.

        SELECT coalesce(c.name, s.name), c.fee
        INTO STRICT title, fee
        FROM public.online_courses_v2 c
        JOIN public.syllabi_v2 s
            ON s.id = c.syllabus_id
        WHERE c.syllabus_id = batch.syllabus_id
            AND c.is_active
            AND c.active_batch_no = batch.batch_no;

        IF fee IS NULL
            OR fee <= 0
            OR fee::text IN ('NaN', 'Infinity', '-Infinity')
        THEN
            RAISE EXCEPTION 'Invalid course fee';
        END IF;

        -- Reuse only an existing order authorized
        -- for this exact guest checkout session.

        SELECT o.id INTO target
        FROM public.orders_v2 o
        JOIN public.enrollments_v2 e
            ON e.id = o.enrollment_id
        JOIN public.guest_checkout_sessions g
            ON g.order_id = o.id
        WHERE e.batch_id = item
            AND lower(btrim(e.email)) = address
            AND lower(btrim(o.email)) = address
            AND e.deleted IS NOT TRUE
            AND o.deleted IS NOT TRUE
            AND e.user_id IS NULL
            AND o.user_id IS NULL
            AND o.order_type = 'Online Course'
            AND g.session_hash = checkout_hash
            AND g.expires_at > now()
            AND g.revoked_at IS NULL
        ORDER BY o.created_at DESC, o.id DESC
        LIMIT 1;

        IF target IS NOT NULL THEN
            RETURN target;
        END IF;

        -- Do not expose an existing enrollment or order
        -- to a different guest checkout session.

        IF EXISTS (
            SELECT 1
            FROM public.enrollments_v2 e
            WHERE e.batch_id = item
                AND e.deleted IS NOT TRUE
                AND lower(btrim(e.email)) = address
        ) THEN
            RAISE EXCEPTION 'Reservation unavailable';
        END IF;

        -- Create a new guest enrollment.

        INSERT INTO public.enrollments_v2 (
            batch_id,
            user_id,
            full_name,
            email,
            whatsapp_number,
            remarks
        )
        VALUES (
            item,
            NULL,
            btrim(learner),
            address,
            btrim(phone),
            note
        )
        RETURNING id INTO enrollment;

        -- Create the corresponding online course order.

        INSERT INTO public.orders_v2 (
            enrollment_id,
            user_id,
            order_type,
            order_name,
            locked_price,
            paid_amount,
            full_name,
            email,
            whatsapp_number,
            status
        )
        VALUES (
            enrollment,
            NULL,
            'Online Course',
            title,
            fee,
            0,
            btrim(learner),
            address,
            btrim(phone),
            'pending'
        )
        RETURNING id INTO target;


    -- =================================================
    -- 4B. PHYSICAL COURSE RESERVATION
    -- =================================================

    ELSIF kind = 'physical' THEN

        SELECT * INTO STRICT physical
        FROM public.physicalcourses
        WHERE id = item
            AND is_active;

        -- Retrieve authoritative physical course fee.

        fee := coalesce(
            physical.discount_price,
            physical.price
        );

        IF fee IS NULL
            OR fee <= 0
            OR fee::text IN ('NaN', 'Infinity', '-Infinity')
        THEN
            RAISE EXCEPTION 'Invalid course fee';
        END IF;

        IF physical.batch_no IS NULL
            OR nullif(btrim(physical.course_code), '') IS NULL
            OR nullif(btrim(physical.location), '') IS NULL
        THEN
            RAISE EXCEPTION 'Incomplete course configuration';
        END IF;

        -- Reuse only an authorized guest order.

        SELECT o.id INTO target
        FROM public.orders_v2 o
        JOIN public.physical_leads p
            ON p.id = o.leads_id
        JOIN public.guest_checkout_sessions g
            ON g.order_id = o.id
        WHERE p.course_id = item
            AND p.batch_no = physical.batch_no
            AND lower(btrim(p.email)) = address
            AND lower(btrim(o.email)) = address
            AND p.deleted IS NOT TRUE
            AND o.deleted IS NOT TRUE
            AND o.user_id IS NULL
            AND o.order_type = 'Physical Class'
            AND g.session_hash = checkout_hash
            AND g.expires_at > now()
            AND g.revoked_at IS NULL
        ORDER BY o.created_at DESC, o.id DESC
        LIMIT 1;

        IF target IS NOT NULL THEN
            RETURN target;
        END IF;

        -- Prevent duplicate physical reservations
        -- from unauthorized guest sessions.

        IF EXISTS (
            SELECT 1
            FROM public.physical_leads p
            WHERE p.course_id = item
                AND p.batch_no = physical.batch_no
                AND p.deleted IS NOT TRUE
                AND lower(btrim(p.email)) = address
        ) THEN
            RAISE EXCEPTION 'Reservation unavailable';
        END IF;

        -- Create the physical course lead.

        INSERT INTO public.physical_leads (
            course_id,
            course_code,
            start_date,
            course_title,
            category,
            full_name,
            phone,
            email,
            office_location,
            course_price,
            discount_price,
            booking_amount,
            source,
            status,
            remarks,
            batch_no
        )
        VALUES (
            item,
            physical.course_code,
            physical.start_date,
            physical.title,
            physical.category,
            btrim(learner),
            btrim(phone),
            address,
            physical.location,
            fee,
            fee,
            round(fee * 0.1),
            'Website',
            'new',
            coalesce(note, 'Initiated Booking'),
            physical.batch_no
        )
        RETURNING id INTO lead;

        -- Existing database trigger creates the order.
        -- Verify the generated order before granting access.

        SELECT o.id INTO STRICT target
        FROM public.orders_v2 o
        WHERE o.leads_id = lead
            AND o.deleted IS NOT TRUE
            AND o.user_id IS NULL
            AND o.order_type = 'Physical Class'
            AND o.locked_price = fee
            AND lower(btrim(o.email)) = address;

    END IF;

    IF target IS NULL THEN
        RAISE EXCEPTION 'Reservation unavailable';
    END IF;

    -- Create authorization atomically with the new order.

    INSERT INTO public.guest_checkout_sessions (
        order_id,
        session_hash
    )
    VALUES (
        target,
        checkout_hash
    );

    RETURN target;
END;
$function$;


-- =====================================================
-- 5. SERVER-SIDE GUEST AUTHORIZATION CHECK
-- =====================================================

CREATE OR REPLACE FUNCTION public.verify_guest_order_access(
    target_order uuid,
    checkout_hash text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.guest_checkout_sessions g
        JOIN public.orders_v2 o
            ON o.id = g.order_id
        WHERE g.order_id = target_order
            AND g.session_hash = checkout_hash
            AND g.expires_at > now()
            AND g.revoked_at IS NULL
            AND o.user_id IS NULL
            AND o.deleted IS NOT TRUE
            AND (
                o.enrollment_id IS NULL
                OR EXISTS (
                    SELECT 1
                    FROM public.enrollments_v2 e
                    WHERE e.id = o.enrollment_id
                        AND e.user_id IS NULL
                        AND e.deleted IS NOT TRUE
                        AND lower(btrim(e.email))
                            = lower(btrim(o.email))
                )
            )
            AND (
                o.leads_id IS NULL
                OR EXISTS (
                    SELECT 1
                    FROM public.physical_leads p
                    WHERE p.id = o.leads_id
                        AND p.deleted IS NOT TRUE
                        AND lower(btrim(p.email))
                            = lower(btrim(o.email))
                )
            )
    );
$function$;


-- =====================================================
-- 6. AUTHENTICATED RECORDING RPC PERMISSIONS
-- =====================================================

REVOKE ALL ON FUNCTION
public.reserve_recording_order(
    uuid,text,text,numeric,text,text
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.reserve_recording_order(
    uuid,text,text,numeric,text,text
)
TO service_role;


-- =====================================================
-- 7. GUEST RECORDING RPC PERMISSIONS
-- =====================================================

REVOKE ALL ON FUNCTION
public.reserve_guest_recording_order(
    text,text,numeric,text,text,text
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.reserve_guest_recording_order(
    text,text,numeric,text,text,text
)
TO service_role;


-- =====================================================
-- 8. GUEST LEARNING RPC PERMISSIONS
-- =====================================================

REVOKE ALL ON FUNCTION
public.reserve_guest_learning_order(
    text,uuid,text,text,text,text,text
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.reserve_guest_learning_order(
    text,uuid,text,text,text,text,text
)
TO service_role;


-- =====================================================
-- 9. GUEST AUTHORIZATION RPC PERMISSIONS
-- =====================================================

REVOKE ALL ON FUNCTION
public.verify_guest_order_access(uuid,text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.verify_guest_order_access(uuid,text)
TO service_role;


COMMIT;
