"use client";
import { refreshPublishedCourses } from "./revalidate";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Award,
  Building2,
  CalendarDays,
  Clock,
  Edit2,
  FileText,
  Globe2,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  Monitor,
  Plus,
  Search,
  ShoppingCart,
  Star,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { createClient } from '@/lib/command-client';
import NepaliDate from "nepali-date-converter";

/* ============================================================================
   INTERFACES & NEPALI CALENDAR HELPERS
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

const BS_YEARS = [2080, 2081, 2082, 2083, 2084, 2085];

function isoToBsDateTime(iso?: string): {
  bsYear: number;
  bsMonth: number;
  bsDay: number;
  timeStr: string;
} {
  const fallbackDate = iso ? new Date(iso) : new Date();
  const safeDate = Number.isNaN(fallbackDate.getTime()) ? new Date() : fallbackDate;
  try {
    const nd = new NepaliDate(safeDate);
    const hours = String(safeDate.getHours()).padStart(2, "0");
    const mins = String(safeDate.getMinutes()).padStart(2, "0");
    return {
      bsYear: nd.getYear(),
      bsMonth: nd.getMonth(),
      bsDay: nd.getDate(),
      timeStr: iso ? `${hours}:${mins}` : "20:00",
    };
  } catch {
    const nowBs = new NepaliDate(new Date());
    return {
      bsYear: nowBs.getYear(),
      bsMonth: nowBs.getMonth(),
      bsDay: nowBs.getDate(),
      timeStr: "20:00",
    };
  }
}

function bsDateTimeToIso(
  bsYear: number,
  bsMonth: number,
  bsDay: number,
  timeStr: string
): string {
  const nd = new NepaliDate(bsYear, bsMonth, bsDay);
  const jsDate = nd.toJsDate();
  const [hStr, mStr] = (timeStr || "00:00").split(":");
  const h = Number.isNaN(Number(hStr)) ? 0 : Number(hStr);
  const m = Number.isNaN(Number(mStr)) ? 0 : Number(mStr);
  jsDate.setHours(h, m, 0, 0);
  return jsDate.toISOString();
}

function formatBsDisplay(iso?: string): string {
  if (!iso) return "Not set";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Not set";
  try {
    const nd = new NepaliDate(d);
    const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return `${BS_MONTHS[nd.getMonth()]} ${nd.getDate()}, ${nd.getYear()} · ${time}`;
  } catch {
    return d.toLocaleString();
  }
}

function toTimestamp(val?: string | null): number {
  if (!val) return 0;
  const t = new Date(val).getTime();
  return Number.isNaN(t) ? 0 : t;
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
   CUSTOM HOOKS (Supabase & Real-Time Data)
============================================================================ */

function useSupabase() {
  return useMemo(() => createClient(), []);
}

function useCoursesAndBatches(supabase: any, enabled: boolean) {
  const [courses, setCourses] = useState<OnlineCourse[]>([]);
  const [batches, setBatches] = useState<CourseBatch[]>([]);

  const fetchData = useCallback(async () => {
    const [curRes, batchRes] = await Promise.all([
      supabase
        .from("online_courses_v2")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("course_batches_v2")
        .select("*")
        .order("batch_no", { ascending: false }),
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
  }, [supabase]);

  useEffect(() => {
    if (!enabled) return;
    fetchData();
    const channel = supabase
      .channel("batches_online_courses_batches")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "online_courses_v2" },
        fetchData
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "course_batches_v2" },
        fetchData
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [enabled, fetchData, supabase]);

  return { courses, batches, refresh: fetchData };
}

function usePhysicalCourses(supabase: any, enabled: boolean) {
  const [physicalCourses, setPhysicalCourses] = useState<PhysicalCourse[]>([]);

  const fetchData = useCallback(async () => {
    const { data, error } = await supabase
      .from("physicalcourses")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) console.error("Physical Courses Fetch Error:", error);
    else setPhysicalCourses(data);
  }, [supabase]);

  useEffect(() => {
    if (!enabled) return;
    fetchData();
    const channel = supabase
      .channel("batches_physical_courses")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "physicalcourses" },
        fetchData
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [enabled, fetchData, supabase]);

  return { physicalCourses, refresh: fetchData };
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

function SearchBar({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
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
        className="w-full pl-9 pr-4 py-2.5 sm:py-3 bg-white rounded-xl border border-[#DCE5F7] shadow-2xs outline-none focus:border-[#F37021] transition-all font-medium text-[#1E293B] text-xs sm:text-sm"
      />
    </div>
  );
}

function ToggleSwitch({
  checked,
  onChange,
  label,
  activeColor = "#1B3B8B",
}: {
  checked: boolean;
  onChange: () => void;
  label?: string;
  activeColor?: string;
}) {
  return (
    <div
      className="flex items-center gap-2 cursor-pointer"
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
    >
      <div
        className="w-10 h-6 flex items-center rounded-full p-1 transition-colors duration-300 shrink-0"
        style={{ backgroundColor: checked ? activeColor : "#CBD5E1" }}
      >
        <div
          className={`bg-white w-4 h-4 rounded-full shadow-xs transform transition-transform duration-300 ${
            checked ? "translate-x-4" : "translate-x-0"
          }`}
        />
      </div>
      {label && (
        <span
          className="text-xs font-bold whitespace-nowrap"
          style={{ color: checked ? activeColor : "#5A6A85" }}
        >
          {label}
        </span>
      )}
    </div>
  );
}

/* ============================================================================
   ONLINE COURSES & BATCHES MANAGEMENT (GYANHUB BLUE #1B3B8B + BS CALENDAR)
============================================================================ */

function OnlineBatchManager({
  data,
  batches,
  refresh,
}: {
  data: OnlineCourse[];
  batches: CourseBatch[];
  refresh: () => void;
}) {
  const supabase = useSupabase();
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Partial<OnlineCourse>>({});
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<Partial<CourseBatch>>({});

  // Nepali BS Date & Time state for batch start_datetime
  const [bsYear, setBsYear] = useState<number>(2083);
  const [bsMonth, setBsMonth] = useState<number>(7);
  const [bsDay, setBsDay] = useState<number>(1);
  const [bsTime, setBsTime] = useState<string>("20:00");

  // Active batch first, then sort remaining courses by latest activity
  const sortedCourses = useMemo(() => {
    return [...data].sort((a, b) => {
      const aBatches = batches.filter((bt) => bt.course_id === a.id);
      const bBatches = batches.filter((bt) => bt.course_id === b.id);

      const aHasActiveBatch = aBatches.some(
        (bt) => bt.is_active || (a.active_batch_no && bt.batch_no === a.active_batch_no)
      );
      const bHasActiveBatch = bBatches.some(
        (bt) => bt.is_active || (b.active_batch_no && bt.batch_no === b.active_batch_no)
      );

      if (aHasActiveBatch !== bHasActiveBatch) {
        return aHasActiveBatch ? -1 : 1;
      }

      const aLatest = Math.max(
        toTimestamp(a.start_datetime),
        toTimestamp(a.created_at),
        ...aBatches.map((bt) =>
          Math.max(toTimestamp(bt.start_datetime), toTimestamp(bt.created_at))
        )
      );
      const bLatest = Math.max(
        toTimestamp(b.start_datetime),
        toTimestamp(b.created_at),
        ...bBatches.map((bt) =>
          Math.max(toTimestamp(bt.start_datetime), toTimestamp(bt.created_at))
        )
      );

      return bLatest - aLatest;
    });
  }, [data, batches]);

  const openCourseEdit = (course: OnlineCourse) => {
    setEditingCourse({ ...course });
    setCourseModalOpen(true);
  };

  const saveCourse = async () => {
    if (!editingCourse.id) return;
    const { error } = await supabase
      .from("online_courses_v2")
      .update({
        name: editingCourse.title,
        fee: Number(editingCourse.fee),
        discount: Number(editingCourse.discount),
        active_batch_no: Number(editingCourse.active_batch_no),
        is_active: editingCourse.is_active,
      })
      .eq("syllabus_id", editingCourse.id);
    if (error) {
      alert("Course Update Error: " + error.message);
      return;
    }
    setCourseModalOpen(false);
    await refreshPublishedCourses();
    refresh();
  };

  const toggleCourseStatus = async (course: OnlineCourse) => {
    const { error } = await supabase
      .from("online_courses_v2")
      .update({ is_active: !course.is_active })
      .eq("syllabus_id", course.id);
    if (error) alert(error.message);
    else { await refreshPublishedCourses(); refresh(); }
  };

  const openBatchEdit = (
    batch: Partial<CourseBatch>,
    courseId: string,
    courseName: string
  ) => {
    const parsed = isoToBsDateTime(batch.start_datetime);
    setBsYear(parsed.bsYear);
    setBsMonth(parsed.bsMonth);
    setBsDay(parsed.bsDay);
    setBsTime(parsed.timeStr);

    setEditingBatch({
      ...batch,
      course_id: courseId,
      course_name: courseName,
      is_active: batch.is_active ?? true,
    });
    setBatchModalOpen(true);
  };

  const saveBatch = async () => {
    if (!editingBatch.course_id || !editingBatch.batch_no) {
      alert("Syllabus ID and Batch No are required.");
      return;
    }

    let computedStartIso: string | null = null;
    try {
      computedStartIso = bsDateTimeToIso(bsYear, bsMonth, bsDay, bsTime);
    } catch {
      alert("Invalid Nepali BS date selected.");
      return;
    }

    const payload = {
      syllabus_id: editingBatch.course_id,
      course_name: editingBatch.course_name,
      batch_no: editingBatch.batch_no,
      start_datetime: computedStartIso,
      timing: editingBatch.timing || null,
      online_class_link: editingBatch.online_class_link || null,
      google_classroom_link: editingBatch.google_classroom_link || null,
      whatsapp_group_link: editingBatch.whatsapp_group_link || null,
      is_active: editingBatch.is_active,
    };
    if (editingBatch.id) {
      const { error } = await supabase
        .from("course_batches_v2")
        .update(payload)
        .eq("id", editingBatch.id);
      if (error) {
        alert("Batch Update Error: " + error.message);
        return;
      }
    } else {
      const { error } = await supabase.from("course_batches_v2").insert([payload]);
      if (error) {
        alert("Batch Create Error: " + error.message);
        return;
      }
    }
    setBatchModalOpen(false);
    await refreshPublishedCourses();
    refresh();
  };

  const toggleBatchStatus = async (batch: CourseBatch) => {
    const { error } = await supabase
      .from("course_batches_v2")
      .update({ is_active: !batch.is_active })
      .eq("id", batch.id);
    if (error) alert(error.message);
    else { await refreshPublishedCourses(); refresh(); }
  };

  if (selectedCourseId) {
    const selectedCourse = data.find((c) => c.id === selectedCourseId);
    if (!selectedCourse) return <p>Course not found</p>;

    const courseBatches = batches
      .filter((b) => b.course_id === selectedCourseId)
      .sort((a, b) => {
        const timeA = a.start_datetime ? new Date(a.start_datetime).getTime() : 0;
        const timeB = b.start_datetime ? new Date(b.start_datetime).getTime() : 0;
        return timeB - timeA;
      });

    const maxBatchNo = courseBatches.reduce(
      (max, b) => Math.max(max, b.batch_no || 0),
      0
    );

    const previewIso = (() => {
      try {
        return bsDateTimeToIso(bsYear, bsMonth, bsDay, bsTime);
      } catch {
        return "";
      }
    })();

    return (
      <div className="space-y-4 sm:space-y-6 w-full">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setSelectedCourseId(null)}
              className="p-2 sm:p-2.5 bg-white border border-[#DCE5F7] rounded-xl hover:bg-[#EEF3FC] transition-colors shadow-2xs shrink-0"
            >
              <ArrowLeft size={18} className="text-[#1B3B8B]" />
            </button>
            <div className="min-w-0">
              <p className="text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.22em] text-[#F37021]">
                Batch Management · BS Calendar
              </p>
              <h2 className="text-base sm:text-xl md:text-2xl font-sans font-extrabold text-[#1B3B8B] truncate">
                {selectedCourse.title}
              </h2>
            </div>
          </div>
          <button
            onClick={() =>
              openBatchEdit(
                { batch_no: maxBatchNo + 1 },
                selectedCourse.id,
                selectedCourse.title
              )
            }
            className="w-full sm:w-auto justify-center bg-[#1B3B8B] hover:bg-[#142B6F] text-white px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 shadow-2xs transition-all whitespace-nowrap"
          >
            <Plus size={16} className="text-[#F37021]" /> Create New Batch
          </button>
        </div>

        <div className="bg-white rounded-xl sm:rounded-2xl shadow-2xs border border-[#DCE5F7] border-t-4 border-t-[#1B3B8B] overflow-x-auto w-full">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="bg-[#EEF3FC] border-b border-[#DCE5F7] text-[10px] font-bold text-[#1B3B8B] uppercase tracking-widest">
                <th className="p-3.5 w-20 text-center">No.</th>
                <th className="p-3.5">Schedule (BS)</th>
                <th className="p-3.5">Links</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBF0FA]">
              {courseBatches.map((batch) => (
                <tr
                  key={batch.id}
                  className="hover:bg-[#F5F8FF]"
                >
                  <td className="p-3.5 text-center">
                    <span className="w-9 h-9 mx-auto bg-[#EEF3FC] text-[#1B3B8B] border border-[#C8D7F5] rounded-xl flex items-center justify-center font-extrabold text-base">
                      {batch.batch_no}
                    </span>
                  </td>
                  <td className="p-3.5">
                    <p className="font-bold text-[#1B3B8B] flex items-center gap-1.5 text-xs sm:text-sm">
                      <Clock size={13} className="text-[#F37021] shrink-0" />
                      {formatBsDisplay(batch.start_datetime)}
                    </p>
                    <p className="text-[11px] sm:text-xs font-bold text-[#5A6A85] mt-1 line-clamp-1">
                      Timing: {batch.timing || "TBD"}
                    </p>
                  </td>
                  <td className="p-3.5 space-y-1">
                    {batch.online_class_link ? (
                      <a
                        href={batch.online_class_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-bold text-[#1B3B8B] hover:underline flex items-center gap-1.5 truncate max-w-[150px]"
                      >
                        <Monitor size={12} className="shrink-0" /> Class
                      </a>
                    ) : (
                      <p className="text-[10px] font-bold text-[#94A3B8]">
                        No Class Link
                      </p>
                    )}
                    {batch.google_classroom_link ? (
                      <a
                        href={batch.google_classroom_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-bold text-[#1E8F6F] hover:underline flex items-center gap-1.5 truncate max-w-[150px]"
                      >
                        <GraduationCap size={12} className="shrink-0" /> Classroom
                      </a>
                    ) : (
                      <p className="text-[10px] font-bold text-[#94A3B8]">
                        No Classroom
                      </p>
                    )}
                    {batch.whatsapp_group_link ? (
                      <a
                        href={batch.whatsapp_group_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-bold text-[#F37021] hover:underline flex items-center gap-1.5 truncate max-w-[150px]"
                      >
                        <MessageCircle size={12} className="shrink-0" /> WhatsApp
                      </a>
                    ) : (
                      <p className="text-[10px] font-bold text-[#94A3B8]">
                        No WhatsApp
                      </p>
                    )}
                  </td>
                  <td className="p-3.5">
                    <ToggleSwitch
                      checked={batch.is_active}
                      onChange={() => toggleBatchStatus(batch)}
                      label={batch.is_active ? "Active" : "Archived"}
                      activeColor="#1B3B8B"
                    />
                  </td>
                  <td className="p-3.5 text-right">
                    <button
                      onClick={() =>
                        openBatchEdit(
                          batch,
                          selectedCourse.id,
                          selectedCourse.title
                        )
                      }
                      className="p-2 text-[#1B3B8B] bg-[#EEF3FC] rounded-lg hover:bg-[#DCE5F7]"
                      title="Edit Batch"
                    >
                      <Edit2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
              {courseBatches.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="p-8 text-center font-bold text-[#5A6A85]"
                  >
                    No batches created for this course yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {batchModalOpen && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-[#1B3B8B]/40 p-3 backdrop-blur-sm"
            onClick={() => setBatchModalOpen(false)}
          >
            <div
              className="bg-white rounded-2xl shadow-2xl max-w-lg w-full relative overflow-hidden flex flex-col max-h-[90vh] border border-[#DCE5F7]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-4 sm:p-5 border-b-4 border-b-[#F37021] bg-gradient-to-r from-[#1B3B8B] to-[#2552B8] text-white flex items-center justify-between">
                <div className="min-w-0">
                  <h3 className="text-base sm:text-xl font-sans font-extrabold truncate">
                    {editingBatch.id
                      ? `Edit Batch ${editingBatch.batch_no}`
                      : "Create New Batch"}
                  </h3>
                  <p className="text-xs text-blue-100 font-bold truncate mt-0.5">
                    {selectedCourse.title}
                  </p>
                </div>
                <button
                  onClick={() => setBatchModalOpen(false)}
                  className="text-blue-100 hover:text-white p-1 shrink-0"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                      Batch No.
                    </label>
                    <input
                      type="number"
                      className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm"
                      value={editingBatch.batch_no || ""}
                      onChange={(e) =>
                        setEditingBatch({
                          ...editingBatch,
                          batch_no: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                      Status
                    </label>
                    <div className="pt-1.5">
                      <ToggleSwitch
                        checked={!!editingBatch.is_active}
                        onChange={() =>
                          setEditingBatch({
                            ...editingBatch,
                            is_active: !editingBatch.is_active,
                          })
                        }
                        label={editingBatch.is_active ? "Active" : "Inactive"}
                        activeColor="#1B3B8B"
                      />
                    </div>
                  </div>
                </div>

                {/* Nepali (BS) Calendar Start Date & Time Picker */}
                <div className="rounded-xl border border-[#DCE5F7] bg-[#F8FAFF] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[10px] font-extrabold uppercase tracking-wider text-[#1B3B8B]">
                      Start Date &amp; Time (Nepali BS)
                    </label>
                    {previewIso && (
                      <span className="text-[10px] font-bold text-[#F37021]">
                        {formatBsDisplay(previewIso)}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <span className="block text-[9px] font-bold uppercase text-[#5A6A85] mb-1">
                        BS Year
                      </span>
                      <select
                        value={bsYear}
                        onChange={(e) => setBsYear(Number(e.target.value))}
                        className="w-full bg-white p-2 rounded-lg border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1B3B8B] text-xs outline-none"
                      >
                        {BS_YEARS.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <span className="block text-[9px] font-bold uppercase text-[#5A6A85] mb-1">
                        BS Month
                      </span>
                      <select
                        value={bsMonth}
                        onChange={(e) => setBsMonth(Number(e.target.value))}
                        className="w-full bg-white p-2 rounded-lg border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1B3B8B] text-xs outline-none"
                      >
                        {BS_MONTHS.map((m, idx) => (
                          <option key={m} value={idx}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <span className="block text-[9px] font-bold uppercase text-[#5A6A85] mb-1">
                        Day (1–32)
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={32}
                        value={bsDay}
                        onChange={(e) => setBsDay(Number(e.target.value) || 1)}
                        className="w-full bg-white p-2 rounded-lg border border-[#DCE5F7] focus:border-[#1B3B8B] font-mono font-bold text-[#1B3B8B] text-xs outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <span className="block text-[9px] font-bold uppercase text-[#5A6A85] mb-1">
                      Time
                    </span>
                    <input
                      type="time"
                      value={bsTime}
                      onChange={(e) => setBsTime(e.target.value)}
                      className="w-full bg-white p-2 rounded-lg border border-[#DCE5F7] focus:border-[#1B3B8B] font-mono font-bold text-[#1E293B] text-xs outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Timing Description
                  </label>
                  <input
                    type="text"
                    className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm"
                    value={editingBatch.timing || ""}
                    onChange={(e) =>
                      setEditingBatch({ ...editingBatch, timing: e.target.value })
                    }
                    placeholder="e.g., 8:00 PM to 9:30 PM"
                  />
                </div>
                <hr className="border-[#EBF0FA]" />
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Online Class Link
                  </label>
                  <input
                    type="text"
                    className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm"
                    value={editingBatch.online_class_link || ""}
                    onChange={(e) =>
                      setEditingBatch({
                        ...editingBatch,
                        online_class_link: e.target.value,
                      })
                    }
                    placeholder="https://meet.google.com/..."
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Google Classroom Link
                  </label>
                  <input
                    type="text"
                    className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm"
                    value={editingBatch.google_classroom_link || ""}
                    onChange={(e) =>
                      setEditingBatch({
                        ...editingBatch,
                        google_classroom_link: e.target.value,
                      })
                    }
                    placeholder="https://classroom.google.com/..."
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    WhatsApp Group Link
                  </label>
                  <input
                    type="text"
                    className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm"
                    value={editingBatch.whatsapp_group_link || ""}
                    onChange={(e) =>
                      setEditingBatch({
                        ...editingBatch,
                        whatsapp_group_link: e.target.value,
                      })
                    }
                    placeholder="https://chat.whatsapp.com/..."
                  />
                </div>
              </div>
              <div className="p-3.5 sm:p-5 border-t border-[#DCE5F7] bg-[#F8FAFF] flex justify-end gap-2.5 shrink-0">
                <button
                  onClick={() => setBatchModalOpen(false)}
                  className="px-4 py-2 font-bold text-[#5A6A85] hover:text-[#1E293B] text-xs sm:text-sm"
                >
                  Cancel
                </button>
                <button
                  onClick={saveBatch}
                  className="px-5 py-2 rounded-xl font-bold bg-[#1B3B8B] hover:bg-[#142B6F] text-white shadow-sm transition-colors text-xs sm:text-sm"
                >
                  Save Batch
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6 w-full">
      <div className="bg-white rounded-xl sm:rounded-2xl shadow-2xs border border-[#DCE5F7] border-t-4 border-t-[#1B3B8B] overflow-x-auto w-full">
        <table className="w-full text-left border-collapse min-w-[680px]">
          <thead>
            <tr className="bg-[#EEF3FC] border-b border-[#DCE5F7] text-[10px] font-bold text-[#1B3B8B] uppercase tracking-widest">
              <th className="p-4">Course</th>
              <th className="p-4">Pricing</th>
              <th className="p-4 text-center">Active Batch</th>
              <th className="p-4 text-center">Status</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EBF0FA]">
            {sortedCourses.map((course) => {
              const courseBatches = batches.filter((b) => b.course_id === course.id);
              const hasActiveBatch = courseBatches.some(
                (b) =>
                  b.is_active ||
                  (course.active_batch_no && b.batch_no === course.active_batch_no)
              );

              return (
                <tr
                  key={course.id}
                  className="hover:bg-[#F5F8FF] cursor-pointer"
                  onClick={() => openCourseEdit(course)}
                >
                  <td className="p-4">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-bold text-[#1B3B8B] text-sm md:text-base line-clamp-1">
                        {course.title}
                      </p>
                      {hasActiveBatch && (
                        <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded bg-[#EEF3FC] text-[#1B3B8B] border border-[#C8D7F5]">
                          Active Batch
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-[#64748B] font-mono font-bold mt-0.5">
                      ID: {course.id}
                    </p>
                  </td>
                  <td className="p-4 whitespace-nowrap">
                    <p className="font-bold text-sm text-[#1E293B]">
                      Rs. {course.fee}
                    </p>
                    {course.discount > 0 ? (
                      <p className="text-[10px] text-[#1E8F6F] font-bold bg-[#DCEEE6] px-2 py-0.5 rounded inline-block mt-1">
                        {course.discount}% Discount
                      </p>
                    ) : (
                      <p className="text-[10px] font-bold text-[#64748B] mt-1">
                        No Discount
                      </p>
                    )}
                  </td>
                  <td className="p-4 text-center">
                    <span className="inline-block bg-[#EEF3FC] text-[#1B3B8B] font-bold px-3 py-1 rounded-xl border border-[#C8D7F5] text-sm md:text-base">
                      {course.active_batch_no || "-"}
                    </span>
                  </td>
                  <td
                    className="p-4"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex justify-center">
                      <ToggleSwitch
                        checked={course.is_active}
                        onChange={() => toggleCourseStatus(course)}
                        label={course.is_active ? "Active" : "Hidden"}
                        activeColor="#1B3B8B"
                      />
                    </div>
                  </td>
                  <td
                    className="p-4 text-right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedCourseId(course.id);
                      }}
                      className="px-3.5 py-2 text-xs font-bold text-white bg-[#1B3B8B] hover:bg-[#142B6F] rounded-xl shadow-2xs transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ml-auto"
                    >
                      <Layers size={13} className="text-[#F37021]" /> Batches
                    </button>
                  </td>
                </tr>
              );
            })}
            {sortedCourses.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="p-10 text-center font-bold text-[#5A6A85]"
                >
                  No online courses found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {courseModalOpen && editingCourse && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#1B3B8B]/40 p-3 backdrop-blur-sm"
          onClick={() => setCourseModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-sm w-full relative overflow-hidden flex flex-col border border-[#DCE5F7]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 border-b-4 border-b-[#F37021] bg-gradient-to-r from-[#1B3B8B] to-[#2552B8] text-white flex items-center justify-between">
              <div>
                <p className="font-mono text-[10px] font-bold text-[#FFB380]">
                  ID: {editingCourse.id}
                </p>
                <h3 className="text-base sm:text-xl font-sans font-extrabold">
                  Edit Config
                </h3>
              </div>
              <button
                onClick={() => setCourseModalOpen(false)}
                className="text-blue-100 hover:text-white p-1"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-3.5">
              <div>
                <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                  Course Name
                </label>
                <input
                  type="text"
                  className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm"
                  value={editingCourse.title || ""}
                  onChange={(e) =>
                    setEditingCourse({ ...editingCourse, title: e.target.value })
                  }
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                  Fee (Rs)
                </label>
                <input
                  type="number"
                  className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm font-mono"
                  value={editingCourse.fee || ""}
                  onChange={(e) =>
                    setEditingCourse({
                      ...editingCourse,
                      fee: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                  Discount (%)
                </label>
                <input
                  type="number"
                  className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm font-mono"
                  value={editingCourse.discount || ""}
                  onChange={(e) =>
                    setEditingCourse({
                      ...editingCourse,
                      discount: Number(e.target.value),
                    })
                  }
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                  Active Batch No.
                </label>
                <input
                  type="number"
                  className="w-full bg-[#FAFBFD] p-2.5 rounded-xl outline-none border border-[#DCE5F7] focus:border-[#1B3B8B] font-bold text-[#1E293B] text-xs sm:text-sm font-mono"
                  value={editingCourse.active_batch_no || ""}
                  onChange={(e) =>
                    setEditingCourse({
                      ...editingCourse,
                      active_batch_no: Number(e.target.value),
                    })
                  }
                />
              </div>
            </div>
            <div className="p-3.5 sm:p-5 border-t border-[#DCE5F7] bg-[#F8FAFF] flex justify-end gap-2.5 shrink-0">
              <button
                onClick={() => setCourseModalOpen(false)}
                className="px-4 py-2 font-bold text-[#5A6A85] hover:text-[#1E293B] text-xs sm:text-sm"
              >
                Cancel
              </button>
              <button
                onClick={saveCourse}
                className="px-5 py-2 rounded-xl font-bold bg-[#1B3B8B] hover:bg-[#142B6F] text-white shadow-sm transition-colors text-xs sm:text-sm"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   PHYSICAL OFFERINGS MANAGEMENT (GYANHUB ORANGE #F37021 THEME)
============================================================================ */

function PhysicalCoursesManager({
  data,
  refresh,
}: {
  data: PhysicalCourse[];
  refresh: () => void;
}) {
  const supabase = useSupabase();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<PhysicalCourse>>({});
  const [searchQuery, setSearchQuery] = useState("");

  const emptyForm: Partial<PhysicalCourse> = {
    title: "",
    course_code: "",
    category: "Professional Training",
    instructor_name: "",
    location: "Near Eyeplex Mall, New Baneshwor, Kathmandu",
    start_date: "",
    timing: "",
    duration_weeks: undefined,
    price: 0,
    discount_price: undefined,
    max_seats: 30,
    enrolled_count: 0,
    is_active: true,
    tutor_bio: "",
    batch_no: undefined,
    learning_outcomes: [],
    course_image_url: "",
    instructor_image_url: "",
  };

  const openCreate = () => {
    setEditing({ ...emptyForm });
    setModalOpen(true);
  };

  const openEdit = (course: PhysicalCourse) => {
    setEditing({ ...course });
    setModalOpen(true);
  };

  const save = async () => {
    if (!editing.title || !editing.category || editing.price === undefined) {
      alert("Title, category, and price are required.");
      return;
    }
    const payload = {
      title: editing.title,
      course_code: editing.course_code || null,
      course_image_url: editing.course_image_url || null,
      instructor_image_url: editing.instructor_image_url || null,
      category: editing.category,
      learning_outcomes: editing.learning_outcomes || [],
      instructor_name: editing.instructor_name || null,
      location:
        editing.location || "Near Eyeplex Mall, New Baneshwor, Kathmandu",
      start_date: editing.start_date || null,
      timing: editing.timing || null,
      duration_weeks: editing.duration_weeks
        ? Number(editing.duration_weeks)
        : null,
      price: Number(editing.price),
      discount_price:
        editing.discount_price !== undefined &&
        editing.discount_price !== null &&
        (editing.discount_price as any) !== ""
          ? Number(editing.discount_price)
          : null,
      max_seats: editing.max_seats ? Number(editing.max_seats) : 30,
      enrolled_count: editing.enrolled_count ? Number(editing.enrolled_count) : 0,
      is_active: editing.is_active ?? true,
      tutor_bio: editing.tutor_bio || null,
      batch_no: editing.batch_no ? Number(editing.batch_no) : null,
      updated_at: new Date().toISOString(),
    };
    if (editing.id) {
      const { error } = await supabase
        .from("physicalcourses")
        .update(payload)
        .eq("id", editing.id);
      if (error) {
        alert("Update failed: " + error.message);
        return;
      }
    } else {
      const { error } = await supabase.from("physicalcourses").insert([payload]);
      if (error) {
        alert("Create failed: " + error.message);
        return;
      }
    }
    setModalOpen(false);
    await refreshPublishedCourses();
    refresh();
  };

  const toggleActive = async (course: PhysicalCourse) => {
    const { error } = await supabase
      .from("physicalcourses")
      .update({
        is_active: !course.is_active,
        updated_at: new Date().toISOString(),
      })
      .eq("id", course.id);
    if (error) alert(error.message);
    else { await refreshPublishedCourses(); refresh(); }
  };

  const filtered = useMemo(() => {
    const s = searchQuery.toLowerCase();
    const matched = data.filter(
      (c) =>
        c.title?.toLowerCase().includes(s) ||
        (c.course_code || "").toLowerCase().includes(s) ||
        c.category?.toLowerCase().includes(s)
    );
    return [...matched].sort((a, b) => {
      const aActive = a.is_active || !!a.batch_no ? 1 : 0;
      const bActive = b.is_active || !!b.batch_no ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      const aTime = Math.max(toTimestamp(a.updated_at), toTimestamp(a.created_at));
      const bTime = Math.max(toTimestamp(b.updated_at), toTimestamp(b.created_at));
      return bTime - aTime;
    });
  }, [data, searchQuery]);

  const rawOutcomes = editing?.learning_outcomes as
    | string
    | string[]
    | null
    | undefined;
  const outcomesArray = Array.isArray(rawOutcomes)
    ? rawOutcomes
    : typeof rawOutcomes === "string"
    ? rawOutcomes
        .replace(/^\{|\}$/g, "")
        .split(",")
        .map((s) => s.replace(/^"|"$/g, "").trim())
        .filter(Boolean)
    : [];

  const outcomesText = outcomesArray.join("\n");

  return (
    <div className="space-y-4 sm:space-y-6 w-full">
      <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 items-center w-full">
        <div className="flex-1 w-full">
          <SearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search by title, code, or category..."
          />
        </div>
        <button
          onClick={openCreate}
          className="w-full sm:w-auto justify-center bg-[#F37021] hover:bg-[#D95E14] text-white px-4 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 shadow-2xs transition-all whitespace-nowrap"
        >
          <Plus size={16} /> Add Physical Course
        </button>
      </div>

      <div className="bg-white rounded-xl sm:rounded-2xl shadow-2xs border border-[#FFD8BA] border-t-4 border-t-[#F37021] overflow-x-auto w-full">
        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="bg-[#FFF4EB] border-b border-[#FFD8BA] text-[10px] font-bold text-[#C85512] uppercase tracking-widest">
              <th className="p-4">Course</th>
              <th className="p-4">Category</th>
              <th className="p-4">Pricing</th>
              <th className="p-4 text-center">Seats</th>
              <th className="p-4 text-center">Status</th>
              <th className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#FFE9D6]">
            {filtered.map((course) => (
              <tr
                key={course.id}
                className="hover:bg-[#FFF9F4] cursor-pointer"
                onClick={() => openEdit(course)}
              >
                <td className="p-4">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-bold text-[#1B3B8B] text-sm md:text-base line-clamp-1">
                      {course.title}
                    </p>
                    {course.batch_no && (
                      <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded bg-[#FFF4EB] text-[#F37021] border border-[#FFD8BA]">
                        Batch {course.batch_no}
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] font-bold text-[#64748B] font-mono mt-0.5">
                    {course.course_code || "No Code"}
                  </p>
                  <p className="text-[10px] font-bold text-[#5A6A85] mt-0.5 flex items-center gap-1 truncate max-w-[220px]">
                    <MapPin size={11} className="text-[#F37021] shrink-0" />{" "}
                    {course.location}
                  </p>
                </td>
                <td className="p-4">
                  <span className="uppercase text-[9px] tracking-widest bg-[#FFF4EB] text-[#F37021] border border-[#FFD8BA] px-2 py-1 rounded font-bold whitespace-nowrap">
                    {course.category}
                  </span>
                </td>
                <td className="p-4 whitespace-nowrap">
                  <p className="font-bold text-[#1E293B] text-sm font-mono">
                    Rs. {course.price}
                  </p>
                  {course.discount_price ? (
                    <p className="text-[10px] text-[#1E8F6F] font-bold bg-[#DCEEE6] px-2 py-0.5 rounded inline-block mt-1">
                      Now Rs. {course.discount_price}
                    </p>
                  ) : (
                    <p className="text-[10px] font-bold text-[#64748B] mt-1">
                      No Discount
                    </p>
                  )}
                </td>
                <td className="p-4 text-center">
                  <span className="inline-block bg-[#FFF4EB] text-[#F37021] font-bold px-3 py-1 rounded-xl border border-[#FFD8BA] text-xs font-mono whitespace-nowrap">
                    {course.enrolled_count ?? 0} / {course.max_seats ?? "-"}
                  </span>
                </td>
                <td
                  className="p-4"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex justify-center">
                    <ToggleSwitch
                      checked={course.is_active}
                      onChange={() => toggleActive(course)}
                      label={course.is_active ? "Active" : "Hidden"}
                      activeColor="#F37021"
                    />
                  </div>
                </td>
                <td
                  className="p-4 text-right"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    onClick={() => openEdit(course)}
                    className="p-2 text-[#F37021] bg-[#FFF4EB] rounded-lg hover:bg-[#FFE6D1]"
                    title="Edit Course"
                  >
                    <Edit2 size={15} />
                  </button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="p-10 text-center font-bold text-[#5A6A85]"
                >
                  No physical courses found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#1B3B8B]/40 p-2 sm:p-4 backdrop-blur-sm"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-lg w-full relative overflow-hidden flex flex-col max-h-[95vh] sm:max-h-[90vh] border border-[#FFD8BA]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 border-b-4 border-b-[#1B3B8B] bg-gradient-to-r from-[#F37021] to-[#D95E14] text-white flex items-center justify-between">
              <h3 className="text-base sm:text-xl font-sans font-extrabold">
                {editing.id ? "Edit Physical Course" : "Add Physical Course"}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="text-orange-100 hover:text-white p-1"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 sm:p-6 space-y-3.5 overflow-y-auto flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Course Title
                  </label>
                  <input
                    type="text"
                    className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
                    value={editing.title || ""}
                    onChange={(e) =>
                      setEditing({ ...editing, title: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Course Code
                  </label>
                  <input
                    type="text"
                    className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
                    value={editing.course_code || ""}
                    onChange={(e) =>
                      setEditing({ ...editing, course_code: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Category
                  </label>
                  <select
                    className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
                    value={editing.category || "Professional Training"}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        category: e.target.value as PhysicalCourse["category"],
                      })
                    }
                  >
                    <option value="Professional Training">
                      Professional Training
                    </option>
                    <option value="University Subjects">
                      University Subjects
                    </option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Instructor Name
                  </label>
                  <input
                    type="text"
                    className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
                    value={editing.instructor_name || ""}
                    onChange={(e) =>
                      setEditing({ ...editing, instructor_name: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Batch No.
                  </label>
                  <input
                    type="number"
                    className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
                    value={editing.batch_no ?? ""}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        batch_no: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                      })
                    }
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                  Location / Branch
                </label>
                <input
                  type="text"
                  className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
                  value={editing.location || ""}
                  onChange={(e) =>
                    setEditing({ ...editing, location: e.target.value })
                  }
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
                    value={editing.start_date || ""}
                    onChange={(e) =>
                      setEditing({ ...editing, start_date: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Timing
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., 5:00 PM - 7:00 PM"
                    className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
                    value={editing.timing || ""}
                    onChange={(e) =>
                      setEditing({ ...editing, timing: e.target.value })
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1 truncate">
                    Duration (wks)
                  </label>
                  <input
                    type="number"
                    className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
                    value={editing.duration_weeks ?? ""}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        duration_weeks: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                      })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Max Seats
                  </label>
                  <input
                    type="number"
                    className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
                    value={editing.max_seats ?? ""}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        max_seats: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                      })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Enrolled
                  </label>
                  <input
                    type="number"
                    className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm"
                    value={editing.enrolled_count ?? ""}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        enrolled_count: e.target.value
                          ? Number(e.target.value)
                          : 0,
                      })
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Price (Rs)
                  </label>
                  <input
                    type="number"
                    className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm font-mono"
                    value={editing.price ?? ""}
                    onChange={(e) =>
                      setEditing({ ...editing, price: Number(e.target.value) })
                    }
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                    Discount Price (Rs)
                  </label>
                  <input
                    type="number"
                    className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm font-mono"
                    value={editing.discount_price ?? ""}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        discount_price:
                          e.target.value === ""
                            ? undefined
                            : Number(e.target.value),
                      })
                    }
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                  Learning Outcomes (one per line)
                </label>
                <textarea
                  rows={3}
                  className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm resize-none"
                  value={outcomesText}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      learning_outcomes: e.target.value
                        .split("\n")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#5A6A85] uppercase mb-1">
                  Tutor Bio
                </label>
                <textarea
                  rows={2}
                  className="w-full bg-[#FFFBF7] p-2.5 rounded-xl outline-none border border-[#FFD8BA] focus:border-[#F37021] font-bold text-[#1E293B] text-xs sm:text-sm resize-none"
                  value={editing.tutor_bio || ""}
                  onChange={(e) =>
                    setEditing({ ...editing, tutor_bio: e.target.value })
                  }
                />
              </div>
              <div className="pt-1">
                <ToggleSwitch
                  checked={!!editing.is_active}
                  onChange={() =>
                    setEditing({ ...editing, is_active: !editing.is_active })
                  }
                  label={
                    editing.is_active
                      ? "Active (visible to public)"
                      : "Inactive (hidden)"
                  }
                  activeColor="#F37021"
                />
              </div>
            </div>
            <div className="p-3.5 sm:p-5 border-t border-[#FFD8BA] bg-[#FFFBF7] flex justify-end gap-2.5 shrink-0">
              <button
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 font-bold text-[#5A6A85] hover:text-[#1E293B] text-xs sm:text-sm"
              >
                Cancel
              </button>
              <button
                onClick={save}
                className="px-5 py-2 rounded-xl font-bold bg-[#F37021] hover:bg-[#D95E14] text-white shadow-sm transition-colors text-xs sm:text-sm"
              >
                Save Course
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   BATCH MANAGER (GYANHUB BLUE & ORANGE TOGGLE)
============================================================================ */

function BatchManager({
  data,
  batches,
  physicalCourses,
  refresh,
}: {
  data: OnlineCourse[];
  batches: CourseBatch[];
  physicalCourses: PhysicalCourse[];
  refresh: () => void;
}) {
  const [courseType, setCourseType] = useState<"online" | "physical">("online");

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-4 sm:space-y-6 w-full pb-16"
    >
      <SectionHeader
        eyebrow="Curriculum"
        title="Batch Management"
        subtitle="Configure course pricing, batches, and physical class offerings."
        action={
          <div className="flex bg-white p-1 rounded-xl border border-[#DCE5F7] shadow-2xs w-full sm:w-auto">
            <button
              onClick={() => setCourseType("online")}
              className={`flex-1 justify-center px-3.5 sm:px-5 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                courseType === "online"
                  ? "bg-[#1B3B8B] text-white shadow-2xs"
                  : "text-[#5A6A85] hover:text-[#1B3B8B]"
              }`}
            >
              <Globe2 size={14} /> Online
            </button>
            <button
              onClick={() => setCourseType("physical")}
              className={`flex-1 justify-center px-3.5 sm:px-5 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                courseType === "physical"
                  ? "bg-[#F37021] text-white shadow-2xs"
                  : "text-[#5A6A85] hover:text-[#F37021]"
              }`}
            >
              <Building2 size={14} /> Physical
            </button>
          </div>
        }
      />
      {courseType === "online" ? (
        <OnlineBatchManager data={data} batches={batches} refresh={refresh} />
      ) : (
        <PhysicalCoursesManager data={physicalCourses} refresh={refresh} />
      )}
    </motion.div>
  );
}

/* ============================================================================
   ROOT PAGE (/gh-command/batches)
============================================================================ */

export default function BatchesPage() {
  const supabase = useSupabase();
  const router = useRouter();

  const [isLocked, setIsLocked] = useState(true);
  const [loginUser, setLoginUser] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  useEffect(() => {
    const unlocked = localStorage.getItem("admin_unlocked");
    if (unlocked === "true") setIsLocked(false);
    setLoadingAuth(false);
  }, []);

  const isUnlocked = !isLocked && !loadingAuth;

  const { courses, batches, refresh: refreshCoursesAndBatches } =
    useCoursesAndBatches(supabase, isUnlocked);
  const { physicalCourses, refresh: refreshPhysical } = usePhysicalCourses(
    supabase,
    isUnlocked
  );

  const refreshAll = useCallback(() => {
    refreshCoursesAndBatches();
    refreshPhysical();
  }, [refreshCoursesAndBatches, refreshPhysical]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const response = await fetch("/api/gh-command/unlock", { method: "POST", headers: { Authorization: "Basic " + btoa(String.fromCharCode(...new TextEncoder().encode(loginUser + ":" + loginPass))) } });
    if (response.ok) {
      setIsLocked(false);
      setLoginError("");
      localStorage.setItem("admin_unlocked", "true");
    } else {
      setLoginError("Invalid username or password");
    }
  };

  const handleLogout = () => {
    setIsLocked(true);
    setLoginPass("");
    setLoginUser("");
    localStorage.removeItem("admin_unlocked");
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
                type="text"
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
                type="password"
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
              type="submit"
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
    { key: "Accounts", label: "ERP & Accounts", icon: <Wallet size={17} />, route: "/gh-command" },
    { key: "Orders", label: "Orders", icon: <ShoppingCart size={17} />, route: "/gh-command/orders" },
    { key: "Batch Management", label: "Batch Management", icon: <Layers size={17} /> },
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

  const handleNavClick = (route?: string) => {
    setIsSidebarOpen(false);
    if (route) {
      router.push(route);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-[#F4F7FC] text-[#1E293B] font-sans flex flex-col md:flex-row overflow-hidden">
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
              active={item.key === "Batch Management"}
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
        <BatchManager
          data={courses}
          batches={batches}
          physicalCourses={physicalCourses}
          refresh={refreshAll}
        />
      </main>
    </div>
  );
}