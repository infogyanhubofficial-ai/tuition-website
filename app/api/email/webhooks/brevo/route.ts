import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { registryDatabase } from '@/lib/certificate-registry';
import { normalizeEmail } from '@/lib/email/normalize';
import { recordEmailFailure } from '@/lib/email/failures-server';

function verifyBrevoSecret(req: NextRequest): boolean {
  const expected = process.env.BREVO_WEBHOOK_SECRET;
  if (!expected) return false;
  const supplied =
    req.headers.get('x-brevo-webhook-secret') ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
    req.nextUrl.searchParams.get('secret') ||
    '';
  if (!supplied) return false;
  const a = Buffer.from(supplied, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!verifyBrevoSecret(req)) {
    return NextResponse.json({ error: 'Unauthorized webhook' }, { status: 401 });
  }

  const payload = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!payload) return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });

  const evRaw = String(payload.event || '').toLowerCase();
  const msgId = typeof payload['message-id'] === 'string' ? payload['message-id'] : null;
  // Note: Brevo's `payload.id` is the static webhook ID (e.g. 2752404), NOT a unique per-event ID.
  // Key deduplication on message-id + event + ts_epoch so distinct messages never collide while true replays deduplicate.
  const eventId = `${msgId || 'none'}:${evRaw}:${payload.ts_epoch || payload.date || ''}`;
  const recipient = normalizeEmail(typeof payload.email === 'string' ? payload.email : '');

  const mapEvent = (): string | null => {
    if (evRaw === 'delivered') return 'delivered';
    if (evRaw === 'hard_bounce' || evRaw === 'blocked' || evRaw === 'invalid_email') return 'hard_bounce';
    if (evRaw === 'soft_bounce') return 'soft_bounce';
    if (evRaw === 'deferred') return 'deferred';
    if (evRaw === 'spam' || evRaw === 'complaint') return 'complaint';
    if (evRaw === 'unsubscribed') return 'unsubscribed';
    return null;
  };

  const mapped = mapEvent();
  if (!mapped) return NextResponse.json({ ok: true, ignored: true });

  const db = registryDatabase();

  let jobId: string | null = null;
  let contactId: string | null = null;
  if (msgId) {
    const { data: job } = await db
      .from('email_jobs')
      .select('id, contact_id')
      .eq('provider_message_id', msgId)
      .maybeSingle();
    if (job) {
      jobId = job.id;
      contactId = job.contact_id;
    }
  }

  const { error: insErr } = await db.from('email_deliveries').insert({
    job_id: jobId,
    provider: 'brevo',
    provider_event_id: eventId,
    provider_message_id: msgId,
    event_type: mapped,
    recipient_email: recipient || null,
    detail: typeof payload.reason === 'string' ? payload.reason : evRaw,
  });

  if (insErr?.code === '23505') {
    return NextResponse.json({ ok: true, replayed: true });
  }

  if (jobId && mapped === 'delivered') {
    await db
      .from('email_jobs')
      .update({ status: 'delivered', updated_at: new Date().toISOString() })
      .eq('id', jobId)
      .in('status', ['sent', 'processing', 'uncertain']);
  }

  if (mapped === 'hard_bounce' || mapped === 'complaint' || mapped === 'unsubscribed') {
    if (mapped === 'hard_bounce' || mapped === 'complaint') {
      await recordEmailFailure({
        jobId,
        stage: mapped === 'complaint' ? 'complained' : 'bounced',
        sourcePage: 'Brevo Delivery Webhook',
        recipientEmail: recipient || null,
        provider: 'brevo',
        rawError: typeof payload.reason === 'string' ? payload.reason : `Brevo ${evRaw}`,
        status: mapped === 'complaint' ? 'complained' : 'bounced',
      });
    }
    if (!contactId && recipient) {
      const { data: c } = await db
        .from('email_contacts')
        .select('id')
        .eq('email_normalized', recipient)
        .maybeSingle();
      contactId = c?.id || null;
    }
    if (contactId) {
      await db.rpc('suppress_contact_and_cancel_marketing', {
        p_contact_id: contactId,
        p_action: mapped === 'unsubscribed' ? 'unsubscribed' : 'suppressed',
        p_reason: mapped === 'complaint' ? 'complaint' : mapped === 'hard_bounce' ? 'hard_bounce' : null,
        p_source: `brevo_webhook_${mapped}`,
        p_evidence: eventId,
        p_actor: 'webhook',
      });
    }
  }

  return NextResponse.json({ ok: true });
}
