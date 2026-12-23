import 'server-only';
import { registryDatabase } from './certificate-registry';

// Use the authorized snapshot for both the displayed details and the quote.
type Order = {
  id: string; order_type: string; enrollment_id?: string | null;
  remaining_amount: number; paid_amount: number; pending_amount: number;
  locked_price: number; updated_at: string | null; created_at: string;
};

export async function checkoutPaymentPolicy(order: Order) {
  const db = registryDatabase();
  const due = Number(order.remaining_amount);
  const paid = Number(order.paid_amount);
  const pending = Number(order.pending_amount);
  const locked = Number(order.locked_price);

  if (
    ![due, paid, pending, locked].every(Number.isFinite) ||
    due < 0 ||
    paid < 0 ||
    pending < 0 ||
    locked < 0
  ) {
    throw new Error('Invalid payment amounts');
  }

  const orderType = String(order.order_type).toLowerCase();

  const version = order.updated_at ?? order.created_at;
  let state = 'blocked';
  if (due > 0 && pending === 0) {
    const { data, error } = await db.rpc('checkout_service_state', {
      target_order: order.id, expected_version: version,
    });
    if (!error) state = data;
  }

  let depositAllowed = false;

  if (paid === 0 && state === 'standard') {
    if (orderType === 'physical class') {
      depositAllowed = true;
    } else if (
      orderType === 'online course' &&
      order.enrollment_id
    ) {
      const { data: enrollment, error: enrollmentError } =
        await db
          .from('enrollments_v2')
          .select('batch_id')
          .eq('id', order.enrollment_id)
          .eq('deleted', false)
          .maybeSingle();

      if (enrollmentError) {
        throw new Error('Enrollment lookup failed');
      }

      if (enrollment?.batch_id) {
        const { data: batch, error: batchError } = await db
          .from('course_batches_v2')
          .select('start_datetime')
          .eq('id', enrollment.batch_id)
          .maybeSingle();

        if (batchError) {
          throw new Error('Batch lookup failed');
        }

        if (batch?.start_datetime) {
          const start = new Date(
            batch.start_datetime
          ).getTime();

          depositAllowed =
            Number.isFinite(start) && start > Date.now();
        }
      }
    }
  }

  const deposit = Math.min(
    due,
    Math.round(locked * 0.1)
  );

  depositAllowed =
    depositAllowed && deposit > 0;

  const canPay = state === 'standard' || state === 'remaining';

  const allowedAmounts: number[] = canPay
    ? Array.from(
        new Set(
          depositAllowed ? [deposit, due] : [due]
        )
      )
    : [];

  return {
    remaining_version: state === 'remaining' ? version : null,
    contact_required: state === 'contact',
    can_pay: canPay,
    deposit_allowed: depositAllowed,
    deposit_amount: depositAllowed ? deposit : null,
    full_amount: due,
    allowed_amounts: allowedAmounts,
    payment_pending: pending > 0,
    fully_paid: due === 0,
  };
}