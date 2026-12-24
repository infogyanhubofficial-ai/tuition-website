import 'server-only';
import { send } from '@vercel/queue';

export const EMAIL_QUEUE_TOPIC = 'email-delivery';

export interface EmailQueueMessage {
  reason: string;
  ts: number;
}

/**
 * Enqueue a lightweight wake-up signal onto the Vercel Queue `email-delivery` topic.
 * Only sends on Vercel production; never throws into business transactions.
 * All durable state lives in Supabase `public.email_jobs`.
 */
export async function dispatchEmailWorker(reason = 'enqueue', delaySeconds = 1): Promise<boolean> {
  if (process.env.VERCEL_ENV !== 'production' || !process.env.VERCEL_REGION) {
    return false;
  }
  try {
    const bucket = Math.floor(Date.now() / 10_000);
    await send(
      EMAIL_QUEUE_TOPIC,
      { reason, ts: Date.now() } satisfies EmailQueueMessage,
      {
        idempotencyKey: `email-sweep-${bucket}`,
        delaySeconds: Math.min(3600, Math.max(1, delaySeconds)),
      }
    );
    return true;
  } catch {
    console.warn('[email-dispatch] Vercel Queue unavailable; Registrar or /api/email/sweep can drain queued jobs.');
    return false;
  }
}
