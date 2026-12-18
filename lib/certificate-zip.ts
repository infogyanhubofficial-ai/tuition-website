import { Zip, ZipPassThrough } from "fflate";

type RecordRef = { name: string; certificate_code: string };
type Sink = { write: (data: Uint8Array<ArrayBuffer>) => Promise<void>; close: () => Promise<void>; abort: () => Promise<void> };
type Part = (blob: Blob, part: number, last: boolean) => Promise<void>;
type Progress = { processed: number; saved: number; failures: string[]; parts: number };

function safePart(value: string) {
  return Array.from(value.normalize("NFC").replace(/[^\p{L}\p{N}\p{M} _-]/gu, "_").trim()).slice(0, 48).join("");
}

export async function certificateZip(records: RecordRef[], signal: AbortSignal,
  onProgress: (progress: Progress) => void, download: Part, sink?: Sink, maxBytes = 48 * 1024 * 1024) {
  const progress: Progress = { processed: 0, saved: 0, failures: [], parts: 0 };
  const report = () => onProgress({ ...progress, failures: [...progress.failures] });
  const formats: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0, entries = 0;
  // ZIP32 only. Bound each part even if the registry grows beyond 4 GiB.
  const limit = sink ? 1800 * 1024 * 1024 : maxBytes;
  function archive() {
    return new Zip((error, bytes) => {
      if (error) throw error;
      chunks.push(bytes as Uint8Array<ArrayBuffer>);
      size += bytes.length;
    });
  }
  let zip = archive();
  async function flush() {
    if (sink) {
      for (const chunk of chunks) await sink.write(chunk);
      chunks.length = 0;
    }
  }
  async function finish(last: boolean) {
    if (!entries) return;
    zip.end();
    await flush();
    progress.parts++;
    if (sink) {
      await sink.close();
      sink = undefined;
    } else {
      const blob = new Blob(chunks, { type: "application/zip" });
      chunks.length = 0;
      await download(blob, progress.parts, last);
    }
    entries = size = 0;
    zip = archive();
  }

  async function load(row: RecordRef) {
    try {
      const response = await fetch("/gh-command/certificate/image?code=" + encodeURIComponent(row.certificate_code), {
        cache: "no-store", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
      });
      const ext = formats[response.headers.get("content-type")?.split(";")[0].toLowerCase() || ""];
      if (!response.ok || !ext) throw Error(response.ok ? "Unsupported format" : "HTTP " + response.status);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!bytes.length) throw Error("Empty image");
      return { bytes, ext };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }

  try {
    // Keep at most four original images in flight. The server only handles one image per request.
    for (let i = 0; i < records.length; i += 4) {
      const group = records.slice(i, i + 4);
      const batch = await Promise.all(group.map(load));
      for (const [j, result] of batch.entries()) {
        signal.throwIfAborted();
        const row = group[j];
        progress.processed++;
        if (!result.bytes) {
          progress.failures.push(row.certificate_code + " · " + result.error);
        } else {
          if (entries && (size + result.bytes.length > limit || entries >= 50000)) await finish(false);
          const file = new ZipPassThrough(
            String(i + j + 1).padStart(5, "0") + "-" + safePart(row.certificate_code) + "-" + safePart(row.name || "Student") + "." + result.ext
          );
          zip.add(file);
          file.push(result.bytes, true);
          await flush();
          entries++;
          progress.saved++;
        }
        report();
      }
    }
    await finish(true);
    if (sink) await sink.abort();
    report();
  } catch (err) {
    await sink?.abort().catch(() => {});
    throw err;
  }
}
