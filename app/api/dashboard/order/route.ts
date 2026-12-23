import { activityRecord } from "@/lib/activity-record-server";

import { NextRequest, NextResponse } from 'next/server';
import { checkoutPaymentPolicy } from '@/lib/checkout-payment-policy';
import { studentSession } from '@/lib/student-session';
import { studentOrder } from '@/lib/student-order';
import { guestOrder } from '@/lib/guest-order';
import { getGuestSessionHash } from '@/lib/guest-checkout';
import { checkoutRateLimit } from '@/lib/checkout-rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = {
  'Cache-Control': 'private, no-store',
};

function failure(error: string, status: number) {
  return NextResponse.json(
    { error },
    { status, headers }
  );
}

export async function GET(request: NextRequest) {
  try {
    const user = await studentSession();
    const guestHash = await getGuestSessionHash();

    const identity = user
      ? `user:${user.id}`
      : guestHash
        ? `guest:${guestHash}`
        : null;

    const limited = await checkoutRateLimit(
      request,
      'order_lookup',
      identity
    );

    if (limited) {
      return limited;
    }

    const query = request.nextUrl.searchParams;

    const selectors = ['id', 'enrollment_id', 'leads_id'].flatMap(key => query.getAll(key));
    if (selectors.length !== 1) return failure('Invalid order reference.', 400);

    const field = query.has('id')
      ? 'id'
      : query.has('enrollment_id')
        ? 'enrollment_id'
        : 'leads_id';

    const id = query.get(field) || '';

    if (
      !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id)
    ) {
      return failure('Invalid order reference.', 400);
    }

    const account = user ? await studentOrder(user, id, field) : null;
    const guest = !account && guestHash && field === 'id'
      ? await guestOrder(id, guestHash) : null;
    const order = account || guest;
    if (!order) return failure('Order unavailable.', 404);

    if (query.get('record') === '1') {
      const record = await activityRecord(order);
      // Never make a record or PDF depend on checkout availability.
      const action = record.service?.confirmed && !record.service.cancelled &&
        order.paid_amount > 0 && order.remaining_amount > 0 && order.pending_amount === 0
        ? await checkoutPaymentPolicy(order).catch(() => null) : null;
      return NextResponse.json({
        ...record,
        paymentAction: action?.remaining_version ? 'remaining'
          : action?.contact_required ? 'contact' : undefined,
      }, { headers });
    }

    return NextResponse.json({
      ...order,
      ...(guest ? { enrollment_id: undefined, leads_id: undefined } : {}),
      payment_policy: await checkoutPaymentPolicy(order),
    }, { headers });
  } catch {
    return failure(
      'Checkout temporarily unavailable.',
      503
    );
  }
}
