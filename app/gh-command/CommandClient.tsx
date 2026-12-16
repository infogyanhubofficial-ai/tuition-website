"use client";

import { logoutCommand } from "@/lib/command-session";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BarChart3,
  Calendar,
  CalendarDays,
  Download,
  FileBarChart,
  FileText,
  GraduationCap,
  Landmark,
  Layers,
  Loader2,
  Menu,
  Pencil,
  PiggyBank,
  Printer,
  ShoppingCart,
  Star,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { createClient } from '@/lib/command-client';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart as RechartsPieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import NepaliDate from "nepali-date-converter";

/* ============================================================================
   INTERFACES & HELPERS
============================================================================ */

type AccountingCategory =
  | "COURSE_INCOME"
  | "OTHER_INCOME"
  | "OWNER_INVESTMENT"
  | "OWNER_WITHDRAWAL"
  | "TUTOR_PAYMENT"
  | "SALARY"
  | "RENT"
  | "OFFICE_EXPENSE"
  | "MISCELLANEOUS"
  | "MARKETING";

type AccountingStatus = "CURRENT" | "PREPAID" | "OUTSTANDING";
type AccountingSubType =
  | "PHYSICAL"
  | "ONLINE"
  | "HYBRID"
  | "BOTH"
  | "MONTHLY"
  | "BONUS"
  | "NISCHAL"
  | "DIPESH"
  | "JOINT"
  | "OFFICE"
  | "PARKING"
  | "PIYUSH"
  | "PRIYA_MAM";
type TransactionType = "INCOME" | "EXPENSE" | "INVESTMENT" | "WITHDRAWAL" | "ALL";
type DateRangeOption =
  | "CURRENT_BS_MONTH"
  | "PREVIOUS_BS_MONTH"
  | "LAST_7_DAYS"
  | "LAST_15_DAYS"
  | "LAST_3_MONTHS"
  | "LAST_6_MONTHS"
  | "ALL"
  | "CUSTOM";

interface Transaction {
  id: string;
  transaction_date: string;
  category: AccountingCategory;
  accounting_status: AccountingStatus;
  syllabus_id: number | null;
  batch_name: string | null;
  sub_type: AccountingSubType | null;
  amount: number;
  description: string | null;
  is_accounting: boolean;
}

interface Syllabus {
  id: number;
  name: string;
}

interface CategoryRule {
  label: string;
  requiresSyllabus: boolean;
  requiresBatch: boolean;
  batchIsBsMonth?: boolean;
  subTypeOptions: AccountingSubType[] | null;
  subTypeRequired: boolean;
}

interface CourseBillingRow {
  syllabusId: number;
  batchLabel: string;
  agreedFee: number;
  verifiedPaid: number;
  pendingVerification: number;
  createdAt: string;
}

interface UnresolvedBillingEntry {
  syllabusId: number;
  batchLabel: string;
  admissionId: string;
  kind: "online" | "physical";
  orderCount: number;
}

function normalizeBatchLabel(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return "Unassigned";
  const text = String(raw).trim();
  if (!text) return "Unassigned";
  const numMatch = text.match(/^(?:batch\s*#?\s*)?(\d+)$/i);
  if (numMatch) return `Batch ${numMatch[1]}`;
  return text;
}

interface BatchStatItem {
  syllabusId: number;
  courseName: string;
  batch: string;
  revenue: number;
  tutor: number;
  marketing: number;
  profit: number;
  lastDate: string;
  hasOrderData: boolean;
  agreedFees: number | null;
  verifiedRevenue: number;
  studentOutstanding: number | null;
  pendingVerification: number;
  hasTutorData: boolean;
  tutorPayable: number;
  tutorPaid: number;
  tutorOutstanding: number;
  otherDirectCosts: number;
  otherDirectPaid: number;
  totalDirectCosts: number;
  actualDirectCostsPaid: number;
  netCashSurplus: number;
  expectedProfit: number;
  unresolvedDuplicateCount: number;
}

const SUB_TYPE_LABELS: Record<AccountingSubType, string> = {
  PHYSICAL: "Physical",
  ONLINE: "Online",
  HYBRID: "Hybrid",
  BOTH: "Both",
  MONTHLY: "Monthly",
  BONUS: "Bonus",
  NISCHAL: "Nischal",
  DIPESH: "Dipesh",
  JOINT: "Joint",
  OFFICE: "Office",
  PARKING: "Parking",
  PIYUSH: "Piyush",
  PRIYA_MAM: "Priya Mam",
};

const CATEGORY_RULES: Record<AccountingCategory, CategoryRule> = {
  COURSE_INCOME: {
    label: "Course income",
    requiresSyllabus: true,
    requiresBatch: true,
    subTypeOptions: ["PHYSICAL", "ONLINE", "HYBRID"],
    subTypeRequired: true,
  },
  TUTOR_PAYMENT: {
    label: "Tutor payment",
    requiresSyllabus: true,
    requiresBatch: true,
    subTypeOptions: ["PHYSICAL", "ONLINE", "BOTH"],
    subTypeRequired: true,
  },
  MARKETING: {
    label: "Marketing",
    requiresSyllabus: false,
    requiresBatch: false,
    subTypeOptions: null,
    subTypeRequired: false,
  },
  OWNER_INVESTMENT: {
    label: "Owner investment",
    requiresSyllabus: false,
    requiresBatch: false,
    subTypeOptions: ["NISCHAL", "DIPESH"],
    subTypeRequired: true,
  },
  OWNER_WITHDRAWAL: {
    label: "Owner withdrawal",
    requiresSyllabus: false,
    requiresBatch: false,
    subTypeOptions: ["NISCHAL", "DIPESH", "JOINT"],
    subTypeRequired: true,
  },
  SALARY: {
    label: "Salary",
    requiresSyllabus: false,
    requiresBatch: true,
    batchIsBsMonth: true,
    subTypeOptions: ["PIYUSH", "PRIYA_MAM"],
    subTypeRequired: true,
  },
  OTHER_INCOME: {
    label: "Other income",
    requiresSyllabus: false,
    requiresBatch: false,
    subTypeOptions: null,
    subTypeRequired: false,
  },
  RENT: {
    label: "Rent",
    requiresSyllabus: false,
    requiresBatch: true,
    batchIsBsMonth: true,
    subTypeOptions: ["OFFICE", "PARKING"],
    subTypeRequired: true,
  },
  OFFICE_EXPENSE: {
    label: "Office expense",
    requiresSyllabus: false,
    requiresBatch: false,
    subTypeOptions: null,
    subTypeRequired: false,
  },
  MISCELLANEOUS: {
    label: "Miscellaneous",
    requiresSyllabus: false,
    requiresBatch: false,
    subTypeOptions: null,
    subTypeRequired: false,
  },
};

const CATEGORY_PILL_STYLES: Record<AccountingCategory, string> = {
  COURSE_INCOME: "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100",
  OTHER_INCOME: "bg-sky-50 text-[#1B3B8B] border-sky-200 hover:bg-sky-100",
  OWNER_INVESTMENT: "bg-indigo-50 text-[#1B3B8B] border-indigo-200 hover:bg-indigo-100",
  OWNER_WITHDRAWAL: "bg-blue-50 text-[#1B3B8B] border-blue-200 hover:bg-blue-100",
  TUTOR_PAYMENT: "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100",
  SALARY: "bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100",
  RENT: "bg-orange-50 text-[#C85512] border-orange-200 hover:bg-orange-100",
  OFFICE_EXPENSE: "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200",
  MISCELLANEOUS: "bg-stone-100 text-stone-700 border-stone-300 hover:bg-stone-200",
  MARKETING: "bg-orange-50/80 text-[#F37021] border-orange-200 hover:bg-orange-100",
};

const TYPE_LABELS: Record<Exclude<TransactionType, "ALL">, string> = {
  INCOME: "Income",
  EXPENSE: "Expense",
  INVESTMENT: "Investment",
  WITHDRAWAL: "Withdrawal",
};

const STATUS_LABELS: Record<AccountingStatus, string> = {
  CURRENT: "Current",
  PREPAID: "Prepaid",
  OUTSTANDING: "Outstanding",
};

const CATEGORY_ORDER: AccountingCategory[] = [
  "COURSE_INCOME",
  "OTHER_INCOME",
  "OWNER_INVESTMENT",
  "OWNER_WITHDRAWAL",
  "TUTOR_PAYMENT",
  "SALARY",
  "RENT",
  "OFFICE_EXPENSE",
  "MISCELLANEOUS",
  "MARKETING",
];
const INCOME_CATEGORIES: AccountingCategory[] = ["COURSE_INCOME", "OTHER_INCOME"];

function deriveTransactionType(category: AccountingCategory): TransactionType {
  if (INCOME_CATEGORIES.includes(category)) return "INCOME";
  if (category === "OWNER_INVESTMENT") return "INVESTMENT";
  if (category === "OWNER_WITHDRAWAL") return "WITHDRAWAL";
  return "EXPENSE";
}

const NPR = new Intl.NumberFormat("en-NP", {
  style: "currency",
  currency: "NPR",
  maximumFractionDigits: 0,
});
const money = (n: number) => NPR.format(n);
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

const PIE_COLORS = [
  "#1B3B8B",
  "#F37021",
  "#2B6CB0",
  "#D9531E",
  "#4A77C9",
  "#F59E0B",
  "#142B6F",
];

const BS_MONTHS = [
  "Baisakh",
  "Jestha",
  "Ashadh",
  "Shrawan",
  "Bhadra",
  "Ashoj",
  "Kartik",
  "Mangsir",
  "Poush",
  "Magh",
  "Falgun",
  "Chaitra",
];

/* ============================================================================
   NEPALI CALENDAR HELPERS (AD <-> BS)
============================================================================ */

function parseLocalDate(dateString: string): Date {
  const parts = dateString.slice(0, 10).split("-").map(Number);
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  return new Date(dateString);
}

function formatAdYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function adToBsParts(adYmd: string): { year: number; month: number; day: number } {
  try {
    const d = parseLocalDate(adYmd);
    const nd = new NepaliDate(d);
    return {
      year: nd.getYear(),
      month: nd.getMonth(), // 0-indexed (0 = Baisakh .. 11 = Chaitra)
      day: nd.getDate(),
    };
  } catch {
    const nd = new NepaliDate(new Date());
    return { year: nd.getYear(), month: nd.getMonth(), day: nd.getDate() };
  }
}

function getDaysInBsMonth(bsYear: number, bsMonth0Indexed: number): number {
  for (let day = 32; day >= 28; day--) {
    try {
      const nd = new NepaliDate(bsYear, bsMonth0Indexed, day);
      if (nd.getYear() === bsYear && nd.getMonth() === bsMonth0Indexed && nd.getDate() === day) {
        return day;
      }
    } catch {
      // try smaller day
    }
  }
  return 30;
}

function bsPartsToAdYmd(bsYear: number, bsMonth0Indexed: number, bsDay: number): string {
  const maxDay = getDaysInBsMonth(bsYear, bsMonth0Indexed);
  const safeDay = Math.min(Math.max(1, bsDay), maxDay);
  const nd = new NepaliDate(bsYear, bsMonth0Indexed, safeDay);
  return formatAdYmd(nd.toJsDate());
}

function toBsMonthLabel(dateString: string): { key: string; label: string } {
  try {
    const d = parseLocalDate(dateString);
    const nd = new NepaliDate(d);
    const bsYear = nd.getYear();
    const bsMonth = nd.getMonth();
    return {
      key: `${bsYear}-${String(bsMonth + 1).padStart(2, "0")}`,
      label: `${BS_MONTHS[bsMonth]} ${bsYear}`,
    };
  } catch {
    const d = parseLocalDate(dateString);
    return {
      key: dateString.slice(0, 7),
      label: d.toLocaleString("en", { month: "short", year: "numeric" }),
    };
  }
}

function toExactBsDateLabel(dateString: string): string {
  try {
    const d = parseLocalDate(dateString);
    const nd = new NepaliDate(d);
    const bsYear = nd.getYear();
    const bsMonth = nd.getMonth();
    const bsDay = nd.getDate();
    return `${BS_MONTHS[bsMonth]} ${bsDay}, ${bsYear}`;
  } catch {
    return toBsMonthLabel(dateString).label;
  }
}

function getBsMonthByOffset(offsetMonths: number): { key: string; label: string } {
  try {
    const nd = new NepaliDate(new Date());
    const totalMonths = nd.getYear() * 12 + nd.getMonth() + offsetMonths;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonth = ((totalMonths % 12) + 12) % 12;
    return {
      key: `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}`,
      label: `${BS_MONTHS[targetMonth]} ${targetYear}`,
    };
  } catch {
    const d = new Date();
    d.setMonth(d.getMonth() + offsetMonths);
    return {
      key: d.toISOString().slice(0, 7),
      label: d.toLocaleString("en", { month: "short", year: "numeric" }),
    };
  }
}

function getRecentBsMonthKeys(count: number): Set<string> {
  const keys = new Set<string>();
  for (let i = 0; i < count; i++) {
    keys.add(getBsMonthByOffset(-i).key);
  }
  return keys;
}

function matchesBsMonth(tx: Transaction, targetBs: { key: string; label: string }): boolean {
  if (tx.batch_name) {
    const bn = tx.batch_name.trim().toLowerCase();
    const targetLabel = targetBs.label.toLowerCase();
    const targetMonthOnly = targetBs.label.split(" ")[0].toLowerCase();
    if (bn === targetLabel || bn === targetMonthOnly) return true;
  }
  return toBsMonthLabel(tx.transaction_date).key === targetBs.key;
}

function filterRowsByDateRange(
  rows: Transaction[],
  dateRange: DateRangeOption,
  customRange: { start: string; end: string },
  currentBsMonth: { key: string; label: string },
  previousBsMonth: { key: string; label: string }
): Transaction[] {
  const last3BsKeys = getRecentBsMonthKeys(3);
  const last6BsKeys = getRecentBsMonthKeys(6);

  return rows.filter((r) => {
    if (dateRange === "ALL") return true;
    if (dateRange === "CURRENT_BS_MONTH") {
      return toBsMonthLabel(r.transaction_date).key === currentBsMonth.key;
    }
    if (dateRange === "PREVIOUS_BS_MONTH") {
      return toBsMonthLabel(r.transaction_date).key === previousBsMonth.key;
    }
    if (dateRange === "LAST_3_MONTHS") {
      return last3BsKeys.has(toBsMonthLabel(r.transaction_date).key);
    }
    if (dateRange === "LAST_6_MONTHS") {
      return last6BsKeys.has(toBsMonthLabel(r.transaction_date).key);
    }

    const date = parseLocalDate(r.transaction_date);
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    const getPastDate = (days: number) => {
      const d = new Date(now);
      d.setDate(d.getDate() - days);
      return d;
    };

    switch (dateRange) {
      case "LAST_7_DAYS":
        return date >= getPastDate(7);
      case "LAST_15_DAYS":
        return date >= getPastDate(15);
      case "CUSTOM":
        if (customRange.start && date < parseLocalDate(customRange.start)) return false;
        if (customRange.end && date > parseLocalDate(customRange.end)) return false;
        return true;
      default:
        return true;
    }
  });
}

function getDateRangeLabel(
  dateRange: DateRangeOption,
  customRange: { start: string; end: string },
  currentBsMonth: { key: string; label: string },
  previousBsMonth: { key: string; label: string }
): string {
  switch (dateRange) {
    case "CURRENT_BS_MONTH":
      return currentBsMonth.label;
    case "PREVIOUS_BS_MONTH":
      return previousBsMonth.label;
    case "LAST_7_DAYS":
      return "Last 7 Days";
    case "LAST_15_DAYS":
      return "Last 15 Days";
    case "LAST_3_MONTHS":
      return "Last 3 BS Months";
    case "LAST_6_MONTHS":
      return "Last 6 BS Months";
    case "ALL":
      return "All Time";
    case "CUSTOM":
      if (customRange.start && customRange.end) {
        return `${toExactBsDateLabel(customRange.start)} – ${toExactBsDateLabel(
          customRange.end
        )}`;
      }
      if (customRange.start) {
        return `From ${toExactBsDateLabel(customRange.start)}`;
      }
      if (customRange.end) {
        return `Until ${toExactBsDateLabel(customRange.end)}`;
      }
      return "Custom BS Range";
    default:
      return currentBsMonth.label;
  }
}

/* ============================================================================
   NEPALI (BS) DATE INPUT COMPONENT (Stores & Emits AD YYYY-MM-DD)
============================================================================ */

function NepaliDateInput({
  value,
  onChange,
  compact = false,
  placeholder = "Select BS Date",
}: {
  value: string;
  onChange: (adYmd: string) => void;
  compact?: boolean;
  placeholder?: string;
}) {
  const currentBs = useMemo(() => adToBsParts(formatAdYmd(new Date())), []);

  const parsed = useMemo(() => {
    if (!value) return null;
    return adToBsParts(value);
  }, [value]);

  const selectedYear = parsed?.year ?? currentBs.year;
  const selectedMonth = parsed?.month ?? currentBs.month;
  const selectedDay = parsed?.day ?? currentBs.day;

  const yearOptions = useMemo(() => {
    const minY = Math.min(2075, selectedYear - 2);
    const maxY = Math.max(currentBs.year + 2, selectedYear + 2);
    const arr: number[] = [];
    for (let y = maxY; y >= minY; y--) arr.push(y);
    return arr;
  }, [currentBs.year, selectedYear]);

  const maxDays = useMemo(
    () => getDaysInBsMonth(selectedYear, selectedMonth),
    [selectedYear, selectedMonth]
  );

  const dayOptions = useMemo(() => {
    const arr: number[] = [];
    for (let d = 1; d <= maxDays; d++) arr.push(d);
    return arr;
  }, [maxDays]);

  const handlePartChange = (newYear: number, newMonth: number, newDay: number) => {
    const ad = bsPartsToAdYmd(newYear, newMonth, newDay);
    onChange(ad);
  };

  if (compact) {
    return (
      <div className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[#1B3B8B]">
        <select
          aria-label="BS Year"
          value={value ? selectedYear : ""}
          onChange={(e) => {
            if (!e.target.value) return onChange("");
            handlePartChange(Number(e.target.value), selectedMonth, selectedDay);
          }}
          className="bg-transparent focus:outline-none font-bold cursor-pointer"
        >
          {!value && <option value="">YYYY</option>}
          {yearOptions.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <span>-</span>
        <select
          aria-label="BS Month"
          value={value ? selectedMonth : ""}
          onChange={(e) => {
            if (e.target.value === "") return onChange("");
            handlePartChange(selectedYear, Number(e.target.value), selectedDay);
          }}
          className="bg-transparent focus:outline-none font-bold cursor-pointer"
        >
          {!value && <option value="">MM</option>}
          {BS_MONTHS.map((m, idx) => (
            <option key={m} value={idx}>
              {m.slice(0, 3)}
            </option>
          ))}
        </select>
        <span>-</span>
        <select
          aria-label="BS Day"
          value={value ? selectedDay : ""}
          onChange={(e) => {
            if (!e.target.value) return onChange("");
            handlePartChange(selectedYear, selectedMonth, Number(e.target.value));
          }}
          className="bg-transparent focus:outline-none font-bold cursor-pointer"
        >
          {!value && <option value="">DD</option>}
          {dayOptions.map((d) => (
            <option key={d} value={d}>
              {String(d).padStart(2, "0")}
            </option>
          ))}
        </select>
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            title="Clear date"
            className="text-[#5A6A85] hover:text-[#B23B3B] ml-0.5"
          >
            <X size={10} />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div className="grid grid-cols-3 gap-1.5">
        <select
          aria-label="BS Year"
          value={selectedYear}
          onChange={(e) =>
            handlePartChange(Number(e.target.value), selectedMonth, selectedDay)
          }
          className="font-mono text-xs border border-[#DCE5F7] rounded-lg px-2 py-1.5 bg-[#FAFBFD] text-[#1B3B8B] font-bold focus:outline-none focus:border-[#F37021]"
        >
          {yearOptions.map((y) => (
            <option key={y} value={y}>
              {y} BS
            </option>
          ))}
        </select>

        <select
          aria-label="BS Month"
          value={selectedMonth}
          onChange={(e) =>
            handlePartChange(selectedYear, Number(e.target.value), selectedDay)
          }
          className="text-xs border border-[#DCE5F7] rounded-lg px-2 py-1.5 bg-[#FAFBFD] text-[#1B3B8B] font-bold focus:outline-none focus:border-[#F37021]"
        >
          {BS_MONTHS.map((m, idx) => (
            <option key={m} value={idx}>
              {m}
            </option>
          ))}
        </select>

        <select
          aria-label="BS Day"
          value={selectedDay}
          onChange={(e) =>
            handlePartChange(selectedYear, selectedMonth, Number(e.target.value))
          }
          className="font-mono text-xs border border-[#DCE5F7] rounded-lg px-2 py-1.5 bg-[#FAFBFD] text-[#1B3B8B] font-bold focus:outline-none focus:border-[#F37021]"
        >
          {dayOptions.map((d) => (
            <option key={d} value={d}>
              {String(d).padStart(2, "0")}
            </option>
          ))}
        </select>
      </div>
      <p className="text-[10px] font-mono text-[#5A6A85] flex items-center justify-between">
        <span>{value ? `${toExactBsDateLabel(value)} BS` : placeholder}</span>
        {value && <span className="text-[#8592A6]">AD: {value}</span>}
      </p>
    </div>
  );
}

function downloadCsvFile(filename: string, headers: string[], rows: (string | number)[][]) {
  const escapeCell = (val: string | number) => {
    const s = String(val ?? "").replace(/\r?\n/g, " ");
    return s.includes(",") || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv =
    "\uFEFF" +
    [headers.map(escapeCell).join(","), ...rows.map((r) => r.map(escapeCell).join(","))].join(
      "\n"
    );
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function fetchAllRows<T = any>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>,
  pageSize = 1000
): Promise<{ data: T[]; error: any }> {
  const all: T[] = [];
  let from = 0;

  while (true) {
    const to = from + pageSize - 1;
    const { data, error } = await buildQuery(from, to);
    if (error) return { data: all, error };
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return { data: all, error: null };
}

/* ============================================================================
   GYANHUB LOGO MARK INSIDE FRAME
============================================================================ */

function GyanHubFrameBrand() {
  return (
    <div className="inline-flex items-center gap-1.5 sm:gap-2 bg-white px-2 sm:px-2.5 py-1 rounded-lg border border-[#DCE5F7] shadow-2xs">
      <div className="h-5 w-5 sm:h-6 sm:w-6 rounded-md bg-gradient-to-br from-[#1B3B8B] via-[#2552B8] to-[#F37021] flex items-center justify-center text-white shrink-0">
        <GraduationCap size={13} />
      </div>
      <div className="leading-none flex items-baseline gap-0.5">
        <span className="font-sans font-extrabold text-xs sm:text-sm tracking-tight text-[#1B3B8B]">
          Gyan
        </span>
        <span className="font-sans font-extrabold text-xs sm:text-sm tracking-tight text-[#F37021]">
          Hub
        </span>
      </div>
    </div>
  );
}

/* ============================================================================
   CUSTOM HOOKS
============================================================================ */

function useSupabase() {
  return useMemo(() => createClient(), []);
}

function useAnalytics(
  rows: Transaction[],
  syllabi: Syllabus[],
  billingRows: CourseBillingRow[] = [],
  unresolvedRows: UnresolvedBillingEntry[] = []
) {
  return useMemo(() => {
    const acct = rows.filter((r) => r.is_accounting);
    // Exclude OUTSTANDING (due payments) from all accounting overviews
    const settledAcct = acct.filter((r) => r.accounting_status !== "OUTSTANDING");

    const PNL_INCOME: AccountingCategory[] = ["COURSE_INCOME", "OTHER_INCOME"];
    const PNL_EXPENSE: AccountingCategory[] = [
      "TUTOR_PAYMENT",
      "SALARY",
      "RENT",
      "OFFICE_EXPENSE",
      "MISCELLANEOUS",
      "MARKETING",
    ];

    const totalIncome = settledAcct
      .filter((r) => PNL_INCOME.includes(r.category))
      .reduce((s, r) => s + r.amount, 0);
    const totalExpense = settledAcct
      .filter((r) => PNL_EXPENSE.includes(r.category))
      .reduce((s, r) => s + r.amount, 0);
    const netProfit = totalIncome - totalExpense;

    const current = acct.filter((r) => r.accounting_status === "CURRENT");
    const cashIncome = current
      .filter((r) => INCOME_CATEGORIES.includes(r.category))
      .reduce((s, r) => s + r.amount, 0);
    const cashInvestment = current
      .filter((r) => r.category === "OWNER_INVESTMENT")
      .reduce((s, r) => s + r.amount, 0);
    const cashWithdrawal = current
      .filter((r) => r.category === "OWNER_WITHDRAWAL")
      .reduce((s, r) => s + r.amount, 0);
    const cashExpense = current
      .filter((r) => PNL_EXPENSE.includes(r.category))
      .reduce((s, r) => s + r.amount, 0);

    const currentCash = cashIncome + cashInvestment - cashWithdrawal - cashExpense;

    // OUTSTANDING kept strictly for KPI maths (Payable, Net Balance, Net Profit)
    const outstanding = acct.filter((r) => r.accounting_status === "OUTSTANDING");
    const outReceivable = outstanding
      .filter((r) => INCOME_CATEGORIES.includes(r.category))
      .reduce((s, r) => s + r.amount, 0);
    const outPayable = outstanding
      .filter((r) => PNL_EXPENSE.includes(r.category))
      .reduce((s, r) => s + r.amount, 0);

    const expectedCash = currentCash - outPayable;

    interface CourseAccum {
      id: string;
      syllabusId: number;
      name: string;
      revenue: number;
      tutor: number;
      marketing: number;
      hasOrderData: boolean;
      agreedFees: number;
      orderVerifiedRevenue: number;
      pendingVerification: number;
      hasTutorData: boolean;
      tutorPaid: number;
      tutorOutstanding: number;
      otherDirectPaid: number;
      otherDirectOutstanding: number;
      unresolvedDuplicateCount: number;
    }
    interface BatchAccum extends CourseAccum {
      courseName: string;
      batch: string;
      lastDate: string;
    }

    const courseMap = new Map<number, CourseAccum>();
    const batchMap = new Map<string, BatchAccum>();

    const ensureCourse = (syllabusId: number): CourseAccum => {
      let cRow = courseMap.get(syllabusId);
      if (!cRow) {
        const syllabus = syllabi.find((s) => s.id === syllabusId);
        const cName = syllabus ? syllabus.name : `Course #${syllabusId}`;
        cRow = {
          id: String(syllabusId),
          syllabusId,
          name: cName,
          revenue: 0,
          tutor: 0,
          marketing: 0,
          hasOrderData: false,
          agreedFees: 0,
          orderVerifiedRevenue: 0,
          pendingVerification: 0,
          hasTutorData: false,
          tutorPaid: 0,
          tutorOutstanding: 0,
          otherDirectPaid: 0,
          otherDirectOutstanding: 0,
          unresolvedDuplicateCount: 0,
        };
        courseMap.set(syllabusId, cRow);
      }
      return cRow;
    };

    const ensureBatch = (syllabusId: number, rawBatch: string, txDate: string): BatchAccum => {
      const batch = normalizeBatchLabel(rawBatch);
      const bId = `${syllabusId}::${batch.toLowerCase()}`;
      let bRow = batchMap.get(bId);
      if (!bRow) {
        const cRow = ensureCourse(syllabusId);
        bRow = {
          id: bId,
          syllabusId,
          name: cRow.name,
          courseName: cRow.name,
          batch,
          revenue: 0,
          tutor: 0,
          marketing: 0,
          hasOrderData: false,
          agreedFees: 0,
          orderVerifiedRevenue: 0,
          pendingVerification: 0,
          hasTutorData: false,
          tutorPaid: 0,
          tutorOutstanding: 0,
          otherDirectPaid: 0,
          otherDirectOutstanding: 0,
          unresolvedDuplicateCount: 0,
          lastDate: txDate,
        };
        batchMap.set(bId, bRow);
      }
      if (txDate && txDate > bRow.lastDate) bRow.lastDate = txDate;
      return bRow;
    };

    // 1. Aggregate authoritative student billing (online enrollments_v2 + physical_leads with reliable syllabus_id)
    billingRows.forEach((b) => {
      const cRow = ensureCourse(b.syllabusId);
      cRow.hasOrderData = true;
      cRow.agreedFees += b.agreedFee;
      cRow.orderVerifiedRevenue += b.verifiedPaid;
      cRow.pendingVerification += b.pendingVerification;

      const bRow = ensureBatch(b.syllabusId, b.batchLabel, b.createdAt);
      bRow.hasOrderData = true;
      bRow.agreedFees += b.agreedFee;
      bRow.orderVerifiedRevenue += b.verifiedPaid;
      bRow.pendingVerification += b.pendingVerification;
    });

    // 1b. Flag admissions with unresolved duplicate active invoices (excluded from sums to prevent double-counting)
    unresolvedRows.forEach((u) => {
      const cRow = ensureCourse(u.syllabusId);
      cRow.unresolvedDuplicateCount += 1;
      const bRow = ensureBatch(u.syllabusId, u.batchLabel, "");
      bRow.unresolvedDuplicateCount += 1;
    });

    // 2. Aggregate accounting ledger entries (including OUTSTANDING tutor remuneration & direct costs)
    rows.forEach((t) => {
      if (!t.syllabus_id) return;

      const isOutstanding = t.accounting_status === "OUTSTANDING";
      const isAllocatedMarketing = t.category === "MARKETING" && t.is_accounting === false;
      const isDirectCourseIncome = t.category === "COURSE_INCOME" && t.is_accounting === true;
      const isTutorPayment = t.category === "TUTOR_PAYMENT" && t.is_accounting === true;
      const isOtherDirectExpense =
        (t.category === "MARKETING" ||
          t.category === "OFFICE_EXPENSE" ||
          t.category === "MISCELLANEOUS") &&
        t.is_accounting === true;

      if (
        !isAllocatedMarketing &&
        !isDirectCourseIncome &&
        !isTutorPayment &&
        !isOtherDirectExpense
      ) {
        return;
      }

      const cRow = ensureCourse(t.syllabus_id);
      const bRow = t.batch_name ? ensureBatch(t.syllabus_id, t.batch_name, t.transaction_date) : null;

      if (isDirectCourseIncome && !isOutstanding) {
        cRow.revenue += t.amount;
        if (bRow) bRow.revenue += t.amount;
      }

      if (isTutorPayment) {
        cRow.hasTutorData = true;
        if (bRow) bRow.hasTutorData = true;
        if (isOutstanding) {
          cRow.tutorOutstanding += t.amount;
          if (bRow) bRow.tutorOutstanding += t.amount;
        } else {
          cRow.tutor += t.amount;
          cRow.tutorPaid += t.amount;
          if (bRow) {
            bRow.tutor += t.amount;
            bRow.tutorPaid += t.amount;
          }
        }
      }

      if (isAllocatedMarketing || isOtherDirectExpense) {
        if (t.category === "MARKETING" && !isOutstanding) {
          cRow.marketing += t.amount;
          if (bRow) bRow.marketing += t.amount;
        }
        if (isOutstanding) {
          cRow.otherDirectOutstanding += t.amount;
          if (bRow) bRow.otherDirectOutstanding += t.amount;
        } else {
          cRow.otherDirectPaid += t.amount;
          if (bRow) bRow.otherDirectPaid += t.amount;
        }
      }
    });

    const finalizeFinancials = <T extends CourseAccum>(item: T) => {
      const agreedFees = item.hasOrderData ? item.agreedFees : null;
      const verifiedRevenue = item.hasOrderData ? item.orderVerifiedRevenue : item.revenue;
      const studentOutstanding =
        agreedFees !== null ? agreedFees - verifiedRevenue : null;
      const tutorPayable = item.tutorPaid + item.tutorOutstanding;
      const otherDirectCosts = item.otherDirectPaid + item.otherDirectOutstanding;
      const totalDirectCosts = tutorPayable + otherDirectCosts;
      const actualDirectCostsPaid = item.tutorPaid + item.otherDirectPaid;
      const netCashSurplus = verifiedRevenue - actualDirectCostsPaid;
      const expectedProfit =
        (agreedFees !== null ? agreedFees : verifiedRevenue) - totalDirectCosts;
      return {
        ...item,
        agreedFees,
        verifiedRevenue,
        studentOutstanding,
        tutorPayable,
        otherDirectCosts,
        totalDirectCosts,
        actualDirectCostsPaid,
        netCashSurplus,
        expectedProfit,
      };
    };

    const courseStats = Array.from(courseMap.values())
      .map((raw) => {
        const c = finalizeFinancials(raw);
        const profit = c.expectedProfit;
        const margin = c.verifiedRevenue > 0 ? profit / c.verifiedRevenue : 0;
        const roi = c.marketing > 0 ? c.verifiedRevenue / c.marketing : 0;
        const profitContribution = netProfit > 0 ? profit / netProfit : 0;

        return {
          ...c,
          revenue: c.verifiedRevenue,
          profit,
          margin,
          roi,
          profitContribution,
        };
      })
      .sort((a, b) => b.expectedProfit - a.expectedProfit);

    const batchStats: BatchStatItem[] = Array.from(batchMap.values())
      .map((raw) => {
        const b = finalizeFinancials(raw);
        return {
          ...b,
          revenue: b.verifiedRevenue,
          profit: b.expectedProfit,
        };
      })
      .sort((a, b) => b.expectedProfit - a.expectedProfit);

    // Expense Breakdown (excludes OUTSTANDING and OWNER_WITHDRAWAL)
    const expenseData = [
      {
        name: "Tutor",
        value: settledAcct
          .filter((r) => r.category === "TUTOR_PAYMENT")
          .reduce((s, r) => s + r.amount, 0),
      },
      {
        name: "Salary",
        value: settledAcct
          .filter((r) => r.category === "SALARY")
          .reduce((s, r) => s + r.amount, 0),
      },
      {
        name: "Rent",
        value: settledAcct
          .filter((r) => r.category === "RENT")
          .reduce((s, r) => s + r.amount, 0),
      },
      {
        name: "Marketing",
        value: settledAcct
          .filter((r) => r.category === "MARKETING")
          .reduce((s, r) => s + r.amount, 0),
      },
      {
        name: "Office",
        value: settledAcct
          .filter((r) => r.category === "OFFICE_EXPENSE")
          .reduce((s, r) => s + r.amount, 0),
      },
      {
        name: "Misc",
        value: settledAcct
          .filter((r) => r.category === "MISCELLANEOUS")
          .reduce((s, r) => s + r.amount, 0),
      },
    ].filter((d) => d.value > 0);

    // Monthly Revenue vs Expense vs Withdrawal (excludes OUTSTANDING; withdrawals tracked separately)
    const monthMap = new Map<
      string,
      {
        month: string;
        revenue: number;
        expense: number;
        withdrawal: number;
        profit: number;
      }
    >();

    settledAcct.forEach((t) => {
      const isIncome = PNL_INCOME.includes(t.category);
      const isExpense = PNL_EXPENSE.includes(t.category);
      const isWithdrawal = t.category === "OWNER_WITHDRAWAL";
      if (!isIncome && !isExpense && !isWithdrawal) return;

      const bsInfo = toBsMonthLabel(t.transaction_date);
      const key = bsInfo.key;
      if (!monthMap.has(key)) {
        monthMap.set(key, {
          month: bsInfo.label,
          revenue: 0,
          expense: 0,
          withdrawal: 0,
          profit: 0,
        });
      }
      const m = monthMap.get(key)!;
      if (isIncome) m.revenue += t.amount;
      else if (isExpense) m.expense += t.amount;
      else if (isWithdrawal) m.withdrawal += t.amount;
      m.profit = m.revenue - m.expense;
    });

    const monthlyTrends = Array.from(monthMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map((x, i, arr) => {
        const m = x[1];
        const expenseRatio = m.revenue > 0 ? m.expense / m.revenue : 0;
        let profitGrowth: number | null = null;
        if (i > 0) {
          const prev = arr[i - 1][1];
          if (prev.profit > 0) {
            profitGrowth = (m.profit - prev.profit) / prev.profit;
          }
        }
        return { ...m, expenseRatio, profitGrowth };
      });

    const overallMargin = totalIncome > 0 ? netProfit / totalIncome : 0;

    const nischalInv = settledAcct
      .filter((r) => r.category === "OWNER_INVESTMENT" && r.sub_type === "NISCHAL")
      .reduce((s, r) => s + r.amount, 0);
    const nischalWith = settledAcct
      .filter((r) => r.category === "OWNER_WITHDRAWAL" && r.sub_type === "NISCHAL")
      .reduce((s, r) => s + r.amount, 0);
    const dipeshInv = settledAcct
      .filter((r) => r.category === "OWNER_INVESTMENT" && r.sub_type === "DIPESH")
      .reduce((s, r) => s + r.amount, 0);
    const dipeshWith = settledAcct
      .filter((r) => r.category === "OWNER_WITHDRAWAL" && r.sub_type === "DIPESH")
      .reduce((s, r) => s + r.amount, 0);
    const jointWith = settledAcct
      .filter((r) => r.category === "OWNER_WITHDRAWAL" && r.sub_type === "JOINT")
      .reduce((s, r) => s + r.amount, 0);

    return {
      totalIncome,
      totalExpense,
      netProfit,
      overallMargin,
      currentCash,
      outReceivable,
      outPayable,
      expectedCash,
      courseStats,
      batchStats,
      expenseData,
      monthlyTrends,
      nischal: { inv: nischalInv, with: nischalWith, net: nischalInv - nischalWith },
      dipesh: { inv: dipeshInv, with: dipeshWith, net: dipeshInv - dipeshWith },
      joint: { with: jointWith },
      rows: acct,
    };
  }, [rows, syllabi, billingRows, unresolvedRows]);
}

/* ============================================================================
   SHARED PRIMITIVES
============================================================================ */

function SidebarBtn({
  icon,
  label,
  active,
  onClick,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
  color?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3.5 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-all relative ${
        active
          ? "bg-white/[0.06] text-white"
          : `hover:bg-white/[0.04] ${color || "text-[#9C9788]"}`
      }`}
    >
      {active && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 bg-[#B8862E] rounded-r" />
      )}
      {icon} <span>{label}</span>
    </button>
  );
}

function SectionHeader({
  eyebrow,
  title,
  subtitle,
  action,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex justify-between items-start sm:items-end flex-wrap gap-2 pb-3 sm:pb-5 border-b border-[#DCE5F7]">
      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <GyanHubFrameBrand />
          <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.18em] text-[#F37021] bg-[#FFF4EB] border border-[#FFD8BA] px-2 py-0.5 rounded-full">
            {eyebrow}
          </span>
        </div>
        <h2 className="text-base sm:text-2xl md:text-3xl font-sans font-extrabold text-[#1B3B8B] tracking-tight pt-0.5">
          {title}
        </h2>
        {subtitle && (
          <p className="text-[#5A6A85] font-medium text-[11px] sm:text-sm">{subtitle}</p>
        )}
      </div>
      {action}
    </div>
  );
}

/* ============================================================================
   BATCH ACCOUNT SHEET MODAL (Top Batches Drill-down)
============================================================================ */

function BatchAccountSheetModal({
  batchItem,
  allRows,
  onClose,
}: {
  batchItem: BatchStatItem;
  allRows: Transaction[];
  onClose: () => void;
}) {
  const batchTransactions = useMemo(() => {
    return allRows
      .filter(
        (r) =>
          r.accounting_status !== "OUTSTANDING" &&
          r.syllabus_id === batchItem.syllabusId &&
          r.batch_name === batchItem.batch &&
          ((r.category === "MARKETING" && r.is_accounting === false) ||
            ((r.category === "COURSE_INCOME" || r.category === "TUTOR_PAYMENT") &&
              r.is_accounting === true))
      )
      .sort((a, b) => (a.transaction_date < b.transaction_date ? 1 : -1));
  }, [allRows, batchItem]);

  const summary = useMemo(() => {
    let courseIncome = 0;
    let tutorPaid = 0;
    let marketing = 0;

    batchTransactions.forEach((tx) => {
      if (tx.category === "COURSE_INCOME") courseIncome += tx.amount;
      else if (tx.category === "TUTOR_PAYMENT") tutorPaid += tx.amount;
      else if (tx.category === "MARKETING") marketing += tx.amount;
    });

    const totalDirectCost = tutorPaid + marketing;
    const netProfit = courseIncome - totalDirectCost;
    const margin = courseIncome > 0 ? netProfit / courseIncome : 0;
    const roi = marketing > 0 ? courseIncome / marketing : 0;

    return {
      courseIncome,
      tutorPaid,
      marketing,
      totalDirectCost,
      netProfit,
      margin,
      roi,
    };
  }, [batchTransactions]);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B3B8B]/45 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl sm:rounded-2xl shadow-2xl w-full max-w-[98vw] md:max-w-3xl max-h-[90vh] flex flex-col overflow-hidden border border-[#DCE5F7]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-3.5 py-3 sm:px-5 sm:py-4 bg-gradient-to-r from-[#1B3B8B] to-[#2552B8] text-white border-b-4 border-[#F37021] shrink-0">
          <div className="min-w-0">
            <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#FFB380]">
              Batch Account Sheet
            </p>
            <h3 className="text-sm sm:text-lg font-sans font-extrabold truncate">
              {batchItem.batch} · {batchItem.courseName}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-white/15 rounded-full text-blue-100 hover:text-white shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="overflow-y-auto p-3 sm:p-5 space-y-4 bg-[#F4F7FC]">
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
            <div className="bg-white border border-[#DCE5F7] border-t-4 border-t-[#1E8F6F] rounded-xl p-2.5 sm:p-3">
              <p className="text-[9px] font-bold uppercase text-[#5A6A85]">Course Income</p>
              <p className="text-xs sm:text-base font-mono font-bold text-[#1E8F6F] mt-0.5 truncate">
                {money(summary.courseIncome)}
              </p>
            </div>
            <div className="bg-white border border-[#DCE5F7] border-t-4 border-t-[#B23B3B] rounded-xl p-2.5 sm:p-3">
              <p className="text-[9px] font-bold uppercase text-[#5A6A85]">Tutor Paid</p>
              <p className="text-xs sm:text-base font-mono font-bold text-[#B23B3B] mt-0.5 truncate">
                {money(summary.tutorPaid)}
              </p>
            </div>
            <div className="bg-white border border-[#DCE5F7] border-t-4 border-t-[#F37021] rounded-xl p-2.5 sm:p-3">
              <p className="text-[9px] font-bold uppercase text-[#5A6A85]">Marketing</p>
              <p className="text-xs sm:text-base font-mono font-bold text-[#F37021] mt-0.5 truncate">
                {money(summary.marketing)}
              </p>
              <p className="text-[9px] font-mono text-[#5A6A85] truncate">
                ROI: {summary.roi > 0 ? `${summary.roi.toFixed(1)}x` : "—"}
              </p>
            </div>
            <div className="bg-white border border-[#DCE5F7] border-t-4 border-t-[#1B3B8B] rounded-xl p-2.5 sm:p-3">
              <p className="text-[9px] font-bold uppercase text-[#5A6A85]">Net Profit</p>
              <p
                className={`text-xs sm:text-base font-mono font-bold mt-0.5 truncate ${
                  summary.netProfit >= 0 ? "text-[#1E8F6F]" : "text-[#B23B3B]"
                }`}
              >
                {money(summary.netProfit)}
              </p>
              <p className="text-[9px] font-mono text-[#5A6A85] truncate">
                Margin: {pct(summary.margin)}
              </p>
            </div>
          </div>

          {/* Calculation Statement */}
          <div className="bg-white border border-[#DCE5F7] rounded-xl overflow-hidden">
            <div className="px-3 py-2 bg-[#EEF3FC] border-b border-[#DCE5F7] text-[10px] font-bold uppercase tracking-wider text-[#1B3B8B]">
              Profit Calculation Breakdown
            </div>
            <div className="divide-y divide-[#EBF0FA] text-xs">
              <div className="px-3 py-2 flex justify-between">
                <span className="font-semibold text-[#334155]">Gross Course Income</span>
                <span className="font-mono font-bold text-[#1E8F6F]">
                  +{money(summary.courseIncome)}
                </span>
              </div>
              <div className="px-3 py-2 flex justify-between">
                <span className="font-semibold text-[#334155]">Less: Tutor Payment Paid</span>
                <span className="font-mono font-bold text-[#B23B3B]">
                  −{money(summary.tutorPaid)}
                </span>
              </div>
              <div className="px-3 py-2 flex justify-between">
                <span className="font-semibold text-[#334155]">
                  Less: Allocated Marketing Spend
                </span>
                <span className="font-mono font-bold text-[#B23B3B]">
                  −{money(summary.marketing)}
                </span>
              </div>
              <div className="px-3 py-2.5 flex justify-between bg-[#F8FAFF] font-extrabold">
                <span className="text-[#1B3B8B]">Net Batch Profit</span>
                <span
                  className={`font-mono ${
                    summary.netProfit >= 0 ? "text-[#1E8F6F]" : "text-[#B23B3B]"
                  }`}
                >
                  {money(summary.netProfit)}
                </span>
              </div>
            </div>
          </div>

          {/* Ledger Entries for this Batch */}
          <div className="bg-white border border-[#DCE5F7] rounded-xl overflow-hidden">
            <div className="px-3 py-2 bg-[#EEF3FC] border-b border-[#DCE5F7] flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#1B3B8B]">
              <span>Batch Ledger Entries</span>
              <span>{batchTransactions.length} entries</span>
            </div>
            <table className="w-full table-fixed text-[10px] sm:text-xs text-left">
              <thead className="bg-[#F8FAFF] text-[#5A6A85] border-b border-[#EBF0FA] text-[9px] uppercase">
                <tr>
                  <th className="w-[26%] px-2.5 py-2">BS Date</th>
                  <th className="w-[34%] px-2 py-2">Category &amp; Remarks</th>
                  <th className="w-[18%] px-2 py-2">Status</th>
                  <th className="w-[22%] px-2.5 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBF0FA]">
                {batchTransactions.map((tx) => {
                  const isInflow = tx.category === "COURSE_INCOME";
                  return (
                    <tr key={tx.id} className="hover:bg-[#F5F8FF]">
                      <td className="px-2.5 py-2 font-mono text-[#1B3B8B] truncate">
                        {toExactBsDateLabel(tx.transaction_date)}
                      </td>
                      <td className="px-2 py-2 truncate">
                        <span className="font-bold text-[#1E293B]">
                          {CATEGORY_RULES[tx.category].label}
                        </span>
                        {tx.sub_type && (
                          <span className="text-[9px] text-[#5A6A85] ml-1">
                            ({SUB_TYPE_LABELS[tx.sub_type] || tx.sub_type})
                          </span>
                        )}
                        {tx.description && (
                          <span className="block text-[9px] text-[#64748B] truncate">
                            {tx.description}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2 truncate">
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                            !tx.is_accounting
                              ? "bg-[#FFF4EB] text-[#F37021]"
                              : "bg-[#DCEEE6] text-[#1E8F6F]"
                          }`}
                        >
                          {!tx.is_accounting ? "ANALYSIS" : tx.accounting_status}
                        </span>
                      </td>
                      <td
                        className={`px-2.5 py-2 text-right font-mono font-bold truncate ${
                          isInflow ? "text-[#1E8F6F]" : "text-[#B23B3B]"
                        }`}
                      >
                        {isInflow ? "+" : "−"}
                        {money(tx.amount)}
                      </td>
                    </tr>
                  );
                })}
                {batchTransactions.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-xs text-[#5A6A85]">
                      No settled transactions found for this batch.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   ACCOUNTS / ERP MANAGER
============================================================================ */

function AccountsManager({ supabase }: { supabase: any }) {
  const router = useRouter();
  const [allRows, setAllRows] = useState<Transaction[]>([]);
  const [syllabi, setSyllabi] = useState<Syllabus[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [vatReceivable, setVatReceivable] = useState(0);
  const [bookingDueReceivable, setBookingDueReceivable] = useState({
    amount: 0,
    onlineCount: 0,
    physicalCount: 0,
  });

  const currentBsMonth = useMemo(() => getBsMonthByOffset(0), []);
  const previousBsMonth = useMemo(() => getBsMonthByOffset(-1), []);

  const fetchVat = useCallback(async () => {
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from("vat_bills")
        .select("grand_total, verified_paid_amount")
        .eq("payment_status", "unpaid")
        .is("cancelled_at", null)
        .order("id", { ascending: true })
        .range(from, to)
    );
    if (error) {
      console.error("VAT fetch error:", error);
      return;
    }
    setVatReceivable(
      data.reduce(
        (s: number, b: any) =>
          s + Math.max(0, Number(b.grand_total || 0) - Number(b.verified_paid_amount || 0)),
        0
      )
    );
  }, [supabase]);

  const fetchBookingDues = useCallback(async () => {
    const [ordRes, enrRes, leadsRes] = await Promise.all([
      fetchAllRows((from, to) =>
        supabase
          .from("orders_v2")
          .select("id, enrollment_id, leads_id, locked_price, paid_amount, created_at")
          .eq("deleted", false)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to)
      ),
      fetchAllRows((from, to) =>
        supabase
          .from("enrollments_v2")
          .select("id, is_confirmed")
          .eq("deleted", false)
          .eq("is_confirmed", true)
          .order("id", { ascending: true })
          .range(from, to)
      ),
      fetchAllRows((from, to) =>
        supabase
          .from("physical_leads")
          .select("id, is_confirmed, status")
          .eq("deleted", false)
          .eq("is_confirmed", true)
          .order("id", { ascending: true })
          .range(from, to)
      ),
    ]);

    if (ordRes.error) console.error("Orders due fetch error:", ordRes.error);
    if (enrRes.error) console.error("Enrollments due fetch error:", enrRes.error);
    if (leadsRes.error) console.error("Physical leads due fetch error:", leadsRes.error);

    const orders = ordRes.data;
    const enrollments = enrRes.data;
    const leads = leadsRes.data;

    const orderByEnrollmentId = new Map<string, any>();
    orders.forEach((o: any) => {
      if (!o.enrollment_id) return;
      const existing = orderByEnrollmentId.get(o.enrollment_id);
      if (!existing || new Date(o.created_at) > new Date(existing.created_at)) {
        orderByEnrollmentId.set(o.enrollment_id, o);
      }
    });

    const orderByLeadId = new Map<string, any>();
    orders.forEach((o: any) => {
      if (!o.leads_id) return;
      const existing = orderByLeadId.get(o.leads_id);
      if (!existing || new Date(o.created_at) > new Date(existing.created_at)) {
        orderByLeadId.set(o.leads_id, o);
      }
    });

    let onlineDue = 0;
    let onlineCount = 0;
    enrollments.forEach((e: any) => {
      if (!e.is_confirmed) return;
      const linkedOrder = orderByEnrollmentId.get(e.id);
      if (!linkedOrder) return;
      const due = Math.max(
        0,
        Number(linkedOrder.locked_price || 0) - Number(linkedOrder.paid_amount || 0)
      );
      if (due > 0) {
        onlineDue += due;
        onlineCount += 1;
      }
    });

    let physicalDue = 0;
    let physicalCount = 0;
    leads.forEach((l: any) => {
      if (!l.is_confirmed || l.status === "cancelled") return;
      const linkedOrder = orderByLeadId.get(l.id);
      if (!linkedOrder) return;
      const due = Math.max(
        0,
        Number(linkedOrder.locked_price || 0) - Number(linkedOrder.paid_amount || 0)
      );
      if (due > 0) {
        physicalDue += due;
        physicalCount += 1;
      }
    });

    setBookingDueReceivable({
      amount: onlineDue + physicalDue,
      onlineCount,
      physicalCount,
    });
  }, [supabase]);

  useEffect(() => {
    fetchVat();
    fetchBookingDues();
  }, [fetchVat, fetchBookingDues]);

  const [dateRange, setDateRange] = useState<DateRangeOption>("CURRENT_BS_MONTH");
  const [customRange, setCustomRange] = useState({ start: "", end: "" });

  const [ledgerCategoryFilter, setLedgerCategoryFilter] = useState<
    AccountingCategory | "ALL"
  >("ALL");
  const [ledgerStatusFilter, setLedgerStatusFilter] = useState<AccountingStatus | "ALL">(
    "CURRENT"
  );
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<TransactionType | "ALL">("ALL");
  const [showUntracedOnly, setShowUntracedOnly] = useState(false);

  const ledgerRef = useRef<HTMLDivElement>(null);

  const [showReports, setShowReports] = useState(false);
  const [showAccountingView, setShowAccountingView] = useState(false);
  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(null);
  const [selectedBatchSheet, setSelectedBatchSheet] = useState<BatchStatItem | null>(
    null
  );

  const scrollToLedger = (
    category: AccountingCategory | "ALL",
    status: AccountingStatus | "ALL",
    type: TransactionType | "ALL"
  ) => {
    setShowUntracedOnly(false);
    setLedgerCategoryFilter(category);
    setLedgerStatusFilter(status);
    setLedgerTypeFilter(type);

    setTimeout(() => {
      ledgerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 100);
  };

  const [billingRows, setBillingRows] = useState<CourseBillingRow[]>([]);
  const [unresolvedBilling, setUnresolvedBilling] = useState<UnresolvedBillingEntry[]>([]);
  const [unmappedPhysicalCount, setUnmappedPhysicalCount] = useState<number>(0);

  useEffect(() => {
    async function fetchData() {
      setIsLoading(true);

      const [ledgerRes, syllabiRes, ordersRes, enrollmentsRes, batchesRes, physicalLeadsRes, physicalCoursesRes] =
        await Promise.all([
          fetchAllRows((from, to) =>
            supabase
              .from("gyanhub_accounting")
              .select("*")
              .order("transaction_date", { ascending: false })
              .order("id", { ascending: false })
              .range(from, to)
          ),
          supabase.from("syllabi_v2").select("id, name"),
          fetchAllRows((from, to) =>
            supabase
              .from("orders_v2")
              .select("id, enrollment_id, leads_id, locked_price, paid_amount, pending_amount, status, created_at")
              .eq("deleted", false)
              .range(from, to)
          ),
          fetchAllRows((from, to) =>
            supabase
              .from("enrollments_v2")
              .select("id, batch_id")
              .eq("deleted", false)
              .range(from, to)
          ),
          fetchAllRows((from, to) =>
            supabase
              .from("course_batches_v2")
              .select("id, syllabus_id, batch_no")
              .range(from, to)
          ),
          fetchAllRows((from, to) =>
            supabase
              .from("physical_leads")
              .select("id, course_id, batch_no, status")
              .eq("deleted", false)
              .range(from, to)
          ),
          fetchAllRows((from, to) =>
            supabase
              .from("physicalcourses")
              .select("id, syllabus_id")
              .range(from, to)
          ),
        ]);

      if (ledgerRes.error) console.error("Ledger fetch error:", ledgerRes.error);
      if (ledgerRes.data) {
        setAllRows(ledgerRes.data.map((d: any) => ({ ...d, amount: Number(d.amount) })));
      }
      if (syllabiRes.data) setSyllabi(syllabiRes.data);
      if (syllabiRes.error) console.error("Syllabi fetch error:", syllabiRes.error);

      if (ordersRes.data && enrollmentsRes.data && batchesRes.data) {
        const batchById = new Map<string, { syllabus_id: number; batch_no: number }>();
        batchesRes.data.forEach((b: any) => {
          if (b.id && b.syllabus_id != null) {
            batchById.set(String(b.id), {
              syllabus_id: Number(b.syllabus_id),
              batch_no: Number(b.batch_no ?? 0),
            });
          }
        });
        const enrToBatch = new Map<string, { syllabus_id: number; batch_no: number }>();
        enrollmentsRes.data.forEach((e: any) => {
          const b = e.batch_id ? batchById.get(String(e.batch_id)) : undefined;
          if (e.id && b) enrToBatch.set(String(e.id), b);
        });

        const physicalCourseSyllabus = new Map<string, number>();
        (physicalCoursesRes.data || []).forEach((pc: any) => {
          if (pc.id && pc.syllabus_id != null) {
            physicalCourseSyllabus.set(String(pc.id), Number(pc.syllabus_id));
          }
        });

        const leadToSyllabus = new Map<string, { syllabus_id: number; batch_no: number }>();
        let unmappedPhysical = 0;
        (physicalLeadsRes.data || []).forEach((l: any) => {
          if (!l.id || l.status === "cancelled") return;
          const sid = l.course_id ? physicalCourseSyllabus.get(String(l.course_id)) : undefined;
          if (sid == null) {
            unmappedPhysical += 1;
            return;
          }
          leadToSyllabus.set(String(l.id), {
            syllabus_id: sid,
            batch_no: Number(l.batch_no ?? 0),
          });
        });

        const onlineOrdersByEnr = new Map<string, any[]>();
        const physicalOrdersByLead = new Map<string, any[]>();
        ordersRes.data.forEach((o: any) => {
          if (o.status === "rejected") return;
          if (o.enrollment_id && enrToBatch.has(String(o.enrollment_id))) {
            const key = String(o.enrollment_id);
            const list = onlineOrdersByEnr.get(key) ?? [];
            list.push(o);
            onlineOrdersByEnr.set(key, list);
          } else if (o.leads_id && leadToSyllabus.has(String(o.leads_id))) {
            const key = String(o.leads_id);
            const list = physicalOrdersByLead.get(key) ?? [];
            list.push(o);
            physicalOrdersByLead.set(key, list);
          }
        });

        const computed: CourseBillingRow[] = [];
        const unresolved: UnresolvedBillingEntry[] = [];

        onlineOrdersByEnr.forEach((list, enrId) => {
          const b = enrToBatch.get(enrId)!;
          const batchLabel = b.batch_no > 0 ? `Batch ${b.batch_no}` : "Unassigned";
          if (list.length > 1) {
            unresolved.push({
              syllabusId: b.syllabus_id,
              batchLabel,
              admissionId: enrId,
              kind: "online",
              orderCount: list.length,
            });
            return;
          }
          const o = list[0];
          computed.push({
            syllabusId: b.syllabus_id,
            batchLabel,
            agreedFee: Number(o.locked_price ?? 0),
            verifiedPaid: Number(o.paid_amount ?? 0),
            pendingVerification: Number(o.pending_amount ?? 0),
            createdAt: o.created_at ? String(o.created_at).slice(0, 10) : "",
          });
        });

        physicalOrdersByLead.forEach((list, leadId) => {
          const p = leadToSyllabus.get(leadId)!;
          const batchLabel = p.batch_no > 0 ? `Physical Batch ${p.batch_no}` : "Physical Unassigned";
          if (list.length > 1) {
            unresolved.push({
              syllabusId: p.syllabus_id,
              batchLabel,
              admissionId: leadId,
              kind: "physical",
              orderCount: list.length,
            });
            return;
          }
          const o = list[0];
          computed.push({
            syllabusId: p.syllabus_id,
            batchLabel,
            agreedFee: Number(o.locked_price ?? 0),
            verifiedPaid: Number(o.paid_amount ?? 0),
            pendingVerification: Number(o.pending_amount ?? 0),
            createdAt: o.created_at ? String(o.created_at).slice(0, 10) : "",
          });
        });

        setBillingRows(computed);
        setUnresolvedBilling(unresolved);
        setUnmappedPhysicalCount(unmappedPhysical);
      }

      setIsLoading(false);
    }
    fetchData();
  }, [supabase]);

  const fetchDataRef = useCallback(async () => {
    const { data, error } = await fetchAllRows((from, to) =>
      supabase
        .from("gyanhub_accounting")
        .select("*")
        .order("transaction_date", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to)
    );
    if (error) console.error("Ledger refresh error:", error);
    if (data) setAllRows(data.map((d: any) => ({ ...d, amount: Number(d.amount) })));
  }, [supabase]);

  const expenseFilteredRows = useMemo(
    () =>
      filterRowsByDateRange(
        allRows,
        dateRange,
        customRange,
        currentBsMonth,
        previousBsMonth
      ),
    [allRows, dateRange, customRange, currentBsMonth, previousBsMonth]
  );

  const activeDateRangeLabel = useMemo(
    () => getDateRangeLabel(dateRange, customRange, currentBsMonth, previousBsMonth),
    [dateRange, customRange, currentBsMonth, previousBsMonth]
  );

  const globalAnalytics = useAnalytics(allRows, syllabi, billingRows, unresolvedBilling);
  const expenseAnalytics = useAnalytics(expenseFilteredRows, syllabi);

  const expandedCourseBatches = useMemo(() => {
    if (!expandedCourseId) return [];
    const targetName =
      syllabi.find((s) => String(s.id) === expandedCourseId)?.name ||
      `Course #${expandedCourseId}`;
    return globalAnalytics.batchStats
      .filter((b) => b.courseName === targetName)
      .slice()
      .sort((a, b) => b.lastDate.localeCompare(a.lastDate));
  }, [expandedCourseId, globalAnalytics.batchStats, syllabi]);

  const handleBatchInlineEdit = async (
    courseId: string,
    batchName: string,
    category: AccountingCategory,
    newValue: number
  ) => {
    const isTutor = category === "TUTOR_PAYMENT";
    const isMarketing = category === "MARKETING";

    const matching = allRows
      .filter((r) => {
        if (String(r.syllabus_id) !== courseId || r.batch_name !== batchName) return false;
        if (r.category !== category) return false;
        if (isTutor) return r.accounting_status !== "OUTSTANDING";
        if (isMarketing) return r.is_accounting === false;
        return r.accounting_status !== "OUTSTANDING";
      })
      .sort((a, b) => (a.transaction_date < b.transaction_date ? 1 : -1));

    if (matching.length > 0) {
      const tx = matching[0];
      const updatePayload: Partial<Transaction> = { amount: newValue };
      if (isTutor) {
        updatePayload.accounting_status = "CURRENT";
        updatePayload.is_accounting = true;
      } else if (isMarketing) {
        updatePayload.is_accounting = false;
      }

      const { error } = await supabase
        .from("gyanhub_accounting")
        .update(updatePayload)
        .eq("id", tx.id);
      if (error) alert("Error updating: " + error.message);
      else await fetchDataRef();
    } else {
      let subType: AccountingSubType | null = null;
      if (category === "COURSE_INCOME" || category === "TUTOR_PAYMENT") {
        const typeStr = prompt(
          "Enter sub_type (PHYSICAL / ONLINE / HYBRID / BOTH):",
          "ONLINE"
        );
        if (!typeStr) return;
        subType = typeStr.trim().toUpperCase() as AccountingSubType;
      }

      const payload = {
        transaction_date: formatAdYmd(new Date()),
        category,
        accounting_status: "CURRENT",
        syllabus_id: Number(courseId),
        batch_name: batchName,
        sub_type: subType,
        amount: newValue,
        is_accounting: isMarketing ? false : true,
      };
      const { error } = await supabase.from("gyanhub_accounting").insert([payload]);
      if (error) alert("Error creating: " + error.message);
      else await fetchDataRef();
    }
  };

  const handleTutorEdit = async (
    syllabusId: number,
    batch: string,
    kind: "PAID" | "OUTSTANDING",
    newTotal: number
  ) => {
    const txs = allRows
      .filter(
        (r) =>
          r.category === "TUTOR_PAYMENT" &&
          r.syllabus_id === syllabusId &&
          r.batch_name === batch &&
          (kind === "OUTSTANDING"
            ? r.accounting_status === "OUTSTANDING"
            : r.accounting_status !== "OUTSTANDING")
      )
      .sort((a, b) => (a.transaction_date < b.transaction_date ? 1 : -1));
    const current = txs.reduce((s, r) => s + r.amount, 0);
    const delta = newTotal - current;
    if (delta === 0) return;

    if (delta > 0) {
      if (txs.length > 0) {
        const { error } = await supabase
          .from("gyanhub_accounting")
          .update({ amount: txs[0].amount + delta })
          .eq("id", txs[0].id);
        if (error) {
          alert("Update failed: " + error.message);
          return;
        }
      } else {
        const st = prompt(
          "No existing entry. Enter sub_type (PHYSICAL / ONLINE / BOTH):",
          "ONLINE"
        );
        if (!st) return;
        const { error } = await supabase.from("gyanhub_accounting").insert([
          {
            transaction_date: formatAdYmd(new Date()),
            category: "TUTOR_PAYMENT",
            accounting_status: kind === "OUTSTANDING" ? "OUTSTANDING" : "CURRENT",
            syllabus_id: syllabusId,
            batch_name: batch,
            sub_type: st.toUpperCase(),
            amount: delta,
            is_accounting: true,
          },
        ]);
        if (error) {
          alert("Create failed: " + error.message);
          return;
        }
      }
    } else {
      let remaining = -delta;
      for (const tx of txs) {
        if (remaining <= 0) break;
        if (tx.amount > remaining) {
          const { error } = await supabase
            .from("gyanhub_accounting")
            .update({ amount: tx.amount - remaining })
            .eq("id", tx.id);
          if (error) {
            alert("Update failed: " + error.message);
            return;
          }
          remaining = 0;
        } else {
          const { error } = await supabase
            .from("gyanhub_accounting")
            .delete()
            .eq("id", tx.id);
          if (error) {
            alert("Update failed: " + error.message);
            return;
          }
          remaining -= tx.amount;
        }
      }
    }
    await fetchDataRef();
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[360px] text-[#1B3B8B] text-xs sm:text-sm font-bold">
        <Loader2 className="animate-spin mr-2 text-[#F37021]" size={22} /> Loading...
      </div>
    );
  }

  const ownerWithdrawn =
    globalAnalytics.nischal.with +
    globalAnalytics.dipesh.with +
    globalAnalytics.joint.with;
  const allTimeNetProfit = ownerWithdrawn + globalAnalytics.expectedCash;
  const totalOutstandingReceivable = vatReceivable + bookingDueReceivable.amount;
  const netBalance = globalAnalytics.expectedCash + totalOutstandingReceivable;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-4 sm:space-y-7 w-full min-w-0 pb-20 sm:pb-24"
    >
      <SectionHeader
        eyebrow="Executive ERP"
        title="Executive ERP Dashboard"
        subtitle="Ledgers, cash flow & business health."
        action={
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              onClick={() => setShowReports(true)}
              className="flex items-center gap-1 bg-[#1B3B8B] hover:bg-[#142B6F] text-white px-2.5 py-1.5 sm:px-4 sm:py-2 rounded-lg text-[11px] sm:text-sm font-bold transition-colors shadow-2xs"
            >
              <FileBarChart size={13} className="text-[#F37021]" />
              <span>Reports</span>
            </button>
            <p className="font-mono text-[11px] text-[#1B3B8B] font-semibold bg-white border border-[#DCE5F7] px-2.5 py-1.5 rounded-lg hidden md:block">
              {toExactBsDateLabel(formatAdYmd(new Date()))} BS
            </p>
          </div>
        }
      />

      {/* Business Health: 6 All-Time KPI Cards */}
      <section className="min-w-0">
        <div className="mb-2 sm:mb-3.5">
          <h2 className="font-sans text-sm sm:text-xl text-[#1B3B8B] font-extrabold">
            Business Health
          </h2>
          <p className="text-[11px] sm:text-sm text-[#5A6A85]">
            All-time KPIs (ignores filters)
          </p>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-4">
          <MetricCard
            title="Current Cash"
            value={money(globalAnalytics.currentCash)}
            icon={<Wallet size={13} />}
            color={globalAnalytics.currentCash < 0 ? "#DC2626" : "#22C55E"}
            accent={globalAnalytics.currentCash < 0 ? "danger" : "blue"}
          />
          <MetricCard
            title="Profit Margin"
            value={pct(globalAnalytics.overallMargin)}
            icon={<Target size={13} />}
            trend={globalAnalytics.overallMargin > 0 ? "up" : "down"}
            accent="orange"
          />
          <MetricCard
            title="Net Balance"
            value={money(netBalance)}
            icon={<PiggyBank size={13} />}
            color={netBalance < 0 ? "#DC2626" : "#8A6416"}
            subtext="Cash − Payables + Receivables"
            accent={netBalance < 0 ? "danger" : "blue"}
          />
          <MetricCard
            title="Receivable"
            value={money(totalOutstandingReceivable)}
            icon={<TrendingUp size={13} />}
            color="#15803D"
            accent="orange"
            subtext={`VAT ${money(vatReceivable)} + Due ${money(
              bookingDueReceivable.amount
            )} (${bookingDueReceivable.onlineCount}O/${
              bookingDueReceivable.physicalCount
            }P)`}
            onClick={() => router.push("/gh-command/bookings")}
          />
          <MetricCard
            title="Payable"
            value={money(globalAnalytics.outPayable)}
            icon={<TrendingDown size={13} />}
            color="#B23B3B"
            accent="orange"
            subtext="Owed by GyanHub"
            onClick={() => scrollToLedger("ALL", "OUTSTANDING", "EXPENSE")}
          />
          <MetricCard
            title="Net Profit"
            value={money(allTimeNetProfit)}
            icon={<Landmark size={13} />}
            color="#F37021"
            accent="blue"
            subtext={`Withdrawals ${money(ownerWithdrawn)} + Cash − Payables`}
          />
        </div>
      </section>

      {/* Course Analytics */}
      <section className="min-w-0">
        <div className="mb-2 sm:mb-3.5 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="min-w-0">
              <h2 className="font-sans text-sm sm:text-xl text-[#1B3B8B] font-extrabold truncate">
                Course Analytics
              </h2>
              <p className="text-[11px] sm:text-sm text-[#5A6A85] truncate">
                Revenue vs direct costs (All Time)
              </p>
            </div>
            {expandedCourseId && (
              <button
                onClick={() => setExpandedCourseId(null)}
                className="flex items-center gap-1 text-[#1B3B8B] bg-[#EAF0FC] px-2 py-1 rounded-lg text-[10px] sm:text-xs font-bold hover:bg-[#DCE5F7] shrink-0"
              >
                <ArrowLeft size={12} /> Back
              </button>
            )}
          </div>
          <button
            onClick={() => setShowAccountingView(true)}
            className="flex items-center gap-1 bg-[#1B3B8B] hover:bg-[#142B6F] text-white px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-bold transition-colors shadow-2xs shrink-0"
          >
            <BarChart3 size={13} className="text-[#F37021]" />
            <span>Accounting View</span>
          </button>
        </div>

        {(unresolvedBilling.length > 0 || unmappedPhysicalCount > 0) && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900 flex flex-wrap items-center gap-x-4 gap-y-1">
            {unresolvedBilling.length > 0 && (
              <span>
                <strong>{unresolvedBilling.length}</strong> admission{unresolvedBilling.length === 1 ? "" : "s"} with duplicate active invoices excluded from totals pending reconciliation (not double-counted).
              </span>
            )}
            {unmappedPhysicalCount > 0 && (
              <span>
                <strong>{unmappedPhysicalCount}</strong> physical admission{unmappedPhysicalCount === 1 ? "" : "s"} excluded (course has no linked syllabus).
              </span>
            )}
          </div>
        )}

        {!expandedCourseId ? (
          <div className="rounded-xl border border-[#DCE5F7] bg-white overflow-x-auto shadow-2xs w-full">
            <table className="w-full min-w-[1120px] text-[11px] sm:text-xs text-left">
              <thead className="bg-[#EEF3FC] text-[#1B3B8B] text-[9px] sm:text-[10px] uppercase tracking-wider font-bold border-b border-[#DCE5F7]">
                <tr>
                  <th className="px-3 py-2.5 sticky left-0 bg-[#EEF3FC] z-10">Course</th>
                  <th className="px-2 py-2.5 text-right" title="Total agreed student fees from active orders">Agreed Fees</th>
                  <th className="px-2 py-2.5 text-right" title="Verified revenue received (excludes pending verification)">Verified Rev</th>
                  <th className="px-2 py-2.5 text-right" title="Agreed Student Fees − Verified Payments">Student Due</th>
                  <th className="px-2 py-2.5 text-right" title="Payments pending verification (not counted in verified revenue)">Pending Verif.</th>
                  <th className="px-2 py-2.5 text-right" title="Total tutor remuneration payable (paid + outstanding)">Tutor Payable</th>
                  <th className="px-2 py-2.5 text-right" title="Tutor payments already made">Tutor Paid</th>
                  <th className="px-2 py-2.5 text-right" title="Total Tutor Payable − Tutor Paid">Tutor Due</th>
                  <th className="px-2 py-2.5 text-right" title="Marketing & other direct course costs">Other Direct</th>
                  <th className="px-2 py-2.5 text-right" title="Tutor Payable + Other Direct Costs (incurred)">Total Direct</th>
                  <th className="px-2 py-2.5 text-right" title="Verified Revenue − Actual Direct Costs Paid">Net Cash Surplus</th>
                  <th className="px-3 py-2.5 text-right" title="Agreed Student Fees − Total Incurred Direct Costs">Expected Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBF0FA]">
                {globalAnalytics.courseStats.map((c) => (
                  <tr
                    key={c.id}
                    className="hover:bg-[#F5F8FF] transition-colors cursor-pointer"
                    onClick={() => setExpandedCourseId(c.id)}
                  >
                    <td
                      className="px-3 py-2.5 font-bold text-[#1B3B8B] max-w-[200px] truncate sticky left-0 bg-white"
                      title={c.name}
                    >
                      <span>{c.name}</span>
                      {c.unresolvedDuplicateCount > 0 && (
                        <span
                          className="ml-1.5 inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800"
                          title={`${c.unresolvedDuplicateCount} admission(s) with duplicate active invoices excluded pending reconciliation`}
                        >
                          {c.unresolvedDuplicateCount} dup excl.
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[#334155]">
                      {c.agreedFees !== null ? money(c.agreedFees) : <span className="text-slate-400" title="No linked student order records">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-semibold text-[#1E8F6F]">
                      {money(c.verifiedRevenue)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-amber-700">
                      {c.studentOutstanding !== null ? money(c.studentOutstanding) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-orange-600">
                      {c.pendingVerification > 0 ? money(c.pendingVerification) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[#B23B3B]">
                      {c.hasTutorData ? money(c.tutorPayable) : <span className="text-slate-400" title="No tutor remuneration recorded">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600">
                      {c.hasTutorData ? money(c.tutorPaid) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-rose-600">
                      {c.hasTutorData && c.tutorOutstanding > 0 ? money(c.tutorOutstanding) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[#F37021]">
                      {c.otherDirectCosts > 0 ? money(c.otherDirectCosts) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-semibold text-[#B23B3B]">
                      {c.totalDirectCosts > 0 ? money(c.totalDirectCosts) : <span className="text-slate-400">—</span>}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-right font-mono font-semibold ${
                        c.netCashSurplus >= 0 ? "text-[#1E8F6F]" : "text-[#B23B3B]"
                      }`}
                    >
                      {money(c.netCashSurplus)}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono font-bold ${
                        c.expectedProfit >= 0 ? "text-[#1E8F6F]" : "text-[#B23B3B]"
                      }`}
                    >
                      {money(c.expectedProfit)}
                    </td>
                  </tr>
                ))}
                {globalAnalytics.courseStats.length === 0 && (
                  <tr>
                    <td
                      colSpan={12}
                      className="px-4 py-6 text-center text-xs text-[#5A6A85] font-medium"
                    >
                      No course data yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-xl border border-[#DCE5F7] bg-white overflow-x-auto shadow-2xs w-full">
            <table className="w-full min-w-[1120px] text-[11px] sm:text-xs text-left">
              <thead className="bg-[#EEF3FC] text-[#1B3B8B] text-[9px] sm:text-[10px] uppercase tracking-wider font-bold border-b border-[#DCE5F7]">
                <tr>
                  <th className="px-3 py-2.5 sticky left-0 bg-[#EEF3FC] z-10">Batch</th>
                  <th className="px-2 py-2.5 text-right">Agreed Fees</th>
                  <th className="px-2 py-2.5 text-right">Verified Rev</th>
                  <th className="px-2 py-2.5 text-right">Student Due</th>
                  <th className="px-2 py-2.5 text-right">Pending Verif.</th>
                  <th className="px-2 py-2.5 text-right">Tutor Payable</th>
                  <th className="px-2 py-2.5 text-right">Tutor Paid</th>
                  <th className="px-2 py-2.5 text-right">Tutor Due</th>
                  <th className="px-2 py-2.5 text-right">Other Direct</th>
                  <th className="px-2 py-2.5 text-right">Total Direct</th>
                  <th className="px-2 py-2.5 text-right">Net Cash Surplus</th>
                  <th className="px-3 py-2.5 text-right">Expected Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBF0FA]">
                {expandedCourseBatches.map((b) => (
                  <tr
                    key={b.batch}
                    className="hover:bg-[#F5F8FF] transition-colors"
                  >
                    <td
                      className="px-3 py-2.5 font-bold text-[#1B3B8B] whitespace-nowrap sticky left-0 bg-white"
                      title={b.batch}
                    >
                      <span>{b.batch}</span>
                      {b.unresolvedDuplicateCount > 0 && (
                        <span
                          className="ml-1.5 inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800"
                          title={`${b.unresolvedDuplicateCount} admission(s) with duplicate active invoices excluded pending reconciliation`}
                        >
                          {b.unresolvedDuplicateCount} dup excl.
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[#334155]">
                      {b.agreedFees !== null ? money(b.agreedFees) : <span className="text-slate-400" title="No linked student order records">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-semibold text-[#1E8F6F]">
                      {money(b.verifiedRevenue)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-amber-700">
                      {b.studentOutstanding !== null ? money(b.studentOutstanding) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-orange-600">
                      {b.pendingVerification > 0 ? money(b.pendingVerification) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[#B23B3B]">
                      {b.hasTutorData ? money(b.tutorPayable) : <span className="text-slate-400" title="No tutor remuneration recorded">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600">
                      {b.hasTutorData ? money(b.tutorPaid) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-rose-600">
                      {b.hasTutorData && b.tutorOutstanding > 0 ? money(b.tutorOutstanding) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-[#F37021]">
                      {b.otherDirectCosts > 0 ? money(b.otherDirectCosts) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-semibold text-[#B23B3B]">
                      {b.totalDirectCosts > 0 ? money(b.totalDirectCosts) : <span className="text-slate-400">—</span>}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-right font-mono font-semibold ${
                        b.netCashSurplus >= 0 ? "text-[#1E8F6F]" : "text-[#B23B3B]"
                      }`}
                    >
                      {money(b.netCashSurplus)}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono font-bold ${
                        b.expectedProfit >= 0 ? "text-[#1E8F6F]" : "text-[#B23B3B]"
                      }`}
                    >
                      {money(b.expectedProfit)}
                    </td>
                  </tr>
                ))}
                {expandedCourseBatches.length === 0 && (
                  <tr>
                    <td
                      colSpan={12}
                      className="px-4 py-6 text-center text-xs text-[#5A6A85] font-medium"
                    >
                      No batches for this course.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Financial Trends */}
      <section className="min-w-0">
        <div className="mb-2 sm:mb-3.5">
          <h2 className="font-sans text-sm sm:text-xl text-[#1B3B8B] font-extrabold">
            Financial Trends
          </h2>
          <p className="text-[11px] sm:text-sm text-[#5A6A85]">
            Monthly cash flow &amp; filtered spend (Nepali BS)
          </p>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-6">
          <div className="rounded-xl border border-[#DCE5F7] bg-white p-3 sm:p-5 shadow-2xs min-w-0">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="font-sans text-xs sm:text-lg font-bold text-[#1B3B8B]">
                  Monthly Revenue vs Expense vs Withdrawal
                </h3>
                <p className="text-[10px] text-[#5A6A85]">
                  All Time (BS Months · Nischal, Dipesh &amp; Joint)
                </p>
              </div>
              <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#EEF3FC] border border-[#DCE5F7] text-[#1B3B8B]">
                All Time
              </span>
            </div>
            <div className="h-52 sm:h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={globalAnalytics.monthlyTrends}
                  margin={{ top: 8, right: 6, left: -14, bottom: 10 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#EBF0FA" vertical={false} />
                  <XAxis
                    dataKey="month"
                    tick={{ fontSize: 9, fill: "#5A6A85" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 9, fill: "#5A6A85" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${v / 1000}k`}
                    width={40}
                  />
                  <Tooltip
                    formatter={(v: any) => money(Number(v))}
                    contentStyle={{
                      borderRadius: "8px",
                      border: "1px solid #DCE5F7",
                      fontSize: "11px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Bar
                    dataKey="revenue"
                    name="Revenue"
                    fill="#1E8F6F"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="expense"
                    name="Expense"
                    fill="#F37021"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="withdrawal"
                    name="Withdrawal"
                    fill="#2563EB"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE5F7] bg-white p-3 sm:p-5 shadow-2xs flex flex-col min-w-0">
            <div className="flex flex-col gap-2 mb-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-sans text-xs sm:text-lg font-bold text-[#1B3B8B]">
                    Expense Breakdown
                  </h3>
                  <p className="text-[10px] text-[#5A6A85]">{activeDateRangeLabel}</p>
                </div>
                <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#FFF4EB] border border-[#FFD8BA] text-[#F37021] shrink-0">
                  Filtered
                </span>
              </div>

              <div className="bg-[#F5F8FF] border border-[#DCE5F7] rounded-lg px-2 py-1.5 flex flex-wrap items-center gap-1.5">
                <Calendar size={12} className="text-[#1B3B8B] shrink-0" />
                <span className="text-[10px] uppercase font-bold text-[#1B3B8B]">
                  BS:
                </span>
                <select
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value as DateRangeOption)}
                  className="text-[11px] bg-white border border-[#DCE5F7] rounded-md px-1.5 py-0.5 focus:border-[#F37021] focus:outline-none font-bold text-[#1B3B8B]"
                >
                  <option value="CURRENT_BS_MONTH">{currentBsMonth.label}</option>
                  <option value="PREVIOUS_BS_MONTH">{previousBsMonth.label}</option>
                  <option value="LAST_7_DAYS">7D</option>
                  <option value="LAST_15_DAYS">15D</option>
                  <option value="LAST_3_MONTHS">3M (BS)</option>
                  <option value="LAST_6_MONTHS">6M (BS)</option>
                  <option value="ALL">All</option>
                  <option value="CUSTOM">Custom (BS)</option>
                </select>
                {dateRange === "CUSTOM" && (
                  <div className="flex flex-wrap items-center gap-1.5 bg-white rounded border border-[#DCE5F7] px-2 py-1">
                    <NepaliDateInput
                      compact
                      value={customRange.start}
                      onChange={(ad) =>
                        setCustomRange((c) => ({ ...c, start: ad }))
                      }
                    />
                    <span className="text-[#5A6A85] text-[9px] font-bold">to</span>
                    <NepaliDateInput
                      compact
                      value={customRange.end}
                      onChange={(ad) =>
                        setCustomRange((c) => ({ ...c, end: ad }))
                      }
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="h-52 sm:h-72 w-full">
              {expenseAnalytics.expenseData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <RechartsPieChart>
                    <Pie
                      data={expenseAnalytics.expenseData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={38}
                      outerRadius={62}
                      paddingAngle={2}
                    >
                      {expenseAnalytics.expenseData.map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(v: any) => money(Number(v))}
                      contentStyle={{
                        borderRadius: "8px",
                        border: "1px solid #DCE5F7",
                        fontSize: "11px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                  </RechartsPieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-[#5A6A85] italic">
                  No expenses for {activeDateRangeLabel}.
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Top Batches & Owner Withdrawals */}
      <section className="min-w-0">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-6">
          <div className="min-w-0">
            <div className="mb-2 sm:mb-3.5">
              <h2 className="font-sans text-sm sm:text-xl text-[#1B3B8B] font-extrabold">
                Top Batches
              </h2>
              <p className="text-[11px] sm:text-sm text-[#5A6A85]">
                Tap a batch to inspect its account sheet (All Time)
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE5F7] bg-white shadow-2xs flex flex-col divide-y divide-[#EBF0FA] max-h-[300px] sm:max-h-[380px] overflow-y-auto">
              {globalAnalytics.batchStats.slice(0, 10).map((b) => (
                <div
                  key={`${b.syllabusId}-${b.batch}`}
                  onClick={() => setSelectedBatchSheet(b)}
                  className="px-3 py-2 sm:p-4 flex items-center justify-between hover:bg-[#F5F8FF] cursor-pointer transition-colors"
                >
                  <div className="truncate pr-2 min-w-0">
                    <p className="font-bold text-[#1B3B8B] text-xs sm:text-sm truncate">
                      {b.batch}
                    </p>
                    <p className="text-[10px] text-[#5A6A85] truncate">
                      {b.courseName}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`font-mono font-bold text-xs sm:text-sm ${
                        b.profit >= 0 ? "text-[#1E8F6F]" : "text-[#F37021]"
                      }`}
                    >
                      {money(b.profit)}
                    </p>
                    <p className="text-[9px] font-bold text-[#5A6A85]">
                      {pct(b.revenue > 0 ? b.profit / b.revenue : 0)}
                    </p>
                  </div>
                </div>
              ))}
              {globalAnalytics.batchStats.length === 0 && (
                <div className="p-6 text-center text-xs font-medium text-[#5A6A85]">
                  No batch records.
                </div>
              )}
            </div>
          </div>

          <div className="min-w-0">
            <div className="mb-2 sm:mb-3.5">
              <h2 className="font-sans text-sm sm:text-xl text-[#1B3B8B] font-extrabold">
                Owner Withdrawals
              </h2>
              <p className="text-[11px] sm:text-sm text-[#5A6A85]">
                Profit distribution &amp; joint savings (All Time)
              </p>
            </div>
            <div>
              {(() => {
                const nW = globalAnalytics.nischal.with;
                const dW = globalAnalytics.dipesh.with;
                const jW = globalAnalytics.joint.with;
                const totalWithdrawn = nW + dW + jW;
                // Comparison is strictly between Nischal and Dipesh only
                const diff = Math.abs(nW - dW);
                const behind = nW < dW ? "Nischal" : "Dipesh";
                const pieData = [
                  { name: "Nischal", value: nW, fill: "#F37021" },
                  { name: "Dipesh", value: dW, fill: "#1B3B8B" },
                  { name: "Joint (Savings)", value: jW, fill: "#1E8F6F" },
                ].filter((d) => d.value > 0);
                return (
                  <div
                    className="rounded-xl border border-[#DCE5F7] bg-white p-3 sm:p-5 shadow-2xs cursor-pointer hover:shadow-sm transition-all"
                    onClick={() => scrollToLedger("OWNER_WITHDRAWAL", "CURRENT", "ALL")}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2 border-b border-[#EBF0FA] pb-2">
                      <div className="min-w-0">
                        <h4 className="font-sans font-bold text-xs sm:text-base text-[#1B3B8B] truncate">
                          Total Withdrawals
                        </h4>
                        <p className="text-xs font-mono font-bold text-[#F37021] mt-0.5 truncate">
                          {money(totalWithdrawn)}{" "}
                          <span className="text-[10px] font-sans font-medium text-[#5A6A85]">
                            (N: {money(nW)} · D: {money(dW)} · Joint: {money(jW)})
                          </span>
                        </p>
                      </div>
                      <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#EEF3FC] border border-[#DCE5F7] text-[#1B3B8B] shrink-0">
                        All Time
                      </span>
                    </div>
                    <div className="h-40 sm:h-56 w-full flex justify-center items-center">
                      {pieData.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <RechartsPieChart>
                            <Pie
                              data={pieData}
                              dataKey="value"
                              nameKey="name"
                              innerRadius={36}
                              outerRadius={58}
                              paddingAngle={2}
                            >
                              {pieData.map((d) => (
                                <Cell key={d.name} fill={d.fill} />
                              ))}
                            </Pie>
                            <Tooltip
                              formatter={(v: any) => money(Number(v))}
                              contentStyle={{ borderRadius: "8px", fontSize: "11px" }}
                            />
                            <Legend verticalAlign="bottom" height={26} />
                          </RechartsPieChart>
                        </ResponsiveContainer>
                      ) : (
                        <p className="text-xs font-medium text-[#5A6A85] italic">
                          No withdrawals logged.
                        </p>
                      )}
                    </div>
                    <p
                      className={`text-xs sm:text-sm font-bold text-center mt-1.5 ${
                        diff === 0 ? "text-[#1B3B8B]" : "text-[#F37021]"
                      }`}
                    >
                      {diff === 0
                        ? "हिसाब बराबर छ।"
                        : `${behind} जीले ${money(diff)} लिन बाँकी छ।`}
                    </p>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </section>

      <hr className="border-[#DCE5F7]" />

      {/* Accounting Ledger */}
      <section className="min-w-0">
        <div className="mb-2.5 sm:mb-4" ref={ledgerRef}>
          <h2 className="font-sans text-sm sm:text-xl text-[#1B3B8B] font-extrabold">
            Accounting Ledger
          </h2>
          <p className="text-[11px] sm:text-sm text-[#5A6A85]">
            Post or edit entries (Nepali BS Calendar)
          </p>
        </div>
        <LedgerSection
          rows={allRows}
          setRows={setAllRows}
          syllabi={syllabi}
          supabase={supabase}
          externalCategory={ledgerCategoryFilter}
          setExternalCategory={setLedgerCategoryFilter}
          externalStatus={ledgerStatusFilter}
          setExternalStatus={setLedgerStatusFilter}
          externalType={ledgerTypeFilter}
          setExternalType={setLedgerTypeFilter}
          showUntracedOnly={showUntracedOnly}
          setShowUntracedOnly={setShowUntracedOnly}
        />
      </section>

      {selectedBatchSheet && (
        <BatchAccountSheetModal
          batchItem={selectedBatchSheet}
          allRows={allRows}
          onClose={() => setSelectedBatchSheet(null)}
        />
      )}

      {showAccountingView && (
        <CourseAccountingModal
          allRows={allRows}
          syllabi={syllabi}
          onClose={() => setShowAccountingView(false)}
        />
      )}

      {showReports && (
        <ReportsModal
          allRows={allRows}
          syllabi={syllabi}
          onTutorEdit={handleTutorEdit}
          onClose={() => setShowReports(false)}
        />
      )}
    </motion.div>
  );
}

/* ============================================================================
   CORE FINANCIAL OVERVIEW MODAL (COURSES ONLY WITH BS TIME FILTER)
============================================================================ */

function CourseAccountingModal({
  allRows,
  syllabi,
  onClose,
}: {
  allRows: Transaction[];
  syllabi: Syllabus[];
  onClose: () => void;
}) {
  const currentBsMonth = useMemo(() => getBsMonthByOffset(0), []);
  const previousBsMonth = useMemo(() => getBsMonthByOffset(-1), []);

  const [dateRange, setDateRange] = useState<DateRangeOption>("ALL");
  const [customRange, setCustomRange] = useState({ start: "", end: "" });

  const filteredRows = useMemo(
    () =>
      filterRowsByDateRange(
        allRows,
        dateRange,
        customRange,
        currentBsMonth,
        previousBsMonth
      ),
    [allRows, dateRange, customRange, currentBsMonth, previousBsMonth]
  );

  const activeDateRangeLabel = useMemo(
    () => getDateRangeLabel(dateRange, customRange, currentBsMonth, previousBsMonth),
    [dateRange, customRange, currentBsMonth, previousBsMonth]
  );

  const { courseStats } = useAnalytics(filteredRows, syllabi);

  const courseTotals = useMemo(() => {
    const revenue = courseStats.reduce((s, c) => s + c.revenue, 0);
    const tutor = courseStats.reduce((s, c) => s + c.tutor, 0);
    const marketing = courseStats.reduce((s, c) => s + c.marketing, 0);
    const expenses = tutor + marketing;
    const profit = revenue - expenses;
    return { revenue, tutor, marketing, expenses, profit };
  }, [courseStats]);

  const courseBarData = useMemo(
    () =>
      courseStats.map((c) => ({
        name: c.name.length > 14 ? `${c.name.slice(0, 13)}…` : c.name,
        fullName: c.name,
        revenue: c.revenue,
        expenses: c.tutor + c.marketing,
        profit: c.profit,
      })),
    [courseStats]
  );

  const courseRevenuePie = useMemo(
    () =>
      courseStats
        .filter((c) => c.revenue > 0)
        .map((c) => ({ name: c.name, value: c.revenue })),
    [courseStats]
  );

  const courseExpensePie = useMemo(
    () =>
      [
        { name: "Tutor", value: courseTotals.tutor, fill: "#1B3B8B" },
        { name: "Mktg", value: courseTotals.marketing, fill: "#F37021" },
      ].filter((d) => d.value > 0),
    [courseTotals.tutor, courseTotals.marketing]
  );

  const monthlyCourseCashFlow = useMemo(() => {
    const map = new Map<
      string,
      { month: string; inflow: number; outflow: number; netCashFlow: number }
    >();

    filteredRows.forEach((t) => {
      if (t.accounting_status === "OUTSTANDING") return;
      if (!t.syllabus_id) return;
      const isAllocatedMarketing = t.category === "MARKETING" && t.is_accounting === false;
      const isDirectCoursePnl =
        (t.category === "COURSE_INCOME" || t.category === "TUTOR_PAYMENT") &&
        t.is_accounting === true;

      if (!isAllocatedMarketing && !isDirectCoursePnl) return;

      const bsInfo = toBsMonthLabel(t.transaction_date);
      if (!map.has(bsInfo.key)) {
        map.set(bsInfo.key, {
          month: bsInfo.label,
          inflow: 0,
          outflow: 0,
          netCashFlow: 0,
        });
      }
      const entry = map.get(bsInfo.key)!;
      if (t.category === "COURSE_INCOME") {
        entry.inflow += t.amount;
      } else {
        entry.outflow += t.amount;
      }
      entry.netCashFlow = entry.inflow - entry.outflow;
    });

    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map((x) => x[1]);
  }, [filteredRows]);

  return (
    <div className="fixed inset-0 z-50 bg-[#1B3B8B]/40 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="bg-[#F4F7FC] rounded-xl sm:rounded-2xl shadow-2xl w-full max-w-[98vw] xl:max-w-6xl max-h-[92vh] flex flex-col overflow-hidden border border-[#DCE5F7]">
        <div className="flex items-center justify-between px-3.5 py-3 sm:px-6 sm:py-4 bg-gradient-to-r from-[#1B3B8B] to-[#2552B8] text-white border-b-4 border-[#F37021] shrink-0">
          <div className="min-w-0">
            <p className="text-[9px] font-bold uppercase tracking-[0.22em] text-[#FFB380]">
              Courses Only · {activeDateRangeLabel}
            </p>
            <h2 className="text-sm sm:text-xl font-sans font-extrabold text-white truncate">
              Core Financial Overview
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-white/15 rounded-full text-blue-100 hover:text-white shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Time Filter Bar */}
        <div className="px-3 sm:px-6 py-2.5 bg-white border-b border-[#DCE5F7] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="bg-[#F5F8FF] border border-[#DCE5F7] rounded-lg px-2.5 py-1.5 flex flex-wrap items-center gap-1.5">
            <Calendar size={13} className="text-[#1B3B8B] shrink-0" />
            <span className="text-[10px] uppercase font-bold text-[#1B3B8B]">BS:</span>
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as DateRangeOption)}
              className="text-[11px] bg-white border border-[#DCE5F7] rounded-md px-2 py-0.5 focus:border-[#F37021] focus:outline-none font-bold text-[#1B3B8B]"
            >
              <option value="ALL">All Time</option>
              <option value="CURRENT_BS_MONTH">{currentBsMonth.label}</option>
              <option value="PREVIOUS_BS_MONTH">{previousBsMonth.label}</option>
              <option value="LAST_7_DAYS">7D</option>
              <option value="LAST_15_DAYS">15D</option>
              <option value="LAST_3_MONTHS">3M (BS)</option>
              <option value="LAST_6_MONTHS">6M (BS)</option>
              <option value="CUSTOM">Custom (BS)</option>
            </select>
            {dateRange === "CUSTOM" && (
              <div className="flex flex-wrap items-center gap-1.5 bg-white rounded border border-[#DCE5F7] px-2 py-1">
                <NepaliDateInput
                  compact
                  value={customRange.start}
                  onChange={(ad) => setCustomRange((c) => ({ ...c, start: ad }))}
                />
                <span className="text-[#5A6A85] text-[9px] font-bold">to</span>
                <NepaliDateInput
                  compact
                  value={customRange.end}
                  onChange={(ad) => setCustomRange((c) => ({ ...c, end: ad }))}
                />
              </div>
            )}
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#FFF4EB] border border-[#FFD8BA] text-[#F37021]">
            {activeDateRangeLabel}
          </span>
        </div>

        <div className="overflow-y-auto p-3 sm:p-6 space-y-4 sm:space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4">
            <div className="bg-white border border-[#DCE5F7] border-t-4 border-t-[#1B3B8B] rounded-xl p-3 sm:p-4 shadow-2xs">
              <p className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-[#5A6A85]">
                Course Revenue
              </p>
              <p className="text-base sm:text-xl font-mono font-bold text-[#1B3B8B] mt-0.5">
                {money(courseTotals.revenue)}
              </p>
            </div>
            <div className="bg-white border border-[#DCE5F7] border-t-4 border-t-[#F37021] rounded-xl p-3 sm:p-4 shadow-2xs">
              <p className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-[#5A6A85]">
                Direct Costs
              </p>
              <p className="text-base sm:text-xl font-mono font-bold text-[#F37021] mt-0.5">
                {money(courseTotals.expenses)}
              </p>
              <p className="text-[10px] text-[#5A6A85] font-mono mt-0.5">
                T: {money(courseTotals.tutor)} · M: {money(courseTotals.marketing)}
              </p>
            </div>
            <div className="bg-white border border-[#DCE5F7] border-t-4 border-t-[#1E8F6F] rounded-xl p-3 sm:p-4 shadow-2xs">
              <p className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-[#5A6A85]">
                Net Course Profit
              </p>
              <p
                className={`text-base sm:text-xl font-mono font-bold mt-0.5 ${
                  courseTotals.profit >= 0 ? "text-[#1E8F6F]" : "text-[#B23B3B]"
                }`}
              >
                {money(courseTotals.profit)}
              </p>
              <p className="text-[10px] text-[#5A6A85] font-mono mt-0.5">
                {pct(
                  courseTotals.revenue > 0
                    ? courseTotals.profit / courseTotals.revenue
                    : 0
                )}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
            <div className="bg-white border border-[#DCE5F7] rounded-xl p-3.5 sm:p-5 shadow-2xs">
              <h3 className="font-sans text-xs sm:text-base font-bold text-[#1B3B8B] mb-2">
                Revenue vs Direct Costs vs Profit
              </h3>
              <div className="h-56 sm:h-72 w-full">
                {courseBarData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={courseBarData}
                      margin={{ top: 8, right: 6, left: -12, bottom: 12 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#EBF0FA" vertical={false} />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 9, fill: "#5A6A85" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 9, fill: "#5A6A85" }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => `${v / 1000}k`}
                        width={42}
                      />
                      <Tooltip
                        formatter={(v: any) => money(Number(v))}
                        labelFormatter={(_, payload) =>
                          payload?.[0]?.payload?.fullName || ""
                        }
                        contentStyle={{
                          borderRadius: "8px",
                          border: "1px solid #DCE5F7",
                          fontSize: "11px",
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: 10 }} />
                      <Bar
                        dataKey="revenue"
                        name="Revenue"
                        fill="#1B3B8B"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="expenses"
                        name="Direct Costs"
                        fill="#F37021"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="profit"
                        name="Profit"
                        fill="#1E8F6F"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-[#5A6A85] italic">
                    No course data for {activeDateRangeLabel}.
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white border border-[#DCE5F7] rounded-xl p-3.5 sm:p-5 shadow-2xs">
              <h3 className="font-sans text-xs sm:text-base font-bold text-[#1B3B8B] mb-2">
                Revenue &amp; Cost Split
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col items-center">
                  <p className="text-[10px] font-bold uppercase text-[#1B3B8B]">
                    Revenue
                  </p>
                  <div className="h-48 sm:h-60 w-full">
                    {courseRevenuePie.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <RechartsPieChart>
                          <Pie
                            data={courseRevenuePie}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={32}
                            outerRadius={54}
                            paddingAngle={2}
                          >
                            {courseRevenuePie.map((_, i) => (
                              <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(v: any) => money(Number(v))}
                            contentStyle={{ borderRadius: "8px", fontSize: "10px" }}
                          />
                          <Legend wrapperStyle={{ fontSize: 9 }} />
                        </RechartsPieChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-[10px] text-[#5A6A85] italic">
                        No data.
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-center">
                  <p className="text-[10px] font-bold uppercase text-[#F37021]">
                    Direct Costs
                  </p>
                  <div className="h-48 sm:h-60 w-full">
                    {courseExpensePie.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <RechartsPieChart>
                          <Pie
                            data={courseExpensePie}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={32}
                            outerRadius={54}
                            paddingAngle={3}
                          >
                            {courseExpensePie.map((entry) => (
                              <Cell key={entry.name} fill={entry.fill} />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(v: any) => money(Number(v))}
                            contentStyle={{ borderRadius: "8px", fontSize: "10px" }}
                          />
                          <Legend wrapperStyle={{ fontSize: 9 }} />
                        </RechartsPieChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-[10px] text-[#5A6A85] italic">
                        No data.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#DCE5F7] rounded-xl p-3.5 sm:p-5 shadow-2xs">
            <h3 className="font-sans text-xs sm:text-base font-bold text-[#1B3B8B] mb-2">
              Monthly Course Cash Flow (BS)
            </h3>
            <div className="h-56 sm:h-72 w-full">
              {monthlyCourseCashFlow.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={monthlyCourseCashFlow}
                    margin={{ top: 8, right: 10, left: -12, bottom: 10 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#EBF0FA" vertical={false} />
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 9, fill: "#5A6A85" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 9, fill: "#5A6A85" }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `${v / 1000}k`}
                      width={42}
                    />
                    <Tooltip
                      formatter={(v: any) => money(Number(v))}
                      contentStyle={{
                        borderRadius: "8px",
                        border: "1px solid #DCE5F7",
                        fontSize: "11px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                    <Line
                      type="monotone"
                      dataKey="inflow"
                      name="Inflow"
                      stroke="#1B3B8B"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="outflow"
                      name="Outflow"
                      stroke="#F37021"
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="netCashFlow"
                      name="Net"
                      stroke="#1E8F6F"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-[#5A6A85] italic">
                  No monthly data for {activeDateRangeLabel}.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   ACCOUNTS SUPPORT COMPONENTS
============================================================================ */

function MetricCard({
  title,
  value,
  icon,
  subtext,
  color = "#1B3B8B",
  trend,
  accent = "blue",
  onClick,
}: {
  title: string;
  value: string;
  icon: React.ReactNode;
  subtext?: string;
  color?: string;
  trend?: "up" | "down";
  accent?: "blue" | "orange" | "danger";
  onClick?: () => void;
}) {
  const topBorder =
    accent === "danger"
      ? "border-t-[#DC2626]"
      : accent === "orange"
      ? "border-t-[#F37021]"
      : "border-t-[#1B3B8B]";
  const cardBg =
    accent === "danger" ? "bg-[#FEF2F2] border-[#FECACA]" : "bg-white border-[#DCE5F7]";
  const iconBg =
    accent === "danger"
      ? "bg-[#FEE2E2] text-[#DC2626]"
      : accent === "orange"
      ? "bg-[#FFF4EB] text-[#F37021]"
      : "bg-[#EEF3FC] text-[#1B3B8B]";

  return (
    <div
      className={`rounded-xl border border-t-4 ${cardBg} ${topBorder} p-2.5 sm:p-5 shadow-2xs flex flex-col justify-center min-w-0 transition-all duration-200 ${
        onClick ? "cursor-pointer hover:shadow-sm hover:border-[#F37021]/50" : ""
      }`}
      onClick={onClick}
    >
      <div className="flex justify-between items-center gap-1 mb-1 sm:mb-2 text-[#5A6A85]">
        <span className="text-[9px] sm:text-[11px] font-bold uppercase tracking-tight sm:tracking-wider truncate">
          {title}
        </span>
        <span className={`p-1 sm:p-1.5 rounded-md shrink-0 ${iconBg}`}>{icon}</span>
      </div>
      <div
        className="text-xs sm:text-2xl font-mono font-bold flex items-center gap-1 truncate"
        style={{ color }}
      >
        <span className="truncate">{value}</span>
        {trend === "up" && (
          <TrendingUp size={12} className="text-[#1E8F6F] shrink-0" />
        )}
        {trend === "down" && (
          <TrendingDown size={12} className="text-[#F37021] shrink-0" />
        )}
      </div>
      {subtext && (
        <div className="text-[9px] sm:text-xs text-[#5A6A85] font-medium mt-1 sm:mt-2 leading-tight line-clamp-2">
          {subtext}
        </div>
      )}
    </div>
  );
}

function LedgerSection({
  rows,
  setRows,
  syllabi,
  supabase,
  externalCategory,
  setExternalCategory,
  externalStatus,
  setExternalStatus,
  externalType,
  setExternalType,
  showUntracedOnly,
  setShowUntracedOnly,
}: any) {
  const formRef = useRef<HTMLDivElement>(null);
  const currentBsMonth = useMemo(() => getBsMonthByOffset(0), []);
  const previousBsMonth = useMemo(() => getBsMonthByOffset(-1), []);

  const bsMonthOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    for (let offset = 1; offset >= -14; offset--) {
      const m = getBsMonthByOffset(offset);
      opts.push({ value: m.label, label: m.label });
    }
    return opts;
  }, []);

  const emptyDraft = {
    transaction_date: formatAdYmd(new Date()),
    category: "COURSE_INCOME" as AccountingCategory,
    accounting_status: "CURRENT" as AccountingStatus,
    syllabus_id: "",
    batch_name: "",
    sub_type: "" as AccountingSubType | "",
    amount: "",
    description: "",
    is_accounting: true,
  };

  const [draft, setDraft] = useState(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [ledgerDateRange, setLedgerDateRange] =
    useState<DateRangeOption>("CURRENT_BS_MONTH");
  const [ledgerCustomRange, setLedgerCustomRange] = useState({ start: "", end: "" });

  const rule = CATEGORY_RULES[draft.category];

  const ledgerDateRangeLabel = useMemo(
    () =>
      getDateRangeLabel(
        ledgerDateRange,
        ledgerCustomRange,
        currentBsMonth,
        previousBsMonth
      ),
    [ledgerDateRange, ledgerCustomRange, currentBsMonth, previousBsMonth]
  );

  // Filtered by date, untraced, and status (before type/category) so flow insight pills stay clickable & accurate
  const dateAndStatusRows = useMemo(() => {
    let filtered = filterRowsByDateRange(
      rows,
      ledgerDateRange,
      ledgerCustomRange,
      currentBsMonth,
      previousBsMonth
    );

    if (showUntracedOnly) {
      filtered = filtered.filter((r: Transaction) => !r.is_accounting);
    } else {
      filtered = filtered.filter((r: Transaction) => r.is_accounting);
      if (externalStatus !== "ALL") {
        filtered = filtered.filter(
          (r: Transaction) => r.accounting_status === externalStatus
        );
      }
    }

    return filtered;
  }, [
    rows,
    ledgerDateRange,
    ledgerCustomRange,
    currentBsMonth,
    previousBsMonth,
    showUntracedOnly,
    externalStatus,
  ]);

  const baseFilteredRows = useMemo(() => {
    if (!showUntracedOnly && externalType !== "ALL") {
      return dateAndStatusRows.filter(
        (r: Transaction) => deriveTransactionType(r.category) === externalType
      );
    }
    return dateAndStatusRows;
  }, [dateAndStatusRows, showUntracedOnly, externalType]);

  const visibleRows = useMemo(() => {
    const filtered =
      externalCategory !== "ALL"
        ? baseFilteredRows.filter((r: Transaction) => r.category === externalCategory)
        : baseFilteredRows;

    return filtered
      .slice()
      .sort((a: any, b: any) => (a.transaction_date < b.transaction_date ? 1 : -1));
  }, [baseFilteredRows, externalCategory]);

  // Separate Income, Expense, and Withdrawal (excluding OUTSTANDING unless explicitly filtering OUTSTANDING)
  const flow = useMemo(() => {
    let income = 0;
    let expense = 0;
    let withdrawal = 0;
    dateAndStatusRows.forEach((r: Transaction) => {
      if (externalStatus !== "OUTSTANDING" && r.accounting_status === "OUTSTANDING") {
        return;
      }
      const t = deriveTransactionType(r.category);
      if (t === "INCOME") income += r.amount;
      else if (t === "EXPENSE") expense += r.amount;
      else if (t === "WITHDRAWAL") withdrawal += r.amount;
    });
    return { income, expense, withdrawal };
  }, [dateAndStatusRows, externalStatus]);

  const toggleFlowFilter = (targetType: Exclude<TransactionType, "ALL">) => {
    setShowUntracedOnly(false);
    setExternalCategory("ALL");
    setExternalType(externalType === targetType ? "ALL" : targetType);
  };

  const categoryTotals = useMemo(() => {
    const map = new Map<AccountingCategory, number>();
    baseFilteredRows.forEach((r: Transaction) => {
      map.set(r.category, (map.get(r.category) || 0) + r.amount);
    });
    return CATEGORY_ORDER.filter((cat) => (map.get(cat) || 0) > 0).map((cat) => ({
      category: cat,
      label: CATEGORY_RULES[cat].label,
      total: map.get(cat)!,
    }));
  }, [baseFilteredRows]);

  const headerBracketText = useMemo(() => {
    const parts: string[] = [ledgerDateRangeLabel];
    if (showUntracedOnly) {
      parts.push("Untraced");
    } else {
      if (externalType !== "ALL") {
        parts.push(TYPE_LABELS[externalType as Exclude<TransactionType, "ALL">]);
      }
      if (externalStatus !== "ALL") {
        parts.push(STATUS_LABELS[externalStatus as AccountingStatus]);
      }
    }
    if (externalCategory !== "ALL") {
      parts.push(CATEGORY_RULES[externalCategory as AccountingCategory].label);
    }
    return parts.join(" · ");
  }, [
    ledgerDateRangeLabel,
    showUntracedOnly,
    externalType,
    externalStatus,
    externalCategory,
  ]);

  function handleEdit(tx: Transaction) {
    setEditingId(tx.id);
    setDraft({
      transaction_date: tx.transaction_date,
      category: tx.category,
      accounting_status: tx.accounting_status,
      syllabus_id: tx.syllabus_id ? String(tx.syllabus_id) : "",
      batch_name: tx.batch_name || "",
      sub_type: tx.sub_type || "",
      amount: String(tx.amount),
      description: tx.description || "",
      is_accounting: tx.is_accounting,
    });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleDelete(txId: string) {
    if (!confirm("Delete this transaction?")) return;
    const { error } = await supabase.from("gyanhub_accounting").delete().eq("id", txId);
    if (error) alert("Error deleting: " + error.message);
    else {
      setRows((r: Transaction[]) => r.filter((x) => x.id !== txId));
    }
  }

  function cancelEdit() {
    setEditingId(null);
    setDraft(emptyDraft);
    setError(null);
  }

  function validateTransaction(d: typeof draft) {
    if (rule.requiresSyllabus && !d.syllabus_id.trim())
      return `${rule.label} requires a course.`;
    if (rule.requiresBatch && !d.batch_name.trim())
      return rule.batchIsBsMonth
        ? `${rule.label} requires a Nepali month.`
        : `${rule.label} requires batch name.`;
    if (
      rule.subTypeRequired &&
      (!d.sub_type || !rule.subTypeOptions?.includes(d.sub_type as any))
    )
      return `${rule.label} requires sub-type.`;
    const amt = Number(d.amount);
    if (!d.amount.trim() || Number.isNaN(amt) || amt <= 0)
      return "Amount must be > 0.";
    return null;
  }

  async function handleSubmit() {
    const err = validateTransaction(draft);
    if (err) return setError(err);

    setError(null);
    setIsSubmitting(true);

    const finalIsAccounting = draft.category === "MARKETING" ? draft.is_accounting : true;

    const payload = {
      transaction_date: draft.transaction_date,
      category: draft.category,
      accounting_status: draft.accounting_status,
      syllabus_id: draft.syllabus_id ? Number(draft.syllabus_id) : null,
      batch_name: draft.batch_name || null,
      sub_type: draft.sub_type || null,
      amount: Number(draft.amount),
      description: draft.description || null,
      is_accounting: finalIsAccounting,
    };

    if (editingId) {
      const { data, error: updateError } = await supabase
        .from("gyanhub_accounting")
        .update(payload)
        .eq("id", editingId)
        .select()
        .single();

      if (updateError) {
        setError(updateError.message);
      } else {
        const updatedRow = { ...data, amount: Number(data.amount) } as Transaction;
        setRows((r: Transaction[]) =>
          r.map((prev) => (prev.id === editingId ? updatedRow : prev))
        );
        cancelEdit();
      }
    } else {
      const { data, error: insertError } = await supabase
        .from("gyanhub_accounting")
        .insert([payload])
        .select()
        .single();

      if (insertError) {
        setError(insertError.message);
      } else {
        setRows((r: Transaction[]) => [
          { ...data, amount: Number(data.amount) } as Transaction,
          ...r,
        ]);
        setDraft({
          ...emptyDraft,
          transaction_date: draft.transaction_date,
          category: draft.category,
          batch_name: CATEGORY_RULES[draft.category].batchIsBsMonth
            ? currentBsMonth.label
            : "",
        });
      }
    }

    setIsSubmitting(false);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[310px_1fr] gap-4 sm:gap-6 min-w-0">
      <div
        ref={formRef}
        className="bg-white border border-[#DCE5F7] border-t-4 border-t-[#1B3B8B] rounded-xl p-3 sm:p-5 h-fit shadow-2xs relative min-w-0"
      >
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="font-sans font-bold text-xs sm:text-base text-[#1B3B8B]">
            {editingId ? "Edit Entry" : "New Entry"}
          </h3>
          {editingId && (
            <button
              onClick={cancelEdit}
              className="text-[#5A6A85] hover:bg-[#F5F8FF] p-1 rounded-full"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div className="flex flex-col gap-2 sm:gap-3.5">
          <div className="flex flex-col gap-1 text-[10px] sm:text-xs font-bold">
            <span className="uppercase tracking-wide text-[#5A6A85]">
              Date (Nepali BS)
            </span>
            <NepaliDateInput
              value={draft.transaction_date}
              onChange={(adYmd) =>
                setDraft((d) => ({ ...d, transaction_date: adYmd }))
              }
            />
          </div>

          <label className="flex flex-col gap-1 text-[10px] sm:text-xs font-bold">
            <span className="uppercase tracking-wide text-[#5A6A85]">Category</span>
            <select
              value={draft.category}
              onChange={(e) => {
                const nextCat = e.target.value as AccountingCategory;
                const nextRule = CATEGORY_RULES[nextCat];
                setDraft((d) => ({
                  ...d,
                  category: nextCat,
                  sub_type: "",
                  syllabus_id: nextRule.requiresSyllabus ? d.syllabus_id : "",
                  batch_name: nextRule.batchIsBsMonth
                    ? currentBsMonth.label
                    : nextRule.requiresBatch
                    ? d.batch_name
                    : "",
                }));
              }}
              className="text-xs border border-[#DCE5F7] rounded-lg px-2.5 py-1.5 bg-[#FAFBFD] text-[#1B3B8B] focus:outline-none focus:border-[#F37021]"
            >
              {CATEGORY_ORDER.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_RULES[c].label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-[10px] sm:text-xs font-bold">
            <span className="uppercase tracking-wide text-[#5A6A85]">Status</span>
            <select
              value={draft.accounting_status}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  accounting_status: e.target.value as AccountingStatus,
                }))
              }
              className="text-xs border border-[#DCE5F7] rounded-lg px-2.5 py-1.5 bg-[#FAFBFD] text-[#1B3B8B] focus:outline-none focus:border-[#F37021]"
            >
              <option value="CURRENT">Current</option>
              <option value="PREPAID">Prepaid</option>
              <option value="OUTSTANDING">Outstanding</option>
            </select>
          </label>

          {(rule.requiresSyllabus || draft.category === "MARKETING") && (
            <label className="flex flex-col gap-1 text-[10px] sm:text-xs font-bold">
              <span className="uppercase tracking-wide text-[#5A6A85]">Course</span>
              <select
                value={draft.syllabus_id}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, syllabus_id: e.target.value }))
                }
                className="text-xs border border-[#DCE5F7] rounded-lg px-2.5 py-1.5 bg-[#FAFBFD] text-[#1B3B8B] focus:outline-none focus:border-[#F37021]"
              >
                <option value="">Select Course...</option>
                {syllabi.map((s: Syllabus) => (
                  <option key={s.id} value={s.id}>
                    {s.name || `Course #${s.id}`}
                  </option>
                ))}
              </select>
            </label>
          )}

          {(rule.requiresBatch || draft.category === "MARKETING") && (
            <label className="flex flex-col gap-1 text-[10px] sm:text-xs font-bold">
              <span className="uppercase tracking-wide text-[#5A6A85]">
                {rule.batchIsBsMonth ? "BS Month" : "Batch"}
              </span>
              {rule.batchIsBsMonth ? (
                <select
                  value={draft.batch_name}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, batch_name: e.target.value }))
                  }
                  className="text-xs border border-[#DCE5F7] rounded-lg px-2.5 py-1.5 bg-[#FAFBFD] text-[#1B3B8B] focus:outline-none focus:border-[#F37021]"
                >
                  <option value="">Select Month…</option>
                  {draft.batch_name &&
                    !bsMonthOptions.some((o) => o.value === draft.batch_name) && (
                      <option value={draft.batch_name}>{draft.batch_name}</option>
                    )}
                  {bsMonthOptions.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={draft.batch_name}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, batch_name: e.target.value }))
                  }
                  placeholder="Batch name"
                  className="text-xs border border-[#DCE5F7] rounded-lg px-2.5 py-1.5 bg-[#FAFBFD] text-[#1B3B8B] focus:outline-none focus:border-[#F37021]"
                />
              )}
            </label>
          )}

          {rule.subTypeOptions && (
            <label className="flex flex-col gap-1 text-[10px] sm:text-xs font-bold">
              <span className="uppercase tracking-wide text-[#5A6A85]">Sub-type</span>
              <select
                value={draft.sub_type}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    sub_type: e.target.value as AccountingSubType,
                  }))
                }
                className="text-xs border border-[#DCE5F7] rounded-lg px-2.5 py-1.5 bg-[#FAFBFD] text-[#1B3B8B] focus:outline-none focus:border-[#F37021]"
              >
                <option value="">Select…</option>
                {rule.subTypeOptions.map((s) => (
                  <option key={s} value={s}>
                    {SUB_TYPE_LABELS[s] || s}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex flex-col gap-1 text-[10px] sm:text-xs font-bold">
            <span className="uppercase tracking-wide text-[#5A6A85]">Amount (NPR)</span>
            <input
              type="number"
              min={1}
              value={draft.amount}
              onChange={(e) => setDraft((d) => ({ ...d, amount: e.target.value }))}
              placeholder="0"
              className="font-mono text-xs border border-[#DCE5F7] rounded-lg px-2.5 py-1.5 bg-[#FAFBFD] text-[#1B3B8B] focus:outline-none focus:border-[#F37021]"
            />
          </label>

          <label className="flex flex-col gap-1 text-[10px] sm:text-xs font-bold">
            <span className="uppercase tracking-wide text-[#5A6A85]">Remarks</span>
            <textarea
              value={draft.description}
              onChange={(e) =>
                setDraft((d) => ({ ...d, description: e.target.value }))
              }
              rows={2}
              placeholder="Notes..."
              className="text-xs border border-[#DCE5F7] rounded-lg px-2.5 py-1.5 bg-[#FAFBFD] text-[#1B3B8B] focus:outline-none focus:border-[#F37021] resize-none"
            />
          </label>

          {draft.category === "MARKETING" && (
            <label className="flex items-start gap-2 text-xs pt-0.5 font-bold">
              <input
                type="checkbox"
                checked={draft.is_accounting}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, is_accounting: e.target.checked }))
                }
                className="accent-[#F37021] w-3.5 h-3.5 mt-0.5 shrink-0"
              />
              <span className="text-[#1B3B8B] leading-tight">
                Count in global P&amp;L
                <span className="block text-[10px] text-[#5A6A85] mt-0.5 font-medium">
                  Uncheck for course ROI tracking only.
                </span>
              </span>
            </label>
          )}

          {error && (
            <p className="text-[11px] text-[#B23B3B] bg-[#F3DAD6] border border-[#EAC2BC] rounded-lg px-2.5 py-1.5 flex items-center gap-1 font-bold">
              <AlertTriangle size={13} className="shrink-0" /> {error}
            </p>
          )}

          <div className="flex gap-2 mt-1">
            {editingId && (
              <button
                onClick={cancelEdit}
                disabled={isSubmitting}
                className="flex-1 bg-[#F5F8FF] text-[#1B3B8B] text-xs font-bold rounded-lg py-2 transition-colors hover:bg-[#EAF0FC] border border-[#DCE5F7]"
              >
                Cancel
              </button>
            )}
            <button
              onClick={handleSubmit}
              disabled={isSubmitting}
              className={`flex-[2] bg-[#F37021] text-white text-xs font-bold rounded-lg py-2 transition-colors shadow-2xs ${
                isSubmitting ? "opacity-70" : "hover:bg-[#D95E14]"
              }`}
            >
              {isSubmitting ? "Saving..." : editingId ? "Update" : "Post Entry"}
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#DCE5F7] rounded-xl overflow-hidden shadow-2xs flex flex-col h-fit min-w-0">
        {/* Compact Single-Line Top Header */}
        <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-1.5 bg-[#EEF3FC] border-b border-[#DCE5F7]">
          <p className="text-xs font-bold text-[#1B3B8B] whitespace-nowrap truncate">
            Recent Transactions ({headerBracketText})
          </p>
          <span className="text-[11px] font-mono font-bold text-[#F37021] whitespace-nowrap shrink-0">
            {visibleRows.length}
          </span>
        </div>

        {/* Filter & Flow Controls Bar */}
        <div className="flex flex-col gap-2 px-3 sm:px-4 py-2 sm:py-3 border-b border-[#DCE5F7] bg-[#F8FAFF]">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => toggleFlowFilter("INCOME")}
                title="Click to filter Income transactions"
                className={`text-[11px] font-mono font-bold text-[#1E8F6F] bg-[#DCEEE6] border border-[#C3E3D5] px-2 py-0.5 rounded-md whitespace-nowrap cursor-pointer transition-all hover:bg-[#CFE8DC] ${
                  !showUntracedOnly && externalType === "INCOME"
                    ? "ring-2 ring-[#1E8F6F] ring-offset-1"
                    : ""
                }`}
              >
                ▲ +{money(flow.income)}
              </button>
              <button
                type="button"
                onClick={() => toggleFlowFilter("EXPENSE")}
                title="Click to filter Expense transactions"
                className={`text-[11px] font-mono font-bold text-[#B23B3B] bg-[#F3DAD6] border border-[#EAC2BC] px-2 py-0.5 rounded-md whitespace-nowrap cursor-pointer transition-all hover:bg-[#ECCBC6] ${
                  !showUntracedOnly && externalType === "EXPENSE"
                    ? "ring-2 ring-[#B23B3B] ring-offset-1"
                    : ""
                }`}
              >
                ▼ −{money(flow.expense)}
              </button>
              <button
                type="button"
                onClick={() => toggleFlowFilter("WITHDRAWAL")}
                title="Click to filter Owner Withdrawal transactions"
                className={`inline-flex items-center gap-1 text-[11px] font-mono font-bold text-[#1D4ED8] bg-[#DBEAFE] border border-[#BFDBFE] px-2 py-0.5 rounded-md whitespace-nowrap cursor-pointer transition-all hover:bg-[#BFDBFE] ${
                  !showUntracedOnly && externalType === "WITHDRAWAL"
                    ? "ring-2 ring-[#2563EB] ring-offset-1"
                    : ""
                }`}
              >
                <Wallet size={11} className="shrink-0" />
                <span>{money(flow.withdrawal)}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <label
                className={`flex items-center gap-1 text-xs font-bold border rounded-md px-2 py-1 cursor-pointer select-none whitespace-nowrap transition-colors ${
                  showUntracedOnly
                    ? "bg-[#FFF4EB] text-[#F37021] border-[#F37021]"
                    : "bg-white text-[#1B3B8B] border-[#DCE5F7] hover:bg-[#EEF3FC]"
                }`}
              >
                <input
                  type="checkbox"
                  checked={showUntracedOnly}
                  onChange={(e) => {
                    setShowUntracedOnly(e.target.checked);
                    setExternalCategory("ALL");
                  }}
                  className="accent-[#F37021] w-3 h-3"
                />
                <span>Untraced Expenses</span>
              </label>

              <select
                value={ledgerDateRange}
                onChange={(e) =>
                  setLedgerDateRange(e.target.value as DateRangeOption)
                }
                className="text-xs font-bold border border-[#DCE5F7] rounded-md px-2 py-1 bg-white focus:outline-none focus:border-[#F37021] text-[#1B3B8B]"
              >
                <option value="CURRENT_BS_MONTH">{currentBsMonth.label}</option>
                <option value="PREVIOUS_BS_MONTH">{previousBsMonth.label}</option>
                <option value="LAST_7_DAYS">7D</option>
                <option value="LAST_15_DAYS">15D</option>
                <option value="LAST_3_MONTHS">3M (BS)</option>
                <option value="LAST_6_MONTHS">6M (BS)</option>
                <option value="ALL">All</option>
                <option value="CUSTOM">Custom (BS)</option>
              </select>

              {ledgerDateRange === "CUSTOM" && (
                <div className="flex flex-wrap items-center gap-1.5 bg-white rounded-md border border-[#DCE5F7] px-2 py-1">
                  <NepaliDateInput
                    compact
                    value={ledgerCustomRange.start}
                    onChange={(ad) =>
                      setLedgerCustomRange((c) => ({ ...c, start: ad }))
                    }
                  />
                  <span className="text-[#5A6A85] text-[10px] font-bold">to</span>
                  <NepaliDateInput
                    compact
                    value={ledgerCustomRange.end}
                    onChange={(ad) =>
                      setLedgerCustomRange((c) => ({ ...c, end: ad }))
                    }
                  />
                </div>
              )}

              {!showUntracedOnly && (
                <>
                  <select
                    value={externalType}
                    onChange={(e) =>
                      setExternalType(e.target.value as TransactionType | "ALL")
                    }
                    className="text-xs font-bold border border-[#DCE5F7] rounded-md px-2 py-1 bg-white text-[#1B3B8B] focus:outline-none focus:border-[#F37021]"
                  >
                    <option value="ALL">All Types</option>
                    <option value="INCOME">Income</option>
                    <option value="EXPENSE">Expense</option>
                    <option value="INVESTMENT">Investment</option>
                    <option value="WITHDRAWAL">Withdrawal</option>
                  </select>
                  <select
                    value={externalStatus}
                    onChange={(e) =>
                      setExternalStatus(e.target.value as AccountingStatus | "ALL")
                    }
                    className="text-xs font-bold border border-[#DCE5F7] rounded-md px-2 py-1 bg-white text-[#1B3B8B] focus:outline-none focus:border-[#F37021]"
                  >
                    <option value="ALL">All Status</option>
                    <option value="CURRENT">Current</option>
                    <option value="OUTSTANDING">Outstanding</option>
                    <option value="PREPAID">Prepaid</option>
                  </select>
                </>
              )}
            </div>
          </div>

          {categoryTotals.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 w-full pt-1.5 border-t border-[#EBF0FA]">
              {categoryTotals.map((ct) => {
                const isSelected = externalCategory === ct.category;
                return (
                  <button
                    key={ct.category}
                    type="button"
                    onClick={() =>
                      setExternalCategory(isSelected ? "ALL" : ct.category)
                    }
                    className={`text-[9px] sm:text-[10px] px-2 py-0.5 rounded-full font-bold font-mono border transition-all cursor-pointer flex items-center gap-1 ${
                      CATEGORY_PILL_STYLES[ct.category]
                    } ${
                      isSelected
                        ? "ring-2 ring-[#1B3B8B] ring-offset-1"
                        : externalCategory !== "ALL"
                        ? "opacity-55 hover:opacity-100"
                        : ""
                    }`}
                  >
                    <span>
                      {ct.label}: {money(ct.total)}
                    </span>
                    {isSelected && <X size={9} className="shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="max-h-[540px] overflow-y-auto w-full">
          <div className="flex flex-col gap-1.5 sm:gap-2 p-2 sm:p-4">
            {visibleRows.map((r: Transaction) => {
              const type = deriveTransactionType(r.category);
              const isExpense = type === "EXPENSE";
              const isWithdrawal = type === "WITHDRAWAL";
              const rowStyle = !r.is_accounting
                ? "ring-1 ring-[#F37021] border-[#FFD8BA] bg-[#FFFBF7]"
                : "border-[#DCE5F7] hover:border-[#B9CCF0]";

              let courseName = "";
              if (r.syllabus_id) {
                const s = syllabi.find((s: Syllabus) => s.id === r.syllabus_id);
                courseName = s ? s.name : `Course #${r.syllabus_id}`;
              }
              const exactBsDate = toExactBsDateLabel(r.transaction_date);

              return (
                <div
                  key={r.id}
                  className={`group bg-white border rounded-lg sm:rounded-xl p-2 sm:p-4 flex items-center justify-between gap-2 sm:gap-4 transition-all ${rowStyle} border-l-4 ${
                    isWithdrawal
                      ? "border-l-[#2563EB]"
                      : isExpense
                      ? "border-l-[#B23B3B]"
                      : "border-l-[#1E8F6F]"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="font-bold text-[#1E293B] text-xs sm:text-sm">
                        {CATEGORY_RULES[r.category].label}
                      </span>
                      {r.sub_type && (
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                            r.sub_type === "ONLINE" || r.sub_type === "OFFICE"
                              ? "bg-[#EAF0FC] text-[#1B3B8B]"
                              : r.sub_type === "PHYSICAL" || r.sub_type === "PARKING"
                              ? "bg-[#FFF4EB] text-[#F37021]"
                              : r.sub_type === "JOINT"
                              ? "bg-[#DCEEE6] text-[#1E8F6F]"
                              : r.sub_type === "PIYUSH" || r.sub_type === "PRIYA_MAM"
                              ? "bg-purple-100 text-purple-800"
                              : "bg-[#EEF3FC] text-[#1B3B8B]"
                          }`}
                        >
                          {SUB_TYPE_LABELS[r.sub_type] || r.sub_type}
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
                    <p className="text-[10px] sm:text-xs font-semibold text-[#5A6A85] truncate mt-0.5">
                      {exactBsDate} BS
                      {courseName ? ` · ${courseName}` : ""}
                      {r.batch_name ? ` (${r.batch_name})` : ""}
                    </p>
                    {r.description && (
                      <p className="text-[10px] text-[#334155] truncate mt-0.5">
                        {r.description}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                    <p
                      className={`font-mono font-bold text-xs sm:text-base whitespace-nowrap ${
                        isWithdrawal
                          ? "text-[#1D4ED8]"
                          : isExpense
                          ? "text-[#B23B3B]"
                          : "text-[#1E8F6F]"
                      }`}
                    >
                      {isWithdrawal || isExpense ? "−" : "+"}
                      {money(r.amount)}
                    </p>
                    <div className="flex items-center gap-0.5">
                      <button
                        onClick={() => handleEdit(r)}
                        className="p-1 text-[#5A6A85] hover:bg-[#EEF3FC] hover:text-[#1B3B8B] rounded"
                        title="Edit"
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        onClick={() => handleDelete(r.id)}
                        className="p-1 text-[#B23B3B] hover:bg-[#F3DAD6] rounded"
                        title="Delete"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
            {visibleRows.length === 0 && (
              <div className="p-6 text-center text-xs font-medium text-[#5A6A85]">
                No transactions found.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   REPORTS MODAL (Remarks in all reports beside Monthly P&L & Cash Flow)
============================================================================ */

function ReportsModal({
  allRows,
  syllabi,
  onClose,
  onTutorEdit,
}: {
  allRows: Transaction[];
  syllabi: Syllabus[];
  onClose: () => void;
  onTutorEdit: (
    syllabusId: number,
    batch: string,
    kind: "PAID" | "OUTSTANDING",
    newTotal: number
  ) => Promise<void>;
}) {
  const [activeTab, setActiveTab] = useState(0);
  const [saving, setSaving] = useState(false);

  const currentBsMonth = useMemo(() => getBsMonthByOffset(0), []);

  const REPORT_LIST = [
    { id: 0, title: "Tutor Dues", question: "Paid vs owed" },
    { id: 1, title: "Withdrawals", question: "Nischal, Dipesh & Joint" },
    { id: 2, title: "Rent", question: "Monthly rent" },
    { id: 3, title: "Salary", question: "Monthly salary" },
    { id: 4, title: "Monthly P&L", question: "Income, expenses & margin" },
    { id: 5, title: "Cash Flow", question: "Opening & closing cash" },
  ];

  // Tab 0 (Tutor Dues): keeps OUTSTANDING so due payments are visible & editable here
  const tutorRows = useMemo(() => {
    const map = new Map<
      string,
      {
        syllabusId: number;
        courseName: string;
        batch: string;
        totalPaid: number;
        outstanding: number;
        lastDate: string;
        remarks: string[];
      }
    >();
    allRows
      .filter((x) => x.category === "TUTOR_PAYMENT" && x.syllabus_id && x.batch_name)
      .forEach((tx) => {
        const key = `${tx.syllabus_id}-${tx.batch_name}`;
        if (!map.has(key)) {
          const courseName =
            syllabi.find((s) => s.id === tx.syllabus_id)?.name ||
            `Course #${tx.syllabus_id}`;
          map.set(key, {
            syllabusId: tx.syllabus_id!,
            courseName,
            batch: tx.batch_name!,
            totalPaid: 0,
            outstanding: 0,
            lastDate: tx.transaction_date,
            remarks: [],
          });
        }
        const b = map.get(key)!;
        if (tx.accounting_status === "OUTSTANDING") b.outstanding += tx.amount;
        else b.totalPaid += tx.amount;
        if (tx.transaction_date > b.lastDate) b.lastDate = tx.transaction_date;
        if (tx.description && tx.description.trim()) {
          const clean = tx.description.trim();
          if (!b.remarks.includes(clean)) b.remarks.push(clean);
        }
      });
    return Array.from(map.values()).sort((a, b) => b.lastDate.localeCompare(a.lastDate));
  }, [allRows, syllabi]);

  const totalOutstanding = tutorRows.reduce((s, r) => s + r.outstanding, 0);

  const settledRows = useMemo(
    () => allRows.filter((r) => r.accounting_status !== "OUTSTANDING"),
    [allRows]
  );

  const owners = useMemo(() => {
    const sum = (cat: AccountingCategory, who: string) =>
      settledRows
        .filter((r) => r.category === cat && r.sub_type === who)
        .reduce((s, r) => s + r.amount, 0);
    const n = {
      with: sum("OWNER_WITHDRAWAL", "NISCHAL"),
      inv: sum("OWNER_INVESTMENT", "NISCHAL"),
    };
    const d = {
      with: sum("OWNER_WITHDRAWAL", "DIPESH"),
      inv: sum("OWNER_INVESTMENT", "DIPESH"),
    };
    const j = {
      with: sum("OWNER_WITHDRAWAL", "JOINT"),
    };
    // Comparison is strictly between Nischal and Dipesh only
    const diff = n.with - d.with;
    const leader = diff > 0 ? "Nischal" : diff < 0 ? "Dipesh" : null;
    const behind = leader === "Nischal" ? "Dipesh" : leader === "Dipesh" ? "Nischal" : null;
    return { n, d, j, diff, leader, behind, totalWithdrawn: n.with + d.with + j.with };
  }, [settledRows]);

  const withs = settledRows
    .filter((x) => x.category === "OWNER_WITHDRAWAL")
    .sort((a, b) => (a.transaction_date < b.transaction_date ? 1 : -1));

  const rentRows = useMemo(
    () =>
      settledRows
        .filter((x) => x.category === "RENT")
        .sort((a, b) => (a.transaction_date < b.transaction_date ? 1 : -1)),
    [settledRows]
  );

  const isCurrentMonthRentPaid = useMemo(
    () => rentRows.some((r) => matchesBsMonth(r, currentBsMonth)),
    [rentRows, currentBsMonth]
  );
  const totalRentPaid = rentRows.reduce((s, r) => s + r.amount, 0);

  const salaryRows = useMemo(
    () =>
      settledRows
        .filter((x) => x.category === "SALARY")
        .sort((a, b) => (a.transaction_date < b.transaction_date ? 1 : -1)),
    [settledRows]
  );

  const isCurrentMonthSalaryPaid = useMemo(
    () => salaryRows.some((r) => matchesBsMonth(r, currentBsMonth)),
    [salaryRows, currentBsMonth]
  );
  const totalSalaryPaid = salaryRows.reduce((s, r) => s + r.amount, 0);

  // 1. Monthly Profit & Loss Statement (by BS Month, is_accounting === true, excludes OUTSTANDING & OWNER_WITHDRAWAL)
  const monthlyPnl = useMemo(() => {
    const PNL_INCOME: AccountingCategory[] = ["COURSE_INCOME", "OTHER_INCOME"];
    const PNL_EXPENSE: AccountingCategory[] = [
      "TUTOR_PAYMENT",
      "SALARY",
      "RENT",
      "OFFICE_EXPENSE",
      "MISCELLANEOUS",
      "MARKETING",
    ];
    const acct = settledRows.filter(
      (r) =>
        r.is_accounting === true &&
        (PNL_INCOME.includes(r.category) || PNL_EXPENSE.includes(r.category))
    );

    const monthMap = new Map<
      string,
      {
        key: string;
        label: string;
        COURSE_INCOME: number;
        OTHER_INCOME: number;
        TUTOR_PAYMENT: number;
        SALARY: number;
        RENT: number;
        MARKETING: number;
        OFFICE_EXPENSE: number;
        MISCELLANEOUS: number;
      }
    >();

    acct.forEach((tx) => {
      const bs = toBsMonthLabel(tx.transaction_date);
      if (!monthMap.has(bs.key)) {
        monthMap.set(bs.key, {
          key: bs.key,
          label: bs.label,
          COURSE_INCOME: 0,
          OTHER_INCOME: 0,
          TUTOR_PAYMENT: 0,
          SALARY: 0,
          RENT: 0,
          MARKETING: 0,
          OFFICE_EXPENSE: 0,
          MISCELLANEOUS: 0,
        });
      }
      const entry = monthMap.get(bs.key)!;
      if (tx.category in entry) {
        (entry as any)[tx.category] += tx.amount;
      }
    });

    const months = Array.from(monthMap.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((m) => {
        const totalIncome = m.COURSE_INCOME + m.OTHER_INCOME;
        const totalExpense =
          m.TUTOR_PAYMENT +
          m.SALARY +
          m.RENT +
          m.MARKETING +
          m.OFFICE_EXPENSE +
          m.MISCELLANEOUS;
        const netProfit = totalIncome - totalExpense;
        const margin = totalIncome > 0 ? netProfit / totalIncome : 0;
        return { ...m, totalIncome, totalExpense, netProfit, margin };
      });

    const totals = months.reduce(
      (acc, m) => ({
        COURSE_INCOME: acc.COURSE_INCOME + m.COURSE_INCOME,
        OTHER_INCOME: acc.OTHER_INCOME + m.OTHER_INCOME,
        totalIncome: acc.totalIncome + m.totalIncome,
        TUTOR_PAYMENT: acc.TUTOR_PAYMENT + m.TUTOR_PAYMENT,
        SALARY: acc.SALARY + m.SALARY,
        RENT: acc.RENT + m.RENT,
        MARKETING: acc.MARKETING + m.MARKETING,
        OFFICE_EXPENSE: acc.OFFICE_EXPENSE + m.OFFICE_EXPENSE,
        MISCELLANEOUS: acc.MISCELLANEOUS + m.MISCELLANEOUS,
        totalExpense: acc.totalExpense + m.totalExpense,
        netProfit: acc.netProfit + m.netProfit,
      }),
      {
        COURSE_INCOME: 0,
        OTHER_INCOME: 0,
        totalIncome: 0,
        TUTOR_PAYMENT: 0,
        SALARY: 0,
        RENT: 0,
        MARKETING: 0,
        OFFICE_EXPENSE: 0,
        MISCELLANEOUS: 0,
        totalExpense: 0,
        netProfit: 0,
      }
    );

    const totalMargin =
      totals.totalIncome > 0 ? totals.netProfit / totals.totalIncome : 0;

    const latest = months.length > 0 ? months[months.length - 1] : null;
    const prev = months.length > 1 ? months[months.length - 2] : null;

    const calcVsPrev = (curVal: number, prevVal: number | undefined): string => {
      if (prevVal === undefined || prevVal === 0) return "—";
      const diffPct = ((curVal - prevVal) / Math.abs(prevVal)) * 100;
      return `${diffPct >= 0 ? "+" : ""}${diffPct.toFixed(1)}%`;
    };

    const vsPrevMap = {
      COURSE_INCOME: calcVsPrev(latest?.COURSE_INCOME ?? 0, prev?.COURSE_INCOME),
      OTHER_INCOME: calcVsPrev(latest?.OTHER_INCOME ?? 0, prev?.OTHER_INCOME),
      totalIncome: calcVsPrev(latest?.totalIncome ?? 0, prev?.totalIncome),
      TUTOR_PAYMENT: calcVsPrev(latest?.TUTOR_PAYMENT ?? 0, prev?.TUTOR_PAYMENT),
      SALARY: calcVsPrev(latest?.SALARY ?? 0, prev?.SALARY),
      RENT: calcVsPrev(latest?.RENT ?? 0, prev?.RENT),
      MARKETING: calcVsPrev(latest?.MARKETING ?? 0, prev?.MARKETING),
      OFFICE_EXPENSE: calcVsPrev(latest?.OFFICE_EXPENSE ?? 0, prev?.OFFICE_EXPENSE),
      MISCELLANEOUS: calcVsPrev(latest?.MISCELLANEOUS ?? 0, prev?.MISCELLANEOUS),
      totalExpense: calcVsPrev(latest?.totalExpense ?? 0, prev?.totalExpense),
      netProfit: calcVsPrev(latest?.netProfit ?? 0, prev?.netProfit),
      margin:
        latest && prev
          ? `${((latest.margin - prev.margin) * 100) >= 0 ? "+" : ""}${(
              (latest.margin - prev.margin) *
              100
            ).toFixed(1)}pp`
          : "—",
    };

    return { months, totals, totalMargin, vsPrevMap };
  }, [settledRows]);

  // 2. Cash Flow Statement with Opening & Closing Balance (accounting_status === "CURRENT" & is_accounting === true)
  const cashFlowStatement = useMemo(() => {
    const currentAcct = allRows.filter(
      (r) => r.is_accounting === true && r.accounting_status === "CURRENT"
    );

    const monthMap = new Map<
      string,
      {
        key: string;
        label: string;
        opCourseIncome: number;
        opOtherIncome: number;
        opTutor: number;
        opSalary: number;
        opRent: number;
        opOtherExpense: number;
        finInvestment: number;
        finWithdrawal: number;
      }
    >();

    currentAcct.forEach((tx) => {
      const bs = toBsMonthLabel(tx.transaction_date);
      if (!monthMap.has(bs.key)) {
        monthMap.set(bs.key, {
          key: bs.key,
          label: bs.label,
          opCourseIncome: 0,
          opOtherIncome: 0,
          opTutor: 0,
          opSalary: 0,
          opRent: 0,
          opOtherExpense: 0,
          finInvestment: 0,
          finWithdrawal: 0,
        });
      }
      const m = monthMap.get(bs.key)!;
      if (tx.category === "COURSE_INCOME") m.opCourseIncome += tx.amount;
      else if (tx.category === "OTHER_INCOME") m.opOtherIncome += tx.amount;
      else if (tx.category === "TUTOR_PAYMENT") m.opTutor += tx.amount;
      else if (tx.category === "SALARY") m.opSalary += tx.amount;
      else if (tx.category === "RENT") m.opRent += tx.amount;
      else if (
        tx.category === "OFFICE_EXPENSE" ||
        tx.category === "MISCELLANEOUS" ||
        tx.category === "MARKETING"
      ) {
        m.opOtherExpense += tx.amount;
      } else if (tx.category === "OWNER_INVESTMENT") m.finInvestment += tx.amount;
      else if (tx.category === "OWNER_WITHDRAWAL") m.finWithdrawal += tx.amount;
    });

    const sorted = Array.from(monthMap.values()).sort((a, b) =>
      a.key.localeCompare(b.key)
    );

    let runningCash = 0;
    return sorted.map((m) => {
      const openingCash = runningCash;
      const operatingNet =
        m.opCourseIncome +
        m.opOtherIncome -
        (m.opTutor + m.opSalary + m.opRent + m.opOtherExpense);
      const financingNet = m.finInvestment - m.finWithdrawal;
      const netInflow = operatingNet + financingNet;
      const closingCash = openingCash + netInflow;
      runningCash = closingCash;

      return {
        ...m,
        openingCash,
        operatingNet,
        financingNet,
        netInflow,
        closingCash,
      };
    });
  }, [allRows]);

  const handleExportPnlCsv = () => {
    const headers = [
      "Line Item",
      ...monthlyPnl.months.map((m) => m.label),
      "Total",
      "vs Previous Month",
    ];
    const rowsData: (string | number)[][] = [
      [
        "Course income",
        ...monthlyPnl.months.map((m) => m.COURSE_INCOME),
        monthlyPnl.totals.COURSE_INCOME,
        monthlyPnl.vsPrevMap.COURSE_INCOME,
      ],
      [
        "Other income",
        ...monthlyPnl.months.map((m) => m.OTHER_INCOME),
        monthlyPnl.totals.OTHER_INCOME,
        monthlyPnl.vsPrevMap.OTHER_INCOME,
      ],
      [
        "Total Income",
        ...monthlyPnl.months.map((m) => m.totalIncome),
        monthlyPnl.totals.totalIncome,
        monthlyPnl.vsPrevMap.totalIncome,
      ],
      [
        "Tutor",
        ...monthlyPnl.months.map((m) => m.TUTOR_PAYMENT),
        monthlyPnl.totals.TUTOR_PAYMENT,
        monthlyPnl.vsPrevMap.TUTOR_PAYMENT,
      ],
      [
        "Salary",
        ...monthlyPnl.months.map((m) => m.SALARY),
        monthlyPnl.totals.SALARY,
        monthlyPnl.vsPrevMap.SALARY,
      ],
      [
        "Rent",
        ...monthlyPnl.months.map((m) => m.RENT),
        monthlyPnl.totals.RENT,
        monthlyPnl.vsPrevMap.RENT,
      ],
      [
        "Marketing",
        ...monthlyPnl.months.map((m) => m.MARKETING),
        monthlyPnl.totals.MARKETING,
        monthlyPnl.vsPrevMap.MARKETING,
      ],
      [
        "Office",
        ...monthlyPnl.months.map((m) => m.OFFICE_EXPENSE),
        monthlyPnl.totals.OFFICE_EXPENSE,
        monthlyPnl.vsPrevMap.OFFICE_EXPENSE,
      ],
      [
        "Misc",
        ...monthlyPnl.months.map((m) => m.MISCELLANEOUS),
        monthlyPnl.totals.MISCELLANEOUS,
        monthlyPnl.vsPrevMap.MISCELLANEOUS,
      ],
      [
        "Total Expenses",
        ...monthlyPnl.months.map((m) => m.totalExpense),
        monthlyPnl.totals.totalExpense,
        monthlyPnl.vsPrevMap.totalExpense,
      ],
      [
        "Net Profit",
        ...monthlyPnl.months.map((m) => m.netProfit),
        monthlyPnl.totals.netProfit,
        monthlyPnl.vsPrevMap.netProfit,
      ],
      [
        "Margin %",
        ...monthlyPnl.months.map((m) => pct(m.margin)),
        pct(monthlyPnl.totalMargin),
        monthlyPnl.vsPrevMap.margin,
      ],
    ];
    downloadCsvFile("gyanhub-monthly-pnl.csv", headers, rowsData);
  };

  const handleExportCashFlowCsv = () => {
    const headers = [
      "BS Month",
      "Opening Cash",
      "Course & Other Income",
      "Tutor, Salary, Rent & Other Exp",
      "Operating Cash Flow",
      "Owner Investment",
      "Owner Withdrawal",
      "Financing Cash Flow",
      "Net Inflow",
      "Closing Cash",
    ];
    const rowsData = cashFlowStatement.map((m) => [
      m.label,
      m.openingCash,
      m.opCourseIncome + m.opOtherIncome,
      m.opTutor + m.opSalary + m.opRent + m.opOtherExpense,
      m.operatingNet,
      m.finInvestment,
      m.finWithdrawal,
      m.financingNet,
      m.netInflow,
      m.closingCash,
    ]);
    downloadCsvFile("gyanhub-cash-flow-statement.csv", headers, rowsData);
  };

  const handleEdit = async (
    r: (typeof tutorRows)[number],
    kind: "PAID" | "OUTSTANDING",
    val: number,
    old: number
  ) => {
    if (Number.isNaN(val) || val < 0 || val === old) return;
    setSaving(true);
    await onTutorEdit(r.syllabusId, r.batch, kind, val);
    setSaving(false);
  };

  const numInput =
    "bg-transparent border-b border-[#DCE5F7] focus:border-[#F37021] focus:outline-none text-right font-mono font-bold text-[10px] sm:text-xs w-full";

  return (
    <div className="fixed inset-0 z-50 bg-[#1B3B8B]/40 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-xl sm:rounded-2xl shadow-2xl w-full max-w-[98vw] md:max-w-5xl max-h-[90vh] flex flex-col overflow-hidden border border-[#DCE5F7]">
        <div className="flex items-center justify-between p-2.5 sm:p-5 border-b border-[#DCE5F7] bg-[#F8FAFF] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <GyanHubFrameBrand />
            <h2 className="text-sm sm:text-xl font-sans font-extrabold text-[#1B3B8B] truncate">
              Reports {saving && "· saving..."}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-[#EEF3FC] rounded-full text-[#5A6A85] shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-col md:flex-row flex-1 overflow-hidden min-w-0">
          {/* Responsive 3x2 grid on mobile, vertical sidebar on desktop */}
          <div className="w-full md:w-1/4 border-b md:border-b-0 md:border-r border-[#DCE5F7] bg-[#F4F7FC] shrink-0 grid grid-cols-3 md:flex md:flex-col">
            {REPORT_LIST.map((r) => (
              <button
                key={r.id}
                onClick={() => setActiveTab(r.id)}
                className={`min-w-0 text-left px-2 py-2 md:p-3.5 border-r border-b md:border-r-0 border-[#DCE5F7] ${
                  activeTab === r.id
                    ? "bg-white border-b-2 border-b-[#F37021] md:border-b md:border-l-4 md:border-l-[#F37021]"
                    : "hover:bg-white/60"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`font-bold text-[10px] sm:text-xs md:text-sm truncate ${
                      activeTab === r.id ? "text-[#1B3B8B]" : "text-[#5A6A85]"
                    }`}
                  >
                    {r.title}
                  </span>
                  {((r.id === 2 && !isCurrentMonthRentPaid) ||
                    (r.id === 3 && !isCurrentMonthSalaryPaid)) && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#F37021] animate-ping shrink-0" />
                  )}
                </div>
                <div className="text-[9px] text-[#64748B] truncate mt-0.5 hidden sm:block">
                  {r.question}
                </div>
              </button>
            ))}
          </div>

          <div className="w-full md:w-3/4 bg-white overflow-y-auto p-2.5 sm:p-6 min-w-0">
            {/* Tab 0: Tutor Dues (Shows Remarks) */}
            {activeTab === 0 && (
              <div className="space-y-2.5 sm:space-y-3 min-w-0">
                <div className="bg-[#FFF4EB] border border-[#FFD8BA] rounded-lg px-3 py-2 flex justify-between items-center gap-2">
                  <span className="text-[10px] sm:text-xs font-bold uppercase text-[#F37021]">
                    Total Due
                  </span>
                  <span className="font-mono text-xs sm:text-lg font-bold text-[#F37021] truncate">
                    {money(totalOutstanding)}
                  </span>
                </div>
                <div className="rounded-lg border border-[#DCE5F7] overflow-hidden w-full">
                  <table className="w-full table-fixed text-[10px] sm:text-xs">
                    <thead className="bg-[#EEF3FC] text-[#1B3B8B] text-[8px] sm:text-[10px] uppercase font-bold">
                      <tr>
                        <th className="w-[24%] px-1.5 sm:px-2 py-2 text-left">Batch</th>
                        <th className="w-[14%] px-0.5 sm:px-1.5 py-2 text-right">Fee</th>
                        <th className="w-[15%] px-0.5 sm:px-1.5 py-2 text-right">Paid</th>
                        <th className="w-[15%] px-0.5 sm:px-1.5 py-2 text-right">Due</th>
                        <th className="w-[17%] px-1 sm:px-2 py-2 text-left">Remarks</th>
                        <th className="w-[15%] px-1 sm:px-2 py-2 text-center">Month</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBF0FA]">
                      {tutorRows.map((row) => {
                        const k = `${row.syllabusId}-${row.batch}`;
                        const remarksText = row.remarks.join(" · ");
                        return (
                          <tr key={k}>
                            <td className="px-1.5 sm:px-2 py-2 font-bold truncate">
                              <p className="text-[#1B3B8B] truncate">{row.courseName}</p>
                              <p className="text-[9px] sm:text-[10px] text-[#F37021] truncate">
                                {row.batch}
                              </p>
                            </td>
                            <td className="px-0.5 sm:px-1.5 py-2 text-right font-mono font-bold truncate">
                              {money(row.totalPaid + row.outstanding)}
                            </td>
                            <td className="px-0.5 sm:px-1.5 py-2 text-right">
                              <input
                                key={`${k}-p-${row.totalPaid}`}
                                type="number"
                                min={0}
                                defaultValue={row.totalPaid}
                                onBlur={(e) =>
                                  handleEdit(
                                    row,
                                    "PAID",
                                    Number(e.target.value),
                                    row.totalPaid
                                  )
                                }
                                className={`${numInput} text-[#1E8F6F]`}
                              />
                            </td>
                            <td className="px-0.5 sm:px-1.5 py-2 text-right">
                              <input
                                key={`${k}-o-${row.outstanding}`}
                                type="number"
                                min={0}
                                defaultValue={row.outstanding}
                                onBlur={(e) =>
                                  handleEdit(
                                    row,
                                    "OUTSTANDING",
                                    Number(e.target.value),
                                    row.outstanding
                                  )
                                }
                                className={`${numInput} text-[#F37021]`}
                              />
                            </td>
                            <td
                              className="px-1 sm:px-2 py-2 text-[9px] sm:text-[11px] text-[#475569] truncate"
                              title={remarksText}
                            >
                              {remarksText || "—"}
                            </td>
                            <td className="px-1 sm:px-2 py-2 text-center font-mono text-[9px] sm:text-[10px] truncate">
                              {toBsMonthLabel(row.lastDate).label}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab 1: Owner Withdrawals (Shows Remarks & Joint Savings) */}
            {activeTab === 1 && (
              <div className="space-y-2.5 sm:space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs sm:text-lg font-bold text-[#1B3B8B]">
                    Owner Withdrawals
                  </h3>
                  <span className="text-xs font-mono font-bold text-[#F37021]">
                    {money(owners.totalWithdrawn)}
                  </span>
                </div>
                <div className="rounded-lg border border-[#DCE5F7] bg-[#F8FAFF] px-3 py-2 text-xs font-bold text-[#1B3B8B]">
                  {owners.leader && owners.behind
                    ? `${owners.behind} जीले ${money(Math.abs(owners.diff))} लिन बाँकी छ।`
                    : "हिसाब बराबर छ।"}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { n: "Nischal", out: owners.n.with, inv: owners.n.inv, isJoint: false },
                    { n: "Dipesh", out: owners.d.with, inv: owners.d.inv, isJoint: false },
                    { n: "Joint (Savings)", out: owners.j.with, inv: null, isJoint: true },
                  ].map((o) => (
                    <div
                      key={o.n}
                      className={`p-2.5 border rounded-lg text-xs min-w-0 ${
                        o.isJoint
                          ? "bg-[#F0FAF6] border-[#C3E3D5]"
                          : "bg-[#F8FAFF] border-[#DCE5F7]"
                      }`}
                    >
                      <p className="font-bold text-[#5A6A85] truncate">{o.n}</p>
                      <p
                        className={`font-mono font-bold truncate ${
                          o.isJoint ? "text-[#1E8F6F]" : "text-[#F37021]"
                        }`}
                      >
                        {money(o.out)} {o.isJoint ? "saved" : "out"}
                      </p>
                      {o.inv !== null ? (
                        <p className="font-mono text-[10px] text-[#1B3B8B] truncate">
                          {money(o.inv)} in
                        </p>
                      ) : (
                        <p className="font-mono text-[10px] text-[#5A6A85] truncate">
                          Joint pool
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                <div className="rounded-lg border border-[#DCE5F7] overflow-hidden w-full">
                  <table className="w-full table-fixed text-[10px] sm:text-xs">
                    <thead className="bg-[#EEF3FC] text-[#1B3B8B] text-[9px] uppercase">
                      <tr>
                        <th className="w-[20%] px-2 py-2 text-left">Owner</th>
                        <th className="w-[26%] px-2 py-2 text-left">Date (BS)</th>
                        <th className="w-[30%] px-2 py-2 text-left">Remarks</th>
                        <th className="w-[24%] px-2 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBF0FA]">
                      {withs.map((w) => (
                        <tr key={w.id}>
                          <td className="px-2 py-2 font-bold truncate">
                            {w.sub_type ? SUB_TYPE_LABELS[w.sub_type] || w.sub_type : "-"}
                          </td>
                          <td className="px-2 py-2 font-mono text-[10px] truncate">
                            {toExactBsDateLabel(w.transaction_date)}
                          </td>
                          <td
                            className="px-2 py-2 text-[10px] text-[#475569] truncate"
                            title={w.description || ""}
                          >
                            {w.description || "—"}
                          </td>
                          <td
                            className={`px-2 py-2 text-right font-mono font-bold truncate ${
                              w.sub_type === "JOINT"
                                ? "text-[#1E8F6F]"
                                : "text-[#F37021]"
                            }`}
                          >
                            {money(w.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab 2: Rent Report (Shows Remarks) */}
            {activeTab === 2 && (
              <div className="space-y-2.5 sm:space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs sm:text-lg font-bold text-[#1B3B8B]">
                    Rent Report
                  </h3>
                  <span className="text-xs font-mono font-bold text-[#1B3B8B]">
                    {money(totalRentPaid)}
                  </span>
                </div>
                {!isCurrentMonthRentPaid && (
                  <div className="bg-[#F37021] text-white rounded-lg p-2 text-xs font-bold flex items-center gap-2">
                    <AlertTriangle size={15} className="shrink-0" />
                    <span className="truncate">
                      Rent for {currentBsMonth.label} not recorded yet.
                    </span>
                  </div>
                )}
                <div className="rounded-lg border border-[#DCE5F7] overflow-hidden w-full">
                  <table className="w-full table-fixed text-[10px] sm:text-xs">
                    <thead className="bg-[#EEF3FC] text-[#1B3B8B] text-[9px] uppercase">
                      <tr>
                        <th className="w-[26%] px-2 py-2 text-left">Month</th>
                        <th className="w-[18%] px-2 py-2 text-left">Type</th>
                        <th className="w-[32%] px-2 py-2 text-left">Remarks</th>
                        <th className="w-[24%] px-2 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBF0FA]">
                      {rentRows.map((r) => (
                        <tr key={r.id}>
                          <td className="px-2 py-2 font-bold truncate">
                            {r.batch_name || toBsMonthLabel(r.transaction_date).label}
                          </td>
                          <td className="px-2 py-2 text-[10px] truncate">
                            {r.sub_type ? SUB_TYPE_LABELS[r.sub_type] || r.sub_type : "-"}
                          </td>
                          <td
                            className="px-2 py-2 text-[10px] text-[#475569] truncate"
                            title={r.description || ""}
                          >
                            {r.description || "—"}
                          </td>
                          <td className="px-2 py-2 text-right font-mono font-bold text-[#F37021] truncate">
                            {money(r.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab 3: Salary Report (Shows Remarks) */}
            {activeTab === 3 && (
              <div className="space-y-2.5 sm:space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs sm:text-lg font-bold text-[#1B3B8B]">
                    Salary Report
                  </h3>
                  <span className="text-xs font-mono font-bold text-[#1B3B8B]">
                    {money(totalSalaryPaid)}
                  </span>
                </div>
                {!isCurrentMonthSalaryPaid && (
                  <div className="bg-[#F37021] text-white rounded-lg p-2 text-xs font-bold flex items-center gap-2">
                    <AlertTriangle size={15} className="shrink-0" />
                    <span className="truncate">
                      Salary for {currentBsMonth.label} not recorded yet.
                    </span>
                  </div>
                )}
                <div className="rounded-lg border border-[#DCE5F7] overflow-hidden w-full">
                  <table className="w-full table-fixed text-[10px] sm:text-xs">
                    <thead className="bg-[#EEF3FC] text-[#1B3B8B] text-[9px] uppercase">
                      <tr>
                        <th className="w-[26%] px-2 py-2 text-left">Month</th>
                        <th className="w-[18%] px-2 py-2 text-left">Staff</th>
                        <th className="w-[32%] px-2 py-2 text-left">Remarks</th>
                        <th className="w-[24%] px-2 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBF0FA]">
                      {salaryRows.map((r) => (
                        <tr key={r.id}>
                          <td className="px-2 py-2 font-bold truncate">
                            {r.batch_name || toBsMonthLabel(r.transaction_date).label}
                          </td>
                          <td className="px-2 py-2 text-[10px] truncate">
                            {r.sub_type ? SUB_TYPE_LABELS[r.sub_type] || r.sub_type : "-"}
                          </td>
                          <td
                            className="px-2 py-2 text-[10px] text-[#475569] truncate"
                            title={r.description || ""}
                          >
                            {r.description || "—"}
                          </td>
                          <td className="px-2 py-2 text-right font-mono font-bold text-[#F37021] truncate">
                            {money(r.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab 4: Monthly Profit & Loss Statement (by BS Month) */}
            {activeTab === 4 && (
              <div className="space-y-3 min-w-0">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h3 className="text-sm sm:text-lg font-extrabold text-[#1B3B8B]">
                      Monthly Profit &amp; Loss Statement
                    </h3>
                    <p className="text-[10px] sm:text-xs text-[#5A6A85]">
                      By Nepali BS month (settled accounting entries only)
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCE5F7] bg-white text-[#1B3B8B] text-[11px] font-bold hover:bg-[#EEF3FC]"
                    >
                      <Printer size={12} /> Print
                    </button>
                    <button
                      onClick={handleExportPnlCsv}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1B3B8B] text-white text-[11px] font-bold hover:bg-[#142B6F]"
                    >
                      <Download size={12} className="text-[#F37021]" /> Export CSV
                    </button>
                  </div>
                </div>

                <div className="rounded-lg border border-[#DCE5F7] overflow-x-auto w-full">
                  <table className="w-full text-[10px] sm:text-xs whitespace-nowrap border-collapse">
                    <thead className="bg-[#EEF3FC] text-[#1B3B8B] text-[9px] sm:text-[10px] uppercase font-bold border-b border-[#DCE5F7]">
                      <tr>
                        <th className="px-2.5 py-2 text-left sticky left-0 bg-[#EEF3FC] z-10">
                          Line Item
                        </th>
                        {monthlyPnl.months.map((m) => (
                          <th key={m.key} className="px-2.5 py-2 text-right">
                            {m.label}
                          </th>
                        ))}
                        <th className="px-2.5 py-2 text-right bg-[#DCE5F7]/50">
                          Total
                        </th>
                        <th className="px-2.5 py-2 text-right text-[#F37021]">
                          vs Prev Mo
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBF0FA]">
                      <tr className="bg-[#F8FAFF] font-bold text-[#1E8F6F]">
                        <td className="px-2.5 py-1.5 sticky left-0 bg-[#F8FAFF]">
                          REVENUE
                        </td>
                        <td colSpan={monthlyPnl.months.length + 2} />
                      </tr>
                      <tr>
                        <td className="px-2.5 py-1.5 pl-4 sticky left-0 bg-white">
                          Course income
                        </td>
                        {monthlyPnl.months.map((m) => (
                          <td key={m.key} className="px-2.5 py-1.5 text-right font-mono">
                            {money(m.COURSE_INCOME)}
                          </td>
                        ))}
                        <td className="px-2.5 py-1.5 text-right font-mono font-bold bg-[#F8FAFF]">
                          {money(monthlyPnl.totals.COURSE_INCOME)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono text-[10px] text-[#5A6A85]">
                          {monthlyPnl.vsPrevMap.COURSE_INCOME}
                        </td>
                      </tr>
                      <tr>
                        <td className="px-2.5 py-1.5 pl-4 sticky left-0 bg-white">
                          Other income
                        </td>
                        {monthlyPnl.months.map((m) => (
                          <td key={m.key} className="px-2.5 py-1.5 text-right font-mono">
                            {money(m.OTHER_INCOME)}
                          </td>
                        ))}
                        <td className="px-2.5 py-1.5 text-right font-mono font-bold bg-[#F8FAFF]">
                          {money(monthlyPnl.totals.OTHER_INCOME)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono text-[10px] text-[#5A6A85]">
                          {monthlyPnl.vsPrevMap.OTHER_INCOME}
                        </td>
                      </tr>
                      <tr className="bg-[#DCEEE6]/40 font-bold text-[#1E8F6F]">
                        <td className="px-2.5 py-2 sticky left-0 bg-[#EEF7F3]">
                          Total Income
                        </td>
                        {monthlyPnl.months.map((m) => (
                          <td key={m.key} className="px-2.5 py-2 text-right font-mono">
                            {money(m.totalIncome)}
                          </td>
                        ))}
                        <td className="px-2.5 py-2 text-right font-mono">
                          {money(monthlyPnl.totals.totalIncome)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono text-[10px]">
                          {monthlyPnl.vsPrevMap.totalIncome}
                        </td>
                      </tr>

                      <tr className="bg-[#FFF4EB]/60 font-bold text-[#B23B3B]">
                        <td className="px-2.5 py-1.5 sticky left-0 bg-[#FFF8F3]">
                          EXPENSES
                        </td>
                        <td colSpan={monthlyPnl.months.length + 2} />
                      </tr>
                      {(
                        [
                          ["Tutor", "TUTOR_PAYMENT"],
                          ["Salary", "SALARY"],
                          ["Rent", "RENT"],
                          ["Marketing", "MARKETING"],
                          ["Office", "OFFICE_EXPENSE"],
                          ["Misc", "MISCELLANEOUS"],
                        ] as const
                      ).map(([label, key]) => (
                        <tr key={key}>
                          <td className="px-2.5 py-1.5 pl-4 sticky left-0 bg-white">
                            {label}
                          </td>
                          {monthlyPnl.months.map((m) => (
                            <td
                              key={m.key}
                              className="px-2.5 py-1.5 text-right font-mono text-[#334155]"
                            >
                              {money(m[key])}
                            </td>
                          ))}
                          <td className="px-2.5 py-1.5 text-right font-mono font-bold bg-[#F8FAFF]">
                            {money(monthlyPnl.totals[key])}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono text-[10px] text-[#5A6A85]">
                            {monthlyPnl.vsPrevMap[key]}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-[#F3DAD6]/40 font-bold text-[#B23B3B]">
                        <td className="px-2.5 py-2 sticky left-0 bg-[#FBECE9]">
                          Total Expenses
                        </td>
                        {monthlyPnl.months.map((m) => (
                          <td key={m.key} className="px-2.5 py-2 text-right font-mono">
                            {money(m.totalExpense)}
                          </td>
                        ))}
                        <td className="px-2.5 py-2 text-right font-mono">
                          {money(monthlyPnl.totals.totalExpense)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono text-[10px]">
                          {monthlyPnl.vsPrevMap.totalExpense}
                        </td>
                      </tr>

                      <tr className="bg-[#EEF3FC] font-extrabold text-[#1B3B8B] border-t-2 border-[#1B3B8B]">
                        <td className="px-2.5 py-2 sticky left-0 bg-[#EEF3FC]">
                          Net Profit
                        </td>
                        {monthlyPnl.months.map((m) => (
                          <td
                            key={m.key}
                            className={`px-2.5 py-2 text-right font-mono ${
                              m.netProfit >= 0 ? "text-[#1E8F6F]" : "text-[#B23B3B]"
                            }`}
                          >
                            {money(m.netProfit)}
                          </td>
                        ))}
                        <td
                          className={`px-2.5 py-2 text-right font-mono ${
                            monthlyPnl.totals.netProfit >= 0
                              ? "text-[#1E8F6F]"
                              : "text-[#B23B3B]"
                          }`}
                        >
                          {money(monthlyPnl.totals.netProfit)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono text-[10px] text-[#F37021]">
                          {monthlyPnl.vsPrevMap.netProfit}
                        </td>
                      </tr>
                      <tr className="bg-[#F8FAFF] font-bold text-[#1B3B8B]">
                        <td className="px-2.5 py-2 sticky left-0 bg-[#F8FAFF]">
                          Margin %
                        </td>
                        {monthlyPnl.months.map((m) => (
                          <td key={m.key} className="px-2.5 py-2 text-right font-mono">
                            {pct(m.margin)}
                          </td>
                        ))}
                        <td className="px-2.5 py-2 text-right font-mono">
                          {pct(monthlyPnl.totalMargin)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono text-[10px] text-[#5A6A85]">
                          {monthlyPnl.vsPrevMap.margin}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab 5: Cash Flow Statement with Opening and Closing Balance */}
            {activeTab === 5 && (
              <div className="space-y-3 min-w-0">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h3 className="text-sm sm:text-lg font-extrabold text-[#1B3B8B]">
                      Cash Flow Statement (BS Months)
                    </h3>
                    <p className="text-[10px] sm:text-xs text-[#5A6A85]">
                      Current cash movements only · Closing balance carried forward
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCE5F7] bg-white text-[#1B3B8B] text-[11px] font-bold hover:bg-[#EEF3FC]"
                    >
                      <Printer size={12} /> Print
                    </button>
                    <button
                      onClick={handleExportCashFlowCsv}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1B3B8B] text-white text-[11px] font-bold hover:bg-[#142B6F]"
                    >
                      <Download size={12} className="text-[#F37021]" /> Export CSV
                    </button>
                  </div>
                </div>

                <div className="rounded-lg border border-[#DCE5F7] overflow-x-auto w-full">
                  <table className="w-full text-[10px] sm:text-xs whitespace-nowrap border-collapse">
                    <thead className="bg-[#EEF3FC] text-[#1B3B8B] text-[9px] sm:text-[10px] uppercase font-bold border-b border-[#DCE5F7]">
                      <tr>
                        <th className="px-2.5 py-2 text-left sticky left-0 bg-[#EEF3FC] z-10">
                          BS Month
                        </th>
                        <th className="px-2.5 py-2 text-right">Opening Cash</th>
                        <th className="px-2.5 py-2 text-right text-[#1E8F6F]">
                          Operating In
                        </th>
                        <th className="px-2.5 py-2 text-right text-[#B23B3B]">
                          Operating Out
                        </th>
                        <th className="px-2.5 py-2 text-right">Operating Net</th>
                        <th className="px-2.5 py-2 text-right text-[#1B3B8B]">
                          Financing Net
                        </th>
                        <th className="px-2.5 py-2 text-right">Net Inflow</th>
                        <th className="px-2.5 py-2 text-right bg-[#DCE5F7]/50">
                          Closing Cash
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBF0FA]">
                      {cashFlowStatement.map((row) => {
                        const opIn = row.opCourseIncome + row.opOtherIncome;
                        const opOut =
                          row.opTutor + row.opSalary + row.opRent + row.opOtherExpense;
                        return (
                          <tr key={row.key} className="hover:bg-[#F5F8FF]">
                            <td className="px-2.5 py-2 font-bold text-[#1B3B8B] sticky left-0 bg-white">
                              {row.label}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono text-[#5A6A85]">
                              {money(row.openingCash)}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono text-[#1E8F6F]">
                              +{money(opIn)}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono text-[#B23B3B]">
                              −{money(opOut)}
                            </td>
                            <td
                              className={`px-2.5 py-2 text-right font-mono font-bold ${
                                row.operatingNet >= 0
                                  ? "text-[#1E8F6F]"
                                  : "text-[#B23B3B]"
                              }`}
                            >
                              {money(row.operatingNet)}
                            </td>
                            <td
                              className={`px-2.5 py-2 text-right font-mono font-bold ${
                                row.financingNet >= 0
                                  ? "text-[#1B3B8B]"
                                  : "text-[#F37021]"
                              }`}
                            >
                              {money(row.financingNet)}
                            </td>
                            <td
                              className={`px-2.5 py-2 text-right font-mono font-bold ${
                                row.netInflow >= 0 ? "text-[#1E8F6F]" : "text-[#B23B3B]"
                              }`}
                            >
                              {row.netInflow >= 0 ? "+" : ""}
                              {money(row.netInflow)}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono font-extrabold text-[#1B3B8B] bg-[#F8FAFF]">
                              {money(row.closingCash)}
                            </td>
                          </tr>
                        );
                      })}
                      {cashFlowStatement.length === 0 && (
                        <tr>
                          <td
                            colSpan={8}
                            className="p-6 text-center text-xs text-[#5A6A85]"
                          >
                            No current cash entries recorded yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] bg-[#F8FAFF] border border-[#DCE5F7] rounded-xl p-3">
                  <div>
                    <p className="font-bold text-[#1B3B8B] uppercase text-[10px]">
                      Operating Activities
                    </p>
                    <p className="text-[#5A6A85] mt-0.5">
                      Course &amp; Other Income minus Tutor, Salary, Rent, Marketing,
                      Office &amp; Misc expenses (Current status).
                    </p>
                  </div>
                  <div>
                    <p className="font-bold text-[#F37021] uppercase text-[10px]">
                      Financing Activities
                    </p>
                    <p className="text-[#5A6A85] mt-0.5">
                      Owner Investments (Nischal &amp; Dipesh) minus Owner Withdrawals
                      (Current status).
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   ROOT COMPONENT (AdminDashboard)
============================================================================ */

export default function AdminDashboard() {
  const supabase = useSupabase();
  const router = useRouter();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const navItems: {
    key: string;
    label: string;
    icon: React.ReactNode;
    route?: string;
  }[] = [
    { key: "Accounts", label: "ERP & Accounts", icon: <Wallet size={17} /> },
    { key: "Orders", label: "Orders", icon: <ShoppingCart size={17} />, route: "/gh-command/orders" },
    {
      key: "Batch Management",
      label: "Batch Management",
      icon: <Layers size={17} />,
      route: "/gh-command/batches",
    },
    {
      key: "Bookings",
      label: "Bookings & Leads",
      icon: <CalendarDays size={17} />,
      route: "/gh-command/bookings",
    },
    {
      key: "Certificates",
      label: "Certificates",
      icon: <Award size={17} />,
      route: "/gh-command/certificate",
    },
    { key: "Reviews", label: "Reviews", icon: <Star size={17} />, route: "/gh-command/review" },
    { key: "VAT", label: "VAT", icon: <FileText size={17} />, route: "/gh-command/tax" },
    { key: "CRM", label: "CRM", icon: <Users size={17} />, route: "/gh-command/crm" },
  ];

  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    if (loggingOut) return;

    setLoggingOut(true);

    try {
      const success = await logoutCommand();

      if (!success) {
        window.alert("Unable to sign out. Please try again.");
      }
    } catch {
      window.alert("Unable to sign out. Please try again.");
    } finally {
      setLoggingOut(false);
    }
  };

  const handleNavClick = (route?: string) => {
    setIsSidebarOpen(false);
    if (route) {
      router.push(route);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-[#F4F7FC] text-[#1E293B] font-sans flex flex-col md:flex-row overflow-hidden">
      <div className="md:hidden flex items-center justify-between bg-[#14161F] text-white px-3 py-2 shrink-0 shadow-md relative z-40">
        <div className="flex items-center gap-2">
          <div className="h-6 w-6 rounded bg-[#B8862E] flex items-center justify-center text-[#14161F] font-serif font-bold text-[11px]">
            GH
          </div>
          <span className="font-serif font-bold text-xs">The Registrar</span>
        </div>
        <button
          onClick={() => setIsSidebarOpen(true)}
          className="text-[#B4AF9F] p-1"
        >
          <Menu size={18} />
        </button>
      </div>

      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-40 md:hidden backdrop-blur-sm"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}
      </AnimatePresence>

      <aside
        className={`fixed md:relative z-50 transform transition-transform duration-300 w-64 md:w-72 bg-[#14161F] text-[#B4AF9F] flex flex-col h-full overflow-y-auto no-scrollbar border-r border-black/30 shrink-0 ${
          isSidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        <div className="p-5 sm:p-8 flex items-center justify-between gap-3 md:justify-start">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-lg bg-[#B8862E] flex items-center justify-center text-[#14161F] font-serif font-bold text-sm sm:text-base shadow-lg">
              GH
            </div>
            <div>
              <p className="text-sm sm:text-lg font-serif font-bold text-white tracking-tight leading-tight">
                The Registrar
              </p>
              <p className="text-[9px] uppercase font-bold tracking-[0.22em] text-[#B8862E]">
                Admin Ledger
              </p>
            </div>
          </div>
          <button
            onClick={() => setIsSidebarOpen(false)}
            className="md:hidden text-[#B4AF9F] hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 px-3 sm:px-4 space-y-1 mt-1 pb-8">
          {navItems.map((item) => (
            <SidebarBtn
              key={item.key}
              icon={item.icon}
              label={item.label}
              active={item.key === "Accounts"}
              onClick={() => handleNavClick(item.route)}
            />
          ))}
        </nav>

        <div className="px-3 sm:px-4 pb-5 mt-auto">
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#B8862E]/30 px-4 py-3 text-sm font-semibold text-[#B4AF9F] transition hover:bg-white/5 hover:text-white disabled:opacity-50"
          >
            {loggingOut ? "Signing out..." : "Sign out"}
          </button>
        </div>
      </aside>

      <main className="flex-1 p-2 sm:p-6 lg:p-8 h-full relative overflow-y-auto overflow-x-hidden min-w-0 bg-gradient-to-b from-[#EEF3FC]/70 via-[#F4F7FC] to-[#FFF9F4]/60">
        <AccountsManager supabase={supabase} />
      </main>
    </div>
  );
}