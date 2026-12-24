
import { NextRequest, NextResponse } from 'next/server';
import { upsertContactWithSource } from '@/lib/email/contacts';
import { registryDatabase } from '@/lib/certificate-registry';
import { studentSession } from '@/lib/student-session';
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

export async function POST(request: NextRequest) {

  if (request.headers.get('origin') !== request.nextUrl.origin) {
    return failure('Forbidden', 403);
  }

  try {
    const user = await studentSession();

    const verifiedUser =
      user?.email_confirmed_at && user.email
        ? user
        : null;

    const guestHash = verifiedUser
      ? null
      : await getGuestSessionHash();

    const identity = verifiedUser
      ? `user:${verifiedUser.id}`
      : guestHash
        ? `guest:${guestHash}`
        : null;

    const limited = await checkoutRateLimit(
      request,
      'booking',
      identity
    );

    if (limited) {
      return limited;
    }

    if (!verifiedUser && !guestHash) {
      return failure(
        'Please initialize your checkout session.',
        409
      );
    }

    const body = await request.json().catch(() => null);

    if (
      !body ||
      !['online', 'physical'].includes(body.kind) ||
      typeof body.item !== 'string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(body.item) ||
      ![body.learner, body.phone, body.address].every(
        v =>
          typeof v === 'string' &&
          v.trim().length > 0 &&
          v.length <= 254
      ) ||
      (
        body.note != null &&
        (
          typeof body.note !== 'string' ||
          body.note.length > 2000
        )
      )
    ) {
      return failure('Invalid booking details.', 400);
    }

    const address = (
      verifiedUser?.email || body.address
    ).trim().toLowerCase();

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) ||
      ['unknown@gmail.com', 'student@example.com'].includes(address)
    ) {
      return failure('Please enter a valid email address.', 400);
    }

    const details = {
      kind: body.kind,
      item: body.item,
      learner: body.learner.trim(),
      phone: body.phone.trim(),
      address,
      note: body.note?.trim() || null,
    };

    const db = registryDatabase();

    const result = verifiedUser
      ? await db.rpc('reserve_learning_order', {
          ...details,
          subject: verifiedUser.id,
        })
      : await db.rpc('reserve_guest_learning_order', {
          ...details,
          checkout_hash: guestHash,
        });

    if (result.error || !result.data) {
      console.error(
        'Reservation failed',
        result.error?.code
      );

      if (result.error?.message === 'Reservation unavailable') {
        return failure(
          'Reservation unavailable. Please contact support.',
          409
        );
      }

      return failure(
        'The reservation could not be completed.',
        503
      );
    }

    // Non-blocking sync of newly created customer email into centralized email_contacts (service-only, never auto-opts into marketing)
    try {
      if (typeof body?.email === 'string' && body.email.trim()) {
        await upsertContactWithSource({
          email: body.email,
          displayName: typeof body.full_name === 'string' ? body.full_name : null,
          studentName: typeof body.full_name === 'string' ? body.full_name : null,
          sourceType: 'order',
          sourceRecordId: String(result.data),
          courseRef: typeof body.course_name === 'string' ? body.course_name : null,
          explicitMarketingConsent: false,
        });
      }
    } catch {
      // Never affect booking reservation
    }

    return NextResponse.json(
      { orderId: result.data },
      { headers }
    );

  } catch {
    return failure(
      'Checkout temporarily unavailable.',
      503
    );
  }
}
