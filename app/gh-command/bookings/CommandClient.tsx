"use client";
import { deskSummary, splitDeskNotes } from "@/lib/desk-notes";

import { useCommandRefresh } from "@/lib/use-command-refresh";

import { checkCommandSession, unlockCommand, logoutCommand } from "@/lib/command-session";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Award,
  Building2,
  CalendarDays,
  Clock,
  Copy,
  Edit2,
  ExternalLink,
  FileText,
  Globe2,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Phone,
  Plus,
  Search,
  ShoppingCart,
  Star,
  Trash2,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { createClient } from '@/lib/command-client';

/* ============================================================================
   INTERFACES & HELPERS
============================================================================ */

interface OnlineCourse {
  id: string;
  title: string;
  category: string;
  fee: number;
  discount: number;
  active_batch_no: number;
  duration: string;
  cover_pic: string;
  tutor_name: string;
  is_active: boolean;
  start_datetime: string;
  created_at: string;
}

interface CourseBatch {
  id: string;
  course_id: string;
  course_name: string;
  batch_no: number;
  start_datetime?: string;
  timing?: string;
  online_class_link?: string;
  google_classroom_link?: string;
  whatsapp_group_link?: string;
  is_active: boolean;
  created_at?: string;
}

interface PhysicalCourse {
  id: string;
  title: string;
  course_code: string | null;
  course_image_url: string | null;
  instructor_image_url: string | null;
  category: "Professional Training" | "University Subjects";
  learning_outcomes?: string[] | string | null;
  instructor_name: string | null;
  location: string | null;
  start_date: string | null;
  timing: string | null;
  duration_weeks: number | null;
  price: number;
  discount_price: number | null;
  max_seats: number | null;
  enrolled_count: number | null;
  is_active: boolean;
  tutor_bio: string | null;
  batch_no: number | null;
  created_at: string;
  updated_at: string;
}

interface Enrollment {
  batch_id: string;
  id: string;
  user_id: string;
  course_id: string;
  full_name: string;
  email: string;
  whatsapp_number: string;
  remarks: string;
  status: string;
  created_at: string;
  updated_at?: string;
  course_name: string;
  course_details_url: string;
  locked_price: number;
  starting_date: string;
  confirmed: boolean;
  is_confirmed?: boolean;
  paid_amount: number;
  remaining_amount: number;
  pending_amount: number;
  batch_no: number | null;
  order_id?: string | null;
  order_updated_at?: string | null;
  duplicateInvoice?: boolean;
  notes?: string;
}

interface Order {
  id: string;
  full_name: string;
  email: string;
  contact_number: string;
  order_type: string;
  order_name: string;
  paid_amount: number;
  pending_amount: number;
  locked_price: number;
  screenshot_url: string;
  payment_screenshots: string[];
  status: string;
  created_at: string;
  updated_at?: string;
  user_id?: string;
  enrollment_id?: string;
  leads_id?: string | null;
  bill_no?: string | number | null;
  remaining_amount?: number;
  notes?: string;
}

interface PhysicalLead {
  id: string;
  course_id: string;
  course_code: string;
  course_title: string;
  category: string;
  full_name: string;
  phone: string;
  email: string | null;
  current_education: string | null;
  institution_name: string | null;
  office_location: string;
  source: string;
  status:
    | "new"
    | "contacted"
    | "interested"
    | "follow_up"
    | "booked"
    | "deposit_paid"
    | "enrolled"
    | "cancelled";
  remarks: string | null;
  counselor_notes: string | null;
  assigned_to: string | null;
  follow_up_date: string | null;
  batch_no: number | null;
  is_confirmed: boolean | null;
  start_date?: string | null;
  created_at: string;
  updated_at: string;
  deleted: boolean;
  deleted_at: string | null;
  course_price: number;
  discount_price?: number | null;
  booking_amount?: number | null;
  order_id?: string | null;
  order_updated_at?: string | null;
  duplicateInvoice?: boolean;
  bill_no?: string | number | null;
  locked_price?: number;
  paid_amount?: number;
  pending_amount?: number;
  remaining_amount?: number;
  order_status?: string;
  payment_screenshots?: string[];
  notes?: string;
}

interface Syllabus {
  id: number;
  name: string;
}

type StatusFilterOption =
  | "all"
  | "pending"
  | "confirmed"
  | "confirmed_due"
  | "fully_paid";

interface DueRecordItem {
  id: string;
  courseId: string;
  courseTitle: string;
  batchNo: number | null;
  fullName: string;
  phone: string;
  email: string;
  lockedPrice: number;
  paidAmount: number;
  remainingDue: number;
  orderId?: string | null;
  isConfirmed: boolean;
  notes: string;
}

const SEVENTY_FIVE_DAYS_MS = 75 * 24 * 60 * 60 * 1000;

function toTimestamp(dateStr?: string | null): number {
  if (!dateStr) return 0;
  const ts = new Date(dateStr).getTime();
  return Number.isNaN(ts) ? 0 : ts;
}

function isWithinRecentWindow(ts: number, cutoffTs: number): boolean {
  return ts >= cutoffTs;
}

/* ============================================================================
   GYANHUB BRAND MARK INSIDE FRAME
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
   CUSTOM HOOKS (Supabase & Real-Time Data)
============================================================================ */

function useSupabase() {
  return useMemo(() => createClient(), []);
}

async function fetchAllBookingRows(
  makeQuery: () => any
) {
  const pageSize = 500;
  const rows: any[] = [];

  for (let offset = 0; ; offset += pageSize) {
    const result = await makeQuery()
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (result.error) {
      return { data: null, error: result.error };
    }

    if (!Array.isArray(result.data)) {
      throw new Error("Invalid booking data response.");
    }

    rows.push(...result.data);

    if (result.data.length < pageSize) {
      return { data: rows, error: null };
    }
  }
}
function useOrdersAndEnrollments(supabase: any, enabled: boolean) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);

  const fetchData = useCallback(async () => {
    const [ordRes, enrRes] = await Promise.all([
      fetchAllBookingRows(() =>
        supabase
          .from("orders_v2")
          .select("*")
          .eq("deleted", false)
          .order("created_at", { ascending: false })
      ),
      fetchAllBookingRows(() =>
        supabase
          .from("enrollments_v2")
          .select("*, course_batches_v2(syllabus_id, batch_no)")
          .eq("deleted", false)
          .order("created_at", { ascending: false })
      ),
    ]);

    if (ordRes.error || enrRes.error) {
      console.error(
        "Booking data refresh failed:",
        ordRes.error || enrRes.error
      );
      return;
    }

    if (ordRes.error) console.error("Orders Fetch Error:", ordRes.error);
    if (enrRes.error) console.error("Enrollments Fetch Error:", enrRes.error);

    const fetchedOrders: Order[] = ordRes.data
      ? ordRes.data.map((o: any) => ({
          ...o,
          full_name: o.full_name || "N/A",
          email: o.email || "N/A",
          contact_number: o.whatsapp_number || o.contact_number || "N/A",
          paid_amount: o.paid_amount ?? 0,
          pending_amount: o.pending_amount ?? 0,
          locked_price: o.locked_price ?? 0,
          remaining_amount: Math.max(
            0,
            (o.locked_price ?? 0) - (o.paid_amount ?? 0)
          ),
          leads_id: o.leads_id ?? null,
          bill_no: o.bill_no ?? null,
          order_type: o.order_type || "Online Course",
          order_name: o.order_name || "Course Enrollment",
          payment_screenshots: o.payment_screenshots || [],
          screenshot_url:
            o.payment_screenshots?.length > 0
              ? o.payment_screenshots[o.payment_screenshots.length - 1]
              : o.screenshot_url,
          updated_at: o.updated_at || o.created_at,
          notes: o.notes ?? "",
        }))
      : [];

    setOrders(fetchedOrders);

    if (enrRes.data) {
      setEnrollments(
        enrRes.data.map((e: any) => {
          const linkedOrders = fetchedOrders.filter(
            (o: Order) => o.enrollment_id === e.id
          );
          const linkedOrder = linkedOrders[0];
          const locked = linkedOrder ? Number(linkedOrder.locked_price) : 0;
          const paid = linkedOrder ? Number(linkedOrder.paid_amount) : 0;
          return {
            ...e,
            confirmed:
              e.is_confirmed !== undefined ? e.is_confirmed : e.confirmed,
            course_id:
              e.course_batches_v2?.syllabus_id?.toString() || e.course_id,
            batch_no: e.course_batches_v2?.batch_no ?? e.batch_no ?? null,
            locked_price: locked,
            paid_amount: paid,
            pending_amount: linkedOrder ? Number(linkedOrder.pending_amount) : 0,
            remaining_amount: Math.max(0, locked - paid),
            duplicateInvoice: linkedOrders.length > 1,
            order_id: linkedOrder ? linkedOrder.id : null,
            order_updated_at: linkedOrder
              ? linkedOrder.updated_at || linkedOrder.created_at
              : null,
            notes: linkedOrder?.notes ?? "",
          };
        })
      );
    }
  }, [supabase]);

  useCommandRefresh(enabled, fetchData);

  return { orders, enrollments, refresh: fetchData };
}

function useManualBooking() {
  const attempt = useRef({ body: "", id: "" });
  return async (details: object) => {
    const body = JSON.stringify(details);
    if (body !== attempt.current.body) attempt.current = { body, id: crypto.randomUUID() };
    try {
      const response = await fetch("/gh-command/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...details, request_id: attempt.current.id, note: "" }),
      });
      const result = await response.json();
      if (response.ok && result.ok) {
        attempt.current.body = "";
        return true;
      }
      alert(result.error || "Could not save booking.");
    } catch {
      alert("Could not confirm booking. Retry or refresh to review.");
    }
    return false;
  };
}

function useCoursesAndBatches(supabase: any, enabled: boolean) {
  const [courses, setCourses] = useState<OnlineCourse[]>([]);
  const [batches, setBatches] = useState<CourseBatch[]>([]);
  const [syllabi, setSyllabi] = useState<Syllabus[]>([]);

  const fetchData = useCallback(async () => {
    const [curRes, batchRes, sylRes] = await Promise.all([
      supabase
        .from("online_courses_v2")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("course_batches_v2")
        .select("*")
        .order("batch_no", { ascending: false }),
      supabase.from("syllabi_v2").select("id, name"),
    ]);

    if (curRes.error) console.error("Courses Fetch Error:", curRes.error);
    else
      setCourses(
        curRes.data.map((c: any) => ({
          ...c,
          id: c.syllabus_id?.toString() || c.id,
          title: c.name || c.title,
        }))
      );

    if (batchRes.error) console.error("Batches Fetch Error:", batchRes.error);
    else
      setBatches(
        batchRes.data.map((b: any) => ({
          ...b,
          course_id: b.syllabus_id?.toString() || b.course_id,
        }))
      );

    if (sylRes.error) console.error("Syllabi Fetch Error:", sylRes.error);
    else setSyllabi(sylRes.data);
  }, [supabase]);

  useCommandRefresh(enabled, fetchData);

  return { courses, batches, syllabi, refresh: fetchData };
}

function usePhysical(supabase: any, enabled: boolean) {
  const [physicalCourses, setPhysicalCourses] = useState<PhysicalCourse[]>([]);
  const [physicalLeads, setPhysicalLeads] = useState<PhysicalLead[]>([]);

  const fetchData = useCallback(async () => {
    const [coursesRes, leadsRes] = await Promise.all([
      supabase
        .from("physicalcourses")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("physical_leads")
        .select("*")
        .eq("deleted", false)
        .order("created_at", { ascending: false }),
    ]);

    if (coursesRes.error)
      console.error("Physical Courses Fetch Error:", coursesRes.error);
    else setPhysicalCourses(coursesRes.data);

    if (leadsRes.error)
      console.error("Physical Leads Fetch Error:", leadsRes.error);
    else setPhysicalLeads(leadsRes.data);
  }, [supabase]);

  useCommandRefresh(enabled, fetchData);

  return { physicalCourses, physicalLeads, refresh: fetchData };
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
          <p className="text-[#5A6A85] font-medium text-xs sm:text-sm">
            {subtitle}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

function SearchBar({
  value,
  onChange,
  placeholder,
  focusAccent = "#1B3B8B",
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  focusAccent?: string;
}) {
  return (
    <div className="relative w-full">
      <Search
        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]"
        size={15}
      />
      <input
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ "--focus-accent": focusAccent } as React.CSSProperties}
        className="w-full pl-9 pr-3.5 py-2.5 sm:py-3 bg-white rounded-xl border border-[#DCE5F7] shadow-2xs outline-none focus:border-[var(--focus-accent)] transition-all font-medium text-[#1E293B] text-xs sm:text-sm"
      />
    </div>
  );
}

/* Red Alert Theme for Total Confirmed Due */
function DueBanner({
  amount,
  count,
  scopeLabel = "Across all courses",
  onClick,
}: {
  amount: number;
  count: number;
  scopeLabel?: string;
  onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`bg-[#F3DAD6] border border-[#EAC2BC] rounded-xl sm:rounded-2xl p-3 sm:p-4 md:p-5 flex flex-wrap items-center justify-between gap-2.5 w-full transition-all ${
        onClick
          ? "cursor-pointer hover:shadow-md hover:border-[#B23B3B] hover:-translate-y-0.5"
          : ""
      }`}
    >
      <div className="min-w-0">
        <p className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-widest text-[#B23B3B] flex items-center gap-1.5 flex-wrap">
          <span>Total Pending (Confirmed, Due)</span>
          {onClick && (
            <span className="text-[9px] bg-white/90 text-[#B23B3B] px-2 py-0.5 rounded-full border border-[#EAC2BC]">
              Click to audit
            </span>
          )}
        </p>
        <p className="text-[11px] sm:text-xs font-medium text-[#857D6E] mt-0.5 truncate">
          {scopeLabel} · {count} confirmed student(s) with dues
        </p>
      </div>
      <p className="text-lg sm:text-2xl md:text-3xl font-black font-mono text-[#B23B3B] shrink-0">
        Rs. {amount.toLocaleString()}
      </p>
    </div>
  );
}

/* Red-Themed Pending Balance Audit Sheet with Notes, Inline Unconfirm Checkbox & Edit Payment */
function DueBreakdownModal({
  title,
  desk,
  records,
  onClose,
  onJumpToBatch,
  onToggleConfirm,
  onEditItem,
}: {
  title: string;
  desk: "online" | "physical";
  records: DueRecordItem[];
  onClose: () => void;
  onJumpToBatch: (courseId: string, batchNo: number | "unassigned") => void;
  onToggleConfirm: (id: string, currentStatus: boolean) => void;
  onEditItem: (id: string) => void;
}) {
  const isOnline = desk === "online";
  const totalDue = records.reduce((s, r) => s + r.remainingDue, 0);

  const groupedByCourse = useMemo(() => {
    const courseMap = new Map<
      string,
      {
        courseId: string;
        courseTitle: string;
        subtotal: number;
        batches: Map<string, { batchNo: number | null; items: DueRecordItem[] }>;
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
      className="fixed inset-0 z-[110] flex items-center justify-center bg-[#14161F]/60 p-2 sm:p-5 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl sm:rounded-2xl shadow-2xl w-full max-w-[98vw] md:max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-[#EAC2BC]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Red Theme Header */}
        <div className="p-3.5 sm:p-5 border-b border-[#EAC2BC] bg-[#F3DAD6] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-[0.22em] text-[#B23B3B]">
              Pending Balance Audit
            </p>
            <h3 className="text-sm sm:text-xl font-sans font-extrabold text-[#14161F] truncate">
              {title}
            </h3>
            <p className="text-[11px] font-medium text-[#857D6E] mt-0.5">
              {records.length} student(s) · Total{" "}
              <span className="font-mono font-black text-[#B23B3B]">
                Rs. {totalDue.toLocaleString()}
              </span>
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-[#B23B3B] hover:bg-white/70 transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="overflow-y-auto p-3 sm:p-5 space-y-4 flex-1 bg-[#FAF8F3]">
          {groupedByCourse.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#E6E0D2] p-8 text-center text-xs sm:text-sm font-bold text-[#857D6E]">
              No pending confirmed balances found.
            </div>
          ) : (
            groupedByCourse.map((courseGroup) => (
              <div
                key={courseGroup.courseId}
                className="bg-white rounded-xl border border-[#EAC2BC] overflow-hidden shadow-2xs"
              >
                <div className="px-3.5 py-2.5 bg-[#FFF8F6] border-b border-[#EAC2BC] flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-sans font-bold text-xs sm:text-base text-[#14161F] truncate">
                    {courseGroup.courseTitle}
                  </h4>
                  <span className="font-mono text-xs font-black px-2.5 py-0.5 rounded-md bg-[#F3DAD6] border border-[#EAC2BC] text-[#B23B3B]">
                    Rs. {courseGroup.subtotal.toLocaleString()}
                  </span>
                </div>

                <div className="divide-y divide-[#F3DAD6]">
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
                      <div key={String(batchKey)} className="p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded text-white bg-[#B23B3B]">
                              {batchGroup.batchNo !== null
                                ? `Batch ${batchGroup.batchNo}`
                                : "Unassigned"}
                            </span>
                            <span className="text-[11px] font-bold text-[#857D6E]">
                              {batchGroup.items.length} · Rs.{" "}
                              {batchDue.toLocaleString()} due
                            </span>
                          </div>
                          <button
                            onClick={() => {
                              onJumpToBatch(courseGroup.courseId, batchKey);
                              onClose();
                            }}
                            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-md transition-colors ${
                              isOnline
                                ? "text-[#1B3B8B] bg-[#EEF3FC] hover:bg-[#DCE5F7]"
                                : "text-[#F37021] bg-[#FFF4EB] hover:bg-[#FFE6D1]"
                            }`}
                          >
                            Open Batch <ExternalLink size={11} />
                          </button>
                        </div>

                        <div className="rounded-lg border border-[#EAC2BC] overflow-hidden w-full">
                          <table className="w-full table-fixed text-left border-collapse text-[10px] sm:text-xs">
                            <thead>
                              <tr className="bg-[#F3DAD6]/60 border-b border-[#EAC2BC] text-[8px] sm:text-[10px] font-bold uppercase text-[#B23B3B]">
                                <th className="w-[19%] px-2 py-1.5">Student</th>
                                <th className="w-[16%] px-1 py-1.5">Phone</th>
                                <th className="w-[11%] px-1 py-1.5 text-right">
                                  Paid
                                </th>
                                <th className="w-[11%] px-1 py-1.5 text-right">
                                  Due
                                </th>
                                <th className="w-[26%] px-1.5 py-1.5">Notes</th>
                                <th className="w-[8%] px-0.5 py-1.5 text-center">
                                  Conf
                                </th>
                                <th className="w-[9%] px-1.5 py-1.5 text-right">
                                  Edit
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F3DAD6]/70">
                              {batchGroup.items.map((item) => (
                                <tr
                                  key={item.id}
                                  className="hover:bg-[#FFF8F6]"
                                >
                                  <td
                                    className="px-2 py-1.5 font-bold text-[#14161F] truncate"
                                    title={item.fullName}
                                  >
                                    {item.fullName}
                                  </td>
                                  <td className="px-1 py-1.5 font-bold text-[#4A4638] truncate">
                                    {item.phone}
                                  </td>
                                  <td className="px-1 py-1.5 text-right font-mono font-bold text-[#1E8F6F] truncate">
                                    {item.paidAmount.toLocaleString()}
                                  </td>
                                  <td className="px-1 py-1.5 text-right font-mono font-black text-[#B23B3B] truncate">
                                    {item.remainingDue.toLocaleString()}
                                  </td>
                                  <td
                                    className="px-1.5 py-1.5 text-[#4A4638] font-medium"
                                    title={deskSummary(item.notes || "")}
                                  >
                                    <span className="line-clamp-2 break-words">
                                      {deskSummary(item.notes || "") || "—"}
                                    </span>
                                  </td>
                                  <td className="px-0.5 py-1.5 text-center">
                                    <input
                                      type="checkbox"
                                      checked={item.isConfirmed}
                                      onChange={() =>
                                        onToggleConfirm(
                                          item.id,
                                          item.isConfirmed
                                        )
                                      }
                                      title="Uncheck to unconfirm booking"
                                      className="w-3.5 h-3.5 sm:w-4 sm:h-4 cursor-pointer accent-[#B23B3B] rounded align-middle"
                                    />
                                  </td>
                                  <td className="px-1.5 py-1.5 text-right">
                                    <button
                                      type="button"
                                      onClick={() => onEditItem(item.id)}
                                      title="Edit Payment & Details"
                                      className="p-1 rounded bg-white border border-[#EAC2BC] hover:bg-[#F3DAD6] text-[#B23B3B] transition-colors"
                                    >
                                      <Edit2 size={11} />
                                    </button>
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
      </div>
    </div>
  );
}

/* ============================================================================
   ONLINE ENROLLMENTS DESK (GyanHub Royal Blue #1B3B8B Theme)
============================================================================ */

function OnlineBookingsView({
  courses,
  enrollments,
  batches,
  showAllTime,
  refresh,
}: {
  courses: OnlineCourse[];
  enrollments: Enrollment[];
  batches: CourseBatch[];
  syllabi: Syllabus[];
  orders: Order[];
  showAllTime: boolean;
  refresh: () => void;
}) {
  const supabase = useSupabase();
  const sheetTableRef = useRef<HTMLDivElement>(null);

  const [selectedCourse, setSelectedCourse] = useState<OnlineCourse | null>(null);
  const [selectedBatch, setSelectedBatch] = useState<
    number | "unassigned" | null
  >(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmedFilter, setConfirmedFilter] =
    useState<StatusFilterOption>("all");
  const [showDueModal, setShowDueModal] = useState(false);

  const [editingPayment, setEditingPayment] = useState<Enrollment | null>(null);
  const [editLocked, setEditLocked] = useState<number | string>(0);
  const [editPaid, setEditPaid] = useState<number | string>(0);
  const [editBatchNo, setEditBatchNo] = useState<string>("");
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editWa, setEditWa] = useState("");

  const [isAddingBooking, setIsAddingBooking] = useState(false);
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [newBooking, setNewBooking] = useState({
    name: "",
    email: "",
    wa: "",
    locked_price: 0,
    paid_amount: 0,
  });
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 20;

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedCourse, selectedBatch, searchQuery, confirmedFilter]);

  useEffect(() => {
    if (selectedCourse && selectedBatch !== null) {
      requestAnimationFrame(() => {
        sheetTableRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
  }, [selectedCourse, selectedBatch]);

  const cutoffTs = useMemo(() => Date.now() - SEVENTY_FIVE_DAYS_MS, []);

  const visibleCourses = useMemo(() => {
    const withActivity = courses.map((course) => {
      const courseEnrs = enrollments.filter((e) => e.course_id === course.id);
      const courseBatches = batches.filter((b) => b.course_id === course.id);

      let latestTs = toTimestamp(course.created_at);
      courseBatches.forEach((b) => {
        latestTs = Math.max(latestTs, toTimestamp(b.created_at));
      });
      courseEnrs.forEach((e) => {
        latestTs = Math.max(
          latestTs,
          toTimestamp(e.created_at),
          toTimestamp(e.updated_at),
          toTimestamp(e.order_updated_at)
        );
      });

      return { course, latestTs };
    });

    return withActivity
      .filter(
        (item) => showAllTime || isWithinRecentWindow(item.latestTs, cutoffTs)
      )
      .sort((a, b) => b.latestTs - a.latestTs)
      .map((item) => item.course);
  }, [courses, enrollments, batches, showAllTime, cutoffTs]);

  const dueRecords: DueRecordItem[] = useMemo(() => {
    return enrollments
      .filter(
        (e) =>
          (e.confirmed || e.is_confirmed) &&
          (e.locked_price || 0) - (e.paid_amount || 0) > 0
      )
      .map((e) => {
        const c = courses.find((cr) => cr.id === e.course_id);
        const locked = e.locked_price || 0;
        const paid = e.paid_amount || 0;
        return {
          id: e.id,
          courseId: e.course_id,
          courseTitle: c?.title || e.course_name || `Course #${e.course_id}`,
          batchNo: e.batch_no ?? null,
          fullName: e.full_name,
          phone: e.whatsapp_number || "N/A",
          email: e.email || "N/A",
          lockedPrice: locked,
          paidAmount: paid,
          remainingDue: Math.max(0, locked - paid),
          orderId: e.order_id,
          isConfirmed: !!(e.confirmed || e.is_confirmed),
          notes: e.notes || "",
        };
      });
  }, [enrollments, courses]);

  const handleJumpToBatch = (
    courseId: string,
    batchKey: number | "unassigned"
  ) => {
    const targetCourse = courses.find((c) => c.id === courseId);
    if (targetCourse) {
      setSelectedCourse(targetCourse);
      setSelectedBatch(batchKey);
      setConfirmedFilter("confirmed_due");
    }
  };

  const toggleConfirmation = async (
    enrollmentId: string,
    currentStatus: boolean
  ) => {
    const row = enrollments.find((e) => e.id === enrollmentId);

    if (!row?.order_id || !row.order_updated_at) {
      alert("Order unavailable. Refresh and review this booking first.");
      return;
    }

    try {
      const response = await fetch("/gh-command/set-confirmation", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "online",
          admission: enrollmentId,
          target: row.order_id,
          reviewed_at: row.order_updated_at,
          expected_confirmed: currentStatus,
          desired_confirmed: !currentStatus,
        }),
      });

      if (!response.ok) {
        alert("Confirmation blocked. Refresh and review order or payment details.");
        await refresh();
        return;
      }

      await refresh();
    } catch {
      alert("Could not update confirmation. Refresh before retrying.");
    }
  };

  const rejectPendingEnrollmentPayment = async (enrollmentId: string) => {
    const row = enrollments.find((e) => e.id === enrollmentId);
    if (!row?.order_id || !row.order_updated_at || !(row.pending_amount > 0)) {
      alert("No pending payment found. Refresh and review.");
      return;
    }
    if (
      !confirm(
        `Reject unverified pending payment of Rs. ${row.pending_amount} for ${row.full_name}?\n\nThis clears the unverified claim without modifying verified payments, allowing you to archive the entry if needed.`
      )
    )
      return;
    try {
      const response = await fetch("/gh-command/verify-payment", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: row.order_id,
          expected: row.pending_amount,
          reviewed_at: row.order_updated_at,
          decision: "reject",
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) {
        alert(result?.error || "Could not reject pending payment. Refresh and review.");
      }
    } catch {
      alert("Verification service unavailable. Refresh and retry.");
    }
    await refresh();
  };

  const deleteEnrollment = async (enrollmentId: string) => {
    const row = enrollments.find((e) => e.id === enrollmentId);
    if (!row) {
      alert("Booking not found. Refresh the list and try again.");
      return;
    }
    if (row.order_id && !row.order_updated_at) {
      alert("Reviewed version missing. Refresh and review before archiving.");
      return;
    }
    if (!confirm("Archive this record and its linked booking or invoice? Financial history is retained.")) return;
    try {
      const response = await fetch("/gh-command/archive", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "online",
          admission: row.id,
          target: row.order_id ?? null,
          reviewed_at: row.order_id ? row.order_updated_at : null,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) {
        alert(result?.error || "Archive blocked or unavailable. Refresh and review before retrying.");
      }
    } catch {
      alert("Archive service unavailable. Refresh and review before retrying.");
    }
    await refresh();
  };

  const handleNotesUpdate = async (enr: Enrollment, newNotes: string) => {
    const previousNotes = enr.order_id
      ? enr.notes || ""
      : enr.remarks || "";

    if (newNotes.trim() === splitDeskNotes(previousNotes).ordinary) return;

    try {
      if (enr.order_id && !enr.order_updated_at) {
        throw new Error("Notes version unavailable. Refresh first.");
      }

      const response = await fetch("/gh-command/save-notes", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "online",
          admission: enr.id,
          target: enr.order_id || null,
          reviewed_at: enr.order_id
            ? enr.order_updated_at
            : null,
          previous_notes: previousNotes,
          ordinary_notes: newNotes,
        }),
      });

      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || "Notes not saved. Check your Registrar session.");
      }

      refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Notes save failed.");
    }
  };

  const openPaymentEdit = (enr: Enrollment) => {
    setEditingPayment(enr);
    setEditLocked(enr.order_id ? enr.locked_price ?? 0 : "");
    setEditPaid(enr.order_id ? enr.paid_amount ?? 0 : "");
    setEditBatchNo(enr.batch_no !== null ? String(enr.batch_no) : "");
    setEditName(enr.full_name || "");
    setEditEmail(enr.email || "");
    setEditWa(enr.whatsapp_number || "");
  };

  const handleAuditEditItem = (enrollmentId: string) => {
    const target = enrollments.find((e) => e.id === enrollmentId);
    if (target) openPaymentEdit(target);
  };

  const savePayment = async () => {
    if (!editingPayment) return;
    setIsSubmittingBooking(true);

    if (editingPayment.order_id) {
      try {
        if (!editingPayment.order_updated_at) {
          throw new Error("Order version unavailable. Refresh first.");
        }

        if (
          String(editLocked).trim() === "" ||
          String(editPaid).trim() === ""
        ) {
          throw new Error("Enter both fee and received payment explicitly.");
        }

        if (
          String(editLocked).trim() === "" ||
          String(editPaid).trim() === ""
        ) {
          throw new Error("Enter both payment amounts explicitly.");
        }

        const fee = Number(editLocked);
        const received = Number(editPaid);

        if (
          !Number.isFinite(fee) ||
          !Number.isFinite(received) ||
          fee < 0 ||
          received < 0 ||
          received > fee
        ) {
          throw new Error("Invalid payment amounts.");
        }

        let onlineBatch: string | null = null;

        if (editBatchNo.trim() !== "") {
          const matchedBatch = batches.find(
            (b) =>
              b.course_id === editingPayment.course_id &&
              b.batch_no === Number(editBatchNo)
          );

          if (!matchedBatch) {
            throw new Error("Selected batch does not exist.");
          }

          onlineBatch = matchedBatch.id;
        }

        const response = await fetch("/gh-command/edit-booking", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            target: editingPayment.order_id,
            reviewed_at: editingPayment.order_updated_at,
            fee,
            received,
            learner: editName,
            address: editEmail,
            phone: editWa,
            online_batch: onlineBatch,
            physical_batch: null,
            confirm_admission: false,
          }),
        });

        if (!response.ok) {
          throw new Error(
            "Booking could not be saved. Refresh and review pending payments."
          );
        }

        refresh();
        setEditingPayment(null);
      } catch (err) {
        alert(err instanceof Error ? err.message : "Booking edit failed.");
      } finally {
        setIsSubmittingBooking(false);
      }

      return;
    }

    try {
      if (
          String(editLocked).trim() === "" ||
          String(editPaid).trim() === ""
        ) {
          throw new Error("Enter both fee and received payment explicitly.");
        }

        if (
          String(editLocked).trim() === "" ||
          String(editPaid).trim() === ""
        ) {
          throw new Error("Enter both payment amounts explicitly.");
        }

        const fee = Number(editLocked);
      const received = Number(editPaid);

      if (
        !Number.isFinite(fee) ||
        !Number.isFinite(received) ||
        fee < 0 ||
        received < 0 ||
        received > fee
      ) {
        throw new Error("Invalid payment amounts.");
      }

      let onlineBatch: string | null = null;

      if (editBatchNo.trim() !== "") {
        const matchedBatch = batches.find(
          (b) =>
            b.course_id === editingPayment.course_id &&
            b.batch_no === Number(editBatchNo)
        );

        if (!matchedBatch) {
          throw new Error("Selected batch does not exist.");
        }

        onlineBatch = matchedBatch.id;
      }

      if (fee <= 0) {
        throw new Error("Recovered invoice fee must be greater than zero.");
      }

      if (!confirm(
        `Recover missing invoice?

Fee: Rs. ${fee}
Received: Rs. ${received}
Remaining: Rs. ${fee - received}
Status: ${received === fee ? "Verified" : "Pending"}

Confirm only after checking the actual payment records.`
      )) return;

      const response = await fetch("/gh-command/recover-booking", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "online",
          admission: editingPayment.id,
          expected: {
            name: editingPayment.full_name,
            email: editingPayment.email,
            phone: editingPayment.whatsapp_number,
            batch: editingPayment.batch_no,
            batch_id: editingPayment.batch_id,
            user_id: editingPayment.user_id,
            remarks: editingPayment.remarks ?? null,
            confirmed: editingPayment.is_confirmed ?? false,
          },
          fee,
          received,
          learner: editName,
          address: editEmail,
          phone: editWa,
          online_batch: onlineBatch,
          physical_batch: null,
        }),
      });

      if (!response.ok) {
        throw new Error(
          "Recovery blocked. Refresh and review existing order history."
        );
      }

      setEditingPayment(null);
      await refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Recovery failed.");
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  const openAddBookingModal = () => {
    const fee = Number(selectedCourse?.fee) || 0;
    const discount = Number(selectedCourse?.discount) || 0;
    setNewBooking({
      name: "",
      email: "",
      wa: "",
      locked_price: Number((fee - (fee * discount) / 100).toFixed(2)),
      paid_amount: 0,
    });
    setIsAddingBooking(true);
  };

  const submitBooking = useManualBooking();
  const saveManualBooking = async () => {
    if (!selectedCourse) return;
    if (!newBooking.name || !newBooking.email || !newBooking.wa) {
      alert("Please fill all contact details!");
      return;
    }
    if (isSubmittingBooking) return;

    setIsSubmittingBooking(true);
    let resolvedBatchId = null;
    if (selectedBatch !== "unassigned" && selectedBatch !== null) {
      const matchedBatch = batches.find(
        (b) => b.course_id === selectedCourse.id && b.batch_no === selectedBatch
      );
      if (matchedBatch) resolvedBatchId = matchedBatch.id;
    }
    if (!resolvedBatchId) {
      alert(
        "Error: You must be inside a specific valid batch to add a booking."
      );
      setIsSubmittingBooking(false);
      return;
    }

    const saved = await submitBooking({
      kind: "online", batch_id: resolvedBatchId, batch_no: selectedBatch, course: selectedCourse.id,
      learner: newBooking.name.trim(), phone: newBooking.wa.trim(), address: newBooking.email.trim(),
      fee: newBooking.locked_price, reported: newBooking.paid_amount,
    });
    if (!saved) {
      setIsSubmittingBooking(false);
      return;
    }

    setIsAddingBooking(false);
    setIsSubmittingBooking(false);
    setNewBooking({
      name: "",
      email: "",
      wa: "",
      locked_price: 0,
      paid_amount: 0,
    });
    refresh();
  };

  const editModalElement = editingPayment && (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-[#1B3B8B]/40 p-3 backdrop-blur-sm"
      onClick={() => setEditingPayment(null)}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl max-w-md w-full relative overflow-hidden flex flex-col max-h-[90vh] border border-[#DCE5F7]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 sm:p-5 border-b-4 border-b-[#1B3B8B] bg-[#F8FAFF] flex items-center justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-xl font-sans font-extrabold text-[#1B3B8B]">
              Edit Online Enrollment
            </h3>
            <p className="text-xs font-bold text-[#5A6A85] truncate mt-0.5">
              Student: {editingPayment.full_name}
            </p>
          </div>
          <button
            onClick={() => setEditingPayment(null)}
            className="text-[#5A6A85] hover:text-[#1B3B8B] p-1"
          >
            <X size={18} />
          </button>
        </div>
        <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto">
          <div>
            <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
              Full Name
            </label>
            <input
              type="text"
              className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
              WhatsApp Number
            </label>
            <input
              type="text"
              className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm"
              value={editWa}
              onChange={(e) => setEditWa(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
              Email
            </label>
            <input
              type="email"
              className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm"
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
            />
          </div>
          <hr className="border-[#EBF0FA]" />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                Locked Fee (Rs)
              </label>
              <input
                type="number"
                min={0}
                className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1B3B8B] text-xs sm:text-sm font-mono"
                value={editLocked}
                onChange={(e) => setEditLocked(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                Paid Amount (Rs)
              </label>
              <input
                type="number"
                min={0}
                className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1E8F6F] font-bold text-[#1E8F6F] text-xs sm:text-sm font-mono"
                value={editPaid}
                onChange={(e) => setEditPaid(e.target.value)}
              />
            </div>
          </div>
          <div className="flex items-center justify-between bg-[#EEF3FC] border border-[#C8D7F5] rounded-xl px-3 py-2 text-xs">
            <span className="font-bold uppercase tracking-wider text-[10px] text-[#1B3B8B]">
              Remaining
            </span>
            <span
              className={`font-mono font-black ${
                Math.max(0, (Number(editLocked) || 0) - (Number(editPaid) || 0)) >
                0
                  ? "text-[#B23B3B]"
                  : "text-[#1E8F6F]"
              }`}
            >
              Rs.{" "}
              {Math.max(
                0,
                (Number(editLocked) || 0) - (Number(editPaid) || 0)
              ).toLocaleString()}
            </span>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
              Batch Number
            </label>
            <input
              type="number"
              className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm font-mono"
              value={editBatchNo}
              onChange={(e) => setEditBatchNo(e.target.value)}
              placeholder="Batch No"
            />
          </div>
        </div>
        <div className="p-3.5 sm:p-5 border-t border-[#DCE5F7] bg-[#F8FAFF] flex justify-end gap-2.5 shrink-0">
          <button
            onClick={() => setEditingPayment(null)}
            disabled={isSubmittingBooking}
            className="px-4 py-2 font-bold text-[#5A6A85] hover:text-[#1E293B] text-xs sm:text-sm"
          >
            Cancel
          </button>
          <button
            onClick={savePayment}
            disabled={isSubmittingBooking}
            className={`px-5 py-2 rounded-xl font-bold bg-[#1B3B8B] text-white shadow-sm transition-colors text-xs sm:text-sm ${
              isSubmittingBooking ? "opacity-70" : "hover:bg-[#142B6F]"
            }`}
          >
            {isSubmittingBooking ? "Saving..." : "Save Updates"}
          </button>
        </div>
      </div>
    </div>
  );

  if (!selectedCourse) {
    const totalDue = dueRecords.reduce((s, r) => s + r.remainingDue, 0);
    return (
      <div className="space-y-4 w-full">
        <DueBanner
          amount={totalDue}
          count={dueRecords.length}
          scopeLabel="Across all online courses"
          onClick={() => setShowDueModal(true)}
        />
        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 mt-2 w-full">
          {visibleCourses.map((course) => {
            const batchCount = batches.filter(
              (b) => b.course_id === course.id
            ).length;
            return (
              <div
                key={course.id}
                onClick={() => setSelectedCourse(course)}
                className="flex flex-col items-center justify-center p-4 sm:p-6 bg-white border border-[#DCE5F7] border-t-4 border-t-[#1B3B8B] rounded-2xl hover:border-[#1B3B8B] hover:shadow-md cursor-pointer transition-all aspect-square relative text-center group w-full max-w-full sm:max-w-[280px] mx-auto"
              >
                <div className="absolute top-2.5 right-2.5 sm:top-4 sm:right-4 bg-[#EEF3FC] text-[#1B3B8B] border border-[#C8D7F5] font-bold text-[9px] sm:text-[10px] uppercase tracking-wider px-2 sm:px-3 py-1 rounded-lg">
                  {batchCount} Batches
                </div>
                <div className="w-11 h-11 sm:w-14 sm:h-14 bg-[#EEF3FC] rounded-xl flex items-center justify-center text-[#1B3B8B] mb-3 sm:mb-4 group-hover:scale-105 transition-transform">
                  <Globe2 size={22} className="sm:w-6 sm:h-6" />
                </div>
                <h3 className="font-bold text-[#1B3B8B] text-xs sm:text-sm md:text-base px-1 leading-snug line-clamp-2">
                  {course.title}
                </h3>
              </div>
            );
          })}
          {visibleCourses.length === 0 && (
            <div className="col-span-full bg-white rounded-2xl border border-[#DCE5F7] p-10 md:p-16 text-center">
              <Globe2 size={36} className="mx-auto mb-3 text-[#94A3B8]" />
              <p className="text-sm md:text-lg font-sans font-bold text-[#1B3B8B]">
                {showAllTime
                  ? "No online courses found"
                  : "No online courses with activity in the last 75 days"}
              </p>
            </div>
          )}
        </div>

        {showDueModal && (
          <DueBreakdownModal
            title="Online Enrollments — Pending Dues"
            desk="online"
            records={dueRecords}
            onClose={() => setShowDueModal(false)}
            onJumpToBatch={handleJumpToBatch}
            onToggleConfirm={toggleConfirmation}
            onEditItem={handleAuditEditItem}
          />
        )}
        {editModalElement}
      </div>
    );
  }

  if (selectedCourse && selectedBatch === null) {
    const courseDueRecords = dueRecords.filter(
      (r) => r.courseId === selectedCourse.id
    );
    const courseTotalDue = courseDueRecords.reduce(
      (s, r) => s + r.remainingDue,
      0
    );

    const allBatchNums = Array.from(
      new Set([
        ...batches
          .filter((b) => b.course_id === selectedCourse.id)
          .map((b) => b.batch_no),
        ...enrollments
          .filter((e) => e.course_id === selectedCourse.id && e.batch_no)
          .map((e) => e.batch_no as number),
      ])
    ).sort((a, b) => b - a);

    const availableBatches = allBatchNums.filter((bNo) => {
      if (showAllTime) return true;
      const bObj = batches.find(
        (b) => b.course_id === selectedCourse.id && b.batch_no === bNo
      );
      const bEnrs = enrollments.filter(
        (e) => e.course_id === selectedCourse.id && e.batch_no === bNo
      );
      let latestTs = toTimestamp(bObj?.created_at);
      bEnrs.forEach((e) => {
        latestTs = Math.max(
          latestTs,
          toTimestamp(e.created_at),
          toTimestamp(e.updated_at),
          toTimestamp(e.order_updated_at)
        );
      });
      return isWithinRecentWindow(latestTs, cutoffTs);
    });

    const unassignedEnrs = enrollments.filter(
      (e) => e.course_id === selectedCourse.id && !e.batch_no
    );
    const unassignedCollected = unassignedEnrs.reduce(
      (s, e) => s + (e.paid_amount || 0),
      0
    );
    const unassignedHasRecent = unassignedEnrs.some((e) =>
      isWithinRecentWindow(
        Math.max(
          toTimestamp(e.created_at),
          toTimestamp(e.updated_at),
          toTimestamp(e.order_updated_at)
        ),
        cutoffTs
      )
    );
    const showUnassigned =
      unassignedEnrs.length > 0 && (showAllTime || unassignedHasRecent);

    return (
      <div className="space-y-4 sm:space-y-6 w-full">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setSelectedCourse(null)}
            className="p-2 sm:p-2.5 bg-white border border-[#DCE5F7] rounded-xl hover:bg-[#EEF3FC] transition-colors shadow-2xs shrink-0"
          >
            <ArrowLeft size={18} className="text-[#1B3B8B]" />
          </button>
          <div className="min-w-0">
            <h2
              className="text-base sm:text-xl md:text-2xl font-sans font-extrabold text-[#1B3B8B] truncate cursor-pointer hover:underline"
              onClick={() => {
                setSelectedBatch(null);
                setSelectedCourse(null);
              }}
            >
              {selectedCourse.title}
            </h2>
            <p className="text-xs font-medium text-[#5A6A85]">
              Select a batch to view online enrollments
            </p>
          </div>
        </div>

        <DueBanner
          amount={courseTotalDue}
          count={courseDueRecords.length}
          scopeLabel={`Across batches in ${selectedCourse.title}`}
          onClick={() => setShowDueModal(true)}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
          {availableBatches.map((b) => {
            const batchEnrs = enrollments.filter(
              (e) => e.course_id === selectedCourse.id && e.batch_no === b
            );
            const batchCollected = batchEnrs.reduce(
              (s, e) => s + (e.paid_amount || 0),
              0
            );
            return (
              <div
                key={b}
                onClick={() => setSelectedBatch(b)}
                className="flex items-center justify-between p-4 sm:p-5 bg-white border border-[#DCE5F7] border-l-4 border-l-[#1B3B8B] rounded-2xl hover:border-[#1B3B8B] hover:shadow-md cursor-pointer transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 sm:w-12 sm:h-12 bg-[#EEF3FC] text-[#1B3B8B] rounded-xl flex items-center justify-center font-extrabold text-lg sm:text-xl">
                    {b}
                  </div>
                  <div>
                    <h3 className="font-bold text-[#1B3B8B] text-base sm:text-lg">
                      Batch {b}
                    </h3>
                    <p className="text-xs font-mono font-bold text-[#1E8F6F] mt-0.5">
                      Rs. {batchCollected.toLocaleString()}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xl sm:text-2xl font-extrabold text-[#1B3B8B]">
                    {batchEnrs.length}
                  </p>
                  <p className="text-[9px] font-bold text-[#64748B] uppercase tracking-widest">
                    Enrolled
                  </p>
                </div>
              </div>
            );
          })}
          {showUnassigned && (
            <div
              onClick={() => setSelectedBatch("unassigned")}
              className="flex items-center justify-between p-4 sm:p-5 bg-white border border-[#DCE5F7] border-l-4 border-l-[#64748B] rounded-2xl hover:border-[#1B3B8B] hover:shadow-md cursor-pointer transition-all"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 sm:w-12 sm:h-12 bg-[#F1F5F9] text-[#475569] rounded-xl flex items-center justify-center font-bold text-lg">
                  ?
                </div>
                <div>
                  <h3 className="font-bold text-[#1E293B] text-base sm:text-lg">
                    Unassigned
                  </h3>
                  <p className="text-xs font-mono font-bold text-[#1E8F6F] mt-0.5">
                    Rs. {unassignedCollected.toLocaleString()}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-xl sm:text-2xl font-bold text-[#475569]">
                  {unassignedEnrs.length}
                </p>
                <p className="text-[9px] font-bold text-[#64748B] uppercase tracking-widest">
                  Enrolled
                </p>
              </div>
            </div>
          )}
          {availableBatches.length === 0 && !showUnassigned && (
            <div className="col-span-full bg-white rounded-2xl border border-[#DCE5F7] p-8 text-center text-xs sm:text-sm font-bold text-[#5A6A85]">
              {showAllTime
                ? "No batches found for this course."
                : "No batches with activity in the last 75 days. Toggle Show All Time to view older batches."}
            </div>
          )}
        </div>

        {showDueModal && (
          <DueBreakdownModal
            title={`${selectedCourse.title} — Batch Pending Dues`}
            desk="online"
            records={courseDueRecords}
            onClose={() => setShowDueModal(false)}
            onJumpToBatch={handleJumpToBatch}
            onToggleConfirm={toggleConfirmation}
            onEditItem={handleAuditEditItem}
          />
        )}
        {editModalElement}
      </div>
    );
  }

  let courseEnrollments = enrollments.filter((e) => {
    if (e.course_id !== selectedCourse.id) return false;
    if (selectedBatch === "unassigned" && e.batch_no) return false;
    if (selectedBatch !== "unassigned" && e.batch_no !== selectedBatch)
      return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      if (
        !e.full_name?.toLowerCase().includes(q) &&
        !e.email?.toLowerCase().includes(q) &&
        !e.whatsapp_number?.toLowerCase().includes(q)
      )
        return false;
    }
    return true;
  });

  if (confirmedFilter === "confirmed") {
    courseEnrollments = courseEnrollments.filter(
      (e) => e.confirmed || e.is_confirmed
    );
  }
  if (confirmedFilter === "pending") {
    courseEnrollments = courseEnrollments.filter(
      (e) => !e.confirmed && !e.is_confirmed
    );
  }
  if (confirmedFilter === "confirmed_due") {
    courseEnrollments = courseEnrollments.filter(
      (e) =>
        (e.confirmed || e.is_confirmed) &&
        (e.locked_price || 0) - (e.paid_amount || 0) > 0
    );
  }
  if (confirmedFilter === "fully_paid") {
    courseEnrollments = courseEnrollments.filter(
      (e) =>
        (e.confirmed || e.is_confirmed) &&
        (e.locked_price || 0) - (e.paid_amount || 0) <= 0
    );
  }

  const handleCopyContactsCSV = () => {
    const header = "name,number,email\n";
    const rows = courseEnrollments
      .map(
        (e) =>
          `"${e.full_name || ""}","${e.whatsapp_number || ""}","${
            e.email || ""
          }"`
      )
      .join("\n");
    navigator.clipboard
      .writeText(header + rows)
      .then(() => alert("Contact list copied to clipboard!"));
  };

  const handleCopyFullCSV = () => {
    const header =
      "name,number,email,locked_fee,paid_amount,remaining_amount\n";
    const rows = courseEnrollments
      .map((e) => {
        const locked = e.locked_price || 0;
        const paid = e.paid_amount || 0;
        const remaining = Math.max(0, locked - paid);
        return `"${e.full_name || ""}","${e.whatsapp_number || ""}","${
          e.email || ""
        }","${locked}","${paid}","${remaining}"`;
      })
      .join("\n");
    navigator.clipboard
      .writeText(header + rows)
      .then(() => alert("Full CSV copied to clipboard!"));
  };

  const predictedVolume = courseEnrollments.reduce(
    (sum, e) => sum + (e.confirmed || e.is_confirmed ? e.locked_price || 0 : 0),
    0
  );
  const collectedVolume = courseEnrollments.reduce(
    (sum, e) => sum + (e.paid_amount || 0),
    0
  );
  const pendingVolume = courseEnrollments.reduce(
    (sum, e) =>
      sum +
      (e.confirmed || e.is_confirmed
        ? Math.max(0, (e.locked_price || 0) - (e.paid_amount || 0))
        : 0),
    0
  );

  const totalPages = Math.ceil(courseEnrollments.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const paginatedEnrollments = courseEnrollments.slice(
    startIndex,
    startIndex + ITEMS_PER_PAGE
  );

  return (
    <div className="space-y-3.5 sm:space-y-4 w-full">
      <div className="flex flex-col gap-2.5 sm:gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setSelectedBatch(null)}
              className="p-2 sm:p-2.5 bg-white border border-[#DCE5F7] rounded-xl hover:bg-[#EEF3FC] transition-colors shadow-2xs shrink-0"
            >
              <ArrowLeft size={17} className="text-[#1B3B8B]" />
            </button>
            <div className="min-w-0">
              <h2
                className="text-base sm:text-xl md:text-2xl font-sans font-extrabold text-[#1B3B8B] truncate cursor-pointer hover:underline"
                onClick={() => {
                  setSelectedBatch(null);
                  setSelectedCourse(null);
                }}
              >
                {selectedCourse.title}
              </h2>
              <p className="text-[11px] sm:text-xs font-medium text-[#5A6A85] truncate">
                {selectedBatch === "unassigned"
                  ? "Unassigned Online Enrollments"
                  : `Batch ${selectedBatch} · Online Enrollments`}
              </p>
            </div>
          </div>
          <button
            onClick={openAddBookingModal}
            className="w-full sm:w-auto justify-center px-4 py-2.5 bg-[#1B3B8B] hover:bg-[#142B6F] text-white rounded-xl text-xs sm:text-sm font-bold transition-colors flex items-center gap-1.5 shadow-2xs whitespace-nowrap"
          >
            <Plus size={15} /> Add Booking
          </button>
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap gap-2 items-stretch sm:items-center w-full">
          <div className="w-full sm:flex-1 sm:min-w-[240px]">
            <SearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search name, email, or phone..."
              focusAccent="#1B3B8B"
            />
          </div>
          <select
            className="w-full sm:w-auto bg-white border border-[#DCE5F7] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-bold text-[#1B3B8B] outline-none focus:border-[#1B3B8B] shadow-2xs cursor-pointer"
            value={confirmedFilter}
            onChange={(e) =>
              setConfirmedFilter(e.target.value as StatusFilterOption)
            }
          >
            <option value="all">All Status</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="confirmed_due">Confirmed Due</option>
            <option value="fully_paid">Fully Paid</option>
          </select>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center bg-[#F8FAFF] p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-[#DCE5F7] gap-3 w-full">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <span className="text-[11px] sm:text-xs font-bold text-[#1E293B] bg-white px-2.5 py-1 rounded-lg border border-[#DCE5F7] whitespace-nowrap">
            Showing {courseEnrollments.length}
          </span>
          <span className="text-[11px] sm:text-xs font-bold text-[#1B3B8B] bg-[#EEF3FC] px-2.5 py-1 rounded-lg border border-[#C8D7F5] whitespace-nowrap">
            Predicted:{" "}
            <span className="font-mono font-black">
              Rs. {predictedVolume.toLocaleString()}
            </span>
          </span>
          <span className="text-[11px] sm:text-xs font-bold text-[#1E8F6F] bg-[#DCEEE6] px-2.5 py-1 rounded-lg border border-[#C3E3D5] whitespace-nowrap">
            Collected:{" "}
            <span className="font-mono font-black">
              Rs. {collectedVolume.toLocaleString()}
            </span>
          </span>
          <span className="text-[11px] sm:text-xs font-bold text-[#B23B3B] bg-[#F3DAD6] px-2.5 py-1 rounded-lg border border-[#EAC2BC] whitespace-nowrap">
            Pending:{" "}
            <span className="font-mono font-black">
              Rs. {pendingVolume.toLocaleString()}
            </span>
          </span>
        </div>
        <div className="flex gap-2 w-full lg:w-auto">
          <button
            onClick={handleCopyContactsCSV}
            className="flex-1 lg:flex-none justify-center flex items-center gap-1.5 bg-white text-[#1B3B8B] border border-[#DCE5F7] px-3 py-2 rounded-xl text-xs font-bold hover:bg-[#EEF3FC] transition-colors whitespace-nowrap"
          >
            <Phone size={13} /> Contacts
          </button>
          <button
            onClick={handleCopyFullCSV}
            className="flex-1 lg:flex-none justify-center flex items-center gap-1.5 bg-[#1B3B8B] text-white px-3 py-2 rounded-xl text-xs font-bold hover:bg-[#142B6F] transition-colors whitespace-nowrap"
          >
            <Copy size={13} /> Full CSV
          </button>
        </div>
      </div>

      <div
        ref={sheetTableRef}
        className="bg-white border border-[#DCE5F7] border-t-4 border-t-[#1B3B8B] shadow-2xs overflow-x-auto w-full flex flex-col rounded-xl scroll-mt-4"
      >
        <div className="overflow-y-auto max-h-[650px] w-full">
          <table className="w-full text-left border-collapse table-auto text-xs min-w-[920px]">
            <thead>
              <tr className="bg-[#EEF3FC] border-b border-[#DCE5F7] text-[#1B3B8B] uppercase font-bold tracking-wider sticky top-0 z-10">
                <th className="px-3 py-2.5 border-r border-[#DCE5F7] w-44">
                  Student Details
                </th>
                <th className="px-3 py-2.5 border-r border-[#DCE5F7] w-44">
                  Contact Info
                </th>
                <th className="px-3 py-2.5 border-r border-[#DCE5F7] w-24">
                  Locked Fee
                </th>
                <th className="px-3 py-2.5 border-r border-[#DCE5F7] w-24">
                  Paid Amount
                </th>
                <th className="px-3 py-2.5 border-r border-[#DCE5F7] w-24">
                  Remaining
                </th>
                <th className="px-3 py-2.5 border-r border-[#DCE5F7] text-center w-20">
                  Confirmed
                </th>
                <th className="px-3 py-2.5 border-r border-[#DCE5F7] min-w-[160px]">
                  Notes
                </th>
                <th className="px-3 py-2.5 text-center w-28">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedEnrollments.map((enr) => {
                const lockedFee = enr.locked_price || 0;
                const paidAmt = enr.paid_amount || 0;
                const pendingAmt = Math.max(0, lockedFee - paidAmt);
                const isConf = !!(enr.confirmed || enr.is_confirmed);

                return (
                  <tr
                    key={enr.id}
                    className="border-b border-[#EBF0FA] hover:bg-[#F5F8FF] transition-colors"
                  >
                    <td className="px-3 py-2 border-r border-[#EBF0FA] align-middle">
                      <p
                        className="font-bold text-[#1E293B] truncate max-w-[170px]"
                        title={enr.full_name}
                      >
                        {enr.full_name}
                      </p>
                    </td>
                    <td className="px-3 py-2 border-r border-[#EBF0FA] align-middle">
                      <p className="font-bold text-[#334155] leading-tight">
                        {enr.whatsapp_number || "N/A"}
                      </p>
                      <p
                        className="text-[10px] font-bold text-[#64748B] truncate max-w-[170px] leading-tight mt-0.5"
                        title={enr.email || "N/A"}
                      >
                        {enr.email || "N/A"}
                      </p>
                    </td>
                    <td className="px-3 py-2 border-r border-[#EBF0FA] font-bold font-mono text-[#334155] align-middle whitespace-nowrap">
                      Rs. {lockedFee}
                    </td>
                    <td className="px-3 py-2 border-r border-[#EBF0FA] text-[#1E8F6F] font-bold font-mono align-middle whitespace-nowrap">
                      Rs. {paidAmt}
                      {!!enr.pending_amount && <span className="block text-xs text-amber-700">Pending review Rs. {enr.pending_amount}</span>}
                    </td>
                    <td
                      className={`px-3 py-2 border-r border-[#EBF0FA] font-bold font-mono align-middle whitespace-nowrap ${
                        pendingAmt > 0 ? "text-[#B23B3B]" : "text-[#334155]"
                      }`}
                    >
                      Rs. {pendingAmt}
                    </td>
                    <td className="px-3 py-2 border-r border-[#EBF0FA] text-center align-middle">
                      <input
                        type="checkbox"
                        checked={isConf}
                        onChange={() => toggleConfirmation(enr.id, isConf)}
                        className="w-4 h-4 cursor-pointer accent-[#1B3B8B] rounded"
                      />
                    </td>
                    <td className="px-3 py-1.5 border-r border-[#EBF0FA] align-middle">
                      <textarea
                        key={`${enr.id}-note-${enr.order_id ? enr.notes ?? "" : enr.remarks ?? ""}`}
                        rows={1}
                        className="w-full bg-[#FAFBFD] px-2 py-1.5 rounded outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] text-[11px] font-medium text-[#334155] resize-y min-h-[32px] leading-tight"
                        placeholder="Add notes..."
                        aria-label="Ordinary notes"
                        defaultValue={splitDeskNotes(enr.order_id ? enr.notes || "" : enr.remarks || "").ordinary}
                        onBlur={(e) => handleNotesUpdate(enr, e.target.value)}
                      />
                      <div className="mt-1 whitespace-pre-wrap break-words text-[11px] leading-4 text-slate-500">{deskSummary(enr.order_id ? enr.notes || "" : enr.remarks || "", true)}</div>
                    </td>
                    <td className="px-3 py-2 text-center align-middle">
                      <div className="flex items-center justify-center gap-1.5">
                        {enr.duplicateInvoice ? (
                          <span className="text-xs text-red-700">Multiple invoices · review links</span>
                        ) : !enr.order_id ? (
                          <button className="text-xs font-semibold text-blue-800" onClick={() => openPaymentEdit(enr)}
                            title="No active invoice. Review the booking before recovery.">Review missing invoice</button>
                        ) : (
                          <a
                            href={`/invoice/${enr.order_id}?desk=online&booking=${enr.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Invoice" aria-label="Invoice"
                            className="p-1.5 rounded-lg bg-[#EEF3FC] hover:bg-[#DCE5F7] text-[#1B3B8B] transition-colors"
                          >
                            <FileText size={13} />
                          </a>
                        )}
                        <button
                          onClick={() => openPaymentEdit(enr)}
                          title="Edit"
                          className="p-1.5 rounded-lg bg-[#F8FAFF] border border-[#DCE5F7] hover:bg-[#EEF3FC] text-[#1B3B8B] transition-colors"
                        >
                          <Edit2 size={13} />
                        </button>
                        {enr.pending_amount > 0 && enr.order_id && enr.order_updated_at && (
                          <button
                            onClick={() => rejectPendingEnrollmentPayment(enr.id)}
                            title={`Reject unverified pending payment of Rs. ${enr.pending_amount}`}
                            className="px-2 py-1 rounded-lg bg-[#FFF4EB] text-[#C2410C] border border-[#FFD8BA] hover:bg-[#FFE6D1] text-[10px] font-bold whitespace-nowrap transition-colors"
                          >
                            Reject Pending (Rs.{enr.pending_amount})
                          </button>
                        )}
                        <button
                          onClick={() => deleteEnrollment(enr.id)}
                          title="Delete"
                          className="p-1.5 rounded-lg bg-[#F3DAD6] text-[#B23B3B] border border-[#EAC2BC] hover:opacity-80 transition-colors"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {paginatedEnrollments.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="p-8 text-center font-bold text-[#5A6A85]"
                  >
                    No matching enrollments found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {courseEnrollments.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between p-3 sm:p-4 border-t border-[#DCE5F7] bg-[#F8FAFF] shrink-0 gap-3">
            <span className="text-xs font-bold text-[#5A6A85]">
              Showing {startIndex + 1} to{" "}
              {Math.min(startIndex + ITEMS_PER_PAGE, courseEnrollments.length)}{" "}
              of {courseEnrollments.length} entries
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3.5 py-1.5 rounded-lg border border-[#DCE5F7] text-xs font-bold bg-white text-[#1B3B8B] disabled:opacity-50 hover:bg-[#EEF3FC] transition-colors"
              >
                Previous
              </button>
              <button
                onClick={() =>
                  setCurrentPage((p) => Math.min(totalPages, p + 1))
                }
                disabled={currentPage === totalPages || totalPages === 0}
                className="px-3.5 py-1.5 rounded-lg border border-[#DCE5F7] text-xs font-bold bg-white text-[#1B3B8B] disabled:opacity-50 hover:bg-[#EEF3FC] transition-colors"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {editModalElement}

      {isAddingBooking && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#1B3B8B]/40 p-3 backdrop-blur-sm"
          onClick={() => setIsAddingBooking(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-sm w-full relative overflow-hidden flex flex-col border border-[#DCE5F7]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 border-b-4 border-b-[#1B3B8B] bg-[#F8FAFF] flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="text-base sm:text-xl font-sans font-extrabold text-[#1B3B8B]">
                  Add Online Booking
                </h3>
                <p className="text-xs font-bold text-[#5A6A85] truncate mt-0.5">
                  {selectedCourse?.title}
                </p>
              </div>
              <button
                onClick={() => setIsAddingBooking(false)}
                className="text-[#5A6A85] hover:text-[#1B3B8B] p-1"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-3.5">
              <div>
                <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm"
                  value={newBooking.name}
                  onChange={(e) =>
                    setNewBooking((prev) => ({ ...prev, name: e.target.value }))
                  }
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                  Email
                </label>
                <input
                  type="email"
                  className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm"
                  value={newBooking.email}
                  onChange={(e) =>
                    setNewBooking((prev) => ({
                      ...prev,
                      email: e.target.value,
                    }))
                  }
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                  WhatsApp Number
                </label>
                <input
                  type="text"
                  className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm"
                  value={newBooking.wa}
                  onChange={(e) =>
                    setNewBooking((prev) => ({ ...prev, wa: e.target.value }))
                  }
                />
              </div>
              <hr className="border-[#EBF0FA]" />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Locked Price (Rs)
                  </label>
                  <input
                    type="number"
                    className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1B3B8B] text-xs sm:text-sm font-mono"
                    value={newBooking.locked_price}
                    onChange={(e) =>
                      setNewBooking((prev) => ({
                        ...prev,
                        locked_price: Number(e.target.value),
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Initial Paid (Rs)
                  </label>
                  <input
                    type="number"
                    className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1E8F6F] font-bold text-[#1E8F6F] text-xs sm:text-sm font-mono"
                    value={newBooking.paid_amount}
                    onChange={(e) =>
                      setNewBooking((prev) => ({
                        ...prev,
                        paid_amount: Number(e.target.value),
                      }))
                    }
                  />
                </div>
              </div>
            </div>
            <div className="p-3.5 sm:p-5 border-t border-[#DCE5F7] bg-[#F8FAFF] flex justify-end gap-2.5 shrink-0">
              <button
                onClick={() => setIsAddingBooking(false)}
                disabled={isSubmittingBooking}
                className="px-4 py-2 font-bold text-[#5A6A85] hover:text-[#1E293B] text-xs sm:text-sm"
              >
                Cancel
              </button>
              <button
                onClick={saveManualBooking}
                disabled={isSubmittingBooking}
                className={`px-5 py-2 rounded-xl font-bold bg-[#1B3B8B] text-white shadow-sm transition-colors text-xs sm:text-sm ${
                  isSubmittingBooking ? "opacity-70" : "hover:bg-[#142B6F]"
                }`}
              >
                {isSubmittingBooking ? "Saving..." : "Add Booking"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   PHYSICAL LEADS DESK (GyanHub Vibrant Orange #F37021 Theme)
============================================================================ */

function PhysicalLeadsView({
  physicalCourses,
  data,
  orders,
  showAllTime,
  refresh,
}: {
  physicalCourses: PhysicalCourse[];
  data: PhysicalLead[];
  orders: Order[];
  showAllTime: boolean;
  refresh: () => void;
}) {
  const supabase = useSupabase();
  const sheetTableRef = useRef<HTMLDivElement>(null);

  const [selectedCourse, setSelectedCourse] = useState<PhysicalCourse | null>(
    null
  );
  const [selectedBatch, setSelectedBatch] = useState<
    number | "unassigned" | null
  >(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmedFilter, setConfirmedFilter] =
    useState<StatusFilterOption>("all");
  const [showDueModal, setShowDueModal] = useState(false);

  const [editingLead, setEditingLead] = useState<PhysicalLead | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editLocked, setEditLocked] = useState<number | string>(0);
  const [editPaid, setEditPaid] = useState<number | string>(0);
  const [editBatchNo, setEditBatchNo] = useState<string>("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [isAddingLead, setIsAddingLead] = useState(false);
  const [isSubmittingLead, setIsSubmittingLead] = useState(false);
  const [newLead, setNewLead] = useState({
    full_name: "",
    phone: "",
    email: "",
    locked_price: 0,
    paid_amount: 0,
  });
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 20;

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedCourse, selectedBatch, searchQuery, confirmedFilter]);

  useEffect(() => {
    if (selectedCourse && selectedBatch !== null) {
      requestAnimationFrame(() => {
        sheetTableRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });
    }
  }, [selectedCourse, selectedBatch]);

  const cutoffTs = useMemo(() => Date.now() - SEVENTY_FIVE_DAYS_MS, []);

  const leadsWithOrders: PhysicalLead[] = useMemo(() => {
    const physicalOrders = orders.filter((o) => !!o.leads_id);
    return data.map((lead) => {
      const matches = physicalOrders.filter((o) => o.leads_id === lead.id);
      if (matches.length === 0)
        return { ...lead, order_id: null, order_updated_at: null, notes: "" };
      const newest = matches.reduce((a, b) =>
        new Date(a.created_at) > new Date(b.created_at) ? a : b
      );
      const locked = newest.locked_price ?? 0;
      const paid = newest.paid_amount ?? 0;
      return {
        ...lead,
        duplicateInvoice: matches.length > 1,
        order_id: newest.id,
        order_updated_at: newest.updated_at || newest.created_at,
        bill_no: newest.bill_no ?? null,
        locked_price: locked,
        paid_amount: paid,
        pending_amount: newest.pending_amount ?? 0,
        notes: newest.notes ?? "",
        remaining_amount: Math.max(0, locked - paid),
        order_status: newest.status,
        payment_screenshots: newest.payment_screenshots || [],
      };
    });
  }, [data, orders]);

  const visiblePhysicalCourses = useMemo(() => {
    const withActivity = physicalCourses.map((course) => {
      const courseLeads = leadsWithOrders.filter(
        (l) => l.course_id === course.id || l.course_code === course.course_code
      );
      let latestTs = Math.max(
        toTimestamp(course.updated_at),
        toTimestamp(course.created_at)
      );
      courseLeads.forEach((l) => {
        latestTs = Math.max(
          latestTs,
          toTimestamp(l.created_at),
          toTimestamp(l.updated_at),
          toTimestamp(l.order_updated_at)
        );
      });
      return { course, latestTs };
    });

    return withActivity
      .filter(
        (item) => showAllTime || isWithinRecentWindow(item.latestTs, cutoffTs)
      )
      .sort((a, b) => b.latestTs - a.latestTs)
      .map((item) => item.course);
  }, [physicalCourses, leadsWithOrders, showAllTime, cutoffTs]);

  const dueRecords: DueRecordItem[] = useMemo(() => {
    return leadsWithOrders
      .filter(
        (l) =>
          l.is_confirmed &&
          l.status !== "cancelled" &&
          (l.locked_price || 0) - (l.paid_amount || 0) > 0
      )
      .map((l) => {
        const matchedCourse = physicalCourses.find(
          (c) => c.id === l.course_id || c.course_code === l.course_code
        );
        const locked = l.locked_price || 0;
        const paid = l.paid_amount || 0;
        return {
          id: l.id,
          courseId: matchedCourse?.id || l.course_id,
          courseTitle:
            matchedCourse?.title || l.course_title || "Physical Course",
          batchNo: l.batch_no ?? null,
          fullName: l.full_name,
          phone: l.phone || "N/A",
          email: l.email || "N/A",
          lockedPrice: locked,
          paidAmount: paid,
          remainingDue: Math.max(0, locked - paid),
          orderId: l.order_id,
          isConfirmed: !!l.is_confirmed,
          notes: l.notes || "",
        };
      });
  }, [leadsWithOrders, physicalCourses]);

  const handleJumpToBatch = (
    courseId: string,
    batchKey: number | "unassigned"
  ) => {
    const targetCourse = physicalCourses.find((c) => c.id === courseId);
    if (targetCourse) {
      setSelectedCourse(targetCourse);
      setSelectedBatch(batchKey);
      setConfirmedFilter("confirmed_due");
    }
  };

  const toggleConfirmation = async (
    leadId: string,
    currentStatus: boolean
  ) => {
    const row = leadsWithOrders.find((l) => l.id === leadId);

    if (!row?.order_id || !row.order_updated_at) {
      alert("Order unavailable. Refresh and review this booking first.");
      return;
    }

    try {
      const response = await fetch("/gh-command/set-confirmation", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "physical",
          admission: leadId,
          target: row.order_id,
          reviewed_at: row.order_updated_at,
          expected_confirmed: currentStatus,
          desired_confirmed: !currentStatus,
        }),
      });

      if (!response.ok) {
        alert("Confirmation blocked. Refresh and review order or payment details.");
        await refresh();
        return;
      }

      await refresh();
    } catch {
      alert("Could not update confirmation. Refresh before retrying.");
    }
  };

  const rejectPendingLeadPayment = async (leadId: string) => {
    const row = leadsWithOrders.find((l) => l.id === leadId);
    if (!row?.order_id || !row.order_updated_at || !((row.pending_amount ?? 0) > 0)) {
      alert("No pending payment found. Refresh and review.");
      return;
    }
    if (
      !confirm(
        `Reject unverified pending payment of Rs. ${row.pending_amount} for ${row.full_name}?\n\nThis clears the unverified claim without modifying verified payments, allowing you to archive the entry if needed.`
      )
    )
      return;
    try {
      const response = await fetch("/gh-command/verify-payment", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: row.order_id,
          expected: row.pending_amount,
          reviewed_at: row.order_updated_at,
          decision: "reject",
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) {
        alert(result?.error || "Could not reject pending payment. Refresh and review.");
      }
    } catch {
      alert("Verification service unavailable. Refresh and retry.");
    }
    await refresh();
  };

  const deleteLead = async (leadId: string) => {
    const row = leadsWithOrders.find((l) => l.id === leadId);
    if (!row) {
      alert("Lead not found. Refresh the list and try again.");
      return;
    }
    if (row.order_id && !row.order_updated_at) {
      alert("Reviewed version missing. Refresh and review before archiving.");
      return;
    }
    if (!confirm("Archive this record and its linked booking or invoice? Financial history is retained.")) return;
    try {
      const response = await fetch("/gh-command/archive", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "physical",
          admission: row.id,
          target: row.order_id ?? null,
          reviewed_at: row.order_id ? row.order_updated_at : null,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) {
        alert(result?.error || "Archive blocked or unavailable. Refresh and review before retrying.");
      }
    } catch {
      alert("Archive service unavailable. Refresh and review before retrying.");
    }
    await refresh();
  };

  const handleNotesUpdate = async (lead: PhysicalLead, newNotes: string) => {
    const previousNotes = lead.order_id
      ? lead.notes || ""
      : lead.remarks || "";

    if (newNotes.trim() === splitDeskNotes(previousNotes).ordinary) return;

    try {
      if (lead.order_id && !lead.order_updated_at) {
        throw new Error("Notes version unavailable. Refresh first.");
      }

      const response = await fetch("/gh-command/save-notes", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "physical",
          admission: lead.id,
          target: lead.order_id || null,
          reviewed_at: lead.order_id
            ? lead.order_updated_at
            : null,
          previous_notes: previousNotes,
          ordinary_notes: newNotes,
        }),
      });

      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || "Notes not saved. Check your Registrar session.");
      }

      refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Notes save failed.");
    }
  };

  const openEditLead = (lead: PhysicalLead) => {
    setEditingLead(lead);
    setEditName(lead.full_name || "");
    setEditPhone(lead.phone || "");
    setEditEmail(lead.email || "");
    setEditLocked(lead.order_id ? lead.locked_price ?? 0 : "");
    setEditPaid(lead.order_id ? lead.paid_amount ?? 0 : "");
    setEditBatchNo(lead.batch_no !== null ? String(lead.batch_no) : "");
  };

  const handleAuditEditLead = (leadId: string) => {
    const target = leadsWithOrders.find((l) => l.id === leadId);
    if (target) openEditLead(target);
  };

  const handleSaveEdit = async () => {
    if (!editingLead) return;
    setIsSavingEdit(true);

    if (editingLead.order_id) {
      try {
        if (!editingLead.order_updated_at) {
          throw new Error("Order version unavailable. Refresh first.");
        }

        if (
          String(editLocked).trim() === "" ||
          String(editPaid).trim() === ""
        ) {
          throw new Error("Enter both fee and received payment explicitly.");
        }

        if (
          String(editLocked).trim() === "" ||
          String(editPaid).trim() === ""
        ) {
          throw new Error("Enter both payment amounts explicitly.");
        }

        const fee = Number(editLocked);
        const received = Number(editPaid);

        if (
          !Number.isFinite(fee) ||
          !Number.isFinite(received) ||
          fee < 0 ||
          received < 0 ||
          received > fee
        ) {
          throw new Error("Invalid payment amounts.");
        }

        const physicalBatch =
          editBatchNo.trim() === ""
            ? null
            : Number(editBatchNo);

        if (
          physicalBatch !== null &&
          (!Number.isInteger(physicalBatch) || physicalBatch < 1)
        ) {
          throw new Error("Invalid batch number.");
        }

        const response = await fetch("/gh-command/edit-booking", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            target: editingLead.order_id,
            reviewed_at: editingLead.order_updated_at,
            fee,
            received,
            learner: editName,
            address: editEmail || "",
            phone: editPhone,
            online_batch: null,
            physical_batch: physicalBatch,
            confirm_admission: false,
          }),
        });

        if (!response.ok) {
          throw new Error(
            "Booking could not be saved. Refresh and review pending payments."
          );
        }

        setEditingLead(null);
        refresh();
      } catch (err) {
        alert(err instanceof Error ? err.message : "Booking edit failed.");
      } finally {
        setIsSavingEdit(false);
      }

      return;
    }

    try {
      if (
          String(editLocked).trim() === "" ||
          String(editPaid).trim() === ""
        ) {
          throw new Error("Enter both fee and received payment explicitly.");
        }

        if (
          String(editLocked).trim() === "" ||
          String(editPaid).trim() === ""
        ) {
          throw new Error("Enter both payment amounts explicitly.");
        }

        const fee = Number(editLocked);
      const received = Number(editPaid);

      if (
        !Number.isFinite(fee) ||
        !Number.isFinite(received) ||
        fee < 0 ||
        received < 0 ||
        received > fee
      ) {
        throw new Error("Invalid payment amounts.");
      }

      const physicalBatch =
        editBatchNo.trim() === ""
          ? null
          : Number(editBatchNo);

      if (
        physicalBatch !== null &&
        (!Number.isInteger(physicalBatch) || physicalBatch < 1)
      ) {
        throw new Error("Invalid batch number.");
      }

      if (fee <= 0) {
        throw new Error("Recovered invoice fee must be greater than zero.");
      }

      if (!confirm(
        `Recover missing invoice?

Fee: Rs. ${fee}
Received: Rs. ${received}
Remaining: Rs. ${fee - received}
Status: ${received === fee ? "Verified" : "Pending"}

Confirm only after checking the actual payment records.`
      )) return;

      const response = await fetch("/gh-command/recover-booking", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "physical",
          admission: editingLead.id,
          expected: {
            name: editingLead.full_name,
            email: editingLead.email ?? null,
            phone: editingLead.phone,
            batch: editingLead.batch_no,
            course_id: editingLead.course_id,
            remarks: editingLead.remarks ?? null,
            confirmed: editingLead.is_confirmed ?? false,
            status: editingLead.status,
            updated_at: editingLead.updated_at,
          },
          fee,
          received,
          learner: editName,
          address: editEmail || "",
          phone: editPhone,
          online_batch: null,
          physical_batch: physicalBatch,
        }),
      });

      if (!response.ok) {
        throw new Error(
          "Recovery blocked. Refresh and review existing order history."
        );
      }

      setEditingLead(null);
      await refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Recovery failed.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  const submitLead = useManualBooking();
  const saveManualLead = async () => {
    if (!selectedCourse) return;
    if (!newLead.full_name || !newLead.phone) {
      alert("Name and Phone are required.");
      return;
    }
    if (isSubmittingLead) return;

    setIsSubmittingLead(true);

    const targetBatch =
      selectedBatch !== "unassigned" && selectedBatch !== null
        ? selectedBatch
        : null;

    const saved = await submitLead({
      kind: "physical", batch_id: null, batch_no: targetBatch, course: selectedCourse.id,
      learner: newLead.full_name.trim(), phone: newLead.phone.trim(), address: newLead.email.trim(),
      fee: newLead.locked_price, reported: newLead.paid_amount,
    });
    if (!saved) {
      setIsSubmittingLead(false);
      return;
    }

    setIsAddingLead(false);
    setIsSubmittingLead(false);
    setNewLead({
      full_name: "",
      phone: "",
      email: "",
      locked_price: 0,
      paid_amount: 0,
    });
    refresh();
  };

  const editLeadModalElement = editingLead && (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-[#1B3B8B]/40 p-3 backdrop-blur-sm"
      onClick={() => setEditingLead(null)}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl max-w-md w-full relative overflow-hidden flex flex-col max-h-[90vh] border border-[#FFD8BA]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 sm:p-5 border-b-4 border-b-[#F37021] bg-[#FFFBF7] flex items-center justify-between">
          <div className="min-w-0">
            <h3 className="text-base sm:text-xl font-sans font-extrabold text-[#F37021]">
              Edit Physical Lead
            </h3>
            <p className="text-xs font-bold text-[#5A6A85] truncate mt-0.5">
              Student: {editingLead.full_name}
            </p>
          </div>
          <button
            onClick={() => setEditingLead(null)}
            className="text-[#5A6A85] hover:text-[#F37021] p-1"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto">
          <div>
            <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
              Full Name
            </label>
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
              Phone Number
            </label>
            <input
              type="text"
              value={editPhone}
              onChange={(e) => setEditPhone(e.target.value)}
              className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
              Email
            </label>
            <input
              type="email"
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
              className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
            />
          </div>
          <hr className="border-[#FFE9D6]" />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                Locked Fee (Rs)
              </label>
              <input
                type="number"
                min={0}
                value={editLocked}
                onChange={(e) => setEditLocked(e.target.value)}
                className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#F37021] text-xs sm:text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                Paid Amount (Rs)
              </label>
              <input
                type="number"
                min={0}
                value={editPaid}
                onChange={(e) => setEditPaid(e.target.value)}
                className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#1E8F6F] font-bold text-[#1E8F6F] text-xs sm:text-sm font-mono"
              />
            </div>
          </div>
          <div className="flex items-center justify-between bg-[#FFF4EB] border border-[#FFD8BA] rounded-xl px-3 py-2 text-xs">
            <span className="font-bold uppercase tracking-wider text-[10px] text-[#F37021]">
              Remaining
            </span>
            <span
              className={`font-mono font-black ${
                Math.max(0, (Number(editLocked) || 0) - (Number(editPaid) || 0)) >
                0
                  ? "text-[#B23B3B]"
                  : "text-[#1E8F6F]"
              }`}
            >
              Rs.{" "}
              {Math.max(
                0,
                (Number(editLocked) || 0) - (Number(editPaid) || 0)
              ).toLocaleString()}
            </span>
          </div>
          <div>
            <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
              Batch Number
            </label>
            <input
              type="number"
              value={editBatchNo}
              onChange={(e) => setEditBatchNo(e.target.value)}
              className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm font-mono"
              placeholder="Batch No"
            />
          </div>
        </div>

        <div className="p-3.5 sm:p-5 border-t border-[#FFD8BA] bg-[#FFFBF7] flex justify-end gap-2.5 shrink-0">
          <button
            onClick={() => setEditingLead(null)}
            disabled={isSavingEdit}
            className="px-4 py-2 font-bold text-[#5A6A85] hover:text-[#1E293B] transition-colors text-xs sm:text-sm"
          >
            Cancel
          </button>
          <button
            onClick={handleSaveEdit}
            disabled={isSavingEdit}
            className={`px-5 py-2 rounded-xl font-bold bg-[#F37021] text-white shadow-sm transition-colors text-xs sm:text-sm ${
              isSavingEdit ? "opacity-70" : "hover:bg-[#D95E14]"
            }`}
          >
            {isSavingEdit ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );

  const filteredLeads = leadsWithOrders.filter((l) => {
    const matchesCourse =
      l.course_id === selectedCourse?.id ||
      l.course_code === selectedCourse?.course_code;
    if (!matchesCourse) return false;
    if (selectedBatch === "unassigned") {
      if (l.batch_no) return false;
    } else if (selectedBatch !== null) {
      if (l.batch_no !== selectedBatch) return false;
    }

    const due = (l.locked_price || 0) - (l.paid_amount || 0);
    if (confirmedFilter === "confirmed" && !l.is_confirmed) return false;
    if (confirmedFilter === "pending" && l.is_confirmed) return false;
    if (confirmedFilter === "confirmed_due" && (!l.is_confirmed || due <= 0))
      return false;
    if (confirmedFilter === "fully_paid" && (!l.is_confirmed || due > 0))
      return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        l.full_name?.toLowerCase().includes(q) ||
        l.phone?.toLowerCase().includes(q) ||
        (l.email || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleCopyContactsCSV = () => {
    const header = "name,number,email\n";
    const rows = filteredLeads
      .map(
        (e) => `"${e.full_name || ""}","${e.phone || ""}","${e.email || ""}"`
      )
      .join("\n");
    navigator.clipboard
      .writeText(header + rows)
      .then(() => alert("Contact list copied to clipboard!"));
  };

  const handleCopyFullCSV = () => {
    const header =
      "name,number,email,locked_fee,paid_amount,remaining_amount\n";
    const rows = filteredLeads
      .map((e) => {
        const locked = e.locked_price ?? 0;
        const paid = e.paid_amount ?? 0;
        const remaining = Math.max(0, locked - paid);
        return `"${e.full_name || ""}","${e.phone || ""}","${
          e.email || ""
        }","${locked}","${paid}","${remaining}"`;
      })
      .join("\n");
    navigator.clipboard
      .writeText(header + rows)
      .then(() => alert("Full CSV copied to clipboard!"));
  };

  if (!selectedCourse) {
    const totalDue = dueRecords.reduce((s, r) => s + r.remainingDue, 0);
    return (
      <div className="space-y-4 w-full">
        <DueBanner
          amount={totalDue}
          count={dueRecords.length}
          scopeLabel="Across all physical courses"
          onClick={() => setShowDueModal(true)}
        />
        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 mt-2 w-full">
          {visiblePhysicalCourses.map((course) => {
            const activeLeadCount = leadsWithOrders.filter(
              (l) =>
                (l.course_id === course.id ||
                  l.course_code === course.course_code) &&
                l.status !== "cancelled"
            ).length;
            return (
              <div
                key={course.id}
                onClick={() => setSelectedCourse(course)}
                className="flex flex-col items-center justify-center p-4 sm:p-6 bg-white border border-[#FFD8BA] border-t-4 border-t-[#F37021] rounded-2xl hover:border-[#F37021] hover:shadow-md cursor-pointer transition-all aspect-square relative text-center group w-full max-w-full sm:max-w-[280px] mx-auto"
              >
                <div className="absolute top-2.5 right-2.5 sm:top-4 sm:right-4 bg-[#FFF4EB] text-[#F37021] border border-[#FFD8BA] font-bold text-[9px] sm:text-[10px] uppercase tracking-wider px-2 sm:px-3 py-1 rounded-lg">
                  {activeLeadCount} Leads
                </div>
                <div className="w-11 h-11 sm:w-14 sm:h-14 bg-[#FFF4EB] text-[#F37021] rounded-xl flex items-center justify-center mb-3 sm:mb-4 group-hover:scale-105 transition-transform">
                  <Building2 size={22} className="sm:w-6 sm:h-6" />
                </div>
                <h3 className="font-bold text-[#1B3B8B] text-xs sm:text-sm md:text-base px-1 leading-snug line-clamp-2">
                  {course.title}
                </h3>
                <p className="text-[10px] sm:text-xs font-bold text-[#F37021] font-mono mt-1">
                  {course.course_code || "No Code"}
                </p>
              </div>
            );
          })}
          {visiblePhysicalCourses.length === 0 && (
            <div className="col-span-full bg-white rounded-2xl border border-[#FFD8BA] p-10 md:p-16 text-center">
              <Building2 size={36} className="mx-auto mb-3 text-[#F37021]/50" />
              <p className="text-sm md:text-lg font-sans font-bold text-[#1B3B8B]">
                {showAllTime
                  ? "No physical offerings configured"
                  : "No physical courses with activity in the last 75 days"}
              </p>
            </div>
          )}
        </div>

        {showDueModal && (
          <DueBreakdownModal
            title="Physical Leads — Pending Dues"
            desk="physical"
            records={dueRecords}
            onClose={() => setShowDueModal(false)}
            onJumpToBatch={handleJumpToBatch}
            onToggleConfirm={toggleConfirmation}
            onEditItem={handleAuditEditLead}
          />
        )}
        {editLeadModalElement}
      </div>
    );
  }

  if (selectedCourse && selectedBatch === null) {
    const courseDueRecords = dueRecords.filter(
      (r) => r.courseId === selectedCourse.id
    );
    const courseTotalDue = courseDueRecords.reduce(
      (s, r) => s + r.remainingDue,
      0
    );

    const allBatchNums = Array.from(
      new Set([
        ...leadsWithOrders
          .filter(
            (l) =>
              (l.course_id === selectedCourse.id ||
                l.course_code === selectedCourse.course_code) &&
              l.batch_no
          )
          .map((l) => l.batch_no as number),
        selectedCourse.batch_no,
      ])
    )
      .filter((b): b is number => typeof b === "number")
      .sort((a, b) => b - a);

    const availableBatches = allBatchNums.filter((bNo) => {
      if (showAllTime) return true;
      const bLeads = leadsWithOrders.filter(
        (l) =>
          (l.course_id === selectedCourse.id ||
            l.course_code === selectedCourse.course_code) &&
          l.batch_no === bNo
      );
      let latestTs =
        selectedCourse.batch_no === bNo
          ? Math.max(
              toTimestamp(selectedCourse.updated_at),
              toTimestamp(selectedCourse.created_at)
            )
          : 0;
      bLeads.forEach((l) => {
        latestTs = Math.max(
          latestTs,
          toTimestamp(l.created_at),
          toTimestamp(l.updated_at),
          toTimestamp(l.order_updated_at)
        );
      });
      return isWithinRecentWindow(latestTs, cutoffTs);
    });

    const unassignedLeads = leadsWithOrders.filter(
      (l) =>
        (l.course_id === selectedCourse.id ||
          l.course_code === selectedCourse.course_code) &&
        !l.batch_no
    );
    const unassignedCollected = unassignedLeads.reduce(
      (s, l) => s + (l.paid_amount || 0),
      0
    );
    const unassignedHasRecent = unassignedLeads.some((l) =>
      isWithinRecentWindow(
        Math.max(
          toTimestamp(l.created_at),
          toTimestamp(l.updated_at),
          toTimestamp(l.order_updated_at)
        ),
        cutoffTs
      )
    );
    const showUnassigned =
      unassignedLeads.length > 0 && (showAllTime || unassignedHasRecent);

    return (
      <div className="space-y-4 sm:space-y-6 w-full">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setSelectedCourse(null)}
            className="p-2 sm:p-2.5 bg-white border border-[#FFD8BA] rounded-xl hover:bg-[#FFF4EB] transition-colors shadow-2xs shrink-0"
          >
            <ArrowLeft size={18} className="text-[#F37021]" />
          </button>
          <div className="min-w-0">
            <h2 className="text-base sm:text-xl md:text-2xl font-sans font-extrabold text-[#1B3B8B] truncate">
              {selectedCourse.title}
            </h2>
            <p className="text-xs font-medium text-[#5A6A85]">
              Select a batch to view physical leads
            </p>
          </div>
        </div>

        <DueBanner
          amount={courseTotalDue}
          count={courseDueRecords.length}
          scopeLabel={`Across batches in ${selectedCourse.title}`}
          onClick={() => setShowDueModal(true)}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
          {availableBatches.map((b) => {
            const batchLeads = leadsWithOrders.filter(
              (l) =>
                (l.course_id === selectedCourse.id ||
                  l.course_code === selectedCourse.course_code) &&
                l.batch_no === b
            );
            const batchCollected = batchLeads.reduce(
              (s, l) => s + (l.paid_amount || 0),
              0
            );
            return (
              <div
                key={b}
                onClick={() => setSelectedBatch(b)}
                className="flex items-center justify-between p-4 sm:p-5 bg-white border border-[#FFD8BA] border-l-4 border-l-[#F37021] rounded-2xl hover:border-[#F37021] hover:shadow-md cursor-pointer transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 sm:w-12 sm:h-12 bg-[#FFF4EB] text-[#F37021] rounded-xl flex items-center justify-center font-extrabold text-lg sm:text-xl">
                    {b}
                  </div>
                  <div>
                    <h3 className="font-bold text-[#1B3B8B] text-base sm:text-lg">
                      Batch {b}
                    </h3>
                    <p className="text-xs font-mono font-bold text-[#1E8F6F] mt-0.5">
                      Rs. {batchCollected.toLocaleString()}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xl sm:text-2xl font-extrabold text-[#F37021]">
                    {batchLeads.length}
                  </p>
                  <p className="text-[9px] font-bold text-[#64748B] uppercase tracking-widest">
                    Leads
                  </p>
                </div>
              </div>
            );
          })}
          {showUnassigned && (
            <div
              onClick={() => setSelectedBatch("unassigned")}
              className="flex items-center justify-between p-4 sm:p-5 bg-white border border-[#FFD8BA] border-l-4 border-l-[#64748B] rounded-2xl hover:border-[#F37021] hover:shadow-md cursor-pointer transition-all"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 sm:w-12 sm:h-12 bg-[#F1F5F9] text-[#475569] rounded-xl flex items-center justify-center font-bold text-lg">
                  ?
                </div>
                <div>
                  <h3 className="font-bold text-[#1E293B] text-base sm:text-lg">
                    Unassigned
                  </h3>
                  <p className="text-xs font-mono font-bold text-[#1E8F6F] mt-0.5">
                    Rs. {unassignedCollected.toLocaleString()}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-xl sm:text-2xl font-bold text-[#475569]">
                  {unassignedLeads.length}
                </p>
                <p className="text-[9px] font-bold text-[#64748B] uppercase tracking-widest">
                  Leads
                </p>
              </div>
            </div>
          )}
          {availableBatches.length === 0 && !showUnassigned && (
            <div className="col-span-full bg-white rounded-2xl border border-[#FFD8BA] p-8 text-center text-xs sm:text-sm font-bold text-[#5A6A85]">
              {showAllTime
                ? "No batches found for this course."
                : "No batches with activity in the last 75 days. Toggle Show All Time to view older batches."}
            </div>
          )}
        </div>

        {showDueModal && (
          <DueBreakdownModal
            title={`${selectedCourse.title} — Batch Pending Dues`}
            desk="physical"
            records={courseDueRecords}
            onClose={() => setShowDueModal(false)}
            onJumpToBatch={handleJumpToBatch}
            onToggleConfirm={toggleConfirmation}
            onEditItem={handleAuditEditLead}
          />
        )}
        {editLeadModalElement}
      </div>
    );
  }

  const predictedVolume = filteredLeads.reduce(
    (sum, e) => sum + (e.is_confirmed ? e.locked_price || 0 : 0),
    0
  );
  const collectedVolume = filteredLeads.reduce(
    (sum, e) => sum + (e.paid_amount || 0),
    0
  );
  const pendingVolume = filteredLeads.reduce(
    (sum, e) =>
      sum +
      (e.is_confirmed
        ? Math.max(0, (e.locked_price || 0) - (e.paid_amount || 0))
        : 0),
    0
  );

  const totalPages = Math.ceil(filteredLeads.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const paginatedLeads = filteredLeads.slice(
    startIndex,
    startIndex + ITEMS_PER_PAGE
  );

  return (
    <div className="space-y-3.5 sm:space-y-4 w-full">
      <div className="flex flex-col gap-2.5 sm:gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setSelectedBatch(null)}
              className="p-2 sm:p-2.5 bg-white border border-[#FFD8BA] rounded-xl hover:bg-[#FFF4EB] transition-colors shadow-2xs shrink-0"
            >
              <ArrowLeft size={17} className="text-[#F37021]" />
            </button>
            <div className="min-w-0">
              <h2 className="text-base sm:text-xl md:text-2xl font-sans font-extrabold text-[#1B3B8B] truncate">
                {selectedCourse.title}
              </h2>
              <p className="text-[11px] sm:text-xs font-medium text-[#5A6A85] truncate">
                {selectedBatch === "unassigned"
                  ? "Unassigned Physical Leads"
                  : `Batch ${selectedBatch} · Physical Leads`}
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              setNewLead({
                full_name: "",
                phone: "",
                email: "",
                locked_price:
                  selectedCourse.discount_price || selectedCourse.price || 0,
                paid_amount: 0,
              });
              setIsAddingLead(true);
            }}
            className="w-full sm:w-auto justify-center px-4 py-2.5 bg-[#F37021] hover:bg-[#D95E14] text-white rounded-xl text-xs sm:text-sm font-bold transition-colors flex items-center gap-1.5 shadow-2xs whitespace-nowrap"
          >
            <Plus size={15} /> Add Lead
          </button>
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap gap-2 items-stretch sm:items-center w-full">
          <div className="w-full sm:flex-1 sm:min-w-[240px]">
            <SearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search name, email, or phone..."
              focusAccent="#F37021"
            />
          </div>
          <select
            className="w-full sm:w-auto bg-white border border-[#FFD8BA] rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-bold text-[#F37021] outline-none focus:border-[#F37021] shadow-2xs cursor-pointer"
            value={confirmedFilter}
            onChange={(e) =>
              setConfirmedFilter(e.target.value as StatusFilterOption)
            }
          >
            <option value="all">All Status</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="confirmed_due">Confirmed Due</option>
            <option value="fully_paid">Fully Paid</option>
          </select>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center bg-[#FFFBF7] p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-[#FFD8BA] gap-3 w-full">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <span className="text-[11px] sm:text-xs font-bold text-[#1E293B] bg-white px-2.5 py-1 rounded-lg border border-[#FFD8BA] whitespace-nowrap">
            Showing {filteredLeads.length}
          </span>
          <span className="text-[11px] sm:text-xs font-bold text-[#F37021] bg-[#FFF4EB] px-2.5 py-1 rounded-lg border border-[#FFD8BA] whitespace-nowrap">
            Predicted:{" "}
            <span className="font-mono font-black">
              Rs. {predictedVolume.toLocaleString()}
            </span>
          </span>
          <span className="text-[11px] sm:text-xs font-bold text-[#1E8F6F] bg-[#DCEEE6] px-2.5 py-1 rounded-lg border border-[#C3E3D5] whitespace-nowrap">
            Collected:{" "}
            <span className="font-mono font-black">
              Rs. {collectedVolume.toLocaleString()}
            </span>
          </span>
          <span className="text-[11px] sm:text-xs font-bold text-[#B23B3B] bg-[#F3DAD6] px-2.5 py-1 rounded-lg border border-[#EAC2BC] whitespace-nowrap">
            Pending:{" "}
            <span className="font-mono font-black">
              Rs. {pendingVolume.toLocaleString()}
            </span>
          </span>
        </div>
        <div className="flex gap-2 w-full lg:w-auto">
          <button
            onClick={handleCopyContactsCSV}
            className="flex-1 lg:flex-none justify-center flex items-center gap-1.5 bg-white text-[#F37021] border border-[#FFD8BA] px-3 py-2 rounded-xl text-xs font-bold hover:bg-[#FFF4EB] transition-colors whitespace-nowrap"
          >
            <Phone size={13} /> Contacts
          </button>
          <button
            onClick={handleCopyFullCSV}
            className="flex-1 lg:flex-none justify-center flex items-center gap-1.5 bg-[#F37021] text-white px-3 py-2 rounded-xl text-xs font-bold hover:bg-[#D95E14] transition-colors whitespace-nowrap"
          >
            <Copy size={13} /> Full CSV
          </button>
        </div>
      </div>

      <div
        ref={sheetTableRef}
        className="bg-white border border-[#FFD8BA] border-t-4 border-t-[#F37021] shadow-2xs overflow-x-auto w-full flex flex-col rounded-xl scroll-mt-4"
      >
        <div className="overflow-y-auto max-h-[650px] w-full">
          <table className="w-full text-left border-collapse table-auto text-xs min-w-[920px]">
            <thead>
              <tr className="bg-[#FFF4EB] border-b border-[#FFD8BA] text-[#C85512] uppercase font-bold tracking-wider sticky top-0 z-10">
                <th className="px-3 py-2.5 border-r border-[#FFD8BA] w-44">
                  Student Details
                </th>
                <th className="px-3 py-2.5 border-r border-[#FFD8BA] w-44">
                  Contact Info
                </th>
                <th className="px-3 py-2.5 border-r border-[#FFD8BA] w-24">
                  Locked Fee
                </th>
                <th className="px-3 py-2.5 border-r border-[#FFD8BA] w-24">
                  Paid Amount
                </th>
                <th className="px-3 py-2.5 border-r border-[#FFD8BA] w-24">
                  Remaining
                </th>
                <th className="px-3 py-2.5 border-r border-[#FFD8BA] text-center w-20">
                  Confirmed
                </th>
                <th className="px-3 py-2.5 border-r border-[#FFD8BA] min-w-[160px]">
                  Notes
                </th>
                <th className="px-3 py-2.5 text-center w-28">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedLeads.map((lead) => {
                const lockedFee = lead.locked_price || 0;
                const paidAmt = lead.paid_amount || 0;
                const pendingAmt = Math.max(0, lockedFee - paidAmt);

                return (
                  <tr
                    key={lead.id}
                    className="border-b border-[#FFE9D6] hover:bg-[#FFF9F4] transition-colors"
                  >
                    <td className="px-3 py-2 border-r border-[#FFE9D6] align-middle">
                      <p
                        className="font-bold text-[#1E293B] truncate max-w-[170px]"
                        title={lead.full_name}
                      >
                        {lead.full_name}
                      </p>
                    </td>
                    <td className="px-3 py-2 border-r border-[#FFE9D6] align-middle">
                      <p className="font-bold text-[#334155] leading-tight">
                        {lead.phone}
                      </p>
                      <p
                        className="text-[10px] font-bold text-[#64748B] truncate max-w-[170px] leading-tight mt-0.5"
                        title={lead.email || "N/A"}
                      >
                        {lead.email || "N/A"}
                      </p>
                    </td>
                    <td className="px-3 py-2 border-r border-[#FFE9D6] font-bold font-mono text-[#334155] align-middle whitespace-nowrap">
                      Rs. {lockedFee}
                    </td>
                    <td className="px-3 py-2 border-r border-[#FFE9D6] text-[#1E8F6F] font-bold font-mono align-middle whitespace-nowrap">
                      Rs. {paidAmt}
                      {!!lead.pending_amount && <span className="block text-xs text-amber-700">Pending review Rs. {lead.pending_amount}</span>}
                    </td>
                    <td
                      className={`px-3 py-2 border-r border-[#FFE9D6] font-bold font-mono align-middle whitespace-nowrap ${
                        pendingAmt > 0 ? "text-[#B23B3B]" : "text-[#334155]"
                      }`}
                    >
                      Rs. {pendingAmt}
                    </td>
                    <td className="px-3 py-2 border-r border-[#FFE9D6] text-center align-middle">
                      <input
                        type="checkbox"
                        checked={!!lead.is_confirmed}
                        onChange={() =>
                          toggleConfirmation(lead.id, !!lead.is_confirmed)
                        }
                        className="w-4 h-4 cursor-pointer accent-[#F37021] rounded"
                      />
                    </td>
                    <td className="px-3 py-1.5 border-r border-[#FFE9D6] align-middle">
                      <textarea
                        key={`${lead.id}-note-${lead.order_id ? lead.notes ?? "" : lead.remarks ?? ""}`}
                        rows={1}
                        className="w-full bg-[#FFFBF7] px-2 py-1.5 rounded outline-none border border-[#FFD8BA] focus:border-[#F37021] text-[11px] font-medium text-[#334155] resize-y min-h-[32px] leading-tight"
                        placeholder="Add notes..."
                        aria-label="Ordinary notes"
                        defaultValue={splitDeskNotes(lead.order_id ? lead.notes || "" : lead.remarks || "").ordinary}
                        onBlur={(e) => handleNotesUpdate(lead, e.target.value)}
                      />
                      <div className="mt-1 whitespace-pre-wrap break-words text-[11px] leading-4 text-slate-500">{deskSummary(lead.order_id ? lead.notes || "" : lead.remarks || "", true)}</div>
                    </td>
                    <td className="px-3 py-2 text-center align-middle">
                      <div className="flex items-center justify-center gap-1.5">
                        {lead.duplicateInvoice ? (
                          <span className="text-xs text-red-700">Multiple invoices · review links</span>
                        ) : !lead.order_id ? (
                          <button className="text-xs font-semibold text-blue-800" onClick={() => openEditLead(lead)}
                            title="No active invoice. Review the booking before recovery.">Review missing invoice</button>
                        ) : (
                          <a
                            href={`/invoice/${lead.order_id}?desk=physical&booking=${lead.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Invoice" aria-label="Invoice"
                            className="p-1.5 rounded-lg bg-[#FFF4EB] hover:bg-[#FFE6D1] text-[#F37021] transition-colors"
                          >
                            <FileText size={13} />
                          </a>
                        )}
                        <button
                          onClick={() => openEditLead(lead)}
                          title="Edit"
                          className="p-1.5 rounded-lg bg-[#FFFBF7] border border-[#FFD8BA] hover:bg-[#FFF4EB] text-[#F37021] transition-colors"
                        >
                          <Edit2 size={13} />
                        </button>
                        {(lead.pending_amount ?? 0) > 0 && lead.order_id && lead.order_updated_at && (
                          <button
                            onClick={() => rejectPendingLeadPayment(lead.id)}
                            title={`Reject unverified pending payment of Rs. ${lead.pending_amount}`}
                            className="px-2 py-1 rounded-lg bg-[#FFF4EB] text-[#C2410C] border border-[#FFD8BA] hover:bg-[#FFE6D1] text-[10px] font-bold whitespace-nowrap transition-colors"
                          >
                            Reject Pending (Rs.{lead.pending_amount})
                          </button>
                        )}
                        <button
                          onClick={() => deleteLead(lead.id)}
                          title="Delete"
                          className="p-1.5 rounded-lg bg-[#F3DAD6] text-[#B23B3B] border border-[#EAC2BC] hover:opacity-80 transition-colors"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {paginatedLeads.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="p-8 text-center font-bold text-[#5A6A85]"
                  >
                    No matching leads found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {filteredLeads.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between p-3 sm:p-4 border-t border-[#FFD8BA] bg-[#FFFBF7] shrink-0 gap-3">
            <span className="text-xs font-bold text-[#5A6A85]">
              Showing {startIndex + 1} to{" "}
              {Math.min(startIndex + ITEMS_PER_PAGE, filteredLeads.length)} of{" "}
              {filteredLeads.length} entries
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3.5 py-1.5 rounded-lg border border-[#FFD8BA] text-xs font-bold bg-white text-[#F37021] disabled:opacity-50 hover:bg-[#FFF4EB] transition-colors"
              >
                Previous
              </button>
              <button
                onClick={() =>
                  setCurrentPage((p) => Math.min(totalPages, p + 1))
                }
                disabled={currentPage === totalPages || totalPages === 0}
                className="px-3.5 py-1.5 rounded-lg border border-[#FFD8BA] text-xs font-bold bg-white text-[#F37021] disabled:opacity-50 hover:bg-[#FFF4EB] transition-colors"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {isAddingLead && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#1B3B8B]/40 p-3 backdrop-blur-sm"
          onClick={() => setIsAddingLead(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-sm w-full relative overflow-hidden flex flex-col border border-[#FFD8BA]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 border-b-4 border-b-[#F37021] bg-[#FFFBF7] flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="text-base sm:text-xl font-sans font-extrabold text-[#F37021]">
                  Add Physical Lead
                </h3>
                <p className="text-xs font-bold text-[#5A6A85] truncate mt-0.5">
                  {selectedCourse.title}
                </p>
              </div>
              <button
                onClick={() => setIsAddingLead(false)}
                className="text-[#5A6A85] hover:text-[#F37021] p-1"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-3.5">
              <div>
                <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={newLead.full_name}
                  onChange={(e) =>
                    setNewLead({ ...newLead, full_name: e.target.value })
                  }
                  className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
                  placeholder="John Doe"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  value={newLead.email}
                  onChange={(e) =>
                    setNewLead({ ...newLead, email: e.target.value })
                  }
                  className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
                  placeholder="john@example.com"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                  Phone Number
                </label>
                <input
                  type="text"
                  value={newLead.phone}
                  onChange={(e) =>
                    setNewLead({ ...newLead, phone: e.target.value })
                  }
                  className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
                  placeholder="98XXXXXXXX"
                />
              </div>
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#FFE9D6]">
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Locked Price
                  </label>
                  <input
                    type="number"
                    value={newLead.locked_price}
                    onChange={(e) =>
                      setNewLead({
                        ...newLead,
                        locked_price: Number(e.target.value),
                      })
                    }
                    className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#F37021] text-xs sm:text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Paid Amount
                  </label>
                  <input
                    type="number"
                    value={newLead.paid_amount}
                    onChange={(e) =>
                      setNewLead({
                        ...newLead,
                        paid_amount: Number(e.target.value),
                      })
                    }
                    className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#1E8F6F] font-bold text-[#1E8F6F] text-xs sm:text-sm font-mono"
                  />
                </div>
              </div>
            </div>
            <div className="p-3.5 sm:p-5 border-t border-[#FFD8BA] bg-[#FFFBF7] flex justify-end gap-2.5">
              <button
                onClick={() => setIsAddingLead(false)}
                disabled={isSubmittingLead}
                className="px-4 py-2 font-bold text-[#5A6A85] hover:text-[#1E293B] transition-colors text-xs sm:text-sm"
              >
                Cancel
              </button>
              <button
                onClick={saveManualLead}
                disabled={isSubmittingLead}
                className={`px-5 py-2 rounded-xl font-bold bg-[#F37021] text-white shadow-sm transition-colors text-xs sm:text-sm ${
                  isSubmittingLead ? "opacity-70" : "hover:bg-[#D95E14]"
                }`}
              >
                {isSubmittingLead ? "Adding..." : "Add Lead"}
              </button>
            </div>
          </div>
        </div>
      )}

      {editLeadModalElement}
    </div>
  );
}

/* ============================================================================
   BOOKINGS MANAGER (Dual GyanHub Blue & Orange Desk Switcher)
============================================================================ */

function BookingsManager({
  courses,
  enrollments,
  batches,
  syllabi,
  physicalCourses,
  physicalLeads,
  orders,
  refresh,
}: {
  courses: OnlineCourse[];
  enrollments: Enrollment[];
  batches: CourseBatch[];
  syllabi: Syllabus[];
  physicalCourses: PhysicalCourse[];
  physicalLeads: PhysicalLead[];
  orders: Order[];
  refresh: () => void;
}) {
  const [bookingType, setBookingType] = useState<"online" | "physical">(
    "online"
  );
  const [showAllTime, setShowAllTime] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-4 sm:space-y-6 w-full pb-16"
    >
      <SectionHeader
        eyebrow="Enrollment Desk"
        title="Bookings & Leads"
        subtitle="Two desks, one ledger — online enrollments and walk-in leads."
        action={
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full md:w-auto">
            <button
              onClick={() => setShowAllTime((prev) => !prev)}
              className={`px-3 py-2 sm:px-4 sm:py-2.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 shadow-2xs whitespace-nowrap ${
                showAllTime
                  ? "bg-[#1B3B8B] text-white border-[#1B3B8B]"
                  : "bg-white text-[#1B3B8B] border-[#DCE5F7] hover:border-[#F37021]"
              }`}
              title="Toggle between last 75 days of active courses/batches and all-time history"
            >
              <Clock
                size={14}
                className={showAllTime ? "text-[#F37021]" : ""}
              />
              {showAllTime ? "All Time" : "Show All Time"}
            </button>

            <div className="flex bg-white p-1 rounded-xl border border-[#DCE5F7] shadow-2xs flex-1 md:flex-none">
              <button
                onClick={() => setBookingType("online")}
                className={`flex-1 justify-center px-3.5 sm:px-5 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  bookingType === "online"
                    ? "bg-[#1B3B8B] text-white shadow-2xs"
                    : "text-[#5A6A85] hover:text-[#1B3B8B]"
                }`}
              >
                <Globe2 size={14} /> Online
              </button>
              <button
                onClick={() => setBookingType("physical")}
                className={`flex-1 justify-center px-3.5 sm:px-5 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  bookingType === "physical"
                    ? "bg-[#F37021] text-white shadow-2xs"
                    : "text-[#5A6A85] hover:text-[#F37021]"
                }`}
              >
                <Building2 size={14} /> Physical
              </button>
            </div>
          </div>
        }
      />

      {bookingType === "online" ? (
        <OnlineBookingsView
          courses={courses}
          enrollments={enrollments}
          batches={batches}
          syllabi={syllabi}
          orders={orders}
          showAllTime={showAllTime}
          refresh={refresh}
        />
      ) : (
        <PhysicalLeadsView
          physicalCourses={physicalCourses}
          data={physicalLeads}
          orders={orders}
          showAllTime={showAllTime}
          refresh={refresh}
        />
      )}
    </motion.div>
  );
}

/* ============================================================================
   ROOT PAGE (/gh-command/bookings)
============================================================================ */

export default function BookingsPage() {
  const supabase = useSupabase();
  const router = useRouter();

  const [isLocked, setIsLocked] = useState(true);
  const [loginUser, setLoginUser] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  useEffect(() => {
    let active = true;

    checkCommandSession()
      .then((authenticated) => {
        if (active) setIsLocked(!authenticated);
      })
      .catch(() => {
        if (active) setIsLocked(true);
      })
      .finally(() => {
        if (active) setLoadingAuth(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const isUnlocked = !isLocked && !loadingAuth;

  const { orders, enrollments, refresh: refreshOrdersAndEnr } =
    useOrdersAndEnrollments(supabase, isUnlocked);
  const { courses, batches, syllabi, refresh: refreshCoursesAndBatches } =
    useCoursesAndBatches(supabase, isUnlocked);
  const { physicalCourses, physicalLeads, refresh: refreshPhysical } =
    usePhysical(supabase, isUnlocked);

  const refreshAll = useCallback(() => {
    refreshOrdersAndEnr();
    refreshPhysical();
    refreshCoursesAndBatches();
  }, [refreshOrdersAndEnr, refreshPhysical, refreshCoursesAndBatches]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (signingIn) return;

    setSigningIn(true);
    setLoginError("");

    try {
      const success = await unlockCommand(loginUser, loginPass);

      if (success) {
        setIsLocked(false);
        setLoginPass("");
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

      setIsLocked(true);
      setLoginPass("");
      setLoginUser("");
      setLoginError("");
      setIsSidebarOpen(false);
    } catch {
      window.alert("Unable to sign out. Please try again.");
    }
  };

  if (loadingAuth) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#14161F] text-[#B8862E]">
        <Loader2 className="animate-spin" size={32} />
      </div>
    );
  }

  if (isLocked) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#14161F] px-4 overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.04] pointer-events-none"
          style={{
            backgroundImage:
              "repeating-linear-gradient(0deg, transparent, transparent 27px, #B8862E 28px)",
          }}
        />
        <div className="bg-[#F6F3EC] p-6 sm:p-10 rounded-2xl shadow-2xl max-w-sm w-[95%] sm:w-full relative border border-[#E6E0D2]">
          <div className="absolute -top-9 left-1/2 -translate-x-1/2 h-16 w-16 bg-[#B8862E] rounded-full flex items-center justify-center border-4 border-[#14161F] shadow-xl">
            <Lock className="text-white" size={26} />
          </div>
          <p className="text-center text-[10px] font-bold uppercase tracking-[0.3em] text-[#B8862E] mt-8">
            Registrar Access
          </p>
          <h2 className="text-2xl sm:text-3xl font-serif font-bold text-center text-[#14161F] mt-1 mb-8">
            Ledger Locked
          </h2>
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-[10px] font-bold text-[#857D6E] uppercase tracking-widest mb-2">
                Username
              </label>
              <input
                type="text" required autoComplete="username"
                value={loginUser}
                onChange={(e) => setLoginUser(e.target.value)}
                className="w-full bg-white p-3.5 rounded-lg outline-none border border-[#E6E0D2] focus:border-[#B8862E] font-bold text-[#14161F] transition-colors"
                placeholder="Username"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#857D6E] uppercase tracking-widest mb-2">
                Password
              </label>
              <input
                type="password" required autoComplete="current-password"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                className="w-full bg-white p-3.5 rounded-lg outline-none border border-[#E6E0D2] focus:border-[#B8862E] font-bold text-[#14161F] transition-colors"
                placeholder="Password"
              />
            </div>
            {loginError && (
              <p className="text-[#B23B3B] text-xs font-bold text-center mt-2">
                {loginError}
              </p>
            )}
            <button
              type="submit" disabled={signingIn}
              className="w-full bg-[#14161F] hover:bg-[#22242F] text-white font-bold py-3.5 rounded-lg shadow-lg transition-all mt-4 tracking-wide"
            >
              Unlock Dashboard
            </button>
          </form>
        </div>
      </div>
    );
  }

  const navItems: {
    key: string;
    label: string;
    icon: React.ReactNode;
    route?: string;
  }[] = [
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
    {
      key: "CRM",
      label: "CRM",
      icon: <Users size={17} />,
      route: "/gh-command/crm",
    },
  ];

  const handleNavClick = (route?: string) => {
    setIsSidebarOpen(false);
    if (route) {
      router.push(route);
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col md:flex-row bg-[#F4F7FC] text-[#1E293B] font-sans">
      {/* Mobile Top Header */}
      <div className="md:hidden flex items-center justify-between bg-[#14161F] text-white px-3.5 py-2.5 shrink-0 shadow-md relative z-40">
        <div className="flex items-center gap-2.5">
          <div className="h-7 w-7 rounded bg-[#B8862E] flex items-center justify-center text-[#14161F] font-serif font-bold text-xs">
            GH
          </div>
          <span className="font-serif font-bold text-sm">The Registrar</span>
        </div>
        <button
          onClick={() => setIsSidebarOpen(true)}
          className="text-[#B4AF9F] p-1.5"
        >
          <Menu size={20} />
        </button>
      </div>

      {/* Mobile Sidebar Overlay */}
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

      {/* Sidebar */}
      <aside
        className={`fixed md:relative z-50 transform transition-transform duration-300 w-64 md:w-72 bg-[#14161F] text-[#B4AF9F] flex flex-col h-full overflow-y-auto no-scrollbar border-r border-black/30 shrink-0 ${
          isSidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        <div className="p-6 sm:p-8 flex items-center justify-between gap-3 md:justify-start">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-[#B8862E] flex items-center justify-center text-[#14161F] font-serif font-bold text-base shadow-lg">
              GH
            </div>
            <div>
              <p className="text-base sm:text-lg font-serif font-bold text-white tracking-tight leading-tight">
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
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 px-3 sm:px-4 space-y-1 mt-2 pb-8">
          {navItems.map((item) => (
            <SidebarBtn
              key={item.key}
              icon={item.icon}
              label={item.label}
              active={item.key === "Bookings"}
              onClick={() => handleNavClick(item.route)}
            />
          ))}
        </nav>

        <div className="p-3 sm:p-4 border-t border-white/10 shrink-0">
          <SidebarBtn
            icon={<LogOut size={16} />}
            label="Lock Screen"
            color="text-[#C97B6B] hover:bg-[#B23B3B]/10"
            onClick={handleLogout}
          />
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-2.5 sm:p-6 lg:p-8 h-full relative overflow-y-auto overflow-x-hidden min-w-0 bg-gradient-to-b from-[#EEF3FC]/70 via-[#F4F7FC] to-[#FFF9F4]/60">
        <BookingsManager
          courses={courses}
          enrollments={enrollments}
          batches={batches}
          syllabi={syllabi}
          physicalCourses={physicalCourses}
          physicalLeads={physicalLeads}
          orders={orders}
          refresh={refreshAll}
        />
      </main>
    </div>
  );
}