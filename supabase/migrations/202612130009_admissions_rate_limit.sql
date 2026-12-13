BEGIN;

CREATE OR REPLACE FUNCTION public.consume_checkout_rate_limit(
    request_scope text,
    request_key text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
    max_requests integer;
    current_window timestamptz;
    current_count integer;
BEGIN
    IF request_key IS NULL
        OR request_key !~ '^[a-f0-9]{64}$'
    THEN
        RAISE EXCEPTION 'Invalid rate limit key';
    END IF;

    max_requests := CASE request_scope
        WHEN 'guest_session' THEN 30
        WHEN 'booking' THEN 10
        WHEN 'recording_checkout' THEN 10
        WHEN 'payment_proof' THEN 5
        WHEN 'order_lookup' THEN 60

        WHEN 'guest_session_ip' THEN 300
        WHEN 'booking_ip' THEN 100
        WHEN 'recording_checkout_ip' THEN 100
        WHEN 'payment_proof_ip' THEN 50
        WHEN 'order_lookup_ip' THEN 600
        WHEN 'registrar_login_ip' THEN 10
        WHEN 'admissions_login_ip' THEN 5

        ELSE NULL
    END;

    IF max_requests IS NULL THEN
        RAISE EXCEPTION 'Invalid rate limit scope';
    END IF;

    current_window := to_timestamp(
        floor(
            extract(epoch FROM clock_timestamp()) / 600
        ) * 600
    );

    INSERT INTO public.checkout_rate_limits AS limits (
        scope,
        key_hash,
        window_start,
        request_count
    )
    VALUES (
        request_scope,
        request_key,
        current_window,
        1
    )
    ON CONFLICT (scope, key_hash, window_start)
    DO UPDATE
    SET request_count = limits.request_count + 1
    WHERE limits.request_count < max_requests

    RETURNING request_count INTO current_count;

    RETURN current_count IS NOT NULL;
END;
$function$;

REVOKE ALL ON FUNCTION
public.consume_checkout_rate_limit(text, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.consume_checkout_rate_limit(text, text)
TO service_role;

COMMIT;