import crypto from 'node:crypto';

function getTokenSecret(): string {
  const s = process.env.EMAIL_TOKEN_SECRET || process.env.GUEST_CHECKOUT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!s) throw new Error('Email token secret is not configured');
  return s;
}

/**
 * Returns ordered candidate secrets for token verification so newly generated
 * tokens use dedicated EMAIL_TOKEN_SECRET while previously emailed preference
 * and unsubscribe links signed with legacy GUEST_CHECKOUT_SECRET remain valid.
 */
function getVerificationSecrets(): string[] {
  const raw = [
    process.env.EMAIL_TOKEN_SECRET,
    process.env.GUEST_CHECKOUT_SECRET,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  ].filter((v): v is string => Boolean(v && v.trim()));
  if (raw.length === 0) throw new Error('Email token secret is not configured');
  return Array.from(new Set(raw));
}

export interface PreferenceTokenPayload {
  cid: string; // contact_id (UUID)
  em: string;  // normalized email
  exp: number; // unix epoch seconds
}

/**
 * Create an HMAC-SHA256 signed, expiring no-login token for unsubscribe & preference management.
 * Default TTL: 90 days.
 */
export function createPreferenceToken(contactId: string, emailNormalized: string, ttlSeconds = 90 * 24 * 3600): string {
  const payload: PreferenceTokenPayload = {
    cid: contactId,
    em: emailNormalized,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getTokenSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyPreferenceToken(token: string | null | undefined): PreferenceTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  try {
    const a = Buffer.from(sig, 'utf8');
    const valid = getVerificationSecrets().some((secret) => {
      const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
      const b = Buffer.from(expected, 'utf8');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    });
    if (!valid) return null;

    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as PreferenceTokenPayload;
    if (!parsed?.cid || !parsed?.em || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getPublicSiteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.gyanhub.com.np').replace(/\/+$/, '');
}

export function buildUnsubscribeUrls(contactId: string, emailNormalized: string) {
  const token = createPreferenceToken(contactId, emailNormalized);
  const base = getPublicSiteUrl();
  return {
    token,
    preferencesUrl: `${base}/email-preferences?token=${encodeURIComponent(token)}`,
    unsubscribeUrl: `${base}/api/email/unsubscribe?token=${encodeURIComponent(token)}`,
  };
}
