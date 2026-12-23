import { NextRequest, NextResponse } from 'next/server';
import { registryDatabase } from '@/lib/certificate-registry';
import { syncUnsubscribeToBrevo } from '@/lib/email/providers';
import { verifyPreferenceToken } from '@/lib/email/tokens';

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token');
  const payload = verifyPreferenceToken(token);
  if (!payload) {
    return NextResponse.json({ error: 'Invalid or expired preference link.' }, { status: 400 });
  }

  const db = registryDatabase();
  const { data: contact } = await db
    .from('email_contacts')
    .select('id, email_normalized, marketing_status, global_suppressed, suppression_reason')
    .eq('id', payload.cid)
    .maybeSingle();

  if (!contact) {
    return NextResponse.json({ error: 'Contact record not found.' }, { status: 404 });
  }

  return NextResponse.json(
    {
      emailMasked: maskEmail(contact.email_normalized),
      marketingStatus: contact.marketing_status,
      globalSuppressed: contact.global_suppressed,
      suppressionReason: contact.suppression_reason,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const token = typeof body?.token === 'string' ? body.token : null;
  const action = body?.action === 'resubscribe' ? 'resubscribe' : body?.action === 'unsubscribe' ? 'unsubscribe' : null;
  const payload = verifyPreferenceToken(token);

  if (!payload || !action) {
    return NextResponse.json({ error: 'Invalid or expired preference request.' }, { status: 400 });
  }

  const db = registryDatabase();

  if (action === 'unsubscribe') {
    await db.rpc('suppress_contact_and_cancel_marketing', {
      p_contact_id: payload.cid,
      p_action: 'unsubscribed',
      p_reason: null,
      p_source: 'preference_link',
      p_evidence: 'user_preference_page_unsubscribe',
      p_actor: 'recipient',
    });
    await syncUnsubscribeToBrevo(payload.em);
    return NextResponse.json({ ok: true, marketingStatus: 'unsubscribed' }, { headers: { 'Cache-Control': 'no-store' } });
  }

  // Explicit resubscribe — only permitted if NOT globally suppressed (hard bounce/complaint)
  const { data: contact } = await db
    .from('email_contacts')
    .select('id, global_suppressed')
    .eq('id', payload.cid)
    .maybeSingle();

  if (!contact) return NextResponse.json({ error: 'Contact not found.' }, { status: 404 });
  if (contact.global_suppressed) {
    return NextResponse.json(
      { error: 'This address is blocked due to a bounce or spam complaint. Contact GyanHub Administration.' },
      { status: 409 }
    );
  }

  await db
    .from('email_contacts')
    .update({ marketing_status: 'subscribed', updated_at: new Date().toISOString() })
    .eq('id', payload.cid);

  await db.from('email_consents').insert({
    contact_id: payload.cid,
    purpose: 'marketing',
    action: 'resubscribed',
    source: 'preference_link',
    evidence: 'explicit_user_resubscribe',
    wording_version: 'preferences_v1',
    actor: 'recipient',
  });

  return NextResponse.json({ ok: true, marketingStatus: 'subscribed' }, { headers: { 'Cache-Control': 'no-store' } });
}
