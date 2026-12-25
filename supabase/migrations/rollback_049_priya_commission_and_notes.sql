BEGIN;

-- Rollback for Migration 049 (non-destructive to student/order/payment/accounting data).
DROP FUNCTION IF EXISTS public.append_priya_admission_note(text, uuid, uuid, text, uuid);
DROP FUNCTION IF EXISTS public.admin_delete_desk_commission(uuid, text, text);
DROP FUNCTION IF EXISTS public.admin_update_desk_commission(uuid, integer, text, text, text, boolean, text);

-- Restore original desk_commission_summary(boolean)
CREATE OR REPLACE FUNCTION public.desk_commission_summary(registrar boolean)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'rate', 100,
    'eligible', count(*),
    'pending', coalesce(sum(amount) FILTER (WHERE eligibility_status = 'pending'), 0),
    'payable', coalesce(sum(amount) FILTER (WHERE eligibility_status = 'payable'), 0),
    'rows', coalesce(
      jsonb_agg(
        jsonb_build_object(
          'name', full_name,
          'course', course_name,
          'batch', batch_no,
          'date', booked_at,
          'amount', amount,
          'status', eligibility_status
        ) || CASE
          WHEN registrar THEN jsonb_build_object(
            'id', admission,
            'version', version,
            'paidAt', paid_at,
            'settlement', settlement,
            'actor', paid_by
          )
          ELSE '{}'::jsonb
        END
        ORDER BY booked_at DESC, admission
      ),
      '[]'::jsonb
    )
  ) || CASE
    WHEN registrar THEN jsonb_build_object(
      'paid', coalesce(sum(amount) FILTER (WHERE eligibility_status = 'paid'), 0)
    )
    ELSE '{}'::jsonb
  END
  FROM public.desk_commission_status
  WHERE eligibility_status IN ('pending', 'payable')
     OR (registrar AND eligibility_status = 'paid');
$$;

REVOKE ALL ON FUNCTION public.desk_commission_summary(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.desk_commission_summary(boolean) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
