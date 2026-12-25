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
  /** Transactions already filtered by Type, Status, Category, and Untraced filters (across dates so Prev/Next month browsing works). */
  transactions: CalendarTxItem[];
  initialMonth: BsYearMonth;
  syllabi: Array<{ id: number; name: string }>;
  categoryLabels: Record<string, string>;
  subTypeLabels: Record<string, string>;
  formatMoney: (n: number) => string;
  onEdit: (tx: any) => void;
  onDelete: (id: string) => void;
}

function compactMoney(n: number): string {
  if (n >= 100000) return `${(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k`;
  return String(Math.round(n));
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
    let untraced = 0;
    let count = 0;
    for (const b of buckets.values()) {
      income += b.incomeTotal;
      expense += b.expenseTotal;
      withdrawal += b.withdrawalTotal;
      untraced += b.untracedTotal;
      count += b.items.length;
    }
    return { income, expense, withdrawal, untraced, count };
  }, [buckets]);

  const selectedBucket = selectedDay !== null ? buckets.get(selectedDay) || null : null;

  // On mobile, if no day is selected yet, show days with activity sorted newest first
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
              {monthTotals.count} transaction{monthTotals.count === 1 ? "" : "s"}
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

      {/* Color Legend (exact transaction list colors) */}
      <div
        aria-label="Calendar colour legend"
        className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 rounded-lg border border-[#DCE5F7] bg-[#F8FAFF] px-3 py-2 text-[11px] font-semibold text-[#334155]"
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#1E8F6F] shrink-0" aria-hidden="true" />
          <span>Income / Investment</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#B23B3B] shrink-0" aria-hidden="true" />
          <span>Expense</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB] shrink-0" aria-hidden="true" />
          <span>Withdrawal</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#F37021] shrink-0" aria-hidden="true" />
          <span>Untraced</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="text-[9px] font-bold bg-[#F3DAD6] text-[#B23B3B] px-1.5 py-0.5 rounded leading-none">
            DUE
          </span>
          <span>Outstanding</span>
        </span>
      </div>

      {/* 7-Column Nepali BS Calendar Grid (fits 360px phone cleanly with ZERO horizontal scroll) */}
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
              className="min-h-[52px] sm:min-h-[86px] bg-[#FAFBFD]"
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
                className={`min-h-[52px] sm:min-h-[86px] p-1 sm:p-1.5 text-left flex flex-col justify-between transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1B3B8B] ${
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
                  {bucket?.hasDue && (
                    <span className="hidden sm:inline-block text-[8px] font-extrabold bg-[#F3DAD6] text-[#B23B3B] px-1 py-0.5 rounded leading-none">
                      DUE
                    </span>
                  )}
                </div>

                {/* Mobile (< 640px): compact coloured dots (no sideways scroll) */}
                {bucket && (
                  <div className="flex sm:hidden flex-wrap items-center gap-1 pt-1">
                    {bucket.incomeTotal > 0 && (
                      <span className="w-2 h-2 rounded-full bg-[#1E8F6F]" />
                    )}
                    {bucket.expenseTotal > 0 && (
                      <span className="w-2 h-2 rounded-full bg-[#B23B3B]" />
                    )}
                    {bucket.withdrawalTotal > 0 && (
                      <span className="w-2 h-2 rounded-full bg-[#2563EB]" />
                    )}
                    {bucket.untracedTotal > 0 && (
                      <span className="w-2 h-2 rounded-full bg-[#F37021]" />
                    )}
                    {bucket.hasDue && (
                      <span className="w-2 h-2 rounded-xs bg-[#B23B3B] ring-1 ring-[#F3DAD6]" />
                    )}
                  </div>
                )}

                {/* Desktop (>= 640px): colour-coded totals per day */}
                {bucket && (
                  <div className="hidden sm:flex flex-col gap-0.5 w-full pt-1 font-mono text-[10px] leading-tight">
                    {bucket.incomeTotal > 0 && (
                      <span className="truncate font-bold text-[#1E8F6F]">
                        +{compactMoney(bucket.incomeTotal)}
                      </span>
                    )}
                    {bucket.expenseTotal > 0 && (
                      <span className="truncate font-bold text-[#B23B3B]">
                        −{compactMoney(bucket.expenseTotal)}
                      </span>
                    )}
                    {bucket.withdrawalTotal > 0 && (
                      <span className="truncate font-bold text-[#2563EB]">
                        −{compactMoney(bucket.withdrawalTotal)}
                      </span>
                    )}
                    {bucket.untracedTotal > 0 && (
                      <span className="truncate font-bold text-[#F37021]">
                        {compactMoney(bucket.untracedTotal)}
                      </span>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Transactions (or Mobile Day Summary List underneath calendar) */}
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
                    group === "untraced"
                      ? "border-l-[#F37021] ring-1 ring-[#F37021] border-[#FFD8BA] bg-[#FFFBF7]"
                      : group === "withdrawal"
                      ? "border-l-[#2563EB] border-[#DCE5F7] bg-white"
                      : group === "expense"
                      ? "border-l-[#B23B3B] border-[#DCE5F7] bg-white"
                      : "border-l-[#1E8F6F] border-[#DCE5F7] bg-white";
                  const amountColor =
                    group === "untraced"
                      ? "text-[#F37021]"
                      : group === "withdrawal"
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
                          {r.accounting_status === "OUTSTANDING" && (
                            <span className="text-[9px] font-bold bg-[#F3DAD6] text-[#B23B3B] px-1.5 py-0.5 rounded">
                              DUE
                            </span>
                          )}
                          {!r.is_accounting && (
                            <span className="text-[9px] font-bold bg-[#FFF4EB] text-[#F37021] px-1.5 py-0.5 rounded">
                              UNTRACED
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
                No matching transactions recorded on {BS_MONTH_NAMES[viewMonth.month]} {selectedDay}, {viewMonth.year} BS.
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
                No matching transactions in {formatBsMonthTitle(viewMonth)} BS for the active filters.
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
                      {b.hasDue && (
                        <span className="text-[9px] font-bold bg-[#F3DAD6] text-[#B23B3B] px-1.5 py-0.5 rounded">
                          DUE
                        </span>
                      )}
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
                      {b.untracedTotal > 0 && (
                        <span className="text-[#F37021]">{formatMoney(b.untracedTotal)}</span>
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
