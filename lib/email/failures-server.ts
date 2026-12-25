import 'server-only';
import { registryDatabase } from '@/lib/certificate-registry';
import {
  explainEmailFailure,
  formatSourcePageLabel,
  isQuotaDelayedError,
  type EmailFailureStage,
} from './failures';

export async function recordEmailFailure(input: {
  jobId?: string | null;
  campaignId?: string | null;
  orderId?: string | null;
  stage?: EmailFailureStage;
  sourcePage?: string | null;
  sourceEventType?: string | null;
  ruleKey?: string | null;
  initiatedBy?: string | null;
  recipientEmail?: string | null;
  recipientName?: string | null;
  subject?: string | null;
  templateSlug?: string | null;
  provider?: string | null;
  rawError: string;
  status?: string | null;
  attempts?: number;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  // Emails waiting for tomorrow's free quota are "Delayed", NOT "Failed"
  if (isQuotaDelayedError(input.rawError)) return;

  try {
    const db = registryDatabase();
    const explained = explainEmailFailure({
      stage: input.stage,
      rawError: input.rawError,
      status: input.status,
      provider: input.provider,
    });
    const sourcePage =
      input.sourcePage ||
      formatSourcePageLabel(input.sourceEventType, input.ruleKey, input.initiatedBy);

    // If an unresolved failure already exists for the same job_id, update attempts & latest error instead of duplicating
    if (input.jobId) {
      const { data: existing } = await db
        .from('email_failures')
        .select('id, attempts')
        .eq('job_id', input.jobId)
        .is('resolved_at', null)
        .maybeSingle();

      if (existing?.id) {
        await db
          .from('email_failures')
          .update({
            stage: explained.stage,
            raw_error: String(input.rawError || '').slice(0, 1000),
            plain_reason: explained.plainReason,
            recommended_action: explained.recommendedAction,
            attempts: Math.max(Number(existing.attempts || 1), Number(input.attempts || 1)),
            is_uncertain: explained.isUncertain,
            // A new failure on the same item makes it unread again for alert badges
            read_at: null,
            read_by: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', existing.id);
        return;
      }
    }

    await db.from('email_failures').insert({
      job_id: input.jobId || null,
      campaign_id: input.campaignId || null,
      order_id: input.orderId || null,
      stage: explained.stage,
      source_page: sourcePage,
      recipient_email: input.recipientEmail || null,
      recipient_name: input.recipientName || null,
      subject: input.subject || null,
      template_slug: input.templateSlug || null,
      provider: input.provider || null,
      raw_error: String(input.rawError || 'Unknown error').slice(0, 1000),
      plain_reason: explained.plainReason,
      recommended_action: explained.recommendedAction,
      attempts: Math.max(1, Number(input.attempts || 1)),
      is_uncertain: explained.isUncertain,
      metadata: input.metadata || {},
    });
  } catch (err) {
    console.error('[recordEmailFailure] failed to persist failure row:', err);
  }
}
