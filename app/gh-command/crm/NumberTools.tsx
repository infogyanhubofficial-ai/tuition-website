"use client";

import { useEffect, useState } from "react";
import { Download, Plus } from "lucide-react";
import WorkflowDialog from "@/components/ui/WorkflowDialog";
import { classify, csvLine, pastedValues, periods, results, statuses, type PhoneRow } from "@/lib/crm-numbers";

type Course = { id: number; name: string };
const field = "mt-1 block w-full rounded-lg border border-[#CBD5E1] bg-white p-2.5 font-normal text-[#111827] focus:ring-2 focus:ring-blue-600";
const button = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[#12326B] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0C2350] disabled:opacity-50";
const outline = "inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#DCE3ED] bg-white px-3 py-2 text-xs font-bold text-[#12326B] hover:bg-[#EEF4FD] disabled:opacity-50";

async function request(action: string, input: object, signal?: AbortSignal) {
  const response = await fetch("/gh-command/crm/numbers", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...input }), signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw Error(result?.error || "Request failed. Check your session and retry.");
  return result;
}
function download(name: string, lines: string[]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff", ...lines], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function toggle<T>(list: T[], value: T) {
  return list.includes(value) ? list.filter(x => x !== value) : [...list, value];
}

function ExportDialog({ options, close }: { options: Course[]; close: () => void }) {
  const [courses, pick] = useState<number[]>([]);
  const [states, select] = useState(Object.keys(statuses));
  const [period, range] = useState("15");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [count, setCount] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(0);
  const filters = JSON.stringify({ courses, states, period, start, end });
  useEffect(() => {
    const abort = new AbortController();
    setCount(undefined);
    setError("");
    setSent(0);
    const timer = setTimeout(async () => {
      try {
        const result = await request("count", { ...JSON.parse(filters), after: 0 }, abort.signal);
        if (!abort.signal.aborted) setCount(result.count);
      } catch (e) { if (!abort.signal.aborted) setError((e as Error).message); }
    }, 200);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [filters]);

  async function exportAll() {
    setBusy(true);
    setError("");
    setSent(0);
    try {
      const lines = ["phone_number\r\n"];
      let after = 0;
      while (lines.length - 1 < (count ?? 0)) {
        const page = await request("export", { ...JSON.parse(filters), after });
        if (!page.after || page.after <= after) break;
        after = page.after;
        for (const phone of page.phones) lines.push(csvLine([phone]));
        setSent(lines.length - 1);
      }
      if (lines.length - 1 !== count) throw Error("The matching set changed. Reopen export to recount.");
      download("gyanhub-phones.csv", lines);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  return <WorkflowDialog title="Export CSV" close={busy ? undefined : close}>
    <fieldset disabled={busy} className="space-y-4">
      <div>
        <div className="flex justify-between font-bold">Courses
          <button className="text-blue-800" aria-pressed={!courses.length} onClick={() => pick([])}>All Courses</button>
        </div>
        <div className="mt-2 grid max-h-40 gap-2 overflow-auto rounded-lg border border-[#DCE3ED] p-3 sm:grid-cols-2">
          {options.map(c => <label key={c.id}><input type="checkbox" checked={courses.includes(c.id)} onChange={() => pick(toggle(courses, c.id))}/> {c.name}</label>)}
        </div>
        <p className="mt-1 text-xs text-slate-600">{courses.length ? courses.length + " selected" : "All courses included"}</p>
      </div>
      <div>
        <div className="flex justify-between font-bold">Lead status
          <button className="text-blue-800" onClick={() => select(Object.keys(statuses))}>Select All</button>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Object.entries(statuses).map(([key, label]) => <label key={key}><input type="checkbox" checked={states.includes(key)} onChange={() => select(toggle(states, key))}/> {label}</label>)}
        </div>
      </div>
      <label className="block font-bold">Created date · Nepal time
        <select className={field} value={period} onChange={e => range(e.target.value)}>
          {Object.entries(periods).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      {period === "custom" && <div className="grid gap-2 sm:grid-cols-2">
        <label>From<input type="date" className={field} value={start} onChange={e => setStart(e.target.value)}/></label>
        <label>Through<input type="date" className={field} value={end} onChange={e => setEnd(e.target.value)}/></label>
      </div>}
    </fieldset>
    <p className="text-xs text-slate-600">Import the phone_number column as text in spreadsheets to keep leading zeros.</p>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p role="status" className={error ? "text-rose-700" : "font-semibold text-[#12326B]"}>
        {error || (busy ? `Preparing ${sent} / ${count}` : count === undefined ? "Counting…" : count ? count + " matching records" : "No records match")}
      </p>
      <button disabled={!count || busy} className={button} onClick={exportAll}><Download size={16}/> Download CSV</button>
    </div>
  </WorkflowDialog>;
}

function ImportDialog({ options, close, refresh }: { options: Course[]; close: () => void; refresh: () => void }) {
  const [course, pick] = useState(0);
  const [mode, setMode] = useState("manual");
  const [text, setText] = useState("");
  const [csv, setCsv] = useState<string[][]>([]);
  const [column, setColumn] = useState(0);
  const [header, setHeader] = useState(true);
  const [rows, setRows] = useState<PhoneRow[]>([]);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const name = options.find(c => c.id === course)?.name ?? "";
  const numberOf = (status: PhoneRow["status"]) => rows.filter(r => r.status === status).length;

  async function parse(file?: File) {
    setCsv([]);
    setError("");
    if (!file) return;
    setBusy("Reading CSV…");
    try {
      if (file.size > 10_000_000) throw Error("Choose a CSV smaller than 10 MB.");
      const Papa = (await import("papaparse")).default;
      const parsed = Papa.parse<string[]>(await file.text(), { skipEmptyLines: "greedy" });
      if (parsed.errors.some(e => e.type === "Quotes") || !parsed.data.length) throw Error("Check the CSV format and quotes.");
      const first = parsed.data[0];
      const index = first.findIndex(c => /^(?:phone(number|no)?|number|mobile(number|no)?|contact(number|no)?|whatsapp(number|no)?|tel(ephone)?)$/.test(c.toLowerCase().replace(/[^a-z]/g, "")));
      setColumn(Math.max(index, 0));
      setHeader(index >= 0 || !first.some(cell => /\d{5}/.test(cell)));
      setCsv(parsed.data);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(""); }
  }

  async function run(insert: boolean) {
    setError("");
    setPage(0);
    const next = insert ? rows.slice() : classify(mode === "manual" ? pastedValues(text)
      : csv.slice(header ? 1 : 0).map(line => line[column]?.trim() || "").filter(Boolean));
    if (!next.length) { setError("Enter phone numbers or choose a non-empty column."); return; }
    const indices = next.flatMap((row, i) => (row.status === "ready" || row.status === "refresh") ? [i] : []);
    try {
      for (let i = 0; i < indices.length; i += 80) {
        setBusy((insert ? "Importing " : "Checking ") + i + " / " + indices.length);
        const batch = indices.slice(i, i + 80);
        const result = await request(insert ? "insert" : "preview", { course, phones: batch.map(j => next[j].phone) });
        if (result.rows?.length !== batch.length) throw Error("Could not confirm the complete batch.");
        batch.forEach((j, k) => { next[j] = result.rows[k]; });
      }
    } catch (e) {
      setError((e as Error).message);
      if (!insert) return;
      for (const row of next) if ((row.status === "ready" || row.status === "refresh")) {
        row.status = "failed";
        row.reason = "Insertion unconfirmed. Preview again before retrying.";
      }
    } finally { setBusy(""); }
    setRows(next);
    setDone(insert);
    if (insert && next.some(row => row.status === "added" || row.status === "refreshed")) refresh();
  }

  return <WorkflowDialog title={done ? "Import results" : "Add Numbers"} close={busy ? undefined : close}>
    {!rows.length ? <fieldset disabled={!!busy} className="space-y-4">
      <p className="text-sm text-slate-600">A match for this course refreshes to New after 15 full calendar days in Nepal. Days 0–15 are skipped. Prior notes and payments stay intact.</p>
      <label className="block font-semibold">1. Select course
        <select className={field} value={course} onChange={e => pick(Number(e.target.value))}>
          <option value={0}>Choose a course</option>
          {options.map(c => <option key={c.id} value={c.id}>{c.name} (#{c.id})</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        {["manual", "csv"].map(key => <button key={key} aria-pressed={mode === key} className={mode === key ? button : outline}
          onClick={() => { setMode(key); setError(""); }}>{key === "manual" ? "Manual entry" : "CSV upload"}</button>)}
      </div>
      {mode === "manual" ? <label className="block font-semibold">2. Paste phone numbers
        <textarea className={field} rows={6} value={text} placeholder="Separate numbers by lines, spaces, commas or tabs" onChange={e => setText(e.target.value)}/>
      </label> : <>
        <label className="block font-semibold">2. Choose a CSV file
          <input className={field} type="file" accept=".csv,text/csv" onChange={e => parse(e.target.files?.[0])}/>
        </label>
        {!!csv.length && <div className="space-y-2">
          <label><input type="checkbox" checked={header} onChange={e => setHeader(e.target.checked)}/> First row contains headers</label>
          <label className="block">Phone-number column
            <select className={field} value={column} onChange={e => setColumn(Number(e.target.value))}>
              {csv[0].map((cell, i) => <option key={i} value={i}>{i + 1} · {cell.slice(0, 64)}</option>)}
            </select>
          </label>
        </div>}
      </>}
      <button className={button} disabled={!course} onClick={() => run(false)}>Validate and preview</button>
    </fieldset> : <>
      <p className="font-bold text-[#12326B]">{name} · {rows.length} submitted · {rows.length - numberOf("invalid")} valid</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {Object.entries(results).map(([key, label]) => (done ? !["ready", "refresh"].includes(key) : !["added", "refreshed"].includes(key)) &&
          <div key={key} className="rounded-lg bg-[#EEF4FD] p-2 text-xs text-[#12326B]">
            <strong className="block text-lg">{numberOf(key as PhoneRow["status"])}</strong>
            {key === "ready" ? "Estimated new" : label}
          </div>)}
      </div>
      <div className="max-h-60 overflow-auto rounded-xl border border-[#DCE3ED]">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-slate-100"><tr>{["Phone number", "Course", "Result", "Reason"].map(label => <th key={label} className="p-2">{label}</th>)}</tr></thead>
          <tbody>{rows.slice(page * 50, page * 50 + 50).map((row, i) => <tr key={i} className="border-t border-slate-100">
            <td className="max-w-48 break-words p-2">{row.phone}</td><td className="p-2">{name}</td>
            <td className="p-2 font-semibold">{results[row.status]}</td><td className="p-2">{row.reason}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {rows.length > 50 && <div className="flex items-center justify-between">
        <button className={outline} disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
        {page + 1} / {Math.ceil(rows.length / 50)}
        <button className={outline} disabled={(page + 1) * 50 >= rows.length} onClick={() => setPage(page + 1)}>Next</button>
      </div>}
      <div className="flex flex-wrap gap-2">
        <button className={outline} disabled={!!busy} onClick={() => { setRows([]); setDone(false); setError(""); }}>{done ? "New import" : "Back"}</button>
        {!done && <button className={button} disabled={!!busy || !(numberOf("ready") + numberOf("refresh"))} onClick={() => run(true)}>Import numbers ({(numberOf("ready") + numberOf("refresh"))})</button>}
        {(done || !(numberOf("ready") + numberOf("refresh"))) && <button className={button} onClick={() => download("import-results.csv", [
          csvLine(["phone_number", "course", "result", "reason"]),
          ...rows.map(row => csvLine([row.phone, name, results[row.status], row.reason])),
        ])}>Download results CSV</button>}
      </div>
    </>}
    {busy && <p role="status">{busy}</p>}
    {error && <p role="alert" className="text-rose-700">{error}</p>}
  </WorkflowDialog>;
}

export default function NumberTools({ courses, refresh }: { courses: Course[]; refresh: () => void }) {
  const [tool, open] = useState("");
  const close = () => open("");
  return <>
    <button className={button} onClick={() => open("export")}><Download size={15}/> Export CSV</button>
    <button className={outline} onClick={() => open("import")}><Plus size={15}/> Add Numbers</button>
    {tool === "export" && <ExportDialog options={courses} close={close}/>}
    {tool === "import" && <ImportDialog options={courses} close={close} refresh={refresh}/>}
  </>;
}
