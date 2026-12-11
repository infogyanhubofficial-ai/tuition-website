
BEGIN;

CREATE OR REPLACE FUNCTION public.submit_checkout_payment_proof(
    target_order uuid,
    account_id uuid,
    checkout_hash text,
    quoted_amount numeric,
    proof_file uuid
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
    current_order public.orders_v2%ROWTYPE;
    guest_session public.guest_checkout_sessions%ROWTYPE;
    authorized boolean := false;
    due numeric;
    deposit numeric;
    deposit_allowed boolean := false;
    accepted_amount numeric;
    proof_path text;
BEGIN

    -- Validate request parameters.

    IF target_order IS NULL
        OR proof_file IS NULL
        OR quoted_amount IS NULL
        OR quoted_amount <= 0
        OR quoted_amount::text IN (
            'NaN', 'Infinity', '-Infinity'
        )
    THEN
        RETURN NULL;
    END IF;


    -- Lock the order against concurrent updates.

    SELECT o.*
    INTO current_order
    FROM public.orders_v2 o
    WHERE o.id = target_order
        AND o.deleted IS NOT TRUE
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;


    -- Authenticated account authorization.

    IF account_id IS NOT NULL THEN

        IF current_order.user_id IS NOT NULL THEN

            authorized :=
                current_order.user_id = account_id;

        ELSE

            authorized :=
                public.server_verified_email(
                    account_id,
                    current_order.email
                );

        END IF;

    END IF;


    -- Guest session authorization.

    IF NOT authorized
        AND current_order.user_id IS NULL
        AND checkout_hash IS NOT NULL
        AND checkout_hash ~ '^[a-f0-9]{64}$'
    THEN

        SELECT g.*
        INTO guest_session
        FROM public.guest_checkout_sessions g
        WHERE g.order_id = target_order
            AND g.session_hash = checkout_hash
            AND g.revoked_at IS NULL
            AND g.expires_at > clock_timestamp()
        FOR UPDATE;

        IF FOUND THEN

            authorized :=
                public.verify_guest_order_access(
                    target_order,
                    checkout_hash
                );

        END IF;

    END IF;


    IF authorized IS DISTINCT FROM true THEN
        RETURN NULL;
    END IF;


    -- Reject duplicate pending payments.

    IF current_order.pending_amount <> 0 THEN
        RETURN NULL;
    END IF;


    -- Calculate valid payment amounts.

    due := current_order.remaining_amount;

    IF due IS NULL
        OR due <= 0
        OR due::text IN (
            'NaN', 'Infinity', '-Infinity'
        )
    THEN
        RETURN NULL;
    END IF;

    deposit := least(
        due,
        round(current_order.locked_price * 0.1)
    );

    -- Determine whether an initial deposit is permitted.

IF current_order.paid_amount = 0 THEN

    IF lower(current_order.order_type) = 'physical class' THEN

        deposit_allowed := true;

    ELSIF lower(current_order.order_type) = 'online course' THEN

        SELECT EXISTS (
            SELECT 1
            FROM public.enrollments_v2 e
            JOIN public.course_batches_v2 b
                ON b.id = e.batch_id
            WHERE e.id = current_order.enrollment_id
                AND e.deleted IS NOT TRUE
                AND b.start_datetime IS NOT NULL
                AND b.start_datetime > clock_timestamp()
        )
        INTO deposit_allowed;

    END IF;

END IF;

    IF quoted_amount = due THEN

        accepted_amount := due;

    ELSIF deposit_allowed
    AND quoted_amount = deposit
    AND deposit > 0
    THEN

        accepted_amount := deposit;

    ELSE

        RETURN NULL;

    END IF;


    -- Generate the canonical private proof path.

    proof_path :=
        '/api/payment-proof/'
        || target_order::text
        || '/'
        || proof_file::text;


    -- Update payment without changing verified paid amount.

    UPDATE public.orders_v2
    SET
        pending_amount = accepted_amount,
        payment_screenshots = array_append(
            coalesce(
                payment_screenshots,
                ARRAY[]::text[]
            ),
            proof_path
        ),
        status = 'pending',
        updated_at = clock_timestamp()
    WHERE id = target_order
        AND deleted IS NOT TRUE
        AND pending_amount = 0;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    RETURN accepted_amount;

END;
$function$;


-- Restrict direct access to the server.

REVOKE ALL ON FUNCTION
public.submit_checkout_payment_proof(
    uuid, uuid, text, numeric, uuid
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.submit_checkout_payment_proof(
    uuid, uuid, text, numeric, uuid
)
TO service_role;

COMMIT;
