"use client";
import CommissionDashboard from "@/components/CommissionDashboard";
import { deskSummary } from "@/lib/desk-notes";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  checkCommandSession,
  unlockCommand,
  logoutCommand,
} from "@/lib/command-session";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Award,
  CalendarClock,
  CalendarDays,
  Check,
  Copy,
  Download,
  FileText,
  Flame,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Menu,
  MessageSquareText,
  PhoneCall,
  RefreshCw,
  ShoppingCart,
  Star,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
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

function formatBsDate(iso?: string | null): string {
  if (!iso) return "—";
  const bs = adToBs(iso);
  return `${BS_MONTHS[bs.month]} ${bs.day}, ${bs.year}`;
}

function formatBsDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const time = new Date(iso).toLocaleTimeString("en-US", {
    timeZone: KTM_TZ,
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${formatBsDate(iso)} · ${time}`;
}

function ktmHour(iso: string): number {
  const h = new Intl.DateTimeFormat("en-US", {
    timeZone: KTM_TZ,
    hour: "2-digit",
    hour12: false,
  }).format(new Date(iso));
  return Number(h) % 24;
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

type LeadStatus =
  | "new"
  | "old"
  | "contacted"
  | "follow_up"
  | "interested"
  | "not_interested"
  | "enrolled";
type Priority = "high" | "normal" | "low";
type RangePreset =
  | "today"
  | "yesterday"
  | "15d"
  | "this_month"
  | "last_month"
  | "90d"
  | "all";
type AdminTab = "overview" | "commission" | "moderation" | "duplicates";

interface CallNote {
  id: string;
  note: string;
  created_at: string;
  created_by?: string;
}

interface CrmLead {
  id: number;
  name: string | null;
  phone_number: string | null;
  course_id: number | null;
  lead_status: LeadStatus | null;
  payment_status: string | null;
  learning_mode: string | null;
  priority: Priority | null;
  call_notes: CallNote[] | null;
  last_contacted_at: string | null;
  follow_up_date: string | null;
  updated_at: string | null;
  created_at: string | null;
  interested_course_ids: number[] | null;
}

interface CourseBatchRef {
  id: string;
  syllabus_id: number | null;
  batch_no: number | null;
}

interface ReviewedBooking {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  batch: number | string | null;
  confirmed: boolean;
  course?: string;
  status?: string;
  fee?: number | null;
  deposit?: number | null;
}

interface OrderRow {
  desk_review_events?: { id: number; activity: string; changes: Record<string,string | number> }[];
  pending_amount: number;
  booking?: ReviewedBooking;
  batches?: number[];
  id: string;
  full_name: string | null;
  email: string | null;
  whatsapp_number: string | null;
  order_name: string | null;
  locked_price: number;
  paid_amount: number;
  notes: string | null;
  created_at: string;
  updated_at: string | null;
  enrollment_id?: string | null;
  leads_id?: string | null;
  linked_is_confirmed?: boolean;
  linked_batch_no?: number | null;
  linked_syllabus_id?: number | null;
  linked_type?: "online" | "physical" | null;
}

interface ParsedChangeRequest {
  order: OrderRow;
  rawLine: string;
  requestedBy: string | null;
  addedBy: string | null;
  reason: string | null;
  changes: { field: string; oldVal: string; newVal: string }[];
  patch: Record<string, any>;
}

interface EditableOrderFields {
  decision: "retain" | "verify" | "reject" | "correct";
  confirmation: "keep" | "confirm" | "unconfirm";
  full_name: string;
  whatsapp_number: string;
  email: string;
  order_name: string;
  batch_no: string;
  locked_price: string;
  paid_amount: string;
}

interface DuplicateCandidate {
  lead: CrmLead;
  matchedIn: "enrollments_v2" | "physical_leads";
  matchedCourse: string;
  matchedBatch: string;
}

interface SyllabusRef {
  id: number;
  name: string;
}

interface Toast {
  id: number;
  tone: "success" | "error" | "info";
  title: string;
  detail?: string;
}

/* ============================================================================
   HELPERS
============================================================================ */

function useSupabase() {
  return useMemo(() => createClient(), []);
}

function normalizePhoneDigits(raw: string | null | undefined): string {
  if (!raw) return "";
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("977") && digits.length > 10) digits = digits.slice(3);
  if (digits.length > 10) digits = digits.slice(-10);
  return digits;
}

function latestNoteOf(lead: CrmLead): CallNote | null {
  if (!lead.call_notes || lead.call_notes.length === 0) return null;
  return [...lead.call_notes].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  )[0];
}

function lastLogTimestamp(lead: CrmLead): number {
  const latest = latestNoteOf(lead);
  const iso =
    latest?.created_at || lead.last_contacted_at || lead.updated_at || lead.created_at;
  return iso ? new Date(iso).getTime() : 0;
}

function getRangeBounds(preset: RangePreset) {
  const now = new Date();
  const today = ktmDateStr(now);
  const todayBs = adToBs(now);

  const shiftDays = (days: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    return ktmDateStr(d);
  };

  if (preset === "all") {
    return {
      isAll: true,
      start: "2023-04-14",
      end: today,
      startMs: 0,
      endMs: Number.MAX_SAFE_INTEGER,
      prevStartMs: 0,
      prevEndMs: 0,
    };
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

  const startMs = new Date(`${start}T00:00:00+05:45`).getTime();
  const endMs = new Date(`${end}T23:59:59+05:45`).getTime();
  const span = Math.max(86400000, endMs - startMs + 1000);
  const prevEndMs = startMs - 1000;
  const prevStartMs = prevEndMs - span + 1000;

  return { isAll: false, start, end, startMs, endMs, prevStartMs, prevEndMs };
}

function safeCsvCell(val: unknown): string {
  let s = String(val ?? "").replace(/\r?\n/g, " ");
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function median(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function formatDurationMinutes(mins: number | null): string {
  if (mins === null) return "—";
  if (mins < 60) return `${Math.round(mins)}m`;
  const hrs = mins / 60;
  if (hrs < 24) return `${hrs.toFixed(1)}h`;
  return `${(hrs / 24).toFixed(1)}d`;
}

function isPlaceholderValue(val: string | undefined | null): boolean {
  const trimmed = (val ?? "").trim();
  return trimmed === "" || trimmed === "—";
}

function parsePendingChangeRequest(order: OrderRow): ParsedChangeRequest | null {
  const notes = order.notes || "";
  const lines = notes
    .split(/\n|\s*\|\|\s*/)
    .map((l) => l.trim())
    .filter(Boolean);

  let lastReqIdx = -1;
  let lastAddedIdx = -1;
  let lastResolutionIdx = -1;
  let addedBy: string | null = null;

  lines.forEach((line, idx) => {
    const addedMatch = line.match(/^Added by\s+(.+?)(?:\s+—\s|$)/i);
    if (addedMatch?.[1]) {
      if (addedBy === null) addedBy = addedMatch[1].trim() || null;
      lastAddedIdx = idx;
    }
    if (/^\[?Update Request/i.test(line)) lastReqIdx = idx;
    if (
      line.startsWith("[Approved by Admin") ||
      line.startsWith("[Declined by Admin")
    ) {
      lastResolutionIdx = idx;
    }
  });

  const activeIdx = lastReqIdx !== -1 ? lastReqIdx : lastAddedIdx;
  const events = order.desk_review_events ?? [];
  if (!events.length && (activeIdx === -1 || lastResolutionIdx > activeIdx)) return null;

  const rawLine = lines[activeIdx] || "";
  const isUpdateRequest = lastReqIdx !== -1;

  const requestedBy = isUpdateRequest
    ? rawLine.match(/^\[?Update Request by\s+([^·\]]+?)\s*[·\]]/i)?.[1]?.trim() ??
      null
    : null;
  const reason = !isUpdateRequest ? rawLine.split(" — ").slice(1).join(" — ") : rawLine.match(/—\s*Note:\s*(.*)$/i)?.[1]?.trim() || null;
  // Apply each unresolved field in order. A later receipt must not hide earlier edits.
  const unresolved = lines.slice(lastResolutionIdx + 1).filter(line => /^\[?Update Request/i.test(line));

  const changes: { field: string; oldVal: string; newVal: string }[] = [];
  const patch: Record<string, any> = {};

  for (const line of unresolved) {
    const changePart = line.split(/\s—\s*Note:/i)[0];
    const lockedMatch = changePart.match(
      /Locked Fee:\s*Rs\.?([\d.]+)\s*→\s*Rs\.?([\d.]+)/i
    );
    if (lockedMatch && !isPlaceholderValue(lockedMatch[2])) {
      const num = Number(lockedMatch[2]);
      if (Number.isFinite(num)) {
        changes.push({
          field: "Locked Fee",
          oldVal: `Rs.${lockedMatch[1]}`,
          newVal: `Rs.${lockedMatch[2]}`,
        });
        patch.locked_price = num;
      }
    }

    const paidMatch = changePart.match(
      /Paid Fee:\s*Rs\.?([\d.]+)\s*→\s*Rs\.?([\d.]+)/i
    );
    if (paidMatch && !isPlaceholderValue(paidMatch[2])) {
      const num = Number(paidMatch[2]);
      if (Number.isFinite(num)) {
        changes.push({
          field: "Paid Fee",
          oldVal: `Rs.${paidMatch[1]}`,
          newVal: `Rs.${paidMatch[2]}`,
        });
        patch.paid_amount = num;
      }
    }

    const nameMatch = changePart.match(/Name:\s*"([^"]*)"\s*→\s*"([^"]*)"/i);
    if (nameMatch && !isPlaceholderValue(nameMatch[2])) {
      const nextName = nameMatch[2].trim();
      changes.push({ field: "Name", oldVal: nameMatch[1], newVal: nextName });
      patch.full_name = nextName;
    }

    const emailMatch = changePart.match(/Email:\s*"([^"]*)"\s*→\s*"([^"]*)"/i);
    if (emailMatch && (emailMatch[2].trim() === "" || !isPlaceholderValue(emailMatch[2]))) {
      const nextEmail = emailMatch[2].trim();
      changes.push({
        field: "Email",
        oldVal: emailMatch[1],
        newVal: nextEmail,
      });
      patch.email = nextEmail;
    }

    const phoneMatch = changePart.match(/Contact:\s*"([^"]*)"\s*→\s*"([^"]*)"/i);
    if (phoneMatch && !isPlaceholderValue(phoneMatch[2])) {
      const nextPhone = phoneMatch[2].trim();
      changes.push({
        field: "Contact",
        oldVal: phoneMatch[1],
        newVal: nextPhone,
      });
      patch.whatsapp_number = nextPhone;
    }
  }

  // Structured deltas win over legacy display text. Payment amounts are never copied.
  for (const event of [...events].sort((a,b) => a.id-b.id)) {
    if (event.activity !== "details") continue;
    for (const key of ["full_name","email","whatsapp_number","locked_price"]) {
      if (key in event.changes) patch[key] = event.changes[key];
    }
  }
  return { order, rawLine, requestedBy, addedBy, reason: isUpdateRequest
    ? unresolved.map(line => line.match(/—\s*Note:\s*(.*)$/i)?.[1]).filter(Boolean).join(" · ") : reason, changes, patch };
}

/* ============================================================================
   EDITABLE MODERATION REQUEST CARD
============================================================================ */

function ModerationRequestCard({
  req,
  onResolve,
}: {
  req: ParsedChangeRequest;
  onResolve: (
    req: ParsedChangeRequest,
    approve: boolean,
    edited: EditableOrderFields
  ) => Promise<void>;
}) {
  const [form, setForm] = useState<EditableOrderFields>(() => ({
    full_name: String(req.patch.full_name ?? req.order.full_name ?? ""),
    whatsapp_number: String(
      req.patch.whatsapp_number ?? req.order.whatsapp_number ?? ""
    ),
    email: String(req.patch.email ?? req.order.email ?? ""),
    order_name: String(req.order.order_name ?? ""),
    batch_no:
      req.order.linked_batch_no !== null &&
      req.order.linked_batch_no !== undefined
        ? String(req.order.linked_batch_no)
        : "",
    locked_price: String(
      req.patch.locked_price ?? req.order.locked_price ?? 0
    ),
    paid_amount: "",
    decision: "retain",
    confirmation: "keep",
  }));
  const [saving, setSaving] = useState<"approve" | "decline" | null>(null);

  const lockedNum = Math.max(0, Number(form.locked_price) || 0);
  const { paid_amount: verified, pending_amount: pending, booking } = req.order;
  const paidNum = form.decision === "correct" ? Number(form.paid_amount)
    : form.decision === "verify" ? Math.round((verified + pending) * 100) / 100 : verified;
  const remaining = Math.max(0, Math.round((lockedNum - paidNum) * 100) / 100);
  const isAlreadyConfirmed = !!req.order.linked_is_confirmed;
  const hasLinkedRecord = !!(req.order.enrollment_id || req.order.leads_id);

  const handleAction = async (approve: boolean) => {
    if (form.decision === "correct" && !form.paid_amount.trim()) return alert("Enter the verified total.");
    if (!approve && pending > 0 && form.decision === "retain") {
      if (
        !window.confirm(
          "Declining details while keeping pending payment of Rs. " +
            pending +
            " will leave this payment pending (blocking future archival) until verified or rejected.\n\nClick OK to keep it pending, or Cancel to change Payment decision to 'Reject pending' first."
        )
      )
        return;
    }
    if (form.decision !== "retain" && !window.confirm(
      (approve ? "Approve details" : "Decline details") + " and " +
      (form.decision === "correct" ? "set verified total to Rs. " + form.paid_amount :
       form.decision + " all pending payments of Rs. " + pending) + "?")) return;
    setSaving(approve ? "approve" : "decline");
    try {
      await onResolve(req, approve, form);
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="py-4 space-y-3.5">
      {/* Header + Badges */}
      <div className="space-y-1.5 min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="text-sm font-bold text-[#111827] break-words">
            {form.full_name || "Unnamed"} · {form.order_name || "No Course"}
          </p>
          {req.requestedBy && (
            <span className="rounded bg-[#FFF4EB] text-[#B44209] border border-[#F5C29B] px-2 py-0.5 text-[11px] font-bold">
              Update Request · {req.requestedBy}
            </span>
          )}
          {req.addedBy && (
            <span className="rounded bg-[#EEF4FD] text-[#12326B] border border-[#C8D7F5] px-2 py-0.5 text-[11px] font-bold">
              Added by {req.addedBy}
            </span>
          )}
          {hasLinkedRecord && (
            <span
              className={`rounded px-2 py-0.5 text-[11px] font-bold border ${
                isAlreadyConfirmed
                  ? "bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]"
                  : "bg-[#FFF4EB] text-[#B44209] border-[#F5C29B]"
              }`}
            >
              Admission: {isAlreadyConfirmed ? "Confirmed" : "Unconfirmed"}
            </span>
          )}
        </div>

        {req.changes.length > 0 && (
          <div className="rounded-lg border border-[#F5C29B] bg-[#FFF8F2] p-2.5 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#B44209]">
              Proposed changes ({req.changes.length})
            </p>
            <div className="flex flex-col gap-1">
              {req.changes.map((c, i) => (
                <p key={i} className="text-xs text-[#1E293B] break-words">
                  <span className="inline-block mr-1.5 rounded bg-[#B44209] text-white px-1.5 py-0.5 text-[10px] font-bold uppercase">
                    Changed
                  </span>
                  <strong>{c.field}:</strong>{" "}
                  <span className="text-[#5B6472] line-through">{c.oldVal}</span>{" "}
                  →{" "}
                  <span className="font-bold text-[#12326B]">{c.newVal}</span>
                </p>
              ))}
            </div>
          </div>
        )}

        {req.reason && (
          <p className="text-xs italic text-[#5B6472] break-words">
            Reason: {req.reason}
          </p>
        )}
      </div>

      {/* Stored Source Comparison */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        <div className="rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] p-3 text-xs text-[#1E293B] space-y-1 break-words">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#12326B]">
            Original invoice
          </p>
          <p><span className="text-[#5B6472]">Learner:</span> <strong>{req.order.full_name}</strong></p>
          <p><span className="text-[#5B6472]">Email:</span> {req.order.email || "No email"}</p>
          <p><span className="text-[#5B6472]">Phone:</span> <span className="font-mono">{req.order.whatsapp_number}</span></p>
          <p><span className="text-[#5B6472]">Order:</span> {req.order.order_name} · <span className="font-bold tabular-nums">NPR {req.order.locked_price}</span></p>
          <p className="pt-1 border-t border-[#DCE3ED] font-semibold tabular-nums text-[#12326B]">
            Verified: NPR {verified} · Pending review: NPR {pending}
          </p>
        </div>

        <div className="rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] p-3 text-xs text-[#1E293B] space-y-1 break-words">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#12326B]">
            Linked booking &amp; history
          </p>
          {booking ? (
            <>
              <p><span className="text-[#5B6472]">Learner:</span> <strong>{booking.name}</strong></p>
              <p><span className="text-[#5B6472]">Email:</span> {booking.email || "No email"}</p>
              <p><span className="text-[#5B6472]">Phone:</span> <span className="font-mono">{booking.phone}</span></p>
              <p><span className="text-[#5B6472]">Batch:</span> {req.order.linked_batch_no ?? "Unassigned"}</p>
            </>
          ) : (
            <p className="text-[#5B6472]">No linked booking record.</p>
          )}
          <details open className="pt-1 border-t border-[#DCE3ED]">
            <summary className="cursor-pointer font-semibold text-[#12326B]">
              Reception notes and review history
            </summary>
            <p className="whitespace-pre-wrap break-words mt-1.5 text-[#334155]">
              {deskSummary(req.order.notes || "")}
            </p>
          </details>
        </div>
      </div>

      {/* Editable Order Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 bg-[#F7F9FC] border border-[#DCE3ED] rounded-xl p-3">
        <label className="space-y-1 min-w-0">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5B6472]">
            Name
          </span>
          <input
            type="text"
            value={form.full_name}
            onChange={(e) =>
              setForm((f) => ({ ...f, full_name: e.target.value }))
            }
            className="w-full min-h-[40px] rounded-lg border border-[#DCE3ED] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111827] outline-none focus:border-[#12326B]"
          />
        </label>

        <label className="space-y-1 min-w-0">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5B6472]">
            Number
          </span>
          <input
            type="text"
            value={form.whatsapp_number}
            onChange={(e) =>
              setForm((f) => ({ ...f, whatsapp_number: e.target.value }))
            }
            className="w-full min-h-[40px] rounded-lg border border-[#DCE3ED] bg-white px-2.5 py-1.5 text-xs font-mono font-semibold text-[#12326B] outline-none focus:border-[#12326B]"
          />
        </label>

        <label className="space-y-1 min-w-0">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5B6472]">
            Email
          </span>
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            className="w-full min-h-[40px] rounded-lg border border-[#DCE3ED] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111827] outline-none focus:border-[#12326B]"
          />
        </label>

        <label className="space-y-1 min-w-0">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5B6472]">
            Course / Order
          </span>
          <input
            type="text"
            value={form.order_name}
            onChange={(e) =>
              setForm((f) => ({ ...f, order_name: e.target.value }))
            }
            className="w-full min-h-[40px] rounded-lg border border-[#DCE3ED] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111827] outline-none focus:border-[#12326B]"
          />
        </label>

        <label className="space-y-1 min-w-0">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5B6472]">
            Batch No
          </span>
          <select value={form.batch_no}
            onChange={e => setForm(f => ({ ...f, batch_no: e.target.value }))}
            className="w-full min-h-[40px] rounded-lg border border-[#DCE3ED] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111827]">
            <option value="" disabled>Select batch</option>
            {req.order.batches?.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>

        <label className="space-y-1 min-w-0">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5B6472]">
            Locked Fee (NPR)
          </span>
          <input
            type="number"
            min={0}
            value={form.locked_price}
            onChange={(e) =>
              setForm((f) => ({ ...f, locked_price: e.target.value }))
            }
            className="w-full min-h-[40px] rounded-lg border border-[#DCE3ED] bg-white px-2.5 py-1.5 text-xs font-bold tabular-nums text-[#12326B] outline-none focus:border-[#12326B]"
          />
        </label>

        <label className="space-y-1 min-w-0">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5B6472]">
            Verified total (NPR)
          </span>
          <input
            type="number"
            min={0}
            step="0.01"
            disabled={form.decision !== "correct"}
            value={form.decision === "correct" ? form.paid_amount : paidNum}
            onChange={(e) =>
              setForm((f) => ({ ...f, paid_amount: e.target.value }))
            }
            className="w-full min-h-[40px] rounded-lg border border-[#DCE3ED] bg-white px-2.5 py-1.5 text-xs font-bold tabular-nums text-[#047857] outline-none focus:border-[#12326B] disabled:bg-[#F1F5F9]"
          />
        </label>

        <div className="space-y-1 min-w-0">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#5B6472]">
            Remaining balance
          </span>
          <div
            className={`w-full min-h-[40px] flex items-center rounded-lg border px-2.5 py-1.5 text-xs font-black tabular-nums ${
              remaining > 0
                ? "bg-[#FFF4EB] border-[#F5C29B] text-[#B44209]"
                : "bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]"
            }`}
          >
            NPR {remaining}
          </div>
        </div>
      </div>

      {/* Payment & Confirmation Decision BEFORE Approve/Decline */}
      <div className="rounded-xl border border-[#DCE3ED] bg-white p-3 space-y-2.5 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="space-y-1 min-w-0">
            <span className="block font-bold text-[#12326B]">Payment decision</span>
            <select
              className="w-full max-w-full min-w-0 min-h-[44px] border border-[#DCE3ED] rounded-lg px-2.5 py-2 bg-[#F7F9FC] text-xs font-semibold text-[#111827]"
              value={form.decision}
              onChange={e => setForm(f => ({ ...f, decision: e.target.value as EditableOrderFields["decision"] }))}
            >
              <option value="retain">Keep verified and pending amounts</option>
              <option value="verify" disabled={!(pending > 0)}>Verify pending NPR {pending}</option>
              <option value="reject" disabled={!(pending > 0)}>Reject pending NPR {pending}</option>
              <option value="correct">Correct and verify total · clear pending</option>
            </select>
          </label>
          {booking && (
            <label className="space-y-1 min-w-0">
              <span className="block font-bold text-[#12326B]">Admission confirmation</span>
              <select
                className="w-full max-w-full min-w-0 min-h-[44px] border border-[#DCE3ED] rounded-lg px-2.5 py-2 bg-[#F7F9FC] text-xs font-semibold text-[#111827]"
                value={form.confirmation}
                onChange={e => setForm(f => ({ ...f, confirmation: e.target.value as EditableOrderFields["confirmation"] }))}
              >
                <option value="keep">Keep {isAlreadyConfirmed ? "confirmed" : "unconfirmed"}</option>
                {isAlreadyConfirmed
                  ? <option value="unconfirm">Unconfirm admission</option>
                  : <option value="confirm">Confirm admission</option>}
              </select>
            </label>
          )}
        </div>

        {form.decision === "retain" && pending > 0 && (
          <div role="alert" className="rounded-lg border border-[#F5C29B] bg-[#FFF4EB] px-3 py-2 text-xs text-[#9A3412] font-semibold">
            Warning: Keeping pending NPR {pending} (verified NPR {verified}) while declining details leaves an unverified payment on this invoice and blocks archival until reviewed.
          </div>
        )}

        {req.patch.paid_amount != null && (
          <p className="text-[#12326B] font-semibold">
            Requested total: NPR {req.patch.paid_amount}. To accept it, choose correction and enter the final total.
          </p>
        )}
        <p className="text-[#5B6472]">
          Declining details keeps admission confirmation unchanged and applies the selected payment decision.
        </p>

        <div className="flex flex-wrap gap-2 pt-2 border-t border-[#EBF0FA]">
          <button
            type="button"
            disabled={saving !== null}
            onClick={() => handleAction(true)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg bg-[#12326B] hover:bg-[#0C2350] text-white text-xs font-bold disabled:opacity-50"
          >
            {saving === "approve" && (
              <Loader2 size={13} className="animate-spin" />
            )}
            {form.confirmation === "confirm" ? "Approve & Confirm"
              : form.confirmation === "unconfirm" ? "Approve & Unconfirm" : "Approve & Save"}
          </button>
          <button
            type="button"
            disabled={saving !== null}
            onClick={() => handleAction(false)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-lg bg-[#FFF4EB] text-[#B44209] border border-[#F5C29B] hover:bg-[#FFE6D1] text-xs font-bold disabled:opacity-50"
          >
            {saving === "decline" && (
              <Loader2 size={13} className="animate-spin" />
            )}
            Decline details
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   REGISTRAR SHARED PRIMITIVES & SVG PIE CHART (GYANHUB BLUE & ORANGE)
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
      className={`w-full flex items-center gap-3.5 min-h-[44px] px-4 py-2.5 rounded-lg text-sm font-bold transition-all relative ${
        active
          ? "bg-white/12 text-white"
          : `hover:bg-white/[0.06] ${color || "text-slate-300"}`
      }`}
    >
      {active && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-[#F26B1D] rounded-r" />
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
        <h1 className="text-lg sm:text-2xl md:text-3xl font-sans font-extrabold text-[#12326B] tracking-tight pt-0.5">
          {title}
        </h1>
        {subtitle && (
          <p className="text-[#5A6A85] font-medium text-xs sm:text-sm">{subtitle}</p>
        )}
      </div>
      {action}
    </div>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  subline,
  delta,
  accent,
  iconBg,
  onClick,
}: {
  icon: React.ComponentType<{ size?: number }>;
  label: string;
  value: string | number;
  subline: string;
  delta?: number | null;
  accent: string;
  iconBg: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-left w-full rounded-xl sm:rounded-2xl border border-[#DCE5F7] bg-white p-3 sm:p-4 transition-all hover:-translate-y-0.5 hover:shadow-md cursor-pointer min-w-0"
      style={{ borderTop: `4px solid ${accent}` }}
    >
      <div className="flex items-center justify-between gap-1.5 mb-1.5 sm:mb-2">
        <span
          className={`grid place-items-center w-6 h-6 sm:w-7 sm:h-7 rounded-lg shrink-0 ${iconBg}`}
        >
          <Icon size={14} />
        </span>
        {delta !== undefined && delta !== null && (
          <span
            className={`inline-flex items-center gap-0.5 text-[10px] font-black tabular-nums shrink-0 ${
              delta >= 0 ? "text-[#1E8F6F]" : "text-[#F37021]"
            }`}
          >
            {delta >= 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
            {delta >= 0 ? "+" : ""}
            {delta.toFixed(0)}%
          </span>
        )}
      </div>
      <p className="text-lg sm:text-2xl font-black text-[#1B3B8B] tabular-nums truncate">
        {value}
      </p>
      <p className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-[#5A6A85] mt-0.5 sm:mt-1 truncate">
        {label}
      </p>
      <p className="text-[10px] font-medium text-[#64748B] mt-0.5 truncate">
        {subline}
      </p>
    </button>
  );
}

function ContactedStatusPieChart({
  slices,
  total,
}: {
  slices: { label: string; count: number; color: string }[];
  total: number;
}) {
  if (total === 0) {
    return (
      <div className="py-10 text-center text-xs font-bold text-[#5A6A85]">
        No leads contacted in this Nepali date range.
      </div>
    );
  }

  let cumulative = 0;
  const radius = 58;
  const cx = 72;
  const cy = 72;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
      <div className="relative shrink-0">
        <svg width="144" height="144" viewBox="0 0 144 144" className="-rotate-90">
          {slices
            .filter((s) => s.count > 0)
            .map((s) => {
              const frac = s.count / total;
              const dash = frac * circumference;
              const offset = -cumulative * circumference;
              cumulative += frac;
              return (
                <circle
                  key={s.label}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="transparent"
                  stroke={s.color}
                  strokeWidth="20"
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={offset}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xl sm:text-2xl font-black text-[#1B3B8B] tabular-nums">
            {total}
          </span>
          <span className="text-[9px] font-bold uppercase tracking-wider text-[#F37021]">
            Contacted
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-1.5 sm:space-y-2">
        {slices.map((s) => {
          const pct = Math.round((s.count / total) * 100);
          return (
            <div key={s.label} className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: s.color }}
                />
                <span className="font-bold text-[#1E293B] truncate">{s.label}</span>
              </div>
              <span className="tabular-nums font-bold text-[#1B3B8B] shrink-0 ml-2">
                {s.count} <span className="text-[#64748B] font-medium">({pct}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
   KPI DRILL-DOWN DRAWER (COURSE FILTER + SORT ARROW + COPY CSV)
============================================================================ */

function LeadListDrawer({
  title,
  leads,
  courses,
  courseMap,
  onClose,
}: {
  title: string;
  leads: CrmLead[];
  courses: SyllabusRef[];
  courseMap: Map<number, string>;
  onClose: () => void;
}) {
  const [drawerCourse, setDrawerCourse] = useState<string>("all");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [copiedCsv, setCopiedCsv] = useState(false);

  const filteredSorted = useMemo(() => {
    let list = leads;
    if (drawerCourse !== "all") {
      const cid = Number(drawerCourse);
      list = list.filter(
        (l) =>
          l.course_id === cid || (l.interested_course_ids || []).includes(cid)
      );
    }
    return [...list].sort((a, b) => {
      const diff = lastLogTimestamp(b) - lastLogTimestamp(a);
      return sortDir === "desc" ? diff : -diff;
    });
  }, [leads, drawerCourse, sortDir]);

  const handleCopyCsv = async () => {
    const lines = [
      "Number,Note",
      ...filteredSorted.map((l) => {
        const latest = latestNoteOf(l);
        return `${safeCsvCell(l.phone_number || "")},${safeCsvCell(
          latest?.note || ""
        )}`;
      }),
    ];
    await navigator.clipboard.writeText(lines.join("\n"));
    setCopiedCsv(true);
    setTimeout(() => setCopiedCsv(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex justify-end bg-[#1B3B8B]/40 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-[#DCE5F7] flex flex-col">
        <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-[#1B3B8B] to-[#2552B8] text-white border-b-4 border-b-[#F37021] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[9px] sm:text-[10px] uppercase tracking-widest text-[#FFB380] font-bold">
              KPI Drill-Down
            </p>
            <h3 className="font-sans text-base sm:text-lg font-extrabold truncate">
              {title} ({filteredSorted.length})
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyCsv}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#F26B1D] hover:bg-[#D95E14] min-h-[44px] px-3 py-2 text-xs font-bold text-white"
            >
              {copiedCsv ? <Check size={13} /> : <Copy size={13} />}
              {copiedCsv ? "Copied!" : "Copy CSV"}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title} drawer`}
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg hover:bg-white/15"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="px-4 py-2.5 bg-[#F7F9FC] border-b border-[#DCE3ED] flex flex-wrap items-center gap-2 min-w-0">
          <select
            aria-label="Filter drawer leads by course"
            value={drawerCourse}
            onChange={(e) => setDrawerCourse(e.target.value)}
            className="w-full sm:flex-1 max-w-full min-w-0 min-h-[44px] rounded-xl border border-[#DCE3ED] bg-white px-3 py-2 text-xs font-bold text-[#12326B] outline-none focus:border-[#F26B1D] truncate"
          >
            <option value="all">All Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl border border-[#DCE3ED] bg-white px-3 py-2 text-xs font-bold text-[#12326B] hover:bg-[#EEF4FD]"
          >
            {sortDir === "desc" ? <ArrowDown size={13} /> : <ArrowUp size={13} />}
            Last Log ({sortDir === "desc" ? "Newest" : "Oldest"})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#EBF0FA] p-3 sm:p-4">
          {filteredSorted.length === 0 ? (
            <p className="text-center text-xs sm:text-sm text-[#5B6472] py-12">
              No leads match this filter.
            </p>
          ) : (
            filteredSorted.map((l) => {
              const latest = latestNoteOf(l);
              return (
                <div key={l.id} className="py-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs sm:text-sm font-bold text-[#111827] break-words">
                      {l.name || "Unnamed"}{" "}
                      <span className="font-mono text-xs text-[#12326B]">
                        · {l.phone_number || "—"}
                      </span>
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#EEF4FD] text-[#12326B] border border-[#C8D7F5]">
                        Status: {l.lead_status || "new"}
                      </span>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                        l.priority === "high"
                          ? "bg-[#FFF4EB] text-[#B44209] border-[#F5C29B]"
                          : "bg-[#F7F9FC] text-[#5B6472] border-[#DCE3ED]"
                      }`}>
                        Priority: {l.priority || "normal"}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-[#5B6472] break-words">
                    Course:{" "}
                    {l.course_id
                      ? courseMap.get(l.course_id) || `#${l.course_id}`
                      : "—"}{" "}
                    · Follow-up:{" "}
                    {l.follow_up_date
                      ? formatBsDate(l.follow_up_date)
                      : "Not set"}
                  </p>
                  {latest ? (
                    <p className="text-xs text-[#334155] bg-[#F7F9FC] border border-[#DCE3ED] rounded-lg px-2.5 py-2 whitespace-pre-wrap break-words">
                      “{latest.note}”{" "}
                      <span className="block text-[11px] text-[#5B6472] mt-1">
                        {formatBsDateTime(latest.created_at)}
                      </span>
                    </p>
                  ) : (
                    <p className="text-xs italic text-[#5B6472]">
                      No call notes logged
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   CRM ADMIN MANAGER (GYANHUB BLUE #1B3B8B & ORANGE #F37021 PALETTE)
============================================================================ */

function CrmAdminManager({ supabase }: { supabase: any }) {
  const todayBs = useMemo(() => adToBs(new Date()), []);
  const thisMonthName = BS_MONTHS[todayBs.month];
  const lastMonthName =
    BS_MONTHS[todayBs.month === 0 ? 11 : todayBs.month - 1];

  const [leads, setLeads] = useState<CrmLead[]>([]);
  const [courses, setCourses] = useState<SyllabusRef[]>([]);
  const [courseBatches, setCourseBatches] = useState<CourseBatchRef[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [moderationLoading, setModerationLoading] = useState(false);
  const [moderationLoaded, setModerationLoaded] = useState(false);
  const [duplicatesLoading, setDuplicatesLoading] = useState(false);
  const [duplicatesLoaded, setDuplicatesLoaded] = useState(false);
  const [deletingDups, setDeletingDups] = useState(false);

  const [rangePreset, setRangePreset] = useState<RangePreset>("today");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [courseFilter, setCourseFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);
  const [drawerState, setDrawerState] = useState<{
    title: string;
    leads: CrmLead[];
  } | null>(null);

  const [modStatus, setModStatus] = useState<string>("interested");
  const [modPriority, setModPriority] = useState<string>("all");
  const [modCourse, setModCourse] = useState<string>("all");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const pushToast = useCallback(
    (tone: Toast["tone"], title: string, detail?: string) => {
      const id = ++toastId.current;
      setToasts((t) => [...t, { id, tone, title, detail }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
    },
    []
  );

  const CRM_SELECT_FIELDS =
    "id,name,phone_number,course_id,lead_status,payment_status,learning_mode,priority,call_notes,last_contacted_at,follow_up_date,updated_at,created_at,interested_course_ids";

  const fetchPages = useCallback(async (makeQuery: () => any) => {
    const rows: any[] = [];
    const seen = new Set<string>();
    const pageSize = 500;
    let offset = 0;
    while (true) {
      const { data, error } = await makeQuery().range(offset, offset + pageSize - 1);
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error("Invalid CRM page response");
      if (data.length === 0) break;
      for (const row of data) {
        const id = String(row.id ?? "");
        if (!id || seen.has(id)) throw new Error("CRM records changed during loading. Refresh again.");
        seen.add(id);
        rows.push(row);
      }
      if (data.length < pageSize) break;
      offset += data.length;
    }
    return { data: rows };
  }, []);

  const fetchCourses = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("syllabi_v2")
        .select("id, name")
        .order("name", { ascending: true })
        .order("id");
      if (!error && Array.isArray(data)) {
        setCourses(data as SyllabusRef[]);
      }
    } catch {
      // Non-fatal; retried on manual refresh
    }
  }, [supabase]);

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    try {
      const activeBounds = getRangeBounds(rangePreset);
      const safeTerm = debouncedSearch.replace(/[(),*\\\x00-\x1f]/g, " ").trim();
      const result = await fetchPages(() => {
        let q = supabase
          .from("crm_leads")
          .select(CRM_SELECT_FIELDS)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false });

        if (safeTerm) {
          // Historical search across all records when user explicitly searches
          q = q.or(`name.ilike.*${safeTerm}*,phone_number.ilike.*${safeTerm}*`);
        } else if (!activeBounds.isAll) {
          // Exact Asia/Kathmandu day boundaries on created_at
          const startIso = new Date(activeBounds.startMs).toISOString();
          const endIso = new Date(activeBounds.endMs + 999).toISOString();
          q = q.gte("created_at", startIso).lte("created_at", endIso);
        }
        return q;
      });
      setLeads(result.data as CrmLead[]);
    } catch (err: any) {
      pushToast("error", "Lead load failed", err?.message);
    } finally {
      setLoading(false);
    }
  }, [supabase, fetchPages, rangePreset, debouncedSearch, pushToast]);

  const fetchModeration = useCallback(async () => {
    setModerationLoading(true);
    try {
      const ordRes = await fetchPages(() =>
        supabase
          .from("orders_v2")
          .select(
            "id, full_name, email, whatsapp_number, order_name, locked_price, paid_amount, pending_amount, notes, created_at, updated_at, enrollment_id, leads_id, desk_review_events(id,activity,changes)"
          )
          .eq("deleted", false)
          .is("desk_review_events.resolution", null)
          .or(
            "notes.ilike.%Update Request%,notes.ilike.%Added by Priya Mam%,desk_review_events.not.is.null"
          )
          .order("created_at", { ascending: false })
          .order("id")
      );

      // Keep ALL unresolved moderation requests regardless of age; fetch ONLY their linked bookings
      const candidateOrders = ((ordRes.data || []) as OrderRow[]).filter(
        (o) => parsePendingChangeRequest(o) !== null
      );

      const enrIds = Array.from(
        new Set(
          candidateOrders
            .map((o) => o.enrollment_id)
            .filter((id): id is string => typeof id === "string" && id.length > 0)
        )
      );
      const physIds = Array.from(
        new Set(
          candidateOrders
            .map((o) => o.leads_id)
            .filter((id): id is string => typeof id === "string" && id.length > 0)
        )
      );

      const [enrRes, physRes, batchesRes, physicalCoursesRes] = await Promise.all([
        enrIds.length > 0
          ? supabase
              .from("enrollments_v2")
              .select("id, full_name, email, whatsapp_number, is_confirmed, batch_id, course_batches_v2(id, syllabus_id, batch_no)")
              .eq("deleted", false)
              .in("id", enrIds)
          : Promise.resolve({ data: [], error: null }),
        physIds.length > 0
          ? supabase
              .from("physical_leads")
              .select("id, full_name, email, phone, batch_no, course_id, is_confirmed, status, discount_price, booking_amount")
              .eq("deleted", false)
              .in("id", physIds)
          : Promise.resolve({ data: [], error: null }),
        enrIds.length > 0
          ? supabase
              .from("course_batches_v2")
              .select("id, syllabus_id, batch_no")
              .order("id")
          : Promise.resolve({ data: [], error: null }),
        physIds.length > 0
          ? supabase.from("physicalcourses").select("id,batch_no").order("id")
          : Promise.resolve({ data: [], error: null }),
      ]);

      const enrById = new Map<
        string,
        { booking: ReviewedBooking; is_confirmed: boolean; batch_no: number | null; syllabus_id: number | null }
      >();
      (enrRes.data || []).forEach((e: any) => {
        const rel = Array.isArray(e.course_batches_v2)
          ? e.course_batches_v2[0]
          : e.course_batches_v2;
        if (e.id) {
          enrById.set(String(e.id), {
            booking: {
              id: e.id,
              name: e.full_name,
              email: e.email,
              phone: e.whatsapp_number,
              batch: e.batch_id,
              confirmed: !!e.is_confirmed,
            },
            is_confirmed: !!e.is_confirmed,
            batch_no: rel?.batch_no ?? null,
            syllabus_id: rel?.syllabus_id ?? null,
          });
        }
      });

      const physById = new Map<
        string,
        { booking: ReviewedBooking; is_confirmed: boolean; batch_no: number | null }
      >();
      (physRes.data || []).forEach((p: any) => {
        if (p.id) {
          physById.set(String(p.id), {
            booking: {
              id: p.id,
              name: p.full_name,
              email: p.email,
              phone: p.phone,
              batch: p.batch_no,
              course: p.course_id,
              confirmed: !!p.is_confirmed,
              status: p.status,
              fee: p.discount_price,
              deposit: p.booking_amount,
            },
            is_confirmed: !!p.is_confirmed,
            batch_no: p.batch_no ?? null,
          });
        }
      });

      const physicalBatches = new Map<string, Set<number>>();
      for (const row of [
        ...((physicalCoursesRes.data as any[]) || []),
        ...((physRes.data as any[]) || []),
      ]) {
        const course = row.course_id ?? row.id;
        if (!row.batch_no) continue;
        if (!physicalBatches.has(course)) physicalBatches.set(course, new Set());
        physicalBatches.get(course)!.add(row.batch_no);
      }

      const batchesList = ((batchesRes.data as CourseBatchRef[]) || []);
      const enrichedOrders: OrderRow[] = candidateOrders.map((o) => {
        if (o.enrollment_id && enrById.has(String(o.enrollment_id))) {
          const linked = enrById.get(String(o.enrollment_id))!;
          return {
            ...o,
            booking: linked.booking,
            batches: batchesList
              .filter((b) => b.syllabus_id === linked.syllabus_id && b.batch_no)
              .map((b) => b.batch_no!)
              .sort((a, b) => a - b),
            linked_type: "online",
            linked_is_confirmed: linked.is_confirmed,
            linked_batch_no: linked.batch_no,
            linked_syllabus_id: linked.syllabus_id,
          };
        }
        if (o.leads_id && physById.has(String(o.leads_id))) {
          const linked = physById.get(String(o.leads_id))!;
          return {
            ...o,
            booking: linked.booking,
            batches: Array.from(
              physicalBatches.get(linked.booking.course!) ?? []
            ).sort((a, b) => a - b),
            linked_type: "physical",
            linked_is_confirmed: linked.is_confirmed,
            linked_batch_no: linked.batch_no,
            linked_syllabus_id: null,
          };
        }
        return {
          ...o,
          linked_type: null,
          linked_is_confirmed: false,
          linked_batch_no: null,
          linked_syllabus_id: null,
        };
      });

      setCourseBatches(batchesList);
      setOrders(enrichedOrders);
      setModerationLoaded(true);
    } catch (err: any) {
      pushToast("error", "Moderation load failed", err?.message);
    } finally {
      setModerationLoading(false);
    }
  }, [supabase, fetchPages, pushToast]);

  const fetchDuplicates = useCallback(async () => {
    setDuplicatesLoading(true);
    try {
      const [allLeadsRes, enrRes, physRes] = await Promise.all([
        fetchPages(() =>
          supabase
            .from("crm_leads")
            .select("id,name,phone_number,course_id,interested_course_ids,lead_status,created_at")
            .order("id", { ascending: false })
        ),
        fetchPages(() =>
          supabase
            .from("enrollments_v2")
            .select("id, whatsapp_number, course_batches_v2(id, syllabus_id, batch_no)")
            .eq("deleted", false)
            .order("id")
        ),
        fetchPages(() =>
          supabase
            .from("physical_leads")
            .select("id, phone, course_id, course_code, batch_no")
            .eq("deleted", false)
            .order("id")
        ),
      ]);

      const cMap = new Map<number, string>();
      courses.forEach((c) => cMap.set(c.id, c.name));

      const enrBatchMap = new Map<string, string>();
      (enrRes.data || []).forEach((e: any) => {
        const rel = Array.isArray(e.course_batches_v2)
          ? e.course_batches_v2[0]
          : e.course_batches_v2;
        const ph = normalizePhoneDigits(e.whatsapp_number);
        if (ph && rel?.syllabus_id != null) {
          const batchLabel =
            rel.batch_no != null ? `Batch ${rel.batch_no}` : `Batch #${rel.id}`;
          enrBatchMap.set(`${ph}::${rel.syllabus_id}`, String(batchLabel));
        }
      });

      const physBatchMap = new Map<string, string>();
      (physRes.data || []).forEach((p: any) => {
        const ph = normalizePhoneDigits(p.phone);
        if (!ph) return;
        const batchLabel =
          p.batch_no != null ? `Batch ${p.batch_no}` : "Physical";
        if (p.course_id != null) {
          physBatchMap.set(`${ph}::${p.course_id}`, String(batchLabel));
        }
        if (p.course_code) {
          physBatchMap.set(`${ph}::${p.course_code}`, String(batchLabel));
        }
      });

      const foundDups: DuplicateCandidate[] = [];
      ((allLeadsRes.data || []) as CrmLead[]).forEach((lead) => {
        const ph = normalizePhoneDigits(lead.phone_number);
        if (!ph) return;
        const cids = Array.from(
          new Set([
            ...(lead.course_id != null ? [lead.course_id] : []),
            ...(lead.interested_course_ids || []),
          ])
        );
        for (const cid of cids) {
          const key = `${ph}::${cid}`;
          if (enrBatchMap.has(key)) {
            foundDups.push({
              lead,
              matchedIn: "enrollments_v2",
              matchedCourse: cMap.get(cid) || `#${cid}`,
              matchedBatch: enrBatchMap.get(key) || "—",
            });
            break;
          }
          if (physBatchMap.has(key)) {
            foundDups.push({
              lead,
              matchedIn: "physical_leads",
              matchedCourse: cMap.get(cid) || `#${cid}`,
              matchedBatch: physBatchMap.get(key) || "Physical",
            });
            break;
          }
        }
      });
      setDuplicates(foundDups);
      setDuplicatesLoaded(true);
    } catch (err: any) {
      pushToast("error", "Duplicates load failed", err?.message);
    } finally {
      setDuplicatesLoading(false);
    }
  }, [supabase, fetchPages, courses, pushToast]);

  const fetchAll = useCallback(async () => {
    if (activeTab === "moderation") {
      await fetchModeration();
    } else if (activeTab === "duplicates") {
      await fetchDuplicates();
    } else {
      await fetchLeads();
    }
  }, [activeTab, fetchLeads, fetchModeration, fetchDuplicates]);

  // 1. Load courses once on mount
  useEffect(() => {
    void fetchCourses();
  }, [fetchCourses]);

  // 2. Load leads for active date range (defaults to today in Nepal time) or explicit historical search
  useEffect(() => {
    void fetchLeads();
  }, [fetchLeads]);

  // 3. Lazy-load Moderation ONLY when Moderation tab is opened
  useEffect(() => {
    if (activeTab === "moderation" && !moderationLoaded) {
      void fetchModeration();
    }
  }, [activeTab, moderationLoaded, fetchModeration]);

  // 4. Lazy-load Duplicates ONLY when Duplicates tab is opened
  useEffect(() => {
    if (activeTab === "duplicates" && !duplicatesLoaded) {
      void fetchDuplicates();
    }
  }, [activeTab, duplicatesLoaded, fetchDuplicates]);

  const courseMap = useMemo(() => {
    const m = new Map<number, string>();
    courses.forEach((c) => m.set(c.id, c.name));
    return m;
  }, [courses]);

  const bounds = useMemo(() => getRangeBounds(rangePreset), [rangePreset]);

  const inRange = useCallback(
    (
      iso: string | null | undefined,
      s = bounds.startMs,
      e = bounds.endMs
    ) => {
      if (bounds.isAll && s === bounds.startMs && e === bounds.endMs)
        return true;
      if (!iso) return false;
      const ts = new Date(iso).getTime();
      return ts >= s && ts <= e;
    },
    [bounds]
  );

  const courseStatusLeads = useMemo(() => {
    return leads.filter((l) => {
      if (courseFilter !== "all") {
        const cid = Number(courseFilter);
        if (
          l.course_id !== cid &&
          !(l.interested_course_ids || []).includes(cid)
        )
          return false;
      }
      if (statusFilter !== "all" && (l.lead_status || "new") !== statusFilter)
        return false;
      return true;
    });
  }, [leads, courseFilter, statusFilter]);

  const rangedLeads = useMemo(() => {
    if (bounds.isAll || debouncedSearch) return courseStatusLeads;
    return courseStatusLeads.filter((l) => {
      const hasNoteInRange = (l.call_notes || []).some((n) =>
        inRange(n.created_at)
      );
      return (
        hasNoteInRange || inRange(l.updated_at) || inRange(l.created_at)
      );
    });
  }, [courseStatusLeads, bounds.isAll, debouncedSearch, inRange]);

  const kpi = useMemo(() => {
    const todayStr = ktmDateStr(new Date());
    const pct = (cur: number, prev: number) =>
      bounds.isAll || prev === 0 ? null : ((cur - prev) / prev) * 100;

    const countNotesWindow = (s: number, e: number) => {
      let calls = 0;
      const contacted: CrmLead[] = [];
      courseStatusLeads.forEach((l) => {
        const notes = (l.call_notes || []).filter((n) => {
          const ts = new Date(n.created_at).getTime();
          return ts >= s && ts <= e;
        });
        if (notes.length > 0) {
          calls += notes.length;
          contacted.push(l);
        }
      });
      return { calls, contacted };
    };

    const curNotes = countNotesWindow(bounds.startMs, bounds.endMs);
    const prevNotes = bounds.isAll
      ? { calls: 0, contacted: [] }
      : countNotesWindow(bounds.prevStartMs, bounds.prevEndMs);

    const highCur = rangedLeads.filter((l) => l.priority === "high");
    const highPrev = bounds.isAll
      ? []
      : courseStatusLeads.filter(
          (l) =>
            l.priority === "high" &&
            inRange(l.updated_at, bounds.prevStartMs, bounds.prevEndMs)
        );

    const intCur = rangedLeads.filter((l) => l.lead_status === "interested");
    const intPrev = bounds.isAll
      ? []
      : courseStatusLeads.filter(
          (l) =>
            l.lead_status === "interested" &&
            inRange(l.updated_at, bounds.prevStartMs, bounds.prevEndMs)
        );

    const enrCur = rangedLeads.filter((l) => l.lead_status === "enrolled");
    const enrPrev = bounds.isAll
      ? []
      : courseStatusLeads.filter(
          (l) =>
            l.lead_status === "enrolled" &&
            inRange(l.updated_at, bounds.prevStartMs, bounds.prevEndMs)
        );

    const followUpsInRange = courseStatusLeads.filter((l) => {
      if (!l.follow_up_date || l.lead_status === "enrolled") return false;
      if (bounds.isAll) return l.follow_up_date <= todayStr;
      return l.follow_up_date >= bounds.start && l.follow_up_date <= bounds.end;
    });

    const untouchedNew = rangedLeads.filter(
      (l) =>
        (l.lead_status === "new" || !l.lead_status) && !l.last_contacted_at
    );

    return {
      contactedLeads: curNotes.contacted,
      contactedDelta: pct(curNotes.contacted.length, prevNotes.contacted.length),
      callsCount: curNotes.calls,
      callsDelta: pct(curNotes.calls, prevNotes.calls),
      highLeads: highCur,
      highDelta: pct(highCur.length, highPrev.length),
      interestedLeads: intCur,
      interestedDelta: pct(intCur.length, intPrev.length),
      enrolledLeads: enrCur,
      enrolledDelta: pct(enrCur.length, enrPrev.length),
      followUpsInRange,
      untouchedNew,
    };
  }, [courseStatusLeads, rangedLeads, bounds, inRange]);

  const insights = useMemo(() => {
    const contacted = kpi.contactedLeads;
    const counts = {
      interested: 0,
      follow_up: 0,
      contacted: 0,
      enrolled: 0,
      not_interested: 0,
      other: 0,
    };
    contacted.forEach((l) => {
      const s = l.lead_status || "contacted";
      if (s === "interested") counts.interested += 1;
      else if (s === "follow_up") counts.follow_up += 1;
      else if (s === "contacted") counts.contacted += 1;
      else if (s === "enrolled") counts.enrolled += 1;
      else if (s === "not_interested") counts.not_interested += 1;
      else counts.other += 1;
    });

    const pieSlices = [
      { label: "Interested", count: counts.interested, color: "#F37021" },
      { label: "Follow-up", count: counts.follow_up, color: "#2563EB" },
      { label: "Contacted", count: counts.contacted, color: "#1B3B8B" },
      { label: "Enrolled", count: counts.enrolled, color: "#1E8F6F" },
      { label: "Not Interested", count: counts.not_interested, color: "#B23B3B" },
      { label: "Other", count: counts.other, color: "#94A3B8" },
    ];

    const hours = Array(24).fill(0);
    let totalRangeNotes = 0;
    let shortRangeNotes = 0;
    courseStatusLeads.forEach((l) => {
      (l.call_notes || []).forEach((n) => {
        if (inRange(n.created_at)) {
          hours[ktmHour(n.created_at)] += 1;
          totalRangeNotes += 1;
          if (n.note.trim().length < 10) shortRangeNotes += 1;
        }
      });
    });

    const firstMins: number[] = [];
    rangedLeads.forEach((l) => {
      if (!l.created_at || !l.call_notes?.length) return;
      const earliest = Math.min(
        ...l.call_notes.map((n) => new Date(n.created_at).getTime())
      );
      const diff = (earliest - new Date(l.created_at).getTime()) / 60000;
      if (diff >= 0 && diff < 60 * 24 * 30) firstMins.push(diff);
    });

    const fiveDaysAgo = Date.now() - 5 * 86400000;
    const staleInterested = rangedLeads.filter(
      (l) =>
        l.lead_status === "interested" &&
        (!l.last_contacted_at ||
          new Date(l.last_contacted_at).getTime() < fiveDaysAgo)
    );

    return {
      pieSlices,
      totalContacted: contacted.length,
      hours,
      maxHour: Math.max(1, ...hours),
      medianFirstContact: median(firstMins),
      staleInterested,
      shortNotePct:
        totalRangeNotes > 0
          ? Math.round((shortRangeNotes / totalRangeNotes) * 100)
          : 0,
      totalRangeNotes,
    };
  }, [kpi.contactedLeads, courseStatusLeads, rangedLeads, inRange]);

  const changeRequests = useMemo(
    () =>
      orders
        .map(parsePendingChangeRequest)
        .filter((x): x is ParsedChangeRequest => x !== null),
    [orders]
  );

  const moderationLeads = useMemo(() => {
    return rangedLeads
      .filter((l) => {
        if (modStatus !== "all" && (l.lead_status || "new") !== modStatus)
          return false;
        if (modPriority !== "all" && (l.priority || "normal") !== modPriority)
          return false;
        if (modCourse !== "all") {
          const cid = Number(modCourse);
          if (
            l.course_id !== cid &&
            !(l.interested_course_ids || []).includes(cid)
          )
            return false;
        }
        return true;
      })
      .sort((a, b) => lastLogTimestamp(b) - lastLogTimestamp(a));
  }, [rangedLeads, modStatus, modPriority, modCourse]);

  const handleResolveChangeRequest = async (
    req: ParsedChangeRequest,
    approve: boolean,
    edited: EditableOrderFields
  ) => {
    try {
      const reviewedAt =
        req.order.updated_at || req.order.created_at;

      if (!req.order.booking) throw new Error("Active booking missing. Check the invoice link.");
      if (!reviewedAt) {
        throw new Error("Order version unavailable. Refresh first.");
      }

      let fee: number | null = null;
      let received: number | null = null;
      let learner: string | null = null;
      let address: string | null = null;
      let phone: string | null = null;
      let orderName: string | null = null;
      let onlineBatch: string | null = null;
      let physicalBatch: number | null = null;

      if (approve) {
        if (
          !edited.locked_price.trim() ||
          (edited.decision === "correct" && !edited.paid_amount.trim())
        ) {
          throw new Error("Enter the fee and, for corrections, the final verified total.");
        }

        fee = Number(edited.locked_price);
        received = edited.decision === "correct" ? Number(edited.paid_amount) : 0;

        if (
          !Number.isFinite(fee) ||
          !Number.isFinite(received) ||
          fee < 0 ||
          fee > 99999999.99 ||
          received < 0 ||
          received > fee ||
          Number(fee.toFixed(2)) !== fee ||
          Number(received.toFixed(2)) !== received
        ) {
          throw new Error("Invalid payment amounts.");
        }

        if (edited.decision !== "correct") received = null;
        learner = edited.full_name.trim();
        address = edited.email.trim();
        phone = edited.whatsapp_number.trim();
        orderName = edited.order_name.trim();

        if (!learner || !phone || !orderName) {
          throw new Error("Name, phone and order name are required.");
        }

        if (address && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
          throw new Error("Enter a valid email address or leave it blank.");
        }

        if (req.order.enrollment_id && req.order.leads_id) {
          throw new Error("Conflicting order links. Review this order first.");
        }

        const batchText = edited.batch_no.trim();

        if (batchText !== "") {
          const batchNumber = Number(batchText);

          if (
            !Number.isInteger(batchNumber) ||
            batchNumber < 1 ||
            batchNumber > 2147483647
          ) {
            throw new Error("Invalid batch number.");
          }

          if (req.order.enrollment_id) {
            if (batchNumber !== req.order.linked_batch_no) {
              const matchedBatch = courseBatches.find(
                (b) =>
                  b.syllabus_id === req.order.linked_syllabus_id &&
                  b.batch_no === batchNumber
              );

              if (!matchedBatch) {
                throw new Error("Selected online batch does not exist.");
              }

              onlineBatch = matchedBatch.id;
            }
          } else if (req.order.leads_id) {
            physicalBatch = batchNumber;
          }
        }
      }

      if (!approve && edited.decision === "correct") {
        received = Number(edited.paid_amount);
        if (!edited.paid_amount.trim() || !Number.isFinite(received) || received < 0 || received > req.order.locked_price)
          throw new Error("Enter a verified total within the original fee.");
      }
      const response = await fetch("/gh-command/resolve-change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          target: req.order.id,
          reviewed_at: reviewedAt,
          expected_booking: req.order.booking,
          expected_paid: req.order.paid_amount,
          expected_pending: req.order.pending_amount,
          confirmation_action: approve ? edited.confirmation : "keep",
          payment_decision: edited.decision,
          approve,
          fee,
          received,
          learner,
          address,
          phone,
          online_batch: onlineBatch,
          physical_batch: physicalBatch,
          new_order_name: orderName,
        }),
      });

      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || (response.status === 401 || response.status === 403
          ? "Session expired or access denied." : "Refresh the queue and retry the review."));
      }

      const newlyConfirmed =
        approve && edited.confirmation === "confirm" &&
        !!(req.order.enrollment_id || req.order.leads_id) &&
        !req.order.linked_is_confirmed;

      pushToast(
        "success",
        approve
          ? newlyConfirmed
            ? "Approved, saved & confirmed"
            : edited.confirmation === "unconfirm" ? "Approved & unconfirmed" : "Approved & saved to database"
          : "Details declined · payment decision saved",
        edited.full_name.trim() || req.order.full_name || "Order"
      );

      await fetchAll();
    } catch (err) {
      pushToast(
        "error",
        "Change resolution failed",
        err instanceof Error ? err.message : "Please refresh and try again."
      );
    }
  };

  const handleDeleteAllDuplicates = async () => {
    if (duplicates.length === 0) return;
    if (
      !window.confirm(
        `Delete ${duplicates.length} duplicate lead(s) from crm_leads? Enrollment records in enrollments_v2 and physical_leads will NOT be touched.`
      )
    ) {
      return;
    }
    setDeletingDups(true);
    try {
      const ids = duplicates.map((d) => d.lead.id);
      const { error } = await supabase.from("crm_leads").delete().in("id", ids);
      if (error) throw error;
      pushToast(
        "success",
        "Duplicates removed from CRM",
        `${ids.length} rows deleted from crm_leads`
      );
      await fetchAll();
    } catch (err: any) {
      pushToast("error", "Delete failed", err?.message);
    } finally {
      setDeletingDups(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "Phone",
      "Name",
      "Course(s)",
      "Status",
      "Priority",
      "Follow-up (BS)",
      "Last Contacted (BS)",
      "Notes in Selected Range",
    ];
    const rows = rangedLeads.map((l) => {
      const cNames = Array.from(
        new Set([
          ...(l.course_id ? [l.course_id] : []),
          ...(l.interested_course_ids || []),
        ])
      )
        .map((id) => courseMap.get(id) || `#${id}`)
        .join(" | ");
      const rangeNotes = (l.call_notes || [])
        .filter((n) => inRange(n.created_at))
        .map((n) => `[${formatBsDateTime(n.created_at)}] ${n.note}`)
        .join(" | ");
      return [
        l.phone_number || "",
        l.name || "",
        cNames,
        l.lead_status || "new",
        l.priority || "normal",
        l.follow_up_date ? formatBsDate(l.follow_up_date) : "",
        formatBsDateTime(l.last_contacted_at),
        rangeNotes,
      ].map(safeCsvCell);
    });

    const csv =
      "\uFEFF" +
      [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gyanhub-crm-${rangePreset}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast(
      "success",
      "Filtered CSV Exported",
      `${rangedLeads.length} rows downloaded`
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-4 sm:space-y-6 w-full min-w-0 pb-20 sm:pb-16"
    >
      <SectionHeader
        eyebrow={`CRM Moderation · ${formatBsDate(new Date().toISOString())}`}
        title="CRM Admin Dashboard"
        subtitle="Nepali calendar analytics, contacted status, requests & duplicates."
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#12326B] hover:bg-[#0C2350] min-h-[44px] px-3.5 py-2 text-xs font-bold text-white shadow-2xs"
            >
              <Download size={14} className="text-[#F26B1D]" />
              <span>Export ({rangedLeads.length})</span>
            </button>
            <button
              type="button"
              onClick={fetchAll}
              aria-label="Refresh CRM data"
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl border border-[#DCE3ED] bg-white p-2 text-xs font-bold text-[#12326B] shadow-2xs hover:bg-[#EEF4FD]"
              title="Refresh CRM data"
            >
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            </button>
          </div>
        }
      />

      {/* TOP FILTER BAR (NEPALI CALENDAR RANGES) */}
      <div className="sticky top-0 z-20 rounded-xl sm:rounded-2xl border border-[#DCE3ED] bg-white/95 backdrop-blur p-3 sm:p-4 shadow-2xs space-y-2.5 min-w-0">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5 min-w-0">
          <div className="min-w-0">
            <label htmlFor="crm-range-select" className="block text-[11px] font-bold text-[#5B6472] mb-1">
              Activity date range (BS)
            </label>
            <select
              id="crm-range-select"
              value={rangePreset}
              onChange={(e) => setRangePreset(e.target.value as RangePreset)}
              className="w-full max-w-full min-w-0 min-h-[44px] rounded-xl border border-[#F5C29B] bg-[#FFF4EB] px-2.5 py-2 text-xs font-bold text-[#12326B] outline-none focus:border-[#F26B1D] truncate"
            >
              <option value="today">
                Today ({formatBsDate(new Date().toISOString())})
              </option>
              <option value="yesterday">Yesterday</option>
              <option value="15d">Last 15 Days</option>
              <option value="this_month">This Month ({thisMonthName})</option>
              <option value="last_month">Last Month ({lastMonthName})</option>
              <option value="90d">Last 90 Days</option>
              <option value="all">All Time</option>
            </select>
          </div>

          <div className="min-w-0">
            <label htmlFor="crm-course-select" className="block text-[11px] font-bold text-[#5B6472] mb-1">
              Course filter
            </label>
            <select
              id="crm-course-select"
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="w-full max-w-full min-w-0 min-h-[44px] rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] px-2.5 py-2 text-xs font-bold text-[#12326B] outline-none focus:border-[#12326B] truncate"
            >
              <option value="all">All Courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label htmlFor="crm-status-select" className="block text-[11px] font-bold text-[#5B6472] mb-1">
              Lead status
            </label>
            <select
              id="crm-status-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full max-w-full min-w-0 min-h-[44px] rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] px-2.5 py-2 text-xs font-bold text-[#12326B] outline-none focus:border-[#12326B] truncate"
            >
              <option value="all">All Statuses</option>
              <option value="new">New</option>
              <option value="contacted">Contacted</option>
              <option value="follow_up">Follow-up</option>
              <option value="interested">Interested</option>
              <option value="not_interested">Not Interested</option>
              <option value="enrolled">Enrolled</option>
            </select>
          </div>

          <div className="min-w-0">
            <label htmlFor="crm-search-input" className="block text-[11px] font-bold text-[#5B6472] mb-1">
              Search all history (name or phone)
            </label>
            <input
              id="crm-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Name or phone…"
              className="w-full max-w-full min-w-0 min-h-[44px] rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-2 text-sm sm:text-xs font-semibold text-[#111827] outline-none focus:border-[#12326B]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#EBF0FA] text-xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {debouncedSearch ? (
              <span className="inline-flex items-center rounded-md bg-[#FFF4EB] border border-[#F5C29B] px-2.5 py-1 text-xs font-bold text-[#B44209] break-words">
                Search scope: All history for &ldquo;{debouncedSearch}&rdquo; (overrides date range)
              </span>
            ) : (
              <span className="inline-flex items-center rounded-md bg-[#EEF4FD] border border-[#C8D7F5] px-2.5 py-1 text-xs font-semibold text-[#12326B] tabular-nums">
                Activity window:{" "}
                {bounds.isAll
                  ? "All Time"
                  : `${formatBsDate(bounds.start)} → ${formatBsDate(bounds.end)}`}
              </span>
            )}
            {courseFilter !== "all" && (
              <span className="inline-flex items-center rounded-md bg-[#F7F9FC] border border-[#DCE3ED] px-2.5 py-1 text-xs font-semibold text-[#111827] break-words">
                Selected course: {courseMap.get(Number(courseFilter)) || `#${courseFilter}`}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* SECTION TABS — PLACED BEFORE KPI CARDS & CHARTS FOR IMMEDIATE QUEUE ACCESS */}
      <div
        role="tablist"
        aria-label="CRM workspace sections"
        className="flex flex-wrap gap-1.5 sm:gap-2 border-b border-[#DCE3ED] pb-2"
      >
        {(
          [
            { id: "overview", label: "Insights" },
            {
              id: "moderation",
              label: moderationLoaded ? `Moderation (${changeRequests.length})` : "Moderation",
            },
            { id: "commission", label: "Priya Mam Commission" },
            {
              id: "duplicates",
              label: duplicatesLoaded ? `Duplicates (${duplicates.length})` : "Duplicates",
            },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            onClick={() => setActiveTab(t.id)}
            className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold transition-colors border ${
              activeTab === t.id
                ? "bg-[#12326B] text-white border-[#12326B]"
                : "bg-white text-[#5B6472] border-[#DCE3ED] hover:text-[#12326B] hover:bg-[#EEF4FD]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: INSIGHTS (KPIs + CHARTS) */}
      {activeTab === "commission" && (
        <CommissionDashboard
          registrar
          onSettled={async () => {
            if (moderationLoaded) await fetchModeration();
          }}
        />
      )}
      {activeTab === "overview" && (
        <div className="space-y-4 sm:space-y-5">
          {/* 7 KPI CARDS */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            <KpiCard
              icon={PhoneCall}
              label="Leads Contacted"
              value={kpi.contactedLeads.length}
              delta={kpi.contactedDelta}
              subline="≥1 note in range"
              accent="#12326B"
              iconBg="bg-[#EEF4FD] text-[#12326B]"
              onClick={() =>
                setDrawerState({ title: "Leads Contacted", leads: kpi.contactedLeads })
              }
            />
            <KpiCard
              icon={MessageSquareText}
              label="Calls Logged"
              value={kpi.callsCount}
              delta={kpi.callsDelta}
              subline="Notes in range"
              accent="#F26B1D"
              iconBg="bg-[#FFF4EB] text-[#B44209]"
              onClick={() =>
                setDrawerState({
                  title: "Leads Called in Range",
                  leads: kpi.contactedLeads,
                })
              }
            />
            <KpiCard
              icon={Flame}
              label="High Priority"
              value={kpi.highLeads.length}
              delta={kpi.highDelta}
              subline="High priority in range"
              accent="#F26B1D"
              iconBg="bg-[#FFF4EB] text-[#B44209]"
              onClick={() =>
                setDrawerState({ title: "High Priority Leads", leads: kpi.highLeads })
              }
            />
            <KpiCard
              icon={Star}
              label="Interested"
              value={kpi.interestedLeads.length}
              delta={kpi.interestedDelta}
              subline="Interested in range"
              accent="#12326B"
              iconBg="bg-[#EEF4FD] text-[#12326B]"
              onClick={() =>
                setDrawerState({
                  title: "Interested Leads",
                  leads: kpi.interestedLeads,
                })
              }
            />
            <KpiCard
              icon={CalendarClock}
              label="Follow-ups"
              value={kpi.followUpsInRange.length}
              subline="Scheduled in range"
              accent="#12326B"
              iconBg="bg-[#EEF4FD] text-[#12326B]"
              onClick={() =>
                setDrawerState({
                  title: "Follow-ups in Range",
                  leads: kpi.followUpsInRange,
                })
              }
            />
            <KpiCard
              icon={UserCheck}
              label="Enrolled"
              value={kpi.enrolledLeads.length}
              delta={kpi.enrolledDelta}
              subline="Enrolled in range"
              accent="#047857"
              iconBg="bg-[#ECFDF5] text-[#047857]"
              onClick={() =>
                setDrawerState({ title: "Enrolled Leads", leads: kpi.enrolledLeads })
              }
            />
            <KpiCard
              icon={UserPlus}
              label="Untouched New"
              value={kpi.untouchedNew.length}
              subline="Never called"
              accent="#F26B1D"
              iconBg="bg-[#FFF4EB] text-[#B44209]"
              onClick={() =>
                setDrawerState({
                  title: "Untouched New Leads",
                  leads: kpi.untouchedNew,
                })
              }
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          <div className="rounded-xl sm:rounded-2xl border border-[#DCE5F7] border-t-4 border-t-[#1B3B8B] bg-white p-3.5 sm:p-5 space-y-4 shadow-2xs min-w-0">
            <div>
              <h3 className="font-sans text-sm sm:text-base font-bold text-[#1B3B8B]">
                Contacted Leads by Status
              </h3>
              <p className="text-[11px] sm:text-xs text-[#5A6A85]">
                Out of {insights.totalContacted} contacted leads in this range
              </p>
            </div>
            <ContactedStatusPieChart
              slices={insights.pieSlices}
              total={insights.totalContacted}
            />
            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#EBF0FA] text-xs">
              <div className="rounded-xl bg-[#F8FAFF] border border-[#DCE5F7] p-2.5 sm:p-3 min-w-0">
                <p className="text-[9px] sm:text-[10px] font-bold uppercase text-[#5A6A85] truncate">
                  1st Call
                </p>
                <p className="text-base sm:text-lg font-black text-[#1B3B8B] mt-0.5 truncate">
                  {formatDurationMinutes(insights.medianFirstContact)}
                </p>
              </div>
              <button
                onClick={() =>
                  setDrawerState({
                    title: "Stale Interested Leads (5+ Days)",
                    leads: insights.staleInterested,
                  })
                }
                className="text-left rounded-xl bg-[#FFF4EB] border border-[#FFD8BA] p-2.5 sm:p-3 min-w-0"
              >
                <p className="text-[9px] sm:text-[10px] font-bold uppercase text-[#F37021] truncate">
                  Stale 5d+
                </p>
                <p className="text-base sm:text-lg font-black text-[#F37021] mt-0.5 truncate">
                  {insights.staleInterested.length} →
                </p>
              </button>
              <div className="rounded-xl bg-[#F8FAFF] border border-[#DCE5F7] p-2.5 sm:p-3 min-w-0">
                <p className="text-[9px] sm:text-[10px] font-bold uppercase text-[#5A6A85] truncate">
                  Short &lt;10c
                </p>
                <p className="text-base sm:text-lg font-black text-[#1B3B8B] mt-0.5 truncate">
                  {insights.shortNotePct}%
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl sm:rounded-2xl border border-[#DCE3ED] border-t-4 border-t-[#F26B1D] bg-white p-3.5 sm:p-5 shadow-2xs min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <h3 className="font-sans text-sm sm:text-base font-bold text-[#12326B]">
                Calls by Hour
              </h3>
              <span className="inline-flex items-center rounded-md bg-[#EEF4FD] border border-[#C8D7F5] px-2 py-0.5 text-[11px] font-bold text-[#12326B]">
                Asia/Kathmandu (NPT)
              </span>
            </div>
            <p className="text-xs text-[#5B6472] mb-3 sm:mb-4">
              {insights.totalRangeNotes} call notes logged in selected range
            </p>
            <div className="grid grid-cols-6 sm:grid-cols-12 gap-1 sm:gap-1.5">
              {insights.hours.map((cnt, h) => {
                const intensity = cnt / insights.maxHour;
                return (
                  <div
                    key={h}
                    title={`${h}:00 NPT — ${cnt} calls`}
                    className="rounded-lg p-1.5 sm:p-2 text-center border border-[#DCE3ED]"
                    style={{
                      backgroundColor:
                        cnt === 0
                          ? "#F7F9FC"
                          : `rgba(18, 50, 107, ${0.18 + intensity * 0.8})`,
                      color: intensity > 0.5 ? "#FFFFFF" : "#12326B",
                    }}
                  >
                    <p className="text-[10px] font-bold opacity-80">{h}h</p>
                    <p className="text-xs font-black tabular-nums">{cnt}</p>
                  </div>
                );
              })}
            </div>
          </div>
          </div>
        </div>
      )}

      {/* TAB 2: MODERATION */}
      {activeTab === "moderation" && (
        <div className="space-y-4 sm:space-y-5 min-w-0">
          <div className="rounded-xl sm:rounded-2xl border border-[#DCE5F7] border-t-4 border-t-[#F37021] bg-white p-3.5 sm:p-5 space-y-3 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-sans text-sm sm:text-base font-bold text-[#1B3B8B]">
                  Admissions and update requests ({changeRequests.length})
                </h3>
                <p className="text-[11px] sm:text-xs text-[#5A6A85]">
                  Review admission details, payment and confirmation separately.
                </p>
              </div>
            </div>
            <div className="divide-y divide-[#EBF0FA] max-h-[600px] overflow-y-auto">
              {changeRequests.map((req) => (
                <ModerationRequestCard
                  key={`${req.order.id}-${req.order.updated_at || ""}`}
                  req={req}
                  onResolve={handleResolveChangeRequest}
                />
              ))}
              {changeRequests.length === 0 && (
                <p className="text-xs text-[#5A6A85] py-6 text-center">
                  No pending change requests.
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl sm:rounded-2xl border border-[#DCE5F7] border-t-4 border-t-[#1B3B8B] bg-white p-3.5 sm:p-5 space-y-3.5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <h3 className="font-sans text-sm sm:text-base font-bold text-[#1B3B8B]">
                  Status &amp; Priority Leads ({moderationLeads.length})
                </h3>
                <p className="text-[11px] sm:text-xs text-[#5A6A85]">
                  Filter by status, priority, and course in selected range.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full lg:w-auto min-w-0">
                <select
                  aria-label="Filter moderation leads by status"
                  value={modStatus}
                  onChange={(e) => setModStatus(e.target.value)}
                  className="w-full max-w-full min-w-0 min-h-[44px] rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] px-2.5 py-2 text-xs font-bold text-[#12326B] truncate"
                >
                  <option value="all">All Statuses</option>
                  <option value="interested">Interested</option>
                  <option value="follow_up">Follow-up</option>
                  <option value="contacted">Contacted</option>
                  <option value="enrolled">Enrolled</option>
                  <option value="not_interested">Not Interested</option>
                  <option value="new">New</option>
                </select>
                <select
                  aria-label="Filter moderation leads by priority"
                  value={modPriority}
                  onChange={(e) => setModPriority(e.target.value)}
                  className="w-full max-w-full min-w-0 min-h-[44px] rounded-xl border border-[#F5C29B] bg-[#FFF4EB] px-2.5 py-2 text-xs font-bold text-[#B44209] truncate"
                >
                  <option value="all">All Priorities</option>
                  <option value="high">High Priority</option>
                  <option value="normal">Normal Priority</option>
                  <option value="low">Low Priority</option>
                </select>
                <select
                  aria-label="Filter moderation leads by course"
                  value={modCourse}
                  onChange={(e) => setModCourse(e.target.value)}
                  className="w-full max-w-full min-w-0 min-h-[44px] rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] px-2.5 py-2 text-xs font-bold text-[#12326B] truncate"
                >
                  <option value="all">All Courses</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="divide-y divide-[#EBF0FA] max-h-[460px] overflow-y-auto">
              {moderationLeads.map((l) => {
                const latest = latestNoteOf(l);
                return (
                  <div
                    key={l.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs sm:text-sm font-black text-[#12326B]">
                          {l.phone_number || "—"}
                        </span>
                        {l.phone_number && (
                          <button
                            type="button"
                            aria-label={`Copy phone ${l.phone_number} for ${l.name || "lead"}`}
                            onClick={() => {
                              navigator.clipboard.writeText(
                                l.phone_number || ""
                              );
                              setCopiedId(l.id);
                              setTimeout(() => setCopiedId(null), 1500);
                            }}
                            className="inline-flex items-center gap-1 rounded-md bg-[#EEF4FD] border border-[#C8D7F5] min-h-[36px] px-2.5 py-1 text-xs font-bold text-[#12326B] hover:bg-[#DCE5F7]"
                          >
                            {copiedId === l.id ? (
                              <Check size={12} />
                            ) : (
                              <Copy size={12} />
                            )}
                            {copiedId === l.id ? "Copied" : "Copy"}
                          </button>
                        )}
                        <span className="text-xs sm:text-sm font-bold text-[#111827] break-words">
                          {l.name || "Unnamed"}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[#EEF4FD] text-[#12326B] border border-[#C8D7F5] px-2 py-0.5 text-[11px] font-bold">
                          Status: {l.lead_status || "new"}
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-bold border ${
                            l.priority === "high"
                              ? "bg-[#FFF4EB] text-[#B44209] border-[#F5C29B]"
                              : "bg-[#F7F9FC] text-[#5B6472] border-[#DCE3ED]"
                          }`}
                        >
                          Priority: {l.priority || "normal"}
                        </span>
                      </div>
                      <p className="text-xs text-[#5B6472] break-words">
                        Course:{" "}
                        {l.course_id
                          ? courseMap.get(l.course_id) || `#${l.course_id}`
                          : "—"}{" "}
                        ·{" "}
                        {formatBsDateTime(
                          latest?.created_at || l.last_contacted_at
                        )}
                      </p>
                      {latest && (
                        <p className="text-xs text-[#334155] bg-[#F7F9FC] border border-[#DCE3ED] rounded-lg px-2.5 py-2 whitespace-pre-wrap break-words">
                          {latest.note}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
              {moderationLeads.length === 0 && (
                <p className="text-xs text-[#5A6A85] py-8 text-center">
                  No leads match these filters in the selected range.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: DUPLICATE REVIEW */}
      {activeTab === "duplicates" && (
        <div className="rounded-xl sm:rounded-2xl border border-[#DCE3ED] border-t-4 border-t-[#F26B1D] bg-white p-3.5 sm:p-5 space-y-4 shadow-2xs min-w-0">
          <div className="min-w-0">
            <h3 className="font-sans text-sm sm:text-base font-bold text-[#12326B]">
              Duplicate Review ({duplicates.length})
            </h3>
            <p className="text-xs text-[#5B6472]">
              CRM leads already matched to an online enrollment or physical lead.
            </p>
          </div>

          {/* Mobile Stacked Cards */}
          <div className="md:hidden space-y-2.5">
            {duplicates.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#5B6472]">
                No duplicate leads found.
              </p>
            ) : (
              duplicates.map((d) => (
                <div key={d.lead.id} className="rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-[#111827] break-words">{d.lead.name || "Unnamed"}</p>
                    <span className="rounded bg-[#FFF4EB] text-[#B44209] border border-[#F5C29B] px-2 py-0.5 text-[11px] font-bold">
                      Source: {d.matchedIn === "enrollments_v2" ? "Online" : "Physical"}
                    </span>
                  </div>
                  <p className="font-mono font-bold text-[#12326B]">{d.lead.phone_number}</p>
                  <p className="text-[#334155] break-words"><span className="text-[#5B6472]">Course:</span> {d.matchedCourse}</p>
                  <p className="text-[#334155]"><span className="text-[#5B6472]">Batch:</span> {d.matchedBatch} · <span className="text-[#5B6472]">Status:</span> {d.lead.lead_status || "new"}</p>
                </div>
              ))
            )}
          </div>

          {/* Desktop Contained Table */}
          <div
            className="hidden md:block gh-table-region rounded-lg border border-[#DCE3ED]"
            tabIndex={0}
            role="region"
            aria-label="Duplicate CRM leads"
          >
            <table className="w-full min-w-[680px] text-xs text-left">
              <thead>
                <tr className="border-b border-[#DCE3ED] bg-[#EEF4FD] text-[#12326B] uppercase text-[11px] font-bold">
                  <th scope="col" className="px-3 py-2.5">Lead</th>
                  <th scope="col" className="px-3 py-2.5">Phone</th>
                  <th scope="col" className="px-3 py-2.5">Course</th>
                  <th scope="col" className="px-3 py-2.5">Batch</th>
                  <th scope="col" className="px-3 py-2.5">Source</th>
                  <th scope="col" className="px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBF0FA]">
                {duplicates.map((d) => (
                  <tr key={d.lead.id} className="hover:bg-[#F7F9FC]">
                    <td className="px-3 py-2.5 font-bold text-[#111827]">
                      {d.lead.name || "Unnamed"}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[#12326B]">
                      {d.lead.phone_number}
                    </td>
                    <td className="px-3 py-2.5 font-semibold">
                      {d.matchedCourse}
                    </td>
                    <td className="px-3 py-2.5 text-[#12326B] font-semibold">
                      {d.matchedBatch}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="rounded bg-[#FFF4EB] text-[#B44209] border border-[#F5C29B] px-2 py-0.5 text-[11px] font-bold">
                        {d.matchedIn === "enrollments_v2"
                          ? "Online"
                          : "Physical"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-bold text-[#334155]">
                      {d.lead.lead_status || "new"}
                    </td>
                  </tr>
                ))}
                {duplicates.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 text-center text-xs text-[#5B6472]"
                    >
                      No duplicate leads found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Isolated Danger Zone */}
          {duplicates.length > 0 && (
            <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#991B1B]">
                  Bulk removal danger zone
                </p>
                <p className="text-xs text-[#7F1D1D]">
                  Permanently deletes {duplicates.length} duplicate row{duplicates.length === 1 ? "" : "s"} from{" "}
                  <code className="font-mono font-bold">crm_leads</code> only. Online enrollments and physical leads remain untouched.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDeleteAllDuplicates}
                disabled={deletingDups}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] px-4 py-2 text-xs font-bold text-white shadow-2xs disabled:opacity-50 shrink-0"
              >
                {deletingDups ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Trash2 size={14} />
                )}
                Delete All ({duplicates.length})
              </button>
            </div>
          )}
        </div>
      )}

      {drawerState && (
        <LeadListDrawer
          title={drawerState.title}
          leads={drawerState.leads}
          courses={courses}
          courseMap={courseMap}
          onClose={() => setDrawerState(null)}
        />
      )}

      <div className="fixed bottom-4 right-4 z-[120] flex flex-col gap-2 w-72 sm:w-80">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="rounded-xl border border-[#DCE5F7] border-l-4 border-l-[#F37021] bg-white px-3.5 py-2.5 shadow-lg text-xs"
          >
            <p className="font-bold text-[#1B3B8B]">{t.title}</p>
            {t.detail && (
              <p className="text-[11px] text-[#5A6A85] mt-0.5">{t.detail}</p>
            )}
          </div>
        ))}
      </div>
    </motion.div>
  );
}

/* ============================================================================
   ROOT PAGE (/gh-command/crm) — REGISTRAR SHELL + SUPABASE AUTH
============================================================================ */


export default function CeoCrmPage() {
  const supabase = useSupabase();
  const router = useRouter();

  const [isUnlocked, setIsUnlocked] = useState(false);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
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

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();

    if (signingIn) return;

    setSigningIn(true);
    setAuthError("");

    try {
      const success = await unlockCommand(username, password);

      if (success) {
        setIsUnlocked(true);
        setPassword("");
      } else {
        setAuthError("Invalid username or password.");
      }
    } catch {
      setAuthError("Unable to sign in. Please try again.");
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
      setAuthError("");
      setIsSidebarOpen(false);
    } catch {
      window.alert("Unable to sign out. Please try again.");
    }
  };



  if (loadingAuth) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#0D2350] text-white">
        <Loader2 className="animate-spin" size={32} />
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
            CRM Workspace Sign In
          </h1>
          <form onSubmit={handleLogin} className="space-y-3.5">
            <div>
              <label htmlFor="crm-auth-user" className="block text-xs font-bold text-[#12326B] mb-1">
                Username
              </label>
              <input
                id="crm-auth-user"
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Username"
                className="w-full min-h-[48px] bg-[#F7F9FC] px-3.5 py-2.5 rounded-lg border border-[#DCE3ED] font-semibold text-base sm:text-sm text-[#111827]"
              />
            </div>
            <div>
              <label htmlFor="crm-auth-pass" className="block text-xs font-bold text-[#12326B] mb-1">
                Password
              </label>
              <input
                id="crm-auth-pass"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full min-h-[48px] bg-[#F7F9FC] px-3.5 py-2.5 rounded-lg border border-[#DCE3ED] font-semibold text-base sm:text-sm text-[#111827]"
              />
            </div>
            {authError && (
              <p role="alert" className="text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2 text-xs font-bold text-center">
                {authError}
              </p>
            )}
            <button
              type="submit"
              disabled={signingIn}
              className="w-full min-h-[48px] bg-[#12326B] hover:bg-[#0C2350] text-white font-bold py-3 rounded-lg text-sm disabled:opacity-60"
            >
              {signingIn ? "Signing in..." : "Unlock CRM"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const navItems = [
    {
      key: "Accounts",
      label: "ERP & Accounts",
      icon: <Wallet size={17} />,
      route: "/gh-command",
    },
    {
      key: "Orders",
      label: "Orders",
      icon: <ShoppingCart size={17} />,
      route: "/gh-command/orders",
    },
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
    {
      key: "Reviews",
      label: "Reviews",
      icon: <Star size={17} />,
      route: "/gh-command/review",
    },
    {
      key: "VAT",
      label: "VAT",
      icon: <FileText size={17} />,
      route: "/gh-command/tax",
    },
    { key: "CRM", label: "CRM", icon: <Users size={17} /> },
  ];

  return (
    <div className="fixed inset-0 z-[9999] bg-[#F7F9FC] text-[#111827] font-sans flex flex-col md:flex-row overflow-hidden">
      <div className="md:hidden flex items-center justify-between bg-[#0D2350] text-white px-3.5 py-2 shrink-0">
        <span className="font-bold text-sm tracking-tight">GyanHub Operations · CRM</span>
        <button
          type="button"
          onClick={() => setIsSidebarOpen(true)}
          aria-label="Open staff navigation menu"
          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] text-white/90 hover:text-white rounded-lg hover:bg-white/10"
        >
          <Menu size={20} />
        </button>
      </div>

      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-40 md:hidden"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}
      </AnimatePresence>

      <aside
        aria-label="Staff workspace navigation"
        className={`fixed md:relative z-50 transform transition-transform duration-200 w-64 md:w-72 bg-[#0D2350] text-slate-200 flex flex-col h-full border-r border-white/10 shrink-0 ${
          isSidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        <div className="p-6 flex items-center gap-3.5 border-b border-white/10">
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

        <nav className="flex-1 px-3 space-y-1 mt-3 overflow-y-auto">
          {navItems.map((item) => (
            <SidebarBtn
              key={item.key}
              icon={item.icon}
              label={item.label}
              active={item.key === "CRM"}
              onClick={() => {
                setIsSidebarOpen(false);
                if (item.route) router.push(item.route);
              }}
            />
          ))}
        </nav>

        <div className="p-3 border-t border-white/10">
          <SidebarBtn
            icon={<LogOut size={16} />}
            label="Sign Out"
            color="text-[#FCA5A5] hover:bg-white/10"
            onClick={handleLogout}
          />
        </div>
      </aside>

      <div className="flex-1 p-3 sm:p-6 lg:p-8 h-full overflow-y-auto overflow-x-hidden min-w-0 bg-[#F7F9FC]">
        <CrmAdminManager supabase={supabase} />
      </div>
    </div>
  );
}