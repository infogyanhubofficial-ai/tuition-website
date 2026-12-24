import crypto from 'node:crypto';
import { getPublicSiteUrl } from './tokens';

function getPaymentLinkSecret(): string {
  const s =
    process.env.GUEST_CHECKOUT_SECRET ||
    process.env.EMAIL_TOKEN_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!s) throw new Error('Payment link secret is not configured');
  return s;
}

export interface ShareablePaymentTokenPayload {
  scope: 'pay_remaining';
  oid: string; // orders_v2.id UUID
  exp: number; // unix epoch seconds
  jti: string; // random 16-hex nonce (makes every link unguessable)
}

const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

/**
 * Create a cryptographically signed, unguessable, expiring, single-order payment token.
 * Default TTL: 14 days. Grants ONLY remaining-payment checkout for `orderId` — never dashboard/records access.
 */
export function createShareablePaymentToken(orderId: string, ttlSeconds = 14 * 24 * 3600): string {
  if (!UUID_RE.test(orderId)) throw new Error('Invalid order ID for payment token');
  const payload: ShareablePaymentTokenPayload = {
    scope: 'pay_remaining',
    oid: orderId.toLowerCase(),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    jti: crypto.randomBytes(8).toString('hex'),
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getPaymentLinkSecret())
    .update(`gh-pay-v1:${body}`)
    .digest('base64url');
  return `${body}.${sig}`;
}

export function verifyShareablePaymentToken(token: string | null | undefined): ShareablePaymentTokenPayload | null {
  if (!token || typeof token !== 'string' || token.length > 400) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  try {
    const expected = crypto
      .createHmac('sha256', getPaymentLinkSecret())
      .update(`gh-pay-v1:${body}`)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as ShareablePaymentTokenPayload;
    if (parsed?.scope !== 'pay_remaining' || !UUID_RE.test(parsed.oid || '')) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildShareablePaymentUrl(orderId: string, ttlSeconds = 14 * 24 * 3600): string {
  const token = createShareablePaymentToken(orderId, ttlSeconds);
  return `${getPublicSiteUrl()}/pay/${encodeURIComponent(token)}`;
}
