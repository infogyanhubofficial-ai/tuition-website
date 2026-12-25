"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Pencil, Trash2 } from "lucide-react";
import {
  BS_MONTH_NAMES,
  WEEKDAY_SHORT,
  adYmdToBs,
  buildBsMonthGrid,
  classifyCalendarColorGroup,
  formatBsMonthTitle,
  getKathmanduTodayAdYmd,
  groupTransactionsByBsMonth,
  shiftBsMonth,
  type BsYearMonth,
  type CalendarTransactionLike,
} from "@/lib/bs-calendar-grid";

export interface CalendarTxItem extends CalendarTransactionLike {
  syllabus_id: number | null;
  batch_name: string | null;
  sub_type: string | null;
  description: string | null;
}

interface TransactionCalendarViewProps {
  /** Transactions already filtered by Type, Status, and Category filters (settled accounting only — untraced & outstanding are excluded in Calendar View). */
  transactions: CalendarTxItem[];
  initialMonth: BsYearMonth;
  syllabi: Array<{ id: number; name: string }>;
  categoryLabels: Record<string, string>;
  subTypeLabels: Record<string, string>;
  formatMoney: (n: number) => string;
  onEdit: (tx: any) => void;
  onDelete: (id: string) => void;
}

function formatExactCellAmount(n: number): string {
  return Math.round(n).toLocaleString("en-IN");
}

export default function TransactionCalendarView({
  transactions,
  initialMonth,
  syllabi,
  categoryLabels,
  subTypeLabels,
  formatMoney,
  onEdit,
  onDelete,
}: TransactionCalendarViewProps) {
  const todayAd = useMemo(() => getKathmanduTodayAdYmd(), []);
  const todayBs = useMemo(() => adYmdToBs(todayAd), [todayAd]);

  const [viewMonth, setViewMonth] = useState<BsYearMonth>(initialMonth);
  const [selectedDay, setSelectedDay] = useState<number | null>(() =>
    initialMonth.year === todayBs.year && initialMonth.month === todayBs.month
      ? todayBs.day
      : null
  );

  // Sync month when parent filter changes (e.g., Current BS Month -> Previous BS Month)
  useEffect(() => {
    setViewMonth(initialMonth);
    setSelectedDay(
      initialMonth.year === todayBs.year && initialMonth.month === todayBs.month
        ? todayBs.day
        : null
    );
  }, [initialMonth.year, initialMonth.month, todayBs.year, todayBs.month, todayBs.day]);

  const grid = useMemo(() => buildBsMonthGrid(viewMonth, todayAd), [viewMonth, todayAd]);
  const buckets = useMemo(
    () => groupTransactionsByBsMonth(transactions, viewMonth),
    [transactions, viewMonth]
  );

  const monthTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    let withdrawal = 0;
    let count = 0;
    for (const b of buckets.values()) {
      income += b.incomeTotal;
      expense += b.expenseTotal;
      withdrawal += b.withdrawalTotal;
      count += b.items.length;
    }
    return { income, expense, withdrawal, count };
  }, [buckets]);

  const selectedBucket = selectedDay !== null ? buckets.get(selectedDay) || null : null;

  const activeDayBuckets = useMemo(
    () => Array.from(buckets.values()).sort((a, b) => b.bsDay - a.bsDay),
    [buckets]
  );

  const goToday = () => {
    setViewMonth({ year: todayBs.year, month: todayBs.month });
    setSelectedDay(todayBs.day);
  };

  return (
    <div className="p-2.5 sm:p-4 space-y-3.5 min-w-0 max-w-full">
      {/* Month Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setViewMonth((m) => shiftBsMonth(m, -1));
              setSelectedDay(null);
            }}
            aria-label="Previous Nepali month"
            className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg border border-[#DCE5F7] bg-white text-[#1B3B8B] hover:bg-[#EEF3FC] transition-colors"
          >
            <ChevronLeft size={16} />
          </button>
          <div className="min-w-[130px] text-center">
            <h3 className="text-sm sm:text-base font-extrabold text-[#1B3B8B]">
              {formatBsMonthTitle(viewMonth)} BS
            </h3>
            <p className="text-[10px] font-medium text-[#5A6A85]">
              {monthTotals.count} settled transaction{monthTotals.count === 1 ? "" : "s"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setViewMonth((m) => shiftBsMonth(m, 1));
              setSelectedDay(null);
            }}
            aria-label="Next Nepali month"
            className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg border border-[#DCE5F7] bg-white text-[#1B3B8B] hover:bg-[#EEF3FC] transition-colors"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <button
          type="button"
          onClick={goToday}
          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#DCE5F7] bg-[#EEF3FC] text-xs font-bold text-[#1B3B8B] hover:bg-[#DCE5F7] transition-colors"
        >
          Today ({BS_MONTH_NAMES[todayBs.month]} {todayBs.day})
        </button>
      </div>

      {/* Color Legend — Income / Investment, Expense, Withdrawal only (untraced & outstanding excluded) */}
      <div
        aria-label="Calendar colour legend"
        className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-[#DCE5F7] bg-[#F8FAFF] px-3 py-2 text-[11px] font-semibold text-[#334155]"
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#1E8F6F] shrink-0" aria-hidden="true" />
          <span className="text-[#1E8F6F] font-bold">Income / Investment</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#B23B3B] shrink-0" aria-hidden="true" />
          <span className="text-[#B23B3B] font-bold">Expense</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB] shrink-0" aria-hidden="true" />
          <span className="text-[#2563EB] font-bold">Withdrawal</span>
        </span>
      </div>

      {/* 7-Column Nepali BS Calendar Grid with actual colour-coded amounts inside every cell */}
      <div className="w-full rounded-xl border border-[#DCE5F7] bg-white overflow-hidden">
        <div className="grid grid-cols-7 border-b border-[#DCE5F7] bg-[#EEF3FC]">
          {WEEKDAY_SHORT.map((dayName) => (
            <div
              key={dayName}
              className="py-2 text-center text-[10px] sm:text-xs font-extrabold uppercase tracking-wider text-[#1B3B8B]"
            >
              {dayName}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y divide-[#EBF0FA]">
          {Array.from({ length: grid.leadingEmpty }).map((_, idx) => (
            <div
              key={`empty-${idx}`}
              className="min-h-[68px] sm:min-h-[82px] bg-[#FAFBFD]"
              aria-hidden="true"
            />
          ))}

          {grid.days.map((cell) => {
            const bucket = buckets.get(cell.bsDay);
            const isSelected = selectedDay === cell.bsDay;
            const hasActivity = Boolean(bucket && bucket.items.length > 0);

            return (
              <button
                key={cell.adYmd}
                type="button"
                onClick={() => setSelectedDay(isSelected ? null : cell.bsDay)}
                aria-pressed={isSelected}
                aria-label={`${BS_MONTH_NAMES[cell.bsMonth]} ${cell.bsDay}, ${cell.bsYear} BS${
                  bucket ? `, ${bucket.items.length} transaction(s)` : ", no transactions"
                }`}
                className={`min-h-[68px] sm:min-h-[82px] min-w-0 p-1 sm:p-1.5 text-left flex flex-col justify-between transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1B3B8B] ${
                  isSelected
                    ? "bg-[#EEF3FC] ring-2 ring-inset ring-[#1B3B8B]"
                    : cell.isToday
                    ? "bg-[#FFF8F2]"
                    : hasActivity
                    ? "bg-white hover:bg-[#F5F8FF]"
                    : "bg-white hover:bg-[#FAFBFD]"
                }`}
              >
                <div className="flex items-center justify-between gap-0.5 w-full">
                  <span
                    className={`inline-flex items-center justify-center text-[11px] sm:text-xs font-bold leading-none ${
                      cell.isToday
                        ? "w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#F37021] text-white"
                        : isSelected
                        ? "text-[#1B3B8B]"
                        : "text-[#1E293B]"
                    }`}
                  >
                    {cell.bsDay}
                  </span>
                </div>

                {/* Actual colour-coded amounts directly inside the calendar cell */}
                {bucket && (
                  <div className="flex flex-col gap-0.5 w-full min-w-0 pt-1 font-mono text-[8.5px] sm:text-[10px] leading-[1.15] tracking-tight tabular-nums">
                    {bucket.incomeTotal > 0 && (
                      <span
                        title={`Income / Investment: +${formatMoney(bucket.incomeTotal)}`}
                        className="block truncate font-bold text-[#1E8F6F]"
                      >
                        +{formatExactCellAmount(bucket.incomeTotal)}
                      </span>
                    )}
                    {bucket.expenseTotal > 0 && (
                      <span
                        title={`Expense: -${formatMoney(bucket.expenseTotal)}`}
                        className="block truncate font-bold text-[#B23B3B]"
                      >
                        −{formatExactCellAmount(bucket.expenseTotal)}
                      </span>
                    )}
                    {bucket.withdrawalTotal > 0 && (
                      <span
                        title={`Withdrawal: -${formatMoney(bucket.withdrawalTotal)}`}
                        className="block truncate font-bold text-[#2563EB]"
                      >
                        −{formatExactCellAmount(bucket.withdrawalTotal)}
                      </span>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Transactions (or Month Activity Summary List underneath calendar) */}
      <div className="rounded-xl border border-[#DCE5F7] bg-[#F8FAFF] p-3 space-y-2.5">
        {selectedDay !== null ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-[#1B3B8B]">
                {BS_MONTH_NAMES[viewMonth.month]} {selectedDay}, {viewMonth.year} BS
                {selectedBucket
                  ? ` · ${selectedBucket.items.length} entr${selectedBucket.items.length === 1 ? "y" : "ies"}`
                  : " · No transactions"}
              </p>
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                className="text-[11px] font-bold text-[#5A6A85] hover:text-[#1B3B8B] underline"
              >
                Clear day
              </button>
            </div>

            {selectedBucket && selectedBucket.items.length > 0 ? (
              <div className="space-y-2">
                {selectedBucket.items.map((r) => {
                  const group = classifyCalendarColorGroup(r);
                  const isNegative = group === "expense" || group === "withdrawal";
                  const borderColor =
                    group === "withdrawal"
                      ? "border-l-[#2563EB] border-[#DCE5F7] bg-white"
                      : group === "expense"
                      ? "border-l-[#B23B3B] border-[#DCE5F7] bg-white"
                      : "border-l-[#1E8F6F] border-[#DCE5F7] bg-white";
                  const amountColor =
                    group === "withdrawal"
                      ? "text-[#2563EB]"
                      : group === "expense"
                      ? "text-[#B23B3B]"
                      : "text-[#1E8F6F]";
                  const courseName = r.syllabus_id
                    ? syllabi.find((s) => s.id === r.syllabus_id)?.name || `Course #${r.syllabus_id}`
                    : "";

                  return (
                    <div
                      key={r.id}
                      className={`border border-l-4 rounded-xl p-2.5 sm:p-3 flex items-center justify-between gap-2 ${borderColor}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="font-bold text-[#1E293B] text-xs sm:text-sm">
                            {categoryLabels[r.category] || r.category}
                          </span>
                          {r.sub_type && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#EEF3FC] text-[#1B3B8B]">
                              {subTypeLabels[r.sub_type] || r.sub_type}
                            </span>
                          )}
                        </div>
                        {(courseName || r.batch_name) && (
                          <p className="text-[11px] font-semibold text-[#5A6A85] truncate mt-0.5">
                            {courseName}
                            {r.batch_name ? ` (${r.batch_name})` : ""}
                          </p>
                        )}
                        {r.description && (
                          <p className="text-[11px] text-[#334155] truncate mt-0.5">
                            {r.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <span className={`font-mono font-bold text-xs sm:text-sm whitespace-nowrap ${amountColor}`}>
                          {isNegative ? "−" : "+"}
                          {formatMoney(r.amount)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onEdit(r)}
                          aria-label={`Edit ${categoryLabels[r.category] || r.category}`}
                          className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-[#5B6472] hover:bg-[#EEF4FD] hover:text-[#12326B] rounded-lg"
                          title="Edit entry"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(r.id)}
                          aria-label={`Delete ${categoryLabels[r.category] || r.category}`}
                          className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-[#991B1B] hover:bg-[#FEF2F2] rounded-lg"
                          title="Delete entry"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[#5A6A85] py-2">
                No settled transactions recorded on {BS_MONTH_NAMES[viewMonth.month]} {selectedDay}, {viewMonth.year} BS.
              </p>
            )}
          </>
        ) : (
          <>
            <p className="text-xs font-bold text-[#1B3B8B]">
              Tap any day to inspect transactions ({formatBsMonthTitle(viewMonth)} BS)
            </p>
            {activeDayBuckets.length === 0 ? (
              <p className="text-xs text-[#5A6A85]">
                No settled transactions in {formatBsMonthTitle(viewMonth)} BS for the active filters.
              </p>
            ) : (
              <div className="space-y-1.5">
                {activeDayBuckets.map((b) => (
                  <button
                    key={b.bsDay}
                    type="button"
                    onClick={() => setSelectedDay(b.bsDay)}
                    className="w-full text-left rounded-lg border border-[#DCE5F7] bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2 hover:bg-[#EEF3FC]/60 transition-colors"
                  >
                    <span className="text-xs font-bold text-[#1B3B8B] flex items-center gap-1.5">
                      <span>
                        {BS_MONTH_NAMES[viewMonth.month]} {b.bsDay}
                      </span>
                      <span className="text-[10px] font-medium text-[#5A6A85]">
                        ({b.items.length})
                      </span>
                    </span>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-bold">
                      {b.incomeTotal > 0 && (
                        <span className="text-[#1E8F6F]">+{formatMoney(b.incomeTotal)}</span>
                      )}
                      {b.expenseTotal > 0 && (
                        <span className="text-[#B23B3B]">−{formatMoney(b.expenseTotal)}</span>
                      )}
                      {b.withdrawalTotal > 0 && (
                        <span className="text-[#2563EB]">−{formatMoney(b.withdrawalTotal)}</span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
