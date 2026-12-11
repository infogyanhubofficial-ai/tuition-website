
BEGIN;

-- 1. Rate limit storage

CREATE TABLE public.checkout_rate_limits (
    scope text NOT NULL,
    key_hash text NOT NULL,
    window_start timestamptz NOT NULL,
    request_count integer NOT NULL DEFAULT 1,

    PRIMARY KEY (scope, key_hash, window_start),

    CONSTRAINT valid_rate_limit_hash
        CHECK (key_hash ~ '^[a-f0-9]{64}$'),

    CONSTRAINT valid_request_count
        CHECK (request_count > 0)
);

ALTER TABLE public.checkout_rate_limits
ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.checkout_rate_limits
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
ON TABLE public.checkout_rate_limits
TO service_role;

CREATE INDEX checkout_rate_limits_window_idx
ON public.checkout_rate_limits (window_start);


-- 2. Atomic rate limiting function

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


-- 3. Expired rate limit record cleanup

CREATE OR REPLACE FUNCTION public.cleanup_checkout_rate_limits()
RETURNS bigint
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
    removed_count bigint;
BEGIN

    DELETE FROM public.checkout_rate_limits
    WHERE window_start < now() - interval '24 hours';

    GET DIAGNOSTICS removed_count = ROW_COUNT;

    RETURN removed_count;

END;
$function$;


-- 4. Restrict RPC permissions

REVOKE ALL ON FUNCTION
public.consume_checkout_rate_limit(text, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.consume_checkout_rate_limit(text, text)
TO service_role;

REVOKE ALL ON FUNCTION
public.cleanup_checkout_rate_limits()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
public.cleanup_checkout_rate_limits()
TO service_role;

COMMIT;
