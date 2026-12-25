import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { registryDatabase } from '@/lib/certificate-registry';
import { checkoutPaymentPolicy } from '@/lib/checkout-payment-policy';
import { checkoutRateLimit } from '@/lib/checkout-rate-limit';
import { verifyShareablePaymentToken } from '@/lib/email/payment-link';
import { buildBookingReference } from '@/lib/email/fonepay-qr';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SECURE_HEADERS = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
};

function isWebp(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  );
}

async function loadOrderMinimal(orderId: string) {
  const db = registryDatabase();
  const { data: order, error } = await db
    .from('orders_v2')
    .select(
      'id, user_id, full_name, order_name, order_type, locked_price, paid_amount, remaining_amount, pending_amount, status, deleted, enrollment_id, leads_id, created_at, updated_at'
    )
    .eq('id', orderId)
    .maybeSingle();

  if (error || !order) return null;

  let batchLabel = '';
  if (order.enrollment_id) {
    const { data: enr } = await db
      .from('enrollments_v2')
      .select('batch_id, is_confirmed, deleted')
      .eq('id', order.enrollment_id)
      .maybeSingle();
    if (enr?.batch_id) {
      const { data: b } = await db.from('course_batches_v2').select('batch_no').eq('id', enr.batch_id).maybeSingle();
      if (b?.batch_no) batchLabel = `Batch ${b.batch_no}`;
    }
  } else if (order.leads_id) {
    const { data: l } = await db.from('physical_leads').select('batch_no').eq('id', order.leads_id).maybeSingle();
    if (l?.batch_no != null) batchLabel = `Batch ${l.batch_no}`;
  }

  return { order, batchLabel };
}

/**
 * GET /api/pay-remaining?token=...
 * NEVER consumes or invalidates the token on GET (email-scanner safe).
 * Returns ONLY minimal payment details for this exact order (never email/phone/dashboard/proofs).
 */
export async function GET(req: NextRequest) {
  const limited = await checkoutRateLimit(req, 'order_lookup');
  if (limited) return limited;

  const token = req.nextUrl.searchParams.get('token');
  const payload = verifyShareablePaymentToken(token);
  if (!payload) {
    return NextResponse.json(
      { state: 'invalid', message: 'This payment link is invalid or has expired.' },
      { status: 400, headers: SECURE_HEADERS }
    );
  }

  const found = await loadOrderMinimal(payload.oid);
  if (!found || found.order.deleted) {
    return NextResponse.json(
      { state: 'unavailable', message: 'This order is no longer active.' },
      { status: 404, headers: SECURE_HEADERS }
    );
  }

  const { order, batchLabel } = found;
  const bookingReference = buildBookingReference(order.id);
  const locked = Number(order.locked_price ?? 0);
  const paid = Number(order.paid_amount ?? 0);
  const remaining = Math.max(0, Number(order.remaining_amount ?? locked - paid));
  const pending = Number(order.pending_amount ?? 0);

  if (remaining <= 0 && paid > 0) {
    return NextResponse.json(
      {
        state: 'fully_paid',
        bookingReference,
        studentName: order.full_name || 'Student',
        courseName: order.order_name || 'GyanHub Course',
        batchLabel,
        agreedAmount: locked,
        paidAmount: paid,
        remainingAmount: 0,
        pendingAmount: 0,
      },
      { status: 200, headers: SECURE_HEADERS }
    );
  }

  if (pending > 0) {
    return NextResponse.json(
      {
        state: 'pending_verification',
        bookingReference,
        studentName: order.full_name || 'Student',
        courseName: order.order_name || 'GyanHub Course',
        batchLabel,
        agreedAmount: locked,
        paidAmount: paid,
        remainingAmount: remaining,
        pendingAmount: pending,
      },
      { status: 200, headers: SECURE_HEADERS }
    );
  }

  const policy = await checkoutPaymentPolicy(order as any);
  if (!policy.can_pay || !policy.remaining_version || policy.full_amount <= 0) {
    return NextResponse.json(
      {
        state: 'unavailable',
        bookingReference,
        studentName: order.full_name || 'Student',
        courseName: order.order_name || 'GyanHub Course',
        batchLabel,
        agreedAmount: locked,
        paidAmount: paid,
        remainingAmount: remaining,
        message: 'Remaining payment is not currently open for this record. Please contact GyanHub Administration.',
      },
      { status: 200, headers: SECURE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      state: 'payable',
      bookingReference,
      studentName: order.full_name || 'Student',
      courseName: order.order_name || 'GyanHub Course',
      mode: order.order_type || 'Course',
      batchLabel,
      agreedAmount: locked,
      paidAmount: paid,
      remainingAmount: policy.full_amount,
      pendingAmount: 0,
      remainingVersion: policy.remaining_version,
      expiresAt: new Date(payload.exp * 1000).toISOString(),
    },
    { status: 200, headers: SECURE_HEADERS }
  );
}

/**
 * POST /api/pay-remaining
 * Authorizes strictly via signed single-order token, uploads proof to private `order-proofs` bucket,
 * and invokes atomic `submit_checkout_payment_proof` (Migration 042 row-locked guard).
 */
export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403, headers: SECURE_HEADERS });
  }

  const token = req.headers.get('x-payment-token');
  const version = req.headers.get('x-remaining-version');
  const quoted = Number(req.nextUrl.searchParams.get('quoted'));

  const payload = verifyShareablePaymentToken(token);
  if (!payload) {
    return NextResponse.json({ error: 'Invalid or expired payment link.' }, { status: 401, headers: SECURE_HEADERS });
  }

  const limited = await checkoutRateLimit(req, 'payment_proof', `paylink:${payload.oid}`);
  if (limited) return limited;

  const found = await loadOrderMinimal(payload.oid);
  if (!found || found.order.deleted) {
    return NextResponse.json({ error: 'Order unavailable.' }, { status: 404, headers: SECURE_HEADERS });
  }

  const { order } = found;
  const policy = await checkoutPaymentPolicy(order as any);

  if (
    !policy.can_pay ||
    !policy.remaining_version ||
    version !== policy.remaining_version ||
    !Number.isFinite(quoted) ||
    quoted !== policy.full_amount
  ) {
    return NextResponse.json(
      { error: 'Balance has changed or payment is already awaiting verification. Please refresh the page.' },
      { status: 409, headers: SECURE_HEADERS }
    );
  }

  const contentLength = Number(req.headers.get('content-length'));
  if (!Number.isInteger(contentLength) || contentLength <= 0 || contentLength > 4_000_000 || req.headers.get('content-type') !== 'image/webp') {
    return NextResponse.json({ error: 'Invalid payment receipt image format or size.' }, { status: 415, headers: SECURE_HEADERS });
  }

  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length === 0 || bytes.length > 4_000_000 || !isWebp(bytes)) {
    return NextResponse.json({ error: 'Invalid WebP image.' }, { status: 415, headers: SECURE_HEADERS });
  }

  const db = registryDatabase();
  const proofId = crypto.randomUUID();
  const storagePath = `${order.id}/${proofId}.webp`;

  const upload = await db.storage.from('order-proofs').upload(storagePath, bytes, {
    contentType: 'image/webp',
    upsert: false,
  });
  if (upload.error) {
    return NextResponse.json({ error: 'Failed to store payment proof. Please try again.' }, { status: 503, headers: SECURE_HEADERS });
  }

  let ephemeralHash: string | null = null;
  try {
    // If order is unowned (guest/desk), create an ephemeral 5-minute guest_checkout_sessions row
    // so submit_checkout_payment_proof_007 authorizes atomically under row lock, then revoke immediately.
    if (!order.user_id) {
      ephemeralHash = crypto.randomBytes(32).toString('hex');
      const { error: gsErr } = await db.from('guest_checkout_sessions').insert({
        order_id: order.id,
        session_hash: ephemeralHash,
        expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
      });
      if (gsErr) throw gsErr;
    }

    const { data: accepted, error: rpcErr } = await db.rpc('submit_checkout_payment_proof', {
      target_order: order.id,
      account_id: order.user_id || null,
      checkout_hash: order.user_id ? null : ephemeralHash,
      quoted_amount: policy.full_amount,
      proof_file: proofId,
      expected_version: policy.remaining_version,
    });

    if (rpcErr || accepted == null) {
      await db.storage.from('order-proofs').remove([storagePath]).catch(() => {});
      return NextResponse.json(
        { error: 'Payment could not be submitted (balance may have changed or a payment is already under review).' },
        { status: 409, headers: SECURE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, submittedAmount: Number(accepted), state: 'pending_verification' },
      { status: 200, headers: SECURE_HEADERS }
    );
  } finally {
    if (ephemeralHash) {
      await db
        .from('guest_checkout_sessions')
        .update({ revoked_at: new Date().toISOString() })
        .eq('order_id', order.id)
        .eq('session_hash', ephemeralHash)
        .then(() => {}, () => {});
    }
  }
}
