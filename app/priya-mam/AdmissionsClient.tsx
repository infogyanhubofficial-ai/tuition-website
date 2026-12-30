"use client";
import { classSchedules } from "@/lib/nepal-schedule";
import { deskSummary } from "@/lib/desk-notes";
import CommissionDashboard from "@/components/CommissionDashboard";
import { Modal } from "@/components/ui/learning-ui";

/**
 * app/admin/crm-leads/page.tsx
 *
 * Customer Handler Dashboard — public.crm_leads + Admissions Desk
 */

import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { createClient, saveEntry, appendAdmissionNote, setCrmShowAll, getLastCrmFullCount } from '@/lib/admissions-client';
import { deskFields } from '@/lib/admissions-fields';
import { AnimatePresence, motion } from "framer-motion";
import {
  Phone,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  MessageSquarePlus,
  Copy,
  BookOpen,
  X,
  Check,
  Loader2,
  RefreshCcw,
  AlertTriangle,
  Inbox,
  Flame,
  Clock,
  CalendarClock,
  PhoneCall,
  Users,
  CheckCircle2,
  Command,
  History,
  Sparkles,
  UserPlus,
  Lock,
  Trash,
  GraduationCap,
  Globe2,
  Building2,
  Plus,
  Edit2,
  ExternalLink,
  FileText,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Design tokens
// ---------------------------------------------------------------------------

const TOKENS_STYLE = `
  .crm-scroll-shell {
    --c-navy: #0D2350;
    --c-blue: #12326B;
    --c-blue-soft: rgba(18, 50, 107, 0.07);
    --c-blue-ring: rgba(18, 50, 107, 0.18);
    --c-accent: #F26B1D;
    --c-success: #10B981;
    --c-warning: #F59E0B;
    --c-danger: #E11D48;
    --radius-card: 12px;
    --radius-control: 8px;
    --ease: cubic-bezier(0.16, 1, 0.3, 1);
    --dur: 150ms;
  }
`;

const TX = {
  micro: "text-[11px]",
  dense: "text-[12px]",
  body: "text-[13px]",
  emph: "text-[15px]",
  title: "text-[20px]",
};

const ICON = { sm: 12, md: 16, lg: 20 };
const MOTION = { duration: 0.15, ease: [0.16, 1, 0.3, 1] as const };

// ---------------------------------------------------------------------------
// Supabase client
// ---------------------------------------------------------------------------

const supabase = createClient();

async function loadDeskRows(table: Exclude<keyof typeof deskFields, "crm_leads" | "syllabi_v2">) {
  const rows: unknown[] = [];
  for (;;) {
    const query = supabase.from(table).select(deskFields[table], { count: "exact" })
      .order(table === "course_batches_v2" ? "batch_no" : "created_at", { ascending: false });
    if (["orders_v2", "enrollments_v2", "physical_leads"].includes(table)) query.eq("deleted", false);
    const { data, error, count } = await query.range(rows.length, rows.length + 499);
    if (error) return { data: [], error };
    rows.push(...data);
    if (!data.length || rows.length >= (count ?? rows.length)) return { data: rows, error: null };
  }
}

// ---------------------------------------------------------------------------
// Types & Interfaces
// ---------------------------------------------------------------------------

type LeadStatus =
  | "new"
  | "old"
  | "contacted"
  | "follow_up"
  | "interested"
  | "not_interested"
  | "enrolled";
type PaymentStatus = "unpaid" | "advance" | "paid";
type LearningMode = "online" | "physical";
type Priority = "high" | "normal" | "low";

interface CallNote {
  id: string;
  note: string;
  created_at: string;
  created_by?: string;
}

interface SyllabusRef {
  id: number;
  name: string;
  description?: string | null;
  online_tutors?: { name: string }[] | null;
}

interface CrmLead {
  id: number;
  name: string | null;
  phone_number: string | null;
  course_id: number | null;
  lead_status: LeadStatus | null;
  payment_status: PaymentStatus | null;
  learning_mode: LearningMode | null;
  priority: Priority | null;
  call_notes: CallNote[] | null;
  last_contacted_at: string | null;
  follow_up_date: string | null;
  updated_at: string | null;
  created_at: string | null;
  interested_course_ids: number[] | null;
  syllabi_v2: SyllabusRef | null;
}

interface AdmissionOnlineCourse {
  id: string;
  title: string;
  fee: number;
  discount: number;
  is_active: boolean;
  created_at: string;
}

interface AdmissionCourseBatch {
  id: string;
  course_id: string;
  course_name: string;
  batch_no: number;
  start_datetime?: string | null;
  created_at?: string;
}

interface AdmissionPhysicalCourse {
  id: string;
  title: string;
  course_code: string | null;
  category: string;
  location: string | null;
  price: number;
  discount_price: number | null;
  batch_no: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface DeskReviewEvent {
  id: number;
  invoice: string;
  activity: "intake" | "details" | "payment";
  submitted_at: string;
  changes: Record<string, unknown>;
  resolution: Record<string, unknown> | null;
}

interface PendingReviewSummary {
  full_name?: string;
  email?: string;
  whatsapp_number?: string;
  locked_price?: number;
  reported_total: number;
  activities: ("intake" | "details" | "payment")[];
}

const SUBMIT_SUCCESS_MSG =
  "विवरण सफलतापूर्वक पठाइएको छ। Registrar बाट स्वीकृत हुन बाँकी छ।";

interface AdmissionOrder {
  id: string;
  enrollment_id?: string | null;
  leads_id?: string | null;
  locked_price: number;
  paid_amount: number;
  pending_amount: number;
  status?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at?: string | null;
}

interface AdmissionEntry {
  id: string;
  desk: "online" | "physical";
  course_id: string;
  course_code?: string | null;
  course_title: string;
  batch_no: number | null;
  full_name: string;
  phone: string;
  email: string;
  locked_price: number;
  paid_amount: number;
  pending_amount: number;
  remaining_amount: number;
  is_confirmed: boolean;
  is_cancelled?: boolean;
  order_id: string | null;
  order_status?: string | null;
  order_updated_at?: string | null;
  approval_status: "pending" | "approved" | "rejected";
  has_open_review: boolean;
  pending_changes: PendingReviewSummary | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

interface AdmissionDueItem {
  id: string;
  desk: "online" | "physical";
  courseId: string;
  courseCode?: string | null;
  courseTitle: string;
  batchNo: number | null;
  fullName: string;
  phone: string;
  email: string;
  lockedPrice: number;
  paidAmount: number;
  remainingDue: number;
  orderId: string | null;
  notes: string;
}



type SortDir = "asc" | "desc";
type QuickFilter =
  | "new"
  | "contactedToday"
  | "followupsToday"
  | "overdue"
  | "enrolledToday"
  | null;

interface DashboardStats {
  newLeads: number;
  contactedToday: number;
  followupsToday: number;
  overdue: number;
  enrolledToday: number;
  highPriority: number;
}

const PAGE_SIZE = 50;
const INITIAL_LEAD_LIMIT = 2000;
const ADMISSIONS_MAX_LATEST_BATCHES = 3;

function toTimestamp(dateStr?: string | null): number {
  if (!dateStr) return 0;
  const ts = new Date(dateStr).getTime();
  return Number.isNaN(ts) ? 0 : ts;
}

function isWithinRecentWindow(ts: number, cutoffTs: number): boolean {
  return ts >= cutoffTs;
}

// ---------------------------------------------------------------------------
// Dictionaries
// ---------------------------------------------------------------------------

interface ChipOption<T extends string> {
  value: T;
  label: string;
  dot: string;
  tone: string;
}

const STATUS_META: ChipOption<LeadStatus>[] = [
  {
    value: "new",
    label: "New",
    dot: "bg-slate-400",
    tone: "bg-slate-50 text-slate-600 ring-1 ring-inset ring-slate-200",
  },
  {
    value: "old",
    label: "Old",
    dot: "bg-slate-300",
    tone: "bg-slate-50 text-slate-400 ring-1 ring-inset ring-slate-200",
  },
  {
    value: "contacted",
    label: "Contacted",
    dot: "bg-sky-500",
    tone: "bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200",
  },
  {
    value: "follow_up",
    label: "Follow-up",
    dot: "bg-amber-500",
    tone: "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200",
  },
  {
    value: "interested",
    label: "Interested",
    dot: "bg-indigo-500",
    tone: "bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-200",
  },
  {
    value: "not_interested",
    label: "Not interested",
    dot: "bg-rose-400",
    tone: "bg-rose-50 text-rose-500 ring-1 ring-inset ring-rose-200",
  },
  {
    value: "enrolled",
    label: "Enrolled",
    dot: "bg-emerald-500",
    tone: "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200",
  },
];

const PRIORITY_META: ChipOption<Priority>[] = [
  {
    value: "high",
    label: "High",
    dot: "bg-[var(--c-danger)]",
    tone: "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200",
  },
  {
    value: "normal",
    label: "Normal",
    dot: "bg-slate-400",
    tone: "bg-slate-50 text-slate-600 ring-1 ring-inset ring-slate-200",
  },
  {
    value: "low",
    label: "Low",
    dot: "bg-slate-300",
    tone: "bg-slate-50 text-slate-400 ring-1 ring-inset ring-slate-200",
  },
];

const MODE_META: ChipOption<LearningMode>[] = [
  {
    value: "online",
    label: "Online",
    dot: "bg-sky-500",
    tone: "bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-200",
  },
  {
    value: "physical",
    label: "Physical",
    dot: "bg-violet-500",
    tone: "bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200",
  },
];

const PAYMENT_BADGE: Record<PaymentStatus, string> = {
  paid: "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200",
  advance: "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200",
  unpaid: "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200",
};

const AVATAR_PALETTE: { bg: string; text: string }[] = [
  { bg: "bg-[var(--c-blue)]/[0.08]", text: "text-[var(--c-blue)]" },
  { bg: "bg-emerald-50", text: "text-emerald-700" },
  { bg: "bg-amber-50", text: "text-amber-700" },
  { bg: "bg-rose-50", text: "text-rose-600" },
  { bg: "bg-violet-50", text: "text-violet-700" },
  { bg: "bg-sky-50", text: "text-sky-700" },
  { bg: "bg-[var(--c-accent)]/[0.10]", text: "text-[var(--c-accent)]" },
  { bg: "bg-teal-50", text: "text-teal-700" },
];

// Shared classes
const INPUT_CLS = cnBase(
  "h-8 rounded-[var(--radius-control)] border border-slate-300 bg-white px-2.5 outline-none",
  "transition-colors duration-150 placeholder:text-slate-400",
  "focus:border-[var(--c-blue)] focus:ring-2 focus:ring-[var(--c-blue-ring)]",
  "disabled:opacity-50 disabled:cursor-not-allowed"
);

const BTN_PRIMARY_CLS = cnBase(
  "inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-control)] font-medium",
  "bg-[var(--c-blue)] text-white transition-colors duration-150 hover:bg-[var(--c-navy)]",
  "disabled:opacity-40 disabled:cursor-not-allowed"
);

const BTN_GHOST_CLS = cnBase(
  "inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-control)] font-medium border border-slate-300 text-slate-600",
  "transition-colors duration-150 hover:border-slate-400 hover:bg-slate-50",
  "disabled:opacity-40 disabled:cursor-not-allowed"
);

function cnBase(...parts: string[]) {
  return parts.join(" ");
}
function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

// Date / Format Helpers
function formatRelative(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.round(hr / 24);
  if (day < 30) return `${day}d ago`;
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
  });
}

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatPhone(raw: string | null | undefined): string {
  if (!raw) return "—";
  const digits = raw.replace(/\D/g, "");
  return digits.length === 10
    ? `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`
    : raw;
}

function toDateInputValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(d.getDate()).padStart(2, "0")}`;
}

function todayInputValue(): string {
  return toDateInputValue(new Date().toISOString());
}
function startOfTodayIso(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

function getActivityCutoffIso(days: number = 15): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

function formatFollowUp(iso: string | null | undefined): {
  label: string;
  dateText: string;
  overdue: boolean;
} {
  if (!iso) return { label: "Not set", dateText: "", overdue: false };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { label: "Not set", dateText: "", overdue: false };
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
  const dateText = target.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const label =
    diffDays === 0
      ? "Today"
      : diffDays === 1
      ? "Tomorrow"
      : diffDays === -1
      ? "1 day ago"
      : diffDays > 0
      ? `In ${diffDays} days`
      : `${Math.abs(diffDays)} days ago`;
  return { label, dateText, overdue: diffDays < 0 };
}

function initials(name: string | null | undefined): string {
  if (!name || name.trim() === "") return "?";
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

function avatarTone(seed: string): { bg: string; text: string } {
  let hash = 0;
  for (let i = 0; i < seed.length; i++)
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function dayLabel(iso: string): string {
  const diffDays = Math.round(
    (new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) /
      86400000
  );
  return diffDays === 0
    ? "Today"
    : diffDays === 1
    ? "Yesterday"
    : new Date(iso).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
}

function groupNotesByDay(
  notes: CallNote[]
): { label: string; notes: CallNote[] }[] {
  const sorted = [...notes].sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  const groups: { label: string; notes: CallNote[] }[] = [];
  for (const n of sorted) {
    const label = dayLabel(n.created_at);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.notes.push(n);
    else groups.push({ label, notes: [n] });
  }
  return groups;
}

function getPageNumbers(
  current: number,
  total: number
): (number | "ellipsis")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([
    1,
    2,
    total - 1,
    total,
    current - 1,
    current,
    current + 1,
  ]);
  const sorted = [...pages]
    .filter((p) => p >= 1 && p <= total)
    .sort((a, b) => a - b);
  const result: (number | "ellipsis")[] = [];
  let prev = 0;
  for (const p of sorted) {
    if (prev && p - prev > 1) result.push("ellipsis");
    result.push(p);
    prev = p;
  }
  return result;
}

function multiSelectLabel(
  selectedIds: number[],
  courses: SyllabusRef[],
  placeholder: string
): string {
  if (selectedIds.length === 0) return placeholder;
  const names = selectedIds
    .map((id) => courses.find((c) => c.id === id)?.name)
    .filter(Boolean);
  if (names.length === 0) return placeholder;
  return names.length === 1
    ? names[0]!
    : `${names[0]} +${names.length - 1} more`;
}

// ---------------------------------------------------------------------------
// Shared UI Components
// ---------------------------------------------------------------------------

function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);
  useEffect(() => {
    const start = prevRef.current;
    if (start === value) return;
    const startTime = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / 500);
      setDisplay(Math.round(start + (value - start) * (1 - Math.pow(1 - t, 3))));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    prevRef.current = value;
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{display.toLocaleString()}</>;
}

function KpiCard({
  label,
  value,
  icon,
  accent,
  onClick,
  active,
}: {
  label: string;
  value: number | string;
  icon: React.ReactNode;
  accent: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      onClick={onClick}
      title={onClick ? `View ${label.toLowerCase()}` : undefined}
      className={cn(
        "group flex items-center gap-3 rounded-[var(--radius-card)] border px-3.5 py-2.5 text-left transition-all duration-150",
        onClick &&
          "cursor-pointer hover:-translate-y-0.5 hover:border-white/20 hover:bg-white/[0.07]",
        active
          ? "border-white/30 bg-white/[0.09] shadow-[0_8px_20px_-8px_rgba(0,0,0,0.5)]"
          : "border-white/10 bg-white/[0.04]"
      )}
    >
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] transition-transform duration-150 group-hover:scale-110"
        style={{
          background: `linear-gradient(135deg, ${accent}33, ${accent}14)`,
          color: accent,
        }}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className={cn(TX.emph, "font-mono font-semibold leading-none text-white")}>
          {typeof value === "number" ? <AnimatedNumber value={value} /> : value}
        </p>
        <p className={cn(TX.micro, "mt-1 truncate uppercase tracking-wide text-slate-300")}>
          {label}
        </p>
      </div>
    </Tag>
  );
}

function AdmissionNotes({ notes }: { notes: string }) {
  return <div className="min-w-44 whitespace-pre-wrap break-words text-xs leading-5 text-slate-600">{deskSummary(notes) || "No notes yet"}</div>;
}

function CourseMultiSelect({
  courses,
  activeCourseIds,
  selected,
  onChange,
  placeholder,
  addNewToFront = false,
  disabled = false,
}: {
  courses: SyllabusRef[];
  activeCourseIds?: Set<number>;
  selected: number[];
  onChange: (ids: number[]) => void;
  placeholder: string;
  addNewToFront?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [showOthers, setShowOthers] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const syncPos = () => {
      const rect = ref.current?.getBoundingClientRect();
      if (!rect) return;
      const menuWidth = Math.min(288, window.innerWidth - 24);
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - menuWidth - 12));
      const spaceBelow = window.innerHeight - rect.bottom;
      const top = Math.max(8, Math.min(window.innerHeight - 300, spaceBelow < 288 && rect.top > 300 ? rect.top - 294 : rect.bottom + 6));
      setMenuPos({ top, left, width: menuWidth });
    };
    syncPos();
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        ref.current &&
        !ref.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
        setShowOthers(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setShowOthers(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", syncPos, true);
    window.addEventListener("resize", syncPos);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", syncPos, true);
      window.removeEventListener("resize", syncPos);
    };
  }, [open]);
  const placed = open && menuPos !== null;
  useEffect(() => {
    const panel = menuRef.current;
    if (!placed || !panel) return;
    panel.showPopover?.();
    panel.querySelector("button")?.focus({ preventScroll: true });
    return () => panel.hidePopover?.();
  }, [placed]);

  const toggle = (id: number) => {
    onChange(
      selected.includes(id)
        ? selected.filter((s) => s !== id)
        : addNewToFront
        ? [id, ...selected]
        : [...selected, id]
    );
  };
  const hasActiveFilter = activeCourseIds !== undefined;
  const primaryCourses = hasActiveFilter
    ? courses.filter((c) => activeCourseIds.has(c.id))
    : courses;
  const otherCourses = hasActiveFilter
    ? courses.filter((c) => !activeCourseIds.has(c.id))
    : [];
  const otherSelectedCount = otherCourses.filter((c) =>
    selected.includes(c.id)
  ).length;
  const primarySelectedCount = primaryCourses.filter((c) =>
    selected.includes(c.id)
  ).length;
  const renderCourseRow = (c: SyllabusRef) => {
    const active = selected.includes(c.id);
    return (
      <button
        key={c.id}
        type="button"
        aria-pressed={active}
        disabled={disabled}
        onClick={() => toggle(c.id)}
        className={cn(
          "flex w-full min-h-[38px] items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-slate-50",
          TX.body,
          "text-slate-700"
        )}
      >
        <span
          className={cn(
            "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
            active
              ? "border-[var(--c-blue)] bg-[var(--c-blue)]"
              : "border-slate-300"
          )}
        >
          {active && (
            <Check size={11} className="text-white" strokeWidth={3} />
          )}
        </span>
        <span className="truncate">{c.name}</span>
      </button>
    );
  };
  return (
    <div className="relative w-full" ref={ref}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => {
          setOpen((prev) => {
            if (prev) setShowOthers(false);
            return !prev;
          });
        }}
        className={cn(
          "flex min-h-[38px] w-full items-center gap-2 rounded-[var(--radius-control)] border px-2.5 bg-white transition-colors duration-150",
          TX.dense,
          "font-medium",
          selected.length > 0
            ? "border-[var(--c-blue)] text-[var(--c-blue)] bg-[var(--c-blue-soft)]"
            : "border-slate-300 text-slate-600 hover:border-slate-400"
        )}
      >
        <span className="truncate">
          {multiSelectLabel(selected, courses, placeholder)}
        </span>
        {selected.length > 0 && (
          <span className="shrink-0 rounded bg-[var(--c-blue)] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
            {selected.length}
          </span>
        )}
        <ChevronDown
          size={ICON.sm}
          className={cn(
            "ml-auto shrink-0 transition-transform duration-150",
            open && "rotate-180"
          )}
        />
      </button>
      {open &&
        menuPos &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            popover="manual"
            style={{
              inset: "auto", margin: 0, maxHeight: "min(288px, 95dvh)",
              position: "fixed",
              top: menuPos.top,
              left: menuPos.left,
              width: menuPos.width,
              zIndex: 80,
            }}
            className="max-h-72 overflow-y-auto rounded-[var(--radius-control,10px)] border border-slate-200 bg-white p-1.5 shadow-lg"
          >
            {!addNewToFront && (
              <button type="button" aria-pressed={!selected.length}
                className="w-full rounded px-2 py-2 text-left text-sm font-semibold text-[#12326B] hover:bg-blue-50"
                onClick={() => { onChange([]); setOpen(false); }}>All Courses</button>
            )}
            {selected.length > 0 && (
              <p className="px-2 py-1 text-[11px] font-semibold text-[#12326B] bg-[#EEF4FD] rounded mb-1">
                Selected: {selected.length} total
                {otherSelectedCount > 0
                  ? ` (${primarySelectedCount} Active · ${otherSelectedCount} in Others)`
                  : ""}
              </p>
            )}
            {courses.length === 0 && (
              <p className={cn(TX.body, "px-2 py-3 text-center text-slate-500")}>
                No courses found
              </p>
            )}
            {primaryCourses.map(renderCourseRow)}
            {otherCourses.length > 0 && (
              <div className="mt-1 border-t border-slate-100 pt-1">
                <button
                  type="button"
                  aria-expanded={showOthers}
                  onClick={() => setShowOthers((v) => !v)}
                  className={cn(
                    "flex w-full min-h-[38px] items-center justify-between rounded px-2 py-1.5 text-left font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900",
                    TX.dense
                  )}
                >
                  <span>
                    Others ({otherCourses.length})
                    {otherSelectedCount > 0 && (
                      <span className="ml-1.5 rounded bg-[#FFF4EB] border border-[#F5C29B] px-1.5 py-0.5 text-[10px] font-bold text-[#B44209]">
                        {otherSelectedCount} selected
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    size={ICON.sm}
                    className={cn(
                      "transition-transform duration-150",
                      showOthers && "rotate-180"
                    )}
                  />
                </button>
                {showOthers && (
                  <div className="mt-0.5 space-y-0.5">
                    {otherCourses.map(renderCourseRow)}
                  </div>
                )}
              </div>
            )}
            {selected.length > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className={cn(
                  TX.dense,
                  "mt-1 w-full rounded px-2 py-1.5 text-left font-medium text-slate-400 hover:bg-slate-50 hover:text-slate-600"
                )}
              >
                Clear selection
              </button>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}

function PillSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | "all";
  options: { value: T; label: string }[];
  onChange: (v: T | "all") => void;
}) {
  return (
    <div className="relative">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T | "all")}
        className={cn(
          "h-9 cursor-pointer appearance-none rounded-[var(--radius-control)] border bg-white pl-3 pr-8 outline-none transition-colors duration-150",
          TX.body,
          "font-medium",
          value !== "all"
            ? "border-[var(--c-blue)] bg-[var(--c-blue-soft)] text-[var(--c-blue)]"
            : "border-slate-300 text-slate-600 hover:border-slate-400"
        )}
      >
        <option value="all">{label}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown
        size={ICON.sm}
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
      />
    </div>
  );
}

function ChipSelect<T extends string>({ label, value, options, onChange, disabled }: {
  label: string;
  value: T;
  options: ChipOption<T>[];
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <select aria-label={label} value={value} disabled={disabled}
      onChange={event => onChange(event.target.value as T)}
      className={cn("h-9 w-full min-w-0 rounded-[var(--radius-control)] px-1 font-medium focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50",
        TX.dense, options.find(o => o.value === value)?.tone)}>
      {options.map(o => <option className="bg-white text-slate-900" key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

function CoursesModal({
  courses,
  onClose,
}: {
  courses: SyllabusRef[];
  onClose: () => void;
}) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={MOTION}
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-[var(--radius-card)] bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
          <div className="flex items-center gap-2">
            <BookOpen size={ICON.lg} className="text-violet-500" />
            <h2 className={cn(TX.emph, "font-semibold text-slate-800")}>
              Available Courses
            </h2>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] text-slate-400 hover:bg-slate-200"
          >
            <X size={ICON.md} />
          </button>
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto bg-slate-50/50 p-4">
          {courses.map((c) => (
            <div
              key={c.id}
              className="overflow-hidden rounded-[var(--radius-control)] border border-slate-200 bg-white"
            >
              <button
                onClick={() => setExpandedId(expandedId === c.id ? null : c.id)}
                className="flex w-full items-center justify-between px-4 py-3.5 text-left hover:bg-slate-50/80"
              >
                <span className={cn(TX.body, "font-medium text-slate-800")}>
                  {c.name}
                </span>
                <ChevronDown
                  size={ICON.md}
                  className={cn(
                    "text-slate-400",
                    expandedId === c.id && "rotate-180"
                  )}
                />
              </button>
              <AnimatePresence>
                {expandedId === c.id && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                  >
                    <div
                      className={cn(
                        "border-t border-slate-100 bg-slate-50 px-4 py-4 leading-relaxed text-slate-600",
                        TX.body
                      )}
                    >
                      <p className="whitespace-pre-wrap">
                        {c.description ||
                          "No description available for this course."}
                      </p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
          {courses.length === 0 && (
            <p className={cn(TX.body, "py-10 text-center text-slate-400")}>
              No courses available.
            </p>
          )}
        </div>
      </motion.div>
    </div>
  );
}

function LeadDrawer({
  lead,
  onClose,
  onAddNote,
}: {
  lead: CrmLead;
  onClose: () => void;
  onAddNote: (leadId: number, note: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const groups = groupNotesByDay(lead.call_notes ?? []);
  const tone = avatarTone(String(lead.id));

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={MOTION}
        onClick={onClose}
        className="fixed inset-0 z-40 bg-slate-900/30 backdrop-blur-[1px]"
      />
      <motion.aside
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", stiffness: 320, damping: 32 }}
        className="fixed right-0 top-0 z-50 flex h-screen w-full max-w-[440px] flex-col border-l border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-slate-200 bg-[var(--c-navy)] px-5 py-4">
          <span
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-mono font-semibold",
              TX.body,
              tone.bg,
              tone.text
            )}
          >
            {initials(lead.name)}
          </span>
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                TX.emph,
                "truncate font-mono font-semibold text-white"
              )}
            >
              {formatPhone(lead.phone_number)}
            </p>
            <p className={cn(TX.dense, "truncate text-slate-300")}>
              {lead.name ?? "Unnamed lead"}
            </p>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-white/70 hover:bg-white/10 hover:text-white"
          >
            <X size={ICON.md} />
          </button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <p
            className={cn(
              TX.micro,
              "mb-3 flex items-center gap-1.5 font-mono uppercase tracking-wider text-slate-400"
            )}
          >
            <History size={ICON.sm} /> Timeline · {(lead.call_notes ?? []).length}{" "}
            entries
          </p>
          <div className="space-y-4">
            {groups.map((g) => (
              <div key={g.label}>
                <p
                  className={cn(
                    TX.micro,
                    "mb-1.5 font-semibold uppercase tracking-wide text-slate-400"
                  )}
                >
                  {g.label}
                </p>
                <div className="space-y-1.5">
                  {g.notes.map((n) => (
                    <div
                      key={n.id}
                      className="relative rounded-[var(--radius-control)] bg-slate-50 px-3 py-2 pl-4"
                    >
                      <span className="absolute left-0 top-0 h-full w-[3px] rounded-l-[var(--radius-control)] bg-[var(--c-blue)]/20" />
                      <p className={cn(TX.body, "leading-snug text-slate-700")}>
                        {n.note}
                      </p>
                      <p
                        className={cn(
                          TX.micro,
                          "mt-1 font-mono text-slate-400"
                        )}
                      >
                        {formatTimestamp(n.created_at)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-4">
          <p
            className={cn(
              TX.micro,
              "mb-2 font-mono uppercase tracking-wider text-slate-400"
            )}
          >
            Add entry
          </p>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="What happened on the call…"
            rows={2}
            className={cn(
              INPUT_CLS,
              TX.body,
              "w-full h-auto resize-none py-2 text-slate-700"
            )}
          />
          <button
            onClick={async () => {
              if (!draft.trim()) return;
              setSaving(true);
              if (await onAddNote(lead.id, draft.trim())) setDraft("");
              else window.alert("Could not save. Your draft has been kept.");
              setSaving(false);
            }}
            disabled={!draft.trim() || saving}
            className={cn(BTN_PRIMARY_CLS, TX.body, "mt-2 h-8 w-full")}
          >
            {saving ? (
              <Loader2 size={ICON.sm} className="animate-spin" />
            ) : (
              <MessageSquarePlus size={ICON.sm} />
            )}{" "}
            Log note
          </button>
        </div>
      </motion.aside>
    </>
  );
}

function SkeletonRow() {
  return (
    <tr className="border-b border-slate-100">
      <td className="px-2 py-3">
        <div className="h-3 w-5 animate-pulse rounded bg-slate-100" />
      </td>
      <td className="px-2 py-3">
        <div className="space-y-1.5">
          <div className="h-3 w-28 animate-pulse rounded bg-slate-100" />
          <div className="h-2.5 w-16 animate-pulse rounded bg-slate-100" />
        </div>
      </td>
      <td className="px-2 py-3">
        <div className="h-3 w-full animate-pulse rounded bg-slate-100" />
      </td>
      <td className="px-2 py-3">
        <div className="h-3 w-full animate-pulse rounded bg-slate-100" />
      </td>
      <td className="px-2 py-3">
        <div className="h-3 w-full animate-pulse rounded bg-slate-100" />
      </td>
      <td className="px-2 py-3">
        <div className="h-3 w-full animate-pulse rounded bg-slate-100" />
      </td>
      <td className="px-2 py-3">
        <div className="h-3 w-full animate-pulse rounded bg-slate-100" />
      </td>
      <td className="px-2 py-3">
        <div className="h-3 w-full animate-pulse rounded bg-slate-100" />
      </td>
      <td className="px-2 py-3">
        <div className="h-3 w-full animate-pulse rounded bg-slate-100" />
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Admissions Due Summary Banner & Breakdown Modal (Registrar Pattern)
// ---------------------------------------------------------------------------

function AdmissionDueBanner({
  amount,
  desk,
  scopeLabel,
  onClick,
}: {
  amount: number;
  desk: "online" | "physical";
  scopeLabel: string;
  onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-rose-200 bg-rose-50/90 px-5 py-3.5 transition-all",
        onClick && "cursor-pointer hover:border-rose-400 hover:shadow-sm"
      )}
    >
      <div>
        <div className="flex items-center gap-2">
          <p
            className={cn(
              TX.micro,
              "font-mono font-bold uppercase tracking-wider text-rose-700"
            )}
          >
            Total Pending (Confirmed, Due)
          </p>
          <span
            className={cn(
              TX.micro,
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold uppercase tracking-wide ring-1 ring-inset",
              desk === "online"
                ? "bg-sky-100/80 text-sky-800 ring-sky-300"
                : "bg-orange-100/80 text-orange-800 ring-orange-300"
            )}
          >
            {desk === "online" ? (
              <>
                <Globe2 size={9} /> Online
              </>
            ) : (
              <>
                <Building2 size={9} /> Physical
              </>
            )}
          </span>
          {onClick && (
            <span
              className={cn(
                TX.micro,
                "rounded-full border border-rose-200 bg-white px-2 py-0.5 font-semibold text-rose-700"
              )}
            >
              Click to audit
            </span>
          )}
        </div>
        <p className={cn(TX.dense, "mt-0.5 text-slate-600")}>{scopeLabel}</p>
      </div>
      <p className="font-mono text-xl font-bold text-rose-700">
        Rs. {amount.toLocaleString()}
      </p>
    </div>
  );
}

function AdmissionDueAuditModal({
  title,
  desk,
  records,
  onClose,
  onJumpToBatch,
}: {
  title: string;
  desk: "online" | "physical";
  records: AdmissionDueItem[];
  onClose: () => void;
  onJumpToBatch: (courseId: string, batchKey: number | "unassigned") => void;
}) {
  const totalDue = records.reduce((s, r) => s + r.remainingDue, 0);

  const groupedByCourse = useMemo(() => {
    const courseMap = new Map<
      string,
      {
        courseId: string;
        courseTitle: string;
        subtotal: number;
        batches: Map<string, { batchNo: number | null; items: AdmissionDueItem[] }>;
      }
    >();

    records.forEach((rec) => {
      if (!courseMap.has(rec.courseId)) {
        courseMap.set(rec.courseId, {
          courseId: rec.courseId,
          courseTitle: rec.courseTitle,
          subtotal: 0,
          batches: new Map(),
        });
      }
      const cGroup = courseMap.get(rec.courseId)!;
      cGroup.subtotal += rec.remainingDue;

      const bKey = rec.batchNo !== null ? String(rec.batchNo) : "unassigned";
      if (!cGroup.batches.has(bKey)) {
        cGroup.batches.set(bKey, { batchNo: rec.batchNo, items: [] });
      }
      cGroup.batches.get(bKey)!.items.push(rec);
    });

    return Array.from(courseMap.values())
      .sort((a, b) => b.subtotal - a.subtotal)
      .map((c) => ({
        ...c,
        batchList: Array.from(c.batches.values()).sort((a, b) => {
          if (a.batchNo === null) return 1;
          if (b.batchNo === null) return -1;
          return b.batchNo - a.batchNo;
        }),
      }));
  }, [records]);

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={MOTION}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-[var(--radius-card)] border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-[var(--c-navy)] px-5 py-4 text-white">
          <div>
            <div className="flex items-center gap-2">
              <p
                className={cn(
                  TX.micro,
                  "font-mono uppercase tracking-wider text-rose-300"
                )}
              >
                Pending Balance Audit
              </p>
              <span
                className={cn(
                  TX.micro,
                  "rounded px-2 py-0.5 font-mono font-semibold uppercase",
                  desk === "online"
                    ? "bg-sky-500/20 text-sky-300"
                    : "bg-orange-500/25 text-orange-300"
                )}
              >
                {desk}
              </span>
            </div>
            <h3 className={cn(TX.emph, "mt-0.5 font-semibold")}>{title}</h3>
            <p className={cn(TX.micro, "text-slate-300")}>
              Total Confirmed Due:{" "}
              <span className="font-mono font-bold text-rose-300">
                Rs. {totalDue.toLocaleString()}
              </span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded p-1.5 text-white/70 hover:bg-white/10 hover:text-white"
          >
            <X size={ICON.md} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto bg-slate-50 p-5">
          {groupedByCourse.length === 0 ? (
            <div className="rounded-[var(--radius-card)] border border-slate-200 bg-white p-10 text-center text-slate-500">
              <p className={TX.body}>No pending confirmed balances found.</p>
            </div>
          ) : (
            groupedByCourse.map((courseGroup) => (
              <div
                key={courseGroup.courseId}
                className="overflow-hidden rounded-[var(--radius-card)] border border-slate-200 bg-white shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <h4 className={cn(TX.body, "font-semibold text-slate-800")}>
                    {courseGroup.courseTitle}
                  </h4>
                  <span
                    className={cn(
                      TX.dense,
                      "rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 font-mono font-bold text-rose-700"
                    )}
                  >
                    Subtotal: Rs. {courseGroup.subtotal.toLocaleString()}
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {courseGroup.batchList.map((batchGroup) => {
                    const batchKey =
                      batchGroup.batchNo !== null
                        ? batchGroup.batchNo
                        : "unassigned";
                    const batchDue = batchGroup.items.reduce(
                      (s, i) => s + i.remainingDue,
                      0
                    );
                    return (
                      <div key={String(batchKey)} className="space-y-2.5 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                TX.micro,
                                "rounded px-2.5 py-1 font-bold uppercase text-white",
                                desk === "online"
                                  ? "bg-[var(--c-blue)]"
                                  : "bg-[var(--c-accent)]"
                              )}
                            >
                              {batchGroup.batchNo !== null
                                ? `Batch ${batchGroup.batchNo}`
                                : "Unassigned"}
                            </span>
                            <span
                              className={cn(
                                TX.dense,
                                "font-mono font-semibold text-rose-700"
                              )}
                            >
                              Rs. {batchDue.toLocaleString()} due
                            </span>
                          </div>
                          <button
                            onClick={() => {
                              onJumpToBatch(courseGroup.courseId, batchKey);
                              onClose();
                            }}
                            className={cn(BTN_GHOST_CLS, TX.dense, "h-7 px-2.5")}
                          >
                            Open Batch <ExternalLink size={11} />
                          </button>
                        </div>

                        <div className="overflow-x-auto rounded-[var(--radius-control)] border border-slate-200">
                          <table className="w-full border-collapse text-left">
                            <thead>
                              <tr
                                className={cn(
                                  TX.micro,
                                  "border-b border-slate-200 bg-slate-50 font-semibold uppercase text-slate-500"
                                )}
                              >
                                <th className="px-3 py-2">Student</th>
                                <th className="px-3 py-2">Contact</th>
                                <th className="px-3 py-2 text-right">Locked</th>
                                <th className="px-3 py-2 text-right">Paid</th>
                                <th className="px-3 py-2 text-right">Due</th>
                                <th className="px-3 py-2">Notes</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {batchGroup.items.map((item) => (
                                <tr key={item.id} className="hover:bg-slate-50">
                                  <td
                                    className={cn(
                                      TX.dense,
                                      "px-3 py-2 align-top font-semibold text-slate-800"
                                    )}
                                  >
                                    {item.fullName}
                                  </td>
                                  <td className="px-3 py-2 align-top">
                                    <p
                                      className={cn(
                                        TX.dense,
                                        "font-mono text-slate-700"
                                      )}
                                    >
                                      {formatPhone(item.phone)}
                                    </p>
                                    {item.email && item.email !== "N/A" && (
                                      <p className={cn(TX.micro, "text-slate-400")}>
                                        {item.email}
                                      </p>
                                    )}
                                  </td>
                                  <td
                                    className={cn(
                                      TX.dense,
                                      "px-3 py-2 align-top text-right font-mono text-slate-600"
                                    )}
                                  >
                                    Rs. {item.lockedPrice.toLocaleString()}
                                  </td>
                                  <td
                                    className={cn(
                                      TX.dense,
                                      "px-3 py-2 align-top text-right font-mono font-semibold text-emerald-700"
                                    )}
                                  >
                                    Rs. {item.paidAmount.toLocaleString()}
                                  </td>
                                  <td
                                    className={cn(
                                      TX.dense,
                                      "px-3 py-2 align-top text-right font-mono font-bold text-rose-700"
                                    )}
                                  >
                                    Rs. {item.remainingDue.toLocaleString()}
                                  </td>
                                  <td className="px-3 py-2 align-top">
                                    <AdmissionNotes notes={item.notes} />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </motion.div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Admissions View Component (Mirrors Registrar Bookings Logic + Priya Mam Rules)
// ---------------------------------------------------------------------------

function AdmissionsView({
  desk,
  onSwitchDesk,
  onBackToCrm,
  onAfterAdmissionMutation,
}: {
  desk: "online" | "physical";
  onSwitchDesk: (nextDesk: "online" | "physical") => void;
  onBackToCrm: () => void;
  onAfterAdmissionMutation: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [showAllTime, setShowAllTime] = useState(false);
  const [showDueModal, setShowDueModal] = useState(false);

  const [onlineCourses, setOnlineCourses] = useState<AdmissionOnlineCourse[]>([]);
  const [courseBatches, setCourseBatches] = useState<AdmissionCourseBatch[]>([]);
  const [physicalCourses, setPhysicalCourses] = useState<AdmissionPhysicalCourse[]>([]);
  const [onlineEntries, setOnlineEntries] = useState<AdmissionEntry[]>([]);
  const [physicalEntries, setPhysicalEntries] = useState<AdmissionEntry[]>([]);

  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [selectedBatch, setSelectedBatch] = useState<number | "unassigned" | null>(
    null
  );
  const [searchQuery, setSearchQuery] = useState("");

  // Add Admission Note Modal (append-only, attributed to Priya Mam)
  const [noteEntry, setNoteEntry] = useState<AdmissionEntry | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const noteRequestKey = useRef<string>("");

  const openNoteModal = (entry: AdmissionEntry) => {
    noteRequestKey.current = crypto.randomUUID();
    setNoteEntry(entry);
    setNoteDraft("");
    setNoteError(null);
  };

  const handleAppendAdmissionNote = async () => {
    if (!noteEntry || savingNote) return;
    const trimmed = noteDraft.trim();
    if (!trimmed) {
      setNoteError("Please enter a note before saving.");
      return;
    }
    if (trimmed.length > 1500) {
      setNoteError("Note must be 1,500 characters or fewer.");
      return;
    }
    setSavingNote(true);
    setNoteError(null);
    try {
      const result = await appendAdmissionNote({
        kind: noteEntry.desk,
        admission: noteEntry.id,
        target: noteEntry.order_id,
        note: trimmed,
        request_id: noteRequestKey.current || crypto.randomUUID(),
      });
      const updatedNotes = result.notes;
      const patchList = (list: AdmissionEntry[]) =>
        list.map((row) =>
          row.id === noteEntry.id ? { ...row, notes: updatedNotes } : row
        );
      if (noteEntry.desk === "online") setOnlineEntries(patchList);
      else setPhysicalEntries(patchList);
      setNoteDraft("");
      setNoteEntry(null);
      noteRequestKey.current = "";
    } catch (err: unknown) {
      setNoteError(err instanceof Error ? err.message : "Could not save note.");
    } finally {
      setSavingNote(false);
    }
  };

  // Update Details Modal (audit-only note append)
  const [updatingEntry, setUpdatingEntry] = useState<AdmissionEntry | null>(null);
  const [updName, setUpdName] = useState("");
  const [updEmail, setUpdEmail] = useState("");
  const [updPhone, setUpdPhone] = useState("");
  const [updLocked, setUpdLocked] = useState<number | string>(0);
  const [savingUpdate, setSavingUpdate] = useState(false);

  // Add Entry Modal
  const [addingEntry, setAddingEntry] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newLocked, setNewLocked] = useState<number>(0);
  const [newPaid, setNewPaid] = useState<number>(0);
  const [savingAdd, setSavingAdd] = useState(false);

  const [showOtherCourses, setShowOtherCourses] = useState(false);

  const fetchAdmissionData = useCallback(async () => {
    setLoading(true);
    setFetchError(null);

    const [ocRes, cbRes, enrRes, ordRes, pcRes, plRes, revRes] = await Promise.all([
      loadDeskRows("online_courses_v2"),
      loadDeskRows("course_batches_v2"),
      loadDeskRows("enrollments_v2"),
      loadDeskRows("orders_v2"),
      loadDeskRows("physicalcourses"),
      loadDeskRows("physical_leads"),
      fetch("/api/admissions/review-events", { cache: "no-store" })
        .then(async (r) => (r.ok ? ((await r.json())?.events as DeskReviewEvent[]) ?? [] : []))
        .catch(() => [] as DeskReviewEvent[]),
    ]);

    const eventsByInvoice = new Map<string, DeskReviewEvent[]>();
    for (const ev of revRes) {
      const list = eventsByInvoice.get(ev.invoice) ?? [];
      list.push(ev);
      eventsByInvoice.set(ev.invoice, list);
    }

    const deriveReviewState = (
      order: AdmissionOrder | undefined,
      isConfirmed: boolean
    ): {
      approval_status: "pending" | "approved" | "rejected";
      has_open_review: boolean;
      pending_changes: PendingReviewSummary | null;
    } => {
      const evs = order ? eventsByInvoice.get(order.id) ?? [] : [];
      const open = evs.filter((ev) => ev.resolution == null);
      const pendingAmt = order?.pending_amount ?? 0;
      const hasOpen = open.length > 0 || pendingAmt > 0;

      let pendingChanges: PendingReviewSummary | null = null;
      if (open.length > 0) {
        const summary: PendingReviewSummary = {
          reported_total: 0,
          activities: [],
        };
        for (const ev of open) {
          if (!summary.activities.includes(ev.activity)) {
            summary.activities.push(ev.activity);
          }
          const ch = ev.changes || {};
          if (typeof ch.full_name === "string" && ch.full_name.trim()) {
            summary.full_name = ch.full_name.trim();
          } else if (typeof ch.name === "string" && ch.name.trim()) {
            summary.full_name = ch.name.trim();
          }
          if (typeof ch.email === "string" && ch.email.trim()) {
            summary.email = ch.email.trim();
          }
          if (typeof ch.whatsapp_number === "string" && ch.whatsapp_number.trim()) {
            summary.whatsapp_number = ch.whatsapp_number.trim();
          } else if (typeof ch.phone === "string" && ch.phone.trim()) {
            summary.whatsapp_number = ch.phone.trim();
          }
          if (typeof ch.locked_price === "number" && Number.isFinite(ch.locked_price)) {
            summary.locked_price = ch.locked_price;
          } else if (typeof ch.fee === "number" && Number.isFinite(ch.fee)) {
            summary.locked_price = ch.fee;
          }
          if (typeof ch.reported === "number" && Number.isFinite(ch.reported)) {
            summary.reported_total = Math.round((summary.reported_total + ch.reported) * 100) / 100;
          }
        }
        pendingChanges = summary;
      }

      if (hasOpen) {
        return { approval_status: "pending", has_open_review: true, pending_changes: pendingChanges };
      }
      const resolved = evs.filter((ev) => ev.resolution != null);
      const lastResolved = resolved[resolved.length - 1];
      const wasDeclined = lastResolved?.resolution?.details_accepted === false;
      if (order?.status === "rejected" || (wasDeclined && !isConfirmed)) {
        return { approval_status: "rejected", has_open_review: false, pending_changes: null };
      }
      return { approval_status: "approved", has_open_review: false, pending_changes: null };
    };

    const firstErr =
      ocRes.error ||
      cbRes.error ||
      enrRes.error ||
      ordRes.error ||
      pcRes.error ||
      plRes.error;
    if (firstErr) {
      setFetchError(firstErr.message);
    }

    const normOnlineCourses: AdmissionOnlineCourse[] = (ocRes.data || []).map(
      (c: any) => ({
        id: c.syllabus_id?.toString() || String(c.id),
        title: c.name || c.title || "Untitled Course",
        fee: Number(c.fee ?? 0),
        discount: Number(c.discount ?? 0),
        is_active: Boolean(c.is_active),
        created_at: c.created_at,
      })
    );

    const normBatches: AdmissionCourseBatch[] = (cbRes.data || []).map(
      (b: any) => ({
        id: String(b.id),
        course_id: b.syllabus_id?.toString() || String(b.course_id || ""),
        course_name: b.course_name || "",
        batch_no: Number(b.batch_no),
        start_datetime: b.start_datetime ?? null,
        created_at: b.created_at,
      })
    );

    const normPhysCourses: AdmissionPhysicalCourse[] = (pcRes.data || []).map(
      (c: any) => ({
        id: String(c.id),
        title: c.title || "Untitled Physical Course",
        course_code: c.course_code ?? null,
        category: c.category || "Professional Training",
        location: c.location ?? null,
        price: Number(c.price ?? 0),
        discount_price:
          c.discount_price !== null && c.discount_price !== undefined
            ? Number(c.discount_price)
            : null,
        batch_no:
          c.batch_no !== null && c.batch_no !== undefined
            ? Number(c.batch_no)
            : null,
        is_active: Boolean(c.is_active),
        created_at: c.created_at,
        updated_at: c.updated_at || c.created_at,
      })
    );

    const orders: AdmissionOrder[] = (ordRes.data || []).map((o: any) => ({
      id: String(o.id),
      enrollment_id: o.enrollment_id ? String(o.enrollment_id) : null,
      leads_id: o.leads_id ? String(o.leads_id) : null,
      locked_price: Number(o.locked_price ?? 0),
      paid_amount: Number(o.paid_amount ?? 0),
      pending_amount: Number(o.pending_amount ?? 0),
      status: o.status ?? null,
      notes: o.notes ?? "",
      created_at: o.created_at,
      updated_at: o.updated_at || o.created_at,
    }));

    // Mirrors useOrdersAndEnrollments in Registrar page
    const normOnlineEntries: AdmissionEntry[] = (enrRes.data || []).map(
      (e: any) => {
        const linkedOrder = orders.find(
          (o) => o.enrollment_id === String(e.id)
        );
        const locked = linkedOrder ? Number(linkedOrder.locked_price) : 0;
        const paid = linkedOrder ? Number(linkedOrder.paid_amount) : 0;
        const courseId =
          e.course_batches_v2?.syllabus_id?.toString() ||
          String(e.course_id || "");
        const courseObj = normOnlineCourses.find((c) => c.id === courseId);
        const isConf = Boolean(
          e.is_confirmed !== undefined ? e.is_confirmed : e.confirmed
        );
        const revState = deriveReviewState(linkedOrder, isConf);

        return {
          id: String(e.id),
          desk: "online" as const,
          course_id: courseId,
          course_title:
            courseObj?.title || e.course_name || `Course #${courseId}`,
          batch_no:
            e.course_batches_v2?.batch_no !== null &&
            e.course_batches_v2?.batch_no !== undefined
              ? Number(e.course_batches_v2.batch_no)
              : e.batch_no !== null && e.batch_no !== undefined
              ? Number(e.batch_no)
              : null,
          full_name: e.full_name || "N/A",
          phone: e.whatsapp_number || "N/A",
          email: e.email || "N/A",
          locked_price: locked,
          paid_amount: paid,
          pending_amount: linkedOrder?.pending_amount ?? 0,
          remaining_amount: Math.max(0, locked - paid),
          is_confirmed: isConf,
          order_id: linkedOrder ? linkedOrder.id : null,
          order_status: linkedOrder?.status ?? null,
          order_updated_at: linkedOrder
            ? linkedOrder.updated_at || linkedOrder.created_at
            : null,
          approval_status: revState.approval_status,
          has_open_review: revState.has_open_review,
          pending_changes: revState.pending_changes,
          notes: linkedOrder ? linkedOrder.notes : e.remarks ?? "",
          created_at: e.created_at,
          updated_at: e.updated_at || e.created_at,
        };
      }
    );

    // Mirrors PhysicalLeadsView leadsWithOrders in Registrar page
    const physicalOrders = orders.filter((o) => !!o.leads_id);
    const normPhysicalEntries: AdmissionEntry[] = (plRes.data || []).map(
      (l: any) => {
        const matches = physicalOrders.filter(
          (o) => o.leads_id === String(l.id)
        );
        const newest =
          matches.length > 0
            ? matches.reduce((a, b) =>
                new Date(a.created_at) > new Date(b.created_at) ? a : b
              )
            : undefined;
        const locked = newest ? Number(newest.locked_price ?? 0) : 0;
        const paid = newest ? Number(newest.paid_amount ?? 0) : 0;
        const matchedCourse = normPhysCourses.find(
          (c) =>
            c.id === String(l.course_id) ||
            (l.course_code && c.course_code === l.course_code)
        );

        const isConf = Boolean(l.is_confirmed);
        const revState = deriveReviewState(newest, isConf);

        return {
          id: String(l.id),
          desk: "physical" as const,
          course_id: matchedCourse?.id || String(l.course_id || ""),
          course_code: l.course_code ?? null,
          course_title:
            matchedCourse?.title || l.course_title || "Physical Course",
          batch_no:
            l.batch_no !== null && l.batch_no !== undefined
              ? Number(l.batch_no)
              : null,
          full_name: l.full_name || "N/A",
          phone: l.phone || "N/A",
          email: l.email || "N/A",
          locked_price: locked,
          paid_amount: paid,
          remaining_amount: Math.max(0, locked - paid),
          is_confirmed: isConf,
          is_cancelled: l.status === "cancelled",
          order_id: newest ? newest.id : null,
          order_status: newest?.status ?? null,
          order_updated_at: newest
            ? newest.updated_at || newest.created_at
            : null,
          pending_amount: newest?.pending_amount ?? 0,
          approval_status: revState.approval_status,
          has_open_review: revState.has_open_review,
          pending_changes: revState.pending_changes,
          notes: newest ? newest.notes : l.remarks ?? "",
          created_at: l.created_at,
          updated_at: l.updated_at || l.created_at,
        };
      }
    );

    setOnlineCourses(normOnlineCourses);
    setCourseBatches(normBatches);
    setPhysicalCourses(normPhysCourses);
    setOnlineEntries(normOnlineEntries);
    setPhysicalEntries(normPhysicalEntries);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchAdmissionData();
  }, [fetchAdmissionData]);

  // Reset drilldown when switching Online / Physical
  const handleSelectDesk = (nextDesk: "online" | "physical") => {
    onSwitchDesk(nextDesk);
    setSelectedCourseId(null);
    setSelectedBatch(null);
    setShowOtherCourses(false);
    setSearchQuery("");
  };

  // Dynamic Active vs Hidden course split driven by Batch Management is_active status
  const { activeOnlineCourses, otherOnlineCourses } = useMemo(() => {
    const withActivity = onlineCourses.map((course) => {
      const cEnrs = onlineEntries.filter((e) => e.course_id === course.id);
      const cBatches = courseBatches.filter((b) => b.course_id === course.id);
      let latestTs = toTimestamp(course.created_at);
      cBatches.forEach((b) => {
        latestTs = Math.max(latestTs, toTimestamp(b.start_datetime), toTimestamp(b.created_at));
      });
      cEnrs.forEach((e) => {
        latestTs = Math.max(
          latestTs,
          toTimestamp(e.created_at),
          toTimestamp(e.updated_at),
          toTimestamp(e.order_updated_at)
        );
      });
      return { course, latestTs };
    });
    const sorted = withActivity.sort((a, b) => b.latestTs - a.latestTs).map((x) => x.course);
    return {
      activeOnlineCourses: sorted.filter((c) => c.is_active),
      otherOnlineCourses: sorted.filter((c) => !c.is_active),
    };
  }, [onlineCourses, onlineEntries, courseBatches]);

  const { activePhysicalCourses, otherPhysicalCourses } = useMemo(() => {
    const withActivity = physicalCourses.map((course) => {
      const cLeads = physicalEntries.filter(
        (l) =>
          l.course_id === course.id ||
          (course.course_code && l.course_code === course.course_code)
      );
      let latestTs = Math.max(
        toTimestamp(course.updated_at),
        toTimestamp(course.created_at)
      );
      cLeads.forEach((l) => {
        latestTs = Math.max(
          latestTs,
          toTimestamp(l.created_at),
          toTimestamp(l.updated_at),
          toTimestamp(l.order_updated_at)
        );
      });
      return { course, latestTs };
    });
    const sorted = withActivity.sort((a, b) => b.latestTs - a.latestTs).map((x) => x.course);
    return {
      activePhysicalCourses: sorted.filter((c) => c.is_active),
      otherPhysicalCourses: sorted.filter((c) => !c.is_active),
    };
  }, [physicalCourses, physicalEntries]);

  const selectedOnlineCourse = useMemo(
    () =>
      desk === "online" && selectedCourseId
        ? onlineCourses.find((c) => c.id === selectedCourseId) || null
        : null,
    [desk, selectedCourseId, onlineCourses]
  );

  const selectedPhysicalCourse = useMemo(
    () =>
      desk === "physical" && selectedCourseId
        ? physicalCourses.find((c) => c.id === selectedCourseId) || null
        : null,
    [desk, selectedCourseId, physicalCourses]
  );

  // Helper to match entries for the currently selected course (matches both course_id and course_code for physical)
  const entriesForSelectedCourse = useMemo(() => {
    if (!selectedCourseId) return [];
    if (desk === "online") {
      return onlineEntries.filter((e) => e.course_id === selectedCourseId);
    }
    const phys = selectedPhysicalCourse;
    return physicalEntries.filter(
      (l) =>
        l.course_id === selectedCourseId ||
        (phys?.course_code && l.course_code === phys.course_code)
    );
  }, [
    desk,
    selectedCourseId,
    selectedPhysicalCourse,
    onlineEntries,
    physicalEntries,
  ]);

  // All Confirmed Due records across the active desk (mirrors Registrar dueRecords)
  const deskDueRecords: AdmissionDueItem[] = useMemo(() => {
    if (desk === "online") {
      return onlineEntries
        .filter((e) => e.is_confirmed && e.remaining_amount > 0)
        .map((e) => ({
          id: e.id,
          desk: "online" as const,
          courseId: e.course_id,
          courseTitle: e.course_title,
          batchNo: e.batch_no,
          fullName: e.full_name,
          phone: e.phone,
          email: e.email,
          lockedPrice: e.locked_price,
          paidAmount: e.paid_amount,
          remainingDue: e.remaining_amount,
          orderId: e.order_id,
          notes: e.notes,
        }));
    }
    return physicalEntries
      .filter(
        (l) => l.is_confirmed && !l.is_cancelled && l.remaining_amount > 0
      )
      .map((l) => {
        const matched = physicalCourses.find(
          (c) =>
            c.id === l.course_id ||
            (l.course_code && c.course_code === l.course_code)
        );
        return {
          id: l.id,
          desk: "physical" as const,
          courseId: matched?.id || l.course_id,
          courseCode: l.course_code,
          courseTitle: matched?.title || l.course_title,
          batchNo: l.batch_no,
          fullName: l.full_name,
          phone: l.phone,
          email: l.email,
          lockedPrice: l.locked_price,
          paidAmount: l.paid_amount,
          remainingDue: l.remaining_amount,
          orderId: l.order_id,
          notes: l.notes,
        };
      });
  }, [desk, onlineEntries, physicalEntries, physicalCourses]);

  // Latest 3 batches per course (Priya Mam Admissions only — no 75-day restriction)
  const availableBatches = useMemo(() => {
    if (!selectedCourseId) return [];

    if (desk === "online") {
      const courseBatchMeta = new Map<number, number>();
      courseBatches
        .filter((b) => b.course_id === selectedCourseId && Number.isFinite(b.batch_no))
        .forEach((b) => {
          const ts = Math.max(toTimestamp(b.start_datetime), toTimestamp(b.created_at));
          courseBatchMeta.set(b.batch_no, Math.max(courseBatchMeta.get(b.batch_no) ?? 0, ts));
        });
      entriesForSelectedCourse
        .filter((e) => e.batch_no !== null)
        .forEach((e) => {
          const bNo = e.batch_no as number;
          if (!courseBatchMeta.has(bNo)) {
            courseBatchMeta.set(bNo, toTimestamp(e.created_at));
          }
        });

      return Array.from(courseBatchMeta.entries())
        .sort((a, b) => (b[0] !== a[0] ? b[0] - a[0] : b[1] - a[1]))
        .slice(0, ADMISSIONS_MAX_LATEST_BATCHES)
        .map(([bNo]) => bNo);
    }

    const phys = selectedPhysicalCourse;
    const allBatchNums = Array.from(
      new Set([
        ...entriesForSelectedCourse
          .filter((l) => l.batch_no !== null)
          .map((l) => l.batch_no as number),
        phys?.batch_no ?? null,
      ])
    )
      .filter((b): b is number => typeof b === "number")
      .sort((a, b) => b - a);

    return allBatchNums.slice(0, ADMISSIONS_MAX_LATEST_BATCHES);
  }, [
    desk,
    selectedCourseId,
    selectedPhysicalCourse,
    courseBatches,
    entriesForSelectedCourse,
  ]);

  const showUnassigned = useMemo(() => {
    const unassigned = entriesForSelectedCourse.filter((e) => !e.batch_no);
    return unassigned.length > 0;
  }, [entriesForSelectedCourse]);

  // Entries inside selected batch
  const batchEntries = useMemo(() => {
    if (!selectedCourseId || selectedBatch === null) return [];
    return entriesForSelectedCourse.filter((e) => {
      if (selectedBatch === "unassigned") return !e.batch_no;
      return e.batch_no === selectedBatch;
    });
  }, [selectedCourseId, selectedBatch, entriesForSelectedCourse]);

  // Default (empty search): show confirmed entries with pending due (> 0) AND any entry with open Registrar review / pending approval
  // When searching: search across ALL entries in that batch (including pending submitted details)
  const displayedBatchEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return batchEntries.filter(
        (e) =>
          !e.is_cancelled &&
          (e.has_open_review || (e.is_confirmed && e.remaining_amount > 0))
      );
    }
    const qDigits = q.replace(/\D/g, "");
    return batchEntries.filter((e) => {
      const pc = e.pending_changes;
      const matchName =
        e.full_name.toLowerCase().includes(q) ||
        (pc?.full_name?.toLowerCase().includes(q) ?? false);
      const matchEmail =
        e.email.toLowerCase().includes(q) ||
        (pc?.email?.toLowerCase().includes(q) ?? false);
      const matchPhone =
        e.phone.toLowerCase().includes(q) ||
        (qDigits.length > 0 && e.phone.replace(/\D/g, "").includes(qDigits)) ||
        (pc?.whatsapp_number?.toLowerCase().includes(q) ?? false) ||
        (qDigits.length > 0 &&
          (pc?.whatsapp_number?.replace(/\D/g, "").includes(qDigits) ?? false));
      return matchName || matchEmail || matchPhone;
    });
  }, [batchEntries, searchQuery]);

  const handleJumpToBatch = (
    courseId: string,
    batchKey: number | "unassigned"
  ) => {
    setSelectedCourseId(courseId);
    setSelectedBatch(batchKey);
    setSearchQuery("");
  };

  useEffect(() => { setNotice(""); }, [selectedBatch, selectedCourseId]);
  const [payment, setPayment] = useState<AdmissionEntry | null>(null);
  const [amount, setAmount] = useState("");
  const [reporting, setReporting] = useState(false);
  const paymentKey = useRef("");
  const reportingLock = useRef(false);
  const [notice, setNotice] = useState("");
  const available = (row: AdmissionEntry) =>
    Math.max(0, Math.round((row.locked_price - row.paid_amount - row.pending_amount) * 100) / 100);

  async function reportPayment() {
    if (!payment || reportingLock.current) return;
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0 || value > available(payment) || Number(value.toFixed(2)) !== value)
      return alert("Enter a positive amount up to Rs. " + available(payment) + " with at most two decimals.");
    if (!window.confirm("Report Rs. " + value + " received from " + payment.full_name + " for verification?")) return;
    reportingLock.current = true;
    setReporting(true);
    try {
      await saveEntry("PATCH", {
        operation: "payment", kind: payment.desk, admission: payment.id, target: payment.order_id,
        reviewed_at: payment.order_updated_at, request_id: paymentKey.current, amount: value,
      });
      setPayment(null);
      setNotice(SUBMIT_SUCCESS_MSG);
      await fetchAdmissionData();
    } catch (error) {
      alert(error instanceof Error ? error.message : "Check pending payments before retrying.");
    } finally {
      reportingLock.current = false;
      setReporting(false);
    }
  }

  // Open Update Details Modal
  const openUpdateModal = (entry: AdmissionEntry) => {
    setUpdatingEntry(entry);
    setUpdName(entry.full_name === "N/A" ? "" : entry.full_name);
    setUpdEmail(entry.email === "N/A" ? "" : entry.email);
    setUpdPhone(entry.phone === "N/A" ? "" : entry.phone);
    setUpdLocked(entry.locked_price);
  };

  // Only the Registrar can apply proposed changes.
  const handleSaveAuditUpdate = async () => {
    if (!updatingEntry || savingUpdate) return;

    if (!updatingEntry.order_id || !updatingEntry.order_updated_at) {
      alert("An active activity record is required. Contact Admin for recovery.");
      return;
    }

    if (
      String(updLocked).trim() === ""
    ) {
      alert("Enter the locked fee.");
      return;
    }

    const fee = Number(updLocked);
    const received = updatingEntry.paid_amount;

    if (
      !Number.isFinite(fee) ||
      !Number.isFinite(received) ||
      fee < 0 ||
      received < 0 ||
      received > fee ||
      fee > 99999999.99 ||
      Number(fee.toFixed(2)) !== fee ||
      Number(received.toFixed(2)) !== received
    ) {
      alert("Enter a fee at least as large as the verified total, with up to two decimals.");
      return;
    }

    const pc = updatingEntry.pending_changes;
    if (
      pc &&
      pc.activities.includes("details") &&
      (pc.full_name ?? updatingEntry.full_name) === updName.trim() &&
      (pc.email ?? updatingEntry.email).toLowerCase() === updEmail.trim().toLowerCase() &&
      (pc.whatsapp_number ?? updatingEntry.phone) === updPhone.trim() &&
      (pc.locked_price ?? updatingEntry.locked_price) === fee
    ) {
      alert("These exact changes are already submitted and pending Registrar review.");
      return;
    }

    setSavingUpdate(true);

    try {
      await saveEntry("PATCH", {
        operation: "request",
        kind: updatingEntry.desk,
        admission: updatingEntry.id,
        target: updatingEntry.order_id,
        reviewed_at: updatingEntry.order_updated_at,
        learner: updName.trim(),
        address: updEmail.trim(),
        phone: updPhone.trim(),
        fee,
      });

      setNotice(SUBMIT_SUCCESS_MSG);
      setUpdatingEntry(null);
      await fetchAdmissionData();

    } catch (err: any) {
      alert(err?.message || "Update request failed. Refresh first.");
    } finally {
      setSavingUpdate(false);
    }
  };

  // Open Add Entry Modal
  const submission = useRef({ id: "", body: "", busy: false });
  const openAddEntryModal = () => {
    submission.current = { id: "", body: "", busy: false };
    let defaultFee = 0;
    if (desk === "online" && selectedOnlineCourse) {
      const fee = Number(selectedOnlineCourse.fee) || 0;
      const discount = Number(selectedOnlineCourse.discount) || 0;
      defaultFee = fee - (fee * discount) / 100;
    } else if (desk === "physical" && selectedPhysicalCourse) {
      defaultFee =
        selectedPhysicalCourse.discount_price ??
        selectedPhysicalCourse.price ??
        0;
    }
    setNewName("");
    setNewPhone("");
    setNewEmail("");
    setNewLocked(Number(defaultFee.toFixed(2)));
    setNewPaid(0);
    setAddingEntry(true);
  };

  // Insert New Admission Entry (unconfirmed + "Added by Priya Mam" + optional remarks)
  const handleAddEntry = async () => {
    if (!selectedCourseId || selectedBatch === null) return;
    if (!newName.trim() || !newPhone.trim()) {
      alert("Name and Number are required.");
      return;
    }

    const trimmedEmail = newEmail.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      alert("Please enter a valid email address, or leave it blank.");
      return;
    }
    if (submission.current.busy) return;
    const batch = courseBatches.find(b => b.course_id === selectedCourseId && b.batch_no === selectedBatch);
    if (selectedBatch === "unassigned" || (desk === "online" && !batch)) {
      alert("Select a valid batch.");
      return;
    }
    if (![newLocked, newPaid].every(v => Number.isFinite(v) && Number(v.toFixed(2)) === v) || newPaid < 0 || newLocked < newPaid || newLocked > 99999999.99) {
      alert("Use up to two decimals. Report between zero and the locked fee.");
      return;
    }
    const payload = {
      kind: desk, course: selectedCourseId, batch_no: selectedBatch,
      batch_id: desk === "online" ? batch?.id : null,
      learner: newName.trim(), phone: newPhone.trim(), address: newEmail.trim(),
      fee: newLocked, reported: newPaid, note: "",
    };
    if (newPaid > 0 && !window.confirm("Report Rs. " + newPaid + " received from " + payload.learner + " for verification?")) return;
    const body = JSON.stringify(payload);
    if (submission.current.body !== body) {
      submission.current = { id: crypto.randomUUID(), body, busy: false };
    }
    submission.current.busy = true;
    setSavingAdd(true);
    try {
      await saveEntry("POST", { ...payload, request_id: submission.current.id });
      setNotice(SUBMIT_SUCCESS_MSG);
      setAddingEntry(false);
      await fetchAdmissionData();
      onAfterAdmissionMutation();
    } catch (err: any) {
      alert("Failed to add admission: " + (err?.message || "Unknown error"));
    } finally {
      submission.current.busy = false;
      setSavingAdd(false);
    }
  };

  const activeCourseTitle =
    desk === "online"
      ? selectedOnlineCourse?.title
      : selectedPhysicalCourse?.title;

  const totalDeskDue = deskDueRecords.reduce((s, r) => s + r.remainingDue, 0);
  const courseDueRecords = useMemo(
    () =>
      selectedCourseId
        ? deskDueRecords.filter((r) => r.courseId === selectedCourseId)
        : [],
    [deskDueRecords, selectedCourseId]
  );
  const totalCourseDue = courseDueRecords.reduce(
    (s, r) => s + r.remainingDue,
    0
  );

  return (
    <div className="mx-auto w-full max-w-[1500px] px-6 py-6 space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-slate-200 bg-white px-5 py-3.5 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={onBackToCrm}
            className={cn(BTN_GHOST_CLS, TX.body, "h-8 px-3")}
          >
            <ArrowLeft size={ICON.sm} /> Back to CRM Leads
          </button>
          <div className="h-5 w-px bg-slate-200" />
          <div>
            <div className="flex items-center gap-2">
              <h2 className={cn(TX.emph, "font-semibold text-[var(--c-navy)]")}>
                Admissions Desk
              </h2>
              <span
                className={cn(
                  TX.micro,
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold uppercase tracking-wide ring-1 ring-inset",
                  desk === "online"
                    ? "bg-sky-50 text-sky-700 ring-sky-200"
                    : "bg-orange-50 text-[var(--c-accent)] ring-orange-200"
                )}
              >
                {desk === "online" ? (
                  <>
                    <Globe2 size={10} /> Online Mode
                  </>
                ) : (
                  <>
                    <Building2 size={10} /> Physical Mode
                  </>
                )}
              </span>
            </div>
            <p className={cn(TX.micro, "text-slate-400")}>
              {showAllTime
                ? "Showing all-time courses & batches"
                : "Showing active courses & batches from the last 75 days"}{" "}
              · Confirmed dues shown by default
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Admissions desk mode"
            className="flex rounded-[var(--radius-control)] border border-slate-200 bg-slate-50 p-1"
          >
            <button
              type="button"
              aria-pressed={desk === "online"}
              onClick={() => handleSelectDesk("online")}
              className={cn(
                "flex min-h-[40px] items-center gap-1.5 rounded px-3 py-1.5 font-semibold transition-colors",
                TX.dense,
                desk === "online"
                  ? "bg-[var(--c-blue)] text-white shadow-sm"
                  : "text-slate-700 hover:text-slate-900"
              )}
            >
              <Globe2 size={ICON.sm} /> Online
            </button>
            <button
              type="button"
              aria-pressed={desk === "physical"}
              onClick={() => handleSelectDesk("physical")}
              className={cn(
                "flex min-h-[40px] items-center gap-1.5 rounded px-3 py-1.5 font-semibold transition-colors",
                TX.dense,
                desk === "physical"
                  ? "bg-[#B44209] text-white shadow-sm"
                  : "text-slate-700 hover:text-slate-900"
              )}
            >
              <Building2 size={ICON.sm} /> Physical
            </button>
          </div>

          <button
            type="button"
            onClick={fetchAdmissionData}
            aria-label="Refresh admissions data"
            className={cn(BTN_GHOST_CLS, "min-h-[44px] min-w-[44px] p-0")}
            title="Refresh Admissions"
          >
            <RefreshCcw
              size={ICON.sm}
              className={loading ? "animate-spin" : ""}
            />
          </button>
        </div>
      </div>

      {fetchError && (
        <div
          className={cn(
            TX.body,
            "flex items-center gap-2 rounded-[var(--radius-card)] border border-rose-200 bg-rose-50 px-4 py-3 text-rose-700"
          )}
        >
          <AlertTriangle size={ICON.md} /> Error loading admissions:{" "}
          {fetchError}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-[var(--radius-card)] border border-slate-200 bg-white py-20 text-slate-400">
          <Loader2
            size={20}
            className="mr-2 animate-spin text-[var(--c-blue)]"
          />
          <span className={TX.body}>Loading admissions…</span>
        </div>
      ) : !selectedCourseId ? (
        /* Level 1: Course Grid (75-day active window + Pending Due Banner) */
        <div className="space-y-4">
          <AdmissionDueBanner
            amount={totalDeskDue}
            desk={desk}
            scopeLabel={`Across all ${desk} courses`}
            onClick={() => setShowDueModal(true)}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#12326B]">
              Active courses ({desk === "online" ? "Online" : "Physical"})
            </p>
            <p className="text-xs text-[#5B6472]">
              Showing active desk courses · use Others below for archived courses
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {(desk === "online"
              ? showOtherCourses
                ? [...activeOnlineCourses, ...otherOnlineCourses]
                : activeOnlineCourses
              : showOtherCourses
              ? [...activePhysicalCourses, ...otherPhysicalCourses]
              : activePhysicalCourses
            ).map((c) => (
              <button
                key={c.id}
                onClick={() => {
                  setSelectedCourseId(c.id);
                  setSelectedBatch(null);
                  setSearchQuery("");
                }}
                className={cn(
                  "group flex flex-col items-start justify-between rounded-[var(--radius-card)] border bg-white p-5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-[var(--c-blue)] hover:shadow-md",
                  c.is_active ? "border-slate-200" : "border-dashed border-slate-300 bg-slate-50/60"
                )}
              >
                <div className="flex w-full items-center justify-between">
                  <span
                    className={cn(
                      "flex h-10 w-10 items-center justify-center rounded-[var(--radius-control)]",
                      desk === "online"
                        ? "bg-[var(--c-blue-soft)] text-[var(--c-blue)]"
                        : "bg-orange-50 text-[var(--c-accent)]"
                    )}
                  >
                    {desk === "online" ? (
                      <Globe2 size={18} />
                    ) : (
                      <Building2 size={18} />
                    )}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {!c.is_active && (
                      <span
                        className={cn(
                          TX.micro,
                          "rounded-full bg-slate-200/80 px-2 py-0.5 font-semibold text-slate-600"
                        )}
                      >
                        Hidden
                      </span>
                    )}
                    <span
                      className={cn(
                        TX.micro,
                        "rounded-full px-2.5 py-0.5 font-semibold uppercase tracking-wide ring-1 ring-inset",
                        desk === "online"
                          ? "bg-sky-50 text-sky-700 ring-sky-200"
                          : "bg-orange-50 text-[var(--c-accent)] ring-orange-200"
                      )}
                    >
                      {desk === "online" ? "Online" : "Physical"}
                    </span>
                  </div>
                </div>
                <div className="mt-4">
                  <p
                    className={cn(
                      TX.emph,
                      "font-semibold text-slate-800 group-hover:text-[var(--c-blue)]"
                    )}
                  >
                    {c.title}
                  </p>
                  {"course_code" in c && c.course_code && (
                    <p
                      className={cn(
                        TX.micro,
                        "mt-0.5 font-mono text-slate-400"
                      )}
                    >
                      {c.course_code}
                    </p>
                  )}
                </div>
              </button>
            ))}

            {(desk === "online" ? otherOnlineCourses : otherPhysicalCourses)
              .length > 0 && (
              <div className="col-span-full flex justify-start pt-1">
                <button
                  type="button"
                  onClick={() => setShowOtherCourses((prev) => !prev)}
                  className={cn(
                    BTN_GHOST_CLS,
                    TX.dense,
                    "h-9 px-3.5",
                    showOtherCourses &&
                      "border-[var(--c-blue)] bg-[var(--c-blue-soft)] text-[var(--c-blue)]"
                  )}
                >
                  <ChevronDown
                    size={ICON.sm}
                    className={cn(
                      "transition-transform duration-150",
                      showOtherCourses && "rotate-180"
                    )}
                  />
                  {showOtherCourses
                    ? "Hide Others"
                    : `Others (${
                        (desk === "online"
                          ? otherOnlineCourses
                          : otherPhysicalCourses
                        ).length
                      })`}
                </button>
              </div>
            )}

            {(desk === "online"
              ? activeOnlineCourses.length === 0 && otherOnlineCourses.length === 0
              : activePhysicalCourses.length === 0 && otherPhysicalCourses.length === 0) && (
              <div className="col-span-full rounded-[var(--radius-card)] border border-slate-200 bg-white py-16 text-center">
                <Inbox size={26} className="mx-auto mb-2 text-slate-300" />
                <p className={cn(TX.body, "font-medium text-slate-500")}>
                  No {desk} courses found.
                </p>
              </div>
            )}
          </div>

          <AnimatePresence>
            {showDueModal && (
              <AdmissionDueAuditModal
                title={`${
                  desk === "online" ? "Online" : "Physical"
                } Admissions — Pending Dues`}
                desk={desk}
                records={deskDueRecords}
                onClose={() => setShowDueModal(false)}
                onJumpToBatch={handleJumpToBatch}
              />
            )}
          </AnimatePresence>
        </div>
      ) : selectedBatch === null ? (
        /* Level 2: Batch Grid (75-day active window + Course Pending Due Banner) */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => setSelectedCourseId(null)}
              className={cn(BTN_GHOST_CLS, TX.dense, "h-8 px-3")}
            >
              <ArrowLeft size={ICON.sm} /> Courses
            </button>
            <h3 className={cn(TX.emph, "font-semibold text-slate-800")}>
              {activeCourseTitle}
            </h3>
            <span
              className={cn(
                TX.micro,
                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold uppercase tracking-wide ring-1 ring-inset",
                desk === "online"
                  ? "bg-sky-50 text-sky-700 ring-sky-200"
                  : "bg-orange-50 text-[var(--c-accent)] ring-orange-200"
              )}
            >
              {desk === "online" ? (
                <>
                  <Globe2 size={10} /> Online
                </>
              ) : (
                <>
                  <Building2 size={10} /> Physical
                </>
              )}
            </span>
          </div>

          <AdmissionDueBanner
            amount={totalCourseDue}
            desk={desk}
            scopeLabel={`Across batches in ${activeCourseTitle}`}
            onClick={() => setShowDueModal(true)}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#12326B]">
              Active courses ({desk === "online" ? "Online" : "Physical"})
            </p>
            <p className="text-xs text-[#5B6472]">
              Showing active desk courses · use Others below for archived courses
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {availableBatches.map((bNo) => (
              <button
                key={bNo}
                onClick={() => {
                  setSelectedBatch(bNo);
                  setSearchQuery("");
                }}
                className="flex items-center justify-between rounded-[var(--radius-card)] border border-slate-200 bg-white p-5 text-left shadow-sm transition-all hover:border-[var(--c-blue)] hover:shadow-md"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      "flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] font-mono text-lg font-bold",
                      desk === "online"
                        ? "bg-[var(--c-blue-soft)] text-[var(--c-blue)]"
                        : "bg-orange-50 text-[var(--c-accent)]"
                    )}
                  >
                    {bNo}
                  </span>
                  <div>
                    <p className={cn(TX.emph, "font-semibold text-slate-800")}>
                      Batch {bNo}
                    </p>
                    <p className={cn(TX.micro, "text-slate-400")}>
                      {desk === "online" ? "Online Batch" : "Physical Batch"}
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    TX.micro,
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold uppercase tracking-wide ring-1 ring-inset",
                    desk === "online"
                      ? "bg-sky-50 text-sky-700 ring-sky-200"
                      : "bg-orange-50 text-[var(--c-accent)] ring-orange-200"
                  )}
                >
                  {desk === "online" ? (
                    <>
                      <Globe2 size={10} /> Online
                    </>
                  ) : (
                    <>
                      <Building2 size={10} /> Physical
                    </>
                  )}
                </span>
              </button>
            ))}

            {showUnassigned && (
              <button
                onClick={() => {
                  setSelectedBatch("unassigned");
                  setSearchQuery("");
                }}
                className="flex items-center justify-between rounded-[var(--radius-card)] border border-slate-200 bg-white p-5 text-left shadow-sm transition-all hover:border-[var(--c-accent)] hover:shadow-md"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-control)] bg-amber-50 font-mono text-lg font-bold text-amber-600">
                    ?
                  </span>
                  <div>
                    <p className={cn(TX.emph, "font-semibold text-slate-800")}>
                      Unassigned
                    </p>
                    <p className={cn(TX.micro, "text-slate-400")}>
                      {desk === "online" ? "Online Batch" : "Physical Batch"}
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    TX.micro,
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold uppercase tracking-wide ring-1 ring-inset",
                    desk === "online"
                      ? "bg-sky-50 text-sky-700 ring-sky-200"
                      : "bg-orange-50 text-[var(--c-accent)] ring-orange-200"
                  )}
                >
                  {desk === "online" ? (
                    <>
                      <Globe2 size={10} /> Online
                    </>
                  ) : (
                    <>
                      <Building2 size={10} /> Physical
                    </>
                  )}
                </span>
              </button>
            )}

            {availableBatches.length === 0 && !showUnassigned && (
              <div className="col-span-full rounded-[var(--radius-card)] border border-slate-200 bg-white py-14 text-center">
                <Inbox size={26} className="mx-auto mb-2 text-slate-300" />
                <p className={cn(TX.body, "font-medium text-slate-500")}>
                  No batches found for this course.
                </p>
              </div>
            )}
          </div>

          <AnimatePresence>
            {showDueModal && (
              <AdmissionDueAuditModal
                title={`${activeCourseTitle} — Batch Pending Dues`}
                desk={desk}
                records={courseDueRecords}
                onClose={() => setShowDueModal(false)}
                onJumpToBatch={handleJumpToBatch}
              />
            )}
          </AnimatePresence>
        </div>
      ) : (
        /* Level 3: Confirmed dues, full batch search and activity history */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                onClick={() => {
                  setSelectedBatch(null);
                  setSearchQuery("");
                }}
                className={cn(BTN_GHOST_CLS, TX.dense, "h-8 px-3")}
              >
                <ArrowLeft size={ICON.sm} /> Batches
              </button>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className={cn(TX.emph, "font-semibold text-slate-800")}>
                    {activeCourseTitle} ·{" "}
                    {selectedBatch === "unassigned"
                      ? "Unassigned"
                      : `Batch ${selectedBatch}`}
                  </h3>
                  <span
                    className={cn(
                      TX.micro,
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold uppercase tracking-wide ring-1 ring-inset",
                      desk === "online"
                        ? "bg-sky-50 text-sky-700 ring-sky-200"
                        : "bg-orange-50 text-[var(--c-accent)] ring-orange-200"
                    )}
                  >
                    {desk === "online" ? (
                      <>
                        <Globe2 size={10} /> Online
                      </>
                    ) : (
                      <>
                        <Building2 size={10} /> Physical
                      </>
                    )}
                  </span>
                </div>
                <p className={cn(TX.micro, "text-slate-400")}>
                  {searchQuery.trim()
                    ? "Searching all batch entries"
                    : "Showing confirmed entries with pending due"}
                  <span className="mt-1 block text-xs">पूरा शुल्क तिरिसकेका विद्यार्थीको विवरण हेर्न विद्यार्थीको नाम सर्च गर्नुहोस्।</span>
                  {notice && <span role="status" className="block font-semibold text-emerald-700">{notice}</span>}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-72">
                <Search
                  size={ICON.sm}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search all entries by name, phone, email…"
                  className={cn(INPUT_CLS, TX.body, "h-9 w-full pl-8 pr-3")}
                />
              </div>
              <button
                onClick={openAddEntryModal}
                className={cn(
                  BTN_PRIMARY_CLS,
                  TX.body,
                  "h-9 px-3.5 bg-[var(--c-accent)] hover:bg-[var(--c-accent)]/90"
                )}
              >
                <Plus size={ICON.sm} /> Add Entry
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-[var(--radius-card)] border border-slate-200 bg-white shadow-sm">
            {/* Mobile Stacked Admission Cards (< 768px) */}
            <div className="md:hidden divide-y divide-slate-200">
              {displayedBatchEntries.length === 0 ? (
                <div className="px-4 py-12 text-center text-slate-500">
                  <p className={TX.body}>
                    {searchQuery.trim()
                      ? `No matching records found for “${searchQuery}”.`
                      : "No confirmed entries with pending due in this batch. Type in the search box above to look up any student."}
                  </p>
                </div>
              ) : (
                displayedBatchEntries.map((entry) => (
                  <div key={entry.id} className="p-4 space-y-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-sm font-bold text-slate-900 break-words">
                          {entry.full_name}
                        </p>
                        {entry.approval_status === "pending" && (
                          <span className="rounded bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-300">
                            Pending Approval · Registrar Review
                          </span>
                        )}
                        {entry.approval_status === "approved" && (
                          <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                            Approved
                          </span>
                        )}
                        {entry.approval_status === "rejected" && (
                          <span className="rounded bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-200">
                            Rejected
                          </span>
                        )}
                        {!entry.is_confirmed && entry.approval_status !== "pending" && (
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 ring-1 ring-inset ring-slate-200">
                            Unconfirmed
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-mono font-semibold text-[#12326B]">
                        {formatPhone(entry.phone)}
                      </p>
                      <p className="text-xs text-slate-500 break-words">
                        {entry.email && entry.email !== "N/A"
                          ? entry.email
                          : "No email supplied"}
                      </p>
                      {entry.pending_changes && (
                        <div className="mt-1.5 rounded-md border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-[11px] text-amber-900 space-y-0.5">
                          <p className="font-semibold text-amber-800">
                            Submitted for Registrar Review:
                          </p>
                          {entry.pending_changes.full_name &&
                            entry.pending_changes.full_name !== entry.full_name && (
                              <p>
                                Name: <span className="font-semibold">{entry.pending_changes.full_name}</span>
                              </p>
                            )}
                          {entry.pending_changes.email &&
                            entry.pending_changes.email.toLowerCase() !== entry.email.toLowerCase() && (
                              <p>
                                Email: <span className="font-semibold">{entry.pending_changes.email}</span>
                              </p>
                            )}
                          {entry.pending_changes.whatsapp_number &&
                            entry.pending_changes.whatsapp_number !== entry.phone && (
                              <p>
                                Phone: <span className="font-semibold">{entry.pending_changes.whatsapp_number}</span>
                              </p>
                            )}
                          {entry.pending_changes.locked_price !== undefined &&
                            entry.pending_changes.locked_price !== entry.locked_price && (
                              <p>
                                Fee: <span className="font-semibold">NPR {entry.pending_changes.locked_price.toLocaleString()}</span>
                              </p>
                            )}
                          {entry.pending_changes.activities.includes("intake") && (
                            <p>New admission awaiting confirmation</p>
                          )}
                          {entry.pending_amount > 0 && (
                            <p>
                              Pending Payment: <span className="font-semibold">NPR {entry.pending_amount.toLocaleString()}</span>
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#12326B]">
                        Payment breakdown (NPR)
                      </p>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Locked fee</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-900">
                          NPR {entry.locked_price.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Verified paid</span>
                        <span className="font-mono font-semibold tabular-nums text-emerald-700">
                          NPR {entry.paid_amount.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600">Pending review</span>
                        <span className="font-mono font-semibold tabular-nums text-amber-800">
                          NPR {entry.pending_amount.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2 pt-1 border-t border-slate-200">
                        <span className="font-semibold text-slate-800">Remaining</span>
                        <span
                          className={cn(
                            "font-mono font-bold tabular-nums",
                            entry.remaining_amount > 0
                              ? "text-rose-700"
                              : "text-slate-600"
                          )}
                        >
                          NPR {entry.remaining_amount.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <AdmissionNotes notes={entry.notes} />

                    <div className="flex flex-wrap gap-2 pt-1">
                      {entry.order_id && !entry.is_cancelled && (
                        <a
                          href={`/customer-record/${entry.order_id}?desk=${entry.desk}&booking=${entry.id}&source=admissions`}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`View Activity Record for ${entry.full_name} (booking ${entry.id}, opens in new tab)`}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#12326B] hover:bg-blue-50"
                        >
                          <FileText size={14} /> Activity Record <ExternalLink size={12} />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => openNoteModal(entry)}
                        className={cn(BTN_GHOST_CLS, "min-h-[44px] px-3 text-xs")}
                      >
                        <MessageSquarePlus size={ICON.sm} /> Add Note
                      </button>
                      <button
                        type="button"
                        onClick={() => openUpdateModal(entry)}
                        className={cn(BTN_GHOST_CLS, "min-h-[44px] px-3 text-xs")}
                      >
                        <Edit2 size={ICON.sm} /> Update Details
                      </button>
                      {entry.order_id &&
                        entry.order_updated_at &&
                        !entry.is_cancelled &&
                        available(entry) > 0 && (
                          <button
                            type="button"
                            className={cn(BTN_PRIMARY_CLS, "min-h-[44px] px-3.5 text-xs")}
                            onClick={() => {
                              paymentKey.current = crypto.randomUUID();
                              setAmount(String(available(entry)));
                              setPayment(entry);
                            }}
                          >
                            Add Payment
                          </button>
                        )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop Keyboard-Scrollable Table (>= 768px) */}
            <div
              className="hidden md:block gh-table-region"
              tabIndex={0}
              role="region"
              aria-label="Batch student admission records"
            >
              <table className="w-full min-w-[920px] border-collapse text-left">
                <thead>
                  <tr
                    className={cn(
                      TX.micro,
                      "border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wider text-slate-600"
                    )}
                  >
                    <th scope="col" className="px-4 py-3">Learner</th>
                    <th scope="col" className="px-4 py-3">Number</th>
                    <th scope="col" className="px-4 py-3 text-right">Locked Fee (NPR)</th>
                    <th scope="col" className="px-4 py-3 text-right">Payment Status (NPR)</th>
                    <th scope="col" className="px-4 py-3">Notes</th>
                    <th scope="col" className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayedBatchEntries.map((entry) => (
                    <tr
                      key={entry.id}
                      className="transition-colors hover:bg-slate-50/70"
                    >
                      <td className="px-4 py-3 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p
                            className={cn(
                              TX.body,
                              "font-semibold text-slate-900 break-words"
                            )}
                          >
                            {entry.full_name}
                          </p>
                          {entry.approval_status === "pending" && (
                            <span
                              className={cn(
                                TX.micro,
                                "rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800 ring-1 ring-inset ring-amber-300"
                              )}
                            >
                              Pending Approval · Submitted for Registrar Review
                            </span>
                          )}
                          {entry.approval_status === "approved" && (
                            <span
                              className={cn(
                                TX.micro,
                                "rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200"
                              )}
                            >
                              Approved
                            </span>
                          )}
                          {entry.approval_status === "rejected" && (
                            <span
                              className={cn(
                                TX.micro,
                                "rounded bg-rose-50 px-1.5 py-0.5 font-semibold text-rose-700 ring-1 ring-inset ring-rose-200"
                              )}
                            >
                              Rejected
                            </span>
                          )}
                          {!entry.is_confirmed && entry.approval_status !== "pending" && (
                            <span
                              className={cn(
                                TX.micro,
                                "rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600 ring-1 ring-inset ring-slate-200"
                              )}
                            >
                              Unconfirmed
                            </span>
                          )}
                        </div>
                        <p className={cn(TX.micro, "text-slate-500 mt-0.5")}>
                          {entry.email && entry.email !== "N/A"
                            ? entry.email
                            : "No email supplied"}
                        </p>
                        {entry.pending_changes && (
                          <div className="mt-1.5 rounded-md border border-amber-200 bg-amber-50/70 px-2 py-1.5 text-[11px] text-amber-900 space-y-0.5">
                            <p className="font-semibold text-amber-800">
                              Submitted for Registrar Review:
                            </p>
                            {entry.pending_changes.full_name &&
                              entry.pending_changes.full_name !== entry.full_name && (
                                <p>
                                  Name: <span className="font-semibold">{entry.pending_changes.full_name}</span>
                                </p>
                              )}
                            {entry.pending_changes.email &&
                              entry.pending_changes.email.toLowerCase() !== entry.email.toLowerCase() && (
                                <p>
                                  Email: <span className="font-semibold">{entry.pending_changes.email}</span>
                                </p>
                              )}
                            {entry.pending_changes.whatsapp_number &&
                              entry.pending_changes.whatsapp_number !== entry.phone && (
                                <p>
                                  Phone: <span className="font-semibold">{entry.pending_changes.whatsapp_number}</span>
                                </p>
                              )}
                            {entry.pending_changes.locked_price !== undefined &&
                              entry.pending_changes.locked_price !== entry.locked_price && (
                                <p>
                                  Fee: <span className="font-semibold">NPR {entry.pending_changes.locked_price.toLocaleString()}</span>
                                </p>
                              )}
                            {entry.pending_changes.activities.includes("intake") && (
                              <p>New admission awaiting confirmation</p>
                            )}
                            {entry.pending_amount > 0 && (
                              <p>
                                Pending Payment: <span className="font-semibold">NPR {entry.pending_amount.toLocaleString()}</span>
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td
                        className={cn(
                          TX.body,
                          "px-4 py-3 align-top font-mono font-medium text-slate-700"
                        )}
                      >
                        {formatPhone(entry.phone)}
                      </td>
                      <td
                        className={cn(
                          TX.body,
                          "px-4 py-3 align-top text-right font-mono font-semibold tabular-nums text-slate-800"
                        )}
                      >
                        NPR {entry.locked_price.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 align-top text-right">
                        <div className="space-y-1 text-xs font-mono tabular-nums whitespace-nowrap">
                          <div className="flex items-center justify-end gap-2">
                            <span className="font-sans text-[11px] text-slate-500">Verified paid:</span>
                            <span className="font-semibold text-emerald-700">
                              NPR {entry.paid_amount.toLocaleString()}
                            </span>
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            <span className="font-sans text-[11px] text-slate-500">Pending review:</span>
                            <span className={entry.pending_amount > 0 ? "font-semibold text-amber-800" : "text-slate-500"}>
                              NPR {entry.pending_amount.toLocaleString()}
                            </span>
                          </div>
                          <div className="flex items-center justify-end gap-2 pt-0.5 border-t border-slate-100">
                            <span className="font-sans text-[11px] font-semibold text-slate-700">Remaining:</span>
                            <span
                              className={cn(
                                "font-bold",
                                entry.remaining_amount > 0
                                  ? "text-rose-700"
                                  : "text-slate-600"
                              )}
                            >
                              NPR {entry.remaining_amount.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="space-y-1.5">
                          <AdmissionNotes notes={entry.notes} />
                          {!entry.is_cancelled && (
                            <button
                              type="button"
                              onClick={() => openNoteModal(entry)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-[#12326B] transition-colors hover:border-[#12326B]/40 hover:bg-blue-50"
                            >
                              <MessageSquarePlus size={12} /> Add Note
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {entry.order_id && !entry.is_cancelled && (
                            <a
                              href={`/customer-record/${entry.order_id}?desk=${entry.desk}&booking=${entry.id}&source=admissions`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`View Activity Record for ${entry.full_name} (opens in new tab)`}
                              aria-label={`View Activity Record for ${entry.full_name} (booking ${entry.id}, opens in new tab)`}
                              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
                            >
                              <FileText size={14} />
                              <ExternalLink size={11} />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => openUpdateModal(entry)}
                            className={cn(BTN_GHOST_CLS, TX.dense, "min-h-[44px] px-3")}
                          >
                            <Edit2 size={ICON.sm} /> Update Details
                          </button>
                          {entry.order_id && entry.order_updated_at && !entry.is_cancelled && available(entry) > 0 &&
                            <button type="button" className={cn(BTN_PRIMARY_CLS, "min-h-[44px] px-3 text-xs")} onClick={() => {
                              paymentKey.current = crypto.randomUUID();
                              setAmount(String(available(entry)));
                              setPayment(entry);
                            }}>Add Payment</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {displayedBatchEntries.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-12 text-center text-slate-500"
                      >
                        <p className={TX.body}>
                          {searchQuery.trim()
                            ? `No matching records found for “${searchQuery}”.`
                            : "No confirmed entries with pending due in this batch. Type in the search box above to look up any student."}
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {payment && <div className="fixed inset-0 z-[120] grid place-items-center bg-slate-950/50 p-4">
        <form role="dialog" aria-label="Add Payment" className="max-h-[92vh] w-full max-w-md space-y-4 overflow-auto rounded-2xl bg-white p-5 text-sm text-slate-800 shadow-xl"
          onSubmit={e => { e.preventDefault(); void reportPayment(); }}>
          <h3 className="text-lg font-bold text-blue-950">Add Payment · {payment.full_name}</h3>
          <dl className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3">
            <dt>Total locked fee</dt><dd>Rs. {payment.locked_price}</dd>
            <dt>Verified paid</dt><dd>Rs. {payment.paid_amount}</dd>
            <dt>Remaining</dt><dd>Rs. {payment.remaining_amount.toFixed(2)}</dd>
            <dt>Pending verification</dt><dd>Rs. {payment.pending_amount}</dd>
            <dt>Available to report</dt><dd>Rs. {available(payment)}</dd>
          </dl>
          <p>यस विद्यार्थीबाट कति रकम प्राप्त भएको हो? प्राप्त रकम यहाँ उल्लेख गर्नुहोस्।</p>
          <label className="block font-semibold">Payment Received (Rs)
            <input type="number" required min="0.01" step="0.01" max={available(payment)} className={cn(INPUT_CLS,"mt-1 w-full p-3")} value={amount} onChange={e=>setAmount(e.target.value)} />
          </label>
          <div className="flex justify-end gap-3">
            <button type="button" disabled={reporting} onClick={()=>setPayment(null)}>Cancel</button>
            <button disabled={reporting} className={cn(BTN_PRIMARY_CLS,"px-4 py-2")}>{reporting ? "Reporting…" : "Report payment"}</button>
          </div>
        </form>
      </div>}
      {/* Add Admission Note Modal (append-only, attributed to Priya Mam) */}
      <AnimatePresence>
        {noteEntry && (
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/45 p-3 sm:p-4 backdrop-blur-xs"
            onClick={() => !savingNote && setNoteEntry(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={MOTION}
              role="dialog"
              aria-modal="true"
              aria-labelledby="priya-add-note-title"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-[var(--radius-card)] border border-slate-200 bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-200 bg-[var(--c-navy)] px-5 py-4 text-white">
                <div className="min-w-0 pr-2">
                  <h3 id="priya-add-note-title" className={cn(TX.emph, "font-semibold")}>
                    Add Admission Note
                  </h3>
                  <p className={cn(TX.micro, "text-slate-300 truncate")}>
                    {noteEntry.full_name} · {noteEntry.course_title}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingNote}
                  onClick={() => setNoteEntry(null)}
                  aria-label="Close note dialog"
                  className="rounded p-1.5 text-white/70 hover:bg-white/10 hover:text-white"
                >
                  <X size={ICON.md} />
                </button>
              </div>

              <div className="space-y-3.5 p-5">
                {noteEntry.notes && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      Existing Notes (preserved)
                    </p>
                    <div className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-5 text-slate-600">
                      {deskSummary(noteEntry.notes) || "No previous notes"}
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="priya-admission-note-input"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    New Note
                  </label>
                  <textarea
                    id="priya-admission-note-input"
                    rows={4}
                    maxLength={1500}
                    disabled={savingNote}
                    value={noteDraft}
                    onChange={(e) => {
                      setNoteDraft(e.target.value);
                      if (noteError) setNoteError(null);
                    }}
                    placeholder="Type admission note here (will be appended to existing notes)..."
                    className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-[var(--c-blue)] focus:ring-2 focus:ring-[var(--c-blue-ring)] disabled:opacity-50"
                  />
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      Saved with attribution:{" "}
                      <strong className="text-[#12326B]">Notes added by Priya Mam</strong>
                    </span>
                    <span className="font-mono tabular-nums">{noteDraft.trim().length}/1500</span>
                  </div>
                </div>

                {noteError && (
                  <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                    {noteError}
                  </p>
                )}

                <p className="rounded-lg border border-blue-100 bg-blue-50/70 px-3 py-2 text-[11px] text-slate-600">
                  Saving a note appends to admission history only. Admission status, payments, and commissions remain unchanged.
                </p>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={savingNote}
                    onClick={() => setNoteEntry(null)}
                    className={cn(BTN_GHOST_CLS, "min-h-[44px] px-4 text-xs")}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingNote || !noteDraft.trim()}
                    onClick={() => void handleAppendAdmissionNote()}
                    className={cn(BTN_PRIMARY_CLS, "min-h-[44px] px-4 text-xs")}
                  >
                    {savingNote ? (
                      <>
                        <Loader2 size={14} className="animate-spin" /> Saving…
                      </>
                    ) : (
                      "Save Note"
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Update Details Modal */}
      <AnimatePresence>
        {updatingEntry && (
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
            onClick={() => setUpdatingEntry(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={MOTION}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md overflow-hidden rounded-[var(--radius-card)] border border-slate-200 bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-200 bg-[var(--c-navy)] px-5 py-4 text-white">
                <div>
                  <h3 className={cn(TX.emph, "font-semibold")}>
                    Update Details
                  </h3>
                  <p className={cn(TX.micro, "text-slate-300")}>
                    विद्यार्थीको नाम, इमेल, WhatsApp नम्बर वा तोकिएको शुल्कमा कुनै परिवर्तन भएमा यहाँबाट सच्याउनुहोस्।
                  </p>
                </div>
                <button
                  onClick={() => setUpdatingEntry(null)}
                  className="rounded p-1 text-white/70 hover:bg-white/10 hover:text-white"
                >
                  <X size={ICON.md} />
                </button>
              </div>

              <div className="space-y-3 p-5">
                <div>
                  <label
                    className={cn(
                      TX.micro,
                      "mb-1 block font-semibold uppercase text-slate-500"
                    )}
                  >
                    Name
                  </label>
                  <input
                    type="text"
                    value={updName}
                    onChange={(e) => setUpdName(e.target.value)}
                    className={cn(INPUT_CLS, TX.body, "h-9 w-full")}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      className={cn(
                        TX.micro,
                        "mb-1 block font-semibold uppercase text-slate-500"
                      )}
                    >
                      Contact Number
                    </label>
                    <input
                      type="text"
                      value={updPhone}
                      onChange={(e) => setUpdPhone(e.target.value)}
                      className={cn(INPUT_CLS, TX.body, "h-9 w-full font-mono")}
                    />
                  </div>
                  <div>
                    <label
                      className={cn(
                        TX.micro,
                        "mb-1 block font-semibold uppercase text-slate-500"
                      )}
                    >
                      Email
                    </label>
                    <input
                      type="email"
                      value={updEmail}
                      onChange={(e) => setUpdEmail(e.target.value)}
                      className={cn(INPUT_CLS, TX.body, "h-9 w-full")}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      className={cn(
                        TX.micro,
                        "mb-1 block font-semibold uppercase text-slate-500"
                      )}
                    >
                      Locked Fee (Rs)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={updLocked}
                      onChange={(e) => setUpdLocked(e.target.value)}
                      className={cn(INPUT_CLS, TX.body, "h-9 w-full font-mono")}
                    />
                  </div>
                  <div>
                    <label
                      className={cn(
                        TX.micro,
                        "mb-1 block font-semibold uppercase text-slate-500"
                      )}
                    >
                      Verified paid (Rs)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={updatingEntry.paid_amount} readOnly
                      className={cn(INPUT_CLS, TX.body, "h-9 w-full font-mono")}
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
                <button
                  onClick={() => setUpdatingEntry(null)}
                  disabled={savingUpdate}
                  className={cn(BTN_GHOST_CLS, TX.body, "h-8 px-3")}
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveAuditUpdate}
                  disabled={savingUpdate}
                  className={cn(BTN_PRIMARY_CLS, TX.body, "h-8 px-4")}
                >
                  {savingUpdate ? (
                    <Loader2 size={ICON.sm} className="animate-spin" />
                  ) : (
                    <Check size={ICON.sm} />
                  )}{" "}
                  Submit changes
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Admission Entry Modal */}
      <AnimatePresence>
        {addingEntry && (
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
            onClick={() => setAddingEntry(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={MOTION}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md overflow-hidden rounded-[var(--radius-card)] border border-slate-200 bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-200 bg-[var(--c-navy)] px-5 py-4 text-white">
                <div>
                  <h3 className={cn(TX.emph, "font-semibold")}>
                    Add {desk === "online" ? "Online" : "Physical"} Admission
                  </h3>
                  <p className={cn(TX.micro, "text-slate-300")}>
                    Saved unconfirmed. Report zero if unknown, or enter the partial payment for Registrar review.
                  </p>
                </div>
                <button
                  onClick={() => setAddingEntry(false)}
                  className="rounded p-1 text-white/70 hover:bg-white/10 hover:text-white"
                >
                  <X size={ICON.md} />
                </button>
              </div>

              <div className="space-y-3 p-5">
                <div>
                  <label
                    className={cn(
                      TX.micro,
                      "mb-1 block font-semibold uppercase text-slate-500"
                    )}
                  >
                    Name *
                  </label>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Student full name"
                    className={cn(INPUT_CLS, TX.body, "h-9 w-full")}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      className={cn(
                        TX.micro,
                        "mb-1 block font-semibold uppercase text-slate-500"
                      )}
                    >
                      Number *
                    </label>
                    <input
                      type="text"
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                      placeholder="98XXXXXXXX"
                      className={cn(INPUT_CLS, TX.body, "h-9 w-full font-mono")}
                    />
                  </div>
                  <div>
                    <label
                      className={cn(
                        TX.micro,
                        "mb-1 block font-semibold uppercase text-slate-500"
                      )}
                    >
                      Email (optional)
                    </label>
                    <input
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="student@email.com"
                      className={cn(INPUT_CLS, TX.body, "h-9 w-full")}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      className={cn(
                        TX.micro,
                        "mb-1 block font-semibold uppercase text-slate-500"
                      )}
                    >
                      Locked Fee (Rs)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={newLocked}
                      onChange={(e) => setNewLocked(Number(e.target.value))}
                      className={cn(INPUT_CLS, TX.body, "h-9 w-full font-mono")}
                    />
                  </div>
                  <div>
                    <label
                      className={cn(
                        TX.micro,
                        "mb-1 block font-semibold uppercase text-slate-500"
                      )}
                    >
                      Reported (Rs) · Pending review
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={newPaid}
                      onChange={(e) => setNewPaid(Number(e.target.value))}
                      className={cn(INPUT_CLS, TX.body, "h-9 w-full font-mono")}
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
                <button
                  onClick={() => setAddingEntry(false)}
                  disabled={savingAdd}
                  className={cn(BTN_GHOST_CLS, TX.body, "h-8 px-3")}
                >
                  Cancel
                </button>
                <button
                  onClick={handleAddEntry}
                  disabled={savingAdd}
                  className={cn(
                    BTN_PRIMARY_CLS,
                    TX.body,
                    "h-8 px-4 bg-[var(--c-accent)] hover:bg-[var(--c-accent)]/90"
                  )}
                >
                  {savingAdd ? (
                    <Loader2 size={ICON.sm} className="animate-spin" />
                  ) : (
                    <Plus size={ICON.sm} />
                  )}{" "}
                  Save Entry
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Dashboard
// ---------------------------------------------------------------------------

export default function CrmLeadsDashboard() {
  const [commissionOpen, setCommissionOpen] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState("");
  const pinBusyRef = useRef(false);
  const deadline = useRef(0);

  const logout = async () => {
    setIsUnlocked(false);
    setPinBusy(true);
    try {
      const response = await fetch("/api/admissions/logout", { method: "POST", cache: "no-store" });
      if (!response.ok) throw new Error();
      window.location.reload();
    } catch {
      setPinBusy(false);
      setPinError("Locked locally. Logout failed. Reconnect and retry logout.");
    }
  };

  const unlockAdmissions = async (pin: string) => {
    if (pinBusyRef.current || pinBusy || pin.length !== 6) return;

    pinBusyRef.current = true;
    setPinBusy(true);
    setPinError("");

    try {
      const started = Date.now();
      const response = await fetch("/api/admissions/unlock", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });

      setPinInput("");

      if (response.ok) {
        const { lifetime } = await response.json();
        if (!Number.isFinite(lifetime) || lifetime <= 0) throw new Error();
        deadline.current = started + lifetime;
        setCrmShowAll(false);
        setShowAllLeads(false);
        setPage(1);
        setIsUnlocked(true);
      } else if (response.status === 429) {
        setPinError("Too many attempts. Try again later.");
      } else if (response.status === 401) {
        setPinError("Incorrect PIN. Please try again.");
      } else {
        setPinError("Service unavailable. Please try again.");
      }
    } catch {
      setPinInput("");
      setPinError("Connection failed. Please try again.");
    } finally {
      pinBusyRef.current = false;
      setPinBusy(false);
    }
  };

  useEffect(() => {
    let active = true;

    const verify = async () => {
      if (Date.now() >= deadline.current) return lockAdmissions();
      try {
        const response = await fetch("/api/admissions/session", {
          credentials: "same-origin",
          cache: "no-store",
        });

        if (active && response.status === 401 && isUnlocked) {
          lockAdmissions();
        }
      } catch {
        // Temporary connection failure.
      }
    };

    if (!isUnlocked) return;

    const lockAdmissions = () => {
      if (!active || !isUnlocked) return;
      active = false;
      setCrmShowAll(false);
      setShowAllLeads(false);
      setIsUnlocked(false);
      setLeads([]);
      setError(null);
      setPinError("Session expired. Enter your PIN to continue.");
    };

    window.addEventListener(
      "gh-admissions-session-expired",
      lockAdmissions
    );

    const expiry = window.setTimeout(lockAdmissions, Math.max(0, deadline.current - Date.now()));
    window.addEventListener("pageshow", verify);
    const verifyVisible = () => {
      if (document.visibilityState === "visible") verify();
    };
    const timer = window.setInterval(verifyVisible, 300000);
    document.addEventListener("visibilitychange", verifyVisible);

    return () => {
      active = false;
      window.clearTimeout(expiry);
      window.removeEventListener("pageshow", verify);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", verifyVisible);
      window.removeEventListener(
        "gh-admissions-session-expired",
        lockAdmissions
      );
    };
  }, [isUnlocked]);
  const [activeView, setActiveView] = useState<"crm" | "admissions">("crm");
  const [admissionDesk, setAdmissionDesk] = useState<"online" | "physical">(
    "online"
  );

  const [leads, setLeads] = useState<CrmLead[]>([]);
  const [courses, setCourses] = useState<SyllabusRef[]>([]);
  const [schedules, setSchedules] = useState(new Map<number, string>());
  const [activeCourseIds, setActiveCourseIds] = useState<Set<number>>(new Set());
  const [fullLeadCount, setFullLeadCount] = useState<number>(0);
  const coursesRef = useRef<SyllabusRef[]>([]);
  coursesRef.current = courses;
  const leadsAbortRef = useRef<AbortController | null>(null);
  const statsAbortRef = useRef<AbortController | null>(null);
  const leadsSeqRef = useRef(0);
  const statsSeqRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [coursesLoading, setCoursesLoading] = useState(true);
  const [coursesLoaded, setCoursesLoaded] = useState(false);
  const [coursesError, setCoursesError] = useState<string | null>(null);

  const [stats, setStats] = useState<DashboardStats>({
    newLeads: 0,
    contactedToday: 0,
    followupsToday: 0,
    overdue: 0,
    enrolledToday: 0,
    highPriority: 0,
  });

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState<number[]>([]);
  const [priorityFilter, setPriorityFilter] = useState<Priority | "all">("all");
  const [modeFilter, setModeFilter] = useState<LearningMode | "all">("all");
  const [statusFilter, setStatusFilter] = useState<LeadStatus | "all">("all");
  const [hideContacted, setHideContacted] = useState(false);
  const [showPaid, setShowPaid] = useState(false);
  const [showAllLeads, setShowAllLeads] = useState(false);
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>(null);

  useEffect(() => {
    setCrmShowAll(showAllLeads);
  }, [showAllLeads]);

  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);

  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [drawerLeadId, setDrawerLeadId] = useState<number | null>(null);
  const [showCoursesModal, setShowCoursesModal] = useState(false);
  const [pendingIds, setPendingIds] = useState<Set<number>>(new Set());
  const [flashIds, setFlashIds] = useState<Set<number>>(new Set());
  const [callDrafts, setCallDrafts] = useState<Record<number, string>>({});

  const searchInputRef = useRef<HTMLInputElement>(null);

  const markPending = (id: number, on: boolean) =>
    setPendingIds((prev) => {
      const next = new Set(prev);
      on ? next.add(id) : next.delete(id);
      return next;
    });

  const flash = (id: number) => {
    setFlashIds((prev) => new Set(prev).add(id));
    setTimeout(() => {
      setFlashIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, 900);
  };

  const fetchCourses = useCallback(async () => {
    setCoursesLoading(true);
    setCoursesError(null);
    try {
      const [syllabiRes, onlineRes, batchRes] = await Promise.all([
        supabase
          .from("syllabi_v2")
          .select("id, name, description, online_tutors(name)")
          .order("name", { ascending: true }),
        loadDeskRows("online_courses_v2"),
        loadDeskRows("course_batches_v2"),
      ]);
      const hadError = Boolean(syllabiRes.error || onlineRes.error || batchRes.error);
      if (!onlineRes.error && !batchRes.error) {
        setSchedules(classSchedules(
          (onlineRes.data ?? []) as Parameters<typeof classSchedules>[0],
          (batchRes.data ?? []) as Parameters<typeof classSchedules>[1],
        ));
      }
      if (!syllabiRes.error && syllabiRes.data) {
        setCourses(syllabiRes.data as unknown as SyllabusRef[]);
      }
      if (!onlineRes.error && Array.isArray(onlineRes.data)) {
        const activeSet = new Set<number>();
        for (const row of onlineRes.data as { syllabus_id?: number; is_active?: boolean }[]) {
          if (row.is_active && typeof row.syllabus_id === "number") {
            activeSet.add(row.syllabus_id);
          }
        }
        setActiveCourseIds(activeSet);
      }
      if (hadError) {
        const msg =
          syllabiRes.error?.message ||
          onlineRes.error?.message ||
          batchRes.error?.message ||
          "Unable to load course catalog.";
        setCoursesError(msg);
      } else {
        setCoursesLoaded(true);
      }
    } catch {
      setCoursesError("Connection error while loading courses. Please retry.");
    } finally {
      setCoursesLoading(false);
    }
  }, []);

  // Apply identical restrictions to page rows and each KPI count.
  const applySharedFilters = useCallback(
    <
      T extends {
        or: (s: string) => T;
        eq: (c: string, v: unknown) => T;
        is: (c: string, v: null) => T;
      }
    >(
      query: T,
      opts: { applyHideContacted: boolean }
    ): T => {
      let q = query;
      if (courseFilter.length > 0) {
        const idList = courseFilter.join(",");
        q = q.or(
          `course_id.in.(${idList}),interested_course_ids.ov.{${idList}}`
        );
      }
      if (priorityFilter !== "all") q = q.eq("priority", priorityFilter);
      if (modeFilter !== "all") q = q.eq("learning_mode", modeFilter);
      if (statusFilter !== "all") q = q.eq("lead_status", statusFilter);
      if (opts.applyHideContacted && hideContacted) {
        q = q.is("last_contacted_at", null);
      }
      if (!showPaid) q = q.or("payment_status.neq.paid,payment_status.is.null");
      const safeTerm = debouncedSearch.replace(/[(),*\\\x00-\x1f]/g, " ").trim().slice(0, 100);
      if (safeTerm) {
        const matchedCourseIds = coursesRef.current
          .filter((c) => c.name.toLowerCase().includes(safeTerm.toLowerCase()))
          .map((c) => c.id);
        const courseClause =
          matchedCourseIds.length > 0
            ? `,course_id.in.(${matchedCourseIds.join(",")})`
            : "";
        q = q.or(`name.ilike.*${safeTerm}*,phone_number.ilike.*${safeTerm}*${courseClause}`);
      }
      return q;
    },
    [
      courseFilter,
      priorityFilter,
      modeFilter,
      statusFilter,
      hideContacted,
      showPaid,
      debouncedSearch,
    ]
  );

  const applyQuickFilter = useCallback(
    <
      T extends {
        eq: (c: string, v: unknown) => T;
        gte: (c: string, v: unknown) => T;
        lt: (c: string, v: unknown) => T;
      }
    >(
      query: T
    ): T => {
      let q = query;
      const startToday = startOfTodayIso();
      const todayStr = todayInputValue();
      if (quickFilter === "new") q = q.eq("lead_status", "new");
      if (quickFilter === "contactedToday") {
        q = q.gte("last_contacted_at", startToday);
      }
      if (quickFilter === "followupsToday") {
        q = q.eq("follow_up_date", todayStr);
      }
      if (quickFilter === "overdue") q = q.lt("follow_up_date", todayStr);
      if (quickFilter === "enrolledToday") {
        q = q.eq("lead_status", "enrolled").gte("updated_at", startToday);
      }
      return q;
    },
    [quickFilter]
  );

  const fetchLeads = useCallback(async () => {
    setCrmShowAll(showAllLeads);
    leadsAbortRef.current?.abort();
    const controller = new AbortController();
    leadsAbortRef.current = controller;
    const seq = ++leadsSeqRef.current;

    setLoading(true);
    setError(null);
    const maxPage = !showAllLeads && !debouncedSearch
      ? Math.max(1, Math.floor(INITIAL_LEAD_LIMIT / PAGE_SIZE))
      : Number.MAX_SAFE_INTEGER;
    const safePage = Math.min(page, maxPage);
    const from = (safePage - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    let query = supabase
      .from("crm_leads")
      .select(deskFields.crm_leads, {
        count: "exact",
      })
      .order("last_contacted_at", {
        ascending: sortDir === "asc",
        nullsFirst: sortDir === "asc",
      })
      .range(from, to)
      .abortSignal(controller.signal);

    query = applySharedFilters(query as any, { applyHideContacted: true }) as any;
    query = applyQuickFilter(query as any) as any;

    try {
      const { data, error, count } = await query;
      if (controller.signal.aborted || seq !== leadsSeqRef.current) return;
      if (error) {
        const rawMsg = error.message || "";
        const friendlyMsg = /session required|unauthorized|401/i.test(rawMsg)
          ? "Your frontdesk session expired. Please unlock again."
          : /timed out|504|timeout/i.test(rawMsg)
            ? "Request timed out while loading leads. Please retry."
            : /forbidden|invalid query|invalid origin|403/i.test(rawMsg)
              ? "Permission or filter validation error while loading leads."
              : rawMsg || "Unable to load leads. Please retry.";
        setError(friendlyMsg);
      } else {
        setLeads((data ?? []) as unknown as CrmLead[]);
        const nextCount = count ?? 0;
        setTotalCount(nextCount);
        const serverFull = getLastCrmFullCount();
        if (!showAllLeads && !debouncedSearch && serverFull !== null) {
          setFullLeadCount(serverFull);
        } else {
          setFullLeadCount(nextCount);
        }
      }
    } catch {
      if (controller.signal.aborted || seq !== leadsSeqRef.current) return;
      setError("Network error while loading leads. Check your connection and retry.");
    } finally {
      if (!controller.signal.aborted && seq === leadsSeqRef.current) {
        setLoading(false);
      }
    }
  }, [sortDir, page, showAllLeads, debouncedSearch, applySharedFilters, applyQuickFilter]);

  const fetchStats = useCallback(async () => {
    setCrmShowAll(showAllLeads);
    statsAbortRef.current?.abort();
    const controller = new AbortController();
    statsAbortRef.current = controller;
    const seq = ++statsSeqRef.current;

    const startToday = startOfTodayIso();
    const todayStr = todayInputValue();
    const safeTerm = debouncedSearch.replace(/[(),*\\\x00-\x1f]/g, " ").trim().slice(0, 100);
    const matchedCourseIds = safeTerm
      ? coursesRef.current
          .filter((c) => c.name.toLowerCase().includes(safeTerm.toLowerCase()))
          .map((c) => c.id)
      : [];

    const params = new URLSearchParams({
      startToday,
      todayStr,
      priority: priorityFilter,
      mode: modeFilter,
      status: statusFilter,
      showPaid: showPaid ? "1" : "0",
      showAll: showAllLeads ? "1" : "0",
    });
    if (courseFilter.length > 0) params.set("courseIds", courseFilter.join(","));
    if (safeTerm) params.set("search", safeTerm);
    if (matchedCourseIds.length > 0) params.set("searchCourseIds", matchedCourseIds.join(","));

    try {
      const response = await fetch(`/api/admissions/crm-stats?${params.toString()}`, {
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      });
      if (response.status === 401) {
        window.dispatchEvent(new Event("gh-admissions-session-expired"));
        return;
      }
      if (!response.ok) return;
      const body = await response.json();
      if (controller.signal.aborted || seq !== statsSeqRef.current) return;
      setStats({
        newLeads: Number(body?.newLeads) || 0,
        contactedToday: Number(body?.contactedToday) || 0,
        followupsToday: Number(body?.followupsToday) || 0,
        overdue: Number(body?.overdue) || 0,
        enrolledToday: Number(body?.enrolledToday) || 0,
        highPriority: Number(body?.highPriority) || 0,
      });
    } catch {
      // Ignored if aborted or transient; never triggers reload loop.
    }
  }, [
    courseFilter,
    priorityFilter,
    modeFilter,
    statusFilter,
    showPaid,
    showAllLeads,
    debouncedSearch,
  ]);

  const refreshAll = useCallback(async () => {
    // Automatic CRM deletion disabled.
    await Promise.all([fetchLeads(), fetchStats()]);
  }, [fetchLeads, fetchStats]);

  // 1. Load course list ONCE after unlock (never re-runs on pagination/filter changes)
  useEffect(() => {
    if (!isUnlocked) return;
    void fetchCourses();
  }, [isUnlocked, fetchCourses]);

  // 2. Load current 50-lead page when unlocked or query parameters change
  useEffect(() => {
    if (!isUnlocked) return;
    void fetchLeads();
    return () => {
      leadsAbortRef.current?.abort();
    };
  }, [isUnlocked, fetchLeads]);

  // 3. Load KPI counts when unlocked or shared filters change (NOT on page/sort changes)
  useEffect(() => {
    if (!isUnlocked) return;
    void fetchStats();
    return () => {
      statsAbortRef.current?.abort();
    };
  }, [isUnlocked, fetchStats]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filterSignature = JSON.stringify([
    sortDir,
    courseFilter,
    showPaid,
    priorityFilter,
    modeFilter,
    statusFilter,
    hideContacted,
    showAllLeads,
    debouncedSearch,
    quickFilter,
  ]);
  const prevFilterSignature = useRef(filterSignature);
  useEffect(() => {
    if (prevFilterSignature.current !== filterSignature) {
      prevFilterSignature.current = filterSignature;
      setPage(1);
    }
  }, [filterSignature]);

  const effectiveTotalCount =
    !showAllLeads && !debouncedSearch
      ? Math.min(totalCount, INITIAL_LEAD_LIMIT)
      : totalCount;
  const totalPages = Math.max(1, Math.ceil(effectiveTotalCount / PAGE_SIZE));
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [totalPages, page]);
  const goToPage = (p: number) => {
    if (p < 1 || p > totalPages || p === page) return;
    setPage(p);
  };
  const courseMap = useMemo(() => {
    const m = new Map<number, SyllabusRef>();
    courses.forEach((c) => m.set(c.id, c));
    return m;
  }, [courses]);

  // Mutations
  const [saveError, setSaveError] = useState("");
  const savingRows = useRef(new Set<number>());
  // Commit only the changed row after acknowledgement. A failure must never
  // roll back a successful edit made on another row while this was in flight.
  const saveLead = async (id: number, change: Partial<CrmLead>, payload: object = change) => {
    if (savingRows.current.has(id)) return false;
    savingRows.current.add(id);
    markPending(id, true);
    setSaveError("");
    try {
      const { error } = await supabase.from("crm_leads").update(payload).eq("id", id);
      if (error) throw error;
      setLeads(cur => cur.map(row => row.id === id ? { ...row, ...change } : row));
      flash(id);
      void fetchStats();
      return true;
    } catch {
      setSaveError("Could not save the change. The previous value was kept. Check for a duplicate course assignment or retry.");
      return false;
    } finally {
      savingRows.current.delete(id);
      markPending(id, false);
    }
  };

  const addCallNote = async (id: number, note: string, contacted = false) => {
    const lead = leads.find(row => row.id === id);
    if (!lead) return false;
    const addition = { id: crypto.randomUUID(), note, created_at: new Date().toISOString() };
    return saveLead(id, {
      call_notes: [...(lead.call_notes ?? []), addition],
      ...(contacted ? {
        last_contacted_at: addition.created_at,
        lead_status: lead.lead_status === "new" ? "contacted" as const : lead.lead_status,
      } : {}),
    }, { call_note: addition, contacted });
  };

  const updateCallDraft = (id: number, value: string) =>
    setCallDrafts(prev => ({ ...prev, [id]: value }));

  const submitCallLog = async (id: number) => {
    const note = callDrafts[id]?.trim();
    if (note && await addCallNote(id, note, true)) updateCallDraft(id, "");
  };

  const handleCopyPhone = (e: React.MouseEvent, raw: string | null) => {
    e.stopPropagation();
    if (!raw) return;
    let digits = raw.replace(/\D/g, "");
    if (digits.length === 10) {
      digits = "+977" + digits;
    } else if (digits.startsWith("977") && digits.length > 3) {
      digits = "+" + digits;
    } else {
      digits = "+977" + digits;
    }
    navigator.clipboard.writeText(digits);
  };

  const deleteLead = async (id: number) => {
    if (
      !window.confirm(
        "Are you sure you want to delete this lead? This action cannot be undone."
      )
    )
      return;
    markPending(id, true);
    const { error } = await supabase.from("crm_leads").delete().eq("id", id);
    if (!error) {
      setLeads((cur) => cur.filter((l) => l.id !== id));
      setTotalCount((prev) => prev - 1);
      fetchStats();
    } else {
      alert("Failed to delete lead: " + error.message);
    }
    markPending(id, false);
  };

  const visibleLeads = useMemo(
    () => leads.map((lead, index) => ({ lead, index })),
    [leads]
  );

  const activeFilterCount =
    (courseFilter.length > 0 ? 1 : 0) +
    (priorityFilter !== "all" ? 1 : 0) +
    (showPaid ? 1 : 0) +
    (modeFilter !== "all" ? 1 : 0) +
    (statusFilter !== "all" ? 1 : 0) +
    (hideContacted ? 1 : 0) +
    (showAllLeads ? 1 : 0);

  const clearFilters = () => {
    setCourseFilter([]);
    setPriorityFilter("all");
    setShowPaid(false);
    setModeFilter("all");
    setStatusFilter("all");
    setHideContacted(false);
    setShowAllLeads(false);
    setSearch("");
    setQuickFilter(null);
  };

  const QUICK_FILTER_LABELS: Record<Exclude<QuickFilter, null>, string> = {
    new: "New leads",
    contactedToday: "Contacted today",
    followupsToday: "Follow-ups today",
    overdue: "Overdue",
    enrolledToday: "Enrolled today",
  };
  const toggleQuickFilter = (qf: Exclude<QuickFilter, null>) =>
    setQuickFilter((cur) => (cur === qf ? null : qf));

  const getFilterSummary = () => {
    const hasFilters = activeFilterCount > 0 || quickFilter || search.trim();
    if (!hasFilters) {
      return fullLeadCount > INITIAL_LEAD_LIMIT
        ? `Showing latest ${INITIAL_LEAD_LIMIT.toLocaleString()} of ${fullLeadCount.toLocaleString()} leads ordered by creation date.`
        : `Showing all ${totalCount.toLocaleString()} leads ordered by creation date.`;
    }
    let text = "You are viewing ";
    if (quickFilter) {
      text += QUICK_FILTER_LABELS[quickFilter].toLowerCase() + " ";
    } else {
      if (statusFilter !== "all") {
        text +=
          STATUS_META.find((o) => o.value === statusFilter)?.label.toLowerCase() +
          " status ";
      }
      if (hideContacted) text += "uncontacted ";
      text += "leads ";
    }
    const conditions: string[] = [];
    if (courseFilter.length > 0) {
      const names = courseFilter
        .map((id) => courseMap.get(id)?.name)
        .filter(Boolean);
      if (names.length > 0) conditions.push(`for ${names.join(", ")}`);
    }
    if (priorityFilter !== "all") {
      conditions.push(
        `${PRIORITY_META.find((o) => o.value === priorityFilter)?.label.toLowerCase()} priority`
      );
    }
    if (modeFilter !== "all") {
      conditions.push(
        `in ${MODE_META.find((o) => o.value === modeFilter)?.label.toLowerCase()} mode`
      );
    }
    if (showPaid) conditions.push(`including paid numbers`);
    if (showAllLeads) {
      conditions.push(`across all ${totalCount.toLocaleString()} leads`);
    }
    if (conditions.length > 0) text += conditions.join(", ");
    if (search.trim()) text += ` matching "${search.trim()}" across all leads`;
    return text + ".";
  };

  const rangeStart = effectiveTotalCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, effectiveTotalCount);
  const pageNumbers = getPageNumbers(page, totalPages);
  const drawerLead =
    drawerLeadId != null ? leads.find((l) => l.id === drawerLeadId) ?? null : null;

  if (!isUnlocked) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#F0F4FA] px-4 py-8 overflow-y-auto text-[#111827]">
        <style jsx global>{`
          ${TOKENS_STYLE}
          body {
            overflow: hidden;
          }
        `}</style>
        <div className="relative flex w-full max-w-[380px] flex-col items-center rounded-2xl border border-[#DCE3ED] bg-white p-6 sm:p-8 shadow-lg">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-[#12326B] text-white">
            <Lock size={26} />
          </div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B44209]">
            GyanHub Admissions Desk
          </p>
          <h1 className="mt-1 mb-1.5 text-xl sm:text-2xl font-bold text-[#111827] text-center">
            Restricted Access
          </h1>
          <p className="mb-6 text-center text-sm text-[#5B6472]">
            Enter your 6-digit PIN to open the admissions and CRM workspace.
          </p>
          <label htmlFor="admissions-pin-input" className="sr-only">
            6-digit admissions desk PIN
          </label>
          <input
            id="admissions-pin-input"
            type="password"
            autoFocus
            maxLength={6}
            value={pinInput}
            disabled={pinBusy}
            inputMode="numeric"
            aria-invalid={Boolean(pinError)}
            aria-describedby={pinError ? "admissions-pin-error" : undefined}
            onChange={(e) => {
              const val = e.target.value.replace(/\D/g, "");
              setPinInput(val);
              if (val.length === 6) void unlockAdmissions(val);
            }}
            className="h-12 w-full rounded-xl border border-[#94A3B8] bg-[#F7F9FC] px-4 text-center text-2xl tracking-[0.5em] text-[#111827] outline-none transition-all placeholder:text-[#94A3B8] focus:border-[#12326B] focus:ring-2 focus:ring-[#2563C9]/40"
            placeholder="••••••"
          />
          {pinBusy && (
            <p role="status" className="mt-3 flex items-center justify-center gap-2 text-sm font-medium text-[#12326B]">
              <Loader2 size={15} className="animate-spin" />
              Verifying PIN…
            </p>
          )}
          {pinError && (
            <div
              id="admissions-pin-error"
              role="alert"
              className="mt-3 w-full rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#991B1B] space-y-2"
            >
              <p className="flex items-start gap-2 break-words font-medium">
                <AlertTriangle size={16} className="shrink-0 mt-0.5 text-[#B91C1C]" />
                <span>{pinError}</span>
              </p>
              {pinError.startsWith("Locked locally") && (
                <button
                  type="button"
                  onClick={logout}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-[#FCA5A5] bg-white px-3 py-2 text-sm font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
                >
                  Retry logout
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="crm-scroll-shell fixed inset-0 z-[999] flex h-screen w-screen flex-col overflow-hidden bg-[#F7F8FA] font-[Inter,ui-sans-serif,system-ui]">
      <style jsx global>{`
        ${TOKENS_STYLE}
        body {
          overflow: hidden;
        }
        body > header:not(.crm-shell-header),
        body > nav,
        body > footer:not(.crm-shell-header),
        [data-site-chrome],
        #site-navbar,
        #site-footer,
        .site-header,
        .site-footer {
          display: none !important;
        }
        .crm-scroll-shell {
          -webkit-font-smoothing: antialiased;
          text-rendering: optimizeLegibility;
        }
        .crm-scroll-shell ::-webkit-scrollbar {
          width: 9px;
          height: 9px;
        }
        .crm-scroll-shell ::-webkit-scrollbar-track {
          background: transparent;
        }
        .crm-scroll-shell ::-webkit-scrollbar-thumb {
          background-color: rgba(30, 58, 138, 0.22);
          border-radius: 9999px;
          border: 2px solid transparent;
          background-clip: content-box;
        }
        .crm-scroll-shell ::-webkit-scrollbar-thumb:hover {
          background-color: rgba(30, 58, 138, 0.4);
          background-clip: content-box;
        }
      `}</style>

      {/* Header */}
      <header className="crm-shell-header relative shrink-0 overflow-hidden border-b border-slate-200 bg-[var(--c-navy)]">
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.06]"
          aria-hidden
        >
          <defs>
            <pattern
              id="bp-grid"
              width="28"
              height="28"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M28 0H0V28"
                fill="none"
                stroke="white"
                strokeWidth="0.75"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#bp-grid)" />
        </svg>
        <div
          className="pointer-events-none absolute -left-10 -top-24 h-56 w-56 rounded-full opacity-20 blur-3xl"
          style={{
            background: "radial-gradient(circle, var(--c-accent), transparent 70%)",
          }}
        />
        <div
          className="pointer-events-none absolute -right-16 -bottom-24 h-64 w-64 rounded-full opacity-20 blur-3xl"
          style={{
            background: "radial-gradient(circle, #38BDF8, transparent 70%)",
          }}
        />
        <div className="relative mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-4 px-6 py-5">
          <div>
            <p
              className={cn(
                TX.micro,
                "flex items-center gap-1.5 font-mono uppercase tracking-[0.14em] text-[var(--c-accent)]"
              )}
            >
              <Sparkles size={ICON.sm} /> GyanHub · Lead Handler
            </p>
            <h1
              className={cn(
                TX.title,
                "mt-1 bg-gradient-to-r from-white to-slate-300 bg-clip-text font-[Space_Grotesk,ui-sans-serif] font-semibold text-transparent"
              )}
            >
              Priya Mam Dashboard
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <KpiCard
              label="New Leads"
              value={stats.newLeads}
              icon={<UserPlus size={ICON.md} />}
              accent="#34D399"
              onClick={() => {
                setActiveView("crm");
                toggleQuickFilter("new");
              }}
              active={activeView === "crm" && quickFilter === "new"}
            />
            <KpiCard
              label="Courses"
              value={
                coursesLoaded || courses.length > 0
                  ? courses.filter(c => activeCourseIds.has(c.id)).length
                  : coursesLoading
                    ? "…"
                    : "—"
              }
              icon={<BookOpen size={ICON.md} />}
              accent="#A78BFA"
              onClick={() => setShowCoursesModal(true)}
            />
            <KpiCard
              label="Contacted today"
              value={stats.contactedToday}
              icon={<PhoneCall size={ICON.md} />}
              accent="#38BDF8"
              onClick={() => {
                setActiveView("crm");
                toggleQuickFilter("contactedToday");
              }}
              active={activeView === "crm" && quickFilter === "contactedToday"}
            />
            <KpiCard
              label="Follow-ups today"
              value={stats.followupsToday}
              icon={<CalendarClock size={ICON.md} />}
              accent="#FBBF24"
              onClick={() => {
                setActiveView("crm");
                toggleQuickFilter("followupsToday");
              }}
              active={activeView === "crm" && quickFilter === "followupsToday"}
            />
            <KpiCard
              label="Overdue"
              value={stats.overdue}
              icon={<AlertTriangle size={ICON.md} />}
              accent="#FB7185"
              onClick={() => {
                setActiveView("crm");
                toggleQuickFilter("overdue");
              }}
              active={activeView === "crm" && quickFilter === "overdue"}
            />
            {stats.enrolledToday > 0 && (
              <KpiCard
                label="Enrolled today"
                value={stats.enrolledToday}
                icon={<CheckCircle2 size={ICON.md} />}
                accent="#34D399"
                onClick={() => {
                  setActiveView("crm");
                  toggleQuickFilter("enrolledToday");
                }}
                active={activeView === "crm" && quickFilter === "enrolledToday"}
              />
            )}

            <button
              type="button"
              className="shrink-0 min-h-[44px] rounded-xl bg-[#F26B1D] hover:bg-[#D95E14] px-3.5 py-2 text-sm font-bold text-white"
              onClick={() => setCommissionOpen(true)}
            >
              My Commission
            </button>
            {/* Admission KPI / Mode Card in Header */}
            <button
              type="button"
              aria-pressed={activeView === "admissions"}
              onClick={() =>
                setActiveView((v) => (v === "crm" ? "admissions" : "crm"))
              }
              title={
                activeView === "admissions"
                  ? "Return to CRM Leads"
                  : `Open Admissions (${
                      admissionDesk === "online" ? "Online" : "Physical"
                    })`
              }
              className={cn(
                "group flex items-center gap-3 rounded-[var(--radius-card)] border px-3.5 py-2.5 text-left transition-all duration-150 cursor-pointer hover:-translate-y-0.5",
                activeView === "admissions"
                  ? "border-[var(--c-accent)] bg-[var(--c-accent)]/20 shadow-[0_8px_20px_-8px_rgba(0,0,0,0.5)]"
                  : "border-white/15 bg-white/[0.06] hover:border-[var(--c-accent)]/60 hover:bg-white/[0.10]"
              )}
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] transition-transform duration-150 group-hover:scale-110"
                style={{
                  background: "linear-gradient(135deg, #F9731633, #F9731614)",
                  color: "#F97316",
                }}
              >
                <GraduationCap size={ICON.md} />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p
                    className={cn(
                      TX.emph,
                      "font-semibold leading-none text-white"
                    )}
                  >
                    Admission
                  </p>
                  <span
                    className={cn(
                      TX.micro,
                      "inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono font-semibold uppercase leading-none",
                      admissionDesk === "online"
                        ? "bg-sky-500/20 text-sky-300 ring-1 ring-inset ring-sky-400/30"
                        : "bg-orange-500/25 text-orange-300 ring-1 ring-inset ring-orange-400/30"
                    )}
                  >
                    {admissionDesk === "online" ? (
                      <>
                        <Globe2 size={9} /> Online
                      </>
                    ) : (
                      <>
                        <Building2 size={9} /> Physical
                      </>
                    )}
                  </span>
                </div>
                <p
                  className={cn(
                    TX.micro,
                    "mt-1 truncate uppercase tracking-wide text-slate-300"
                  )}
                >
                  {activeView === "admissions"
                    ? "Active · Click for CRM"
                    : `${admissionDesk} batches`}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={refreshAll}
              aria-label="Refresh dashboard data"
              className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-white/15 text-white/90 transition-colors duration-150 hover:border-white/30 hover:bg-white/10 hover:text-white"
              title="Refresh"
            >
              <RefreshCcw
                size={ICON.md}
                className={loading ? "animate-spin" : ""}
              />
            </button>
          </div>
        </div>
      </header>

      <Modal
        open={commissionOpen}
        onClose={() => setCommissionOpen(false)}
        title="My Commission"
        size="lg"
      >
        <CommissionDashboard />
      </Modal>
      {/* Main Content */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {activeView === "admissions" ? (
          <AdmissionsView
            desk={admissionDesk}
            onSwitchDesk={setAdmissionDesk}
            onBackToCrm={() => setActiveView("crm")}
            onAfterAdmissionMutation={refreshAll}
          />
        ) : (
          <>
            <div className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
              <div className="mx-auto flex max-w-[1500px] flex-col gap-2 px-6 py-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-1.5 pr-1 text-slate-400">
                    <SlidersHorizontal size={ICON.md} />
                  </div>
                  <div className="w-52">
                    <CourseMultiSelect
                      courses={courses}
                      activeCourseIds={activeCourseIds}
                      selected={courseFilter}
                      onChange={ids => { setCourseFilter(ids); setPage(1); }}
                      placeholder="All Courses"
                    />
                  </div>
                  <PillSelect
                    label="Status"
                    value={statusFilter}
                    options={STATUS_META}
                    onChange={setStatusFilter}
                  />
                  <PillSelect
                    label="Priority"
                    value={priorityFilter}
                    options={PRIORITY_META}
                    onChange={setPriorityFilter}
                  />
                  <PillSelect
                    label="Mode"
                    value={modeFilter}
                    options={MODE_META}
                    onChange={setModeFilter}
                  />

                  <button
                    onClick={() => setHideContacted((h) => !h)}
                    className={cn(
                      BTN_GHOST_CLS,
                      TX.body,
                      "h-9 px-3",
                      hideContacted &&
                        "border-[var(--c-blue)] bg-[var(--c-blue-soft)] text-[var(--c-blue)] hover:border-[var(--c-blue)]"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border transition-colors duration-150",
                        hideContacted
                          ? "border-[var(--c-blue)] bg-[var(--c-blue)]"
                          : "border-slate-300"
                      )}
                    >
                      {hideContacted && (
                        <Check size={10} className="text-white" strokeWidth={3} />
                      )}
                    </span>{" "}
                    Hide contacted
                  </button>

                  <button
                    onClick={() => setShowPaid((p) => !p)}
                    className={cn(
                      BTN_GHOST_CLS,
                      TX.body,
                      "h-9 px-3",
                      showPaid &&
                        "border-[var(--c-blue)] bg-[var(--c-blue-soft)] text-[var(--c-blue)] hover:border-[var(--c-blue)]"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border transition-colors duration-150",
                        showPaid
                          ? "border-[var(--c-blue)] bg-[var(--c-blue)]"
                          : "border-slate-300"
                      )}
                    >
                      {showPaid && (
                        <Check size={10} className="text-white" strokeWidth={3} />
                      )}
                    </span>{" "}
                    Show paid numbers
                  </button>

                  <button
                    type="button"
                    aria-pressed={showAllLeads}
                    onClick={() => setShowAllLeads((v) => !v)}
                    title={`Load all available leads beyond the initial ${INITIAL_LEAD_LIMIT.toLocaleString()} records`}
                    className={cn(
                      BTN_GHOST_CLS,
                      TX.body,
                      "min-h-[40px] px-3",
                      showAllLeads &&
                        "border-[var(--c-blue)] bg-[var(--c-blue-soft)] text-[var(--c-blue)] hover:border-[var(--c-blue)]"
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border transition-colors duration-150",
                        showAllLeads
                          ? "border-[var(--c-blue)] bg-[var(--c-blue)]"
                          : "border-slate-300"
                      )}
                    >
                      {showAllLeads && (
                        <Check size={10} className="text-white" strokeWidth={3} />
                      )}
                    </span>{" "}
                    Show All Leads
                    <span className="ml-1.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                      {showAllLeads
                        ? `(All ${fullLeadCount.toLocaleString()})`
                        : fullLeadCount > INITIAL_LEAD_LIMIT
                        ? `(Latest ${effectiveTotalCount.toLocaleString()} of ${fullLeadCount.toLocaleString()})`
                        : `(${fullLeadCount.toLocaleString()})`}
                    </span>
                  </button>

                  <button
                    title={sortDir === "asc" ? "Oldest first, never contacted first" : "Newest first, never contacted last"}
                    onClick={() =>
                      setSortDir((d) => (d === "asc" ? "desc" : "asc"))
                    }
                    className={cn(BTN_GHOST_CLS, TX.body, "h-9 px-3")}
                  >
                    {sortDir === "desc" ? (
                      <ArrowDown size={ICON.sm} />
                    ) : (
                      <ArrowUp size={ICON.sm} />
                    )}{" "}
                    Last Contacted
                  </button>

                  {quickFilter && (
                    <span
                      className={cn(
                        TX.body,
                        "flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] bg-[var(--c-blue-soft)] px-3 font-medium text-[var(--c-blue)] ring-1 ring-inset ring-[var(--c-blue-ring)]"
                      )}
                    >
                      <Sparkles size={ICON.sm} />
                      {QUICK_FILTER_LABELS[quickFilter]}
                      <button
                        onClick={() => setQuickFilter(null)}
                        className="ml-0.5 rounded-full p-0.5 transition-colors duration-150 hover:bg-[var(--c-blue)]/10"
                        title="Clear quick filter"
                      >
                        <X size={ICON.sm} />
                      </button>
                    </span>
                  )}

                  {activeFilterCount > 0 && (
                    <button
                      onClick={clearFilters}
                      className={cn(
                        TX.body,
                        "flex h-9 items-center gap-1 rounded-[var(--radius-control)] px-2.5 font-medium text-slate-400 transition-colors duration-150 hover:text-slate-600"
                      )}
                    >
                      <X size={ICON.sm} /> Clear ({activeFilterCount})
                    </button>
                  )}

                  <div className="relative ml-auto w-full sm:w-72">
                    <Search
                      size={ICON.sm}
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      ref={searchInputRef}
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search name, phone, course…"
                      className={cn(INPUT_CLS, TX.body, "w-full pl-8 pr-16")}
                    />
                    <span
                      className={cn(
                        TX.micro,
                        "pointer-events-none absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-medium text-slate-400"
                      )}
                    >
                      <Command size={10} />K
                    </span>
                  </div>
                </div>

                {(activeFilterCount > 0 || quickFilter || search.trim()) && (
                  <div
                    className={cn(
                      TX.dense,
                      "flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--c-blue-soft)] px-3 py-2 text-[var(--c-blue)]"
                    )}
                  >
                    <Sparkles
                      size={ICON.sm}
                      className="text-[var(--c-accent)]"
                    />
                    <span>{getFilterSummary()}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="mx-auto w-full max-w-[1500px] px-4 sm:px-6 py-5 sm:py-6">
              <div className="overflow-hidden rounded-[var(--radius-card)] border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_28px_-16px_rgba(15,23,42,0.15)]">
                {saveError && <p role="alert" className="bg-rose-50 p-3 text-sm text-rose-800">{saveError}</p>}
                {coursesError && (
                  <div
                    role="alert"
                    className={cn(
                      TX.body,
                      "flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-amber-900"
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <AlertTriangle size={ICON.md} /> Partial data warning — could not load active courses: {coursesError}
                    </span>
                    <button
                      type="button"
                      onClick={() => void fetchCourses()}
                      className="min-h-[36px] rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      Retry Courses
                    </button>
                  </div>
                )}
                {error && (
                  <div
                    role="alert"
                    className={cn(
                      TX.body,
                      "flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-4 py-3 text-rose-800"
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <AlertTriangle size={ICON.md} /> Failed to load leads:{" "}
                      {error}
                    </span>
                    <button
                      type="button"
                      onClick={() => void fetchLeads()}
                      className="min-h-[44px] rounded-md border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                    >
                      Retry
                    </button>
                  </div>
                )}

                <div
                  className="gh-table-region w-full"
                  tabIndex={0}
                  role="region"
                  aria-label="CRM leads table"
                >
                  <table className="w-full min-w-[1080px] table-fixed border-collapse text-left">
                    <thead>
                      <tr
                        className={cn(
                          TX.micro,
                          "border-b border-slate-200 bg-slate-50 font-semibold uppercase tracking-wider text-slate-600"
                        )}
                      >
                        <th scope="col" className="w-[38px] px-2 py-2.5">#</th>
                        <th scope="col" className="w-[18%] px-2 py-2.5">Lead</th>
                        <th scope="col" className="w-[180px] px-2 py-2.5">Courses</th>
                        <th scope="col" className="px-2 py-2.5">Notes</th>
                        <th scope="col" className="w-[140px] px-2 py-2.5">Status</th>
                        <th scope="col" className="w-[110px] px-2 py-2.5">Priority</th>
                        <th scope="col" className="w-[100px] px-2 py-2.5">Mode</th>
                        <th scope="col" className="w-[145px] px-2 py-2.5">Follow-up</th>
                        <th scope="col" className="w-[100px] px-2 py-2.5">Activity</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading &&
                        Array.from({ length: 6 }).map((_, i) => (
                          <SkeletonRow key={i} />
                        ))}
                      {!loading && visibleLeads.length === 0 && error && (
                        <tr>
                          <td colSpan={9} className="px-2 py-16 text-center">
                            <AlertTriangle
                              size={26}
                              className="mx-auto mb-2 text-rose-400"
                            />
                            <p
                              className={cn(
                                TX.body,
                                "font-semibold text-rose-700"
                              )}
                            >
                              Unable to load leads
                            </p>
                            <p
                              className={cn(
                                TX.dense,
                                "mt-0.5 text-slate-500"
                              )}
                            >
                              {error}
                            </p>
                            <button
                              type="button"
                              onClick={() => void fetchLeads()}
                              className="mt-3 inline-flex min-h-[38px] items-center rounded-md border border-rose-300 bg-rose-50 px-4 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                            >
                              Retry Loading Leads
                            </button>
                          </td>
                        </tr>
                      )}
                      {!loading && visibleLeads.length === 0 && !error && (
                        <tr>
                          <td colSpan={9} className="px-2 py-16 text-center">
                            <Inbox
                              size={26}
                              className="mx-auto mb-2 text-slate-300"
                            />
                            <p
                              className={cn(
                                TX.body,
                                "font-medium text-slate-500"
                              )}
                            >
                              No leads match these filters
                            </p>
                            <p
                              className={cn(
                                TX.dense,
                                "mt-0.5 text-slate-400"
                              )}
                            >
                              Try clearing a filter or adjusting your search.
                            </p>
                          </td>
                        </tr>
                      )}
                      {!loading &&
                        visibleLeads.map(({ lead, index }) => {
                          const isPending = pendingIds.has(lead.id);
                          const isFlashed = flashIds.has(lead.id);
                          const safePriority = lead.priority ?? "normal";
                          const safeStatus = lead.lead_status ?? "new";
                          const draft = callDrafts[lead.id] ?? "";
                          const followUp = formatFollowUp(lead.follow_up_date);
                          const serialNumber =
                            (page - 1) * PAGE_SIZE + index + 1;
                          const sortedNotes = [...(lead.call_notes ?? [])].sort(
                            (a, b) =>
                              new Date(b.created_at).getTime() -
                              new Date(a.created_at).getTime()
                          );
                          const latestNote = sortedNotes[0];
                          const noteCount = sortedNotes.length;
                          const interestedIds = lead.interested_course_ids ?? [];
                          const scheduleIds = [...new Set([lead.course_id, ...interestedIds])]
                            .filter((id): id is number => typeof id === "number");
                          const railColor = followUp.overdue
                            ? "var(--c-danger)"
                            : safePriority === "high"
                            ? "var(--c-danger)"
                            : safePriority === "low"
                            ? "#CBD5E1"
                            : "var(--c-blue)";

                          return (
                            <React.Fragment key={lead.id}>
                              <tr
                                className={cn(
                                  "border-b border-slate-100 transition-colors duration-150",
                                  isFlashed
                                    ? "bg-emerald-50/60"
                                    : followUp.overdue
                                    ? "bg-rose-50/30 hover:bg-rose-50/60"
                                    : "hover:bg-slate-50/70"
                                )}
                                style={{
                                  boxShadow: `inset 3px 0 0 ${railColor}`,
                                }}
                              >
                                <td className="px-2 py-2.5 align-middle">
                                  <p className={cn(TX.dense, "text-slate-400")}>
                                    {serialNumber}
                                  </p>
                                </td>
                                <td className="px-2 py-2.5 align-middle">
                                  <div className="min-w-0 text-left">
                                    <div className="flex min-w-0 items-center gap-1.5">
                                      <button
                                        onClick={() => setDrawerLeadId(lead.id)}
                                        title="Open lead timeline"
                                        className={cn(
                                          TX.emph,
                                          "flex min-w-0 items-center gap-1 truncate font-mono font-semibold text-slate-800 transition-colors duration-150 hover:text-slate-600"
                                        )}
                                      >
                                        <Phone
                                          size={ICON.sm}
                                          className="shrink-0 text-slate-400"
                                        />
                                        <span className="truncate">
                                          {formatPhone(lead.phone_number)}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        title="Copy phone number"
                                        aria-label={`Copy phone number ${lead.phone_number}`}
                                        onClick={(e) =>
                                          handleCopyPhone(e, lead.phone_number)
                                        }
                                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 transition-colors duration-150 hover:bg-slate-200 hover:text-slate-900"
                                      >
                                        <Copy size={11} />
                                      </button>
                                      <button
                                        type="button"
                                        title="Delete lead"
                                        aria-label={`Delete lead ${lead.name || lead.phone_number}`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          deleteLead(lead.id);
                                        }}
                                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600 transition-colors duration-150 hover:bg-rose-100 hover:text-rose-800"
                                      >
                                        <Trash size={11} />
                                      </button>
                                    </div>
                                    <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5">
                                      <div className="w-full text-[11px] font-semibold text-[#1B3B8B]">
                                        {lead.learning_mode === "physical" || !scheduleIds.length ? "Class starts: Not scheduled" :
                                          scheduleIds.map(id => <div key={id}>
                                            {scheduleIds.length > 1 && (courses.find(c => c.id === id)?.name ?? "#" + id) + " · "}
                                            Class starts: {schedules.get(id) ?? "Not scheduled"}
                                          </div>)}
                                      </div>
                                      <span role="status" className="text-[11px] text-slate-600">{isPending ? "Saving…" : isFlashed ? "Saved" : ""}</span>
                                      {lead.payment_status && (
                                        <span
                                          className={cn(
                                            TX.micro,
                                            "rounded px-1.5 py-0.5 font-medium",
                                            PAYMENT_BADGE[lead.payment_status]
                                          )}
                                        >
                                          {lead.payment_status}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td className="px-2 py-2.5 align-middle">
                                  <select aria-label="Primary course" value={lead.course_id ?? ""} disabled={isPending}
                                    className="mb-1 h-8 w-full rounded border border-slate-200 bg-white px-1 text-xs focus-visible:ring-2 focus-visible:ring-blue-600"
                                    onChange={e => saveLead(lead.id, { course_id: Number(e.target.value) })}>
                                    {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                  </select>
                                  <CourseMultiSelect
                                    disabled={isPending}
                                    courses={courses}
                                    activeCourseIds={activeCourseIds}
                                    selected={interestedIds}
                                    onChange={(ids) =>
                                      saveLead(lead.id, { interested_course_ids: ids })
                                    }
                                    placeholder="Select courses…"
                                    addNewToFront
                                  />
                                </td>
                                <td className="px-2 py-2.5 align-middle">
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    <input
                                      value={draft}
                                      onChange={(e) =>
                                        updateCallDraft(lead.id, e.target.value)
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                          e.preventDefault();
                                          submitCallLog(lead.id);
                                        }
                                      }}
                                      placeholder="फोनमा के कुरा भयो?"
                                      disabled={isPending}
                                      className={cn(
                                        INPUT_CLS,
                                        TX.dense,
                                        "min-w-0 flex-1 w-full"
                                      )}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => submitCallLog(lead.id)}
                                      disabled={isPending || !draft.trim()}
                                      title="Save call log"
                                      aria-label={`Save call log for ${lead.name || lead.phone_number}`}
                                      className={cn(
                                        BTN_PRIMARY_CLS,
                                        "h-9 w-9 shrink-0 bg-[var(--c-accent)] hover:bg-[var(--c-accent)]/90"
                                      )}
                                    >
                                      {isPending ? (
                                        <Loader2
                                          size={ICON.sm}
                                          className="animate-spin"
                                        />
                                      ) : (
                                        <MessageSquarePlus size={ICON.sm} />
                                      )}
                                    </button>
                                  </div>
                                  <button
                                    onClick={() => setDrawerLeadId(lead.id)}
                                    className="mt-1 flex w-full min-w-0 items-start gap-1 text-left transition-colors duration-150 hover:opacity-80"
                                    title="View all notes"
                                  >
                                    {latestNote ? (
                                      <p
                                        className={cn(
                                          TX.micro,
                                          "truncate text-slate-500"
                                        )}
                                      >
                                        <span className="font-medium text-slate-600">
                                          {noteCount === 1
                                            ? "1 note"
                                            : `${noteCount} notes`}
                                          :
                                        </span>{" "}
                                        {latestNote.note}
                                      </p>
                                    ) : (
                                      <p className={cn(TX.micro, "text-slate-400")}>
                                        No notes yet — click to add
                                      </p>
                                    )}
                                  </button>
                                </td>
                                <td className="px-2 py-2.5 align-middle">
                                  <ChipSelect label="Lead status"
                                    value={safeStatus}
                                    options={STATUS_META}
                                    onChange={(v) => saveLead(lead.id, { lead_status: v })}
                                    disabled={isPending}
                                  />
                                </td>
                                <td className="px-2 py-2.5 align-middle">
                                  <ChipSelect label="Lead priority"
                                    value={safePriority}
                                    options={PRIORITY_META}
                                    onChange={(v) =>
                                      saveLead(lead.id, { priority: v })
                                    }
                                    disabled={isPending}
                                  />
                                </td>
                                <td className="px-2 py-2.5 align-middle">
                                  <ChipSelect label="Learning mode"
                                    value={lead.learning_mode ?? "online"}
                                    options={MODE_META}
                                    onChange={(v) =>
                                      saveLead(lead.id, { learning_mode: v })
                                    }
                                    disabled={isPending}
                                  />
                                </td>
                                <td className="px-2 py-2.5 align-middle">
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    <input
                                      type="date"
                                      value={toDateInputValue(
                                        lead.follow_up_date
                                      )}
                                      onChange={(e) =>
                                        saveLead(lead.id, { follow_up_date: e.target.value || null })
                                      }
                                      disabled={isPending}
                                      className={cn(
                                        INPUT_CLS,
                                        TX.dense,
                                        "min-w-0 flex-1 w-full",
                                        followUp.overdue &&
                                          "border-rose-300 text-rose-700"
                                      )}
                                    />
                                    {lead.follow_up_date && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          saveLead(lead.id, { follow_up_date: null })
                                        }
                                        disabled={isPending}
                                        title="Clear follow-up date"
                                        aria-label={`Clear follow-up date for ${lead.name || lead.phone_number}`}
                                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-slate-400 transition-colors duration-150 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                                      >
                                        <X size={ICON.sm} />
                                      </button>
                                    )}
                                  </div>
                                  {lead.follow_up_date && (
                                    <p
                                      className={cn(
                                        TX.micro,
                                        "mt-1 break-words",
                                        followUp.overdue
                                          ? "font-semibold text-rose-700"
                                          : "text-slate-500"
                                      )}
                                    >
                                      {followUp.overdue ? "Overdue · " : ""}
                                      {followUp.dateText}
                                      {followUp.label ? ` (${followUp.label})` : ""}
                                    </p>
                                  )}
                                </td>
                                <td className="px-2 py-2.5 align-middle">
                                  <p
                                    className={cn(
                                      TX.body,
                                      "flex min-w-0 items-center gap-1 truncate text-slate-600"
                                    )}
                                  >
                                    <Clock
                                      size={ICON.sm}
                                      className="shrink-0 text-slate-400"
                                    />
                                    <span className="truncate">
                                      {formatRelative(lead.last_contacted_at)}
                                    </span>
                                  </p>
                                </td>
                              </tr>
                            </React.Fragment>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className={cn(TX.dense, "font-mono text-slate-500")}>
                  Showing {rangeStart.toLocaleString()}–
                  {rangeEnd.toLocaleString()} of {effectiveTotalCount.toLocaleString()}{" "}
                  {!showAllLeads && !debouncedSearch && fullLeadCount > INITIAL_LEAD_LIMIT && (
                    <span className="text-slate-400">
                      (latest {INITIAL_LEAD_LIMIT.toLocaleString()} of {fullLeadCount.toLocaleString()}){" "}
                    </span>
                  )}
                  leads
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => goToPage(page - 1)}
                    disabled={page <= 1 || loading}
                    className={cn(BTN_GHOST_CLS, TX.dense, "h-8 px-2.5")}
                  >
                    <ChevronLeft size={ICON.sm} /> Previous
                  </button>
                  {pageNumbers.map((p, i) =>
                    p === "ellipsis" ? (
                      <span
                        key={`e-${i}`}
                        className={cn(TX.dense, "px-1 text-slate-400")}
                      >
                        …
                      </span>
                    ) : (
                      <button
                        key={p}
                        onClick={() => goToPage(p)}
                        disabled={loading}
                        className={cn(
                          "flex h-8 min-w-[32px] items-center justify-center rounded-[var(--radius-control)] border font-medium transition-colors duration-150 disabled:cursor-not-allowed",
                          TX.dense,
                          p === page
                            ? "border-[var(--c-blue)] bg-[var(--c-blue)] text-white"
                            : "border-slate-300 text-slate-600 hover:border-[var(--c-blue)]/40 hover:text-[var(--c-blue)]"
                        )}
                      >
                        {p}
                      </button>
                    )
                  )}
                  <button
                    onClick={() => goToPage(page + 1)}
                    disabled={page >= totalPages || loading}
                    className={cn(BTN_GHOST_CLS, TX.dense, "h-8 px-2.5")}
                  >
                    Next <ChevronRight size={ICON.sm} />
                  </button>
                </div>
              </div>
              <p
                className={cn(
                  TX.micro,
                  "mt-3 text-center font-mono text-slate-400"
                )}
              >
                Every edit re-syncs{" "}
                <span className="text-slate-500">updated_at</span> automatically.
              </p>
            </div>
          </>
        )}
      </div>

      <footer className="crm-shell-header shrink-0 border-t border-slate-200 bg-[var(--c-navy)]">
        <div
          className={cn(
            TX.dense,
            "mx-auto flex max-w-[1500px] flex-wrap items-center justify-center gap-x-8 gap-y-2 px-6 py-2.5 text-slate-200"
          )}
        >
          <span className="flex items-center gap-1.5">
            <BookOpen size={ICON.sm} className="text-violet-300" />{" "}
            {coursesLoaded || courses.length > 0
              ? `${courses.filter(c => activeCourseIds.has(c.id)).length} active courses`
              : coursesError
                ? "Courses unavailable"
                : "Loading courses…"}
          </span>
          <span className="hidden h-3.5 w-px bg-white/15 sm:block" />
          <span className="flex items-center gap-1.5">
            <UserPlus size={ICON.sm} className="text-emerald-300" />{" "}
            {stats.newLeads} new leads
          </span>
          <span className="hidden h-3.5 w-px bg-white/15 sm:block" />
          <span className="flex items-center gap-1.5">
            <PhoneCall size={ICON.sm} className="text-sky-300" />{" "}
            {stats.contactedToday} contacted today
          </span>
          <span className="hidden h-3.5 w-px bg-white/15 sm:block" />
          <span className="flex items-center gap-1.5">
            <CalendarClock size={ICON.sm} className="text-amber-300" />{" "}
            {stats.followupsToday} follow-ups today
          </span>
          <span className="hidden h-3.5 w-px bg-white/15 sm:block" />
          <span className="flex items-center gap-1.5">
            <AlertTriangle size={ICON.sm} className="text-rose-300" />{" "}
            {stats.overdue} overdue
          </span>
          <span className="hidden h-3.5 w-px bg-white/15 sm:block" />
          <span className="flex items-center gap-1.5">
            <Flame size={ICON.sm} className="text-rose-300" />{" "}
            {stats.highPriority} high priority
          </span>

          {stats.enrolledToday > 0 && (
            <>
              <span className="hidden h-3.5 w-px bg-white/15 sm:block" />
              <span className="flex items-center gap-1.5">
                <CheckCircle2 size={ICON.sm} className="text-emerald-300" />{" "}
                {stats.enrolledToday} enrolled today
              </span>
            </>
          )}

          {activeFilterCount > 0 && (
            <>
              <span className="hidden h-3.5 w-px bg-white/15 sm:block" />
              <span className="text-slate-400">
                · matching current filters, across all pages
              </span>
            </>
          )}
        </div>
      </footer>

      <AnimatePresence>
        {drawerLead && (
          <LeadDrawer
            lead={drawerLead}
            onClose={() => setDrawerLeadId(null)}
            onAddNote={addCallNote}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showCoursesModal && (
          <CoursesModal
            courses={courses.filter(c => activeCourseIds.has(c.id))}
            onClose={() => setShowCoursesModal(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
