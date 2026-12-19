"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FileText } from "lucide-react";
import WorkflowDialog from "@/components/ui/WorkflowDialog";
import { createClient } from "@/lib/command-client";
import { csvLine } from "@/lib/crm-numbers";
import { bsDate, nepalDay } from "@/lib/nepal-schedule";
import {
  aging,
  emptyFilters,
  focusOptions,
  report,
  titles,
  type ReportId,
  type Entry,
  type Sale,
  type Purchase,
  type View,
} from "@/lib/manual-reports";

const field =
  "block w-full min-w-0 mt-1 rounded-lg border border-[#DCE3ED] bg-white px-2 py-2 text-sm font-medium text-[#12326B]";
const button =
  "flex items-center justify-center gap-2 rounded-lg border border-[#DCE3ED] bg-white px-3 py-2 text-xs font-bold text-[#12326B] hover:bg-blue-50 disabled:opacity-50";
const detailHeaders = [
  "Date",
  "Category",
  "Reference",
  "Subtype",
  "Status",
  "Amount",
];
function month(day: string) {
  const bs = bsDate(day);
  return bs.month + " " + bs.year;
}

async function readVat() {
  const db = createClient();
  async function rows<T>(table: string, fields: string) {
    const data: T[] = [];
    for (let i = 0; ; i += 500) {
      let query = db.from(table).select(fields);
      if (table === "vat_bills") query = query.is("cancelled_at", null).or("payment_status.neq.cancelled,payment_status.is.null");
      const page = await query.order("id").range(i, i + 499);
      if (page.error) throw Error("The VAT register could not be loaded.");
      data.push(...(page.data as unknown as T[]));
      if (page.data.length < 500) return data;
    }
  }
  const [sales, purchases] = await Promise.all([
    rows<Sale>(
      "vat_bills",
      "bill_no,date,payment_status,grand_total,verified_paid_amount,unverified_payment_amount,taxable_amount,vat_paid",
    ),
    rows<Purchase>(
      "outgoing_vat_bills",
      "date,total_amount,vat_amount,vat_paid",
    ),
  ]);
  return { sales, purchases };
}

async function saveReport(
  pdf: boolean,
  id: ReportId,
  view: View,
  scope: string,
) {
  const name = "GyanHub-" + id + "-" + nepalDay();
  const meta = [
    ["GyanHub", titles[id], "NPR"],
    [scope],
    ...Object.entries(view.metrics),
    [view.note],
  ];
  const sections = [
    [view.columns, ...view.rows],
    ...(view.detail?.length ? [[detailHeaders, ...view.detail]] : []),
  ];
  if (!pdf) {
    const data = [...meta, ...sections.flatMap((s) => [[], ...s])]
      .map((row) => row.map((cell) =>
        /^-?\d{1,3}(,\d{3})*(\.\d+)?%?$/.test(cell)
          ? cell.replaceAll(",", "")
          : csvLine([cell]).trimEnd()
      ).join(",") + "\r\n")
      .join("");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(["\ufeff", data], { type: "text/csv;charset=utf-8" }),
    );
    a.download = name + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return;
  }
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a3" });
  const width = doc.internal.pageSize.getWidth() - 72;
  let y = 38;
  doc
    .setFontSize(18)
    .setTextColor("#12326B")
    .text("GyanHub  /  " + titles[id] + "  (NPR)", 36, y);
  y += 28;
  doc.setFontSize(11);
  for (const line of meta.slice(1)) {
    const lines = doc.splitTextToSize(line.join("   "), width);
    doc.text(lines, 36, y);
    y += lines.length * 14 + 4;
  }
  for (const [head, ...rows] of sections) {
    const w = width / head.length;
    const render = (row: string[], header = false) => {
      doc.setFontSize(10);
      const cells = row.map((v) =>
        doc.splitTextToSize(v.replaceAll("Δ", "Change"), w - 10),
      );
      const h = Math.max(1, ...cells.map((c) => c.length)) * 12 + 10;
      if (y + h > 805) {
        doc.addPage();
        y = 36;
        if (!header) render(head, true);
      }
      doc
        .setFillColor(header ? "#12326B" : "#F4F7FB")
        .rect(36, y, width, h - 1, "F");
      doc.setTextColor(header ? "#FFFFFF" : "#12326B");
      cells.forEach((c, i) => doc.text(c, 41 + i * w, y + 14));
      y += h;
    };
    y += 16;
    render(head, true);
    rows.forEach((r) => render(r));
  }
  doc.save(name + ".pdf");
}

function Grid({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div
      tabIndex={0}
      className="max-h-80 overflow-auto rounded-xl border border-slate-200"
    >
      <table className="w-full whitespace-nowrap text-right text-xs tabular-nums">
        <thead className="sticky top-0 bg-[#EDF3FB] text-[#12326B]">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="px-3 py-3 first:text-left">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={i}
              className="border-t border-slate-100 even:bg-slate-50 hover:bg-orange-50"
            >
              {row.map((v, j) => (
                <td
                  key={j}
                  className="px-3 py-2.5 first:text-left first:font-semibold"
                >
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Plot({ view, line }: { view: View; line: boolean }) {
  const data = view.series;
  if (!data.length) return null;
  const max = Math.max(1, ...data.map(([, v]) => Math.abs(v)));
  const minY = Math.min(0, ...data.map(([, v]) => v)),
    maxY = Math.max(0, ...data.map(([, v]) => v));
  const y = (v: number) => 94 - (88 * (v - minY)) / Math.max(maxY - minY, 1);
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <h3 className="mb-2 text-xs font-bold text-[#12326B]">
        {view.plot}
        {!line && data.length > 6 ? " · first 6" : ""}
      </h3>
      {line ? (
        <>
          <svg
            role="img"
            aria-label={view.plot}
            viewBox="0 0 800 100"
            preserveAspectRatio="none"
            className="h-24 w-full"
          >
            <line
              x1="0"
              x2="800"
              y1={y(0)}
              y2={y(0)}
              stroke="#94a3b8"
              strokeDasharray="5 4"
            />
            <polyline
              points={data
                .map(([, v], i) =>
                  [(i * 800) / Math.max(1, data.length - 1), y(v)].join(","),
                )
                .join(" ")}
              stroke="#2451a8"
              strokeWidth="2.5"
              fill="none"
            />
            {data.length === 1 && (
              <circle cx="4" cy={y(data[0][1])} r="4" fill="#2451a8" />
            )}
          </svg>
          <div className="flex justify-between text-xs text-slate-500">
            <span>{data[0][0]}</span>
            <span>{data[data.length - 1][0]}</span>
          </div>
        </>
      ) : (
        data.slice(0, 6).map(([name, value], i) => (
          <div
            key={i}
            className="grid grid-cols-[32%_1fr_auto] items-center gap-3 py-0.5 text-xs"
          >
            <span className="truncate" title={name}>
              {name}
            </span>
            <div className="rounded-full bg-slate-100">
              <div
                className={
                  "h-2 rounded-full " +
                  (value < 0 ? "bg-orange-600" : "bg-blue-700")
                }
                style={{ width: (100 * Math.abs(value)) / max + "%" }}
              />
            </div>
            <span className="min-w-16 text-right font-semibold tabular-nums">
              {value.toLocaleString("en-US", { maximumFractionDigits: 2 })}
            </span>
          </div>
        ))
      )}
    </div>
  );
}

export default function ManualReports({
  ledger,
  courses,
  close,
}: {
  ledger: Entry[];
  courses: { id: number; name: string }[];
  close: () => void;
}) {
  const [id, choose] = useState<ReportId>("04");
  const [f, set] = useState(emptyFilters);
  const [register, setRegister] =
    useState<Awaited<ReturnType<typeof readVat>>>();
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const vat = id === "15" || id === "16";
  const refs = ["07", "11", "12", "13"].includes(id);
  const today = nepalDay();
  useEffect(() => {
    if (!vat || register) return;
    let live = true;
    readVat()
      .then((data) => {
        if (live) setRegister(data);
      })
      .catch(() => {
        if (live) fail("VAT records unavailable. Close and reopen to retry.");
      });
    return () => {
      live = false;
    };
  }, [vat, register, id]);
  const view = useMemo(
    () =>
      report(
        id,
        ledger,
        courses,
        f,
        today,
        month,
        register?.sales,
        register?.purchases,
      ),
    [id, ledger, courses, f, today, register],
  );
  const dates = useMemo(() => {
    const values = vat
      ? [
          ...(register?.sales ?? []),
          ...(id === "16" ? (register?.purchases ?? []) : []),
        ].map((b) => b.date)
      : ledger.map((r) => r.transaction_date);
    const periods = new Map<string, { from: string; until: string }>();
    for (const day of values.sort()) {
      const key = month(day);
      periods.set(key, { from: periods.get(key)?.from ?? day, until: day });
    }
    return [...periods].reverse();
  }, [ledger, vat, register, id]);
  const badDates = !!(f.until && f.from > f.until);
  const pending = vat && !register;
  const save = async (pdf: boolean) => {
    setBusy(true);
    try {
      await saveReport(
        pdf,
        id,
        view,
        Object.values(f)
          .map((v) => v || "All")
          .join(" / ") + " · dates, course ID, reference, focus, subtype",
      );
    } catch {
      fail("Export failed. Please retry.");
    } finally {
      setBusy(false);
    }
  };
  const options = (list: string[]) =>
    list.map((v) => (
      <option value={v} key={v}>
        {v.replaceAll("_", " ")}
      </option>
    ));
  return (
    <WorkflowDialog wide close={close} title="Accounting reports">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="min-w-0 flex-1 basis-80 font-semibold text-[#12326B]">
          {vat ? "VAT registers" : "Manual ledger"} · NPR
          <select
            aria-label="Accounting report"
            className={field + " font-bold"}
            value={id}
            onChange={(e) => {
              choose(e.target.value as ReportId);
              set({ ...emptyFilters, from: f.from, until: f.until });
              fail("");
            }}
          >
            {Object.entries(titles)
              .sort()
              .map(([code, label]) => (
                <option key={code} value={code}>
                  {code} · {label}
                </option>
              ))}
          </select>
        </label>
        <div className="flex gap-2">
          <button
            className={button}
            disabled={pending || badDates || busy}
            onClick={() => save(false)}
          >
            <Download size={14} /> CSV
          </button>
          <button
            className={button}
            disabled={pending || badDates || busy}
            onClick={() => save(true)}
          >
            <FileText size={14} /> PDF
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 items-end gap-2 text-xs font-semibold text-slate-600 sm:grid-cols-4 lg:grid-cols-6">
        <label>
          BS month
          <select
            className={field}
            value={
              dates.find(
                ([, v]) => v.from === f.from && v.until === f.until,
              )?.[0] ?? ""
            }
            onChange={(e) =>
              set({
                ...f,
                ...(dates.find(([k]) => k === e.target.value)?.[1] ?? {
                  from: "",
                  until: "",
                }),
              })
            }
          >
            <option value="">
              {f.from || f.until ? "Custom" : "All dates"}
            </option>
            {options(dates.map(([k]) => k))}
          </select>
        </label>
        {(["from", "until"] as const).map((key) => (
          <label key={key}>
            {key === "from" ? "From" : "Through"} · AD
            <input
              type="date"
              value={f[key]}
              onChange={(e) => set({ ...f, [key]: e.target.value })}
              className={field}
            />
          </label>
        ))}
        {refs && id !== "11" && (
          <label>
            Course
            <select
              className={field}
              value={f.course}
              onChange={(e) => set({ ...f, course: e.target.value })}
            >
              <option value="">All courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {refs && (
          <label>
            Reference
            <select
              className={field}
              value={f.reference}
              onChange={(e) => set({ ...f, reference: e.target.value })}
            >
              <option value="">All references</option>
              {options(
                [
                  ...new Set(
                    ledger
                      .map((r) => r.batch_name)
                      .filter((v): v is string => !!v),
                  ),
                ].sort(),
              )}
            </select>
          </label>
        )}
        {!!focusOptions[id].length && (
          <label>
            {id === "07" ? "Tutor status" : "Focus"}
            <select
              className={field}
              value={f.focus}
              onChange={(e) => set({ ...f, focus: e.target.value })}
            >
              <option value="">All</option>
              {options(focusOptions[id])}
            </select>
          </label>
        )}
        {["08", "11", "15"].includes(id) && (
          <label>
            {id === "15" ? "Age in days" : id === "11" ? "Mode" : "Subtype"}
            <select
              className={field}
              value={f.subtype}
              onChange={(e) => set({ ...f, subtype: e.target.value })}
            >
              <option value="">All</option>
              {options(
                id === "15"
                  ? aging
                  : [
                      ...new Set(
                        ledger
                          .filter((r) =>
                            id === "11"
                              ? r.category === "COURSE_INCOME"
                              : [
                                  "RENT",
                                  "SALARY",
                                  "OFFICE_EXPENSE",
                                  "MISCELLANEOUS",
                                ].includes(r.category),
                          )
                          .map((r) => r.sub_type)
                          .filter((s): s is string => !!s),
                      ),
                    ],
              )}
            </select>
          </label>
        )}
        {Object.values(f).some(Boolean) && (
          <button className={button} onClick={() => set(emptyFilters)}>
            Clear filters
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      {badDates ? (
        <p role="alert">Check the date range.</p>
      ) : pending ? (
        !error && <p>Loading VAT records…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {Object.entries(view.metrics).map(([key, value], i) => (
              <div
                key={key}
                className={
                  "rounded-xl border px-3 py-3 " +
                  (i === 0
                    ? "border-[#12326B] bg-[#12326B] text-white"
                    : "border-blue-100 bg-blue-50/60 text-[#12326B]")
                }
              >
                <div className="text-xs font-semibold">{key}</div>
                <div className="mt-1 break-words text-lg font-bold tabular-nums md:text-xl">
                  {value}
                </div>
              </div>
            ))}
          </div>
          <p className="border-l-2 border-[#F37021] pl-3 text-xs leading-5 text-slate-600">
            {view.note}
          </p>
          {view.rows.length ? (
            <>
              <Plot view={view} line={id === "04"} />
              <Grid head={view.columns} rows={view.rows} />
            </>
          ) : (
            <p>No entries in this selection.</p>
          )}
          {!!view.detail?.length && (
            <details>
              <summary className="cursor-pointer py-2 text-sm font-bold text-[#12326B]">
                Entry detail ({view.detail.length})
              </summary>
              <Grid head={detailHeaders} rows={view.detail} />
            </details>
          )}
        </>
      )}
    </WorkflowDialog>
  );
}
