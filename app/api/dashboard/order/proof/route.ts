
import { NextRequest, NextResponse } from 'next/server';
import { checkoutPaymentPolicy } from '@/lib/checkout-payment-policy';
import { randomUUID } from 'node:crypto';
import { studentSession } from '@/lib/student-session';
import { studentOrder } from '@/lib/student-order';
import { guestOrder } from '@/lib/guest-order';
import { getGuestSessionHash } from '@/lib/guest-checkout';
import { checkoutRateLimit } from '@/lib/checkout-rate-limit';
import { registryDatabase } from '@/lib/certificate-registry';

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

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) {
    return failure('Invalid request origin.', 403);
  }

  try {
    const user = await studentSession();
    const guestHash = await getGuestSessionHash();

    const identity = user
      ? `user:${user.id}`
      : guestHash
        ? `guest:${guestHash}`
        : null;

    const limited = await checkoutRateLimit(
      req,
      'payment_proof',
      identity
    );

    if (limited) return limited;

    if (!user && !guestHash) {
      return failure('Order unavailable.', 404);
    }

    const query = req.nextUrl.searchParams;

    const selectors = ['id', 'enrollment_id', 'leads_id'].flatMap(key => query.getAll(key));
    if (selectors.length !== 1) return failure('Invalid order reference.', 400);

    const field = query.has('id')
      ? 'id'
      : query.has('enrollment_id')
        ? 'enrollment_id'
        : 'leads_id';

    const id = query.get(field) || '';

    if (!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id)) {
      return failure('Invalid order reference.', 400);
    }

    const accountOrder = user
      ? await studentOrder(user, id, field)
      : null;

    const guest = !accountOrder && guestHash && field === 'id'
      ? await guestOrder(id, guestHash)
      : null;

    const order = accountOrder || guest;

    if (!order) {
      return failure('Order unavailable.', 404);
    }

    const paymentPolicy = await checkoutPaymentPolicy(order);
    const version = req.headers.get('x-remaining-version');
    if (version !== paymentPolicy.remaining_version || query.getAll('quoted').length !== 1) {
      return failure('Refresh the order before submitting.', 409);
    }
    const quoted = Number(query.get('quoted'));

    if (
      !paymentPolicy.can_pay
      || !Number.isFinite(quoted)
      || quoted <= 0
      || !paymentPolicy.allowed_amounts.includes(quoted)
    ) {
      return failure(
        'Payment amount unavailable or already submitted.',
        409
      );
    }

    const amount = quoted;

    // Validate screenshot size and format.

    const length = Number(
      req.headers.get('content-length')
    );

    if (
      !Number.isInteger(length)
      || length <= 0
      || length > 4_000_000
      || req.headers.get('content-type') !== 'image/webp'
    ) {
      return failure(
        'Invalid screenshot format or size.',
        415
      );
    }

    const bytes = Buffer.from(await req.arrayBuffer());

    if (
      bytes.length !== length
      || bytes.length < 12
      || bytes.toString('ascii', 0, 4) !== 'RIFF'
      || bytes.toString('ascii', 8, 12) !== 'WEBP'
    ) {
      return failure('Invalid screenshot.', 415);
    }

    // Upload screenshot to private storage.

    const file = randomUUID();
    const key = `${order.id}/${file}.webp`;

    const db = registryDatabase();
    const storage = db.storage.from('order-proofs');

    const uploaded = await storage.upload(
      key,
      bytes,
      {
        contentType: 'image/webp',
        upsert: false,
      }
    );

    if (uploaded.error) {
      return failure(
        'Screenshot upload failed.',
        503
      );
    }

    // Atomically recheck authorization and payment amount.

    const { data, error } = await db.rpc(
      'submit_checkout_payment_proof',
      {
        target_order: order.id,
        account_id: accountOrder ? user?.id : null,
        checkout_hash: accountOrder ? null : guestHash,
        quoted_amount: amount,
        proof_file: file,
        expected_version: version,
      }
    );

    if (error) {
      // Do not delete a proof when commit status is uncertain.
      console.error(
        'Payment proof RPC failed:',
        error.code
      );

      return failure(
        'Payment submission could not be confirmed. Check your order before retrying.',
        503
      );
    }

    if (data === null) {
      // Confirmed rejection: remove the unused upload.

      const cleanup = await storage.remove([key]);

      if (cleanup.error) {
        console.error('Payment proof cleanup failed.');
      }

      return failure(
        'Payment submission unavailable or already submitted.',
        409
      );
    }

    return NextResponse.json(
      { amount: Number(data) },
      { headers }
    );

  } catch {
    return failure(
      'Payment submission temporarily unavailable.',
      503
    );
  }
}
