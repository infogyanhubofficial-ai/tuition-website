"use client";
import React from "react";
import Link from "next/link";
import { CheckCircle, X, Clock, PlayCircle, ExternalLink } from "lucide-react";

// --- 1. DESIGN TOKENS ---
export const tokens = {
  radius: {
    card: "rounded-xl",
    button: "rounded-lg",
    badge: "rounded-md",
  },
  padding: {
    small: "p-4 sm:p-5",
    main: "p-4 sm:p-6",
    hero: "p-6 sm:p-8",
  },
  shadow: {
    card: "shadow-[0_1px_2px_rgba(18,50,107,0.05)] border border-[#DCE3ED] bg-white",
    hover: "hover:border-[#2563C9]/50 transition-colors duration-150",
  },
  colors: {
    primary: "[#12326B]",
    accent: "[#F26B1D]",
    surface: "bg-white",
    background: "bg-[#F7F9FC]",
  },
};

// --- 2. TYPES ---
export interface Vacancy {
  id: number;
  subject: string;
  location: string;
  class_level: string;
  description?: string;
  salary_range: string;
  class_time: string;
  urgent?: boolean;
  status: boolean;
  applicant_count?: number;
}

export interface OnlineCourse {
  id: string;
  title: string;
  course_code?: string;
  cover_pic: string;
  start_datetime: string;
  timing?: string;
  fee: number;
  discount: number;
  tutor_name?: string;
  duration?: string;
  difficulty_level?: string;
}

export interface Tutor {
  id: number;
  user_id: string;
  name: string;
  subject: string[];
  avatar_url?: string;
  verified?: boolean;
  education?: string;
  hour_rate?: string | number | null;
  location?: string;
  bio?: string;
  experience?: string | number | null;
  contact_num?: string;
  availability?: boolean;
}

export interface GlobalRecording {
  id: string;
  course_name: string;
  course_hours: string;
  standard_fee: number;
  discount: number;
  cover_pic_url: string;
}

// --- 3. SHARED UI COMPONENTS ---

export function StatusBadge({ status }: { status: string }) {
  const st = status.toLowerCase();
  const isAccepted = st === "accepted" || st === "verified";
  const isRejected = st === "rejected";

  const colorMap = {
    bg: isAccepted
      ? "bg-[#DCFCE7] border-[#BBF7D0]"
      : isRejected
      ? "bg-[#FEE2E2] border-[#FECACA]"
      : "bg-[#EEF4FD] border-[#DCE3ED]",
    text: isAccepted
      ? "text-[#166534]"
      : isRejected
      ? "text-[#991B1B]"
      : "text-[#12326B]",
    icon: isAccepted ? CheckCircle : isRejected ? X : Clock,
  };

  const Icon = colorMap.icon;

  return (
    <span
      className={`inline-flex w-fit items-center gap-1.5 border px-2.5 py-1 ${colorMap.bg} ${colorMap.text} ${tokens.radius.badge}`}
    >
      <Icon size={12} aria-hidden="true" />
      <span className="text-xs font-semibold capitalize">{status}</span>
    </span>
  );
}

export function AvatarDisplay({ name, url }: { name: string; url?: string }) {
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        className={`h-10 w-10 shrink-0 border border-[#DCE3ED] object-cover sm:h-11 sm:w-11 ${tokens.radius.badge}`}
        alt={name}
      />
    );
  }
  return (
    <div
      className={`flex h-10 w-10 shrink-0 items-center justify-center bg-[#12326B] text-base font-bold text-white sm:h-11 sm:w-11 ${tokens.radius.badge}`}
      aria-hidden="true"
    >
      {name?.charAt(0).toUpperCase() || "G"}
    </div>
  );
}

export function SkeletonLoader() {
  return (
    <div className="w-full animate-pulse p-4 sm:p-6">
      <div className={`mb-6 h-40 bg-[#E6ECF5] ${tokens.radius.card}`} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className={`h-56 bg-[#E6ECF5] lg:col-span-5 ${tokens.radius.card}`} />
        <div className={`h-56 bg-[#E6ECF5] lg:col-span-7 ${tokens.radius.card}`} />
      </div>
    </div>
  );
}

export function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div
      className={`flex h-full items-center justify-between gap-4 p-5 ${tokens.radius.card} ${tokens.shadow.card}`}
    >
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6472]">
          {label}
        </p>
        <p className="gh-num mt-1.5 text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl">
          {value}
        </p>
      </div>
      {icon && (
        <div
          className={`shrink-0 border border-[#DCE3ED] bg-[#F7F9FC] p-3 text-[#12326B] ${tokens.radius.button}`}
        >
          {icon}
        </div>
      )}
    </div>
  );
}

export function RecommendedRecordingsBox({
  recordings,
  router,
}: {
  recordings: GlobalRecording[];
  router: { push: (href: string) => void };
}) {
  if (!recordings || recordings.length === 0) return null;
  return (
    <div className={`flex flex-col gap-4 p-5 ${tokens.radius.card} ${tokens.shadow.card}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#5B6472]">
          <PlayCircle size={15} className="text-[#12326B]" aria-hidden="true" />
          Recorded courses
        </h3>
        <Link
          href="/recording"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563C9] hover:underline"
        >
          View all <ExternalLink size={12} aria-hidden="true" />
        </Link>
      </div>
      <div className="flex flex-col gap-2.5">
        {recordings.map((r) => {
          const finalPrice =
            r.discount > 0
              ? Math.round(r.standard_fee * (1 - r.discount / 100))
              : r.standard_fee;
          const hoursMatch = r.course_hours?.toString().match(/\d+/);
          const displayHours = hoursMatch ? `${hoursMatch[0]} hrs` : r.course_hours || "Self-paced";
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => router.push(`/recording/${encodeURIComponent(r.course_name)}`)}
              className={`flex min-h-[48px] w-full items-center justify-between gap-3 border border-[#DCE3ED] bg-[#F7F9FC] p-3 text-left transition-colors hover:border-[#2563C9] hover:bg-white ${tokens.radius.button}`}
            >
              <div className="flex min-w-0 items-center gap-3">
                {r.cover_pic_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={r.cover_pic_url}
                    className={`h-10 w-10 shrink-0 border border-[#DCE3ED] object-cover ${tokens.radius.badge}`}
                    alt={r.course_name}
                  />
                ) : (
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center border border-[#DCE3ED] bg-[#EEF4FD] text-[#12326B] ${tokens.radius.badge}`}
                  >
                    <PlayCircle size={18} aria-hidden="true" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#111827]">{r.course_name}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-[#5B6472]">
                    <Clock size={11} aria-hidden="true" /> {displayHours}
                  </p>
                </div>
              </div>
              <span className="gh-num shrink-0 rounded-md border border-[#DCE3ED] bg-white px-2.5 py-1 text-xs font-bold text-[#12326B]">
                NPR {finalPrice.toLocaleString("en-NP")}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
