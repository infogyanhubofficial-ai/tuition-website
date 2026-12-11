
import 'server-only';

import {
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

import { cookies } from 'next/headers';

const MAX_AGE = 60 * 60 * 24;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

export const GUEST_COOKIE_NAME = IS_PRODUCTION
  ? '__Host-gh_guest_checkout'
  : 'gh_guest_checkout';

function getSecret(): Buffer {
  const secret = process.env.GUEST_CHECKOUT_SECRET;

  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) {
    throw new Error('Guest checkout secret is not configured');
  }

  return Buffer.from(secret, 'hex');
}

function signSession(payload: string): string {
  return createHmac('sha256', getSecret())
    .update(`gyanhub-guest-cookie:v1:${payload}`)
    .digest('hex');
}

function validSession(value: unknown): value is string {
  if (typeof value !== 'string') return false;

  const parts = value.split('.');

  if (parts.length !== 3) return false;

  const [token, expiry, signature] = parts;

  if (!/^[a-f0-9]{64}$/.test(token)) return false;
  if (!/^\d{10}$/.test(expiry)) return false;
  if (!/^[a-f0-9]{64}$/.test(signature)) return false;

  const expiresAt = Number(expiry);
  const now = Math.floor(Date.now() / 1000);

  if (expiresAt <= now || expiresAt > now + MAX_AGE) {
    return false;
  }

  const expected = signSession(`${token}.${expiry}`);

  return timingSafeEqual(
    Buffer.from(signature, 'hex'),
    Buffer.from(expected, 'hex')
  );
}

export function createGuestSession(): string {
  const token = randomBytes(32).toString('hex');
  const expiry = Math.floor(Date.now() / 1000) + MAX_AGE;

  const payload = `${token}.${expiry}`;

  return `${payload}.${signSession(payload)}`;
}

export function hashGuestSession(session: string): string {
  if (!validSession(session)) {
    throw new Error('Invalid guest session');
  }

  const token = session.split('.')[0];

  return createHmac('sha256', getSecret())
    .update(`gyanhub-guest-checkout:v1:${token}`)
    .digest('hex');
}

export const guestCookieOptions = {
  httpOnly: true,
  secure: IS_PRODUCTION,
  sameSite: 'lax' as const,
  path: '/',
  maxAge: MAX_AGE,
};

export async function getGuestSession(): Promise<string | null> {
  const cookieStore = await cookies();
  const session = cookieStore.get(GUEST_COOKIE_NAME)?.value;

  return validSession(session) ? session : null;
}

export async function getGuestSessionHash(): Promise<string | null> {
  const session = await getGuestSession();

  return session ? hashGuestSession(session) : null;
}
