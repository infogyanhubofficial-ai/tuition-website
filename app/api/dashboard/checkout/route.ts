
import { NextRequest, NextResponse } from 'next/server';
import { registryDatabase } from '@/lib/certificate-registry';
import { studentSession } from '@/lib/student-session';
import { certificateEmail } from '@/lib/certificate';
import { getGuestSessionHash } from '@/lib/guest-checkout';
import { checkoutRateLimit } from '@/lib/checkout-rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = {
  'Cache-Control': 'private, no-store',
};

const bundleFees = new Map([
  ['Architectural Design Bundle', 5555],
  ['Civil Engineering Bundle', 5555],
  ['Complete Engineering Package Bundle', 9999],
]);

function failure(error: string, status: number) {
  return NextResponse.json(
    { error },
    { status, headers }
  );
}

async function lookup(req: NextRequest, create: boolean) {
  try {
    const user = await studentSession();

    const verifiedUser =
      user?.email_confirmed_at &&
      user.email &&
      certificateEmail(user.email)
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
      req,
      create ? 'recording_checkout' : 'order_lookup',
      identity
    );

    if (limited) {
      return limited;
    }

    const query = req.nextUrl.searchParams;
    const name = query.get('name')?.trim() || '';

    if (!name || name.length > 254) {
      return failure('Invalid course name.', 400);
    }

    const db = registryDatabase();

    // Existing orders are searched only for verified users.

    if (verifiedUser) {
      const { data: orders, error } = await db.rpc(
        'my_checkout_orders',
        {
          item_name: name,
          owner: verifiedUser.id,
          address: verifiedUser.email,
        }
      );

      if (error) {
        return failure('Checkout temporarily unavailable.', 503);
      }

      if (orders?.length > 1) {
        return failure(
          'Open the specific Activity Record in Billing.',
          409
        );
      }

      if (orders?.length) {
        return NextResponse.json(
          orders[0],
          { headers }
        );
      }
    }

    if (query.get('mode') !== 'recording') {
      return failure(
        'Open the course booking or its specific Activity Record.',
        404
      );
    }

    // Resolve the price exclusively on the server.

    let fee = bundleFees.get(name);

    if (fee === undefined) {
      const { data, error } = await db
        .from('recordings')
        .select('course_name,standard_fee,discount')
        .eq('is_active', true)
        .eq('course_name', name)
        .maybeSingle();

      if (error) {
        return failure('Checkout temporarily unavailable.', 503);
      }

      if (!data) {
        return failure('Course unavailable.', 404);
      }

      fee =
        Math.round(
          Number(data.standard_fee) *
          (100 - Number(data.discount || 0))
        ) / 100;
    }

    if (!Number.isFinite(fee) || fee <= 0) {
      return failure('Course price unavailable.', 409);
    }

    // Public price lookup does not create an order.

    if (!create) {
      return NextResponse.json(
        {
          id: null,
          remaining_amount: fee,
          locked_price: fee,
          order_type: 'recording',
          order_name: name,
        },
        { headers }
      );
    }

    // A guest session is required for order creation.

    if (!verifiedUser && !guestHash) {
      return failure(
        'Please initialize your checkout session.',
        409
      );
    }

    const contact = await req.json().catch(() => null);

    if (
      !contact ||
      ![contact.name, contact.phone].every(
        v =>
          typeof v === 'string' &&
          v.trim().length > 0 &&
          v.length <= 254
      )
    ) {
      return failure('Invalid contact details.', 400);
    }

    const rawEmail = verifiedUser?.email || contact.email;

    if (typeof rawEmail !== 'string') {
      return failure('Please enter a valid email address.', 400);
    }

    const address = rawEmail.trim().toLowerCase();

    if (
      address.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) ||
      ['unknown@gmail.com', 'student@example.com'].includes(address)
    ) {
      return failure('Please enter a valid email address.', 400);
    }

    const details = {
      address,
      item_name: name,
      fee,
      learner: contact.name.trim(),
      phone: contact.phone.trim(),
    };

    const result = verifiedUser
      ? await db.rpc('reserve_recording_order', {
          ...details,
          owner: verifiedUser.id,
        })
      : await db.rpc('reserve_guest_recording_order', {
          ...details,
          checkout_hash: guestHash,
        });

    if (result.error || !result.data) {
      console.error(
        'Recording reservation failed',
        result.error?.code
      );

      return failure(
        'The order could not be created.',
        503
      );
    }

    return NextResponse.json(
      { id: result.data },
      { headers }
    );

  } catch {
    return failure(
      'Checkout temporarily unavailable.',
      503
    );
  }
}

export async function GET(req: NextRequest) {
  return lookup(req, false);
}

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) {
    return failure('Forbidden', 403);
  }

  return lookup(req, true);
}
