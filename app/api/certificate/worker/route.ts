import { handleCallback } from "@vercel/queue";
import { uuid } from "@/lib/admissions-request";
import { enqueue, topic, workerKey, type Delivery } from "@/lib/certificate-dispatch";
import { workSlice } from "@/lib/certificate-worker";

export const runtime = "nodejs";
export const maxDuration = 90;

const receive = handleCallback<Delivery>(async (message, metadata) => {
  if (metadata.topicName !== topic || !uuid(message?.id) || !uuid(message?.key)) return;
  if (await workerKey(message.id) !== message.key) return;
  const job = await workSlice(message.id);
  if (job?.remaining) await enqueue(job, message.key, metadata.messageId);
}, {
  visibilityTimeoutSeconds: 110,
  retry: (_, meta) => meta.deliveryCount >= 6
    ? { acknowledge: true }
    : { afterSeconds: Math.min(120, 2 ** meta.deliveryCount) },
});

export async function POST(req: Request) {
  if (process.env.VERCEL_ENV !== "production" || req.headers.get("ce-vqsqueuename") !== topic) {
    return new Response(null, { status: 403 });
  }
  return receive(req);
}
