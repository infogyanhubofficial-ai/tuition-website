"use client";

import { checkCommandSession, unlockCommand, logoutCommand } from "@/lib/command-session";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { REGISTRAR_EMAIL_NAV_ITEM } from "@/components/registrar/RegistrarShell";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Award,
  Ban,
  BellRing,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Edit2,
  ExternalLink,
  Eye,
  FileText,
  GraduationCap,
  Info,
  Layers,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Minus,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingCart,
  SlidersHorizontal,
  Star,
  StickyNote,
  TrendingDown,
  TrendingUp,
  Upload,
  Users,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { createClient } from '@/lib/command-client';

/* ============================================================================
   NEPALI (BIKRAM SAMBAT) CALENDAR ENGINE (BS 2080 - 2084)
============================================================================ */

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
] as const;

const BS_MONTH_DAYS: Record<number, number[]> = {
  2080: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2081: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2082: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2083: [31, 31, 32, 31, 31, 30, 30, 29, 30, 29, 30, 30],
  2084: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
};

const REF_AD = new Date(2023, 3, 14); // 2023-04-14 = 2080-01-01 BS
const KTM_TZ = "Asia/Kathmandu";

function ktmDateStr(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: KTM_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function parseLocalDate(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function toISODateLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function adToBs(adInput: Date | string): { year: number; month: number; day: number } {
  const iso = typeof adInput === "string" ? adInput.slice(0, 10) : ktmDateStr(adInput);
  const ad = parseLocalDate(iso);
  let diff = Math.round((ad.getTime() - REF_AD.getTime()) / 86400000);
  if (diff < 0) return { year: 2080, month: 0, day: 1 };

  for (const year of [2080, 2081, 2082, 2083, 2084]) {
    const months = BS_MONTH_DAYS[year];
    for (let m = 0; m < 12; m++) {
      if (diff < months[m]) return { year, month: m, day: diff + 1 };
      diff -= months[m];
    }
  }
  return { year: 2084, month: 11, day: 31 };
}

function bsToAd(bsYear: number, bsMonth: number, bsDay: number): Date {
  let days = 0;
  for (let y = 2080; y < bsYear; y++) {
    const mArr = BS_MONTH_DAYS[y];
    if (mArr) days += mArr.reduce((a, b) => a + b, 0);
  }
  const curMonths = BS_MONTH_DAYS[bsYear] || BS_MONTH_DAYS[2083];
  for (let m = 0; m < bsMonth; m++) days += curMonths[m];
  days += bsDay - 1;
  const d = new Date(REF_AD.getFullYear(), REF_AD.getMonth(), REF_AD.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

function bsMonthRangeAD(bsYear: number, bsMonth: number): { start: string; end: string } {
  const daysInMonth = (BS_MONTH_DAYS[bsYear] || BS_MONTH_DAYS[2083])[bsMonth] || 30;
  return {
    start: toISODateLocal(bsToAd(bsYear, bsMonth, 1)),
    end: toISODateLocal(bsToAd(bsYear, bsMonth, daysInMonth)),
  };
}

function formatBsDate(iso?: Date | string | null): string {
  if (!iso) return "—";
  const bs = adToBs(iso);
  return `${BS_MONTHS[bs.month]} ${bs.day}, ${bs.year}`;
}

function formatBsShort(iso?: Date | string | null): string {
  if (!iso) return "—";
  const bs = adToBs(iso);
  return `${BS_MONTHS[bs.month].slice(0, 3)} ${bs.day}`;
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
   TYPES & CONSTANTS
============================================================================ */

const VAT_RATE = 0.13;
const VAT_BUCKET = "VATBILLS";
const MAX_UPLOAD_MB = 10;
const COMPRESS_MAX_DIMENSION = 1600;
const COMPRESS_TARGET_BYTES = 400 * 1024;
const ADJUST_LOG_KEY = "gh_payment_adjustments";
const VAT_META_KEY = "gh_vat_entry_meta";

type BillDirection = "incoming" | "outgoing";
type SourceTable = "vat_bills" | "outgoing_vat_bills";
type BillType =
  | "Online Course"
  | "Physical Course"
  | "Services"
  | "Engineering Services"
  | "Purchase";
type PaymentStatus = "paid" | "unpaid" | "cancelled";
type RangePreset =
  | "today"
  | "yesterday"
  | "15d"
  | "this_month"
  | "last_month"
  | "90d"
  | "all";

interface LedgerBill {
  uid: string;
  id: number;
  direction: BillDirection;
  sourceTable: SourceTable;
  bill_no: string;
  public_token?: string | null;
  date: string;
  party_name: string;
  party_email?: string | null;
  party_pan_vat?: string | null;
  party_contact?: string | null;
  location?: string | null;
  description: string;
  type: BillType;
  unit_price: number;
  quantity: number;
  discount_percent: number;
  taxable_amount: number;
  vat_amount: number;
  grand_total: number;
  payment_status: PaymentStatus;
  unverified_payment_amount: number;
  verified_paid_amount: number;
  proof_url_or_note?: string | null;
  remarks?: string | null;
  vat_paid: boolean;
  created_at: string;
  updated_at: string;
  cancelled_at?: string | null;
}

interface SyllabusOption {
  id: number;
  name: string;
}

interface Toast {
  id: number;
  tone: "success" | "error" | "info";
  title: string;
  detail?: string;
}

interface AdjustmentRecord {
  bill_no: string;
  previous_amount: number;
  new_amount: number;
  note: string;
  updated_by: string;
  at: string;
}

interface VatEntryMeta {
  gov_ref: string;
  entered_at: string;
  entered_by: string;
}

interface ConfirmConfig {
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  tone: "danger" | "neutral";
  onConfirm: () => Promise<void> | void;
}

interface Bucket {
  label: string;
  sales: number;
  purchases: number;
}

const SALES_TYPES: BillType[] = [
  "Online Course",
  "Physical Course",
  "Services",
  "Engineering Services",
];

/* ============================================================================
   IMAGE COMPRESSION & UPLOAD TO SUPABASE "VATBILLS" BUCKET
============================================================================ */

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality));
}

async function compressImage(file: File): Promise<Blob> {
  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error("read failed"));
      reader.readAsDataURL(file);
    });
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("decode failed"));
      image.src = dataUrl;
    });
    const ratio = Math.min(1, COMPRESS_MAX_DIMENSION / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let quality = 0.75;
    let blob = await canvasToBlob(canvas, quality);
    while (blob && blob.size > COMPRESS_TARGET_BYTES && quality > 0.4) {
      quality -= 0.1;
      blob = await canvasToBlob(canvas, quality);
    }
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

async function uploadCompressedToVatBucket(
  supabase: any,
  file: File,
  folder: "sales" | "purchases"
): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file (JPG, PNG, WEBP).");
  }
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
    throw new Error(`Image must be under ${MAX_UPLOAD_MB} MB.`);
  }
  const compressed = await compressImage(file);
  const body = new FormData();
  body.set("image",compressed,"proof.jpg");
  const response = await fetch("/api/vat-proof?admin=1",{method:"POST",body});
  if (!response.ok) throw new Error("Could not upload the bill image.");
  return (await response.json()).url;
}

/* ============================================================================
   HELPERS & NORMALIZERS
============================================================================ */

function useSupabase() {
  return useMemo(() => createClient(), []);
}

function vatBillHref(bill: Pick<LedgerBill, "bill_no" | "public_token">): string {
  const base = `/VATBill/${encodeURIComponent(bill.bill_no)}`;
  return bill.public_token ? `${base}?t=${encodeURIComponent(bill.public_token)}` : base;
}

function npr(n: number): string {
  return `NPR ${Math.round(n).toLocaleString("en-IN")}`;
}

function compactNpr(n: number): string {
  if (Math.abs(n) >= 10000000) return `${(n / 10000000).toFixed(1)}Cr`;
  if (Math.abs(n) >= 100000) return `${(n / 100000).toFixed(1)}L`;
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(0)}k`;
  return `${Math.round(n)}`;
}

function ageInDays(iso?: string | null): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
}

function ageLabel(iso?: string | null): string {
  const d = ageInDays(iso);
  if (d === 0) return "today";
  if (d === 1) return "1 day old";
  return `${d} days old`;
}

function isLink(value?: string | null): boolean {
  return /^https?:\/\//i.test((value || "").trim()) || /^\/gh-command\/files\/[a-f0-9-]+\.webp$/.test(value || "");
}

function proofOf(bill: LedgerBill) {
  const raw = (bill.proof_url_or_note || "").trim();
  const link = isLink(raw) ? raw : "";
  return { link, note: link ? "" : raw, has: !!raw };
}

function outstandingOf(bill: LedgerBill): number {
  if (bill.payment_status === "cancelled" || bill.direction === "outgoing") return 0;
  return Math.max(0, (bill.grand_total || 0) - (bill.verified_paid_amount || 0));
}

function computeSalesTotals(unitPrice: number, quantity: number, discountPct: number) {
  const gross = (Number(unitPrice) || 0) * (Number(quantity) || 0);
  const discount = gross * ((Number(discountPct) || 0) / 100);
  const taxable = gross - discount;
  const vat = taxable * VAT_RATE;
  return { gross, discount, taxable, vat, grandTotal: taxable + vat };
}

function splitTotalWith13Vat(total: number): { basePrice: number; vat: number } {
  const safeTotal = Number(total) || 0;
  const basePrice = Number((safeTotal / (1 + VAT_RATE)).toFixed(2));
  const vat = Number((safeTotal - basePrice).toFixed(2));
  return { basePrice, vat };
}

function sanitizeNumericContact(raw?: string | number | null): number | null {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/\D/g, "");
  return digits ? Number(digits) : null;
}

function normalizeIncomingRow(row: any): LedgerBill {
  const unitPrice = Number(row.unit_price ?? 0);
  const quantity = Number(row.quantity ?? 1);
  const discountPercent = Number(row.discount_percent ?? 0);
  const calc = computeSalesTotals(unitPrice, quantity, discountPercent);
  const taxable = Number(row.taxable_amount ?? calc.taxable);
  const grandTotal = Number(row.grand_total ?? calc.grandTotal);
  return {
    uid: `vat_bills-${row.id}`,
    id: Number(row.id),
    direction: "incoming",
    sourceTable: "vat_bills",
    bill_no: row.bill_no || `IN-${row.id}`,
    public_token: row.public_token || null,
    date: (row.date || ktmDateStr(new Date(row.created_at || Date.now()))).slice(0, 10),
    party_name: row.customer_name || "Unnamed Customer",
    party_email: row.customer_email || null,
    party_pan_vat: row.customer_pan_vat || null,
    party_contact: row.customer_contact ? String(row.customer_contact) : null,
    description: row.description || "",
    type: (SALES_TYPES.includes(row.type) ? row.type : "Services") as BillType,
    unit_price: unitPrice,
    quantity,
    discount_percent: discountPercent,
    taxable_amount: taxable,
    vat_amount: Math.max(0, grandTotal - taxable),
    grand_total: grandTotal,
    payment_status: (row.payment_status || "unpaid") as PaymentStatus,
    unverified_payment_amount: Number(row.unverified_payment_amount ?? 0),
    verified_paid_amount: Number(row.verified_paid_amount ?? 0),
    proof_url_or_note: row.payment_screenshot_url || null,
    remarks: row.remarks || null,
    vat_paid: Boolean(row.vat_paid),
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString(),
    cancelled_at: row.cancelled_at || null,
  };
}

function normalizeOutgoingRow(row: any): LedgerBill {
  const total = Number(row.total_amount ?? 0);
  const vat = Number(row.vat_amount ?? 0);
  const taxable = Math.max(0, total - vat);
  return {
    uid: `outgoing_vat_bills-${row.id}`,
    id: Number(row.id),
    direction: "outgoing",
    sourceTable: "outgoing_vat_bills",
    bill_no: `OUT-${String(row.id).padStart(3, "0")}`,
    public_token: null,
    date: (row.date || ktmDateStr(new Date(row.created_at || Date.now()))).slice(0, 10),
    party_name: row.vendor_name || "Unnamed Vendor",
    party_email: row.vendor_email || null,
    party_pan_vat: row.vendor_pan || null,
    party_contact: row.vendor_number || null,
    location: row.location || null,
    description: row.description || "Purchase",
    type: "Purchase",
    unit_price: taxable,
    quantity: 1,
    discount_percent: 0,
    taxable_amount: taxable,
    vat_amount: vat,
    grand_total: total,
    payment_status: "paid",
    unverified_payment_amount: 0,
    verified_paid_amount: total,
    proof_url_or_note: row.bill_image_url || null,
    remarks: row.location || null,
    vat_paid: Boolean(row.vat_paid),
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString(),
    cancelled_at: null,
  };
}

function getNepaliRangeBounds(preset: RangePreset) {
  const now = new Date();
  const today = ktmDateStr(now);
  const todayBs = adToBs(now);
  const shiftDays = (days: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    return ktmDateStr(d);
  };

  if (preset === "all") {
    return { isAll: true, start: "2023-04-14", end: today, prevStart: "", prevEnd: "" };
  }

  let start = today;
  let end = today;
  if (preset === "yesterday") {
    start = shiftDays(-1);
    end = shiftDays(-1);
  } else if (preset === "15d") {
    start = shiftDays(-14);
  } else if (preset === "90d") {
    start = shiftDays(-89);
  } else if (preset === "this_month") {
    const r = bsMonthRangeAD(todayBs.year, todayBs.month);
    start = r.start;
    end = r.end;
  } else if (preset === "last_month") {
    const prevM = todayBs.month === 0 ? 11 : todayBs.month - 1;
    const prevY = todayBs.month === 0 ? todayBs.year - 1 : todayBs.year;
    const r = bsMonthRangeAD(prevY, prevM);
    start = r.start;
    end = r.end;
  }

  const startDate = parseLocalDate(start);
  const endDate = parseLocalDate(end);
  const spanDays = Math.max(
    1,
    Math.round((endDate.getTime() - startDate.getTime()) / 86400000) + 1
  );
  const prevEndDate = new Date(startDate);
  prevEndDate.setDate(prevEndDate.getDate() - 1);
  const prevStartDate = new Date(prevEndDate);
  prevStartDate.setDate(prevStartDate.getDate() - (spanDays - 1));

  return {
    isAll: false,
    start,
    end,
    prevStart: toISODateLocal(prevStartDate),
    prevEnd: toISODateLocal(prevEndDate),
  };
}

function readAdjustments(billNo?: string): AdjustmentRecord[] {
  try {
    const all: AdjustmentRecord[] = JSON.parse(localStorage.getItem(ADJUST_LOG_KEY) || "[]");
    return billNo ? all.filter((a) => a.bill_no === billNo) : all;
  } catch {
    return [];
  }
}

function recordAdjustment(entry: AdjustmentRecord) {
  try {
    const all = readAdjustments();
    all.unshift(entry);
    localStorage.setItem(ADJUST_LOG_KEY, JSON.stringify(all.slice(0, 200)));
  } catch {
    /* ignore */
  }
}

function readVatMetaMap(): Record<string, VatEntryMeta> {
  try {
    return JSON.parse(localStorage.getItem(VAT_META_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveVatMeta(uid: string, meta: VatEntryMeta | null) {
  try {
    const map = readVatMetaMap();
    if (meta) map[uid] = meta;
    else delete map[uid];
    localStorage.setItem(VAT_META_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

/* ============================================================================
   REGISTRAR SHARED PRIMITIVES (GYANHUB THEME INSIDE FRAME)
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
      className={`w-full flex items-center gap-4 px-5 py-3.5 rounded-lg text-sm font-bold transition-all relative ${
        active
          ? "bg-white/[0.06] text-white"
          : `hover:bg-white/[0.04] ${color || "text-[#9C9788]"}`
      }`}
    >
      {active && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-[#B8862E] rounded-r" />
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
    <div className="flex justify-between items-start sm:items-end flex-wrap gap-2.5 pb-3.5 sm:pb-5 border-b border-[#DCE5F7]">
      <div className="space-y-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <GyanHubFrameBrand />
          <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.18em] text-[#F37021] bg-[#FFF4EB] border border-[#FFD8BA] px-2 py-0.5 rounded-full">
            {eyebrow}
          </span>
        </div>
        <h2 className="text-lg sm:text-2xl md:text-3xl font-sans font-extrabold text-[#1B3B8B] tracking-tight pt-0.5">
          {title}
        </h2>
        {subtitle && (
          <p className="text-[#5A6A85] font-medium text-xs sm:text-sm">{subtitle}</p>
        )}
      </div>
      {action}
    </div>
  );
}

const StatusBadge = ({ status }: { status: PaymentStatus }) => {
  const styles: Record<PaymentStatus, string> = {
    paid: "bg-[#DCEEE6] text-[#1E8F6F]",
    unpaid: "bg-[#FFF4EB] text-[#F37021] border border-[#FFD8BA]",
    cancelled: "bg-[#EEF3FC] text-[#5A6A85]",
  };
  const icons: Record<PaymentStatus, React.ReactNode> = {
    paid: <CheckCircle2 size={11} />,
    unpaid: <Clock size={11} />,
    cancelled: <XCircle size={11} />,
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${styles[status]}`}
    >
      {icons[status]}
      {status}
    </span>
  );
};

const DirectionBadge = ({ direction }: { direction: BillDirection }) => (
  <span
    className={`inline-flex items-center rounded px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider ${
      direction === "incoming"
        ? "bg-[#DCEEE6] text-[#1E8F6F] border border-[#B7DFCE]"
        : "bg-[#F3DAD6] text-[#B23B3B] border border-[#EAC2BC]"
    }`}
  >
    {direction === "incoming" ? "IN · SALE" : "OUT · BUY"}
  </span>
);

const Modal = ({
  open,
  onClose,
  children,
  width = "max-w-2xl",
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  width?: string;
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-2.5 sm:p-4 bg-[#1B3B8B]/40 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={`bg-white rounded-2xl border border-[#DCE5F7] shadow-2xl w-full ${width} max-h-[92vh] overflow-hidden flex flex-col`}
      >
        {children}
      </div>
    </div>
  );
};

const ToastStack = ({
  toasts,
  onDismiss,
}: {
  toasts: Toast[];
  onDismiss: (id: number) => void;
}) => (
  <div className="fixed bottom-5 right-5 z-[120] flex flex-col gap-2 w-[min(22rem,calc(100vw-2.5rem))]">
    {toasts.map((t) => {
      const Icon =
        t.tone === "success" ? CheckCircle2 : t.tone === "error" ? XCircle : Info;
      const color =
        t.tone === "success"
          ? "border-[#1E8F6F]/40 text-[#1E8F6F]"
          : t.tone === "error"
          ? "border-[#B23B3B]/40 text-[#B23B3B]"
          : "border-[#1B3B8B]/40 text-[#1B3B8B]";
      return (
        <div
          key={t.id}
          role="status"
          className={`flex items-start gap-3 rounded-xl border bg-white px-4 py-3 shadow-lg ${color}`}
        >
          <Icon size={16} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[#1B3B8B]">{t.title}</p>
            {t.detail && <p className="text-xs text-[#5A6A85] mt-0.5">{t.detail}</p>}
          </div>
          <button onClick={() => onDismiss(t.id)} className="text-[#5A6A85] hover:text-[#1B3B8B]">
            <X size={14} />
          </button>
        </div>
      );
    })}
  </div>
);

/* ============================================================================
   DASHBOARD KPI CARDS & CHARTS (GYANHUB THEME + GREEN/RED AMOUNTS)
============================================================================ */

const Trend = ({ change }: { change: number | null }) => {
  if (change === null) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5A6A85]">
        <Minus size={11} /> no prior data
      </span>
    );
  }
  const up = change >= 0;
  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-bold tabular-nums ${
        up ? "text-[#1E8F6F]" : "text-[#B23B3B]"
      }`}
    >
      {up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
      {up ? "+" : ""}
      {change.toFixed(1)}%
    </span>
  );
};

const KpiCard = ({
  icon: Icon,
  label,
  value,
  valueColor = "#1B3B8B",
  subline,
  change,
  accent,
  iconBg,
  emphasis,
  active,
  onClick,
  loading,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  value: string;
  valueColor?: string;
  subline: string;
  change: number | null;
  accent: string;
  iconBg: string;
  emphasis?: boolean;
  active?: boolean;
  onClick?: () => void;
  loading?: boolean;
}) => {
  if (loading) {
    return <div className="h-32 animate-pulse rounded-2xl border border-[#DCE5F7] bg-white" />;
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left w-full rounded-2xl border p-4 sm:p-5 transition-all hover:-translate-y-0.5 hover:shadow-md cursor-pointer ${
        active
          ? "ring-2 ring-[#1B3B8B] border-[#1B3B8B] bg-white"
          : emphasis
          ? "border-[#FFD8BA] bg-[#FFFBF7]"
          : "border-[#DCE5F7] bg-white"
      }`}
      style={{ borderTop: `4px solid ${accent}` }}
    >
      <div className="flex items-center justify-between gap-2 mb-2.5 sm:mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`grid place-items-center w-8 h-8 rounded-lg shrink-0 ${iconBg}`}>
            <Icon size={16} />
          </span>
          <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#5A6A85] truncate">
            {label}
          </span>
        </div>
        <span className="text-[10px] font-bold text-[#1B3B8B] underline shrink-0">
          {active ? "Active" : "View"}
        </span>
      </div>
      <p
        className="text-xl sm:text-2xl font-black tabular-nums tracking-tight truncate"
        style={{ color: valueColor }}
      >
        {value}
      </p>
      <div className="flex items-center justify-between gap-2 mt-2">
        <span className="text-[11px] sm:text-xs font-bold text-[#5A6A85] truncate tabular-nums">
          {subline}
        </span>
        <Trend change={change} />
      </div>
    </button>
  );
};

const SalesVsPurchasesChart = ({ buckets }: { buckets: Bucket[] }) => {
  const [hover, setHover] = useState<number | null>(null);
  const W = 740;
  const H = 220;
  const pad = { t: 16, r: 16, b: 28, l: 54 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;

  if (buckets.length === 0) {
    return (
      <div className="h-[220px] grid place-items-center text-sm font-medium text-[#5A6A85]">
        No bills in this Nepali period yet.
      </div>
    );
  }

  const max = Math.max(1, ...buckets.map((b) => Math.max(b.sales, b.purchases)));
  const niceMax = Math.ceil(max / 1000) * 1000 || 1000;
  const x = (i: number) =>
    pad.l + (buckets.length === 1 ? innerW / 2 : (i * innerW) / (buckets.length - 1));
  const y = (v: number) => pad.t + innerH - (v / niceMax) * innerH;
  const line = (key: "sales" | "purchases") =>
    buckets.map((b, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(b[key])}`).join(" ");
  const area = (key: "sales" | "purchases") =>
    `${line(key)} L${x(buckets.length - 1)},${pad.t + innerH} L${x(0)},${pad.t + innerH} Z`;
  const gridVals = [0, 0.25, 0.5, 0.75, 1].map((f) => f * niceMax);
  const labelEvery = Math.ceil(buckets.length / 8);

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-[220px]"
        role="img"
        aria-label="Sales versus purchases chart"
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="tax-sales" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1E8F6F" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#1E8F6F" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="tax-purchases" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#B23B3B" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#B23B3B" stopOpacity="0" />
          </linearGradient>
        </defs>
        {gridVals.map((v, i) => (
          <g key={i}>
            <line
              x1={pad.l}
              x2={W - pad.r}
              y1={y(v)}
              y2={y(v)}
              stroke="#EBF0FA"
              strokeWidth="1"
            />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" className="fill-[#5A6A85]" fontSize="10">
              {compactNpr(v)}
            </text>
          </g>
        ))}
        <path d={area("sales")} fill="url(#tax-sales)" />
        <path d={area("purchases")} fill="url(#tax-purchases)" />
        <path d={line("sales")} fill="none" stroke="#1E8F6F" strokeWidth="2.2" strokeLinejoin="round" />
        <path
          d={line("purchases")}
          fill="none"
          stroke="#B23B3B"
          strokeWidth="2"
          strokeDasharray="5 4"
          strokeLinejoin="round"
        />
        {buckets.map((b, i) => (
          <g key={i}>
            {i % labelEvery === 0 && (
              <text x={x(i)} y={H - 8} textAnchor="middle" className="fill-[#5A6A85]" fontSize="10">
                {b.label}
              </text>
            )}
            <rect
              x={x(i) - innerW / (buckets.length * 2 || 1) - 2}
              y={pad.t}
              width={innerW / (buckets.length || 1) + 4}
              height={innerH}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
            />
            {hover === i && (
              <>
                <line
                  x1={x(i)}
                  x2={x(i)}
                  y1={pad.t}
                  y2={pad.t + innerH}
                  stroke="#F37021"
                  strokeWidth="1"
                />
                <circle cx={x(i)} cy={y(b.sales)} r="4" fill="#1E8F6F" />
                <circle cx={x(i)} cy={y(b.purchases)} r="4" fill="#B23B3B" />
              </>
            )}
          </g>
        ))}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-2 rounded-xl border border-[#DCE5F7] bg-white px-3 py-2 shadow-md text-xs"
          style={{
            left: `clamp(0px, ${(x(hover) / W) * 100}% - 75px, calc(100% - 175px))`,
          }}
        >
          <p className="font-bold text-[#1B3B8B] mb-1">{buckets[hover].label}</p>
          <p className="text-[#1E8F6F] font-bold tabular-nums">
            Sales (IN): +{npr(buckets[hover].sales)}
          </p>
          <p className="text-[#B23B3B] font-bold tabular-nums">
            Purchases (OUT): −{npr(buckets[hover].purchases)}
          </p>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   ACTION CENTRE
============================================================================ */

const ActionCenter = ({
  bills,
  processing,
  onVerify,
  onReject,
  onViewProof,
}: {
  bills: LedgerBill[];
  processing: string | null;
  onVerify: (bill: LedgerBill) => void;
  onReject: (bill: LedgerBill) => void;
  onViewProof: (bill: LedgerBill) => void;
}) => {
  const pending = bills
    .filter((b) => b.direction === "incoming" && b.unverified_payment_amount > 0)
    .sort((a, b) => +new Date(a.updated_at) - +new Date(b.updated_at));
  if (pending.length === 0) return null;

  const total = pending.reduce((s, b) => s + b.unverified_payment_amount, 0);
  const oldest = Math.max(...pending.map((b) => ageInDays(b.updated_at)));

  return (
    <section className="rounded-2xl border border-[#FFD8BA] bg-white overflow-hidden shadow-2xs">
      <header className="flex flex-wrap items-center gap-3 px-5 py-4 bg-[#FFF4EB] border-b border-[#FFD8BA]">
        <span className="grid place-items-center w-9 h-9 rounded-xl bg-[#F37021] text-white">
          <BellRing size={16} />
        </span>
        <div>
          <h3 className="text-sm font-bold text-[#1B3B8B]">
            {pending.length} payment{pending.length > 1 ? "s" : ""} need verification
          </h3>
          <p className="text-xs font-medium text-[#F37021] tabular-nums">
            {npr(total)} submitted · oldest waiting {oldest} day{oldest === 1 ? "" : "s"}
          </p>
        </div>
      </header>
      <ul className="divide-y divide-[#EBF0FA]">
        {pending.map((bill) => {
          const busy = processing === bill.uid;
          const hasProof = proofOf(bill).has;
          return (
            <li
              key={bill.uid}
              className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 hover:bg-[#F5F8FF]"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-extrabold text-sm text-[#12326B]">
                    Bill {bill.bill_no}
                  </span>
                  <span className="rounded bg-[#FFF4EB] border border-[#F5C29B] px-2 py-0.5 text-[11px] font-bold text-[#B44209]">
                    Awaiting payment verification
                  </span>
                  <DirectionBadge direction={bill.direction} />
                  {ageInDays(bill.updated_at) >= 3 && (
                    <span className="text-[11px] font-bold bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] px-2 py-0.5 rounded">
                      {ageLabel(bill.updated_at)}
                    </span>
                  )}
                </div>
                <p className="text-xs font-medium text-[#5B6472] break-words">
                  {bill.party_name} · BS: {formatBsDate(bill.date)} · AD: {bill.date} · submitted{" "}
                  {ageLabel(bill.updated_at)}
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className="text-sm font-black text-[#047857]">
                  +{npr(bill.unverified_payment_amount)}
                </p>
                <p className="text-xs font-semibold text-[#5B6472]">of {npr(bill.grand_total)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-label={`View payment proof for ${bill.bill_no}`}
                  onClick={() => onViewProof(bill)}
                  disabled={!hasProof}
                  className="inline-flex min-h-[44px] items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold border border-[#DCE3ED] text-[#12326B] hover:bg-[#EEF4FD] disabled:opacity-40"
                >
                  <FileText size={14} /> Proof
                </button>
                <button
                  type="button"
                  aria-label={`Verify payment for ${bill.bill_no}`}
                  onClick={() => onVerify(bill)}
                  disabled={busy}
                  className="inline-flex min-h-[44px] items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold text-white bg-[#047857] hover:opacity-90 disabled:opacity-50"
                >
                  {busy ? <RefreshCw size={14} className="animate-spin" /> : <Check size={14} />}
                  Verify
                </button>
                <button
                  type="button"
                  aria-label={`Reject payment for ${bill.bill_no}`}
                  onClick={() => onReject(bill)}
                  disabled={busy}
                  className="inline-flex min-h-[44px] items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] hover:bg-[#FEE2E2] disabled:opacity-50"
                >
                  <X size={14} /> Reject
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

/* ============================================================================
   VAT STATUS POPOVER
============================================================================ */

const VatStatusPopover = ({
  bill,
  meta,
  onToggle,
}: {
  bill: LedgerBill;
  meta?: VatEntryMeta;
  onToggle: (bill: LedgerBill, nextPaid: boolean, meta?: VatEntryMeta) => Promise<void>;
}) => {
  const [open, setOpen] = useState(false);
  const [govRef, setGovRef] = useState(meta?.gov_ref || "");
  const [enteredBy, setEnteredBy] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setGovRef(meta?.gov_ref || "");
      try {
        setEnteredBy(localStorage.getItem("gh_admin_name") || "Nischal");
      } catch {
        setEnteredBy("Nischal");
      }
    }
  }, [open, meta]);

  const submit = async (nextPaid: boolean) => {
    setBusy(true);
    try {
      await onToggle(
        bill,
        nextPaid,
        nextPaid
          ? {
              gov_ref: govRef.trim(),
              entered_at: ktmDateStr(new Date()),
              entered_by: enteredBy.trim() || "Admin",
            }
          : undefined
      );
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[9px] font-black uppercase tracking-wider transition-colors ${
          bill.vat_paid
            ? "bg-[#DCEEE6] text-[#1E8F6F] hover:bg-[#CBE5D9]"
            : "bg-[#FFF4EB] text-[#F37021] border border-[#FFD8BA] hover:bg-[#FFE6D1]"
        }`}
        title="Click to update VAT filing status"
      >
        {bill.vat_paid ? <CheckCircle2 size={10} /> : <Clock size={10} />}
        {bill.vat_paid ? "VAT Paid" : "Pending"}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 z-40 w-60 rounded-xl border border-[#DCE5F7] bg-white p-3.5 shadow-xl space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-[#1B3B8B]">VAT Filing Status</p>
            <button onClick={() => setOpen(false)} className="text-[#5A6A85]">
              <X size={14} />
            </button>
          </div>
          {!bill.vat_paid ? (
            <>
              <label className="block space-y-1">
                <span className="block text-[11px] font-bold text-[#12326B]">
                  IRD / Voucher # (optional)
                </span>
                <input
                  type="text"
                  value={govRef}
                  onChange={(e) => setGovRef(e.target.value)}
                  placeholder="Optional reference number"
                  className="w-full min-h-[38px] rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-[#12326B]"
                />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => submit(true)}
                className="w-full min-h-[40px] rounded-lg bg-[#047857] py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {busy ? "Saving..." : "Mark as VAT Paid"}
              </button>
            </>
          ) : (
            <>
              {meta?.gov_ref && (
                <p className="text-xs text-[#334155]">
                  <strong>Ref:</strong> {meta.gov_ref}
                </p>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => submit(false)}
                className="w-full rounded-lg border border-[#EAC2BC] bg-[#F3DAD6] py-2 text-xs font-bold text-[#B23B3B] disabled:opacity-50"
              >
                {busy ? "Updating..." : "Revert to Pending"}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   MODALS: PROOF, CONFIRM, ADJUST PAYMENT, BILL FORM
============================================================================ */

const ProofModal = ({ bill, onClose }: { bill: LedgerBill | null; onClose: () => void }) => (
  <Modal open={!!bill} onClose={onClose} width="max-w-lg">
    {bill && (
      <>
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#DCE5F7] bg-[#F8FAFF]">
          <div>
            <h3 className="font-sans text-lg font-extrabold text-[#1B3B8B]">
              {bill.direction === "outgoing" ? "Bill Photo" : "Payment Proof"}
            </h3>
            <p className="text-xs font-bold text-[#5A6A85]">
              {bill.bill_no} · {bill.party_name}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[#EEF3FC] text-[#5A6A85]"
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-6 space-y-4 overflow-y-auto">
          {proofOf(bill).link && (
            <figure className="space-y-2">
              <img
                src={proofOf(bill).link}
                alt={`${bill.direction === "outgoing" ? "Purchase bill photo" : "Sales payment proof"} for ${bill.bill_no}`}
                className="w-full rounded-xl border border-[#DCE3ED] object-contain max-h-[55vh] bg-[#F7F9FC]"
              />
              <figcaption className="text-xs font-semibold text-[#12326B]">
                {bill.direction === "outgoing"
                  ? `Purchase Bill Photo (Outgoing) · ${bill.bill_no}`
                  : `Sales Payment Proof (Incoming) · ${bill.bill_no}`}
              </figcaption>
              <a
                href={proofOf(bill).link}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-bold text-[#12326B] hover:underline"
              >
                <ExternalLink size={14} /> Open original file (new tab)
              </a>
            </figure>
          )}
          {proofOf(bill).note && (
            <div className="rounded-xl border border-[#DCE5F7] bg-[#F8FAFF] p-4">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-[#5A6A85] mb-1.5">
                <StickyNote size={12} /> Written Record
              </p>
              <p className="text-sm font-medium text-[#1E293B] whitespace-pre-wrap">
                {proofOf(bill).note}
              </p>
            </div>
          )}
          {!proofOf(bill).has && (
            <p className="text-sm text-[#5A6A85]">No photo or proof recorded.</p>
          )}
        </div>
      </>
    )}
  </Modal>
);

const ConfirmDialog = ({
  config,
  onClose,
}: {
  config: ConfirmConfig | null;
  onClose: () => void;
}) => {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!config) return;
    setBusy(true);
    try {
      await config.onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={!!config} onClose={onClose} width="max-w-md">
      {config && (
        <div className="p-6">
          <div className="flex items-start gap-3 mb-4">
            <span
              className={`grid place-items-center w-10 h-10 rounded-xl shrink-0 ${
                config.tone === "danger"
                  ? "bg-[#F3DAD6] text-[#B23B3B]"
                  : "bg-[#FFF4EB] text-[#F37021]"
              }`}
            >
              <AlertCircle size={20} />
            </span>
            <div>
              <h3 className="font-sans text-lg font-extrabold text-[#1B3B8B]">
                {config.title}
              </h3>
              <div className="text-sm text-[#334155] mt-1.5 space-y-2">{config.body}</div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 rounded-xl text-xs font-bold text-[#5A6A85] bg-[#F8FAFF] border border-[#DCE5F7]"
            >
              Keep as is
            </button>
            <button
              onClick={run}
              disabled={busy}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white disabled:opacity-50 ${
                config.tone === "danger" ? "bg-[#B23B3B]" : "bg-[#F37021]"
              }`}
            >
              {busy && <RefreshCw size={14} className="animate-spin" />}
              {config.confirmLabel}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};

const AdjustPaymentModal = ({
  bill,
  onClose,
  onSave,
}: {
  bill: LedgerBill | null;
  onClose: () => void;
  onSave: (args: {
    bill: LedgerBill;
    newAmount: number;
    note: string;
    updatedBy: string;
  }) => Promise<void>;
}) => {
  const [mode, setMode] = useState<"add" | "set">("add");
  const [amountInput, setAmountInput] = useState("");
  const [note, setNote] = useState("");
  const [updatedBy] = useState("Nischal");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<AdjustmentRecord[]>([]);

  useEffect(() => {
    if (!bill) return;
    setHistory(readAdjustments(bill.bill_no).slice(0, 3));
    setMode("add");
    const remaining = Math.max(0, bill.grand_total - bill.verified_paid_amount);
    setAmountInput(remaining > 0 ? String(remaining) : "0");
    setNote("");
    setError("");
  }, [bill]);

  if (!bill) return null;
  const parsed = parseFloat(amountInput);
  const validInput = !isNaN(parsed) && parsed >= 0;
  const finalVerifiedPaid = validInput
    ? mode === "add"
      ? Number((bill.verified_paid_amount + parsed).toFixed(2))
      : Number(parsed.toFixed(2))
    : bill.verified_paid_amount;

  const submit = async () => {
    if (!validInput) return setError("Enter a valid amount of zero or more.");
    if (finalVerifiedPaid > bill.grand_total + 0.01) {
      return setError("Total verified paid amount cannot exceed grand total.");
    }
    setBusy(true);
    setError("");
    try {
      await onSave({
        bill,
        newAmount: Math.min(finalVerifiedPaid, bill.grand_total),
        note: note.trim(),
        updatedBy,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || "Adjustment failed to save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} width="max-w-lg">
      <div className="flex items-center justify-between px-6 py-4 border-b-4 border-b-[#1B3B8B] bg-[#F8FAFF]">
        <div>
          <h3 className="font-sans text-lg font-extrabold text-[#1B3B8B]">
            Add / Edit Verified Payment
          </h3>
          <p className="text-xs font-bold text-[#5A6A85]">
            {bill.bill_no} · {bill.party_name}
          </p>
        </div>
        <button onClick={onClose} className="p-1.5 rounded-full hover:bg-[#EEF3FC] text-[#5A6A85]">
          <X size={18} />
        </button>
      </div>
      <div className="p-6 space-y-4 overflow-y-auto">
        {error && (
          <p className="rounded-xl bg-[#F3DAD6] px-4 py-2.5 text-xs font-bold text-[#B23B3B]">
            {error}
          </p>
        )}

        <div className="inline-flex rounded-xl bg-[#F8FAFF] border border-[#DCE5F7] p-1">
          <button
            type="button"
            onClick={() => {
              setMode("add");
              const rem = Math.max(0, bill.grand_total - bill.verified_paid_amount);
              setAmountInput(rem > 0 ? String(rem) : "0");
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
              mode === "add" ? "bg-[#1E8F6F] text-white" : "text-[#5A6A85]"
            }`}
          >
            Add Payment
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("set");
              setAmountInput(String(bill.verified_paid_amount));
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
              mode === "set" ? "bg-[#1B3B8B] text-white" : "text-[#5A6A85]"
            }`}
          >
            Set Exact Paid Total
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3 text-xs tabular-nums">
          <div className="rounded-xl bg-[#F8FAFF] border border-[#DCE5F7] p-3">
            <p className="text-[#5A6A85] font-bold">Grand Total</p>
            <p className="font-black text-[#1B3B8B] mt-1">{npr(bill.grand_total)}</p>
          </div>
          <div className="rounded-xl bg-[#F8FAFF] border border-[#DCE5F7] p-3">
            <p className="text-[#5A6A85] font-bold">New Verified Paid</p>
            <p className="font-black text-[#1E8F6F] mt-1">{npr(finalVerifiedPaid)}</p>
          </div>
          <div className="rounded-xl bg-[#F8FAFF] border border-[#DCE5F7] p-3">
            <p className="text-[#5A6A85] font-bold">New Remaining</p>
            <p className="font-black text-[#B23B3B] mt-1">
              {npr(Math.max(0, bill.grand_total - finalVerifiedPaid))}
            </p>
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase text-[#5A6A85] mb-1">
            {mode === "add"
              ? "Amount to Add to Verified Paid (NPR)"
              : "New Verified Paid Total (NPR)"}
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            className="w-full rounded-xl border border-[#DCE5F7] bg-[#FAFBFD] px-3 py-2.5 text-sm font-bold tabular-nums outline-none focus:border-[#1B3B8B]"
          />
          {mode === "add" && (
            <p className="text-[11px] text-[#5A6A85] mt-1 tabular-nums">
              Current verified paid: {npr(bill.verified_paid_amount)} +{" "}
              {npr(validInput ? parsed : 0)} ={" "}
              <strong className="text-[#1E8F6F]">{npr(finalVerifiedPaid)}</strong>
            </p>
          )}
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase text-[#5A6A85] mb-1">
            Note (optional)
          </label>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional bank ref / cash note..."
            className="w-full rounded-xl border border-[#DCE5F7] bg-[#FAFBFD] px-3 py-2 text-sm font-bold outline-none resize-none"
          />
        </div>

        {history.length > 0 && (
          <div className="rounded-xl border border-[#DCE5F7] bg-[#F8FAFF] p-3 text-xs space-y-1">
            <p className="text-[10px] font-bold uppercase text-[#5A6A85]">Recent Updates</p>
            {history.map((h, i) => (
              <p key={i} className="text-[#334155] tabular-nums">
                {formatBsDate(h.at)}: {npr(h.previous_amount)} → {npr(h.new_amount)}
                {h.note ? ` (${h.note})` : ""}
              </p>
            ))}
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2 px-6 py-4 border-t border-[#DCE5F7] bg-[#F8FAFF]">
        <button onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-bold text-[#5A6A85]">
          Cancel
        </button>
        <button
          onClick={submit}
          disabled={busy}
          className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-[#1B3B8B] hover:bg-[#142B6F] disabled:opacity-50"
        >
          {busy ? "Saving..." : "Save Verified Paid"}
        </button>
      </div>
    </Modal>
  );
};

const BillFormModal = ({
  supabase,
  isOpen,
  initialDirection,
  editingBill,
  syllabi,
  onClose,
  onSaved,
}: {
  supabase: any;
  isOpen: boolean;
  initialDirection: BillDirection;
  editingBill: LedgerBill | null;
  syllabi: SyllabusOption[];
  onClose: () => void;
  onSaved: (msg: string) => void;
}) => {
  const isEdit = !!editingBill;
  const [direction, setDirection] = useState<BillDirection>(initialDirection);
  const [date, setDate] = useState(ktmDateStr(new Date()));
  const [partyName, setPartyName] = useState("");
  const [email, setEmail] = useState("");
  const [panVat, setPanVat] = useState("");
  const [contact, setContact] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<BillType>("Services");
  const [unitPrice, setUnitPrice] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [discountPct, setDiscountPct] = useState(0);
  const [initialPaid, setInitialPaid] = useState(0);
  const [proofMode, setProofMode] = useState<"url" | "note">("url");
  const [proofLink, setProofLink] = useState("");
  const [proofNote, setProofNote] = useState("");
  const [remarks, setRemarks] = useState("");
  const [outTotal, setOutTotal] = useState(0);
  const [outVat, setOutVat] = useState(0);
  const [billPhotoUrl, setBillPhotoUrl] = useState("");
  const [vatPaid, setVatPaid] = useState(false);

  const [uploadingImg, setUploadingImg] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setError("");
    if (editingBill) {
      setDirection(editingBill.direction);
      setDate(editingBill.date || ktmDateStr(new Date()));
      setPartyName(editingBill.party_name);
      setEmail(editingBill.party_email || "");
      setPanVat(editingBill.party_pan_vat || "");
      setContact(editingBill.party_contact || "");
      setLocation(editingBill.location || "");
      setDescription(editingBill.description);
      setType(editingBill.type);
      setUnitPrice(editingBill.unit_price);
      setQuantity(editingBill.quantity);
      setDiscountPct(editingBill.discount_percent);
      setInitialPaid(editingBill.verified_paid_amount || 0);
      setOutTotal(editingBill.grand_total);
      setOutVat(editingBill.vat_amount);
      setBillPhotoUrl(
        editingBill.direction === "outgoing" ? editingBill.proof_url_or_note || "" : ""
      );
      const proof = proofOf(editingBill);
      setProofLink(proof.link);
      setProofNote(proof.note);
      setProofMode(proof.note ? "note" : "url");
      setRemarks(editingBill.remarks || "");
      setVatPaid(editingBill.vat_paid);
    } else {
      setDirection(initialDirection);
      setDate(ktmDateStr(new Date()));
      setPartyName("");
      setEmail("");
      setPanVat("");
      setContact("");
      setLocation("");
      setDescription("");
      setType(initialDirection === "incoming" ? "Services" : "Purchase");
      setUnitPrice(0);
      setQuantity(1);
      setDiscountPct(0);
      setInitialPaid(0);
      setOutTotal(0);
      setOutVat(0);
      setBillPhotoUrl("");
      setProofLink("");
      setProofNote("");
      setProofMode("url");
      setRemarks("");
      setVatPaid(false);
    }
  }, [isOpen, editingBill, initialDirection]);

  const salesTotals = useMemo(
    () => computeSalesTotals(unitPrice, quantity, discountPct),
    [unitPrice, quantity, discountPct]
  );

  const outBasePrice = useMemo(
    () => Math.max(0, Number((outTotal - outVat).toFixed(2))),
    [outTotal, outVat]
  );

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "sales" | "purchases"
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingImg(true);
    setError("");
    try {
      const publicUrl = await uploadCompressedToVatBucket(supabase, file, target);
      if (target === "sales") {
        setProofMode("url");
        setProofLink(publicUrl);
      } else {
        setBillPhotoUrl(publicUrl);
      }
    } catch (err: any) {
      setError(err?.message || `Upload to ${VAT_BUCKET} bucket failed.`);
    } finally {
      setUploadingImg(false);
    }
  };

  const inputCls =
    "w-full rounded-xl border border-[#DCE5F7] bg-[#FAFBFD] px-3 py-2.5 text-sm font-bold text-[#1E293B] outline-none focus:border-[#1B3B8B]";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!partyName.trim()) {
      return setError(
        direction === "incoming" ? "Customer name is required." : "Vendor name is required."
      );
    }

    setBusy(true);
    try {
      if (direction === "incoming") {
        if (!description.trim()) throw new Error("Description is required.");
        if (unitPrice <= 0) throw new Error("Unit price must be greater than zero.");
        if (proofMode === "url" && proofLink.trim() && !isLink(proofLink)) {
          throw new Error("Screenshot link must start with http:// or https://");
        }
        const safePaid = Math.max(0, Number(initialPaid) || 0);
        const payload = {
          date,
          customer_name: partyName.trim(),
          customer_email: email.trim() || null,
          customer_pan_vat: panVat.trim() || null,
          customer_contact: sanitizeNumericContact(contact),
          description: description.trim(),
          type: SALES_TYPES.includes(type) ? type : "Services",
          unit_price: Number(unitPrice),
          quantity: Number(quantity),
          discount_percent: Number(discountPct || 0),
          verified_paid_amount: safePaid,
          payment_screenshot_url:
            (proofMode === "url" ? proofLink.trim() : proofNote.trim()) || null,
          remarks: remarks.trim() || null,
          vat_paid: vatPaid,
        };
        if (isEdit && editingBill) {
          const { error: err } = await supabase
            .from("vat_bills")
            .update({ ...payload, updated_at: new Date().toISOString() })
            .eq("id", editingBill.id);
          if (err) throw err;
          onSaved(`Sales bill ${editingBill.bill_no} updated`);
        } else {
          const { error: err } = await supabase.from("vat_bills").insert([
            {
              ...payload,
              unverified_payment_amount: 0,
            },
          ]);
          if (err) throw err;
          onSaved("Incoming (Sales) bill created");
        }
      } else {
        if (outTotal <= 0) throw new Error("Total amount must be greater than zero.");
        if (billPhotoUrl.trim() && !isLink(billPhotoUrl)) {
          throw new Error("Bill photo URL must start with http:// or https://");
        }
        const payload = {
          date,
          vendor_name: partyName.trim(),
          vendor_number: contact.trim() || null,
          vendor_email: email.trim() || null,
          vendor_pan: panVat.trim() || null,
          total_amount: Number(outTotal),
          vat_amount: Number(outVat || 0),
          location: location.trim() || null,
          description: description.trim() || null,
          bill_image_url: billPhotoUrl.trim() || null,
          vat_paid: vatPaid,
          updated_at: new Date().toISOString(),
        };
        if (isEdit && editingBill) {
          const { error: err } = await supabase
            .from("outgoing_vat_bills")
            .update(payload)
            .eq("id", editingBill.id);
          if (err) throw err;
          onSaved(`Purchase bill ${editingBill.bill_no} updated`);
        } else {
          const { error: err } = await supabase
            .from("outgoing_vat_bills")
            .insert([payload]);
          if (err) throw err;
          onSaved("Outgoing (Purchase) bill created");
        }
      }
      onClose();
    } catch (err: any) {
      setError(err?.message || "Failed to save bill.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={isOpen} onClose={onClose} width="max-w-5xl">
      <div className="flex items-center justify-between px-6 py-4 border-b-4 border-b-[#F26B1D] bg-[#0D2350] text-white">
        <div>
          <h3 className="font-sans text-xl font-extrabold">
            {isEdit
              ? direction === "incoming"
                ? `Edit Sales Invoice ${editingBill?.bill_no}`
                : `Edit Purchase Bill ${editingBill?.bill_no}`
              : direction === "incoming"
              ? "Create Sales Invoice (Incoming)"
              : "Create Purchase Bill (Outgoing)"}
          </h3>
          <p className="text-xs font-bold text-blue-100">
            BS: {formatBsDate(date)} · AD: {date}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close bill dialog"
          onClick={onClose}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full hover:bg-white/15 text-white"
        >
          <X size={18} />
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex-1 overflow-y-auto grid lg:grid-cols-[1fr_290px]"
      >
        <div className="p-6 space-y-5">
          {error && (
            <div className="rounded-xl border border-[#EAC2BC] bg-[#F3DAD6] px-4 py-3 text-xs font-bold text-[#B23B3B]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between pb-3 border-b border-[#DCE5F7]">
            <span className="text-xs font-bold uppercase tracking-wider text-[#5A6A85]">
              Bill Type
            </span>
            {isEdit ? (
              <DirectionBadge direction={direction} />
            ) : (
              <div className="inline-flex rounded-xl bg-[#F8FAFF] border border-[#DCE5F7] p-1">
                <button
                  type="button"
                  onClick={() => setDirection("incoming")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
                    direction === "incoming"
                      ? "bg-[#1E8F6F] text-white"
                      : "text-[#5A6A85]"
                  }`}
                >
                  Incoming (Sales)
                </button>
                <button
                  type="button"
                  onClick={() => setDirection("outgoing")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${
                    direction === "outgoing"
                      ? "bg-[#F37021] text-white"
                      : "text-[#5A6A85]"
                  }`}
                >
                  Outgoing (Purchase)
                </button>
              </div>
            )}
          </div>

          {direction === "incoming" ? (
            <>
              <fieldset className="rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3.5 space-y-3">
                <legend className="px-1 text-xs font-extrabold uppercase tracking-wider text-[#12326B]">
                  Customer Identity &amp; Tax Identifier
                </legend>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#12326B] mb-1">
                      Customer Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={partyName}
                      onChange={(e) => setPartyName(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#12326B] mb-1">
                      Customer PAN / VAT Number (Tax ID)
                    </label>
                    <input
                      type="text"
                      value={panVat}
                      onChange={(e) => setPanVat(e.target.value)}
                      placeholder="9-digit PAN / VAT"
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#12326B] mb-1">
                      Invoice Date (AD input · BS: {formatBsDate(date)})
                    </label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#12326B] mb-1">
                      Category *
                    </label>
                    <select
                      value={type}
                      onChange={(e) => setType(e.target.value as BillType)}
                      className={inputCls}
                    >
                      {SALES_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </fieldset>

              <fieldset className="rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3.5 space-y-3">
                <legend className="px-1 text-xs font-extrabold uppercase tracking-wider text-[#12326B]">
                  Customer Contact Details
                </legend>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#12326B] mb-1">
                      Customer Phone Number
                    </label>
                    <input
                      type="tel"
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#12326B] mb-1">
                      Customer Email
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-[#12326B] mb-1">
                      Line Item Description *
                    </label>
                    <input
                      type="text"
                      required
                      list="tax-syllabi-list"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className={inputCls}
                    />
                    <datalist id="tax-syllabi-list">
                      {syllabi.map((s) => (
                        <option key={s.id} value={s.name} />
                      ))}
                    </datalist>
                  </div>
                </div>
              </fieldset>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#12326B] mb-1">
                    Unit Rate (NPR, excl. VAT) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(parseFloat(e.target.value) || 0)}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#12326B] mb-1">
                    Quantity *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(parseFloat(e.target.value) || 1)}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#12326B] mb-1">
                    Discount (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={discountPct}
                    onChange={(e) => setDiscountPct(parseFloat(e.target.value) || 0)}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#047857] mb-1">
                    Verified Paid (NPR)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={initialPaid}
                    onChange={(e) => setInitialPaid(parseFloat(e.target.value) || 0)}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
              </div>

              <fieldset className="rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3.5 space-y-3">
                <legend className="px-1 text-xs font-extrabold uppercase tracking-wider text-[#12326B]">
                  Sales Payment Proof (optional)
                </legend>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#5B6472]">
                    Option 1: Upload image to VATBILLS storage
                  </span>
                  <label className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#12326B] px-3.5 py-2 text-xs font-bold text-white cursor-pointer hover:bg-[#0C2350] focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-[#12326B]">
                    {uploadingImg ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Upload size={13} />
                    )}
                    {uploadingImg ? "Compressing & Uploading..." : "Upload Image (VATBILLS)"}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingImg}
                      onChange={(e) => handleImageUpload(e, "sales")}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-wider text-[#5B6472]">
                  <span className="h-px flex-1 bg-[#DCE3ED]" />
                  <span>OR enter a proof link / written note</span>
                  <span className="h-px flex-1 bg-[#DCE3ED]" />
                </div>

                <div className="inline-flex rounded-xl bg-white border border-[#DCE3ED] p-1">
                  <button
                    type="button"
                    aria-pressed={proofMode === "url"}
                    onClick={() => setProofMode("url")}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold ${
                      proofMode === "url" ? "bg-[#12326B] text-white" : "text-[#5B6472]"
                    }`}
                  >
                    <Link2 size={12} /> Screenshot Link
                  </button>
                  <button
                    type="button"
                    aria-pressed={proofMode === "note"}
                    onClick={() => setProofMode("note")}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold ${
                      proofMode === "note" ? "bg-[#12326B] text-white" : "text-[#5B6472]"
                    }`}
                  >
                    <StickyNote size={12} /> Written Note
                  </button>
                </div>

                {proofMode === "url" ? (
                  <div className="space-y-1.5">
                    <input
                      type="url"
                      value={proofLink}
                      onChange={(e) => setProofLink(e.target.value)}
                      placeholder="https://..."
                      className={inputCls}
                    />
                    {isLink(proofLink) && (
                      <a
                        href={proofLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#12326B] hover:underline"
                      >
                        <ExternalLink size={12} /> Preview uploaded sales proof
                      </a>
                    )}
                  </div>
                ) : (
                  <textarea
                    rows={2}
                    value={proofNote}
                    onChange={(e) => setProofNote(e.target.value)}
                    placeholder="Payment reference or manual note"
                    className={`${inputCls} resize-none`}
                  />
                )}
              </fieldset>

              <div>
                <label className="block text-xs font-bold text-[#12326B] mb-1">
                  Remarks
                </label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className={`${inputCls} resize-none`}
                />
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <fieldset className="rounded-xl border border-[#F5C29B] bg-[#FFFBF7] p-3.5 space-y-3">
                <legend className="px-1 text-xs font-extrabold uppercase tracking-wider text-[#B44209]">
                  Vendor Identity &amp; Tax Identifier
                </legend>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#12326B] mb-1">
                      Vendor Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={partyName}
                      onChange={(e) => setPartyName(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#12326B] mb-1">
                      Vendor PAN / VAT Number (Tax ID)
                    </label>
                    <input
                      type="text"
                      value={panVat}
                      onChange={(e) => setPanVat(e.target.value)}
                      placeholder="9-digit Vendor PAN"
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#12326B] mb-1">
                      Bill Date (AD input · BS: {formatBsDate(date)})
                    </label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#12326B] mb-1">
                      Location
                    </label>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="Kathmandu / Lalitpur..."
                      className={inputCls}
                    />
                  </div>
                </div>
              </fieldset>

              <fieldset className="rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3.5 space-y-3">
                <legend className="px-1 text-xs font-extrabold uppercase tracking-wider text-[#12326B]">
                  Vendor Contact Details
                </legend>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#12326B] mb-1">
                      Vendor Phone Number
                    </label>
                    <input
                      type="tel"
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#12326B] mb-1">
                      Vendor Email
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                </div>
              </fieldset>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#12326B] mb-1">
                    Final Billed Total (NPR, incl. 13% VAT) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={outTotal}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value) || 0;
                      const split = splitTotalWith13Vat(val);
                      setOutTotal(val);
                      setOutVat(split.vat);
                    }}
                    className={`${inputCls} tabular-nums`}
                  />
                  <p className="text-xs font-semibold text-[#12326B] mt-1 tabular-nums">
                    Base (excl. VAT): {npr(outBasePrice)} + 13% VAT: {npr(outVat)}
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#12326B] mb-1">
                    VAT Component (NPR · 13% auto-calc)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={outVat}
                    onChange={(e) => setOutVat(parseFloat(e.target.value) || 0)}
                    className={`${inputCls} tabular-nums`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#12326B] mb-1">
                    Purchase Description
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="What was purchased?"
                    className={inputCls}
                  />
                </div>
              </div>

              <fieldset className="rounded-xl border border-[#F5C29B] bg-[#FFFBF7] p-3.5 space-y-3">
                <legend className="px-1 text-xs font-extrabold uppercase tracking-wider text-[#B44209]">
                  Purchase Bill Photo (optional)
                </legend>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#5B6472]">
                    Option 1: Upload bill photo to VATBILLS storage
                  </span>
                  <label className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#F26B1D] px-3.5 py-2 text-xs font-bold text-white cursor-pointer hover:bg-[#D95E14] focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-[#F26B1D]">
                    {uploadingImg ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Upload size={13} />
                    )}
                    {uploadingImg ? "Compressing & Uploading..." : "Upload Bill Photo (VATBILLS)"}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingImg}
                      onChange={(e) => handleImageUpload(e, "purchases")}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-wider text-[#5B6472]">
                  <span className="h-px flex-1 bg-[#F5C29B]" />
                  <span>OR paste existing bill photo URL</span>
                  <span className="h-px flex-1 bg-[#F5C29B]" />
                </div>

                <input
                  type="url"
                  value={billPhotoUrl}
                  onChange={(e) => setBillPhotoUrl(e.target.value)}
                  placeholder="https://..."
                  className={inputCls}
                />
                {isLink(billPhotoUrl) && (
                  <a
                    href={billPhotoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#B44209] hover:underline"
                  >
                    <ExternalLink size={12} /> Preview uploaded purchase bill photo
                  </a>
                )}
              </fieldset>
            </div>
          )}

          <label className="inline-flex items-center gap-2.5 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={vatPaid}
              onChange={(e) => setVatPaid(e.target.checked)}
              className="h-4 w-4 accent-[#1E8F6F] rounded"
            />
            <span className="text-sm font-bold text-[#1E293B]">
              VAT Paid / Entered in Government Records
            </span>
          </label>
        </div>

        <aside className="bg-[#F7F9FC] border-t lg:border-t-0 lg:border-l border-[#DCE3ED] p-6 flex flex-col">
          <h4 className="font-sans text-base font-extrabold text-[#12326B] mb-4">
            {direction === "incoming" ? "Sales Invoice Preview" : "Purchase Bill Preview"}
          </h4>
          <dl className="space-y-2.5 text-sm tabular-nums">
            <div className="flex justify-between gap-2">
              <dt className="text-[#5B6472] font-medium">
                {direction === "incoming" ? "Taxable (excl. VAT)" : "Base Price (excl. VAT)"}
              </dt>
              <dd className="font-bold text-[#111827]">
                {npr(direction === "incoming" ? salesTotals.taxable : outBasePrice)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-[#5B6472] font-medium">VAT (13%)</dt>
              <dd className="font-bold text-[#111827]">
                {npr(direction === "incoming" ? salesTotals.vat : outVat)}
              </dd>
            </div>
            <div className="flex justify-between gap-2 border-t border-[#DCE3ED] pt-3">
              <dt className="font-black text-[#12326B]">Final Total (incl. VAT)</dt>
              <dd
                className={`text-lg font-black ${
                  direction === "incoming" ? "text-[#047857]" : "text-[#B91C1C]"
                }`}
              >
                {direction === "incoming" ? "+" : "−"}
                {npr(direction === "incoming" ? salesTotals.grandTotal : outTotal)}
              </dd>
            </div>
          </dl>
          <div className="mt-auto pt-6 flex flex-col gap-2">
            <button
              type="submit"
              disabled={busy || uploadingImg}
              className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white shadow-sm disabled:opacity-50 ${
                direction === "incoming"
                  ? "bg-[#12326B] hover:bg-[#0C2350]"
                  : "bg-[#B44209] hover:bg-[#9A3412]"
              }`}
            >
              {busy && <RefreshCw size={15} className="animate-spin" />}
              {isEdit
                ? direction === "incoming"
                  ? "Save Sales Invoice"
                  : "Save Purchase Bill"
                : direction === "incoming"
                ? "Create Sales Invoice"
                : "Create Purchase Bill"}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="w-full rounded-xl border border-[#DCE5F7] bg-white py-2.5 text-sm font-bold text-[#5A6A85]"
            >
              Discard
            </button>
          </div>
        </aside>
      </form>
    </Modal>
  );
};

/* ============================================================================
   TAX MANAGER (MAIN WORKSPACE — GYANHUB BLUE & ORANGE + GREEN/RED AMOUNTS)
============================================================================ */

function TaxManager({ supabase }: { supabase: any }) {
  const router = useRouter();
  const ledgerRef = useRef<HTMLDivElement>(null);

  const todayBs = useMemo(() => adToBs(new Date()), []);
  const thisMonthName = BS_MONTHS[todayBs.month];
  const lastMonthName = BS_MONTHS[todayBs.month === 0 ? 11 : todayBs.month - 1];

  const [bills, setBills] = useState<LedgerBill[]>([]);
  const [syllabi, setSyllabi] = useState<SyllabusOption[]>([]);
  const [vatMetaMap, setVatMetaMap] = useState<Record<string, VatEntryMeta>>({});
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [rangePreset, setRangePreset] = useState<RangePreset>("this_month");
  const [directionFilter, setDirectionFilter] = useState<"all" | BillDirection>("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [vatPaidFilter, setVatPaidFilter] = useState<"all" | "paid" | "pending">("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [showFormModal, setShowFormModal] = useState(false);
  const [createDirection, setCreateDirection] = useState<BillDirection>("incoming");
  const [editingBill, setEditingBill] = useState<LedgerBill | null>(null);
  const [adjustBill, setAdjustBill] = useState<LedgerBill | null>(null);
  const [proofBill, setProofBill] = useState<LedgerBill | null>(null);
  const [confirm, setConfirm] = useState<ConfirmConfig | null>(null);

  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const pushToast = useCallback((tone: Toast["tone"], title: string, detail?: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, tone, title, detail }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [inRes, outRes, sylRes] = await Promise.all([
        supabase.from("vat_bills").select("*").order("created_at", { ascending: false }),
        supabase
          .from("outgoing_vat_bills")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase.from("syllabi_v2").select("id, name").order("name", { ascending: true }),
      ]);

      const incoming = (inRes.data || []).map(normalizeIncomingRow);
      const outgoing = (outRes.data || []).map(normalizeOutgoingRow);
      if (inRes.error) pushToast("error", "Incoming bills error", inRes.error.message);
      if (outRes.error) pushToast("error", "Outgoing bills error", outRes.error.message);

      setBills(
        [...incoming, ...outgoing].sort(
          (a, b) => +new Date(b.created_at) - +new Date(a.created_at)
        )
      );
      if (sylRes.data) setSyllabi(sylRes.data);
      setVatMetaMap(readVatMetaMap());
    } finally {
      setLoading(false);
    }
  }, [supabase, pushToast]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const bounds = useMemo(() => getNepaliRangeBounds(rangePreset), [rangePreset]);

  const periodBills = useMemo(() => {
    if (bounds.isAll) return bills;
    return bills.filter((b) => b.date >= bounds.start && b.date <= bounds.end);
  }, [bills, bounds]);

  const previousBills = useMemo(() => {
    if (bounds.isAll || !bounds.prevStart || !bounds.prevEnd) return [];
    return bills.filter((b) => b.date >= bounds.prevStart && b.date <= bounds.prevEnd);
  }, [bills, bounds]);

  const stats = useMemo(() => {
    const live = (list: LedgerBill[]) => list.filter((b) => b.payment_status !== "cancelled");
    const cur = live(periodBills);
    const prev = live(previousBills);
    const pct = (now: number, before: number): number | null =>
      !previousBills.length || before === 0 ? null : ((now - before) / before) * 100;

    const inCur = cur.filter((b) => b.direction === "incoming");
    const outCur = cur.filter((b) => b.direction === "outgoing");
    const inPrev = prev.filter((b) => b.direction === "incoming");
    const outPrev = prev.filter((b) => b.direction === "outgoing");

    const sales = inCur.reduce((s, b) => s + b.grand_total, 0);
    const purchases = outCur.reduce((s, b) => s + b.grand_total, 0);
    const incomingVat = inCur.reduce((s, b) => s + b.vat_amount, 0);
    const outgoingVat = outCur.reduce((s, b) => s + b.vat_amount, 0);
    const balanceVat = incomingVat - outgoingVat;

    const pendingVatBills = cur.filter((b) => !b.vat_paid);
    const paidVatBills = cur.filter((b) => b.vat_paid);
    const pendingVatAmt = pendingVatBills.reduce((s, b) => s + b.vat_amount, 0);
    const paidVatAmt = paidVatBills.reduce((s, b) => s + b.vat_amount, 0);

    return {
      inCount: inCur.length,
      outCount: outCur.length,
      sales,
      purchases,
      incomingVat,
      outgoingVat,
      balanceVat,
      pendingVatCount: pendingVatBills.length,
      pendingVatAmt,
      paidVatCount: paidVatBills.length,
      paidVatAmt,
      salesChange: pct(sales, inPrev.reduce((s, b) => s + b.grand_total, 0)),
      purchasesChange: pct(purchases, outPrev.reduce((s, b) => s + b.grand_total, 0)),
      pendingChange: pct(
        pendingVatAmt,
        prev.filter((b) => !b.vat_paid).reduce((s, b) => s + b.vat_amount, 0)
      ),
      paidChange: pct(
        paidVatAmt,
        prev.filter((b) => b.vat_paid).reduce((s, b) => s + b.vat_amount, 0)
      ),
    };
  }, [periodBills, previousBills]);

  const buckets = useMemo<Bucket[]>(() => {
    const source = periodBills.filter((b) => b.payment_status !== "cancelled");
    if (source.length === 0) return [];
    const map = new Map<string, Bucket>();

    source.forEach((b) => {
      const k = b.date;
      const bkt = map.get(k) || { label: formatBsShort(k), sales: 0, purchases: 0 };
      if (b.direction === "incoming") bkt.sales += b.grand_total;
      else bkt.purchases += b.grand_total;
      map.set(k, bkt);
    });
    return Array.from(map.entries())
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([, v]) => v);
  }, [periodBills]);

  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    const min = minAmount ? Number(minAmount) : null;
    const max = maxAmount ? Number(maxAmount) : null;

    const list = periodBills.filter((b) => {
      if (directionFilter !== "all" && b.direction !== directionFilter) return false;
      if (typeFilter !== "all" && b.type !== typeFilter) return false;
      if (vatPaidFilter === "paid" && !b.vat_paid) return false;
      if (vatPaidFilter === "pending" && b.vat_paid) return false;
      if (statusFilter === "pending_verify" && b.unverified_payment_amount <= 0)
        return false;
      if (
        statusFilter !== "all" &&
        statusFilter !== "pending_verify" &&
        b.payment_status !== statusFilter
      )
        return false;
      if (min !== null && b.grand_total < min) return false;
      if (max !== null && b.grand_total > max) return false;
      if (q) {
        const hit =
          b.bill_no.toLowerCase().includes(q) ||
          b.party_name.toLowerCase().includes(q) ||
          b.description.toLowerCase().includes(q) ||
          (b.party_pan_vat || "").toLowerCase().includes(q) ||
          (b.party_email || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "oldest") return a.date.localeCompare(b.date);
      if (sortBy === "amount_desc") return b.grand_total - a.grand_total;
      if (sortBy === "amount_asc") return a.grand_total - b.grand_total;
      if (sortBy === "outstanding_desc") return outstandingOf(b) - outstandingOf(a);
      return b.date.localeCompare(a.date);
    });
  }, [
    periodBills,
    directionFilter,
    typeFilter,
    vatPaidFilter,
    statusFilter,
    minAmount,
    maxAmount,
    search,
    sortBy,
  ]);

  useEffect(() => {
    setPage(1);
  }, [
    directionFilter,
    typeFilter,
    vatPaidFilter,
    statusFilter,
    search,
    rangePreset,
    pageSize,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredBills.length / pageSize));
  const paginatedBills = filteredBills.slice((page - 1) * pageSize, page * pageSize);

  const columnTotals = useMemo(
    () =>
      filteredBills.reduce(
        (acc, b) => {
          if (b.payment_status === "cancelled") return acc;
          acc.taxable += b.taxable_amount;
          acc.vat += b.vat_amount;
          acc.total += b.grand_total;
          acc.paid += b.verified_paid_amount;
          acc.outstanding += outstandingOf(b);
          return acc;
        },
        { taxable: 0, vat: 0, total: 0, paid: 0, outstanding: 0 }
      ),
    [filteredBills]
  );

  const focusSheetWith = (
    dir: "all" | BillDirection,
    vat: "all" | "paid" | "pending"
  ) => {
    setDirectionFilter(dir);
    setVatPaidFilter(vat);
    setStatusFilter("all");
    ledgerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const replaceBill = (updated: LedgerBill) =>
    setBills((prev) => prev.map((b) => (b.uid === updated.uid ? updated : b)));

  const handleToggleVatPaid = async (
    bill: LedgerBill,
    nextPaid: boolean,
    meta?: VatEntryMeta
  ) => {
    const { data, error } = await supabase
      .from(bill.sourceTable)
      .update({ vat_paid: nextPaid, updated_at: new Date().toISOString() })
      .eq("id", bill.id)
      .select()
      .single();
    if (error) {
      pushToast("error", "VAT update failed", error.message);
      return;
    }
    saveVatMeta(bill.uid, nextPaid && meta ? meta : null);
    setVatMetaMap(readVatMetaMap());
    replaceBill(
      bill.direction === "incoming"
        ? normalizeIncomingRow(data)
        : normalizeOutgoingRow(data)
    );
    pushToast(
      "success",
      nextPaid ? "Marked VAT Paid" : "Reverted to Pending",
      bill.bill_no
    );
  };

  const handleBulkVatPaid = async () => {
    const targets = bills.filter(
      (b) => selectedUids.includes(b.uid) && !b.vat_paid
    );
    const inIds = targets.filter((b) => b.direction === "incoming").map((b) => b.id);
    const outIds = targets.filter((b) => b.direction === "outgoing").map((b) => b.id);
    const ops: Promise<any>[] = [];
    if (inIds.length > 0) {
      ops.push(
        supabase
          .from("vat_bills")
          .update({ vat_paid: true, updated_at: new Date().toISOString() })
          .in("id", inIds)
      );
    }
    if (outIds.length > 0) {
      ops.push(
        supabase
          .from("outgoing_vat_bills")
          .update({ vat_paid: true, updated_at: new Date().toISOString() })
          .in("id", outIds)
      );
    }
    const results = await Promise.all(ops);
    const err = results.find((r) => r.error)?.error;
    if (err) {
      pushToast("error", "Bulk VAT update failed", err.message);
      return;
    }
    setSelectedUids([]);
    fetchAll();
    pushToast("success", "Bulk VAT Paid updated", `${targets.length} bills updated`);
  };

  const handleExportCsv = (rowsToExport: LedgerBill[]) => {
    const headers = [
      "Bill No",
      "Direction",
      "BS Date",
      "Party",
      "PAN/VAT",
      "Taxable",
      "VAT",
      "Total",
      "Paid",
      "Outstanding",
      "Status",
      "VAT Paid",
    ];
    const rows = rowsToExport.map((b) => [
      b.bill_no,
      b.direction === "incoming" ? "Incoming (Sales)" : "Outgoing (Purchase)",
      `"${formatBsDate(b.date)}"`,
      `"${b.party_name.replace(/"/g, '""')}"`,
      b.party_pan_vat || "",
      b.taxable_amount.toFixed(2),
      b.vat_amount.toFixed(2),
      b.grand_total.toFixed(2),
      b.verified_paid_amount.toFixed(2),
      outstandingOf(b).toFixed(2),
      b.payment_status,
      b.vat_paid ? "Yes" : "No",
    ]);
    const csv =
      "\uFEFF" +
      [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gyanhub-vat-${rangePreset}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast("success", "CSV exported", `${rowsToExport.length} bills downloaded`);
  };

  const handleVerify = async (bill: LedgerBill) => {
    setProcessing(bill.uid);
    try {
      const newVerified = Number(
        (bill.verified_paid_amount + bill.unverified_payment_amount).toFixed(2)
      );
      const { data, error } = await supabase
        .from("vat_bills")
        .update({
          verified_paid_amount: newVerified,
          unverified_payment_amount: 0,
          updated_at: new Date().toISOString(),
        })
        .eq("id", bill.id)
        .select()
        .single();
      if (error) throw error;
      replaceBill(normalizeIncomingRow(data));
      pushToast(
        "success",
        "Payment verified",
        `${npr(bill.unverified_payment_amount)} on ${bill.bill_no}`
      );
    } catch (err: any) {
      pushToast("error", "Verification failed", err?.message);
    } finally {
      setProcessing(null);
    }
  };

  const handleReject = async (bill: LedgerBill) => {
    setProcessing(bill.uid);
    try {
      const { data, error } = await supabase
        .from("vat_bills")
        .update({
          unverified_payment_amount: 0,
          updated_at: new Date().toISOString(),
        })
        .eq("id", bill.id)
        .select()
        .single();
      if (error) throw error;
      replaceBill(normalizeIncomingRow(data));
      pushToast("info", "Payment rejected", `${bill.bill_no} remains unpaid.`);
    } catch (err: any) {
      pushToast("error", "Rejection failed", err?.message);
    } finally {
      setProcessing(null);
    }
  };

  const handleCancelBill = async (bill: LedgerBill) => {
    const { data, error } = await supabase
      .from("vat_bills")
      .update({
        cancelled_at: new Date().toISOString(),
        payment_status: "cancelled",
        updated_at: new Date().toISOString(),
      })
      .eq("id", bill.id)
      .select()
      .single();
    if (error) {
      pushToast("error", "Cancel failed", error.message);
      return;
    }
    replaceBill(normalizeIncomingRow(data));
    pushToast("success", "Bill cancelled", `${bill.bill_no} kept on record.`);
  };

  const handleAdjustPayment = async ({
    bill,
    newAmount,
    note,
    updatedBy,
  }: {
    bill: LedgerBill;
    newAmount: number;
    note: string;
    updatedBy: string;
  }) => {
    const safeAmount = Number.isFinite(newAmount)
      ? Math.max(0, Number(newAmount))
      : 0;
    const { data, error } = await supabase
      .from("vat_bills")
      .update({
        verified_paid_amount: safeAmount,
        updated_at: new Date().toISOString(),
      })
      .eq("id", bill.id)
      .select()
      .single();
    if (error) throw error;
    recordAdjustment({
      bill_no: bill.bill_no,
      previous_amount: bill.verified_paid_amount,
      new_amount: safeAmount,
      note,
      updated_by: updatedBy,
      at: ktmDateStr(new Date()),
    });
    replaceBill(normalizeIncomingRow(data));
    pushToast(
      "success",
      "Verified payment saved",
      `${bill.bill_no} now shows ${npr(safeAmount)} paid.`
    );
  };

  const filtersDirty =
    !!search ||
    directionFilter !== "all" ||
    statusFilter !== "all" ||
    vatPaidFilter !== "all" ||
    typeFilter !== "all" ||
    !!minAmount ||
    !!maxAmount ||
    rangePreset !== "this_month";

  const clearFilters = () => {
    setSearch("");
    setDirectionFilter("all");
    setStatusFilter("all");
    setVatPaidFilter("all");
    setTypeFilter("all");
    setMinAmount("");
    setMaxAmount("");
    setRangePreset("this_month");
  };

  const vatTotalCount = stats.paidVatCount + stats.pendingVatCount || 1;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-4 sm:space-y-6 w-full min-w-0 pb-20"
    >
      {/* Header */}
      <SectionHeader
        eyebrow={`Tax & Compliance · ${formatBsDate(new Date())}`}
        title="VAT Billing"
        subtitle="Incoming sales, outgoing purchases, verification & monthly VAT."
        action={
          <div className="flex items-center gap-1.5 sm:gap-2 relative">
            <button
              onClick={() => handleExportCsv(filteredBills)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE5F7] bg-white px-3 py-2 sm:px-4 sm:py-2.5 text-xs font-bold text-[#1B3B8B] shadow-2xs hover:bg-[#EEF3FC]"
            >
              <Download size={13} className="text-[#F37021]" />
              <span>Export CSV</span>
            </button>
            <button
              onClick={fetchAll}
              className="inline-flex items-center justify-center rounded-xl border border-[#DCE5F7] bg-white p-2 sm:p-2.5 text-xs font-bold text-[#1B3B8B] shadow-2xs hover:bg-[#EEF3FC]"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            </button>
            <div className="relative">
              <button
                onClick={() => setShowCreateMenu((m) => !m)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F37021] hover:bg-[#D95E14] px-3.5 py-2 sm:px-5 sm:py-2.5 text-xs font-bold text-white shadow-2xs"
              >
                <Plus size={14} /> Create Bill <ChevronDown size={13} />
              </button>
              {showCreateMenu && (
                <div className="absolute right-0 mt-2 w-56 rounded-xl border border-[#DCE5F7] bg-white shadow-xl py-1.5 z-40">
                  <button
                    onClick={() => {
                      setShowCreateMenu(false);
                      setEditingBill(null);
                      setCreateDirection("incoming");
                      setShowFormModal(true);
                    }}
                    className="w-full text-left px-4 py-2.5 text-xs font-bold text-[#1E293B] hover:bg-[#F5F8FF] flex items-center justify-between"
                  >
                    Incoming Bill <DirectionBadge direction="incoming" />
                  </button>
                  <button
                    onClick={() => {
                      setShowCreateMenu(false);
                      setEditingBill(null);
                      setCreateDirection("outgoing");
                      setShowFormModal(true);
                    }}
                    className="w-full text-left px-4 py-2.5 text-xs font-bold text-[#1E293B] hover:bg-[#F5F8FF] flex items-center justify-between"
                  >
                    Outgoing Bill <DirectionBadge direction="outgoing" />
                  </button>
                </div>
              )}
            </div>
          </div>
        }
      />

      {/* TOP FILTER BAR */}
      <div className="sticky top-0 z-20 rounded-xl sm:rounded-2xl border border-[#DCE5F7] bg-white/95 backdrop-blur p-3 sm:p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <div className="flex-1 min-w-[200px] space-y-1">
            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5B6472]"
              />
              <input
                type="search"
                aria-label="Search VAT ledger by bill number, party name, or PAN/VAT number"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search bill no, party, PAN/VAT..."
                className="w-full min-h-[42px] rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] py-2 pl-9 pr-3 text-xs font-semibold text-[#111827] outline-none focus:border-[#12326B]"
              />
            </div>
            <p className="text-[11px] text-[#5B6472] px-1">
              Matches bill number, customer/vendor name, or PAN/VAT number.
            </p>
          </div>

          <select
            value={rangePreset}
            onChange={(e) => setRangePreset(e.target.value as RangePreset)}
            className="rounded-xl border border-[#FFD8BA] bg-[#FFF4EB] px-2.5 py-2 text-xs font-black text-[#1B3B8B] outline-none focus:border-[#F37021]"
          >
            <option value="today">Today ({formatBsDate(new Date())})</option>
            <option value="yesterday">Yesterday</option>
            <option value="15d">Last 15 Days</option>
            <option value="this_month">This Month ({thisMonthName})</option>
            <option value="last_month">Last Month ({lastMonthName})</option>
            <option value="90d">Last 90 Days</option>
            <option value="all">All Time</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-xl border border-[#DCE5F7] bg-[#F8FAFF] px-2.5 py-2 text-xs font-bold text-[#1B3B8B] outline-none focus:border-[#1B3B8B]"
          >
            <option value="all">All Types</option>
            {SALES_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
            <option value="Purchase">Purchase</option>
          </select>

          <button
            onClick={() => setShowMoreFilters((s) => !s)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
              showMoreFilters
                ? "border-[#1B3B8B] bg-[#1B3B8B] text-white"
                : "border-[#DCE5F7] bg-white text-[#1B3B8B]"
            }`}
          >
            <SlidersHorizontal size={13} /> More
          </button>

          {filtersDirty && (
            <button
              onClick={clearFilters}
              className="inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-bold text-[#B23B3B] hover:bg-[#F3DAD6]"
            >
              <X size={13} /> Clear
            </button>
          )}
        </div>

        {showMoreFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#EBF0FA]">
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-[#12326B]">
                Minimum Amount (NPR)
              </span>
              <input
                type="number"
                placeholder="0"
                value={minAmount}
                onChange={(e) => setMinAmount(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-2 text-xs font-bold tabular-nums text-[#111827]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-[#12326B]">
                Maximum Amount (NPR)
              </span>
              <input
                type="number"
                placeholder="No limit"
                value={maxAmount}
                onChange={(e) => setMaxAmount(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-2 text-xs font-bold tabular-nums text-[#111827]"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-[#12326B]">
                Sort ledger by
              </span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-2 text-xs font-bold text-[#12326B]"
              >
                <option value="newest">Sort: Newest</option>
                <option value="oldest">Sort: Oldest</option>
                <option value="amount_desc">Sort: Highest Total</option>
                <option value="amount_asc">Sort: Lowest Total</option>
                <option value="outstanding_desc">Sort: Highest Remaining</option>
              </select>
            </label>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EBF0FA]">
          <div className="flex flex-wrap items-center gap-1">
            {[
              { id: "all", label: "All Status" },
              { id: "unpaid", label: "Unpaid" },
              { id: "pending_verify", label: "Awaiting Verify" },
              { id: "paid", label: "Paid" },
              { id: "cancelled", label: "Cancelled" },
            ].map((c) => (
              <button
                key={c.id}
                onClick={() => setStatusFilter(c.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  statusFilter === c.id
                    ? "bg-[#1B3B8B] text-white"
                    : "bg-[#F8FAFF] text-[#5A6A85] hover:text-[#1B3B8B]"
                }`}
              >
                {c.label}
              </button>
            ))}
            <span className="mx-1 text-[#DCE5F7]">|</span>
            {(["all", "pending", "paid"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setVatPaidFilter(v)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  vatPaidFilter === v
                    ? v === "paid"
                      ? "bg-[#1E8F6F] text-white"
                      : v === "pending"
                      ? "bg-[#F37021] text-white"
                      : "bg-[#1B3B8B] text-white"
                    : "bg-[#F8FAFF] text-[#5A6A85] hover:text-[#1B3B8B]"
                }`}
              >
                {v === "all" ? "All VAT" : v === "paid" ? "VAT Paid" : "VAT Pending"}
              </button>
            ))}
          </div>

          <span className="text-[11px] font-bold text-[#5A6A85] tabular-nums">
            {bounds.isAll
              ? "All Time"
              : `${formatBsDate(bounds.start)} → ${formatBsDate(bounds.end)}`}
          </span>
        </div>
      </div>

      {/* 6 CLICKABLE KPI CARDS — GYANHUB BLUE & ORANGE + GREEN/RED AMOUNTS */}
      <div className="grid grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-4">
        <KpiCard
          loading={loading}
          icon={Receipt}
          label="Incoming Bills"
          value={String(stats.inCount)}
          valueColor="#1E8F6F"
          subline={`+${npr(stats.sales)}`}
          change={stats.salesChange}
          accent="#1B3B8B"
          iconBg="bg-[#EEF3FC] text-[#1B3B8B]"
          active={directionFilter === "incoming" && vatPaidFilter === "all"}
          onClick={() => focusSheetWith("incoming", "all")}
        />
        <KpiCard
          loading={loading}
          icon={FileText}
          label="Outgoing Bills"
          value={String(stats.outCount)}
          valueColor="#B23B3B"
          subline={`−${npr(stats.purchases)}`}
          change={stats.purchasesChange}
          accent="#F37021"
          iconBg="bg-[#FFF4EB] text-[#F37021]"
          active={directionFilter === "outgoing" && vatPaidFilter === "all"}
          onClick={() => focusSheetWith("outgoing", "all")}
        />
        <KpiCard
          loading={loading}
          icon={Wallet}
          label="Total Sales (IN)"
          value={`+${npr(stats.sales)}`}
          valueColor="#1E8F6F"
          subline={`Sales VAT: ${npr(stats.incomingVat)}`}
          change={stats.salesChange}
          accent="#1B3B8B"
          iconBg="bg-[#DCEEE6] text-[#1E8F6F]"
          onClick={() => focusSheetWith("incoming", "all")}
        />
        <KpiCard
          loading={loading}
          icon={ShoppingCart}
          label="Purchases (OUT)"
          value={`−${npr(stats.purchases)}`}
          valueColor="#B23B3B"
          subline={`Purchase VAT: ${npr(stats.outgoingVat)}`}
          change={stats.purchasesChange}
          accent="#F37021"
          iconBg="bg-[#F3DAD6] text-[#B23B3B]"
          onClick={() => focusSheetWith("outgoing", "all")}
        />
        <KpiCard
          loading={loading}
          icon={Clock}
          label="VAT Pending"
          value={npr(stats.pendingVatAmt)}
          valueColor="#B23B3B"
          subline={`${stats.pendingVatCount} pending`}
          change={stats.pendingChange}
          accent="#F37021"
          iconBg="bg-[#FFF4EB] text-[#F37021]"
          emphasis={stats.pendingVatCount > 0}
          active={vatPaidFilter === "pending"}
          onClick={() => focusSheetWith("all", "pending")}
        />
        <KpiCard
          loading={loading}
          icon={CheckCircle2}
          label="VAT Paid / Filed"
          value={npr(stats.paidVatAmt)}
          valueColor="#1E8F6F"
          subline={`${stats.paidVatCount} filed`}
          change={stats.paidChange}
          accent="#1B3B8B"
          iconBg="bg-[#DCEEE6] text-[#1E8F6F]"
          active={vatPaidFilter === "paid"}
          onClick={() => focusSheetWith("all", "paid")}
        />
      </div>

      {/* Balance VAT Position Strip */}
      <div className="rounded-xl border border-[#DCE5F7] bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-bold shadow-2xs">
        <div className="flex items-center gap-2">
          <span className="uppercase tracking-wider text-[#1B3B8B]">Balance VAT:</span>
          <span
            className={`tabular-nums text-sm font-black ${
              stats.balanceVat > 0 ? "text-[#B23B3B]" : "text-[#1E8F6F]"
            }`}
          >
            {stats.balanceVat > 0 ? "+" : stats.balanceVat < 0 ? "−" : ""}
            {npr(Math.abs(stats.balanceVat))}{" "}
            {stats.balanceVat > 0 ? "Payable" : stats.balanceVat < 0 ? "Credit" : "Settled"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span className="text-[#1E8F6F]">Incoming Sales VAT: +{npr(stats.incomingVat)}</span>
          <span className="text-[#B23B3B]">
            Outgoing Purchase VAT: −{npr(stats.outgoingVat)}
          </span>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <section className="xl:col-span-2 rounded-2xl border border-[#DCE5F7] border-t-4 border-t-[#1B3B8B] bg-white p-4 sm:p-5 shadow-2xs min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="font-sans text-sm sm:text-base font-bold text-[#1B3B8B]">
              Sales (IN) vs Purchases (OUT)
            </h3>
            <div className="flex items-center gap-4 text-xs font-bold text-[#5A6A85]">
              <span className="inline-flex items-center gap-1.5 text-[#1E8F6F]">
                <span className="w-4 h-0.5 bg-[#1E8F6F]" /> Sales (IN)
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#B23B3B]">
                <span className="w-4 border-t-2 border-dashed border-[#B23B3B]" /> Purchases (OUT)
              </span>
            </div>
          </div>
          {loading ? (
            <div className="h-[220px] animate-pulse rounded-xl bg-[#F8FAFF]" />
          ) : (
            <SalesVsPurchasesChart buckets={buckets} />
          )}
        </section>

        <section className="rounded-2xl border border-[#DCE5F7] border-t-4 border-t-[#F37021] bg-white p-4 sm:p-5 flex flex-col justify-between shadow-2xs min-w-0">
          <div>
            <h3 className="font-sans text-sm sm:text-base font-bold text-[#1B3B8B] mb-4">
              VAT Filing Progress
            </h3>
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#F8FAFF] border border-[#DCE5F7]">
              <div
                className="bg-[#1E8F6F]"
                style={{ width: `${(stats.paidVatCount / vatTotalCount) * 100}%` }}
              />
              <div
                className="bg-[#F37021]"
                style={{ width: `${(stats.pendingVatCount / vatTotalCount) * 100}%` }}
              />
            </div>
            <div className="mt-4 space-y-2 text-xs font-bold">
              <div className="flex justify-between">
                <span className="text-[#1E8F6F]">VAT Paid / Entered ({stats.paidVatCount})</span>
                <span className="tabular-nums text-[#1E8F6F]">{npr(stats.paidVatAmt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#F37021]">VAT Pending ({stats.pendingVatCount})</span>
                <span className="tabular-nums text-[#B23B3B]">{npr(stats.pendingVatAmt)}</span>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[#EBF0FA] space-y-2 text-xs font-bold tabular-nums">
            <div className="flex justify-between">
              <span className="text-[#5A6A85]">Incoming Sales VAT ({stats.inCount})</span>
              <span className="text-[#1E8F6F]">+{npr(stats.incomingVat)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#5A6A85]">Outgoing Purchase VAT ({stats.outCount})</span>
              <span className="text-[#B23B3B]">−{npr(stats.outgoingVat)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-dashed border-[#DCE5F7] text-sm font-black">
              <span className="text-[#1B3B8B]">Balance VAT</span>
              <span className={stats.balanceVat > 0 ? "text-[#B23B3B]" : "text-[#1E8F6F]"}>
                {stats.balanceVat > 0 ? "+" : stats.balanceVat < 0 ? "−" : ""}
                {npr(Math.abs(stats.balanceVat))}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* Action Centre */}
      <ActionCenter
        bills={periodBills}
        processing={processing}
        onVerify={handleVerify}
        onReject={(b) =>
          setConfirm({
            title: "Reject this payment?",
            tone: "neutral",
            confirmLabel: "Reject Payment",
            onConfirm: () => handleReject(b),
            body: (
              <p>
                {npr(b.unverified_payment_amount)} submitted on <strong>{b.bill_no}</strong> will
                be cleared.
              </p>
            ),
          })
        }
        onViewProof={setProofBill}
      />

      {/* TABBED BILLS LEDGER */}
      <div
        ref={ledgerRef}
        className="rounded-2xl border border-[#DCE5F7] border-t-4 border-t-[#1B3B8B] bg-white overflow-hidden shadow-2xs scroll-mt-24 min-w-0"
      >
        <div className="flex items-center justify-between border-b border-[#DCE5F7] px-3 sm:px-4 bg-[#F8FAFF] overflow-x-auto">
          <div className="flex gap-1">
            {(
              [
                { id: "all", label: "All Bills", count: periodBills.length },
                {
                  id: "incoming",
                  label: "Incoming (Sales)",
                  count: periodBills.filter((b) => b.direction === "incoming").length,
                },
                {
                  id: "outgoing",
                  label: "Outgoing (Purchases)",
                  count: periodBills.filter((b) => b.direction === "outgoing").length,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setDirectionFilter(tab.id)}
                className={`px-3 sm:px-4 py-2.5 sm:py-3 text-xs font-bold border-b-2 whitespace-nowrap transition-colors ${
                  directionFilter === tab.id
                    ? "border-[#F37021] text-[#1B3B8B]"
                    : "border-transparent text-[#5A6A85] hover:text-[#1B3B8B]"
                }`}
              >
                {tab.label}{" "}
                <span className="ml-1 opacity-75 tabular-nums">({tab.count})</span>
              </button>
            ))}
          </div>
          <p className="text-xs font-bold text-[#5A6A85] tabular-nums hidden sm:block">
            {filteredBills.length} matching
          </p>
        </div>

        {/* Mobile Stacked Cards (< 768px) — Full Untruncated Tabular NPR Figures */}
        <div className="md:hidden divide-y divide-[#EBF0FA]">
          {loading ? (
            <div className="p-6 text-center text-xs text-[#5B6472]">Loading bills…</div>
          ) : paginatedBills.length === 0 ? (
            <div className="px-4 py-12 text-center text-[#5B6472]">
              <Receipt size={28} className="mx-auto mb-2 text-[#94A3B8]" />
              <p className="font-bold text-[#12326B]">No bills match these filters</p>
            </div>
          ) : (
            paginatedBills.map((bill) => {
              const out = outstandingOf(bill);
              const cancelled = bill.payment_status === "cancelled";
              const proof = proofOf(bill);
              const isIncoming = bill.direction === "incoming";
              return (
                <div
                  key={bill.uid}
                  className={`p-4 space-y-3 ${cancelled ? "opacity-60" : ""}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        aria-label={`Select bill ${bill.bill_no}`}
                        checked={selectedUids.includes(bill.uid)}
                        onChange={(e) =>
                          setSelectedUids((prev) =>
                            e.target.checked
                              ? [...prev, bill.uid]
                              : prev.filter((id) => id !== bill.uid)
                          )
                        }
                        className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300"
                      />
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isIncoming ? (
                            <button
                              type="button"
                              onClick={() => router.push(vatBillHref(bill))}
                              className="font-mono font-black text-sm text-[#12326B] hover:underline"
                            >
                              {bill.bill_no}
                            </button>
                          ) : (
                            <span className="font-mono font-black text-sm text-[#12326B]">
                              {bill.bill_no}
                            </span>
                          )}
                          <DirectionBadge direction={bill.direction} />
                          {bill.unverified_payment_amount > 0 && (
                            <span className="inline-flex items-center gap-1 rounded bg-[#FFF4EB] border border-[#F5C29B] px-1.5 py-0.5 text-[10px] font-bold text-[#B44209]">
                              Unverified payment
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-bold text-[#111827] break-words">
                          {bill.party_name}
                        </p>
                        {(bill.type || bill.description) && (
                          <p className="text-xs text-[#5B6472] break-words">
                            {[bill.type, bill.description].filter(Boolean).join(" · ")}
                          </p>
                        )}
                        <p className="text-xs text-[#5B6472]">
                          BS: {formatBsDate(bill.date)} · AD: {bill.date}
                        </p>
                        {bill.party_pan_vat && (
                          <p className="text-xs font-mono text-[#5B6472]">
                            PAN/VAT: {bill.party_pan_vat}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <StatusBadge status={bill.payment_status} />
                      <VatStatusPopover
                        bill={bill}
                        meta={vatMetaMap[bill.uid]}
                        onToggle={handleToggleVatPaid}
                      />
                    </div>
                  </div>

                  <dl className="grid grid-cols-2 gap-2 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3 text-xs tabular-nums">
                    <div>
                      <dt className="text-[#5B6472]">Taxable</dt>
                      <dd className="font-bold text-[#111827]">{npr(bill.taxable_amount)}</dd>
                    </div>
                    <div>
                      <dt className="text-[#5B6472]">VAT (13%)</dt>
                      <dd className={`font-bold ${isIncoming ? "text-[#047857]" : "text-[#B91C1C]"}`}>
                        {npr(bill.vat_amount)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#5B6472]">Final Total (incl. VAT)</dt>
                      <dd className={`font-black text-sm ${isIncoming ? "text-[#047857]" : "text-[#B91C1C]"}`}>
                        {isIncoming ? "+" : "−"}{npr(bill.grand_total)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#5B6472]">Paid / Remaining</dt>
                      <dd className="font-bold text-[#047857]">{npr(bill.verified_paid_amount)}</dd>
                      <dd className={`text-[11px] font-bold ${out > 0 ? "text-[#B91C1C]" : "text-[#047857]"}`}>
                        {out > 0 ? `Rem: ${npr(out)}` : "Settled"}
                      </dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap gap-2">
                    {proof.link && (
                      <a
                        href={proof.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${isIncoming ? "Open sales payment proof" : "Open purchase bill photo"} for ${bill.bill_no}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#FFF4EB] border border-[#F5C29B] px-3 text-xs font-bold text-[#B44209]"
                      >
                        <FileText size={14} /> Proof
                      </a>
                    )}
                    {isIncoming && (
                      <button
                        type="button"
                        onClick={() => router.push(vatBillHref(bill))}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#DCE3ED] bg-white px-3 text-xs font-bold text-[#12326B]"
                      >
                        <Eye size={14} /> Invoice
                      </button>
                    )}
                    {isIncoming && (
                      <button
                        type="button"
                        onClick={() => setAdjustBill(bill)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#DCE3ED] bg-white px-3 text-xs font-bold text-[#12326B]"
                      >
                        <Pencil size={13} /> Adjust Paid
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingBill(bill);
                        setShowFormModal(true);
                      }}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#DCE3ED] bg-white px-3 text-xs font-bold text-[#12326B]"
                    >
                      <Edit2 size={14} /> Edit
                    </button>
                    {isIncoming && (
                      <button
                        type="button"
                        disabled={cancelled}
                        aria-label={`Cancel sales invoice ${bill.bill_no}`}
                        onClick={() =>
                          setConfirm({
                            title: `Cancel ${bill.bill_no}?`,
                            tone: "danger",
                            confirmLabel: "Cancel Bill",
                            onConfirm: () => handleCancelBill(bill),
                            body: (
                              <p>
                                Soft-cancels the bill and removes {npr(out)} from remaining
                                totals while preserving the VAT record.
                              </p>
                            ),
                          })
                        }
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 text-xs font-bold text-[#B91C1C] disabled:opacity-40"
                      >
                        <Ban size={14} /> Cancel
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Keyboard-Scrollable Table (>= 768px) */}
        <div
          className="hidden md:block gh-table-region w-full"
          tabIndex={0}
          role="region"
          aria-label="VAT ledger bills table"
        >
          <table className="w-full min-w-[960px] text-xs">
            <thead>
              <tr className="bg-[#EEF4FD] border-b border-[#DCE3ED] text-[#12326B] uppercase tracking-wider text-[11px] font-bold">
                <th scope="col" className="w-[38px] px-2 py-3 text-center">
                  <input
                    type="checkbox"
                    aria-label="Select all visible bills"
                    checked={
                      paginatedBills.length > 0 &&
                      paginatedBills.every((b) => selectedUids.includes(b.uid))
                    }
                    onChange={(e) =>
                      setSelectedUids(
                        e.target.checked ? paginatedBills.map((b) => b.uid) : []
                      )
                    }
                  />
                </th>
                <th scope="col" className="px-2.5 py-3 text-left">Bill &amp; Type</th>
                <th scope="col" className="px-2.5 py-3 text-left">Party &amp; PAN</th>
                <th scope="col" className="px-2.5 py-3 text-left">Date (BS / AD)</th>
                <th scope="col" className="px-2.5 py-3 text-right">Taxable / VAT</th>
                <th scope="col" className="px-2.5 py-3 text-right">Total (incl. VAT)</th>
                <th scope="col" className="px-2.5 py-3 text-right">Paid / Remaining</th>
                <th scope="col" className="px-2.5 py-3 text-left">Status</th>
                <th scope="col" className="px-2.5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBF0FA]">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={9} className="px-4 py-4">
                      <div className="h-4 rounded bg-[#F8FAFF]" />
                    </td>
                  </tr>
                ))
              ) : paginatedBills.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-14 text-center text-[#5A6A85]">
                    <Receipt size={28} className="mx-auto mb-2 text-[#94A3B8]" />
                    <p className="font-bold text-[#1B3B8B]">No bills match these filters</p>
                  </td>
                </tr>
              ) : (
                paginatedBills.map((bill) => {
                  const out = outstandingOf(bill);
                  const cancelled = bill.payment_status === "cancelled";
                  const proof = proofOf(bill);
                  const isIncoming = bill.direction === "incoming";

                  return (
                    <tr
                      key={bill.uid}
                      className={`group hover:bg-[#F5F8FF] transition-colors ${
                        cancelled ? "opacity-50" : ""
                      }`}
                    >
                      <td className="px-2 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={selectedUids.includes(bill.uid)}
                          onChange={(e) =>
                            setSelectedUids((prev) =>
                              e.target.checked
                                ? [...prev, bill.uid]
                                : prev.filter((id) => id !== bill.uid)
                            )
                          }
                        />
                      </td>
                      <td className="px-2 py-2.5 min-w-0">
                        <div className="flex items-center gap-1 truncate">
                          {isIncoming ? (
                            <button
                              onClick={() => router.push(vatBillHref(bill))}
                              className="font-black text-[#1B3B8B] hover:text-[#F37021] hover:underline truncate"
                            >
                              {bill.bill_no}
                            </button>
                          ) : (
                            <span className="font-black text-[#1B3B8B] truncate">
                              {bill.bill_no}
                            </span>
                          )}
                          {bill.unverified_payment_amount > 0 && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#F37021] shrink-0" />
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <DirectionBadge direction={bill.direction} />
                          <span className="text-[10px] text-[#5A6A85] truncate">
                            {bill.type}
                          </span>
                        </div>
                      </td>
                      <td className="px-2 py-2.5 min-w-0">
                        <p className="font-bold text-[#1E293B] truncate">{bill.party_name}</p>
                        <p className="text-[10px] text-[#5A6A85] truncate">
                          {bill.party_pan_vat || bill.party_email || bill.description}
                        </p>
                      </td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap">
                        <p className="font-bold text-[#12326B]">
                          BS: {formatBsDate(bill.date)}
                        </p>
                        <p className="text-[11px] text-[#5B6472] tabular-nums">
                          AD: {bill.date}
                        </p>
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        <p className="font-bold text-[#334155] truncate">
                          {npr(bill.taxable_amount)}
                        </p>
                        <p
                          className={`text-[10px] font-bold truncate ${
                            isIncoming ? "text-[#1E8F6F]" : "text-[#B23B3B]"
                          }`}
                        >
                          VAT: {npr(bill.vat_amount)}
                        </p>
                      </td>
                      <td
                        className={`px-2 py-2.5 text-right tabular-nums font-black truncate ${
                          isIncoming ? "text-[#1E8F6F]" : "text-[#B23B3B]"
                        }`}
                      >
                        {isIncoming ? "+" : "−"}
                        {npr(bill.grand_total)}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        <div className="inline-flex items-center justify-end gap-1">
                          <span className="font-bold text-[#1E8F6F] truncate">
                            {npr(bill.verified_paid_amount)}
                          </span>
                          {isIncoming && (
                            <button
                              onClick={() => setAdjustBill(bill)}
                              className="p-0.5 rounded text-[#5A6A85] hover:text-[#1B3B8B] opacity-0 group-hover:opacity-100"
                              title="Add / edit verified payment"
                            >
                              <Pencil size={11} />
                            </button>
                          )}
                        </div>
                        <p
                          className={`text-[10px] font-black truncate ${
                            out > 0 ? "text-[#B23B3B]" : "text-[#1E8F6F]"
                          }`}
                        >
                          {out > 0 ? `Rem: ${npr(out)}` : "Settled"}
                        </p>
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={bill.payment_status} />
                          <VatStatusPopover
                            bill={bill}
                            meta={vatMetaMap[bill.uid]}
                            onToggle={handleToggleVatPaid}
                          />
                        </div>
                      </td>
                      <td className="px-2.5 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          {proof.link && (
                            <a
                              href={proof.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`${isIncoming ? "Open sales payment proof" : "Open purchase bill photo"} for ${bill.bill_no}`}
                              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-[#FFF4EB] text-[#B44209] hover:bg-[#F26B1D] hover:text-white transition-colors"
                              title={
                                isIncoming
                                  ? "Open saved sales payment proof"
                                  : "Open saved purchase bill photo"
                              }
                            >
                              <FileText size={14} />
                            </a>
                          )}
                          {isIncoming && (
                            <button
                              type="button"
                              aria-label={`View invoice ${bill.bill_no}`}
                              onClick={() => router.push(vatBillHref(bill))}
                              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#5B6472] hover:bg-[#EEF4FD] hover:text-[#12326B]"
                              title="View tokenized invoice"
                            >
                              <Eye size={14} />
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Edit ${isIncoming ? "sales invoice" : "purchase bill"} ${bill.bill_no}`}
                            onClick={() => {
                              setEditingBill(bill);
                              setShowFormModal(true);
                            }}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#5B6472] hover:bg-[#EEF4FD] hover:text-[#12326B]"
                            title="Edit bill"
                          >
                            <Edit2 size={14} />
                          </button>
                          {isIncoming && (
                            <button
                              type="button"
                              aria-label={`Cancel sales invoice ${bill.bill_no}`}
                              disabled={cancelled}
                              onClick={() =>
                                setConfirm({
                                  title: `Cancel ${bill.bill_no}?`,
                                  tone: "danger",
                                  confirmLabel: "Cancel Bill",
                                  onConfirm: () => handleCancelBill(bill),
                                  body: (
                                    <p>
                                      Soft-cancels the bill and removes {npr(out)} from remaining
                                      totals while preserving the VAT record.
                                    </p>
                                  ),
                                })
                              }
                              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#5B6472] hover:bg-[#FEF2F2] hover:text-[#B91C1C] disabled:opacity-30"
                              title="Cancel bill"
                            >
                              <Ban size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredBills.length > 0 && (
              <tfoot>
                <tr className="bg-[#F8FAFF] border-t-2 border-[#DCE5F7] font-black text-[#1B3B8B] tabular-nums">
                  <td
                    colSpan={4}
                    className="px-3 py-3 text-right uppercase text-[10px] text-[#5A6A85]"
                  >
                    Filtered Totals
                  </td>
                  <td className="px-2 py-2.5 text-right">
                    <p>{npr(columnTotals.taxable)}</p>
                    <p className="text-[10px] text-[#5A6A85]">VAT: {npr(columnTotals.vat)}</p>
                  </td>
                  <td className="px-2 py-2.5 text-right text-[#1B3B8B]">
                    {npr(columnTotals.total)}
                  </td>
                  <td className="px-2 py-2.5 text-right">
                    <p className="text-[#1E8F6F]">{npr(columnTotals.paid)}</p>
                    <p className="text-[10px] text-[#B23B3B]">
                      Rem: {npr(columnTotals.outstanding)}
                    </p>
                  </td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-[#DCE5F7] bg-[#F8FAFF] text-xs font-bold text-[#5A6A85]">
          <div className="flex items-center gap-2">
            <span>Rows:</span>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="rounded-lg border border-[#DCE5F7] bg-white px-2 py-1 text-[#1B3B8B]"
            >
              {[25, 50, 100].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <span className="tabular-nums">
            Showing {filteredBills.length === 0 ? 0 : (page - 1) * pageSize + 1}–
            {Math.min(page * pageSize, filteredBills.length)} of {filteredBills.length}
          </span>
          <div className="flex gap-1.5">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1 rounded-lg border border-[#DCE5F7] bg-white text-[#1B3B8B] disabled:opacity-40"
            >
              Prev
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 rounded-lg border border-[#DCE5F7] bg-white text-[#1B3B8B] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Floating Bulk Action Bar */}
      {selectedUids.length > 0 && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 rounded-2xl bg-[#1B3B8B] text-white px-5 py-3 shadow-2xl text-xs font-bold border-b-2 border-[#F37021]">
          <span>{selectedUids.length} selected</span>
          <button
            onClick={handleBulkVatPaid}
            className="rounded-lg bg-[#1E8F6F] px-3 py-1.5 hover:opacity-90"
          >
            Mark VAT Paid
          </button>
          <button
            onClick={() =>
              handleExportCsv(bills.filter((b) => selectedUids.includes(b.uid)))
            }
            className="inline-flex items-center gap-1 rounded-lg bg-[#F37021] px-3 py-1.5 hover:bg-[#D95E14]"
          >
            <Download size={13} /> Export CSV
          </button>
          <button
            onClick={() => setSelectedUids([])}
            className="text-blue-200 hover:text-white"
          >
            Clear
          </button>
        </div>
      )}

      {/* Modals */}
      <BillFormModal
        supabase={supabase}
        isOpen={showFormModal}
        initialDirection={createDirection}
        editingBill={editingBill}
        syllabi={syllabi}
        onClose={() => {
          setShowFormModal(false);
          setEditingBill(null);
        }}
        onSaved={(msg) => {
          pushToast("success", msg);
          fetchAll();
        }}
      />
      <AdjustPaymentModal
        bill={adjustBill}
        onClose={() => setAdjustBill(null)}
        onSave={handleAdjustPayment}
      />
      <ProofModal bill={proofBill} onClose={() => setProofBill(null)} />
      <ConfirmDialog config={confirm} onClose={() => setConfirm(null)} />
      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))}
      />
    </motion.div>
  );
}

/* ============================================================================
   ROOT PAGE (/gh-command/tax) — ENV AUTH (SHARED REGISTRAR SESSION)
============================================================================ */

export default function TaxPage() {
  const supabase = useSupabase();
  const router = useRouter();

  const [isUnlocked, setIsUnlocked] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  useEffect(() => {
    let active = true;

    checkCommandSession()
      .then((authenticated) => {
        if (active) setIsUnlocked(authenticated);
      })
      .catch(() => {
        if (active) setIsUnlocked(false);
      })
      .finally(() => {
        if (active) setLoadingAuth(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (signingIn) return;

    setSigningIn(true);
    setLoginError("");

    try {
      const success = await unlockCommand(username, password);

      if (success) {
        setIsUnlocked(true);
        setPassword("");
      } else {
        setLoginError("Invalid username or password.");
      }
    } catch {
      setLoginError("Unable to sign in. Please try again.");
    } finally {
      setSigningIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      const success = await logoutCommand();

      if (!success) {
        window.alert("Unable to sign out. Please try again.");
        return;
      }

      setIsUnlocked(false);
      setUsername("");
      setPassword("");
      setLoginError("");
      setIsSidebarOpen(false);
    } catch {
      window.alert("Unable to sign out. Please try again.");
    }
  };

  if (loadingAuth) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#0D2350] text-white">
        <Loader2 className="animate-spin" size={36} />
      </div>
    );
  }

  if (!isUnlocked) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#F0F4FA] px-4 py-8 overflow-y-auto">
        <div className="bg-white p-6 sm:p-8 rounded-2xl shadow-lg max-w-sm w-full border border-[#DCE3ED]">
          <div className="mx-auto mb-4 h-12 w-12 bg-[#12326B] rounded-xl flex items-center justify-center">
            <Lock className="text-white" size={20} />
          </div>
          <p className="text-center text-xs font-bold uppercase tracking-[0.18em] text-[#B44209]">
            GyanHub Staff Operations
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-center text-[#111827] mt-1 mb-5">
            Tax &amp; VAT Workspace Sign In
          </h1>
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label htmlFor="tax-auth-user" className="block text-xs font-bold text-[#12326B] mb-1">
                Username
              </label>
              <input
                id="tax-auth-user"
                type="text" autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full min-h-[48px] bg-[#F7F9FC] px-3.5 py-2.5 rounded-lg outline-none border border-[#DCE3ED] focus:border-[#12326B] font-semibold text-base sm:text-sm text-[#111827]"
                placeholder="Username"
              />
            </div>
            <div>
              <label htmlFor="tax-auth-pass" className="block text-xs font-bold text-[#12326B] mb-1">
                Password
              </label>
              <input
                id="tax-auth-pass"
                type="password" autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[48px] bg-[#F7F9FC] px-3.5 py-2.5 rounded-lg outline-none border border-[#DCE3ED] focus:border-[#12326B] font-semibold text-base sm:text-sm text-[#111827]"
                placeholder="Password"
              />
            </div>
            {loginError && (
              <p role="alert" className="text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2 text-xs font-bold text-center">{loginError}</p>
            )}
            <button
              type="submit"
              disabled={signingIn}
              className="w-full min-h-[48px] bg-[#12326B] hover:bg-[#0C2350] text-white font-bold py-3 rounded-lg transition-all text-sm disabled:opacity-50"
            >
              {signingIn ? "Signing in..." : "Unlock Dashboard"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const navItems = [
    { key: "Accounts", label: "ERP & Accounts", icon: <Wallet size={18} />, route: "/gh-command" },
    { key: "Orders", label: "Orders", icon: <ShoppingCart size={18} />, route: "/gh-command/orders" },
    {
      key: "Batch Management",
      label: "Batch Management",
      icon: <Layers size={18} />,
      route: "/gh-command/batches",
    },
    {
      key: "Bookings",
      label: "Bookings & Leads",
      icon: <CalendarDays size={18} />,
      route: "/gh-command/bookings",
    },
    {
      key: "Certificates",
      label: "Certificates",
      icon: <Award size={18} />,
      route: "/gh-command/certificate",
    },
    { key: "Reviews", label: "Reviews", icon: <Star size={18} />, route: "/gh-command/review" },
    { key: "VAT", label: "VAT", icon: <FileText size={18} /> },
    { key: "CRM", label: "CRM", icon: <Users size={18} />, route: "/gh-command/crm" },
    REGISTRAR_EMAIL_NAV_ITEM,
  ];

  return (
    <div className="fixed inset-0 z-[9999] bg-[#F7F9FC] text-[#111827] font-sans flex flex-col md:flex-row overflow-hidden">
      <div className="md:hidden flex items-center justify-between bg-[#0D2350] text-white px-4 py-2.5 shrink-0 shadow-md relative z-40">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded bg-[#F26B1D] flex items-center justify-center text-white font-extrabold text-xs">
            GH
          </div>
          <span className="font-bold text-sm">GyanHub Operations · Tax &amp; VAT</span>
        </div>
        <button
          type="button"
          aria-label="Open staff navigation menu"
          onClick={() => setIsSidebarOpen(true)}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-white/90 hover:text-white rounded-lg hover:bg-white/10"
        >
          <Menu size={22} />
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
        aria-label="Staff workspace navigation"
        className={`fixed md:relative z-50 transform transition-transform duration-200 w-72 bg-[#0D2350] text-slate-200 flex flex-col h-full overflow-y-auto border-r border-white/10 shrink-0 ${
          isSidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        <div className="p-6 flex items-center justify-between gap-4 md:justify-start border-b border-white/10">
          <div className="flex items-center gap-3.5">
            <div className="h-10 w-10 rounded-lg bg-[#F26B1D] flex items-center justify-center text-white font-extrabold text-sm">
              GH
            </div>
            <div>
              <p className="text-base font-bold text-white leading-tight">
                GyanHub Operations
              </p>
              <p className="text-[11px] uppercase font-bold tracking-[0.14em] text-[#FFB082]">
                Admin Ledger
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close staff navigation menu"
            onClick={() => setIsSidebarOpen(false)}
            className="md:hidden inline-flex min-h-[44px] min-w-[44px] items-center justify-center text-white/80 hover:text-white rounded-lg hover:bg-white/10"
          >
            <X size={22} />
          </button>
        </div>

        <nav className="flex-1 px-3 space-y-1 mt-3 pb-10">
          {navItems.map((item) => (
            <SidebarBtn
              key={item.key}
              icon={item.icon}
              label={item.label}
              active={item.key === "VAT"}
              onClick={() => {
                setIsSidebarOpen(false);
                if (item.route) router.push(item.route);
              }}
            />
          ))}
        </nav>

        <div className="p-3 border-t border-white/10 shrink-0">
          <SidebarBtn
            icon={<LogOut size={18} />}
            label="Sign Out"
            color="text-[#FCA5A5] hover:bg-white/10"
            onClick={handleLogout}
          />
        </div>
      </aside>

      <div className="flex-1 p-3 sm:p-6 lg:p-8 h-full relative overflow-y-auto overflow-x-hidden min-w-0 bg-[#F7F9FC]">
        <TaxManager supabase={supabase} />
      </div>
    </div>
  );
}