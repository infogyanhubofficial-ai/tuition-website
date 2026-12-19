import "server-only";
import { send } from "@vercel/queue";
import { registryDatabase } from "./certificate-registry";
import type { JobProgress } from "./certificate-worker";

export type Delivery = { id: string; key: string };
export const topic = "certificate-render";

export async function workerKey(id: string) {
  const { data, error } = await registryDatabase().from("certificate_jobs")
    .select("worker_key").eq("id", id).maybeSingle();
  if (error) throw Error("Job lookup failed");
  return data?.worker_key as string | undefined;
}

export async function enqueue(job: JobProgress, key: string, eventId: string) {
  const delay = job.next ? Math.ceil((Date.parse(job.next) - Date.now()) / 1000) : 0;
  await send(topic, { id: job.id, key }, {
    idempotencyKey: job.id + "-" + eventId,
    delaySeconds: Math.min(30, Math.max(1, delay)),
  });
}

// When the provider is unavailable the authenticated dashboard can drive
// the same database-backed worker in short slices. No durable state is lost.
export async function dispatch(job: JobProgress) {
  if (!job.remaining || process.env.VERCEL_ENV !== "production" || !process.env.VERCEL_REGION) return false;
  try {
    const key = await workerKey(job.id);
    if (!key) return false;
    await enqueue(job, key, "start-" + Math.floor(Date.now() / 15000));
    return true;
  } catch {
    console.warn("Certificate queue unavailable. Registrar can resume processing.");
    return false;
  }
}
