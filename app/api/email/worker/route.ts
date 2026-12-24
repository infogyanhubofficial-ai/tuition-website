import { handleCallback } from '@vercel/queue';
import { registryDatabase } from '@/lib/certificate-registry';
import { dispatchEmailWorker, EMAIL_QUEUE_TOPIC, type EmailQueueMessage } from '@/lib/email/dispatch';
import { processEmailQueueSlice } from '@/lib/email/engine';

export const runtime = 'nodejs';
export const maxDuration = 60;

const receive = handleCallback<EmailQueueMessage>(
  async (_message, metadata) => {
    if (metadata.topicName !== EMAIL_QUEUE_TOPIC) return;
    const res = await processEmailQueueSlice(20);
    if (res.skippedGlobalOff || res.processed === 0) return;

    // Check if more due jobs remain and schedule the next bounded slice
    const { count } = await registryDatabase()
      .from('email_jobs')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'queued')
      .lte('scheduled_at', new Date().toISOString())
      .lte('next_attempt_at', new Date().toISOString());

    if ((count ?? 0) > 0) {
      await dispatchEmailWorker('continue', 2);
    }
  },
  {
    visibilityTimeoutSeconds: 90,
    retry: (_, meta) =>
      meta.deliveryCount >= 5
        ? { acknowledge: true }
        : { afterSeconds: Math.min(120, 2 ** meta.deliveryCount) },
  }
);

export async function POST(req: Request) {
  if (process.env.VERCEL_ENV !== 'production' || req.headers.get('ce-vqsqueuename') !== EMAIL_QUEUE_TOPIC) {
    return new Response(null, { status: 403 });
  }
  return receive(req);
}
