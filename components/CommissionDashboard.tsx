"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Commission = {
  id: string;
  invoice?: string;
  version: string;
  name: string;
  course: string;
  batch: number;
  date: string;
  amount: number;
  status: "pending" | "payable" | "paid" | "excluded";
  rawEligibility?: "pending" | "approved" | "declined";
  confirmed?: boolean;
  notes?: string | null;
  paidAt?: string;
  settlement?: string;
  actor?: string;
  updatedAt?: string;
  updatedBy?: string;
  statusChangedAt?: string | null;
  statusChangedBy?: string | null;
  auditCount?: number;
};

type Summary = {
  rate: number;
  eligible: number;
  pending: number;
  payable: number;
  paid?: number;
  excluded?: number;
  totalRecords?: number;
  rows: Commission[];
};

type ViewFilter = "outstanding" | "paid" | "excluded" | "all";

const money = (value: number) => "Rs. " + value.toLocaleString("en-IN");
const date = (value: string) =>
  new Date(value).toLocaleDateString("en-CA", { timeZone: "Asia/Kathmandu" });
const dateTimeNpt = (value: string) =>
  new Date(value).toLocaleString("en-GB", {
    timeZone: "Asia/Kathmandu",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

const fieldClass =
  "min-h-[44px] w-full min-w-0 max-w-full rounded-lg border border-[#DCE3ED] bg-white px-3 py-2 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9] sm:text-sm";
const secondaryBtnClass =
  "inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#DCE3ED] bg-white px-3.5 py-2 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F7F9FC] disabled:opacity-50";

function statusTone(status: Commission["status"]) {
  if (status === "paid") return "border-[#BBF7D0] bg-[#DCFCE7] text-[#166534]";
  if (status === "payable") return "border-[#BFDBFE] bg-[#EEF4FD] text-[#12326B]";
  if (status === "excluded") return "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]";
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
  const [viewFilter, setViewFilter] = useState<ViewFilter>("outstanding");
  const [query, setQuery] = useState("");
  const [course, setCourse] = useState("");
  const [batch, setBatch] = useState("");
  const [day, setDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error">("info");
  const lock = useRef(false);

  // Admin Update Details modal state (registrar mode only — Priya Mam cannot edit)
  const [editingRow, setEditingRow] = useState<Commission | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editStatus, setEditStatus] = useState<Commission["status"]>("pending");
  const [editNotes, setEditNotes] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Admin delete confirmation modal state (commission-only soft delete)
  const [deletingRow, setDeletingRow] = useState<Commission | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [savingDelete, setSavingDelete] = useState(false);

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
      setMessageTone("info");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Refresh failed.");
      setMessageTone("error");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, [refresh]);

  const lastLoadAt = useRef(0);

  useEffect(() => {
    lastLoadAt.current = Date.now();
    void load();
    if (registrar) return;
    // Poll every 2 minutes while visible (reduced from 30s) and throttle focus refreshes to >= 30s
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        lastLoadAt.current = Date.now();
        void load();
      }
    }, 120000);
    const onFocus = () => {
      if (document.hidden) return;
      if (Date.now() - lastLoadAt.current < 30000) return;
      lastLoadAt.current = Date.now();
      void load();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [load, registrar]);

  const allRows = summary?.rows ?? [];
  const counts = {
    all: allRows.length,
    outstanding: allRows.filter((r) => r.status === "pending" || r.status === "payable").length,
    paid: allRows.filter((r) => r.status === "paid").length,
    excluded: allRows.filter((r) => r.status === "excluded").length,
  };

  const rows = allRows.filter((row) => {
    const matchesView = !registrar
      ? row.status === "pending" || row.status === "payable"
      : viewFilter === "all"
      ? true
      : viewFilter === "outstanding"
      ? row.status === "pending" || row.status === "payable"
      : viewFilter === "paid"
      ? row.status === "paid"
      : row.status === "excluded";

    return (
      matchesView &&
      (!course || row.course === course) &&
      (!batch || String(row.batch) === batch) &&
      (!day || date(row.date) === day) &&
      (row.name.toLowerCase().includes(query.trim().toLowerCase()) ||
        (row.notes || "").toLowerCase().includes(query.trim().toLowerCase()))
    );
  });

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
    setMessageTone("info");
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
      setMessageTone("info");
      await Promise.all([refresh(), onSettled?.()]);
    } catch (e) {
      setSelected([]);
      setMessage(
        e instanceof Error
          ? e.message + " Refresh before retrying."
          : "Check paid history."
      );
      setMessageTone("error");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function openEditModal(row: Commission) {
    setEditingRow(row);
    setEditAmount(String(row.amount));
    setEditStatus(row.status);
    setEditNotes(row.notes ?? "");
  }

  async function saveCommissionEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRow || savingEdit) return;
    const parsedAmount = Number(editAmount);
    if (!Number.isInteger(parsedAmount) || parsedAmount < 0 || parsedAmount > 1000000) {
      setMessage("Commission amount must be a whole number between NPR 0 and NPR 1,000,000.");
      setMessageTone("error");
      return;
    }
    setSavingEdit(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingRow.id,
          amount: parsedAmount,
          status: editStatus,
          notes: editNotes,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        throw new Error(result?.error || "Failed to update commission record.");
      }
      setEditingRow(null);
      setMessage(
        `Updated Priya Mam commission for ${editingRow.name} (Status: ${result.status ?? editStatus}).`
      );
      setMessageTone("info");
      await Promise.all([refresh(), onSettled?.()]);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed to update commission record.");
      setMessageTone("error");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteNote(row: Commission) {
    if (busy || !row.notes) return;
    if (
      !window.confirm(
        `Delete the commission note for ${row.name}?\n\nOnly the commission note will be deleted. The student admission, order, payment, and accounting records will NOT be changed.`
      )
    ) {
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, clearNotes: true }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        throw new Error(result?.error || "Failed to delete commission note.");
      }
      setMessage(`Deleted commission note for ${row.name}.`);
      setMessageTone("info");
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed to delete commission note.");
      setMessageTone("error");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeleteCommission() {
    if (!deletingRow || savingDelete) return;
    setSavingDelete(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: deletingRow.id,
          reason: deleteReason.trim() || "Removed by Registrar in CRM",
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        throw new Error(result?.error || "Failed to delete commission record.");
      }
      const deletedName = deletingRow.name;
      setDeletingRow(null);
      setDeleteReason("");
      setMessage(
        `Removed Priya Mam commission record for ${deletedName}. Student admission, order, payment, and accounting records remain untouched.`
      );
      setMessageTone("info");
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed to delete commission record.");
      setMessageTone("error");
    } finally {
      setSavingDelete(false);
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
            {registrar
              ? "Full administrative management of Priya Mam's commission records & notes (isolated from student admissions, payments & accounting)"
              : "Showing outstanding and pending commissions"}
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
        </div>
      </div>

      {registrar && (
        <div
          role="tablist"
          aria-label="Commission record status filter"
          className="flex flex-wrap gap-2"
        >
          {(
            [
              { id: "all", label: `All Records (${counts.all})` },
              { id: "outstanding", label: `Outstanding (${counts.outstanding})` },
              { id: "paid", label: `Paid History (${counts.paid})` },
              { id: "excluded", label: `Declined / Excluded (${counts.excluded})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={viewFilter === tab.id}
              onClick={() => {
                setViewFilter(tab.id);
                setSelected([]);
              }}
              className={`min-h-[40px] rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                viewFilter === tab.id
                  ? "border-[#12326B] bg-[#12326B] text-white"
                  : "border-[#DCE3ED] bg-white text-[#5B6472] hover:bg-[#EEF4FD] hover:text-[#12326B]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      <div
        role="status"
        aria-live="polite"
        className={
          message
            ? messageTone === "error"
              ? "rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm font-medium text-[#991B1B]"
              : "rounded-lg border border-[#DCE3ED] bg-[#EEF4FD] px-3.5 py-2.5 text-sm font-medium text-[#12326B]"
            : "sr-only"
        }
      >
        {message || ""}
      </div>

      {summary && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Eligible online bookings", String(summary.eligible)],
              [
                registrar ? "Total commission paid" : "Commission rate",
                money(registrar ? summary.paid ?? 0 : summary.rate),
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
                    Student or note
                  </label>
                  <input
                    id="comm-student"
                    className={fieldClass}
                    placeholder="Search student or note"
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

              {(viewFilter === "outstanding" || viewFilter === "all") && payable.length > 0 && (
                <div className="flex flex-col gap-2.5 border-t border-[#DCE3ED] pt-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className={secondaryBtnClass}
                      onClick={() => setSelected(payable.map((r) => r.id))}
                    >
                      Select all payable ({payable.length})
                    </button>
                    <button
                      type="button"
                      className={secondaryBtnClass}
                      onClick={() => setSelected([])}
                    >
                      Clear selection
                    </button>
                    <span className="text-xs font-medium text-[#5B6472] tabular-nums">
                      {selection.length} of {payable.length} payable selected ·{" "}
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

          {/* Mobile stacked cards (< 768px) */}
          <div className="space-y-3 md:hidden">
            {rows.map((row, i) => (
              <article
                key={row.id || i}
                className="rounded-xl border border-[#DCE3ED] bg-white p-3.5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    {registrar && (viewFilter === "outstanding" || viewFilter === "all") && (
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
                        {row.course} · Batch {row.batch ?? "—"}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`rounded-md border px-2 py-0.5 text-xs font-semibold capitalize ${statusTone(row.status)}`}
                    >
                      {row.status}
                    </span>
                    {registrar && typeof row.confirmed === "boolean" && (
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          row.confirmed
                            ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]"
                            : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]"
                        }`}
                      >
                        {row.confirmed ? "Confirmed" : "Unconfirmed"}
                      </span>
                    )}
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-2 border-t border-[#EEF4FD] pt-3 text-xs">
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
                  {registrar && (
                    <div className="col-span-2">
                      <dt className="text-[#5B6472]">Commission notes</dt>
                      <dd className="mt-0.5 whitespace-pre-wrap break-words font-medium text-[#111827]">
                        {row.notes || <span className="text-[#94A3B8]">No notes</span>}
                      </dd>
                    </div>
                  )}
                  {row.status === "paid" && (
                    <div className="col-span-2">
                      <dt className="text-[#5B6472]">Settlement</dt>
                      <dd className="mt-0.5 break-words font-medium text-[#111827]">
                        {row.paidAt ? date(row.paidAt) : "Date unknown"} · {row.actor || "Registrar"}
                      </dd>
                    </div>
                  )}
                  {registrar && row.statusChangedAt && (
                    <div className="col-span-2">
                      <dt className="text-[#5B6472]">Status changed</dt>
                      <dd className="mt-0.5 text-[11px] font-medium text-[#5B6472]">
                        {row.statusChangedBy || "Registrar"} · {dateTimeNpt(row.statusChangedAt)}
                      </dd>
                    </div>
                  )}
                </dl>

                {registrar && (
                  <div className="flex flex-wrap gap-2 border-t border-[#EEF4FD] pt-2.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openEditModal(row)}
                      className="min-h-[40px] flex-1 rounded-lg border border-[#BFDBFE] bg-[#EEF4FD] px-3 py-1.5 text-xs font-bold text-[#12326B] hover:bg-[#DBEAFE]"
                    >
                      Update Details
                    </button>
                    {row.notes && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteNote(row)}
                        className="min-h-[40px] rounded-lg border border-[#FED7AA] bg-[#FFF7ED] px-3 py-1.5 text-xs font-bold text-[#9A3412] hover:bg-[#FFEDD5]"
                      >
                        Delete Note
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setDeletingRow(row);
                        setDeleteReason("");
                      }}
                      className="min-h-[40px] rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 text-xs font-bold text-[#991B1B] hover:bg-[#FEE2E2]"
                    >
                      Delete
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>

          {/* Desktop keyboard-scrollable table (>= 768px) */}
          <div
            tabIndex={0}
            role="region"
            aria-label="Commission table"
            className="gh-table-region hidden rounded-xl border border-[#DCE3ED] md:block overflow-x-auto"
          >
            <table className="w-full min-w-[920px] text-left text-xs [&_td]:px-3.5 [&_td]:py-3 [&_th]:px-3.5 [&_th]:py-3">
              <thead className="border-b border-[#DCE3ED] bg-[#F7F9FC] text-[11px] font-semibold uppercase tracking-wider text-[#5B6472]">
                <tr>
                  {registrar && (viewFilter === "outstanding" || viewFilter === "all") && <th>Select</th>}
                  <th>S.N.</th>
                  <th>Student</th>
                  <th>Course &amp; Batch</th>
                  <th>Booked</th>
                  {registrar && <th>Admission</th>}
                  <th className="text-right">Commission</th>
                  <th>Status</th>
                  {registrar && <th>Commission Notes</th>}
                  {registrar && <th className="text-right">Manage</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF4FD]">
                {rows.map((row, i) => (
                  <tr key={row.id || i} className="hover:bg-[#F7F9FC]/70 align-top">
                    {registrar && (viewFilter === "outstanding" || viewFilter === "all") && (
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
                    <td className="max-w-[220px] text-[#111827]">
                      <div className="font-medium break-words">{row.course}</div>
                      <div className="text-[11px] text-[#5B6472]">Batch {row.batch ?? "—"}</div>
                    </td>
                    <td className="gh-num whitespace-nowrap text-[#5B6472]">{date(row.date)}</td>
                    {registrar && (
                      <td className="whitespace-nowrap">
                        <span
                          className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-semibold ${
                            row.confirmed
                              ? "border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]"
                              : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]"
                          }`}
                        >
                          {row.confirmed ? "Confirmed" : "Unconfirmed"}
                        </span>
                      </td>
                    )}
                    <td className="gh-num whitespace-nowrap text-right font-bold text-[#111827]">
                      {money(row.amount)}
                    </td>
                    <td>
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${statusTone(row.status)}`}
                      >
                        {row.status}
                      </span>
                      {row.status === "paid" && row.paidAt && (
                        <div className="mt-1 text-[10px] text-[#5B6472] whitespace-nowrap">
                          {date(row.paidAt)} · {row.actor || "Registrar"}
                        </div>
                      )}
                      {registrar && row.statusChangedAt && (
                        <div className="mt-0.5 text-[10px] text-[#5B6472] whitespace-nowrap">
                          Changed by {row.statusChangedBy || "Registrar"} · {dateTimeNpt(row.statusChangedAt)}
                        </div>
                      )}
                    </td>
                    {registrar && (
                      <td className="max-w-[220px] text-[#334155]">
                        {row.notes ? (
                          <div className="space-y-1">
                            <p className="whitespace-pre-wrap break-words text-xs leading-snug">
                              {row.notes}
                            </p>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteNote(row)}
                              className="text-[11px] font-semibold text-[#9A3412] underline hover:text-[#7C2D12]"
                            >
                              Delete note
                            </button>
                          </div>
                        ) : (
                          <span className="text-[#94A3B8]">—</span>
                        )}
                      </td>
                    )}
                    {registrar && (
                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openEditModal(row)}
                            className="rounded-lg border border-[#BFDBFE] bg-[#EEF4FD] px-2.5 py-1.5 text-xs font-bold text-[#12326B] hover:bg-[#DBEAFE]"
                          >
                            Update Details
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setDeletingRow(row);
                              setDeleteReason("");
                            }}
                            className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 text-xs font-bold text-[#991B1B] hover:bg-[#FEE2E2]"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!rows.length && (
            <p className="rounded-lg border border-dashed border-[#DCE3ED] bg-[#F7F9FC] px-4 py-6 text-center text-sm text-[#5B6472]">
              No matching commission records for this filter.
            </p>
          )}
        </>
      )}

      {/* Admin Edit Commission & Notes Modal */}
      {registrar && editingRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12326B]/45 p-3 backdrop-blur-xs"
          onClick={() => !savingEdit && setEditingRow(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-commission-title"
            className="w-full max-w-lg rounded-2xl border border-[#DCE5F7] bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#12326B] px-5 py-4 text-white border-b-4 border-[#F26B1D]">
              <h3 id="edit-commission-title" className="text-base font-bold">
                Update Details · Priya Mam Commission
              </h3>
              <p className="mt-0.5 text-xs text-blue-100">
                {editingRow.name} · {editingRow.course} (Batch {editingRow.batch ?? "—"}) ·{" "}
                {editingRow.confirmed ? "Confirmed admission" : "Unconfirmed admission"}
              </p>
            </div>
            <form onSubmit={saveCommissionEdit} className="space-y-4 p-5">
              <p className="rounded-lg border border-[#BFDBFE] bg-[#EEF4FD] px-3 py-2 text-xs text-[#12326B]">
                Changes apply strictly to Priya Mam&apos;s commission record and notes (does not alter student admissions, payments, or manual accounting entries). Every change records who changed it and when.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-comm-status" className="mb-1 block text-xs font-bold text-[#334155]">
                    Status
                  </label>
                  <select
                    id="edit-comm-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as Commission["status"])}
                    className={fieldClass}
                  >
                    <option value="pending">Pending</option>
                    <option value="payable">Payable</option>
                    <option value="paid">Paid</option>
                    <option value="excluded">Excluded</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-comm-amount" className="mb-1 block text-xs font-bold text-[#334155]">
                    Commission Amount (NPR)
                  </label>
                  <input
                    id="edit-comm-amount"
                    type="number"
                    min={0}
                    max={1000000}
                    step={1}
                    required
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className={fieldClass}
                  />
                </div>
              </div>

              {editingRow.statusChangedAt && (
                <p className="text-[11px] font-medium text-[#5B6472]">
                  Last status change: <strong>{editingRow.statusChangedBy || "Registrar"}</strong> ·{" "}
                  {dateTimeNpt(editingRow.statusChangedAt)}
                </p>
              )}

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="edit-comm-notes" className="text-xs font-bold text-[#334155]">
                    Commission Notes
                  </label>
                  {editNotes.trim() && (
                    <button
                      type="button"
                      onClick={() => setEditNotes("")}
                      className="text-xs font-semibold text-[#9A3412] underline"
                    >
                      Clear note
                    </button>
                  )}
                </div>
                <textarea
                  id="edit-comm-notes"
                  rows={3}
                  maxLength={4000}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Add or edit commission notes (optional)..."
                  className="w-full rounded-lg border border-[#DCE3ED] bg-white p-3 text-sm text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#EEF2F7]">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditingRow(null)}
                  className={secondaryBtnClass}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#12326B] px-5 py-2 text-sm font-bold text-white hover:bg-[#0C2350] disabled:opacity-50"
                >
                  {savingEdit ? "Saving…" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Delete Commission Confirmation Modal */}
      {registrar && deletingRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12326B]/45 p-3 backdrop-blur-xs"
          onClick={() => !savingDelete && setDeletingRow(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-commission-title"
            className="w-full max-w-md rounded-2xl border border-[#FECACA] bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#991B1B] px-5 py-4 text-white">
              <h3 id="delete-commission-title" className="text-base font-bold">
                Delete Priya Mam Commission Record?
              </h3>
              <p className="mt-0.5 text-xs text-red-100">
                {deletingRow.name} · {deletingRow.course} · {money(deletingRow.amount)}
              </p>
            </div>
            <div className="space-y-4 p-5">
              <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-xs text-[#166534]">
                <strong>Data separation guarantee:</strong> This removes ONLY Priya Mam&apos;s commission record and its commission notes. The student&apos;s admission, order, payment history, and accounting ledger entries will <strong>NOT</strong> be modified or deleted.
              </div>
              <div>
                <label htmlFor="delete-comm-reason" className="mb-1 block text-xs font-bold text-[#334155]">
                  Reason (optional, saved to audit log)
                </label>
                <input
                  id="delete-comm-reason"
                  type="text"
                  maxLength={500}
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="e.g., Duplicate attribution or not eligible"
                  className={fieldClass}
                />
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#EEF2F7]">
                <button
                  type="button"
                  disabled={savingDelete}
                  onClick={() => setDeletingRow(null)}
                  className={secondaryBtnClass}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingDelete}
                  onClick={() => void confirmDeleteCommission()}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#B91C1C] px-4 py-2 text-sm font-bold text-white hover:bg-[#991B1B] disabled:opacity-50"
                >
                  {savingDelete ? "Deleting…" : "Delete Commission Only"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
