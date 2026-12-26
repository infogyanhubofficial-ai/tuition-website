"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { shouldBypassVercelOptimizer } from "@/lib/image-delivery";
import {
  Clock,
  Calendar,
  FileText,
  ArrowRight,
  RefreshCcw,
  ChevronRight,
  Search,
  AlertCircle,
  BookOpen,
  CheckCircle2,
} from "lucide-react";
import NepaliDate from "nepali-date-converter";
import { CourseIllustration } from "@/components/ui/CourseIllustration";

export interface Course {
  id: string;
  course_code: string;
  title: string;
  duration: string;
  timing: string;
  fee: number;
  discount: number;
  category: string;
  difficulty_level: string;
  learning_outcomes?: unknown;
  syllabi_v2?: unknown;
  start_datetime: string;
  syllabus_url: string;
  cover_pic: string;
  is_active: boolean;
}

const DIFFICULTY_STYLES: Record<string, string> = {
  Beginner: "border-[#BBF7D0] bg-[#DCFCE7] text-[#166534]",
  Intermediate: "border-[#BFDBFE] bg-[#EEF4FD] text-[#12326B]",
  Professional: "border-[#FED7AA] bg-[#FFF7ED] text-[#B44209]",
};

const formatCurrency = (amount: number) =>
  `NPR ${Math.round(amount || 0).toLocaleString("en-NP")}`;

const getBikramSambatDate = (isoString: string) => {
  if (!isoString) return "TBA";
  try {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) throw new Error("Invalid date");
    return new NepaliDate(date).format("DD MMMM, YYYY");
  } catch {
    return new Date(isoString).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "Asia/Kathmandu",
    });
  }
};

const extractOutcomeBullets = (course: Course): string[] => {
  let rawPayload: unknown = course.learning_outcomes;

  if (!rawPayload && course.syllabi_v2) {
    const syllabusData = Array.isArray(course.syllabi_v2)
      ? (course.syllabi_v2[0] as Record<string, unknown> | undefined)
      : (course.syllabi_v2 as Record<string, unknown>);
    if (syllabusData) rawPayload = syllabusData.learning_outcomes;
  }
  if (!rawPayload) return [];

  let extractedOutcomes: unknown[] = [];
  let parsedData: unknown = rawPayload;

  if (typeof rawPayload === "string") {
    try {
      parsedData = JSON.parse(rawPayload);
    } catch {
      parsedData = [rawPayload];
    }
  }

  if (Array.isArray(parsedData)) {
    extractedOutcomes = parsedData;
  } else if (parsedData && typeof parsedData === "object") {
    const maybeObj = parsedData as { learning_outcomes?: unknown };
    if (Array.isArray(maybeObj.learning_outcomes)) {
      extractedOutcomes = maybeObj.learning_outcomes;
    } else if (typeof maybeObj.learning_outcomes === "string") {
      try {
        const innerParse = JSON.parse(maybeObj.learning_outcomes);
        if (Array.isArray(innerParse)) extractedOutcomes = innerParse;
      } catch {
        // ignore invalid JSON
      }
    }
  }

  return extractedOutcomes
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => item.replace(/✔️|✅|▪️|-/g, "").trim())
    .slice(0, 2);
};

function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(handler);
  }, [value, delay]);
  return debouncedValue;
}

export default function OnlineCoursesPage({
  initialCourses,
}: {
  initialCourses: Course[] | null;
}) {
  const [courses, setCourses] = useState<Course[]>(initialCourses || []);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [sortBy, setSortBy] = useState("earliest");
  const [loading, setLoading] = useState(initialCourses === null);
  const [error, setError] = useState<string | null>(null);

  const debouncedSearch = useDebounce(searchTerm, 300);

  const fetchCourses = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/online_courses");
      if (!res.ok) throw new Error("Failed to fetch courses");
      const data = await res.json();
      const activeCourses = Array.isArray(data)
        ? data.filter((course: Course) => course.is_active === true)
        : [];
      setCourses(activeCourses);
    } catch {
      setError("Please check your internet connection and retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialCourses === null) void fetchCourses();
  }, [fetchCourses, initialCourses]);

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(courses.map((c) => c.category).filter(Boolean)))],
    [courses]
  );

  // P1-R13 (Approved): Sort ascending/descending by the exact effective payable fee displayed to students.
  const filteredAndSortedCourses = useMemo(() => {
    let result = [...courses];
    if (debouncedSearch) {
      const lowerSearch = debouncedSearch.toLowerCase();
      result = result.filter((course) =>
        course?.title?.toLowerCase().includes(lowerSearch)
      );
    }
    if (selectedCategory !== "All") {
      result = result.filter((course) => course.category === selectedCategory);
    }
    return sortLiveCourses(result, sortBy);
  }, [courses, debouncedSearch, selectedCategory, sortBy]);

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#111827]">
      {/* Header & Responsive Filter Toolbar */}
      <header className="border-b border-[#DCE3ED] bg-white">
        <div className="gh-container-public py-6 sm:py-8">
          <nav
            aria-label="Breadcrumb"
            className="mb-4 flex items-center gap-1.5 text-xs font-semibold text-[#5B6472]"
          >
            <Link href="/" className="hover:text-[#12326B] hover:underline">
              Home
            </Link>
            <ChevronRight size={14} className="opacity-60" aria-hidden="true" />
            <span aria-current="page" className="text-[#111827]">
              Live Online Courses
            </span>
          </nav>

          <div className="max-w-3xl">
            <p className="gh-eyebrow">Live Instructor-Led</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#111827] sm:text-4xl">
              Live online courses
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#5B6472] sm:text-base">
              Interactive scheduled batches taught by practicing engineers — with live Q&amp;A,
              assignments, and verifiable completion certificates.
            </p>
          </div>

          {/* Full-width wrapping filter grid — guaranteed zero clipping at 320px–1024px+ */}
          <div className="mt-6 grid grid-cols-1 gap-3 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3.5 sm:grid-cols-2 lg:grid-cols-12">
            <div className="min-w-0 sm:col-span-2 lg:col-span-6">
              <label
                htmlFor="online-course-search"
                className="mb-1 block text-xs font-semibold text-[#5B6472]"
              >
                Course name
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#5B6472]"
                  size={16}
                  aria-hidden="true"
                />
                <input
                  id="online-course-search"
                  type="search"
                  placeholder="Search AutoCAD, GIS, ETABS..."
                  className="min-h-[44px] w-full min-w-0 rounded-lg border border-[#DCE3ED] bg-white pl-9 pr-3 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9] sm:text-sm"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
            </div>

            <div className="min-w-0 lg:col-span-3">
              <label
                htmlFor="online-course-category"
                className="mb-1 block text-xs font-semibold text-[#5B6472]"
              >
                Category
              </label>
              <select
                id="online-course-category"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="min-h-[44px] w-full min-w-0 max-w-full rounded-lg border border-[#DCE3ED] bg-white px-3 text-base text-[#111827] focus:border-[#2563C9] sm:text-sm"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0 lg:col-span-3">
              <label
                htmlFor="online-course-sort"
                className="mb-1 block text-xs font-semibold text-[#5B6472]"
              >
                Order
              </label>
              <select
                id="online-course-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="min-h-[44px] w-full min-w-0 max-w-full rounded-lg border border-[#DCE3ED] bg-white px-3 text-base text-[#111827] focus:border-[#2563C9] sm:text-sm"
              >
                <option value="earliest">Earliest start date</option>
                <option value="price_low">Fee: Low to high</option>
                <option value="price_high">Fee: High to low</option>
              </select>
            </div>
          </div>

          {!loading && !error && (
            <p className="mt-3 text-xs font-medium text-[#5B6472]">
              Showing <strong className="gh-num text-[#111827]">{filteredAndSortedCourses.length}</strong>{" "}
              {filteredAndSortedCourses.length === 1 ? "course" : "courses"}
              {selectedCategory !== "All" ? ` in ${selectedCategory}` : ""}
              {debouncedSearch ? ` matching "${debouncedSearch}"` : ""}
            </p>
          )}
        </div>
      </header>

      {/* Catalogue Grid */}
      <section aria-label="Live online course list" className="gh-container-public py-8 pb-20 sm:py-10">
        {loading ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <CourseSkeleton key={i} />
            ))}
          </div>
        ) : error ? (
          <div
            role="alert"
            className="mx-auto flex max-w-lg flex-col items-center rounded-xl border border-[#FECACA] bg-white px-6 py-12 text-center"
          >
            <AlertCircle className="mb-3 text-[#B91C1C]" size={36} aria-hidden="true" />
            <h2 className="text-lg font-bold text-[#111827]">Courses could not load</h2>
            <p className="mt-1.5 text-sm text-[#5B6472]">{error}</p>
            <button
              type="button"
              onClick={fetchCourses}
              className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#12326B] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0C2350]"
            >
              <RefreshCcw size={15} aria-hidden="true" />
              Retry
            </button>
          </div>
        ) : filteredAndSortedCourses.length > 0 ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
            {filteredAndSortedCourses.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
        ) : (
          <EmptyState
            onClear={() => {
              setSearchTerm("");
              setSelectedCategory("All");
            }}
          />
        )}
      </section>
    </div>
  );
}

const CountdownTimer = React.memo(({ startDatetime }: { startDatetime: string }) => {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const rafId = requestAnimationFrame(() => setNow(Date.now()));
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => {
      cancelAnimationFrame(rafId);
      clearInterval(timer);
    };
  }, []);

  if (now === null) {
    return (
      <span className="gh-num text-xs font-semibold text-[#5B6472]">
        Upcoming batch
      </span>
    );
  }

  const diff = new Date(startDatetime).getTime() - now;

  if (diff <= 0) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-[#BBF7D0] bg-[#DCFCE7] px-2 py-0.5 text-xs font-semibold text-[#166534]">
        Enrollment open
      </span>
    );
  }

  const d = Math.floor(diff / 864e5);
  const h = Math.floor((diff / 36e5) % 24);
  const m = Math.floor((diff / 6e4) % 60);

  return (
    <span className="gh-num text-xs font-semibold text-[#5B6472]">
      Starts in {d}d {String(h).padStart(2, "0")}h {String(m).padStart(2, "0")}m
    </span>
  );
});
CountdownTimer.displayName = "CountdownTimer";

export function getEffectivePayableFee(course: Pick<Course, "fee">): number {
  const fee = Number(course?.fee);
  return Number.isFinite(fee) && fee >= 0 ? fee : 0;
}

export function getOriginalStandardFee(fee: number, discount?: number | null): number {
  const effectiveFee = Number.isFinite(Number(fee)) && Number(fee) >= 0 ? Number(fee) : 0;
  const pct = Number(discount);
  if (!Number.isFinite(pct) || pct <= 0 || pct >= 100) return effectiveFee;
  return Math.round(effectiveFee / (1 - pct / 100));
}

export function sortLiveCourses(courses: Course[], sortBy: string): Course[] {
  return [...courses].sort((a, b) => {
    if (sortBy === "price_low" || sortBy === "price_high") {
      const priceA = getEffectivePayableFee(a);
      const priceB = getEffectivePayableFee(b);
      if (priceA !== priceB) {
        return sortBy === "price_low" ? priceA - priceB : priceB - priceA;
      }
      return (a.title || "").localeCompare(b.title || "");
    }
    const timeA = a.start_datetime ? new Date(a.start_datetime).getTime() : NaN;
    const timeB = b.start_datetime ? new Date(b.start_datetime).getTime() : NaN;
    return (Number.isNaN(timeA) ? Infinity : timeA) - (Number.isNaN(timeB) ? Infinity : timeB);
  });
}

const CourseCard = React.memo(({ course }: { course: Course }) => {
  const outcomeBullets = useMemo(
    () => (course ? extractOutcomeBullets(course) : []),
    [course]
  );
  const nepaliStartDate = useMemo(
    () => (course ? getBikramSambatDate(course.start_datetime) : null),
    [course]
  );

  if (!course) return null;

  const offerFee = getEffectivePayableFee(course);
  const discountPercent =
    typeof course.discount === "number" && Number.isFinite(course.discount) && course.discount > 0 && course.discount < 100
      ? course.discount
      : 0;
  const fullFee = getOriginalStandardFee(offerFee, course.discount);

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#DCE3ED] bg-white shadow-[0_1px_2px_rgba(18,50,107,0.05)] transition-colors hover:border-[#2563C9]/55">
      {/* 16:9 Media */}
      <Link
        href={`/onlinecourse/${course.course_code}`}
        className="relative block aspect-[16/9] w-full overflow-hidden border-b border-[#DCE3ED] bg-[#F7F9FC]"
      >
        {course.cover_pic ? (
          <Image
            src={course.cover_pic}
            alt={course.title || "Course cover"}
            fill
            quality={75}
            unoptimized={shouldBypassVercelOptimizer(course.cover_pic)}
            sizes="(max-width: 639px) 384px, 320px"
            className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <CourseIllustration title={course.title} courseCode={course.course_code} />
        )}

        <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-1.5">
          <span className="rounded-md bg-[#12326B] px-2.5 py-1 text-[11px] font-semibold text-white">
            Live Online
          </span>
          {course.category && (
            <span className="rounded-md border border-[#DCE3ED] bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#111827]">
              {course.category}
            </span>
          )}
        </div>
      </Link>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span
            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
              DIFFICULTY_STYLES[course.difficulty_level] ||
              "border-[#DCE3ED] bg-[#F7F9FC] text-[#5B6472]"
            }`}
          >
            {course.difficulty_level || "General"}
          </span>

          {course.syllabus_url && (
            <a
              href={course.syllabus_url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`View syllabus for ${course.title} (opens in new tab)`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563C9] hover:underline"
            >
              <FileText size={13} aria-hidden="true" />
              Syllabus
            </a>
          )}
        </div>

        <h2 className="line-clamp-3 text-lg font-bold leading-snug text-[#111827]">
          <Link
            href={`/onlinecourse/${course.course_code}`}
            className="hover:text-[#12326B] hover:underline"
          >
            {course.title || "Untitled Course"}
          </Link>
        </h2>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-[#5B6472]">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="text-[#12326B]" size={14} aria-hidden="true" />
            {course.duration || "TBA"}
          </span>
          {course.timing && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate">{course.timing}</span>
            </>
          )}
        </div>

        {outcomeBullets.length > 0 && (
          <ul className="mt-4 flex flex-col gap-1.5">
            {outcomeBullets.map((bullet, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 text-xs leading-relaxed text-[#5B6472]"
              >
                <CheckCircle2
                  size={14}
                  className="mt-0.5 shrink-0 text-[#166534]"
                  aria-hidden="true"
                />
                <span className="line-clamp-2" title={bullet}>
                  {bullet}
                </span>
              </li>
            ))}
          </ul>
        )}

        {/* Schedule Block — Leads with absolute BS date before relative countdown */}
        <div className="mt-4 rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] px-3.5 py-2.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-[#111827]">
            <Calendar size={13} className="shrink-0 text-[#12326B]" aria-hidden="true" />
            <span>Starts: {nepaliStartDate} (BS)</span>
          </p>
          {course.start_datetime && (
            <div className="mt-1">
              <CountdownTimer startDatetime={course.start_datetime} />
            </div>
          )}
        </div>

        {/* Footer: Fee + Actions */}
        <div className="mt-auto pt-4">
          <div className="mb-3.5 flex items-end justify-between gap-3 border-t border-[#DCE3ED] pt-3.5">
            <div>
              <span className="block text-xs font-medium text-[#5B6472]">Course fee</span>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                <span className="gh-num text-xl font-extrabold text-[#111827]">
                  {formatCurrency(offerFee)}
                </span>
                {discountPercent > 0 && (
                  <span className="gh-num text-xs font-medium text-[#5B6472] line-through">
                    {formatCurrency(fullFee)}
                  </span>
                )}
              </div>
            </div>
            {discountPercent > 0 && (
              <span className="rounded-md border border-[#FED7AA] bg-[#FFF7ED] px-2 py-0.5 text-xs font-semibold text-[#B44209]">
                {discountPercent}% off
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={`/onlinecourse/${course.course_code}`}
              aria-label={`View details for ${course.title}`}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-[#DCE3ED] bg-white px-3 text-sm font-semibold text-[#12326B] transition-colors hover:bg-[#EEF4FD]"
            >
              Details
            </Link>
            <Link
              href={`/onlinecourse/${course.course_code}/enroll`}
              aria-label={`Enroll in ${course.title}`}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#12326B] px-3 text-sm font-semibold text-white transition-colors hover:bg-[#0C2350]"
            >
              Enroll now <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
});

CourseCard.displayName = "CourseCard";

function CourseSkeleton() {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-[#DCE3ED] bg-white">
      <div className="aspect-[16/9] w-full animate-pulse bg-[#E6ECF5]" />
      <div className="flex flex-1 flex-col p-5">
        <div className="mb-3 h-5 w-24 animate-pulse rounded bg-[#E6ECF5]" />
        <div className="mb-2 h-6 w-4/5 animate-pulse rounded bg-[#DCE3ED]" />
        <div className="mb-4 h-4 w-1/2 animate-pulse rounded bg-[#E6ECF5]" />
        <div className="mb-4 space-y-2">
          <div className="h-3.5 w-full animate-pulse rounded bg-[#EEF4FD]" />
          <div className="h-3.5 w-5/6 animate-pulse rounded bg-[#EEF4FD]" />
        </div>
        <div className="mb-4 h-16 w-full animate-pulse rounded-lg bg-[#F7F9FC]" />
        <div className="mt-auto border-t border-[#DCE3ED] pt-4">
          <div className="mb-3 h-7 w-1/3 animate-pulse rounded bg-[#DCE3ED]" />
          <div className="h-11 w-full animate-pulse rounded-lg bg-[#E6ECF5]" />
        </div>
      </div>
    </div>
  );
}

function EmptyState({ onClear }: { onClear: () => void }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center rounded-xl border border-dashed border-[#DCE3ED] bg-white px-6 py-12 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] text-[#12326B]">
        <BookOpen size={22} aria-hidden="true" />
      </div>
      <h2 className="text-lg font-bold text-[#111827]">No matching courses</h2>
      <p className="mt-1.5 text-sm leading-relaxed text-[#5B6472]">
        Try a different course name or clear your current category filter to browse all open
        batches.
      </p>
      <button
        type="button"
        onClick={onClear}
        className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#12326B] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0C2350]"
      >
        Clear filters
      </button>
    </div>
  );
}
