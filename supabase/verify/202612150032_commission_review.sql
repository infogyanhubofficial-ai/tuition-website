-- Authorized database operator only. No student names, contact details or notes.
BEGIN READ ONLY;
SELECT reason, count(*) AS cases
FROM public.desk_commission_review GROUP BY reason ORDER BY reason;
SELECT admission, invoice, reason FROM public.desk_commission_review ORDER BY reason, admission;
SELECT c.attribution, v.eligibility_status, count(*) AS bookings, sum(c.amount) AS rupees
FROM public.desk_commissions c JOIN public.desk_commission_status v USING (admission,invoice)
GROUP BY c.attribution,v.eligibility_status ORDER BY 1,2;
-- The next three checks should return zero rows.
SELECT admission FROM public.desk_commissions GROUP BY admission HAVING count(*)>1;
SELECT c.admission FROM public.desk_commissions c JOIN public.orders_v2 o ON o.id=c.invoice
WHERE c.settlement IS NOT NULL AND NOT EXISTS (SELECT FROM public.desk_commission_review r WHERE r.invoice=c.invoice AND r.decision='paid') AND NOT EXISTS (
  SELECT FROM unnest(public.desk_audit_markers(o.notes)) m WHERE m ~* '^Commission paid to Priya Mam$'
);
SELECT v.admission FROM public.desk_commission_status v
JOIN public.desk_commission_review r ON r.admission=v.admission WHERE v.eligibility_status='payable' AND r.decision IS DISTINCT FROM 'approve';
-- Restricted remediation list. Review original documents before any separate decision.
SELECT r.invoice,r.admission,r.reason,coalesce(o.updated_at,o.created_at) AS version_at
FROM public.desk_commission_review r JOIN public.orders_v2 o ON o.id=r.invoice WHERE r.decision IS NULL;
-- Potential historical intake without any invoice needs link investigation first.
SELECT e.id AS missing_invoice FROM public.enrollments_v2 e
WHERE regexp_replace(lower(e.remarks),'[^a-z]','','g') ~ '(addedby|priya|commiss|comission|reception)'
  AND NOT EXISTS(SELECT FROM public.orders_v2 o WHERE o.enrollment_id=e.id);
-- Flag old physical balance discrepancies without rewriting historic financial data.
SELECT p.id AS physical_booking,o.id AS invoice FROM public.physical_leads p
JOIN public.orders_v2 o ON o.leads_id=p.id
WHERE NOT p.deleted AND NOT o.deleted AND p.status<>'cancelled' AND o.order_type='Physical Class'
  AND (p.discount_price,p.booking_amount) IS DISTINCT FROM (o.locked_price,o.paid_amount+o.pending_amount);
-- Check both archive hooks are enabled on the actual schema.
SELECT tgrelid::regclass,tgname,tgenabled FROM pg_trigger WHERE tgfoid IN (
  'public.handle_enrollment_soft_delete()'::regprocedure,'public.handle_physical_lead_soft_delete()'::regprocedure);
ROLLBACK;
