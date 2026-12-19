"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, Copy, History, RefreshCw, RotateCcw } from "lucide-react";
import { certificatePath, verificationUrl } from "@/lib/certificate";
import type { JobProgress } from "@/lib/certificate-worker";

const api = "/api/certificate";
const jobs = api + "/jobs";
const started = "gh:certificate-job";
type Saved = { id: string; kind: JobProgress["kind"]; created_at: string };
type Row = {
  position: number; code: string; name: string; attempts: number;
  state: "queued" | "running" | "done" | "failed"; reason: string | null;
};
type Launch = { job: JobProgress; background: boolean };
type Detail = { job: JobProgress; items: Row[] };

const button = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-[#DCE3ED] bg-white px-3 py-2 text-xs font-bold text-[#12326B] hover:bg-[#EEF4FD] disabled:opacity-50";
const date = (s: string) => new Date(s).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const label = (kind: Saved["kind"]) => kind === "issue" ? "Issue certificates" : "Regenerate images";
const message = (e: unknown) => e instanceof Error ? e.message : "Connection interrupted. Check saved jobs.";

async function request<T>(url: string, body?: object): Promise<T> {
  const res = await fetch(url, {
    cache: "no-store",
    ...(body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => null);
  if (res.status === 401) throw Error("Sign in to the Registrar again to view saved progress.");
  if (!res.ok || !data) throw Error(data?.error || "Could not confirm the request. Check saved jobs before resubmitting.");
  return data;
}

export async function submitCertificates(input: { students: object[] } | { ids: number[] }) {
  const payload = { requestId: crypto.randomUUID(), ...input };
  let result: Launch;
  try {
    result = await request<Launch>(api, payload);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    await new Promise(resolve => setTimeout(resolve, 1500));
    result = await request<Launch>(api, payload);
  }
  window.dispatchEvent(new CustomEvent(started, { detail: result }));
  return result.job;
}

function Pager({ page, size, change, name }: { page: number; size: number; change: (page: number) => void; name: string }) {
  if (size <= 20) return null;
  return <div className="flex items-center justify-end gap-2 text-xs text-slate-600">
    <button className={button} disabled={page === 1} onClick={() => change(page - 1)}>Previous {name}</button>
    {page} / {Math.ceil(size / 20)}
    <button className={button} disabled={page * 20 >= size} onClick={() => change(page + 1)}>Next {name}</button>
  </div>;
}

export function CertificateJobs({ onRefresh }: { onRefresh?: () => void }) {
  const panel = useRef<HTMLElement>(null);
  const [list, setList] = useState<{ jobs: Saved[]; count: number }>({ jobs: [], count: 0 });
  const [historyPage, setHistoryPage] = useState(1);
  const [id, setId] = useState("");
  const [page, setPage] = useState(1);
  const [failedOnly, setFailedOnly] = useState(false);
  const [detail, setDetail] = useState<Detail>();
  const [open, setOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [drive, setDrive] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [connection, setConnection] = useState("");
  const [copied, setCopied] = useState("");
  const refreshed = useRef("");
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;
  const job = detail?.job.id === id ? detail.job : undefined;

  function show(result: Launch) {
    setId(result.job.id);
    setDrive(result.background ? "" : result.job.id);
    setPage(1);
    setFailedOnly(false);
    setOpen(true);
    setError("");
    setRevision(v => v + 1);
  }

  useEffect(() => {
    function accepted(event: Event) {
      show((event as CustomEvent<Launch>).detail);
      setHistoryPage(1);
      requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    }
    window.addEventListener(started, accepted);
    return () => window.removeEventListener(started, accepted);
  }, []);

  useEffect(() => {
    let stopped = false;
    request<typeof list>(jobs + "?page=" + historyPage).then(data => {
      if (stopped) return;
      setList(data);
      setId(current => current || data.jobs[0]?.id || "");
    }).catch(e => { if (!stopped) setError(message(e)); });
    return () => { stopped = true; };
  }, [historyPage, revision]);

  useEffect(() => {
    if (!id) return;
    let stale = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const next = await request<Detail>(jobs + "?id=" + id + "&page=" + page + (failedOnly ? "&failed=1" : ""));
        if (stale) return;
        const j = next.job;
        if (failedOnly && !j.failed) { setFailedOnly(false); setPage(1); return; }
        setDetail(next);
        setConnection("");
        if (j.remaining) {
          if (!refreshed.current) setOpen(true);
          refreshed.current = id;
          timer = setTimeout(poll, 2200);
        } else {
          if (refreshed.current === id) refresh.current?.();
          refreshed.current = "finished";
        }
      } catch (e) {
        if (stale) return;
        setConnection(message(e) + " Reconnecting…");
        timer = setTimeout(poll, 6000);
      }
    }
    void poll();
    return () => { stale = true; clearTimeout(timer); };
  }, [id, page, revision, failedOnly]);

  // A successful start can outlive the browser. Only drive slices directly
  // if background dispatch was unavailable, or a saved job stopped moving.
  const pending = !!job?.remaining;
  const touched = job?.touched;
  useEffect(() => {
    if (!pending || !touched || !id || drive === id) return;
    const elapsed = Math.max(0, Date.now() - Date.parse(touched));
    const timer = setTimeout(() => setDrive(id), Math.max(0, 45000 - elapsed));
    return () => clearTimeout(timer);
  }, [pending, drive, id, touched]);

  useEffect(() => {
    if (!id || drive !== id || !pending) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function run() {
      try {
        const result = await request<Launch>(jobs, { action: "work", id });
        if (stopped) return;
        setError("");
        if (result.job.remaining) timer = setTimeout(run, 1500);
        else setRevision(v => v + 1);
      } catch (e) {
        if (stopped) return;
        setError(message(e));
        timer = setTimeout(run, 10000);
      }
    }
    void run();
    return () => { stopped = true; clearTimeout(timer); };
  }, [id, drive, pending]);

  async function control(action: "resume" | "retry", position?: number) {
    setBusy(true);
    try { show(await request<Launch>(jobs, { action, position, id })); }
    catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }

  const pct = job ? Math.floor(100 * (job.total - job.remaining) / job.total) : 0;
  const status = pending ? (job?.running ? "Processing" : "Queued")
    : job?.failed ? "Finished with failures" : "Complete";
  return <section ref={panel} aria-label="Certificate jobs" hidden={!id && !error}
    className="min-w-0 scroll-mt-24 rounded-2xl border border-[#DCE3ED] bg-white text-[#111827] shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
      <button className="flex items-center gap-2 py-1 text-sm font-bold text-[#12326B]" aria-expanded={open}
        onClick={() => setOpen(!open)}>
        <History size={17} /> Certificate jobs
        <ChevronDown size={15} className={open ? "rotate-180" : ""} />
      </button>
      {!open && job && <span className="text-xs font-semibold text-slate-600">{status} · {job.done}/{job.total} verified</span>}
      <div className="flex max-w-full flex-wrap items-center gap-2">
        {list.count > 0 && <select aria-label="Saved certificate jobs" disabled={busy} value={id}
          onChange={e => { setId(e.target.value); setPage(1); setFailedOnly(false); setError(""); setOpen(true); }}
          className="min-h-9 min-w-0 max-w-full rounded-lg border border-[#DCE3ED] bg-white px-2 text-xs text-[#12326B]">
          {!list.jobs.some(j => j.id === id) && <option value={id}>Current job</option>}
          {list.jobs.map(j => <option key={j.id} value={j.id}>{label(j.kind)} · {date(j.created_at)} · {j.id.slice(0, 6)}</option>)}
        </select>}
        <Pager page={historyPage} change={setHistoryPage} size={list.count} name="jobs" />
        <button aria-label="Refresh saved jobs" className={button} onClick={() => { setError(""); setRevision(v => v + 1); }}>
          <RefreshCw size={14} />
        </button>
      </div>
    </div>
    {(error || connection) && <p className="px-4 pb-3 text-sm text-red-800" role="alert">{error || connection}</p>}
    {open && job && <div className="space-y-4 border-t border-[#DCE3ED] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-[#12326B]">{label(job.kind)}</h3>
          <p role="status" className="mt-1 text-xs font-semibold text-slate-600">{status} · {pct}% processed · {job.retries} retries</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {pending && <button className={button} disabled={busy} onClick={() => control("resume")}>
            <RefreshCw size={14} /> Resume Processing</button>}
          {job.failed > 0 && <button className={button} aria-pressed={failedOnly}
            onClick={() => { setFailedOnly(v => !v); setPage(1); }}>
            {failedOnly ? "Show all results" : "Show failures"}
          </button>}
          {job.failed > 0 && <button className={button} disabled={busy} onClick={() => control("retry")}>
            <RotateCcw size={14} /> Retry Failed</button>}
        </div>
      </div>
      <div role="progressbar" aria-label="Processed" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}
        className="flex h-2 overflow-hidden rounded-full bg-[#E5EDFA]">
        <div className="bg-[#12846C] transition-all" style={{ width: (100 * job.done / job.total) + "%" }} />
        <div className="bg-red-600" style={{ width: (100 * job.failed / job.total) + "%" }} />
      </div>
      <dl className="grid grid-cols-2 gap-3 rounded-xl bg-[#F4F7FC] p-3 sm:grid-cols-5">
        {[["Requested", job.total], ["Uploaded & verified", job.done], ["Remaining", job.remaining],
          ["Processing now", job.running], ["Failed", job.failed]].map(([key, count]) =>
          <div key={key}><dt className="text-xs font-semibold text-slate-600">{key}</dt>
            <dd className={"mt-1 text-xl font-bold tabular-nums " + (key === "Failed" && count ? "text-red-700" : key === "Uploaded & verified" ? "text-emerald-700" : "text-[#12326B]")}>{count}</dd>
          </div>)}
      </dl>
      {pending && drive === id && <p className="text-xs text-slate-600">Processing from this tab. Progress is saved. Use Resume Processing after reopening.</p>}
      <div className="max-h-80 overflow-auto rounded-xl border border-[#DCE3ED]">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-[#EEF4FD] text-[#12326B]">
            <tr>{["Student", "Certificate number", "Status", "Details"].map(h => <th key={h} className="whitespace-nowrap px-3 py-2.5">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-[#E5EDFA]">{detail?.items.map(r =>
            <tr key={r.position}>
              <td className="min-w-32 px-3 py-2 font-semibold">{r.name}</td>
              <td className="whitespace-nowrap px-3 py-2 font-mono">{r.code}</td>
              <td className="whitespace-nowrap px-3 py-2 font-semibold">
                {r.state === "done" ? <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 size={14}/> Verified</span>
                  : r.state === "failed" ? <span className="text-red-700">Failed</span>
                  : r.state === "running" ? "Processing" : r.reason ? "Retry queued" : "Queued"}
              </td>
              <td className="min-w-44 px-3 py-2 text-slate-600">
                {r.reason && <p className="mb-1">{r.reason}</p>}
                {r.state === "failed" && <button className={button} disabled={busy} aria-label={"Retry " + r.code} onClick={() => control("retry", r.position)}>Retry</button>}
                {r.state === "done" && <div className="flex items-center gap-3 font-bold text-[#12326B]">
                  <a href={certificatePath(r.code)} target="_blank" rel="noreferrer" className="py-1 hover:underline">Preview</a>
                  <button className="inline-flex items-center gap-1 py-1" aria-label={"Copy verification link for " + r.code}
                    onClick={async () => {
                      try { await navigator.clipboard.writeText(verificationUrl(r.code)); setCopied(r.code); }
                      catch { setError("Copy failed. Open Preview to copy the address."); }
                    }}><Copy size={13}/>{copied === r.code ? "Copied" : "Copy link"}</button>
                </div>}
              </td>
            </tr>)}</tbody>
        </table>
      </div>
      <Pager page={page} change={setPage} size={failedOnly ? job.failed : job.total} name="results" />
    </div>}
  </section>;
}
