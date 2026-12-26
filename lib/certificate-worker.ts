import "server-only";
import { registryDatabase, revalidateCertificateCount } from "./certificate-registry";
import { emitCertificateReadyEmail } from "./email/automations";
import { certificateFile } from "./certificate-file";
import { renderStoredCertificate, type CertificateRow } from "./certificate-renderer";

type Claim = {
  job_id: string;
  position: number;
  code: string;
  lease: string;
  snapshot: CertificateRow;
};

export type JobProgress = {
  id: string;
  kind: "issue" | "regenerate";
  total: number;
  done: number;
  remaining: number;
  running: number;
  failed: number;
  retries: number;
  created: string;
  touched: string;
  next: string | null;
};

export async function progress(id: string): Promise<JobProgress | null> {
  const { data, error } = await registryDatabase().rpc("certificate_job_progress", { p_job: id });
  if (error) throw Error("Job progress unavailable");
  return data;
}

// Each attempt has an immutable, server-derived object name. An expired worker
// can finish an upload, but only the current lease can publish the pointer.
async function processItem(item: Claim) {
  const db = registryDatabase();
  const args = { p_job: item.job_id, p_position: item.position, p_lease: item.lease };
  let reason = "Rendering failed. Check course details, template images and instructor signature.";
  try {
    const bytes = await renderStoredCertificate(db, { ...item.snapshot, certificate_code: item.code });
    const path = `generated/jobs/${item.job_id}/${item.position}-${item.lease}.jpg`;
    reason = "Private Storage did not confirm the upload.";
    const upload = await db.storage.from("certificates").upload(path, bytes, {
      contentType: "image/jpeg", upsert: false, cacheControl: "0",
    });
    if (upload.error || !upload.data) throw Error(reason);

    reason = "The uploaded image could not be read back or did not match the rendered file.";
    const response = await certificateFile(path);
    if (!response.ok || response.headers.get("content-type") !== "image/jpeg" ||
        !Buffer.from(await response.arrayBuffer()).equals(bytes)) throw Error(reason);

    reason = "Could not publish the verified image. Check the record and retry.";
    const published = await db.rpc("finish_certificate_item", args);
    if (published.error) throw Error(reason);

    // Non-blocking A5 Certificate Ready notification (new issuance only, never regeneration)
    try {
      const [{ data: jobRow }, { data: itemRow }] = await Promise.all([
        db.from("certificate_jobs").select("kind").eq("id", item.job_id).maybeSingle(),
        db.from("certificate_job_items").select("result_id").eq("job_id", item.job_id).eq("position", item.position).maybeSingle(),
      ]);
      if (jobRow?.kind === "issue" && typeof itemRow?.result_id === "number") {
        await emitCertificateReadyEmail(itemRow.result_id, false);
      }
    } catch {
      // Never affect certificate publication
    }
  } catch {
    // If the commit succeeded but its reply was lost, this lease is no
    // longer valid. The completed row cannot be turned back into a failure.
    const failed = await db.rpc("finish_certificate_item", { ...args, p_problem: reason });
    if (failed.error) throw Error("Cannot record attempt. Lease recovery required.");
  }
}

// Keep every invocation short and process one full-size canvas at a time.
// The database additionally caps concurrent leases across tabs and instances.
export async function workSlice(id: string) {
  const db = registryDatabase();
  const started = Date.now();
  let processed = 0;
  for (let count = 0; count < 5 && Date.now() - started < 18000; count++) {
    const { data, error } = await db.rpc("claim_certificate_item", { p_job: id });
    if (error) throw Error("Unable to claim work");
    if (!data) break;
    await processItem(data as Claim);
    processed++;
  }
  if (processed > 0) {
    revalidateCertificateCount();
  }
  return progress(id);
}
