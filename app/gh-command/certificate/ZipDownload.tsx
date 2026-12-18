"use client";

import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import WorkflowDialog from "@/components/ui/WorkflowDialog";
import { certificateZip } from "@/lib/certificate-zip";

type Picker = (opts: { suggestedName: string }) => Promise<FileSystemFileHandle>;
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#DCE5F7] bg-white px-3 py-2 text-xs font-bold text-[#12326B] hover:bg-[#EEF3FC] disabled:opacity-50";
const empty = { processed: 0, saved: 0, failures: [] as string[], parts: 0 };

export default function ZipDownload({ records, disabled }: {
  records: { certificate_code: string; name: string }[];
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [progress, update] = useState(empty);
  const [message, status] = useState("");
  const [busy, setBusy] = useState(false);
  const [part, setPart] = useState<{ index: number; save: () => void }>();
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const streaming = typeof window !== "undefined" && "showSaveFilePicker" in window;

  async function begin(stream: boolean) {
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    update(empty);
    status("");
    try {
      const file = stream ? await (window as unknown as Window & { showSaveFilePicker: Picker })
        .showSaveFilePicker({ suggestedName: "gyanhub-certificates.zip" }) : null;
      const target = await file?.createWritable();
      await certificateZip(records, abort.signal, update, async (blob, index, last) => {
        const save = () => {
          const link = document.createElement("a");
          link.href = URL.createObjectURL(blob);
          link.download = "gyanhub-certificates-" + index + ".zip";
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 15000);
        };
        if (index === 1 && last) return save();
        // A user gesture for every part avoids browser multiple-download blocking.
        await new Promise<void>((resolve, reject) => {
          const cancel = () => reject(Error("Cancelled"));
          abort.signal.addEventListener("abort", cancel, { once: true });
          setPart({ index, save: () => {
            abort.signal.removeEventListener("abort", cancel);
            save();
            setPart(undefined);
            resolve();
          } });
        });
      }, target);
      status("Finished");
    } catch (err) {
      status(abort.signal.aborted || (err as Error).name === "AbortError" ? "Cancelled" : "Download interrupted. Retry or choose smaller ZIP files.");
    } finally {
      setBusy(false);
      setPart(undefined);
    }
  }

  return <>
    <button className={button} disabled={disabled || !records.length} onClick={() => { update(empty); status(""); setOpen(true); }}>
      <Download size={15} className="text-[#F37021]"/> Download All as ZIP
    </button>
    {open && <WorkflowDialog compact title="Download certificates" close={busy ? undefined : () => setOpen(false)}>
      <p className="font-semibold text-[#12326B]">{records.length} matching certificates across all pages</p>
      <p>Keep this window open. Original images are saved privately to your device. Large downloads may need several ZIP files.</p>
      {(busy || message) && <div role="status">
        <progress className="w-full accent-[#12326B]" value={progress.processed} max={records.length}/>
        <p>{message || "Preparing"} · {progress.processed} / {records.length} checked</p>
        <p>{progress.saved} images included · {progress.failures.length} failed · {progress.parts} ZIP files</p>
      </div>}
      {!!progress.failures.length && <details open className="text-rose-800">
        <summary>Unavailable images ({progress.failures.length})</summary>
        <ul className="max-h-36 overflow-auto">{progress.failures.map((failure, i) => <li key={i}>{failure}</li>)}</ul>
      </details>}
      <div className="flex flex-wrap gap-2">
        {part && <button className={button} onClick={part.save}>Save ZIP part {part.index} and continue</button>}
        {busy ? <button className={button} onClick={() => controller.current?.abort()}>Cancel</button> :
          message === "Finished" ? <button className={button} onClick={() => setOpen(false)}>Done</button> : <>
            <button className="rounded-xl bg-[#12326B] px-4 py-3 font-bold text-white" onClick={() => begin(streaming)}>Download ZIP</button>
            {streaming && <button className={button} onClick={() => begin(false)}>Smaller ZIP files</button>}
          </>}
      </div>
    </WorkflowDialog>}
  </>;
}
