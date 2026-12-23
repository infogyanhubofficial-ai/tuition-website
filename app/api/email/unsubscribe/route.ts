import { NextRequest, NextResponse } from 'next/server';
import { registryDatabase } from '@/lib/certificate-registry';
import { syncUnsubscribeToBrevo } from '@/lib/email/providers';
import { verifyPreferenceToken } from '@/lib/email/tokens';

async function performUnsubscribe(token: string | null, source: string) {
  const payload = verifyPreferenceToken(token);
  if (!payload) return null;

  const db = registryDatabase();
  await db.rpc('suppress_contact_and_cancel_marketing', {
    p_contact_id: payload.cid,
    p_action: 'unsubscribed',
    p_reason: null,
    p_source: source,
    p_evidence: 'signed_token_unsubscribe',
    p_actor: 'recipient',
  });

  // Best-effort sync to Brevo marketing suppression
  await syncUnsubscribeToBrevo(payload.em);
  return payload;
}

/**
 * RFC 8058 One-Click Unsubscribe (POST with List-Unsubscribe=One-Click)
 */
export async function POST(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token');
  const payload = await performUnsubscribe(token, 'one_click_unsubscribe');
  if (!payload) {
    return NextResponse.json({ error: 'Invalid or expired unsubscribe link.' }, { status: 400 });
  }
  return NextResponse.json(
    { ok: true, status: 'unsubscribed', email: payload.em },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

/**
 * Safe GET link redirects to the confirmation / preference page (never blindly mutates on email-scanner prefetch).
 */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token');
  if (!token || !verifyPreferenceToken(token)) {
    return NextResponse.redirect(new URL('/email-preferences?invalid=1', req.nextUrl.origin));
  }
  return NextResponse.redirect(
    new URL(`/email-preferences?token=${encodeURIComponent(token)}&action=unsubscribe`, req.nextUrl.origin)
  );
}
