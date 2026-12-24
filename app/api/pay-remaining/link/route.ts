import { NextRequest, NextResponse } from 'next/server';
import { commandAccess } from '@/lib/command-auth';
import { studentSession } from '@/lib/student-session';
import { studentOrder } from '@/lib/student-order';
import { guestOrder } from '@/lib/guest-order';
import { getGuestSessionHash } from '@/lib/guest-checkout';
import { buildShareablePaymentUrl } from '@/lib/email/payment-link';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEADERS = { 'Cache-Control': 'private, no-store' };

/**
 * Generates a 14-day shareable login-free payment link for an authorized student, guest, or Registrar.
 */
export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403, headers: HEADERS });
  }

  const body = await req.json().catch(() => null);
  const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(orderId)) {
    return NextResponse.json({ error: 'Invalid order ID' }, { status: 400, headers: HEADERS });
  }

  // Authorize via Registrar session OR owning student session OR original guest session
  let authorized = (await commandAccess(req)).ok;
  if (!authorized) {
    const user = await studentSession();
    if (user && (await studentOrder(user, orderId, 'id'))) authorized = true;
  }
  if (!authorized) {
    const guestHash = await getGuestSessionHash();
    if (guestHash && (await guestOrder(orderId, guestHash))) authorized = true;
  }

  if (!authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: HEADERS });
  }

  const url = buildShareablePaymentUrl(orderId);
  return NextResponse.json({ ok: true, url }, { headers: HEADERS });
}
