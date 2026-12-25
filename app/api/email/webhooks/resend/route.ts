import { NextRequest, NextResponse } from 'next/server';
import { registryDatabase } from '@/lib/certificate-registry';
import { normalizeEmail } from '@/lib/email/normalize';
import { verifyResendWebhookSignature } from '@/lib/email/providers';
import { recordEmailFailure } from '@/lib/email/failures-server';

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const svixId = req.headers.get('svix-id');
  const svixTimestamp = req.headers.get('svix-timestamp');
  const svixSignature = req.headers.get('svix-signature');

  if (
    !verifyResendWebhookSignature(
      rawBody,
      svixId,
      svixTimestamp,
      svixSignature,
      process.env.RESEND_WEBHOOK_SECRET
    )
  ) {
    return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 });
  }

  const payload = JSON.parse(rawBody) as {
    type?: string;
    data?: { email_id?: string; to?: string[]; bounce?: { message?: string } };
  };

  const eventTypeRaw = payload.type || '';
  const msgId = payload.data?.email_id || null;
  const recipient = normalizeEmail(payload.data?.to?.[0]);

  const mapEvent = (): string | null => {
    if (eventTypeRaw === 'email.delivered') return 'delivered';
    if (eventTypeRaw === 'email.bounced') return 'hard_bounce';
    if (eventTypeRaw === 'email.complained') return 'complaint';
    if (eventTypeRaw === 'email.delivery_delayed') return 'deferred';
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
      .select('id, contact_id, status')
      .eq('provider_message_id', msgId)
      .maybeSingle();
    if (job) {
      jobId = job.id;
      contactId = job.contact_id;
    }
  }

  // Deduplicate by (provider, provider_event_id) using svix-id
  const { error: insErr } = await db.from('email_deliveries').insert({
    job_id: jobId,
    provider: 'resend',
    provider_event_id: svixId,
    provider_message_id: msgId,
    event_type: mapped,
    recipient_email: recipient || null,
    detail: payload.data?.bounce?.message || eventTypeRaw,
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

  if (mapped === 'hard_bounce' || mapped === 'complaint') {
    await recordEmailFailure({
      jobId,
      stage: mapped === 'complaint' ? 'complained' : 'bounced',
      sourcePage: 'Resend Delivery Webhook',
      recipientEmail: recipient || null,
      provider: 'resend',
      rawError: payload.data?.bounce?.message || `Resend ${eventTypeRaw}`,
      status: mapped === 'complaint' ? 'complained' : 'bounced',
    });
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
        p_action: 'suppressed',
        p_reason: mapped === 'complaint' ? 'complaint' : 'hard_bounce',
        p_source: `resend_webhook_${mapped}`,
        p_evidence: svixId || msgId || eventTypeRaw,
        p_actor: 'webhook',
      });
    }
  }

  return NextResponse.json({ ok: true });
}
