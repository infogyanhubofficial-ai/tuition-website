import { NextRequest, NextResponse } from 'next/server';
import { registryDatabase } from '@/lib/certificate-registry';
import { upsertContactWithSource } from '@/lib/email/contacts';
import { classifyEmail } from '@/lib/email/normalize';

const recentByIp = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const cur = recentByIp.get(ip);
  if (!cur || cur.resetAt < now) {
    recentByIp.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (cur.count >= 10) return false;
  cur.count += 1;
  return true;
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
    if (!checkRateLimit(ip)) {
      return NextResponse.json(
        { error: 'Too many requests. Please try again in a minute.' },
        { status: 429, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }

    // Honeypot bot field: silently return neutral success without storing
    if (typeof body.website === 'string' && body.website.trim().length > 0) {
      return NextResponse.json({ ok: true, message: 'Thank you for subscribing to GyanHub updates.' });
    }

    const { normalized, validity } = classifyEmail(body.email);
    if (validity !== 'valid') {
      return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
    }

    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : null;
    const source = typeof body.source === 'string' ? body.source.slice(0, 50) : 'homepage_footer';

    // Preserve legacy newsletter_subscribers compatibility
    const db = registryDatabase();
    await db.from('newsletter_subscribers').upsert({ email: normalized }, { onConflict: 'email', ignoreDuplicates: true });

    // Record in centralized email_contacts with explicit opt-in evidence.
    // Never silently lifts global suppression; explicit form submit counts as fresh consent.
    await upsertContactWithSource({
      email: normalized,
      displayName: name,
      sourceType: 'newsletter',
      sourceRecordId: `web:${normalized}`,
      explicitMarketingConsent: true,
      consentSource: source,
      consentEvidence: 'homepage_subscribe_form_v1',
      consentWordingVersion: 'course_updates_v1',
      actor: 'public_subscriber',
      allowResubscribe: true,
    });

    return NextResponse.json(
      { ok: true, message: 'You are subscribed to GyanHub course updates and batch announcements.' },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    console.error('[email/subscribe] error:', err);
    return NextResponse.json({ error: 'Unable to subscribe right now. Please try again.' }, { status: 500 });
  }
}
