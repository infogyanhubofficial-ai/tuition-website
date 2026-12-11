
import { NextRequest, NextResponse } from 'next/server';

import {
  GUEST_COOKIE_NAME,
  createGuestSession,
  getGuestSession,
  hashGuestSession,
  guestCookieOptions,
} from '@/lib/guest-checkout';

import { checkoutRateLimit } from '@/lib/checkout-rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = {
  'Cache-Control': 'private, no-store',
};

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) {
    return NextResponse.json(
      { error: 'Forbidden' },
      { status: 403, headers }
    );
  }

  try {
    const existingSession = await getGuestSession();

    const rateLimitResponse = await checkoutRateLimit(
      req,
      'guest_session',
      existingSession
        ? hashGuestSession(existingSession)
        : null
    );

    if (rateLimitResponse) {
      return rateLimitResponse;
    }

    if (existingSession) {
      return NextResponse.json(
        { ready: true },
        { headers }
      );
    }

    const session = createGuestSession();

    hashGuestSession(session);

    const response = NextResponse.json(
      { ready: true },
      { headers }
    );

    response.cookies.set(
      GUEST_COOKIE_NAME,
      session,
      guestCookieOptions
    );

    return response;

  } catch {
    return NextResponse.json(
      { error: 'Checkout temporarily unavailable' },
      { status: 503, headers }
    );
  }
}
