
import 'server-only';

import { createHmac } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { registryDatabase } from '@/lib/certificate-registry';

export type CheckoutRateScope =
  | 'guest_session'
  | 'booking'
  | 'recording_checkout'
  | 'payment_proof'
  | 'order_lookup'
  | 'registrar_login' | "admissions_login";

const IPV4_RE = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6_RE = /^[0-9a-fA-F:]+$/;

function isValidIp(ip: string): boolean {
  if (!ip || ip.length > 45) return false;
  if (IPV4_RE.test(ip)) return true;
  if (ip.includes(':') && IPV6_RE.test(ip)) {
    const parts = ip.split(':');
    return parts.length >= 3 && parts.length <= 8;
  }
  return false;
}

function hashKey(value: string): string {
  const secret = process.env.GUEST_CHECKOUT_SECRET;

  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) {
    throw new Error('Checkout security is not configured');
  }

  return createHmac(
    'sha256',
    Buffer.from(secret, 'hex')
  )
    .update(`gyanhub-rate-limit:v1:${value}`)
    .digest('hex');
}

function isCloudflareRuntime(): boolean {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return (
    process.env.CLOUDFLARE_WORKERS === '1' ||
    process.env.CF_PAGES === '1' ||
    ua === 'Cloudflare-Workers'
  );
}

function isNetlifyRuntime(): boolean {
  const fnName = process.env.AWS_LAMBDA_FUNCTION_NAME || '';
  return (
    process.env.NETLIFY === 'true' ||
    Boolean(process.env.NETLIFY_LOCAL) ||
    fnName.includes('netlify') ||
    Boolean(fnName && (process.env.SITE_ID || process.env.DEPLOY_ID || process.env.CONTEXT))
  );
}

export function resolveTrustedClientIP(req: NextRequest): string {
  if (isCloudflareRuntime()) {
    const ip = req.headers.get('cf-connecting-ip')?.trim();
    if (ip && isValidIp(ip)) return ip;
    throw new Error('Client IP unavailable');
  }

  if (process.env.VERCEL === '1') {
    const ip = req.headers
      .get('x-vercel-forwarded-for')
      ?.trim();

    if (ip && isValidIp(ip)) {
      return ip;
    }

    throw new Error('Client IP unavailable');
  }

  if (isNetlifyRuntime()) {
    const ip = req.headers
      .get('x-nf-client-connection-ip')
      ?.trim();

    if (ip && isValidIp(ip)) {
      return ip;
    }

    throw new Error('Client IP unavailable');
  }

  if (process.env.NODE_ENV !== 'production') {
    return '127.0.0.1';
  }

  throw new Error('Trusted proxy not configured');
}

export async function checkoutRateLimit(
  req: NextRequest,
  scope: CheckoutRateScope,
  identity?: string | null
): Promise<NextResponse | null> {
  const headers = {
    'Cache-Control': 'private, no-store',
  };

  try {
    const ip = resolveTrustedClientIP(req);

  const keys = [
  {
    scope: `${scope}_ip`,
    hash: hashKey(`ip:${ip}`),
  },
];

if (identity) {
  keys.push({
    scope,
    hash: hashKey(`identity:${identity}`),
  });
}

    const db = registryDatabase();

    for (const key of keys) {
      const { data, error } = await db.rpc(
        'consume_checkout_rate_limit',
        {
  request_scope: key.scope,
  request_key: key.hash,
}
      );

      if (error || typeof data !== 'boolean') {
        throw new Error('Rate limit verification failed');
      }

      if (!data) {
        return NextResponse.json(
          {
            error: 'Too many requests. Please try again later.',
          },
          {
            status: 429,
            headers: {
              ...headers,
              'Retry-After': '600',
            },
          }
        );
      }
    }

    return null;

  } catch (err) {
    console.error(
      '[checkout-rate-limit] Rate limit guard unavailable:',
      err instanceof Error ? err.message : 'unknown'
    );
    return NextResponse.json(
      {
        error: 'Service temporarily unavailable',
      },
      {
        status: 503,
        headers,
      }
    );
  }
}
