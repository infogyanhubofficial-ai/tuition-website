import 'server-only';
import { registryDatabase } from './certificate-registry';

export async function checkoutPaymentPolicy(orderId: string) {
  const db = registryDatabase();

  const { data: order, error } = await db
    .from('orders_v2')
    .select(
      'id,order_type,locked_price,paid_amount,pending_amount,remaining_amount,enrollment_id'
    )
    .eq('id', orderId)
    .eq('deleted', false)
    .maybeSingle();

  if (error) {
    throw new Error('Payment policy lookup failed');
  }

  if (!order) {
    return null;
  }

  const due = Number(order.remaining_amount);
  const paid = Number(order.paid_amount);
  const pending = Number(order.pending_amount);
  const locked = Number(order.locked_price);

  if (
    ![due, paid, pending, locked].every(Number.isFinite) ||
    due < 0 ||
    paid < 0 ||
    pending < 0 ||
    locked <= 0
  ) {
    throw new Error('Invalid payment amounts');
  }

  const orderType = String(order.order_type).toLowerCase();

  let depositAllowed = false;

  if (paid === 0 && pending === 0 && due > 0) {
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

  const canPay = due > 0 && pending === 0;

  const allowedAmounts: number[] = canPay
    ? Array.from(
        new Set(
          depositAllowed ? [deposit, due] : [due]
        )
      )
    : [];

  return {
    can_pay: canPay,
    deposit_allowed: depositAllowed,
    deposit_amount: depositAllowed ? deposit : null,
    full_amount: due,
    allowed_amounts: allowedAmounts,
    payment_pending: pending > 0,
    fully_paid: due === 0,
  };
}