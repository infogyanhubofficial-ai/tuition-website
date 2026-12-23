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

    // Preserve existing authenticated order access.

    if (user) {
      const order = await studentOrder(
        user,
        id,
        field
      );

      if (order) {
        if (query.get("record") === "1") {
          return NextResponse.json(await activityRecord(order), { headers });
        }
        const paymentPolicy = await checkoutPaymentPolicy(order.id);
        if (!paymentPolicy) return failure("Order unavailable.", 404);
        return NextResponse.json({
          ...order,
          payment_policy: paymentPolicy,
        }, { headers });
      }
    }

    // Guest access is allowed only by exact order ID.

    if (guestHash && field === 'id') {
      const order = await guestOrder(
        id,
        guestHash
      );

      if (order) {
        if (query.get("record") === "1") {
          return NextResponse.json(await activityRecord(order), { headers });
        }
        const paymentPolicy = await checkoutPaymentPolicy(order.id);
        if (!paymentPolicy) return failure("Order unavailable.", 404);
        return NextResponse.json({
          ...order,
          enrollment_id: undefined, leads_id: undefined,
          payment_policy: paymentPolicy,
        }, { headers });
      }
    }

    return failure(
      'Order unavailable.',
      404
    );

  } catch {
    return failure(
      'Checkout temporarily unavailable.',
      503
    );
  }
}
