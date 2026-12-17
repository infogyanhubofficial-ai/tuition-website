"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Commission = {
  id: string;
  version: string;
  name: string;
  course: string;
  batch: number;
  date: string;
  amount: number;
  status: "pending" | "payable" | "paid";
  paidAt?: string;
  settlement?: string;
  actor?: string;
};

type Summary = {
  rate: number;
  eligible: number;
  pending: number;
  payable: number;
  paid?: number;
  rows: Commission[];
};

const money = (value: number) => "Rs. " + value.toLocaleString("en-IN");
const date = (value: string) =>
  new Date(value).toLocaleDateString("en-CA", { timeZone: "Asia/Kathmandu" });

const fieldClass =
  "min-h-[44px] w-full min-w-0 max-w-full rounded-lg border border-[#DCE3ED] bg-white px-3 py-2 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9] sm:text-sm";
const secondaryBtnClass =
  "inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#DCE3ED] bg-white px-3.5 py-2 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F7F9FC] disabled:opacity-50";

function statusTone(status: Commission["status"]) {
  if (status === "paid") return "border-[#BBF7D0] bg-[#DCFCE7] text-[#166534]";
  if (status === "payable") return "border-[#BFDBFE] bg-[#EEF4FD] text-[#12326B]";
  return "border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]";
}

export default function CommissionDashboard({
  registrar = false,
  onSettled,
}: {
  registrar?: boolean;
  onSettled?: () => Promise<void>;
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
    if (!response.ok || !body) {
      throw new Error(body?.error || "Check your session and refresh.");
    }
    setSummary(body);
    setSelected([]);
  }, [endpoint, registrar]);

  const load = useCallback(async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await refresh();
      setMessage("");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Refresh failed.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, [refresh]);

  useEffect(() => {
    void load();
    if (registrar) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 30000);
    window.addEventListener("focus", load);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [load, registrar]);

  const rows = (summary?.rows ?? []).filter(
    (row) =>
      (row.status === "paid") === history &&
      (!course || row.course === course) &&
      (!batch || String(row.batch) === batch) &&
      (!day || date(row.date) === day) &&
      row.name.toLowerCase().includes(query.trim().toLowerCase())
  );

  const payable = rows.filter((row) => row.status === "payable");
  const selection = payable.filter((row) => selected.includes(row.id));
  const total = selection.reduce((sum, row) => sum + row.amount, 0);

  async function settle() {
    if (
      lock.current ||
      !selection.length ||
      !window.confirm(
        "Mark " +
          selection.length +
          " bookings as paid?\nTotal Commission: " +
          money(total) +
          "\nOnly confirm if you have already paid Priya Mam. No funds will be transferred."
      )
    ) {
      return;
    }
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selection: selection.map(({ id, version }) => ({ id, version })),
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) {
        throw new Error(result?.error || "Check paid history before retrying.");
      }
      setSelected([]);
      setSummary(undefined);
      setMessage("Recorded " + money(result.total) + " for " + result.count + " bookings.");
      await Promise.all([refresh(), onSettled?.()]);
    } catch (e) {
      setSelected([]);
      setMessage(
        e instanceof Error
          ? e.message + " Refresh before retrying."
          : "Check paid history."
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const toggleRowSelection = (id: string) => {
    setSelected((ids) =>
      ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]
    );
  };

  return (
    <section
      aria-label={registrar ? "Priya Mam Commission" : "My Commission"}
      className="min-w-0 max-w-full space-y-4 rounded-xl border border-[#DCE3ED] bg-white p-4 text-sm text-[#111827] sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#12326B]">
            {registrar ? "Priya Mam Commission" : "My Commission"}
          </h2>
          <p className="mt-0.5 text-xs text-[#5B6472]">
            {history ? "Showing settled commission records" : "Showing outstanding and pending commissions"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={secondaryBtnClass}
            disabled={busy}
            onClick={load}
          >
            {busy ? "Loading…" : "Refresh"}
          </button>
          {registrar && (
            <button
              type="button"
              className={secondaryBtnClass}
              disabled={busy}
              onClick={() => {
                setHistory(!history);
                setSelected([]);
              }}
            >
              {history ? "View outstanding" : "View paid commission history"}
            </button>
          )}
        </div>
      </div>

      {message && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-[#DCE3ED] bg-[#EEF4FD] px-3.5 py-2.5 text-sm font-medium text-[#12326B]"
        >
          {message}
        </div>
      )}

      {summary && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Eligible online bookings", String(summary.eligible)],
              [
                registrar ? "Total commission paid" : "Commission rate",
                money(registrar ? summary.paid! : summary.rate),
              ],
              [
                registrar ? "Outstanding payable" : "My earnings · outstanding",
                money(summary.payable),
              ],
              ["Pending approval", money(summary.pending)],
            ].map(([label, value]) => (
              <div
                key={label}
                className="min-w-0 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3.5"
              >
                <p className="text-xs font-semibold text-[#5B6472]">{label}</p>
                <strong className="gh-num mt-1 block break-words text-lg font-bold text-[#12326B]">
                  {value}
                </strong>
              </div>
            ))}
          </div>

          {registrar && (
            <fieldset disabled={busy} className="min-w-0 space-y-3 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3.5">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-[#5B6472]">
                Filter commission records
              </legend>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="min-w-0">
                  <label htmlFor="comm-student" className="mb-1 block text-xs font-semibold text-[#5B6472]">
                    Student name
                  </label>
                  <input
                    id="comm-student"
                    className={fieldClass}
                    placeholder="Search student"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>

                <div className="min-w-0">
                  <label htmlFor="comm-course" className="mb-1 block text-xs font-semibold text-[#5B6472]">
                    Course
                  </label>
                  <select
                    id="comm-course"
                    className={fieldClass}
                    value={course}
                    onChange={(e) => setCourse(e.target.value)}
                  >
                    <option value="">All courses</option>
                    {Array.from(new Set(summary.rows.map((r) => r.course))).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label htmlFor="comm-batch" className="mb-1 block text-xs font-semibold text-[#5B6472]">
                    Batch
                  </label>
                  <input
                    id="comm-batch"
                    className={fieldClass}
                    placeholder="Batch number"
                    value={batch}
                    onChange={(e) => setBatch(e.target.value)}
                  />
                </div>

                <div className="min-w-0">
                  <label htmlFor="comm-date" className="mb-1 block text-xs font-semibold text-[#5B6472]">
                    Booking date (AD)
                  </label>
                  <input
                    id="comm-date"
                    className={fieldClass}
                    type="date"
                    value={day}
                    onChange={(e) => setDay(e.target.value)}
                  />
                </div>
              </div>

              {!history && (
                <div className="flex flex-col gap-2.5 border-t border-[#DCE3ED] pt-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className={secondaryBtnClass}
                      onClick={() => setSelected(payable.map((r) => r.id))}
                    >
                      Select all eligible ({payable.length})
                    </button>
                    <button
                      type="button"
                      className={secondaryBtnClass}
                      onClick={() => setSelected([])}
                    >
                      Clear selection
                    </button>
                    <span className="text-xs font-medium text-[#5B6472] tabular-nums">
                      {selection.length} of {payable.length} eligible selected ·{" "}
                      <strong className="text-[#111827]">{money(total)}</strong>
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={!selection.length}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#12326B] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0C2350] disabled:opacity-50"
                    onClick={settle}
                  >
                    Mark selected as paid · {money(total)}
                  </button>
                </div>
              )}
            </fieldset>
          )}

          {/* Mobile stacked cards (< 768px) — guarantees complete untruncated NPR figures at 360px */}
          <div className="space-y-3 md:hidden">
            {rows.map((row, i) => (
              <article
                key={row.id || i}
                className="rounded-xl border border-[#DCE3ED] bg-white p-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    {registrar && !history && (
                      <input
                        type="checkbox"
                        aria-label={`Select ${row.name}`}
                        disabled={busy || row.status !== "payable"}
                        checked={selected.includes(row.id)}
                        onChange={() => toggleRowSelection(row.id)}
                        className="mt-1 h-5 w-5 shrink-0 accent-[#12326B]"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold text-[#111827] break-words">
                        {i + 1}. {row.name}
                      </p>
                      <p className="mt-0.5 text-xs text-[#5B6472] break-words">
                        {row.course} · Batch {row.batch}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-2 py-0.5 text-xs font-semibold capitalize ${statusTone(row.status)}`}
                  >
                    {row.status}
                  </span>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-[#EEF4FD] pt-3 text-xs">
                  <div>
                    <dt className="text-[#5B6472]">Commission</dt>
                    <dd className="gh-num mt-0.5 text-sm font-bold text-[#111827]">
                      {money(row.amount)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#5B6472]">Booking date</dt>
                    <dd className="gh-num mt-0.5 font-medium text-[#111827]">
                      {date(row.date)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#5B6472]">Admission</dt>
                    <dd className="mt-0.5 font-medium text-[#111827]">
                      {row.status === "pending" ? "Pending approval" : "Approved"}
                    </dd>
                  </div>
                  {history && (
                    <div>
                      <dt className="text-[#5B6472]">Settlement</dt>
                      <dd className="mt-0.5 break-words font-medium text-[#111827]">
                        {row.paidAt ? date(row.paidAt) : "Date unknown"} · {row.actor} ·{" "}
                        {row.settlement}
                      </dd>
                    </div>
                  )}
                </dl>
              </article>
            ))}
          </div>

          {/* Desktop keyboard-scrollable table (>= 768px) */}
          <div
            tabIndex={0}
            role="region"
            aria-label="Commission table"
            className="gh-table-region hidden rounded-xl border border-[#DCE3ED] md:block"
          >
            <table className="w-full text-left text-xs [&_td]:px-3.5 [&_td]:py-3 [&_th]:px-3.5 [&_th]:py-3">
              <thead className="border-b border-[#DCE3ED] bg-[#F7F9FC] text-[11px] font-semibold uppercase tracking-wider text-[#5B6472]">
                <tr>
                  {registrar && !history && <th>Select</th>}
                  <th>S.N.</th>
                  <th>Student name</th>
                  <th>Course</th>
                  <th>Batch</th>
                  <th>Booking date</th>
                  <th>Admission</th>
                  <th className="text-right">Commission</th>
                  <th>Status</th>
                  {history && <th>Settlement</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF4FD]">
                {rows.map((row, i) => (
                  <tr key={row.id || i} className="hover:bg-[#F7F9FC]/70">
                    {registrar && !history && (
                      <td>
                        <input
                          type="checkbox"
                          aria-label={"Select " + row.name}
                          disabled={busy || row.status !== "payable"}
                          checked={selected.includes(row.id)}
                          onChange={() => toggleRowSelection(row.id)}
                          className="h-4 w-4 accent-[#12326B]"
                        />
                      </td>
                    )}
                    <td className="gh-num text-[#5B6472]">{i + 1}</td>
                    <td className="font-semibold text-[#111827]">{row.name}</td>
                    <td className="max-w-[260px] text-[#111827]">{row.course}</td>
                    <td className="gh-num text-[#111827]">{row.batch}</td>
                    <td className="gh-num whitespace-nowrap text-[#5B6472]">{date(row.date)}</td>
                    <td className="whitespace-nowrap">
                      {row.status === "pending" ? "Pending approval" : "Approved"}
                    </td>
                    <td className="gh-num whitespace-nowrap text-right font-bold text-[#111827]">
                      {money(row.amount)}
                    </td>
                    <td>
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${statusTone(row.status)}`}
                      >
                        {row.status}
                      </span>
                    </td>
                    {history && (
                      <td className="text-[#5B6472]">
                        {row.paidAt ? date(row.paidAt) : "Date unknown"} · {row.actor} ·{" "}
                        {row.settlement}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!rows.length && (
            <p className="rounded-lg border border-dashed border-[#DCE3ED] bg-[#F7F9FC] px-4 py-6 text-center text-sm text-[#5B6472]">
              No matching {history ? "paid" : "outstanding"} commissions.
            </p>
          )}
        </>
      )}
    </section>
  );
}
