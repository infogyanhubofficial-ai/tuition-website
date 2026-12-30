"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Search,
  MapPin,
  ExternalLink,
  PlayCircle,
  Star,
  Calendar,
  Clock,
  Layers,
  User,
  ArrowRight,
  ChevronRight,
} from "lucide-react";
import type { PhysicalClass } from "@/types/physical-class";
import EmptyState from "@/components/offline-classes/EmptyState";
import CountdownBanner from "@/components/offline-classes/CountdownBanner";
import { CourseIllustration } from "@/components/ui/CourseIllustration";
import { Modal } from "@/components/ui/learning-ui";
import NepaliDate from "nepali-date-converter";
import { createClient } from "@/lib/supabase/client";

type SortOption = "soonest" | "price-asc" | "price-desc";

const SORT_LABELS: Record<SortOption, string> = {
  soonest: "Starting soonest",
  "price-asc": "Fee: Low to high",
  "price-desc": "Fee: High to low",
};

function formatBsDateShort(dateStr: string | null): string | null {
  if (!dateStr) return null;
  try {
    const bs = new NepaliDate(new Date(dateStr));
    return bs.format("DD MMMM YYYY", "np");
  } catch {
    return null;
  }
}

function formatDateShort(dateStr: string | null): string {
  if (!dateStr) return "TBA";
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "TBA";
  return date.toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kathmandu",
  });
}

function formatNPR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return "—";
  return `NPR ${amount.toLocaleString("en-NP")}`;
}

function discountPercent(full: number, discounted: number | null | undefined): number | null {
  if (!discounted || discounted >= full || full <= 0) return null;
  return Math.round(((full - discounted) / full) * 100);
}

function getYouTubeVideoId(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.hostname === "youtu.be") {
      return parsedUrl.pathname.slice(1).split("/")[0] || null;
    }
    if (
      parsedUrl.hostname.includes("youtube.com") ||
      parsedUrl.hostname.includes("youtube-nocookie.com")
    ) {
      const queryId = parsedUrl.searchParams.get("v");
      if (queryId) return queryId;
      const pathParts = parsedUrl.pathname.split("/").filter(Boolean);
      const embedIndex = pathParts.indexOf("embed");
      if (embedIndex !== -1 && pathParts[embedIndex + 1]) return pathParts[embedIndex + 1];
      const shortIndex = pathParts.indexOf("shorts");
      if (shortIndex !== -1 && pathParts[shortIndex + 1]) return pathParts[shortIndex + 1];
    }
    return null;
  } catch {
    return null;
  }
}

function getYouTubeEmbedUrl(url: string | null): string | null {
  const id = getYouTubeVideoId(url);
  return id ? `https://www.youtube.com/embed/${id}?autoplay=0&rel=0` : null;
}

const MAPS_URL =
  "https://www.google.com/maps/place/Gyan+Hub+Pvt.+Ltd/@27.6920528,85.3336796,17z/data=!3m1!4b1!4m6!3m5!1s0x39eb1990925a6f83:0xaec6838aa0bdb23d!8m2!3d27.6920528!4d85.3362545!16s%2Fg%2F11nqx_l7r9?entry=ttu";
const PARKING_VIDEO_URL = "https://youtu.be/KVTGqQwRCGY";
const TESTIMONIAL_VIDEO_URL = "https://youtu.be/PwdQvIij--A";

const GLIMPSE_PHOTOS = [
  {
    url: "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/Certificate_Distribution_First_Batch.webp",
    caption: "E-bidding Course Certificate Distribution - Batch 01",
  },
  {
    url: "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/Happy_Faces_With_GyanHub.webp",
    caption: "Happy Faces with GyanHub",
  },
  {
    url: "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/E-Certificate.webp",
    caption: "e-Certificates of GyanHub",
  },
  {
    url: "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/Batch_3_Teaching.webp",
    caption: "Physical Classroom Session",
  },
  {
    url: "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/Batch_2_teaching.webp",
    caption: "E-bidding - Batch 02",
  },
  {
    url: "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/Batch_3_Orientation.webp",
    caption: "Orientation Day",
  },
  {
    url: "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/Certificate_Distribution_Shrawan_batch.webp",
    caption: "Individual Certificate Distribution",
  },
];

function LazyLocationMap() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || visible) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <div
      ref={containerRef}
      className="flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl border border-[#DCE3ED] bg-[#E6ECF5]"
    >
      {visible ? (
        <iframe
          src="https://www.google.com/maps/embed?pb=!1m14!1m8!1m3!1d14130.826620579247!2d85.3362545!3d27.6920528!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x39eb1990925a6f83%3A0xaec6838aa0bdb23d!2sGyan%20Hub%20Pvt.%20Ltd!5e0!3m2!1sen!2snp!4v1700000000000!5m2!1sen!2snp"
          width="100%"
          height="100%"
          style={{ border: 0 }}
          allowFullScreen={false}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
          title="GyanHub New Baneshwor Location Map"
        />
      ) : (
        <button
          type="button"
          onClick={() => setVisible(true)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#DCE3ED] bg-white px-4 py-2 text-sm font-semibold text-[#12326B] hover:bg-[#EEF4FD]"
        >
          <MapPin size={16} aria-hidden="true" />
          Load interactive map
        </button>
      )}
    </div>
  );
}

function CourseCard({ cls }: { cls: PhysicalClass }) {
  const fullPrice = cls.price;
  const finalPrice = cls.discount_price ?? cls.price;
  const percentage = discountPercent(fullPrice, cls.discount_price);

  // Only render capacity counts when max_seats is actually stored in DB
  const hasSeatLimit = typeof cls.max_seats === "number" && cls.max_seats > 0;
  const seatsLeft = hasSeatLimit ? Math.max(cls.max_seats! - (cls.enrolled_count ?? 0), 0) : null;
  const isFull = seatsLeft !== null && seatsLeft <= 0;
  const bsDate = formatBsDateShort(cls.start_date);

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#DCE3ED] bg-white shadow-[0_1px_2px_rgba(18,50,107,0.05)] transition-colors hover:border-[#2563C9]/55">
      {/* 16:9 Media Cover — zero external picsum placeholders */}
      <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-[#DCE3ED] bg-[#F7F9FC]">
        {cls.course_image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={cls.course_image_url}
            alt={cls.title}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            loading="lazy"
          />
        ) : (
          <CourseIllustration title={cls.title} courseCode={cls.course_code} />
        )}

        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          <span className="rounded-md bg-[#12326B] px-2.5 py-1 font-mono text-[11px] font-semibold text-white">
            {cls.course_code ?? "Physical"}
          </span>
          {isFull ? (
            <span className="rounded-md bg-[#111827] px-2.5 py-1 text-[11px] font-semibold text-white">
              Batch full
            </span>
          ) : (
            <span className="rounded-md border border-[#BBF7D0] bg-[#DCFCE7] px-2.5 py-1 text-[11px] font-semibold text-[#166534]">
              Open
            </span>
          )}
        </div>

        {percentage !== null && (
          <span className="absolute right-3 top-3 rounded-md bg-[#B44209] px-2 py-1 text-[11px] font-bold text-white">
            Save {percentage}%
          </span>
        )}
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col p-5">
        <h3 className="line-clamp-3 text-lg font-bold leading-snug text-[#111827] group-hover:text-[#12326B]">
          {cls.title}
        </h3>

        {/* Schedule Metadata */}
        <dl className="mt-4 grid grid-cols-2 gap-2.5">
          <div className="rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-2">
            <dt className="flex items-center gap-1 text-[11px] font-semibold text-[#5B6472]">
              <Calendar size={12} className="text-[#12326B]" aria-hidden="true" /> Starts
            </dt>
            <dd className="mt-0.5 text-xs font-bold text-[#111827]">
              {formatDateShort(cls.start_date)}
            </dd>
            {bsDate && (
              <dd lang="ne" className="gh-ne mt-0.5 text-[11px] text-[#5B6472]">
                {bsDate}
              </dd>
            )}
          </div>

          <div className="rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-2">
            <dt className="flex items-center gap-1 text-[11px] font-semibold text-[#5B6472]">
              <Clock size={12} className="text-[#12326B]" aria-hidden="true" /> Timing
            </dt>
            <dd className="mt-0.5 text-xs font-bold text-[#111827]">{cls.timing || "TBA"}</dd>
            {cls.duration_weeks ? (
              <dd className="mt-0.5 flex items-center gap-1 text-[11px] text-[#5B6472]">
                <Layers size={11} aria-hidden="true" /> {cls.duration_weeks} weeks
              </dd>
            ) : null}
          </div>
        </dl>

        {/* Instructor */}
        <div className="mt-3.5 flex items-center gap-3 rounded-lg bg-[#F7F9FC] px-3 py-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#12326B] text-white">
            {cls.instructor_image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={cls.instructor_image_url}
                alt={cls.instructor_name ?? "Instructor"}
                className="h-full w-full object-cover"
              />
            ) : (
              <User size={15} aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-[#5B6472]">Instructor</p>
            <p className="truncate text-xs font-bold text-[#111827]">
              {cls.instructor_name || "GyanHub Faculty"}
            </p>
          </div>
        </div>

        {/* Footer: Fee + Action */}
        <div className="mt-auto pt-4">
          {seatsLeft !== null && (
            <p className="gh-num mb-2 text-xs font-semibold text-[#166534]">
              {isFull
                ? "Current seats filled — waitlist open"
                : `${seatsLeft} of ${cls.max_seats} seats available`}
            </p>
          )}

          <div className="flex items-end justify-between gap-3 border-t border-[#DCE3ED] pt-3.5">
            <div>
              <p className="text-xs font-medium text-[#5B6472]">Course fee</p>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                <span className="gh-num text-xl font-extrabold text-[#111827]">
                  {formatNPR(finalPrice)}
                </span>
                {cls.discount_price !== null &&
                  cls.discount_price !== undefined &&
                  cls.discount_price < fullPrice && (
                    <span className="gh-num text-xs text-[#5B6472] line-through">
                      {formatNPR(fullPrice)}
                    </span>
                  )}
              </div>
            </div>

            <span className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg bg-[#12326B] px-4 text-xs font-semibold text-white transition-colors group-hover:bg-[#0C2350]">
              Course details <ArrowRight size={14} aria-hidden="true" />
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}

export type DbReview = {
  id: string;
  name: string | null;
  overall_rating: number | null;
  testimonial: string | null;
  course_name?: string | null;
};

type ReviewQueryRow = {
  id: string;
  name: string | null;
  overall_rating: number | null;
  testimonial: string | null;
  syllabi_v2:
    | { name: string | null }
    | { name: string | null }[]
    | null;
};

function processReviews(data: ReviewQueryRow[]): DbReview[] {
  const byRating = data.reduce((acc, review) => {
    const rating = review.overall_rating ?? 0;
    if (!acc[rating]) acc[rating] = [];
    const syllabus = review.syllabi_v2;
    const courseTitle = Array.isArray(syllabus) ? syllabus[0]?.name ?? null : syllabus?.name ?? null;
    acc[rating].push({
      id: review.id,
      name: review.name,
      overall_rating: review.overall_rating,
      testimonial: review.testimonial,
      course_name: courseTitle,
    });
    return acc;
  }, {} as Record<number, DbReview[]>);

  const sortedRatings = Object.keys(byRating)
    .map(Number)
    .sort((a, b) => b - a);
  const finalReviews: DbReview[] = [];
  for (const rating of sortedRatings) {
    finalReviews.push(...byRating[rating]);
  }
  return finalReviews.slice(0, 12);
}

function TestimonialVideoCard({
  url,
  onClick,
}: {
  url: string;
  onClick: (title: string) => void;
}) {
  const [meta, setMeta] = useState<{ title: string; thumbnail: string } | null>(null);
  const videoId = useMemo(() => getYouTubeVideoId(url), [url]);

  useEffect(() => {
    if (!url) return;
    let mounted = true;
    fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!mounted) return;
        setMeta({
          title: data?.title || "Student Classroom Experience",
          thumbnail:
            data?.thumbnail_url ||
            (videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : ""),
        });
      })
      .catch(() => {
        if (mounted && videoId) {
          setMeta({
            title: "Student Classroom Experience",
            thumbnail: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
          });
        }
      });
    return () => {
      mounted = false;
    };
  }, [url, videoId]);

  const displayTitle = meta?.title || "Student Classroom Experience";
  const displayThumb =
    meta?.thumbnail || (videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : "");

  return (
    <button
      type="button"
      onClick={() => onClick(displayTitle)}
      className="group relative block aspect-video w-full overflow-hidden rounded-xl border border-[#DCE3ED] bg-[#0D2350] text-left"
    >
      {displayThumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={displayThumb}
          alt={displayTitle}
          className="h-full w-full object-cover opacity-80 transition-opacity group-hover:opacity-65"
          loading="lazy"
        />
      ) : null}
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#12326B]/90 text-white shadow-lg transition-transform group-hover:scale-105">
          <PlayCircle size={36} aria-hidden="true" />
        </span>
      </div>
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0D2350]/95 via-[#0D2350]/60 to-transparent p-5 pt-14">
        <p className="line-clamp-2 text-base font-bold text-white">{displayTitle}</p>
        <p className="mt-0.5 text-xs font-semibold text-white/80">Watch video</p>
      </div>
    </button>
  );
}

function enrollHref(cls: PhysicalClass): string {
  const identifier = cls.course_code || cls.id;
  return `/offline-class/${encodeURIComponent(identifier)}`;
}

export default function OfflineClassesPage() {
  const [classes, setClasses] = useState<PhysicalClass[]>([]);
  const [reviews, setReviews] = useState<DbReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("soonest");
  const [activeVideo, setActiveVideo] = useState<{ url: string; title: string } | null>(null);

  const supabase = useMemo(() => createClient(), []);

  const fetchClassesAndReviews = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const classesResponse = await fetch("/api/physicalcourses");
      if (!classesResponse.ok) {
        const errorData = await classesResponse.json().catch(() => null);
        throw new Error(
          errorData?.error || `Classes request failed with status ${classesResponse.status}`
        );
      }
      const classesData = await classesResponse.json();
      if (!Array.isArray(classesData)) {
        throw new Error("Physical courses API did not return an array.");
      }
      setClasses(classesData);

      const { data: reviewsData, error: reviewsError } = await supabase
        .from("reviews")
        .select(
          `
          id,
          name,
          overall_rating,
          testimonial,
          syllabi_v2 (
            name
          )
        `
        )
        .not("testimonial", "is", null)
        .not("name", "is", null)
        .eq("status", "approved")
        .order("overall_rating", { ascending: false });

      if (reviewsError) {
        setReviews([]);
      } else if (reviewsData) {
        setReviews(processReviews(reviewsData as unknown as ReviewQueryRow[]));
      } else {
        setReviews([]);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load physical classroom schedules."
      );
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void fetchClassesAndReviews();
  }, [fetchClassesAndReviews]);

  const activeCount = useMemo(
    () => classes.filter((course) => course.is_active).length,
    [classes]
  );

  const nextUpcoming = useMemo(() => {
    const now = new Date();
    const upcoming = classes
      .filter((course) => course.is_active && new Date(course.start_date) > now)
      .sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime());
    return upcoming[0] ?? null;
  }, [classes]);

  const visibleClasses = useMemo(() => {
    let list = [...classes];
    const normalizedQuery = query.trim().toLowerCase();
    if (normalizedQuery) {
      list = list.filter(
        (course) =>
          course.title.toLowerCase().includes(normalizedQuery) ||
          Boolean(course.course_code?.toLowerCase().includes(normalizedQuery)) ||
          Boolean(course.instructor_name?.toLowerCase().includes(normalizedQuery))
      );
    }

    const effectivePrice = (course: PhysicalClass) => course.discount_price ?? course.price;
    switch (sortBy) {
      case "price-asc":
        list.sort((a, b) => effectivePrice(a) - effectivePrice(b));
        break;
      case "price-desc":
        list.sort((a, b) => effectivePrice(b) - effectivePrice(a));
        break;
      case "soonest":
      default:
        list.sort(
          (a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime()
        );
        break;
    }
    return list;
  }, [classes, query, sortBy]);

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#111827]">
      <CountdownBanner nextClass={nextUpcoming} />

      {/* ============================================================
          1. NAVY HERO — Clear Location, Clean Devanagari Typography
         ============================================================ */}
      <header className="border-b border-[#DCE3ED] bg-[#12326B] text-white">
        <div className="gh-container-public py-8 sm:py-12">
          <nav
            aria-label="Breadcrumb"
            className="mb-4 flex items-center gap-1.5 text-xs font-semibold text-white/75"
          >
            <Link href="/" className="hover:text-white hover:underline">
              Home
            </Link>
            <ChevronRight size={14} aria-hidden="true" />
            <span aria-current="page" className="text-white">
              Physical Classes
            </span>
          </nav>

          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/90">
            <MapPin size={14} className="shrink-0 text-[#F26B1D]" aria-hidden="true" />
            <span>Near Eyeplex Mall, New Baneshwor, Kathmandu</span>
          </p>

          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            Physical classroom courses
          </h1>

          <p lang="ne" className="gh-ne mt-3 max-w-2xl text-base text-white/90 sm:text-lg">
            प्रत्यक्ष कक्षाकोठामा विज्ञ प्रशिक्षकहरूसँग सिक्नुहोस्। नयाँ बानेश्वर केन्द्रमा सञ्चालन हुने आगामी ब्याचहरूको तालिका र शुल्क तल हेर्नुहोस्।
          </p>

          {/* Truthful batch status pill — fixes 0-open contradiction */}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white">
              {loading
                ? "Checking open batches…"
                : activeCount > 0
                ? `${activeCount} open classroom ${activeCount === 1 ? "batch" : "batches"}`
                : "No open batches currently listed"}
            </span>
            {nextUpcoming && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white/90">
                <Calendar size={13} className="text-[#F26B1D]" aria-hidden="true" />
                Next start: {formatDateShort(nextUpcoming.start_date)}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* ============================================================
          2. SEARCH & OPEN BATCHES FIRST (Moved above past-batch gallery)
         ============================================================ */}
      <section aria-label="Physical classroom schedule" className="gh-container-public py-8 sm:py-10">
        {/* Labelled Filter Bar */}
        <div className="mb-6 grid grid-cols-1 gap-3 rounded-xl border border-[#DCE3ED] bg-white p-4 sm:grid-cols-12 sm:items-end">
          <div className="min-w-0 sm:col-span-6 lg:col-span-7">
            <label
              htmlFor="physical-batch-search"
              className="mb-1 block text-xs font-semibold text-[#5B6472]"
            >
              Search batches
            </label>
            <div className="relative">
              <Search
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#5B6472]"
              />
              <input
                id="physical-batch-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search by course title, code, or instructor..."
                className="min-h-[44px] w-full min-w-0 rounded-lg border border-[#DCE3ED] bg-white pl-9 pr-3 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9] sm:text-sm"
              />
            </div>
          </div>

          <div className="min-w-0 sm:col-span-4 lg:col-span-3">
            <label
              htmlFor="physical-batch-sort"
              className="mb-1 block text-xs font-semibold text-[#5B6472]"
            >
              Start order
            </label>
            <select
              id="physical-batch-sort"
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as SortOption)}
              className="min-h-[44px] w-full min-w-0 max-w-full rounded-lg border border-[#DCE3ED] bg-white px-3 text-base text-[#111827] focus:border-[#2563C9] sm:text-sm"
            >
              {(Object.keys(SORT_LABELS) as SortOption[]).map((option) => (
                <option key={option} value={option}>
                  {SORT_LABELS[option]}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-2 sm:text-right">
            <p className="gh-num text-xs font-semibold text-[#5B6472] sm:pb-3">
              {visibleClasses.length} {visibleClasses.length === 1 ? "batch" : "batches"} shown
            </p>
          </div>
        </div>

        {/* Batch Cards Grid */}
        {loading ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((index) => (
              <div
                key={index}
                className="h-[380px] animate-pulse rounded-xl border border-[#DCE3ED] bg-white"
              />
            ))}
          </div>
        ) : error ? (
          <div
            role="alert"
            className="mx-auto max-w-md rounded-xl border border-[#FECACA] bg-white px-6 py-10 text-center"
          >
            <h2 className="text-base font-bold text-[#111827]">
              Physical schedules could not load
            </h2>
            <p className="mt-1.5 text-sm text-[#5B6472]">{error}</p>
            <button
              type="button"
              onClick={() => void fetchClassesAndReviews()}
              className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#12326B] px-5 text-sm font-semibold text-white hover:bg-[#0C2350]"
            >
              Retry
            </button>
          </div>
        ) : visibleClasses.length === 0 ? (
          <div className="space-y-4 text-center">
            <EmptyState
              onRefresh={() => void fetchClassesAndReviews()}
              query={query.trim() || undefined}
            />
            <p className="text-sm text-[#5B6472]">
              Need the next intake date?{" "}
              <a
                href="https://wa.me/9779763695665"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#2563C9] hover:underline"
              >
                Message Baneshwor admissions on WhatsApp
              </a>
              .
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {visibleClasses.map((course) => (
              <Link
                key={course.id}
                href={enrollHref(course)}
                aria-label={`View physical batch details for ${course.title}`}
                className="flex h-full flex-col rounded-xl"
              >
                <CourseCard cls={course} />
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* ============================================================
          3. PAST BATCHES GALLERY (Static keyboard-scrollable grid/strip)
         ============================================================ */}
      <section className="border-y border-[#DCE3ED] bg-white py-12">
        <div className="gh-container-public">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="gh-eyebrow">Classroom Photos</p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#111827]">
                Past batches in action
              </h2>
            </div>
            <p className="text-xs font-medium text-[#5B6472]">
              {GLIMPSE_PHOTOS.length} classroom photos · scroll horizontally to view all
            </p>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Past classroom batch photos"
            className="gh-table-region flex gap-4 pb-2"
          >
            {GLIMPSE_PHOTOS.map((photo) => (
              <figure
                key={photo.url}
                className="w-72 shrink-0 overflow-hidden rounded-xl border border-[#DCE3ED] bg-[#F7F9FC]"
              >
                <div className="aspect-[16/10] w-full overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.url}
                    alt={photo.caption}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                </div>
                <figcaption className="px-3.5 py-2.5 text-xs font-semibold text-[#111827]">
                  {photo.caption}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* ============================================================
          4. FINDING OUR CENTRE
         ============================================================ */}
      <section className="border-b border-[#DCE3ED] bg-[#F7F9FC] py-12">
        <div className="gh-container-public">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <p className="gh-eyebrow">Kathmandu Location</p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#111827]">
                Finding our New Baneshwor center
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#5B6472] sm:text-base">
                Located near Eyeplex Mall in New Baneshwor, Kathmandu. Accessible by public transit
                with dedicated nearby two-wheeler parking.
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                <a
                  href={MAPS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#12326B] px-5 text-sm font-semibold text-white hover:bg-[#0C2350]"
                >
                  <MapPin size={16} aria-hidden="true" />
                  Open in Google Maps
                  <ExternalLink size={14} aria-hidden="true" />
                </a>

                <button
                  type="button"
                  onClick={() =>
                    setActiveVideo({ url: PARKING_VIDEO_URL, title: "Baneshwor Parking Guide" })
                  }
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#DCE3ED] bg-white px-5 text-sm font-semibold text-[#111827] hover:border-[#2563C9] hover:text-[#12326B]"
                >
                  <PlayCircle size={16} aria-hidden="true" />
                  Watch parking guide
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <LazyLocationMap />
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          5. PAST STUDENT EXPERIENCES
         ============================================================ */}
      <section className="bg-white py-12 sm:py-16">
        <div className="gh-container-public">
          <div className="mb-8 max-w-2xl">
            <p className="gh-eyebrow">Verified Learner Feedback</p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#111827]">
              Hear from past students
            </h2>
            <p className="mt-1.5 text-sm text-[#5B6472]">
              Experiences shared by graduates of GyanHub classroom and technical batches.
            </p>
          </div>

          <div className="mx-auto mb-8 max-w-3xl">
            <TestimonialVideoCard
              url={TESTIMONIAL_VIDEO_URL}
              onClick={(title) => setActiveVideo({ url: TESTIMONIAL_VIDEO_URL, title })}
            />
          </div>

          {reviews.length > 0 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {reviews.slice(0, 6).map((review) => {
                const rating = Math.min(Math.max(review.overall_rating ?? 5, 1), 5);
                return (
                  <article
                    key={review.id}
                    className="flex flex-col rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-5"
                  >
                    <div
                      role="img"
                      className="mb-3 flex gap-0.5 text-[#F26B1D]"
                      aria-label={`${rating} out of 5 stars`}
                    >
                      {Array.from({ length: rating }).map((_, i) => (
                        <Star key={i} size={14} fill="currentColor" aria-hidden="true" />
                      ))}
                    </div>
                    <p className="flex-1 text-sm leading-relaxed text-[#111827]">
                      &ldquo;{review.testimonial || "Great learning experience."}&rdquo;
                    </p>
                    <p className="mt-4 border-t border-[#DCE3ED] pt-3 text-xs font-semibold text-[#12326B]">
                      {review.name || "Student"}
                      {review.course_name ? (
                        <span className="font-normal text-[#5B6472]">
                          {" "}
                          · {review.course_name}
                        </span>
                      ) : null}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Native <dialog> Video Modal */}
      <Modal
        open={Boolean(activeVideo)}
        onClose={() => setActiveVideo(null)}
        title={activeVideo?.title || "Video"}
        size="lg"
      >
        {activeVideo && getYouTubeEmbedUrl(activeVideo.url) && (
          <div className="aspect-video w-full overflow-hidden rounded-xl bg-black">
            <iframe
              src={getYouTubeEmbedUrl(activeVideo.url)!}
              title={activeVideo.title}
              className="h-full w-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
