-- GYANHUB SECURITY RECOVERY GUARD
-- Automatic rollback intentionally disabled.
-- Use a reviewed forward fix or tested backup recovery.

DO $$
BEGIN
    RAISE EXCEPTION
    'Unsafe automatic rollback blocked. Use reviewed recovery procedure.';
END $$;
