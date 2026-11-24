"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FileText,
  GraduationCap,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageSquareText,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  UserIcon,
  Users,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { createClient } from "@/lib/supabase/client";

/* ============================================================================
   TYPES & CONSTANTS
============================================================================ */

type ReviewStatus = "pending" | "approved" | "rejected";
type ReviewSource = "student" | "admin" | "import";

interface JoinedRef {
  id: number;
  name: string;
}

interface ProfileLite {
  avatar_url: string | null;
  full_name: string | null;
}

interface VerificationInfo {
  hasCertificate: boolean;
  hasOrder: boolean;
}

interface ToastItem {
  id: number;
  type: "success" | "error";
  message: string;
}

interface Review {
  id: string;
  created_at: string;
  updated_at?: string | null;
  name: string | null;
  email: string | null;
  overall_rating: number | null;
  tutor_rating: number | null;
  content_rating: number | null;
  skill_improvement_rating: number | null;
  materials_rating: number | null;
  liked_most: string | null;
  improvements_suggested: string | null;
  testimonial: string | null;
  would_recommend: string | null;
  status: ReviewStatus | null;
  syllabus_id: number | null;
  tutor_id: number | null;
  syllabus: JoinedRef | null;
  tutor: JoinedRef | null;
  moderated_by?: string | null;
  moderated_at?: string | null;
  rejection_reason?: string | null;
  admin_notes?: string | null;
  is_featured?: boolean;
  source?: ReviewSource;
}

const STATUS_STYLES: Record<
  ReviewStatus,
  { bg: string; text: string; icon: React.ReactNode }
> = {
  pending: {
    bg: "bg-[#F5E7C8]",
    text: "text-[#8A6416]",
    icon: <Clock size={12} />,
  },
  approved: {
    bg: "bg-[#DCEEE6]",
    text: "text-[#1E8F6F]",
    icon: <CheckCircle2 size={12} />,
  },
  rejected: {
    bg: "bg-[#F3DAD6]",
    text: "text-[#B23B3B]",
    icon: <XCircle size={12} />,
  },
};

const PAGE_SIZE = 20;

/* ============================================================================
   HELPERS
============================================================================ */

function useSupabase() {
  return useMemo(() => createClient(), []);
}

const safeStatus = (status: string | null | undefined): ReviewStatus => {
  if (status === "approved" || status === "rejected" || status === "pending") {
    return status;
  }
  return "pending";
};

const formatReviewDate = (dateStr: string) => {
  const d = new Date(dateStr);
  return `${d.toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })} · ${d.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
};

const courseLabel = (r: Pick<Review, "syllabus" | "syllabus_id">) =>
  r.syllabus?.name ||
  (r.syllabus_id ? `Syllabus #${r.syllabus_id}` : "No course linked");

const tutorLabel = (r: Pick<Review, "tutor" | "tutor_id">) =>
  r.tutor?.name || (r.tutor_id ? `Tutor #${r.tutor_id}` : null);

const computeSubAverage = (r: Review) => {
  const vals = [
    r.tutor_rating,
    r.content_rating,
    r.skill_improvement_rating,
    r.materials_rating,
  ].filter((v): v is number => typeof v === "number");
  return vals.length === 0
    ? null
    : vals.reduce((a, b) => a + b, 0) / vals.length;
};

const ratingCompleteness = (r: Review) => {
  const ratings = [
    r.overall_rating,
    r.tutor_rating,
    r.content_rating,
    r.skill_improvement_rating,
    r.materials_rating,
  ];
  return {
    filled: ratings.filter((v) => typeof v === "number").length,
    total: ratings.length,
  };
};

const hasRatingMismatch = (r: Review) => {
  if (r.overall_rating === null) return false;
  const subAvg = computeSubAverage(r);
  if (subAvg === null) return false;
  return Math.abs(r.overall_rating - subAvg) >= 2;
};

const isLowRatingAlert = (r: Review) =>
  (r.overall_rating !== null && r.overall_rating <= 2) ||
  (r.would_recommend || "").toLowerCase() === "no";

/* ============================================================================
   SHARED PRIMITIVES
============================================================================ */

function SidebarBtn({
  icon,
  label,
  active,
  onClick,
  color,
  badge,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
  color?: string;
  badge?: number;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center justify-between gap-3 px-5 py-3.5 rounded-lg text-sm font-bold transition-all relative ${
        active
          ? "bg-white/[0.06] text-white"
          : `hover:bg-white/[0.04] ${color || "text-[#9C9788]"}`
      }`}
    >
      {active && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-[#B8862E] rounded-r" />
      )}
      <span className="flex items-center gap-4">
        {icon} <span>{label}</span>
      </span>
      {typeof badge === "number" && badge > 0 && (
        <span className="rounded-full bg-[#C08A28] px-2 py-0.5 text-xs font-black text-[#14161F]">
          {badge}
        </span>
      )}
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
    <div className="flex justify-between items-end flex-wrap gap-4 pb-5 border-b border-[#E6E0D2]">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-[#B8862E] mb-1">
          {eyebrow}
        </p>
        <h2 className="text-2xl md:text-3xl font-serif font-bold text-[#14161F] tracking-tight">
          {title}
        </h2>
        {subtitle && (
          <p className="text-[#857D6E] font-medium mt-1 text-sm">{subtitle}</p>
        )}
      </div>
      {action}
    </div>
  );
}

function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}) {
  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-[200] flex flex-col gap-2 max-w-sm w-full pointer-events-none"
    >
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className={`pointer-events-auto flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-semibold shadow-lg border ${
              t.type === "error"
                ? "bg-[#F3DAD6] text-[#B23B3B] border-[#EAC2BC]"
                : "bg-[#14161F] text-white border-[#2B2E3B]"
            }`}
          >
            <span className="flex items-center gap-2">
              {t.type === "error" ? (
                <AlertCircle size={16} />
              ) : (
                <CheckCircle2 size={16} className="text-[#1E8F6F]" />
              )}
              {t.message}
            </span>
            <button
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="opacity-70 hover:opacity-100"
            >
              <X size={14} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/* ============================================================================
   REVIEW SUB-COMPONENTS
============================================================================ */

function RecommendIcon({ value }: { value: string | null }) {
  if (!value) return null;
  const v = value.toLowerCase();
  if (v === "yes") {
    return (
      <span
        title="Would recommend: Yes"
        className="inline-flex items-center gap-1 rounded-md bg-[#DCEEE6] px-2 py-1 text-xs font-bold text-[#1E8F6F]"
      >
        <ThumbsUp size={13} /> Yes
      </span>
    );
  }
  if (v === "maybe") {
    return (
      <span
        title="Would recommend: Maybe"
        className="inline-flex items-center gap-1 rounded-md bg-[#F5E7C8] px-2 py-1 text-xs font-bold text-[#8A6416]"
      >
        <Minus size={13} /> Maybe
      </span>
    );
  }
  return (
    <span
      title="Would recommend: No"
      className="inline-flex items-center gap-1 rounded-md bg-[#F3DAD6] px-2 py-1 text-xs font-bold text-[#B23B3B]"
    >
      <ThumbsDown size={13} /> No
    </span>
  );
}

function StarRow({ value, label }: { value: number | null; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="text-xs font-semibold text-[#5E584B]">{label}</span>
      {value === null ? (
        <span className="font-mono text-xs text-[#857D6E]/60">Not rated</span>
      ) : (
        <div className="flex items-center gap-0.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <Star
              key={n}
              size={14}
              className={n <= value ? "text-[#C08A28]" : "text-[#E6E0D2]"}
              fill={n <= value ? "currentColor" : "none"}
            />
          ))}
          <span className="ml-1.5 font-mono text-xs font-bold text-[#14161F]">
            {value}
          </span>
        </div>
      )}
    </div>
  );
}

function StarPicker({
  value,
  onChange,
  label,
  required,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  label: string;
  required?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="text-xs font-semibold text-[#5E584B]">
        {label}
        {required && <span className="ml-0.5 text-[#B23B3B]">*</span>}
      </span>
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`Rate ${label} ${n} out of 5`}
            onClick={() => onChange(value === n && !required ? null : n)}
            className="rounded p-0.5 transition hover:scale-110 focus:outline-none focus:ring-2 focus:ring-[#0E7C7B]"
          >
            <Star
              size={18}
              className={
                value !== null && n <= value
                  ? "text-[#C08A28]"
                  : "text-[#E6E0D2]"
              }
              fill={value !== null && n <= value ? "currentColor" : "none"}
            />
          </button>
        ))}
        {value !== null && !required && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={`Clear ${label} rating`}
            className="ml-1 text-xs text-[#857D6E] hover:text-[#B23B3B]"
          >
            <X size={13} />
          </button>
        )}
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  sublabel,
  accent,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  accent?: string;
}) {
  return (
    <div
      className="rounded-xl border border-[#E6E0D2] bg-white px-4 py-4 shadow-sm"
      style={{ borderLeft: `4px solid ${accent ?? "#E6E0D2"}` }}
    >
      <p className="font-bold text-xs uppercase tracking-wider text-[#857D6E]">
        {label}
      </p>
      <p className="mt-1 text-2xl font-black text-[#14161F]">{value}</p>
      {sublabel && (
        <p className="mt-0.5 text-xs text-[#857D6E]">{sublabel}</p>
      )}
    </div>
  );
}

function ReviewAvatar({
  profile,
}: {
  email: string | null;
  profile: ProfileLite | undefined;
}) {
  if (profile?.avatar_url) {
    return (
      <img
        src={profile.avatar_url}
        alt="Reviewer"
        referrerPolicy="no-referrer"
        className="h-10 w-10 shrink-0 rounded-full object-cover border border-[#E6E0D2]"
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = "none";
        }}
      />
    );
  }
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FAF8F3] border border-[#E6E0D2]">
      <UserIcon size={16} className="text-[#857D6E]" />
    </div>
  );
}

/* ============================================================================
   INSIGHTS PANEL
============================================================================ */

function InsightsPanel({ reviews }: { reviews: Review[] }) {
  const valid = useMemo(
    () => reviews.filter((r) => safeStatus(r.status) !== "rejected"),
    [reviews]
  );

  const subAverages = useMemo(() => {
    const metrics: { label: string; key: keyof Review }[] = [
      { label: "Overall", key: "overall_rating" },
      { label: "Tutor", key: "tutor_rating" },
      { label: "Content", key: "content_rating" },
      { label: "Skill Gain", key: "skill_improvement_rating" },
      { label: "Materials", key: "materials_rating" },
    ];
    return metrics.map((m) => {
      const vals = valid
        .map((r) => r[m.key])
        .filter((v): v is number => typeof v === "number");
      const avg =
        vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      return { label: m.label, avg, count: vals.length };
    });
  }, [valid]);

  const histogram = useMemo(() => {
    const counts = [0, 0, 0, 0, 0];
    let total = 0;
    valid.forEach((r) => {
      if (r.overall_rating && r.overall_rating >= 1 && r.overall_rating <= 5) {
        counts[r.overall_rating - 1]++;
        total++;
      }
    });
    return { counts, total };
  }, [valid]);

  const recommendSplit = useMemo(() => {
    let yes = 0,
      maybe = 0,
      no = 0;
    valid.forEach((r) => {
      const v = (r.would_recommend || "").toLowerCase();
      if (v === "yes") yes++;
      else if (v === "maybe") maybe++;
      else if (v === "no") no++;
    });
    return { yes, maybe, no, total: yes + maybe + no };
  }, [valid]);

  const perCourse = useMemo(() => {
    const map = new Map<string, { sum: number; count: number }>();
    valid.forEach((r) => {
      if (r.overall_rating === null) return;
      const label = courseLabel(r);
      const cur = map.get(label) || { sum: 0, count: 0 };
      cur.sum += r.overall_rating;
      cur.count += 1;
      map.set(label, cur);
    });
    return Array.from(map.entries())
      .map(([name, { sum, count }]) => ({ name, avg: sum / count, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [valid]);

  const perTutor = useMemo(() => {
    const map = new Map<string, { sum: number; count: number }>();
    valid.forEach((r) => {
      const label = tutorLabel(r);
      if (!label || r.tutor_rating === null) return;
      const cur = map.get(label) || { sum: 0, count: 0 };
      cur.sum += r.tutor_rating;
      cur.count += 1;
      map.set(label, cur);
    });
    return Array.from(map.entries())
      .map(([name, { sum, count }]) => ({ name, avg: sum / count, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [valid]);

  const byMonth = useMemo(() => {
    const map = new Map<string, { sum: number; count: number }>();
    valid.forEach((r) => {
      if (r.overall_rating === null) return;
      const d = new Date(r.created_at);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const cur = map.get(key) || { sum: 0, count: 0 };
      cur.sum += r.overall_rating;
      cur.count += 1;
      map.set(key, cur);
    });
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6)
      .map(([month, { sum, count }]) => ({ month, avg: sum / count, count }));
  }, [valid]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 rounded-2xl border border-[#E6E0D2] bg-white p-5 shadow-sm">
      {/* Sub-rating averages */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#857D6E]">
          Average by Dimension
        </h3>
        {subAverages.map((m) => (
          <div key={m.label} className="space-y-1">
            <div className="flex justify-between text-xs font-semibold text-[#14161F]">
              <span>{m.label}</span>
              <span className="font-mono">
                {m.avg !== null ? m.avg.toFixed(2) : "—"} ({m.count})
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#FAF8F3] overflow-hidden border border-[#E6E0D2]">
              <div
                className="h-full rounded-full bg-[#0E7C7B]"
                style={{ width: `${m.avg ? (m.avg / 5) * 100 : 0}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Histogram + Recommend split */}
      <div className="space-y-4">
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#857D6E]">
            Overall Rating Distribution
          </h3>
          {[5, 4, 3, 2, 1].map((star) => {
            const count = histogram.counts[star - 1];
            const pct =
              histogram.total > 0 ? (count / histogram.total) * 100 : 0;
            return (
              <div key={star} className="flex items-center gap-2 text-xs">
                <span className="w-6 font-mono font-bold text-[#14161F]">
                  {star}★
                </span>
                <div className="h-2 flex-1 rounded-full bg-[#FAF8F3] overflow-hidden border border-[#E6E0D2]">
                  <div
                    className="h-full rounded-full bg-[#C08A28]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-8 text-right font-mono text-[#857D6E]">
                  {count}
                </span>
              </div>
            );
          })}
        </div>

        <div className="pt-2 border-t border-[#E6E0D2]">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#857D6E] mb-2">
            Would Recommend ({recommendSplit.total})
          </h3>
          <div className="flex gap-2 text-xs font-bold">
            <span className="flex-1 rounded-lg bg-[#DCEEE6] px-2.5 py-1.5 text-center text-[#1E8F6F]">
              Yes: {recommendSplit.yes}
            </span>
            <span className="flex-1 rounded-lg bg-[#F5E7C8] px-2.5 py-1.5 text-center text-[#8A6416]">
              Maybe: {recommendSplit.maybe}
            </span>
            <span className="flex-1 rounded-lg bg-[#F3DAD6] px-2.5 py-1.5 text-center text-[#B23B3B]">
              No: {recommendSplit.no}
            </span>
          </div>
        </div>
      </div>

      {/* Per-Course, Per-Tutor & Monthly Trend */}
      <div className="space-y-4">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#857D6E] mb-2">
            Top Courses (Overall Avg)
          </h3>
          <div className="space-y-1.5">
            {perCourse.length === 0 ? (
              <p className="text-xs text-[#857D6E]">No course ratings yet.</p>
            ) : (
              perCourse.map((c) => (
                <div
                  key={c.name}
                  className="flex items-center justify-between text-xs"
                >
                  <span className="truncate pr-2 font-medium text-[#14161F]">
                    {c.name}
                  </span>
                  <span className="shrink-0 font-mono font-bold text-[#0E7C7B]">
                    {c.avg.toFixed(1)} ({c.count})
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="pt-2 border-t border-[#E6E0D2]">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#857D6E] mb-2">
            Top Tutors (Tutor Avg)
          </h3>
          <div className="space-y-1.5">
            {perTutor.length === 0 ? (
              <p className="text-xs text-[#857D6E]">No tutor ratings yet.</p>
            ) : (
              perTutor.map((t) => (
                <div
                  key={t.name}
                  className="flex items-center justify-between text-xs"
                >
                  <span className="truncate pr-2 font-medium text-[#14161F]">
                    {t.name}
                  </span>
                  <span className="shrink-0 font-mono font-bold text-[#C08A28]">
                    {t.avg.toFixed(1)} ({t.count})
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {byMonth.length > 0 && (
          <div className="pt-2 border-t border-[#E6E0D2]">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#857D6E] mb-2">
              Monthly Trend
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {byMonth.map((m) => (
                <span
                  key={m.month}
                  className="rounded-md border border-[#E6E0D2] bg-[#FAF8F3] px-2 py-1 font-mono text-xs"
                >
                  {m.month}: <strong>{m.avg.toFixed(1)}</strong> ({m.count})
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   REVIEW FORM MODAL (Accessible: Esc to close, optional fields on edit)
============================================================================ */

function ReviewFormModal({
  supabase,
  mode,
  initialReview,
  syllabi,
  tutors,
  adminEmail,
  onClose,
  onSaved,
}: {
  supabase: any;
  mode: "add" | "edit";
  initialReview?: Review;
  syllabi: JoinedRef[];
  tutors: JoinedRef[];
  adminEmail: string | null;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [form, setForm] = useState<any>(
    initialReview
      ? {
          ...initialReview,
          status: safeStatus(initialReview.status),
          source: initialReview.source || "student",
        }
      : {
          name: "",
          email: "",
          syllabus_id: "",
          tutor_id: "",
          overall_rating: null,
          tutor_rating: null,
          content_rating: null,
          skill_improvement_rating: null,
          materials_rating: null,
          liked_most: "",
          improvements_suggested: "",
          testimonial: "",
          would_recommend: "",
          status: "approved",
          source: "admin",
          rejection_reason: "",
          admin_notes: "",
        }
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const set = (key: string, value: any) =>
    setForm((f: any) => ({ ...f, [key]: value }));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    // Only enforce overall_rating & would_recommend when adding a new review
    if (mode === "add") {
      const missing = [];
      if (!form.syllabus_id) missing.push("course");
      if (!form.overall_rating) missing.push("overall rating");
      if (!form.would_recommend) missing.push("would recommend");
      if (missing.length > 0) {
        return setError(`Please fill in: ${missing.join(", ")}.`);
      }
    }

    setSubmitting(true);
    setError(null);

    const { syllabus, tutor, id, created_at, ...formValues } = form;

    const payload = {
      ...formValues,
      email: form.email ? String(form.email).trim().toLowerCase() : null,
      syllabus_id: Number(form.syllabus_id) || null,
      tutor_id: Number(form.tutor_id) || null,
      would_recommend: form.would_recommend || null,
      updated_at: new Date().toISOString(),
      moderated_by: adminEmail,
      moderated_at: new Date().toISOString(),
    };

    const { error: err } =
      mode === "edit" && initialReview
        ? await supabase
            .from("reviews")
            .update(payload)
            .eq("id", initialReview.id)
        : await supabase.from("reviews").insert(payload);

    setSubmitting(false);

    if (err) return setError(err.message);
    onSaved(mode === "edit" ? "Review updated." : "Review added.");
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-modal-title"
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-[#14161F]/60 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[#E6E0D2] bg-white shadow-2xl relative max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-[#E6E0D2] bg-[#FAF8F3] px-6 py-4 shrink-0 rounded-t-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0E7C7B]/10">
              {mode === "edit" ? (
                <Pencil size={18} className="text-[#0E7C7B]" />
              ) : (
                <Plus size={18} className="text-[#0E7C7B]" />
              )}
            </div>
            <div>
              <h2
                id="review-modal-title"
                className="font-serif text-xl font-bold text-[#14161F]"
              >
                {mode === "edit" ? "Edit Review" : "Add a Review"}
              </h2>
              <p className="text-xs font-medium text-[#857D6E]">
                {mode === "edit"
                  ? "Update details without forcing missing ratings."
                  : "Manually input offline or imported reviews."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-full p-2 text-[#857D6E] hover:bg-white transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="overflow-y-auto p-6 space-y-5 flex-1"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#857D6E] uppercase">
                Course {mode === "add" && <span className="text-[#B23B3B]">*</span>}
              </label>
              <select
                value={form.syllabus_id || ""}
                onChange={(e) => set("syllabus_id", e.target.value)}
                className="w-full rounded-xl border border-[#E6E0D2] bg-[#FAF8F3] px-3 py-2.5 text-sm font-semibold text-[#14161F] outline-none focus:border-[#0E7C7B]"
              >
                <option value="">Select a course…</option>
                {syllabi.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#857D6E] uppercase">
                Tutor
              </label>
              <select
                value={form.tutor_id || ""}
                onChange={(e) => set("tutor_id", e.target.value)}
                className="w-full rounded-xl border border-[#E6E0D2] bg-[#FAF8F3] px-3 py-2.5 text-sm font-semibold text-[#14161F] outline-none focus:border-[#0E7C7B]"
              >
                <option value="">No tutor / not applicable</option>
                {tutors.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#857D6E] uppercase">
                Student name
              </label>
              <input
                type="text"
                value={form.name || ""}
                onChange={(e) => set("name", e.target.value)}
                className="w-full rounded-xl border border-[#E6E0D2] bg-[#FAF8F3] px-3 py-2.5 text-sm font-semibold text-[#14161F] outline-none focus:border-[#0E7C7B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#857D6E] uppercase">
                Email
              </label>
              <input
                type="email"
                value={form.email || ""}
                onChange={(e) => set("email", e.target.value)}
                className="w-full rounded-xl border border-[#E6E0D2] bg-[#FAF8F3] px-3 py-2.5 text-sm font-semibold text-[#14161F] outline-none focus:border-[#0E7C7B]"
              />
            </div>
          </div>

          <div className="rounded-xl border border-[#E6E0D2] bg-[#FAF8F3] px-4 py-4 space-y-1">
            <p className="mb-2 font-bold text-xs uppercase tracking-wider text-[#857D6E] border-b border-[#E6E0D2] pb-2">
              Ratings Details
            </p>
            <StarPicker
              label="Overall"
              required={mode === "add"}
              value={form.overall_rating}
              onChange={(v) => set("overall_rating", v)}
            />
            <StarPicker
              label="Tutor"
              value={form.tutor_rating}
              onChange={(v) => set("tutor_rating", v)}
            />
            <StarPicker
              label="Content"
              value={form.content_rating}
              onChange={(v) => set("content_rating", v)}
            />
            <StarPicker
              label="Skill Improvement"
              value={form.skill_improvement_rating}
              onChange={(v) => set("skill_improvement_rating", v)}
            />
            <StarPicker
              label="Materials"
              value={form.materials_rating}
              onChange={(v) => set("materials_rating", v)}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-xs font-bold text-[#857D6E] uppercase">
                Would recommend{" "}
                {mode === "add" && <span className="text-[#B23B3B]">*</span>}
              </label>
              <div className="flex gap-2">
                {["Yes", "Maybe", "No", ""].map((opt) => (
                  <button
                    key={opt || "none"}
                    type="button"
                    onClick={() => set("would_recommend", opt)}
                    className={`flex-1 rounded-xl border px-2 py-2.5 text-xs font-bold transition-colors ${
                      (form.would_recommend || "") === opt
                        ? "border-[#0E7C7B] bg-[#0E7C7B]/10 text-[#0E7C7B]"
                        : "border-[#E6E0D2] bg-[#FAF8F3] text-[#857D6E] hover:border-[#14161F]"
                    }`}
                  >
                    {opt || "N/A"}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold text-[#857D6E] uppercase">
                Source
              </label>
              <div className="flex gap-2">
                {(["student", "admin", "import"] as const).map((src) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => set("source", src)}
                    className={`flex-1 rounded-xl border px-2 py-2.5 text-xs font-bold capitalize transition-colors ${
                      form.source === src
                        ? "border-[#14161F] bg-[#14161F] text-white"
                        : "border-[#E6E0D2] bg-[#FAF8F3] text-[#857D6E] hover:border-[#14161F]"
                    }`}
                  >
                    {src}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#857D6E] uppercase">
                Liked most
              </label>
              <textarea
                value={form.liked_most || ""}
                onChange={(e) => set("liked_most", e.target.value)}
                rows={2}
                className="w-full rounded-xl border border-[#E6E0D2] bg-[#FAF8F3] px-3 py-2.5 text-sm text-[#14161F] outline-none focus:border-[#0E7C7B] resize-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#857D6E] uppercase">
                Suggested improvements
              </label>
              <textarea
                value={form.improvements_suggested || ""}
                onChange={(e) => set("improvements_suggested", e.target.value)}
                rows={2}
                className="w-full rounded-xl border border-[#E6E0D2] bg-[#FAF8F3] px-3 py-2.5 text-sm text-[#14161F] outline-none focus:border-[#0E7C7B] resize-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#857D6E] uppercase">
                Testimonial
              </label>
              <textarea
                value={form.testimonial || ""}
                onChange={(e) => set("testimonial", e.target.value)}
                rows={3}
                className="w-full rounded-xl border border-[#E6E0D2] bg-[#FAF8F3] px-3 py-2.5 text-sm text-[#14161F] outline-none focus:border-[#0E7C7B] resize-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-xs font-bold text-[#857D6E] uppercase">
                Status
              </label>
              <div className="flex gap-2">
                {(["approved", "pending", "rejected"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => set("status", s)}
                    className={`flex-1 rounded-xl border px-2 py-2.5 text-xs font-bold capitalize transition-colors ${
                      form.status === s
                        ? "border-[#14161F] bg-[#14161F] text-white"
                        : "border-[#E6E0D2] bg-[#FAF8F3] text-[#857D6E] hover:border-[#14161F]"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#857D6E] uppercase">
                Admin Notes / Rejection Reason
              </label>
              <input
                type="text"
                value={
                  form.status === "rejected"
                    ? form.rejection_reason || ""
                    : form.admin_notes || ""
                }
                onChange={(e) =>
                  set(
                    form.status === "rejected"
                      ? "rejection_reason"
                      : "admin_notes",
                    e.target.value
                  )
                }
                placeholder={
                  form.status === "rejected"
                    ? "Why was this rejected?"
                    : "Internal note..."
                }
                className="w-full rounded-xl border border-[#E6E0D2] bg-[#FAF8F3] px-3 py-2.5 text-sm text-[#14161F] outline-none focus:border-[#0E7C7B]"
              />
            </div>
          </div>

          {error && (
            <p className="rounded-xl bg-[#F3DAD6] px-4 py-3 text-xs font-bold text-[#B23B3B] border border-[#EAC2BC]">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 pt-4 pb-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-5 py-2.5 text-sm font-bold text-[#857D6E] hover:text-[#14161F] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0E7C7B] px-6 py-2.5 text-sm font-bold text-white shadow-lg hover:opacity-90 disabled:opacity-50 transition-colors"
            >
              {submitting ? (
                <RefreshCw size={16} className="animate-spin" />
              ) : mode === "edit" ? (
                <Pencil size={16} />
              ) : (
                <Plus size={16} />
              )}
              {mode === "edit" ? "Save Changes" : "Save Review"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ============================================================================
   REVIEWS MANAGER
============================================================================ */

function ReviewsManager({
  supabase,
  adminEmail,
  onPendingCountChange,
}: {
  supabase: any;
  adminEmail: string | null;
  onPendingCountChange: (count: number) => void;
}) {
  const router = useRouter();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [allSyllabi, setAllSyllabi] = useState<JoinedRef[]>([]);
  const [allTutors, setAllTutors] = useState<JoinedRef[]>([]);
  const [profilesByEmail, setProfilesByEmail] = useState<
    Record<string, ProfileLite>
  >({});
  const [verifiedByEmail, setVerifiedByEmail] = useState<
    Record<string, VerificationInfo>
  >({});

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingReview, setEditingReview] = useState<Review | null>(null);
  const [showInsights, setShowInsights] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Filters & Pagination
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<ReviewStatus | "all">(
    "pending"
  );
  const [syllabusFilter, setSyllabusFilter] = useState<string>("all");
  const [tutorFilter, setTutorFilter] = useState<string>("all");
  const [dateRange, setDateRange] = useState<string>("all");
  const [onlyTestimonial, setOnlyTestimonial] = useState(false);
  const [onlyFeatured, setOnlyFeatured] = useState(false);
  const [sortBy, setSortBy] = useState<string>("newest");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const addToast = useCallback((type: "success" | "error", message: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  const fetchReviews = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from("reviews")
        .select(
          "*, syllabus:syllabi_v2(id,name), tutor:online_tutors(id,name)"
        )
        .order("created_at", { ascending: false });
      if (err) throw err;

      const rows = (data as unknown as Review[]) ?? [];
      setReviews(rows);

      // Lowercase emails before querying so mixed-case emails match
      const lowerEmails = Array.from(
        new Set(
          rows
            .map((r) => r.email?.trim().toLowerCase())
            .filter(Boolean) as string[]
        )
      );

      if (lowerEmails.length > 0) {
        const [profileRes, certRes, orderRes] = await Promise.all([
          supabase
            .from("profiles")
            .select("email, avatar_url, full_name")
            .in("email", lowerEmails),
          supabase.from("certificates").select("email").in("email", lowerEmails),
          supabase.from("orders").select("email").in("email", lowerEmails),
        ]);

        if (profileRes.data) {
          const map: Record<string, ProfileLite> = {};
          profileRes.data.forEach((p: any) => {
            if (p.email) {
              map[p.email.toLowerCase()] = {
                avatar_url: p.avatar_url,
                full_name: p.full_name,
              };
            }
          });
          setProfilesByEmail(map);
        }

        const vMap: Record<string, VerificationInfo> = {};
        (certRes.data || []).forEach((c: any) => {
          if (!c.email) return;
          const k = c.email.toLowerCase();
          vMap[k] = { ...(vMap[k] || { hasOrder: false }), hasCertificate: true };
        });
        (orderRes.data || []).forEach((o: any) => {
          if (!o.email) return;
          const k = o.email.toLowerCase();
          vMap[k] = {
            ...(vMap[k] || { hasCertificate: false }),
            hasOrder: true,
          };
        });
        setVerifiedByEmail(vMap);
      }
    } catch (err: any) {
      setError(err.message || "Couldn't load reviews.");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    fetchReviews();
    Promise.all([
      supabase.from("syllabi_v2").select("id,name").order("name"),
      supabase.from("online_tutors").select("id,name").order("name"),
    ]).then(([syllabiRes, tutorsRes]) => {
      if (syllabiRes.data) setAllSyllabi(syllabiRes.data as JoinedRef[]);
      if (tutorsRes.data) setAllTutors(tutorsRes.data as JoinedRef[]);
    });

    // Realtime subscription
    const channel = supabase
      .channel("reviews-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "reviews" },
        () => {
          fetchReviews();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchReviews, supabase]);

  // Keep sidebar pending badge synced
  useEffect(() => {
    const pendingCount = reviews.filter(
      (r) => safeStatus(r.status) === "pending"
    ).length;
    onPendingCountChange(pendingCount);
  }, [reviews, onPendingCountChange]);

  // Duplicate detection: same (email, syllabus_id) submitted more than once
  const duplicateKeys = useMemo(() => {
    const counts = new Map<string, number>();
    reviews.forEach((r) => {
      if (!r.email || !r.syllabus_id) return;
      const key = `${r.email.trim().toLowerCase()}::${r.syllabus_id}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    const dupes = new Set<string>();
    counts.forEach((c, k) => {
      if (c > 1) dupes.add(k);
    });
    return dupes;
  }, [reviews]);

  const isDuplicate = (r: Review) => {
    if (!r.email || !r.syllabus_id) return false;
    return duplicateKeys.has(
      `${r.email.trim().toLowerCase()}::${r.syllabus_id}`
    );
  };

  async function updateStatus(id: string, status: ReviewStatus) {
    setUpdatingId(id);
    const previous = reviews;
    const now = new Date().toISOString();

    // Find next pending review to auto-advance
    const nextPending =
      statusFilter === "pending"
        ? visible.find((r) => r.id !== id && safeStatus(r.status) === "pending")
        : null;

    setReviews((rs) =>
      rs.map((r) =>
        r.id === id
          ? { ...r, status, moderated_by: adminEmail, moderated_at: now }
          : r
      )
    );

    const { error: err } = await supabase
      .from("reviews")
      .update({
        status,
        moderated_by: adminEmail,
        moderated_at: now,
        updated_at: now,
      })
      .eq("id", id);

    if (err) {
      setReviews(previous);
      addToast("error", `Failed to update status: ${err.message}`);
    } else {
      addToast("success", `Review marked as ${status}.`);
      if (expandedId === id) {
        setExpandedId(nextPending ? nextPending.id : null);
      }
    }
    setUpdatingId(null);
  }

  async function toggleFeatured(r: Review) {
    const next = !r.is_featured;
    const previous = reviews;
    setReviews((rs) =>
      rs.map((item) =>
        item.id === r.id ? { ...item, is_featured: next } : item
      )
    );
    const { error: err } = await supabase
      .from("reviews")
      .update({ is_featured: next, updated_at: new Date().toISOString() })
      .eq("id", r.id);

    if (err) {
      setReviews(previous);
      addToast("error", `Failed to update featured: ${err.message}`);
    } else {
      addToast(
        "success",
        next ? "Marked as featured testimonial." : "Removed from featured."
      );
    }
  }

  async function deleteReview(id: string) {
    setDeletingId(id);
    const previous = reviews;
    setReviews((rs) => rs.filter((r) => r.id !== id));
    const { error: err } = await supabase.from("reviews").delete().eq("id", id);
    if (err) {
      setReviews(previous);
      addToast("error", `Failed to delete review: ${err.message}`);
    } else {
      addToast("success", "Review deleted.");
      if (expandedId === id) setExpandedId(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
    setDeletingId(null);
    setConfirmDeleteId(null);
  }

  async function bulkUpdateStatus(status: ReviewStatus) {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const previous = reviews;
    const now = new Date().toISOString();

    setReviews((rs) =>
      rs.map((r) =>
        selectedIds.has(r.id)
          ? { ...r, status, moderated_by: adminEmail, moderated_at: now }
          : r
      )
    );

    const { error: err } = await supabase
      .from("reviews")
      .update({
        status,
        moderated_by: adminEmail,
        moderated_at: now,
        updated_at: now,
      })
      .in("id", ids);

    if (err) {
      setReviews(previous);
      addToast("error", `Bulk update failed: ${err.message}`);
    } else {
      addToast("success", `${ids.length} reviews marked as ${status}.`);
      setSelectedIds(new Set());
    }
  }

  async function bulkDelete() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (!window.confirm(`Permanently delete ${ids.length} selected reviews?`)) {
      return;
    }
    const previous = reviews;
    setReviews((rs) => rs.filter((r) => !selectedIds.has(r.id)));
    const { error: err } = await supabase.from("reviews").delete().in("id", ids);
    if (err) {
      setReviews(previous);
      addToast("error", `Bulk delete failed: ${err.message}`);
    } else {
      addToast("success", `${ids.length} reviews deleted.`);
      setSelectedIds(new Set());
    }
  }

  const filteredBase = useMemo(() => {
    let list = reviews;
    if (syllabusFilter !== "all") {
      list = list.filter((r) => String(r.syllabus_id) === syllabusFilter);
    }
    if (tutorFilter !== "all") {
      list = list.filter((r) => String(r.tutor_id) === tutorFilter);
    }
    if (onlyTestimonial) {
      list = list.filter((r) => Boolean(r.testimonial?.trim()));
    }
    if (onlyFeatured) {
      list = list.filter((r) => Boolean(r.is_featured));
    }
    if (dateRange !== "all") {
      const days = Number(dateRange);
      const cutoff = Date.now() - days * 86400 * 1000;
      list = list.filter((r) => new Date(r.created_at).getTime() >= cutoff);
    }
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter(
        (r) =>
          (r.name || "").toLowerCase().includes(q) ||
          (r.email || "").toLowerCase().includes(q) ||
          (r.testimonial || "").toLowerCase().includes(q) ||
          (r.liked_most || "").toLowerCase().includes(q) ||
          (r.improvements_suggested || "").toLowerCase().includes(q) ||
          (tutorLabel(r) || "").toLowerCase().includes(q) ||
          courseLabel(r).toLowerCase().includes(q)
      );
    }
    return list;
  }, [
    reviews,
    syllabusFilter,
    tutorFilter,
    onlyTestimonial,
    onlyFeatured,
    dateRange,
    query,
  ]);

  const syllabusOptions = useMemo(
    () =>
      Array.from(
        new Map(
          reviews
            .filter((r) => r.syllabus_id)
            .map((r) => [String(r.syllabus_id), courseLabel(r)])
        ).entries()
      ).sort((a, b) => a[1].localeCompare(b[1])),
    [reviews]
  );

  const tutorOptions = useMemo(
    () =>
      Array.from(
        new Map(
          reviews
            .filter((r) => r.tutor_id)
            .map((r) => [String(r.tutor_id), tutorLabel(r) || ""])
        ).entries()
      ).sort((a, b) => a[1].localeCompare(b[1])),
    [reviews]
  );

  const stats = useMemo(() => {
    const total = filteredBase.length;
    const pending = filteredBase.filter(
      (r) => safeStatus(r.status) === "pending"
    ).length;
    const approved = filteredBase.filter(
      (r) => safeStatus(r.status) === "approved"
    ).length;
    const rejected = filteredBase.filter(
      (r) => safeStatus(r.status) === "rejected"
    ).length;
    const withOverall = filteredBase.filter(
      (r) => r.overall_rating !== null && safeStatus(r.status) !== "rejected"
    );
    const avgOverall =
      withOverall.length > 0
        ? (
            withOverall.reduce((sum, r) => sum + (r.overall_rating || 0), 0) /
            withOverall.length
          ).toFixed(1)
        : "—";
    const missingRatings = filteredBase.filter(
      (r) => ratingCompleteness(r).filled < ratingCompleteness(r).total
    ).length;
    return { total, pending, approved, rejected, avgOverall, missingRatings };
  }, [filteredBase]);

  const visible = useMemo(() => {
    const list =
      statusFilter !== "all"
        ? filteredBase.filter((r) => safeStatus(r.status) === statusFilter)
        : [...filteredBase];
    return list.sort((a, b) => {
      if (sortBy === "oldest") {
        return (
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        );
      }
      if (sortBy === "rating-desc") {
        return (b.overall_rating || 0) - (a.overall_rating || 0);
      }
      if (sortBy === "rating-asc") {
        return (a.overall_rating || 0) - (b.overall_rating || 0);
      }
      if (sortBy === "incomplete-first") {
        return (
          ratingCompleteness(a).filled - ratingCompleteness(b).filled
        );
      }
      return (
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    });
  }, [filteredBase, statusFilter, sortBy]);

  const paginated = visible.slice(0, visibleCount);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === paginated.length && paginated.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(paginated.map((r) => r.id)));
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-6 w-full"
    >
      <ToastContainer
        toasts={toasts}
        onDismiss={(id) =>
          setToasts((prev) => prev.filter((t) => t.id !== id))
        }
      />

      <SectionHeader
        eyebrow="Platform Voice"
        title="Review Moderation"
        subtitle="Approve, reject, and monitor incoming student testimonials."
        action={
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setShowInsights((v) => !v)}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold shadow-sm transition-colors ${
                showInsights
                  ? "border-[#0E7C7B] bg-[#0E7C7B] text-white"
                  : "border-[#E6E0D2] bg-white text-[#14161F] hover:bg-[#FAF8F3]"
              }`}
            >
              <BarChart3 size={16} /> Insights
            </button>
            <button
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#14161F] px-5 py-2.5 text-sm font-bold text-white shadow hover:bg-[#22242F] transition-colors"
            >
              <Plus size={16} /> Add Review
            </button>
            <button
              onClick={fetchReviews}
              aria-label="Refresh reviews"
              className="inline-flex items-center gap-2 rounded-xl border border-[#E6E0D2] bg-white px-4 py-2.5 text-sm font-bold text-[#857D6E] shadow-sm hover:bg-[#FAF8F3] transition-colors"
            >
              <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
            </button>
          </div>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 w-full">
        <StatCard label="Total" value={stats.total} />
        <StatCard label="Pending" value={stats.pending} accent="#C08A28" />
        <StatCard label="Approved" value={stats.approved} accent="#1E8F6F" />
        <StatCard label="Rejected" value={stats.rejected} accent="#B23B3B" />
        <StatCard
          label="Avg Overall"
          value={stats.avgOverall}
          sublabel="Excl. rejected"
          accent="#0E7C7B"
        />
        <StatCard
          label="Missing Ratings"
          value={stats.missingRatings}
          accent="#B8862E"
        />
      </div>

      {/* Collapsible Insights Panel */}
      {showInsights && <InsightsPanel reviews={filteredBase} />}

      {/* Filters */}
      <div className="space-y-3 w-full">
        <div className="flex flex-col xl:flex-row gap-3 w-full">
          <div className="flex bg-white p-1.5 rounded-xl border border-[#E6E0D2] shadow-sm shrink-0 overflow-x-auto">
            {(["all", "pending", "approved", "rejected"] as const).map((s) => (
              <button
                key={s}
                onClick={() => {
                  setStatusFilter(s);
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap ${
                  statusFilter === s
                    ? "bg-[#14161F] text-white"
                    : "text-[#857D6E] hover:text-[#14161F]"
                }`}
              >
                {s}{" "}
                {s !== "all" && (
                  <span className="ml-1 opacity-75">
                    (
                    {s === "pending"
                      ? stats.pending
                      : s === "approved"
                      ? stats.approved
                      : stats.rejected}
                    )
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="flex flex-1 flex-wrap gap-2 w-full">
            <div className="relative flex-1 min-w-[200px]">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#857D6E]"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search student, email, tutor, course, feedback..."
                className="w-full rounded-xl border border-[#E6E0D2] bg-white py-2.5 pl-9 pr-3 text-sm font-medium text-[#14161F] outline-none focus:border-[#0E7C7B] shadow-sm"
              />
            </div>
            <select
              value={syllabusFilter}
              onChange={(e) => setSyllabusFilter(e.target.value)}
              className="rounded-xl border border-[#E6E0D2] bg-white px-3 py-2.5 text-xs font-bold text-[#14161F] outline-none shadow-sm cursor-pointer"
            >
              <option value="all">All Courses</option>
              {syllabusOptions.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <select
              value={tutorFilter}
              onChange={(e) => setTutorFilter(e.target.value)}
              className="rounded-xl border border-[#E6E0D2] bg-white px-3 py-2.5 text-xs font-bold text-[#14161F] outline-none shadow-sm cursor-pointer"
            >
              <option value="all">All Tutors</option>
              {tutorOptions.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value)}
              className="rounded-xl border border-[#E6E0D2] bg-white px-3 py-2.5 text-xs font-bold text-[#14161F] outline-none shadow-sm cursor-pointer"
            >
              <option value="all">All Time</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="rounded-xl border border-[#E6E0D2] bg-white px-3 py-2.5 text-xs font-bold text-[#14161F] outline-none shadow-sm cursor-pointer"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="rating-desc">Highest Overall</option>
              <option value="rating-asc">Lowest Overall</option>
              <option value="incomplete-first">Missing Ratings</option>
            </select>
          </div>
        </div>

        {/* Quick toggle chips + Bulk Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 rounded-lg border border-[#E6E0D2] bg-white px-3 py-1.5 text-xs font-bold text-[#5E584B] cursor-pointer">
              <input
                type="checkbox"
                checked={
                  paginated.length > 0 && selectedIds.size === paginated.length
                }
                onChange={toggleSelectAll}
                className="accent-[#14161F]"
              />
              Select all ({paginated.length})
            </label>
            <button
              onClick={() => setOnlyTestimonial((v) => !v)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                onlyTestimonial
                  ? "border-[#0E7C7B] bg-[#0E7C7B]/10 text-[#0E7C7B]"
                  : "border-[#E6E0D2] bg-white text-[#5E584B]"
              }`}
            >
              Has Testimonial
            </button>
            <button
              onClick={() => setOnlyFeatured((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${
                onlyFeatured
                  ? "border-[#C08A28] bg-[#F5E7C8] text-[#8A6416]"
                  : "border-[#E6E0D2] bg-white text-[#5E584B]"
              }`}
            >
              <Sparkles size={12} /> Featured Only
            </button>
          </div>

          {selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[#14161F] px-3 py-2 text-xs font-bold text-white shadow">
              <span className="px-1">{selectedIds.size} selected</span>
              <button
                onClick={() => bulkUpdateStatus("approved")}
                className="rounded-lg bg-[#1E8F6F] px-3 py-1.5 hover:opacity-90"
              >
                Approve
              </button>
              <button
                onClick={() => bulkUpdateStatus("rejected")}
                className="rounded-lg bg-[#B23B3B] px-3 py-1.5 hover:opacity-90"
              >
                Reject
              </button>
              <button
                onClick={bulkDelete}
                className="rounded-lg border border-white/20 px-3 py-1.5 text-[#F3DAD6] hover:bg-white/10"
              >
                Delete
              </button>
            </div>
          )}
        </div>
      </div>

      {/* List */}
      <div className="space-y-3 pb-8 w-full">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-2xl bg-white border border-[#E6E0D2]"
            />
          ))
        ) : error ? (
          <div className="rounded-2xl border border-[#EAC2BC] bg-[#F3DAD6] p-6 text-center text-sm font-bold text-[#B23B3B] shadow-sm">
            {error}
          </div>
        ) : paginated.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E6E0D2] bg-white py-16 flex flex-col items-center text-center text-[#857D6E]">
            <MessageSquareText size={32} className="mb-4 text-[#D8D2C2]" />
            <p className="font-bold text-[#14161F]">No reviews found</p>
            <p className="text-sm mt-1">
              Try adjusting your search or filters.
            </p>
          </div>
        ) : (
          <>
            {paginated.map((r) => {
              const status = safeStatus(r.status);
              const statusStyle = STATUS_STYLES[status] ?? STATUS_STYLES.pending;
              const subAvg = computeSubAverage(r);
              const comp = ratingCompleteness(r);
              const isExpanded = expandedId === r.id;
              const hasText =
                r.testimonial || r.liked_most || r.improvements_suggested;
              const tLabel = tutorLabel(r);
              const emailKey = r.email?.trim().toLowerCase() || "";
              const profile = emailKey ? profilesByEmail[emailKey] : undefined;
              const verification = emailKey
                ? verifiedByEmail[emailKey]
                : undefined;
              const lowAlert = isLowRatingAlert(r);
              const mismatch = hasRatingMismatch(r);
              const dupe = isDuplicate(r);

              return (
                <div
                  key={r.id}
                  className={`overflow-hidden rounded-2xl border bg-white shadow-sm hover:shadow-md transition-shadow ${
                    lowAlert ? "border-[#EAC2BC]" : "border-[#E6E0D2]"
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-3 p-4 sm:p-5">
                    <input
                      type="checkbox"
                      aria-label={`Select review by ${r.name || "Anonymous"}`}
                      checked={selectedIds.has(r.id)}
                      onChange={() => toggleSelect(r.id)}
                      className="mt-1 sm:mt-0 h-4 w-4 accent-[#14161F] cursor-pointer shrink-0"
                    />

                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedId(isExpanded ? null : r.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setExpandedId(isExpanded ? null : r.id);
                        }
                      }}
                      className="flex flex-1 min-w-0 flex-col gap-3 md:flex-row md:items-center md:justify-between cursor-pointer group"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <ReviewAvatar email={r.email} profile={profile} />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-base font-bold text-[#14161F]">
                              {r.name || profile?.full_name || (
                                <span className="italic text-[#857D6E]">
                                  Anonymous
                                </span>
                              )}
                            </p>
                            {verification && (
                              <span
                                title={
                                  verification.hasCertificate
                                    ? "Verified via certificate"
                                    : "Verified via order"
                                }
                                className="inline-flex items-center gap-1 rounded-md bg-[#DCEEE6] px-2 py-0.5 text-xs font-bold text-[#1E8F6F]"
                              >
                                <ShieldCheck size={12} /> Verified
                              </span>
                            )}
                            {r.source && r.source !== "student" && (
                              <span className="rounded-md bg-[#FAF8F3] border border-[#E6E0D2] px-2 py-0.5 text-xs font-semibold text-[#857D6E] capitalize">
                                {r.source}
                              </span>
                            )}
                            {r.is_featured && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#F5E7C8] px-2 py-0.5 text-xs font-bold text-[#8A6416]">
                                <Sparkles size={11} /> Featured
                              </span>
                            )}
                            {lowAlert && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#F3DAD6] px-2 py-0.5 text-xs font-bold text-[#B23B3B]">
                                <AlertTriangle size={11} /> Follow-up
                              </span>
                            )}
                            {dupe && (
                              <span className="rounded-md bg-[#F5E7C8] px-2 py-0.5 text-xs font-bold text-[#8A6416]">
                                Duplicate
                              </span>
                            )}
                            {mismatch && (
                              <span className="rounded-md bg-[#F5E7C8] px-2 py-0.5 text-xs font-bold text-[#8A6416]">
                                Rating mismatch
                              </span>
                            )}
                          </div>
                          <p className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#857D6E] mt-1">
                            {r.email && (
                              <span className="inline-flex items-center gap-1">
                                <Mail size={12} /> {r.email}
                              </span>
                            )}
                            <span className="text-[#D8D2C2]">|</span>
                            {formatReviewDate(r.created_at)}
                            <span className="text-[#D8D2C2]">|</span>
                            <span className="inline-flex items-center gap-1 text-[#0E7C7B] bg-[#0E7C7B]/10 px-2 py-0.5 rounded font-bold">
                              <BookOpen size={11} /> {courseLabel(r)}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
                        <div
                          title="Overall rating"
                          className="flex items-center gap-1"
                        >
                          <Star
                            size={16}
                            className="text-[#C08A28]"
                            fill="currentColor"
                          />
                          <span className="font-mono text-base font-black text-[#14161F]">
                            {r.overall_rating !== null
                              ? r.overall_rating.toFixed(1)
                              : "—"}
                          </span>
                        </div>

                        <RecommendIcon value={r.would_recommend} />

                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold uppercase tracking-wider ${statusStyle.bg} ${statusStyle.text}`}
                        >
                          {statusStyle.icon}
                          {status}
                        </span>

                        {/* Quick row actions */}
                        <div
                          className="flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {status !== "approved" && (
                            <button
                              disabled={updatingId === r.id}
                              onClick={() => updateStatus(r.id, "approved")}
                              aria-label="Quick approve review"
                              title="Approve"
                              className="rounded-lg bg-[#DCEEE6] p-2 text-[#1E8F6F] hover:bg-[#1E8F6F] hover:text-white transition-colors disabled:opacity-40"
                            >
                              <Check size={15} />
                            </button>
                          )}
                          {status !== "rejected" && (
                            <button
                              disabled={updatingId === r.id}
                              onClick={() => updateStatus(r.id, "rejected")}
                              aria-label="Quick reject review"
                              title="Reject"
                              className="rounded-lg bg-[#F3DAD6] p-2 text-[#B23B3B] hover:bg-[#B23B3B] hover:text-white transition-colors disabled:opacity-40"
                            >
                              <X size={15} />
                            </button>
                          )}
                        </div>

                        <div className="w-8 h-8 rounded-full bg-[#FAF8F3] flex items-center justify-center text-[#857D6E] group-hover:bg-[#14161F] group-hover:text-white transition-colors">
                          {isExpanded ? (
                            <ChevronUp size={16} />
                          ) : (
                            <ChevronDown size={16} />
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-[#E6E0D2] bg-[#FAF8F3] p-5 md:p-6">
                      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                        <div className="bg-white p-5 rounded-2xl border border-[#E6E0D2]">
                          <div className="mb-3 flex items-center justify-between border-b border-[#E6E0D2] pb-2">
                            <p className="font-bold text-xs uppercase tracking-wider text-[#857D6E]">
                              Rating Breakdown ({comp.filled}/{comp.total})
                            </p>
                            {subAvg !== null && (
                              <span className="font-mono text-xs text-[#857D6E]">
                                Sub-avg: <strong>{subAvg.toFixed(1)}</strong>
                              </span>
                            )}
                          </div>
                          <StarRow
                            value={r.overall_rating}
                            label="Overall Experience"
                          />
                          <StarRow
                            value={r.tutor_rating}
                            label="Tutor Performance"
                          />
                          <StarRow
                            value={r.content_rating}
                            label="Course Content"
                          />
                          <StarRow
                            value={r.skill_improvement_rating}
                            label="Skill Improvement"
                          />
                          <StarRow
                            value={r.materials_rating}
                            label="Materials Provided"
                          />

                          <div className="mt-4 rounded-xl bg-[#FAF8F3] p-4 border border-[#E6E0D2] space-y-2">
                            <p className="font-bold text-xs uppercase tracking-wider text-[#857D6E]">
                              Reference & Audit
                            </p>
                            <p className="flex items-center gap-2 text-xs font-bold text-[#14161F]">
                              <BookOpen size={14} className="text-[#0E7C7B]" />
                              {courseLabel(r)}
                            </p>
                            <p className="flex items-center gap-2 text-xs font-bold text-[#14161F]">
                              <GraduationCap
                                size={14}
                                className="text-[#0E7C7B]"
                              />
                              {tLabel ?? (
                                <span className="italic text-[#857D6E]">
                                  No tutor linked
                                </span>
                              )}
                            </p>
                            {verification?.hasCertificate && r.email && (
                              <button
                                onClick={() =>
                                  router.push(
                                    `/gh-command/certificate?email=${encodeURIComponent(
                                      r.email!
                                    )}`
                                  )
                                }
                                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0E7C7B] hover:underline"
                              >
                                <Award size={14} /> View student certificate
                              </button>
                            )}
                            {r.moderated_by && (
                              <p className="text-xs text-[#857D6E] pt-1 border-t border-[#E6E0D2]">
                                Moderated by <strong>{r.moderated_by}</strong>
                                {r.moderated_at
                                  ? ` on ${formatReviewDate(r.moderated_at)}`
                                  : ""}
                              </p>
                            )}
                            {r.rejection_reason && (
                              <p className="text-xs text-[#B23B3B]">
                                Rejection reason: {r.rejection_reason}
                              </p>
                            )}
                            {r.admin_notes && (
                              <p className="text-xs text-[#5E584B]">
                                Note: {r.admin_notes}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="space-y-4">
                          <p className="font-bold text-xs uppercase tracking-wider text-[#857D6E] ml-1">
                            Written Feedback
                          </p>
                          {!hasText && (
                            <p className="text-sm font-medium italic text-[#857D6E] bg-white p-5 rounded-2xl border border-[#E6E0D2]">
                              No written feedback was submitted by the student.
                            </p>
                          )}
                          {r.testimonial && (
                            <div className="rounded-2xl bg-[#14161F] text-white p-5 shadow-lg">
                              <div className="mb-2 flex items-center justify-between">
                                <p className="text-xs font-bold uppercase tracking-wider text-[#B4AF9F]">
                                  Testimonial
                                </p>
                                <div className="flex items-center gap-2">
                                  <button
                                    onClick={() => {
                                      navigator.clipboard.writeText(
                                        r.testimonial || ""
                                      );
                                      addToast(
                                        "success",
                                        "Testimonial copied to clipboard."
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-white hover:bg-white/20"
                                  >
                                    <Copy size={12} /> Copy
                                  </button>
                                  {status === "approved" && (
                                    <button
                                      onClick={() => toggleFeatured(r)}
                                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                                        r.is_featured
                                          ? "bg-[#C08A28] text-[#14161F]"
                                          : "bg-white/10 text-white hover:bg-white/20"
                                      }`}
                                    >
                                      <Sparkles size={12} />
                                      {r.is_featured ? "Featured" : "Feature"}
                                    </button>
                                  )}
                                </div>
                              </div>
                              <p className="text-sm font-medium italic leading-relaxed">
                                &ldquo;{r.testimonial}&rdquo;
                              </p>
                            </div>
                          )}
                          {r.liked_most && (
                            <div className="rounded-2xl bg-white border border-[#E6E0D2] p-5">
                              <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#1E8F6F]">
                                <ThumbsUp size={13} /> Liked most
                              </p>
                              <p className="text-sm text-[#4A4638]">
                                {r.liked_most}
                              </p>
                            </div>
                          )}
                          {r.improvements_suggested && (
                            <div className="rounded-2xl bg-white border border-[#E6E0D2] p-5">
                              <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#B8862E]">
                                <MessageSquareText size={13} /> Suggested
                                improvements
                              </p>
                              <p className="text-sm text-[#4A4638]">
                                {r.improvements_suggested}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#E6E0D2] pt-5">
                        <div className="flex flex-wrap gap-2">
                          <button
                            disabled={updatingId === r.id || status === "approved"}
                            onClick={() => updateStatus(r.id, "approved")}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E8F6F] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-90 disabled:opacity-40 transition-opacity"
                          >
                            <CheckCircle2 size={15} /> Approve
                          </button>
                          <button
                            disabled={updatingId === r.id || status === "rejected"}
                            onClick={() => updateStatus(r.id, "rejected")}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#B23B3B] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:opacity-90 disabled:opacity-40 transition-opacity"
                          >
                            <XCircle size={15} /> Reject
                          </button>
                          {status !== "pending" && (
                            <button
                              disabled={updatingId === r.id}
                              onClick={() => updateStatus(r.id, "pending")}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E0D2] bg-white px-4 py-2.5 text-xs font-bold text-[#857D6E] shadow-sm hover:bg-[#FAF8F3] disabled:opacity-40 transition-colors"
                            >
                              <Clock size={14} /> Reset
                            </button>
                          )}
                          {lowAlert && r.email && (
                            <a
                              href={`mailto:${r.email}?subject=${encodeURIComponent(
                                `Following up on your ${courseLabel(r)} feedback`
                              )}`}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#EAC2BC] bg-[#F3DAD6] px-4 py-2.5 text-xs font-bold text-[#B23B3B] hover:opacity-90"
                            >
                              <Mail size={14} /> Follow up
                            </a>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setEditingReview(r)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-[#E6E0D2] px-4 py-2.5 text-xs font-bold text-[#0E7C7B] shadow-sm hover:bg-[#FAF8F3] transition-colors"
                          >
                            <Pencil size={14} /> Edit
                          </button>
                          {confirmDeleteId !== r.id ? (
                            <button
                              onClick={() => setConfirmDeleteId(r.id)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-[#EAC2BC] px-4 py-2.5 text-xs font-bold text-[#B23B3B] shadow-sm hover:bg-[#F3DAD6] transition-colors"
                            >
                              <Trash2 size={14} /> Delete
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-3 rounded-xl border border-[#EAC2BC] bg-[#F3DAD6] px-4 py-2 text-xs font-bold text-[#B23B3B] shadow-sm">
                              <AlertTriangle size={14} /> Delete permanently?
                              <div className="flex gap-1 ml-2">
                                <button
                                  disabled={deletingId === r.id}
                                  onClick={() => deleteReview(r.id)}
                                  className="rounded-lg bg-[#B23B3B] px-3 py-1 text-white hover:opacity-90 disabled:opacity-50"
                                >
                                  {deletingId === r.id ? "..." : "Yes"}
                                </button>
                                <button
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-lg border border-[#EAC2BC] px-3 py-1 text-[#B23B3B] hover:bg-white"
                                >
                                  No
                                </button>
                              </div>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {visibleCount < visible.length && (
              <div className="flex justify-center pt-2">
                <button
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  className="rounded-xl border border-[#E6E0D2] bg-white px-6 py-2.5 text-sm font-bold text-[#14161F] shadow-sm hover:bg-[#FAF8F3]"
                >
                  Load more ({visible.length - visibleCount} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {showAddModal && (
        <ReviewFormModal
          supabase={supabase}
          mode="add"
          syllabi={allSyllabi}
          tutors={allTutors}
          adminEmail={adminEmail}
          onClose={() => setShowAddModal(false)}
          onSaved={(msg) => {
            setShowAddModal(false);
            addToast("success", msg);
            fetchReviews();
          }}
        />
      )}
      {editingReview && (
        <ReviewFormModal
          supabase={supabase}
          mode="edit"
          initialReview={editingReview}
          syllabi={allSyllabi}
          tutors={allTutors}
          adminEmail={adminEmail}
          onClose={() => setEditingReview(null)}
          onSaved={(msg) => {
            setEditingReview(null);
            addToast("success", msg);
            fetchReviews();
          }}
        />
      )}
    </motion.div>
  );
}

/* ============================================================================
   ROOT PAGE (/gh-command/review) — Uses real Supabase Auth
============================================================================ */

export default function ReviewsPage() {
  const supabase = useSupabase();
  const router = useRouter();

  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [loginError, setLoginError] = useState("");
  const [submittingAuth, setSubmittingAuth] = useState(false);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setAdminEmail(data.session?.user?.email ?? null);
      setLoadingAuth(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setAdminEmail(session?.user?.email ?? null);
    });

    return () => subscription.unsubscribe();
  }, [supabase]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingAuth(true);
    setLoginError("");
    const { error } = await supabase.auth.signInWithPassword({
      email: loginEmail.trim(),
      password: loginPass,
    });
    setSubmittingAuth(false);
    if (error) {
      setLoginError(error.message);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setLoginPass("");
  };

  if (loadingAuth) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#14161F] text-[#B8862E]">
        <Loader2 className="animate-spin" size={40} />
      </div>
    );
  }

  if (!adminEmail) {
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
          <p className="text-center text-xs font-bold uppercase tracking-[0.25em] text-[#B8862E] mt-8">
            Registrar Access
          </p>
          <h2 className="text-2xl sm:text-3xl font-serif font-bold text-center text-[#14161F] mt-1 mb-8">
            Admin Sign In
          </h2>
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#857D6E] uppercase tracking-wider mb-2">
                Admin Email
              </label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="w-full bg-white p-3.5 rounded-lg outline-none border border-[#E6E0D2] focus:border-[#B8862E] font-semibold text-[#14161F] transition-colors"
                placeholder="admin@gyanhub.com.np"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#857D6E] uppercase tracking-wider mb-2">
                Password
              </label>
              <input
                type="password"
                required
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                className="w-full bg-white p-3.5 rounded-lg outline-none border border-[#E6E0D2] focus:border-[#B8862E] font-semibold text-[#14161F] transition-colors"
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
              disabled={submittingAuth}
              className="w-full bg-[#14161F] hover:bg-[#22242F] disabled:opacity-50 text-white font-bold py-3.5 rounded-lg shadow-lg transition-all mt-4 tracking-wide"
            >
              {submittingAuth ? "Signing in..." : "Unlock Dashboard"}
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
    badge?: number;
  }[] = [
    {
      key: "Accounts",
      label: "ERP & Accounts",
      icon: <Wallet size={18} />,
      route: "/gh-command",
    },
    {
      key: "Orders",
      label: "Orders",
      icon: <ShoppingCart size={18} />,
      route: "/gh-command/orders",
    },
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
    {
      key: "Reviews",
      label: "Reviews",
      icon: <Star size={18} />,
      badge: pendingCount,
    },
    {
      key: "VAT",
      label: "VAT",
      icon: <FileText size={18} />,
      route: "/gh-command/tax",
    },
    {
      key: "CRM",
      label: "CRM",
      icon: <Users size={18} />,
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
    <div className="fixed inset-0 z-[9999] bg-[#F6F3EC] text-[#14161F] font-sans flex flex-col md:flex-row overflow-hidden">
      {/* Mobile Top Header */}
      <div className="md:hidden flex items-center justify-between bg-[#14161F] text-white p-4 shrink-0 shadow-md relative z-40">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded bg-[#B8862E] flex items-center justify-center text-[#14161F] font-serif font-bold">
            GH
          </div>
          <span className="font-serif font-bold">The Registrar</span>
        </div>
        <button
          onClick={() => setIsSidebarOpen(true)}
          aria-label="Open menu"
          className="text-[#B4AF9F] p-2 -mr-2"
        >
          <Menu size={24} />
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
        className={`fixed md:relative z-50 transform transition-transform duration-300 w-72 bg-[#14161F] text-[#B4AF9F] flex flex-col h-full overflow-y-auto no-scrollbar border-r border-black/30 shrink-0 ${
          isSidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        <div className="p-8 flex items-center justify-between gap-4 md:justify-start">
          <div className="flex items-center gap-4">
            <div className="h-11 w-11 rounded-lg bg-[#B8862E] flex items-center justify-center text-[#14161F] font-serif font-bold text-lg shadow-lg">
              GH
            </div>
            <div>
              <p className="text-lg font-serif font-bold text-white tracking-tight leading-tight">
                The Registrar
              </p>
              <p className="text-xs uppercase font-bold tracking-[0.2em] text-[#B8862E]">
                Admin Ledger
              </p>
            </div>
          </div>
          <button
            onClick={() => setIsSidebarOpen(false)}
            aria-label="Close menu"
            className="md:hidden text-[#B4AF9F] hover:text-white"
          >
            <X size={24} />
          </button>
        </div>

        <nav className="flex-1 px-4 space-y-1 mt-4 pb-10">
          {navItems.map((item) => (
            <SidebarBtn
              key={item.key}
              icon={item.icon}
              label={item.label}
              badge={item.badge}
              active={item.key === "Reviews"}
              onClick={() => handleNavClick(item.route)}
            />
          ))}
        </nav>

        <div className="p-4 border-t border-white/10 shrink-0">
          <p className="px-5 pb-2 text-xs text-[#9C9788] truncate">
            {adminEmail}
          </p>
          <SidebarBtn
            icon={<LogOut size={18} />}
            label="Sign Out"
            color="text-[#C97B6B] hover:bg-[#B23B3B]/10"
            onClick={handleLogout}
          />
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 md:p-6 lg:p-10 h-full relative overflow-y-auto overflow-x-hidden">
        <ReviewsManager
          supabase={supabase}
          adminEmail={adminEmail}
          onPendingCountChange={setPendingCount}
        />
      </main>
    </div>
  );
}