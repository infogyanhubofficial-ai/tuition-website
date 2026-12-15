"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Commission = {
  id: string; version: string; name: string; course: string; batch: number;
  date: string; amount: number; status: "pending" | "payable" | "paid";
  paidAt?: string; settlement?: string; actor?: string;
};
type Summary = { rate: number; eligible: number; pending: number; payable: number; paid?: number; rows: Commission[] };
const money = (value: number) => "Rs. " + value.toLocaleString("en-IN");
const date = (value: string) => new Date(value).toLocaleDateString("en-CA", { timeZone: "Asia/Kathmandu" });
const control = "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800";

export default function CommissionDashboard({ registrar = false, onSettled }: {
  registrar?: boolean; onSettled?: () => Promise<void>;
}) {
  const endpoint = registrar ? "/gh-command/commission" : "/api/admissions/commission";
  const [summary, setSummary] = useState<Summary>();
  const [selected, setSelected] = useState<string[]>([]);
  const [history, setHistory] = useState(false);
  const [query, setQuery] = useState("");
  const [course, setCourse] = useState("");
  const [batch, setBatch] = useState("");
  const [day, setDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const refresh = useCallback(async () => {
    const response = await fetch(endpoint, { cache: "no-store" });
    if (!registrar && response.status === 401) {
      setSummary(undefined);
      window.dispatchEvent(new Event("gh-admissions-session-expired"));
    }
    const body = await response.json().catch(() => null);
    if (!response.ok || !body) throw new Error(body?.error || "Check your session and refresh.");
    setSummary(body);
    setSelected([]);
  }, [endpoint, registrar]);

  const load = useCallback(async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try { await refresh(); setMessage(""); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Refresh failed."); }
    finally { lock.current = false; setBusy(false); }
  }, [refresh]);

  useEffect(() => {
    void load();
    if (registrar) return;
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 30000);
    window.addEventListener("focus", load);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", load); };
  }, [load, registrar]);

  const rows = (summary?.rows ?? []).filter(row => (row.status === "paid") === history &&
    (!course || row.course === course) && (!batch || String(row.batch) === batch) &&
    (!day || date(row.date) === day) && row.name.toLowerCase().includes(query.trim().toLowerCase()));
  const payable = rows.filter(row => row.status === "payable");
  const selection = payable.filter(row => selected.includes(row.id));
  const total = selection.reduce((sum,row) => sum + row.amount, 0);

  async function settle() {
    if (lock.current || !selection.length || !window.confirm(
      "Mark " + selection.length + " bookings as paid?\nTotal Commission: " + money(total) +
      "\nOnly confirm if you have already paid Priya Mam. No funds will be transferred.")) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selection: selection.map(({id, version}) => ({id, version})) }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) throw new Error(result?.error || "Check paid history before retrying.");
      setSelected([]);
      setSummary(undefined);
      setMessage("Recorded " + money(result.total) + " for " + result.count + " bookings.");
      await Promise.all([refresh(), onSettled?.()]);
    } catch (e) {
      setSelected([]);
      setMessage(e instanceof Error ? e.message + " Refresh before retrying." : "Check paid history.");
    } finally { lock.current = false; setBusy(false); }
  }

  return <div className="space-y-4 rounded-xl bg-white p-3 text-sm text-slate-800">
    <h2 className="text-lg font-bold text-[#1B3B8B]">{registrar ? "Priya Mam Commission" : "My Commission"}</h2>
    <div className="flex flex-wrap items-center gap-2">
      <button className={control} disabled={busy} onClick={load}>{busy ? "Loading…" : "Refresh"}</button>
      {registrar && <button className={control} disabled={busy} onClick={()=>{setHistory(!history);setSelected([]);}}>
        {history ? "View outstanding" : "View paid commission history"}</button>}
      <span role="status">{message}</span>
    </div>
    {summary && <>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          ["Eligible online bookings", summary.eligible],
          [registrar ? "Total commission paid" : "Commission rate", money(registrar ? summary.paid! : summary.rate)],
          [registrar ? "Outstanding payable" : "My earnings · outstanding", money(summary.payable)],
          ["Pending approval", money(summary.pending)],
        ].map(([label,value]) => <div key={label} className="rounded-xl border border-blue-100 bg-blue-50 p-3">
          <p className="text-xs">{label}</p><strong className="text-lg text-blue-950">{value}</strong>
        </div>)}
      </div>
      {registrar && <fieldset disabled={busy} className="flex flex-wrap gap-2">
        <input className={control} placeholder="Search student" value={query} onChange={e=>setQuery(e.target.value)} />
        <select className={control+" max-w-full"} aria-label="Course" value={course} onChange={e=>setCourse(e.target.value)}>
          <option value="">All courses</option>
          {Array.from(new Set(summary.rows.map(r=>r.course))).map(c=><option key={c}>{c}</option>)}
        </select>
        <input className={control+" w-24"} placeholder="Batch" value={batch} onChange={e=>setBatch(e.target.value)} />
        <input className={control} type="date" aria-label="Booking date" value={day} onChange={e=>setDay(e.target.value)} />
        {!history && <>
          <button className={control} onClick={()=>setSelected(payable.map(r=>r.id))}>Select all eligible ({payable.length})</button>
          <button className={control} onClick={()=>setSelected([])}>Clear</button>
          <button disabled={!selection.length} className="rounded-lg bg-[#1B3B8B] px-3 py-2 font-semibold text-white disabled:opacity-50" onClick={settle}>
            Mark selected as paid · {money(total)}
          </button>
        </>}
      </fieldset>}
      <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-xs [&_td]:p-3 [&_th]:p-3">
        <thead className="bg-slate-100"><tr>
          {registrar && !history && <th>Select</th>}<th>S.N.</th><th>Student name</th><th>Course</th><th>Batch</th>
          <th>Booking date</th><th>Admission</th><th>Commission</th><th>Status</th>{history && <th>Settlement</th>}
        </tr></thead>
        <tbody>{rows.map((row,i)=><tr key={row.id || i} className="border-b border-slate-100">
          {registrar && !history && <td><input type="checkbox" aria-label={"Select " + row.name}
            disabled={busy || row.status!=="payable"} checked={selected.includes(row.id)}
            onChange={()=>setSelected(ids=>ids.includes(row.id)?ids.filter(id=>id!==row.id):[...ids,row.id])}/></td>}
          <td>{i+1}</td><td>{row.name}</td><td>{row.course}</td><td>{row.batch}</td><td>{date(row.date)}</td>
          <td>{row.status==="pending" ? "Pending approval" : "Approved"}</td><td>{money(row.amount)}</td>
          <td className="font-semibold capitalize">{row.status}</td>
          {history && <td>{row.paidAt ? date(row.paidAt) : "Date unknown"} · {row.actor} · {row.settlement}</td>}
        </tr>)}</tbody>
      </table></div>
      {!rows.length && <p className="text-slate-500">No matching {history ? "paid" : "outstanding"} commissions.</p>}
    </>}
  </div>;
}
