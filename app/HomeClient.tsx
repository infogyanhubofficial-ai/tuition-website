"use client";

import type { publicHome } from "@/lib/public-home";
import React, { useEffect, useMemo, useState, useRef, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { shouldBypassVercelOptimizer } from "@/lib/image-delivery";
import { useRouter } from "next/navigation";
import {
  Search,
  Clock,
  ArrowRight,
  Play,
  Users,
  GraduationCap,
  X,
  MonitorPlay,
  ShieldCheck,
  BadgeCheck,
  MapPin,
  CheckCircle2,
  Award,
  Layers,
  PlayCircle,
  Package,
  Calendar,
  Briefcase,
  ChevronRight,
  Navigation,
  XCircle,
  ArrowLeft,
  MessageSquare,
  HelpCircle,
} from "lucide-react";
import { Modal } from "@/components/ui/learning-ui";
import { CourseIllustration } from "@/components/ui/CourseIllustration";

interface CoursePromo {
  id: number | string;
  title: string;
  fee: number;
  discount: number;
  original_fee: number;
  cover_pic?: string;
  duration?: string;
  active_batch_no?: number | null;
  course_code?: string | null;
  start_date?: string | null;
  timing?: string | null;
}

interface RecordingCourse {
  id: string;
  course_name: string;
  category: string | null;
  difficulty_level: string | null;
  description: string | null;
  course_hours: string;
  standard_fee: number | string;
  discount: number | null;
  cover_pic_url: string | null;
  is_active: boolean | null;
  created_at?: string;
  rating?: number | null;
  enrolled_students?: number | null;
  learning_outcomes?: unknown;
}

type PhysicalClassStatus = "upcoming" | "ongoing" | "completed" | "cancelled";

interface PhysicalClass {
  id: string;
  title: string;
  course_code: string | null;
  course_image_url: string | null;
  instructor_image_url: string | null;
  category: string;
  description: string | null;
  learning_outcomes: unknown;
  instructor_name: string | null;
  location: string | null;
  start_date: string | null;
  timing: string | null;
  duration_weeks: number | null;
  price: number | string | null;
  discount_price: number | string | null;
  max_seats: number | null;
  enrolled_count: number | null;
  status: PhysicalClassStatus | null;
  is_active: boolean;
}

interface BundlePackage {
  id: string;
  title: string;
  description: string;
  courses: string[];
  price: number;
  originalPrice: number;
  badge: string;
  highlight: string;
  isFeatured?: boolean;
  targetAudience: string[];
  careerPath: string[];
}

const BUNDLES: BundlePackage[] = [
  {
    id: "architectural-design-bundle",
    title: "Architectural Design",
    description:
      "Online theory plus hands-on Baneshwor practical sessions covering drafting, 3D modeling, BIM, rendering, and presentation.",
    courses: [
      "AutoCAD Basic to Advanced Course",
      "Autodesk Revit",
      "Architectural Visualization: AutoCAD, SketchUp, Enscape & Photoshop",
    ],
    price: 5555,
    originalPrice: 10000,
    badge: "Architecture track",
    highlight: "Online theory + Physical practical",
    targetAudience: [
      "Architecture students",
      "Draftspersons",
      "Interior designers",
      "Freelance visualizers",
    ],
    careerPath: ["2D Drafting", "BIM Modeling", "3D Visualization", "Job-Ready Architect"],
  },
  {
    id: "civil-engineering-bundle",
    title: "Civil Engineering",
    description:
      "Bridges online theory with physical practical training in Baneshwor — design, costing, billing, and valuation workflows.",
    courses: [
      "Structural Design and Analysis",
      "Estimation, Costing & Contract Billing",
      "Property Valuation",
    ],
    price: 5555,
    originalPrice: 8000,
    badge: "Civil track",
    highlight: "Online theory + Physical practical",
    targetAudience: [
      "Civil engineering students",
      "Site engineers",
      "Consultants",
      "Contractors",
    ],
    careerPath: ["Structural Analysis", "Cost Estimation", "Site Billing", "Valuation"],
  },
  {
    id: "complete-engineering-package",
    title: "Complete Engineering Package",
    description:
      "All-in-one pathway combining online theory and physical practical training in Baneshwor across architectural, civil, and GIS workflows.",
    courses: [
      "AutoCAD Basic to Advanced Course",
      "Autodesk Revit",
      "Architectural Visualization: AutoCAD, SketchUp, Enscape & Photoshop",
      "Structural Design and Analysis",
      "Estimation, Costing & Contract Billing",
      "Property Valuation",
      "ArcGIS and Mapping",
    ],
    price: 9999,
    originalPrice: 20000,
    badge: "7-course bundle",
    highlight: "Complete multi-disciplinary track",
    isFeatured: true,
    targetAudience: [
      "Engineering graduates",
      "Multi-disciplinary consultants",
      "Consulting firms",
      "Master's students",
    ],
    careerPath: [
      "Drafting & BIM",
      "Structural Design",
      "Costing & Valuation",
      "GIS & Delivery",
    ],
  },
];

const LOCATION = {
  label: "Near Eyeplex Mall, New Baneshwor, Kathmandu",
  mapsUrl: "https://maps.app.goo.gl/5ejsLX3YUsPtJjgQ9",
};

const formatCurrency = (amount: number | string | null | undefined) => {
  const num = Number(amount) || 0;
  return `NPR ${num.toLocaleString("en-NP", { maximumFractionDigits: 0 })}`;
};

const calculateOriginalPrice = (
  discountedFee: number | string,
  discountPercent: number | null | undefined
) => {
  const fee = Number(discountedFee) || 0;
  const discount = Number(discountPercent) || 0;
  if (discount === 0 || discount >= 100) return fee;
  return Math.round(fee / (1 - discount / 100));
};

const calculateRecordingSalePrice = (
  standardFee: number | string,
  discount: number | null | undefined
) => {
  const f = Number(standardFee) || 0;
  const d = Number(discount) || 0;
  return f - (f * d) / 100;
};

const parseHours = (hoursStr: string | null | undefined): number => {
  if (!hoursStr) return 0;
  const match = hoursStr.match(/[\d.]+/);
  return match ? parseFloat(match[0]) : 0;
};

const parseDescription = (desc: string | null) => {
  if (!desc) return [];
  return desc
    .split("\n")
    .map((line) => line.replace(/✔️|✔/g, "").trim())
    .filter(Boolean);
};

const formatDurationWeeks = (weeks?: number | null) => {
  if (!weeks || weeks <= 0) return null;
  return `${weeks} week${weeks === 1 ? "" : "s"}`;
};

const formatDateString = (dateStr?: string | null) => {
  if (!dateStr) return null;
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "Asia/Kathmandu",
    });
  } catch {
    return dateStr;
  }
};

const resolveStatus = (row: PhysicalClass): PhysicalClassStatus => {
  if (row.status) return row.status;
  if (!row.start_date) return "upcoming";
  const start = new Date(row.start_date).getTime();
  const now = Date.now();
  const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;
  if (start > now) return "upcoming";
  if (start <= now && start + THIRTY_DAYS > now) return "ongoing";
  return "completed";
};

const remainingSeats = (row: PhysicalClass): number | null => {
  if (row.max_seats === null || row.max_seats === undefined) return null;
  const enrolled = row.enrolled_count ?? 0;
  return Math.max(row.max_seats - enrolled, 0);
};

const STATUS_BADGE: Record<
  PhysicalClassStatus,
  { label: string; className: string; icon: React.ReactNode }
> = {
  upcoming: {
    label: "Upcoming",
    className: "border-[#BFDBFE] bg-[#EEF4FD] text-[#12326B]",
    icon: <Calendar className="h-3 w-3" aria-hidden="true" />,
  },
  ongoing: {
    label: "Ongoing",
    className: "border-[#BBF7D0] bg-[#DCFCE7] text-[#166534]",
    icon: <CheckCircle2 className="h-3 w-3" aria-hidden="true" />,
  },
  completed: {
    label: "Completed",
    className: "border-[#DCE3ED] bg-[#F7F9FC] text-[#5B6472]",
    icon: <CheckCircle2 className="h-3 w-3" aria-hidden="true" />,
  },
  cancelled: {
    label: "Cancelled",
    className: "border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]",
    icon: <XCircle className="h-3 w-3" aria-hidden="true" />,
  },
};

function PhysicalClassCard({ item }: { item: PhysicalClass }) {
  const status = resolveStatus(item);
  const seatsLeft = remainingSeats(item);
  const isFull = seatsLeft === 0;
  const hasDiscount =
    item.discount_price !== null &&
    item.discount_price !== undefined &&
    Number(item.discount_price) > 0 &&
    Number(item.discount_price) < Number(item.price);

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#DCE3ED] bg-white shadow-[0_1px_2px_rgba(18,50,107,0.05)] transition-colors hover:border-[#2563C9]/50">
      <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-[#DCE3ED] bg-[#F7F9FC]">
        {item.course_image_url ? (
          <Image
            src={item.course_image_url}
            alt={item.title}
            fill
            quality={75}
            unoptimized={shouldBypassVercelOptimizer(item.course_image_url)}
            sizes="(max-width: 639px) 384px, 320px"
            className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <CourseIllustration title={item.title} courseCode={item.course_code} />
        )}

        <span
          className={`absolute left-3 top-3 inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold ${STATUS_BADGE[status].className}`}
        >
          {STATUS_BADGE[status].icon}
          {STATUS_BADGE[status].label}
        </span>

        {isFull && (
          <span className="absolute right-3 top-3 rounded-md bg-[#111827] px-2.5 py-1 text-[11px] font-semibold text-white">
            Batch full
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <p className="text-xs font-semibold text-[#B44209]">Physical classroom</p>
        <h3 className="mt-1 line-clamp-3 text-base font-bold leading-snug text-[#111827]">
          {item.title}
        </h3>
        {item.description && (
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#5B6472]">
            {item.description}
          </p>
        )}

        <dl className="mt-4 flex flex-col gap-1.5 text-xs text-[#5B6472]">
          {item.start_date && (
            <div className="flex items-center gap-2">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-[#12326B]" aria-hidden="true" />
              <dd className="truncate font-medium text-[#111827]">
                Starts {formatDateString(item.start_date)}
              </dd>
            </div>
          )}
          {item.timing && (
            <div className="flex items-center gap-2">
              <dt className="sr-only">Timing</dt>
              <Clock className="h-3.5 w-3.5 shrink-0 text-[#12326B]" aria-hidden="true" />
              <dd className="truncate">{item.timing}</dd>
            </div>
          )}
          <div className="flex items-center gap-2">
            <dt className="sr-only">Location</dt>
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#12326B]" aria-hidden="true" />
            <dd className="truncate">{item.location || "New Baneshwor, Kathmandu"}</dd>
          </div>
          {formatDurationWeeks(item.duration_weeks) && (
            <div className="flex items-center gap-2">
              <dt className="sr-only">Duration</dt>
              <Layers className="h-3.5 w-3.5 shrink-0 text-[#12326B]" aria-hidden="true" />
              <dd className="truncate">{formatDurationWeeks(item.duration_weeks)}</dd>
            </div>
          )}
          {item.instructor_name && (
            <div className="flex items-center gap-2">
              <dt className="sr-only">Instructor</dt>
              <GraduationCap className="h-3.5 w-3.5 shrink-0 text-[#12326B]" aria-hidden="true" />
              <dd className="truncate">{item.instructor_name}</dd>
            </div>
          )}
          {seatsLeft !== null && !isFull && (
            <div className="flex items-center gap-2">
              <dt className="sr-only">Seat availability</dt>
              <Users className="h-3.5 w-3.5 shrink-0 text-[#166534]" aria-hidden="true" />
              <dd className="gh-num truncate font-semibold text-[#166534]">
                {seatsLeft} of {item.max_seats} seats open
              </dd>
            </div>
          )}
        </dl>

        <div className="mt-auto pt-4">
          <div className="mb-3 flex items-baseline justify-between gap-2 border-t border-[#DCE3ED] pt-3.5">
            <div>
              <p className="text-[11px] font-medium text-[#5B6472]">Course fee</p>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="gh-num text-base font-bold text-[#111827]">
                  {formatCurrency(hasDiscount ? item.discount_price : item.price)}
                </span>
                {hasDiscount && (
                  <span className="gh-num text-xs text-[#5B6472] line-through">
                    {formatCurrency(item.price)}
                  </span>
                )}
              </div>
            </div>
            {hasDiscount && (
              <span className="rounded-md border border-[#FED7AA] bg-[#FFF7ED] px-2 py-0.5 text-[11px] font-semibold text-[#B44209]">
                Offer
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={`/offline-class/${encodeURIComponent(item.course_code || item.id)}`}
              aria-label={`View details for ${item.title}`}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-[#DCE3ED] bg-white px-3 text-xs font-semibold text-[#12326B] transition-colors hover:bg-[#EEF4FD]"
            >
              Details
            </Link>
            {isFull ? (
              <span
                aria-disabled="true"
                className="inline-flex min-h-[44px] flex-1 cursor-not-allowed items-center justify-center rounded-lg bg-[#E8EDF4] px-3 text-xs font-semibold text-[#475569]"
              >
                Full
              </span>
            ) : (
              <Link
                href={`/offline-class?type=physical&classId=${encodeURIComponent(item.id)}`}
                aria-label={`Enroll in ${item.title}`}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-[#12326B] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#0C2350]"
              >
                Enroll
              </Link>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

export default function HomeClient({
  catalog,
  certificateCount,
}: {
  catalog: Awaited<ReturnType<typeof publicHome>>;
  certificateCount: number | null;
}) {
  const router = useRouter();
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const promoDialogRef = useRef<HTMLDialogElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const promoBackdropDownRef = useRef(false);
  const promoUnmountingRef = useRef(false);

  const promoCourses: CoursePromo[] = useMemo(
    () =>
      catalog.courses.map((course) => ({
        ...course,
        original_fee: calculateOriginalPrice(course.fee, course.discount),
        start_date: formatDateString(course.start_datetime),
      })),
    [catalog.courses]
  );

  const recordings = catalog.recordings as RecordingCourse[];
  const physicalClasses = catalog.physical as PhysicalClass[];
  const activeCoursesCount = catalog.activeCoursesCount ?? "—";

  const [showCompleted, setShowCompleted] = useState(false);
  const [search, setSearch] = useState("");
  const [isSearchFocused, setIsSearchFocused] = useState(false);

  const [showPromoPopup, setShowPromoPopup] = useState(false);
  const [popupView, setPopupView] = useState<"home" | "online" | "physical" | "recordings">("home");
  const [selectedBundle, setSelectedBundle] = useState<BundlePackage | null>(null);

  const openPromoPopup = useCallback(() => {
    lastFocusedRef.current = document.activeElement as HTMLElement | null;
    setPopupView("home");
    setShowPromoPopup(true);
  }, []);

  const closePromoPopup = useCallback(() => {
    setShowPromoPopup(false);
    try {
      sessionStorage.setItem("has_seen_home_promo", "true");
    } catch {
      // ignore storage restrictions
    }
    setPopupView("home");
    requestAnimationFrame(() => {
      lastFocusedRef.current?.focus?.();
    });
  }, []);

  // P0-R1 (Approved): Course Help & Offers dialog is strictly user-initiated via CTA (no unsolicited 1.5s auto-popup).
  // Synchronize Course help native <dialog> for focus trapping, backdrop, and Escape handling
  useEffect(() => {
    const dialog = promoDialogRef.current;
    if (!dialog) return;
    if (showPromoPopup) {
      promoUnmountingRef.current = false;
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      promoUnmountingRef.current = true;
      dialog.close();
    }
    return () => {
      promoUnmountingRef.current = true;
      if (dialog.open) dialog.close();
    };
  }, [showPromoPopup]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setIsSearchFocused(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (search.trim()) {
      setIsSearchFocused(false);
      router.push(`/recording?search=${encodeURIComponent(search.trim())}`);
    }
  };

  // Instant inline course matches for the hero Find a course search bar
  const instantMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ label: string; format: string; href: string }> = [];
    for (const c of promoCourses) {
      if (c.title.toLowerCase().includes(q)) {
        results.push({
          label: c.title,
          format: "Live Online",
          href: `/onlinecourse/${encodeURIComponent(c.course_code || c.title)}`,
        });
      }
    }
    for (const p of physicalClasses) {
      if (p.title.toLowerCase().includes(q)) {
        results.push({
          label: p.title,
          format: "Physical",
          href: `/offline-class/${encodeURIComponent(p.course_code || p.id)}`,
        });
      }
    }
    for (const r of recordings) {
      if (r.course_name.toLowerCase().includes(q)) {
        results.push({
          label: r.course_name,
          format: "Recording",
          href: `/recording/${encodeURIComponent(r.course_name)}`,
        });
      }
    }
    return results.slice(0, 6);
  }, [search, promoCourses, physicalClasses, recordings]);

  const featuredRecordings = useMemo(() => recordings.slice(0, 4), [recordings]);

  const sortedPhysicalClasses = useMemo(() => {
    const withStatus = physicalClasses.map((c) => ({ ...c, _status: resolveStatus(c) }));
    const rank: Record<PhysicalClassStatus, number> = {
      upcoming: 0,
      ongoing: 1,
      cancelled: 2,
      completed: 3,
    };
    const visible = withStatus.filter((c) => showCompleted || c._status !== "completed");
    return visible.sort((a, b) => {
      const rankDiff = rank[a._status] - rank[b._status];
      if (rankDiff !== 0) return rankDiff;
      const aTime = a.start_date ? new Date(a.start_date).getTime() : Infinity;
      const bTime = b.start_date ? new Date(b.start_date).getTime() : Infinity;
      return aTime - bTime;
    });
  }, [physicalClasses, showCompleted]);

  // Real upcoming highlights surfaced right inside the hero card
  const heroUpcoming = useMemo(() => {
    const list: Array<{ title: string; format: string; meta: string; fee: string; href: string }> =
      [];
    for (const c of promoCourses.slice(0, 2)) {
      list.push({
        title: c.title,
        format: "Live Online",
        meta: c.start_date ? `Starts ${c.start_date}` : "Enrollment open",
        fee: formatCurrency(c.fee),
        href: `/onlinecourse/${encodeURIComponent(c.course_code || c.title)}`,
      });
    }
    for (const p of sortedPhysicalClasses.slice(0, 1)) {
      const hasDisc =
        p.discount_price !== null &&
        p.discount_price !== undefined &&
        Number(p.discount_price) > 0 &&
        Number(p.discount_price) < Number(p.price);
      list.push({
        title: p.title,
        format: "Baneshwor Classroom",
        meta: p.start_date ? `Starts ${formatDateString(p.start_date)}` : "Upcoming intake",
        fee: formatCurrency(hasDisc ? p.discount_price : p.price),
        href: `/offline-class/${encodeURIComponent(p.course_code || p.id)}`,
      });
    }
    return list.slice(0, 3);
  }, [promoCourses, sortedPhysicalClasses]);

  const selectedBundleSummary = useMemo(() => {
    if (!selectedBundle) return null;
    const savings = selectedBundle.originalPrice - selectedBundle.price;
    const savePercent = Math.round((savings / selectedBundle.originalPrice) * 100);
    const courses = selectedBundle.courses.map((courseName) => {
      const found = recordings.find((c) => c.course_name === courseName);
      const features = parseDescription(found?.description || "");
      return {
        name: courseName,
        hoursStr: found?.course_hours || null,
        hoursNum: parseHours(found?.course_hours),
        outcomes: features.slice(0, 3),
      };
    });
    const totalHours = courses.reduce((sum, c) => sum + c.hoursNum, 0);
    return { savings, savePercent, courses, totalHours };
  }, [selectedBundle, recordings]);

  return (
    <div className="flex flex-col bg-[#F7F9FC] text-[#111827]">
      {/* ============================================================
          1. HERO — Editorial Engineering Value Prop + Immediate Discovery
         ============================================================ */}
      <section className="gh-tech-grid relative border-b border-[#DCE3ED] bg-white">
        <div className="gh-container-public py-8 sm:py-12 lg:py-16">
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
            {/* Left: Proposition + Search + Format Navigation */}
            <div className="lg:col-span-7">
              <p className="gh-eyebrow">Engineering Training · Kathmandu &amp; Online</p>

              <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-[#111827] sm:text-[2.625rem] lg:text-[2.75rem] sm:leading-[1.1]">
                Learn online anywhere.
                <br className="hidden sm:inline" />{" "}
                <span className="text-[#12326B]">Train hands-on in Kathmandu.</span>
              </h1>

              <p className="mt-4 max-w-xl text-base leading-relaxed text-[#5B6472] sm:text-lg">
                Practical AutoCAD, Revit BIM, ETABS, GIS, estimation, and valuation courses —
                available live online, self-paced on demand, and in person at New Baneshwor.
              </p>

              {/* Labelled Course Search Bar */}
              <div ref={searchContainerRef} className="relative mt-6 max-w-xl">
                <form onSubmit={handleSearch} role="search" aria-label="Find a course">
                  <label
                    htmlFor="home-course-search"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#5B6472]"
                  >
                    Find a course
                  </label>
                  <div
                    className={`flex items-center gap-2 rounded-xl border bg-white p-1.5 transition-colors ${
                      isSearchFocused
                        ? "border-[#2563C9] ring-2 ring-[#2563C9]/15"
                        : "border-[#64748B] shadow-[0_1px_2px_rgba(18,50,107,0.05)]"
                    }`}
                  >
                    <Search
                      className="ml-2.5 h-5 w-5 shrink-0 text-[#5B6472]"
                      aria-hidden="true"
                    />
                    <input
                      id="home-course-search"
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      onFocus={() => setIsSearchFocused(true)}
                      placeholder="Search AutoCAD, ETABS, GIS, Revit..."
                      className="min-h-[44px] w-full min-w-0 bg-transparent px-2 text-base text-[#111827] placeholder:text-[#6B7280] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-[#12326B] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0C2350]"
                    >
                      Search
                    </button>
                  </div>
                </form>

                {isSearchFocused && (
                  <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-30 overflow-hidden rounded-xl border border-[#DCE3ED] bg-white p-2 shadow-[0_16px_40px_rgba(18,50,107,0.14)]">
                    {instantMatches.length > 0 ? (
                      <>
                        <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#5B6472]">
                          Matching courses
                        </p>
                        {instantMatches.map((item) => (
                          <Link
                            key={`${item.format}-${item.href}`}
                            href={item.href}
                            onClick={() => setIsSearchFocused(false)}
                            className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-[#F7F9FC]"
                          >
                            <span className="truncate font-semibold text-[#111827]">
                              {item.label}
                            </span>
                            <span className="shrink-0 rounded-md bg-[#EEF4FD] px-2 py-0.5 text-[11px] font-semibold text-[#12326B]">
                              {item.format}
                            </span>
                          </Link>
                        ))}
                      </>
                    ) : (
                      <>
                        <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#5B6472]">
                          Browse by format
                        </p>
                        <Link
                          href="/onlinecourse"
                          onClick={() => setIsSearchFocused(false)}
                          className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-semibold text-[#111827] hover:bg-[#F7F9FC]"
                        >
                          <MonitorPlay className="h-4 w-4 text-[#12326B]" aria-hidden="true" />
                          Live Online Courses
                        </Link>
                        <Link
                          href="/offline-class"
                          onClick={() => setIsSearchFocused(false)}
                          className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-semibold text-[#111827] hover:bg-[#F7F9FC]"
                        >
                          <MapPin className="h-4 w-4 text-[#12326B]" aria-hidden="true" />
                          Physical Classes (New Baneshwor)
                        </Link>
                        <Link
                          href="/recording"
                          onClick={() => setIsSearchFocused(false)}
                          className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-semibold text-[#111827] hover:bg-[#F7F9FC]"
                        >
                          <Play className="h-4 w-4 text-[#B44209]" aria-hidden="true" />
                          Recorded Courses
                        </Link>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Three Clear Format Actions + Course Help */}
              {/* Leave room for the wider loaded font so help stays on the same row. */}
              <div className="mt-5 flex flex-wrap items-center gap-2.5 min-[1200px]:[&>a]:px-3">
                <Link
                  href="/onlinecourse"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#12326B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0C2350]"
                >
                  <MonitorPlay className="h-4 w-4" aria-hidden="true" />
                  Live Online
                </Link>
                <Link
                  href="/offline-class"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#12326B] bg-white px-4 py-2.5 text-sm font-semibold text-[#12326B] transition-colors hover:bg-[#EEF4FD]"
                >
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  Physical Classes
                </Link>
                <Link
                  href="/recording"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#DCE3ED] bg-white px-4 py-2.5 text-sm font-semibold text-[#111827] transition-colors hover:border-[#2563C9] hover:text-[#12326B]"
                >
                  <Play className="h-4 w-4 text-[#B44209]" aria-hidden="true" />
                  Recordings
                </Link>
                <button
                  type="button"
                  onClick={openPromoPopup}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#FED7AA] bg-[#FFF4EC] px-3.5 py-2 text-sm font-semibold text-[#B44209] transition-colors hover:border-[#F59E0B] hover:bg-[#FFEDD5]"
                >
                  <HelpCircle className="h-4 w-4" aria-hidden="true" />
                  Course help &amp; offers
                </button>
              </div>

              {/* Location & Credential Verification Strip */}
              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#DCE3ED] pt-4 text-xs font-medium text-[#5B6472] sm:text-sm">
                <a
                  href={LOCATION.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[#111827] hover:text-[#2563C9] hover:underline"
                >
                  <MapPin className="h-4 w-4 shrink-0 text-[#B44209]" aria-hidden="true" />
                  <span>{LOCATION.label}</span>
                </a>
                <Link
                  href="/certificate"
                  className="inline-flex items-center gap-1.5 font-semibold text-[#12326B] hover:text-[#2563C9] hover:underline"
                >
                  <BadgeCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Verify a certificate</span>
                </Link>
              </div>
            </div>

            {/* Right: Immediate Upcoming Intakes + Verified Platform Metrics */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-[#DCE3ED] bg-white p-5 shadow-[0_6px_24px_rgba(18,50,107,0.06)]">
                {/* Verified Metrics */}
                <div className="grid grid-cols-2 gap-3 border-b border-[#DCE3ED] pb-4">
                  <div className="rounded-xl bg-[#F7F9FC] p-3.5">
                    <p className="text-xs font-semibold text-[#5B6472]">Active courses</p>
                    <p className="gh-num mt-1 text-2xl font-extrabold text-[#12326B]">
                      {activeCoursesCount}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F7F9FC] p-3.5">
                    <p className="text-xs font-semibold text-[#5B6472]">Certificates issued</p>
                    <p className="gh-num mt-1 text-2xl font-extrabold text-[#12326B]">
                      {certificateCount !== null ? certificateCount.toLocaleString("en-NP") : "—"}
                    </p>
                  </div>
                </div>

                {/* Next Open Batches */}
                <div className="mt-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-[#5B6472]">
                      Open for enrollment
                    </h2>
                    <Link
                      href="/onlinecourse"
                      className="text-xs font-semibold text-[#2563C9] hover:underline"
                    >
                      All courses
                    </Link>
                  </div>

                  {heroUpcoming.length > 0 ? (
                    <ul className="divide-y divide-[#EEF4FD]">
                      {heroUpcoming.map((item) => (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            className="group flex items-center justify-between gap-3 py-3 transition-colors"
                          >
                            <div className="min-w-0">
                              <span className="inline-block text-[11px] font-semibold text-[#B44209]">
                                {item.format} · {item.meta}
                              </span>
                              <p className="mt-0.5 truncate text-sm font-bold text-[#111827] group-hover:text-[#2563C9]">
                                {item.title}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className="gh-num text-sm font-bold text-[#12326B]">
                                {item.fee}
                              </span>
                              <ChevronRight
                                className="h-4 w-4 text-[#5B6472] transition-transform group-hover:translate-x-0.5"
                                aria-hidden="true"
                              />
                            </div>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="py-4 text-sm text-[#5B6472]">
                      Explore upcoming batches across live online, physical classroom, and recorded
                      tracks below.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          2. PHYSICAL TRAINING HUB — Baneshwor Classroom Batches
         ============================================================ */}
      <section className="border-b border-[#DCE3ED] bg-[#F7F9FC] py-12 sm:py-16">
        <div className="gh-container-public">
          <div className="mb-6 flex flex-col justify-between gap-4 sm:mb-8 sm:flex-row sm:items-end">
            <div>
              <p className="gh-eyebrow">New Baneshwor Center</p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
                Physical training batches
              </h2>
              <p className="mt-1 text-sm text-[#5B6472] sm:text-base">
                Instructor-led lab and classroom sessions in Kathmandu.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {physicalClasses.some((c) => resolveStatus(c) === "completed") && (
                <button
                  type="button"
                  onClick={() => setShowCompleted((v) => !v)}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-[#DCE3ED] bg-white px-4 text-xs font-semibold text-[#111827] transition-colors hover:bg-[#EEF4FD]"
                >
                  {showCompleted ? "Hide completed" : "Show completed"}
                </button>
              )}
              <Link
                href="/offline-class"
                className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#2563C9] hover:underline"
              >
                All physical classes <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {sortedPhysicalClasses.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {sortedPhysicalClasses.slice(0, 4).map((item) => (
                <PhysicalClassCard key={item.id} item={item} />
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#DCE3ED] bg-white px-6 py-12 text-center">
              <Calendar className="mx-auto mb-3 h-8 w-8 text-[#5B6472]" aria-hidden="true" />
              <p className="text-base font-bold text-[#111827]">
                No physical batches currently open
              </p>
              <p className="mt-1 text-sm text-[#5B6472]">
                New classroom dates at New Baneshwor are announced regularly.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* ============================================================
          3. LIVE ONLINE COURSES
         ============================================================ */}
      <section className="border-b border-[#DCE3ED] bg-white py-12 sm:py-16">
        <div className="gh-container-public">
          <div className="mb-6 flex flex-col justify-between gap-4 sm:mb-8 sm:flex-row sm:items-end">
            <div>
              <p className="gh-eyebrow">Live Instructor-Led</p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
                Live online courses
              </h2>
              <p className="mt-1 text-sm text-[#5B6472] sm:text-base">
                Scheduled interactive classes with Q&amp;A, assignments, and recordings.
              </p>
            </div>
            <Link
              href="/onlinecourse"
              className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#2563C9] hover:underline"
            >
              All live courses <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {promoCourses.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {promoCourses.map((course) => (
                <article
                  key={course.id}
                  className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#DCE3ED] bg-white shadow-[0_1px_2px_rgba(18,50,107,0.05)] transition-colors hover:border-[#2563C9]/50"
                >
                  <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-[#DCE3ED] bg-[#F7F9FC]">
                    {course.cover_pic ? (
                      <Image
                        src={course.cover_pic}
                        alt={course.title}
                        fill
                        quality={75}
                        unoptimized={shouldBypassVercelOptimizer(course.cover_pic)}
                        sizes="(max-width: 639px) 384px, 320px"
                        className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <CourseIllustration title={course.title} courseCode={course.course_code} />
                    )}
                    <span className="absolute left-3 top-3 rounded-md bg-[#12326B] px-2.5 py-1 text-[11px] font-semibold text-white">
                      Live Online
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col p-4 sm:p-5">
                    <h3 className="line-clamp-3 text-base font-bold leading-snug text-[#111827] group-hover:text-[#12326B]">
                      {course.title}
                    </h3>

                    <dl className="mt-3 flex flex-col gap-1.5 text-xs text-[#5B6472]">
                      <div className="flex items-center gap-2">
                        <dt className="sr-only">Start date</dt>
                        <Calendar className="h-3.5 w-3.5 shrink-0 text-[#12326B]" aria-hidden="true" />
                        <dd className="truncate font-medium text-[#111827]">
                          {course.start_date ? `Starts ${course.start_date}` : "Enrollment open"}
                        </dd>
                      </div>
                      {course.duration && (
                        <div className="flex items-center gap-2">
                          <dt className="sr-only">Duration</dt>
                          <Layers className="h-3.5 w-3.5 shrink-0 text-[#12326B]" aria-hidden="true" />
                          <dd className="truncate">{course.duration}</dd>
                        </div>
                      )}
                      {course.timing && (
                        <div className="flex items-center gap-2">
                          <dt className="sr-only">Timing</dt>
                          <Clock className="h-3.5 w-3.5 shrink-0 text-[#12326B]" aria-hidden="true" />
                          <dd className="truncate">{course.timing}</dd>
                        </div>
                      )}
                    </dl>

                    <div className="mt-auto pt-4">
                      <div className="flex items-end justify-between gap-2 border-t border-[#DCE3ED] pt-3.5">
                        <div>
                          <p className="text-[11px] font-medium text-[#5B6472]">Course fee</p>
                          <div className="flex flex-wrap items-baseline gap-x-2">
                            <span className="gh-num text-base font-bold text-[#111827]">
                              {formatCurrency(course.fee)}
                            </span>
                            {!!course.discount && course.discount > 0 && (
                              <span className="gh-num text-xs text-[#5B6472] line-through">
                                {formatCurrency(course.original_fee)}
                              </span>
                            )}
                          </div>
                        </div>

                        <Link
                          href={`/onlinecourse/${encodeURIComponent(
                            course.course_code || course.title
                          )}`}
                          aria-label={`View details for ${course.title}`}
                          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-[#12326B] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#0C2350]"
                        >
                          Details
                        </Link>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#DCE3ED] bg-[#F7F9FC] px-6 py-10 text-center text-sm text-[#5B6472]">
              No live online courses currently scheduled.
            </div>
          )}
        </div>
      </section>

      {/* ============================================================
          4. RECORDED COURSES — Self-Paced Library
         ============================================================ */}
      <section className="border-b border-[#DCE3ED] bg-[#F7F9FC] py-12 sm:py-16">
        <div className="gh-container-public">
          <div className="mb-6 flex flex-col justify-between gap-4 sm:mb-8 sm:flex-row sm:items-end">
            <div>
              <p className="gh-eyebrow">Self-Paced Library</p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
                Recorded courses
              </h2>
              <p className="mt-1 text-sm text-[#5B6472] sm:text-base">
                Start immediately and study on your own schedule with lifetime access.
              </p>
            </div>
            <Link
              href="/recording"
              className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#2563C9] hover:underline"
            >
              All recordings <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {featuredRecordings.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {featuredRecordings.map((course) => {
                const salePrice = calculateRecordingSalePrice(
                  course.standard_fee,
                  course.discount
                );
                return (
                  <article
                    key={course.id}
                    className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#DCE3ED] bg-white shadow-[0_1px_2px_rgba(18,50,107,0.05)] transition-colors hover:border-[#2563C9]/50"
                  >
                    <div className="relative aspect-[16/9] w-full overflow-hidden border-b border-[#DCE3ED] bg-[#0D2350]">
                      {course.cover_pic_url ? (
                        <Image
                          src={course.cover_pic_url}
                          alt={course.course_name}
                          fill
                          quality={75}
                          unoptimized={shouldBypassVercelOptimizer(course.cover_pic_url)}
                          sizes="(max-width: 639px) 384px, 320px"
                          className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <CourseIllustration title={course.course_name} />
                      )}
                      {course.course_hours && (
                        <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-md bg-[#111827]/85 px-2 py-1 text-[11px] font-semibold text-white">
                          <Clock className="h-3 w-3 text-[#F26B1D]" aria-hidden="true" />
                          {course.course_hours} hrs
                        </span>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col p-4 sm:p-5">
                      <p className="text-xs font-semibold text-[#5B6472]">Self-paced recording</p>
                      <h3 className="mt-1 line-clamp-3 text-base font-bold leading-snug text-[#111827] group-hover:text-[#12326B]">
                        {course.course_name}
                      </h3>
                      {typeof course.enrolled_students === "number" &&
                        course.enrolled_students > 0 && (
                          <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-[#5B6472]">
                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="gh-num">
                              {course.enrolled_students.toLocaleString("en-NP")} learners enrolled
                            </span>
                          </p>
                        )}

                      <div className="mt-auto pt-4">
                        <div className="flex items-end justify-between gap-2 border-t border-[#DCE3ED] pt-3.5">
                          <div>
                            <p className="text-[11px] font-medium text-[#5B6472]">Recording fee</p>
                            <div className="flex flex-wrap items-baseline gap-x-2">
                              <span className="gh-num text-base font-bold text-[#111827]">
                                {formatCurrency(salePrice)}
                              </span>
                              {!!course.discount && course.discount > 0 && (
                                <span className="gh-num text-xs text-[#5B6472] line-through">
                                  {formatCurrency(course.standard_fee)}
                                </span>
                              )}
                            </div>
                          </div>

                          <Link
                            href={`/recording/${encodeURIComponent(course.course_name)}`}
                            aria-label={`View recorded course ${course.course_name}`}
                            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-[#12326B] bg-white px-3.5 text-xs font-semibold text-[#12326B] transition-colors hover:bg-[#12326B] hover:text-white"
                          >
                            View course
                          </Link>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#DCE3ED] bg-white px-6 py-10 text-center text-sm text-[#5B6472]">
              No recorded courses available right now.
            </div>
          )}
        </div>
      </section>

      {/* ============================================================
          5. CAREER-READY BUNDLES
         ============================================================ */}
      <section id="bundles-section" className="border-b border-[#DCE3ED] bg-white py-12 sm:py-16">
        <div className="gh-container-public">
          <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="gh-eyebrow">Structured Pathways</p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
                Career-ready bundles
              </h2>
              <p className="mt-1 text-sm text-[#5B6472] sm:text-base">
                Combine multi-course tracks with lifetime access and individual course certificates.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
            {BUNDLES.map((bundle) => {
              const savings = bundle.originalPrice - bundle.price;
              const savePercent = Math.round((savings / bundle.originalPrice) * 100);
              const bundleCoursesData = bundle.courses.map((courseName) => {
                const found = recordings.find((c) => c.course_name === courseName);
                return {
                  name: courseName,
                  hoursStr: found ? found.course_hours : null,
                  hoursNum: parseHours(found?.course_hours),
                };
              });
              const totalBundleHours = bundleCoursesData.reduce((sum, c) => sum + c.hoursNum, 0);
              const isNavy = Boolean(bundle.isFeatured);

              return (
                <article
                  key={bundle.id}
                  className={`flex h-full flex-col rounded-2xl border p-6 ${
                    isNavy
                      ? "border-[#12326B] bg-[#12326B] text-white shadow-[0_12px_32px_rgba(18,50,107,0.18)]"
                      : "border-[#DCE3ED] bg-[#F7F9FC] text-[#111827]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                        isNavy
                          ? "bg-white/15 text-white"
                          : "border border-[#DCE3ED] bg-white text-[#12326B]"
                      }`}
                    >
                      {bundle.badge}
                    </span>
                    <span
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                        isNavy
                          ? "bg-[#B44209] text-white"
                          : "border border-[#FED7AA] bg-[#FFF7ED] text-[#B44209]"
                      }`}
                    >
                      Save {savePercent}%
                    </span>
                  </div>

                  <h3
                    className={`mt-4 text-xl font-extrabold tracking-tight ${
                      isNavy ? "text-white" : "text-[#111827]"
                    }`}
                  >
                    {bundle.title}
                  </h3>

                  <p
                    className={`mt-1 text-xs font-semibold ${
                      isNavy ? "text-white/80" : "text-[#2563C9]"
                    }`}
                  >
                    {bundle.courses.length} courses
                    {totalBundleHours > 0 ? ` · ${totalBundleHours} hrs video` : ""} ·{" "}
                    {bundle.highlight}
                  </p>

                  <p
                    className={`mt-3 text-sm leading-relaxed ${
                      isNavy ? "text-white/85" : "text-[#5B6472]"
                    }`}
                  >
                    {bundle.description}
                  </p>

                  <ul
                    className={`mt-5 flex-1 space-y-2 border-t pt-4 ${
                      isNavy ? "border-white/15" : "border-[#DCE3ED]"
                    }`}
                  >
                    {bundleCoursesData.map((courseData) => (
                      <li
                        key={courseData.name}
                        className="flex items-start justify-between gap-2 text-xs leading-snug sm:text-sm"
                      >
                        <span className="flex items-start gap-2">
                          <CheckCircle2
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              isNavy ? "text-[#F26B1D]" : "text-[#166534]"
                            }`}
                            aria-hidden="true"
                          />
                          <span className={isNavy ? "text-white/95" : "text-[#111827]"}>
                            {courseData.name}
                          </span>
                        </span>
                        {courseData.hoursStr && (
                          <span
                            className={`gh-num shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                              isNavy
                                ? "bg-white/10 text-white/90"
                                : "border border-[#DCE3ED] bg-white text-[#5B6472]"
                            }`}
                          >
                            {courseData.hoursStr}h
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>

                  <div
                    className={`mt-6 border-t pt-5 ${
                      isNavy ? "border-white/15" : "border-[#DCE3ED]"
                    }`}
                  >
                    <div className="flex items-baseline gap-2.5">
                      <span
                        className={`gh-num text-2xl font-extrabold ${
                          isNavy ? "text-white" : "text-[#111827]"
                        }`}
                      >
                        {formatCurrency(bundle.price)}
                      </span>
                      <span
                        className={`gh-num text-sm line-through ${
                          isNavy ? "text-white/60" : "text-[#5B6472]"
                        }`}
                      >
                        {formatCurrency(bundle.originalPrice)}
                      </span>
                    </div>
                    <p className={`mt-1 text-xs ${isNavy ? "text-white/75" : "text-[#5B6472]"}`}>
                      One-time payment · Lifetime access
                    </p>

                    <button
                      type="button"
                      onClick={() => setSelectedBundle(bundle)}
                      className={`mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors ${
                        isNavy
                          ? "bg-white text-[#12326B] hover:bg-[#EEF4FD]"
                          : "bg-[#12326B] text-white hover:bg-[#0C2350]"
                      }`}
                    >
                      Inspect bundle <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* ============================================================
          6. VERIFIABLE CREDENTIALS + PLATFORM STRENGTHS
         ============================================================ */}
      <section className="bg-[#12326B] py-12 text-white sm:py-16">
        <div className="gh-container-public">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/80">
                <span className="inline-block h-2 w-2 rounded-sm bg-[#F26B1D]" aria-hidden="true" />
                Public Credential Registry
              </p>
              <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
                Certificates employers can verify online.
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/85 sm:text-base">
                Every completed GyanHub training program receives a unique certificate ID linked to
                our public verification registry — confirming recipient name, course, and issue date
                without paperwork.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  href="/certificate"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-white px-5 text-sm font-semibold text-[#12326B] transition-colors hover:bg-[#EEF4FD]"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Verify a certificate
                </Link>
                <a
                  href={LOCATION.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-white/25 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                >
                  <Navigation className="h-4 w-4" aria-hidden="true" />
                  Baneshwor campus directions
                </a>
              </div>
            </div>

            {/* Crisp Structured Registry Preview Card */}
            <div className="lg:col-span-5">
              <div className="rounded-xl border border-white/20 bg-white p-5 text-[#111827] shadow-[0_16px_40px_rgba(7,21,51,0.3)]">
                <div className="flex items-center justify-between border-b border-[#DCE3ED] pb-3">
                  <div className="flex items-center gap-2">
                    <Award className="h-5 w-5 text-[#12326B]" aria-hidden="true" />
                    <span className="text-xs font-bold uppercase tracking-wider text-[#12326B]">
                      GyanHub Registry Record
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#BBF7D0] bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-semibold text-[#166534]">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Verified
                  </span>
                </div>
                <dl className="mt-4 space-y-2.5 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-xs text-[#5B6472]">Issuer</dt>
                    <dd className="font-semibold text-[#111827]">GyanHub Nepal</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-xs text-[#5B6472]">Lookup method</dt>
                    <dd className="font-medium text-[#111827]">Certificate ID or Email</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-xs text-[#5B6472]">Total issued</dt>
                    <dd className="gh-num font-bold text-[#12326B]">
                      {certificateCount !== null
                        ? `${certificateCount.toLocaleString("en-NP")} records`
                        : "Public registry"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-xs text-[#5B6472]">Transcript &amp; Print</dt>
                    <dd className="font-medium text-[#111827]">Permanent URL &amp; PDF print</dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          7. WHY GYANHUB + CONCISE CLOSING CTA
         ============================================================ */}
      <section className="bg-[#F7F9FC] py-12 sm:py-16">
        <div className="gh-container-public">
          <div className="mb-8 max-w-2xl">
            <p className="gh-eyebrow">Built for Nepal&apos;s Engineers</p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
              Why learners train with GyanHub
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                title: "Nepal-focused engineering syllabi",
                desc: "Structured around local building codes, municipal workflows, and consulting practices used across Nepal.",
              },
              {
                title: "Online and classroom flexibility",
                desc: "Join scheduled live batches from anywhere, study self-paced recordings, or attend practical labs in Kathmandu.",
              },
              {
                title: "Project-driven software mastery",
                desc: "Hands-on training in AutoCAD, Revit BIM, ETABS, SAFE, GIS, valuation, and contract billing.",
              },
              {
                title: "Accessible Baneshwor center",
                desc: `Physical classrooms located ${LOCATION.label}.`,
              },
              {
                title: "Publicly verifiable credentials",
                desc: "Digital completion certificates verifiable online by employers and institutions.",
              },
              {
                title: "Transparent fees and support",
                desc: "Clear upfront NPR pricing, structured payment receipts, and responsive student support.",
              },
            ].map((feature) => (
              <div
                key={feature.title}
                className="rounded-xl border border-[#DCE3ED] bg-white p-5"
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#12326B]"
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="text-sm font-bold text-[#111827] sm:text-base">
                      {feature.title}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-[#5B6472]">{feature.desc}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Concise Closing CTA Bar */}
          <div className="mt-10 flex flex-col items-start justify-between gap-5 rounded-2xl border border-[#DCE3ED] bg-white p-6 sm:flex-row sm:items-center sm:p-8">
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-[#111827] sm:text-2xl">
                Ready to pick your next course?
              </h2>
              <p className="mt-1 text-sm text-[#5B6472]">
                Compare upcoming schedules or message admissions for guidance.
              </p>
            </div>
            <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
              <Link
                href="/onlinecourse"
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-[#12326B] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0C2350] sm:flex-none"
              >
                Explore live courses
              </Link>
              <Link
                href="/offline-class"
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-[#DCE3ED] bg-white px-5 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F7F9FC] sm:flex-none"
              >
                Physical classes
              </Link>
              <Link
                href="/company/contact"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 text-sm font-semibold text-[#2563C9] hover:underline"
              >
                Contact us
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          NATIVE <dialog> — USER-INITIATED COURSE HELP & OFFERS CHOOSER
          (P0-R1 Approved: opened strictly on user click; zero auto-interruption)
         ============================================================ */}
      <dialog
        ref={promoDialogRef}
        aria-modal="true"
        aria-labelledby="course-help-heading"
        onCancel={(e) => {
          e.preventDefault();
          closePromoPopup();
        }}
        onClose={() => {
          if (!promoUnmountingRef.current && showPromoPopup) closePromoPopup();
        }}
        onPointerDown={(e) => {
          promoBackdropDownRef.current = e.target === promoDialogRef.current;
        }}
        onClick={(e) => {
          if (promoBackdropDownRef.current && e.target === promoDialogRef.current) closePromoPopup();
          promoBackdropDownRef.current = false;
        }}
        className="print:hidden m-auto w-[min(440px,calc(100vw-24px))] max-h-[86dvh] rounded-2xl border border-[#DCE3ED] bg-white p-0 text-[#111827] shadow-[0_24px_64px_rgba(18,50,107,0.22)] backdrop:bg-[#0D2350]/55"
      >
        <div className="flex max-h-[86dvh] flex-col overflow-hidden">
          <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[#DCE3ED] bg-white px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              {popupView !== "home" && (
                <button
                  type="button"
                  onClick={() => setPopupView("home")}
                  aria-label="Back to Course help options"
                  className="inline-flex h-11 items-center gap-1 rounded-lg px-2.5 text-sm font-semibold text-[#2563C9] hover:bg-[#EEF4FD]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Back</span>
                </button>
              )}
              <h2 id="course-help-heading" className="truncate text-base font-bold text-[#12326B]">
                {popupView === "home"
                  ? "Course help"
                  : popupView === "online"
                  ? "Live online courses"
                  : popupView === "physical"
                  ? "Physical classes"
                  : "Recorded courses"}
              </h2>
            </div>

            <button
              type="button"
              onClick={closePromoPopup}
              aria-label="Close course help"
              className="inline-flex h-11 shrink-0 items-center gap-1 rounded-lg border border-[#DCE3ED] bg-white px-3 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#F7F9FC]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>

          <div
            className="flex-1 overflow-y-auto bg-[#F7F9FC] p-4"
            style={{ paddingBottom: "max(20px, env(safe-area-inset-bottom))" }}
          >
            {popupView === "home" && (
              <div className="flex flex-col gap-2.5">
                <p className="mb-1 text-sm leading-relaxed text-[#5B6472]">
                  Choose a format or shortcut to get started quickly:
                </p>

                <button
                  type="button"
                  onClick={() => setPopupView("online")}
                  className="flex min-h-[52px] w-full items-center justify-between rounded-xl border border-[#DCE3ED] bg-white px-4 py-3 text-left text-sm font-semibold text-[#111827] transition-colors hover:border-[#2563C9] hover:bg-[#EEF4FD]/50"
                >
                  <span className="flex items-center gap-3">
                    <MonitorPlay className="h-5 w-5 text-[#12326B]" aria-hidden="true" />
                    Online Courses
                  </span>
                  <ChevronRight className="h-4 w-4 text-[#5B6472]" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => setPopupView("physical")}
                  className="flex min-h-[52px] w-full items-center justify-between rounded-xl border border-[#DCE3ED] bg-white px-4 py-3 text-left text-sm font-semibold text-[#111827] transition-colors hover:border-[#2563C9] hover:bg-[#EEF4FD]/50"
                >
                  <span className="flex items-center gap-3">
                    <MapPin className="h-5 w-5 text-[#12326B]" aria-hidden="true" />
                    Physical Classes
                  </span>
                  <ChevronRight className="h-4 w-4 text-[#5B6472]" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => setPopupView("recordings")}
                  className="flex min-h-[52px] w-full items-center justify-between rounded-xl border border-[#DCE3ED] bg-white px-4 py-3 text-left text-sm font-semibold text-[#111827] transition-colors hover:border-[#2563C9] hover:bg-[#EEF4FD]/50"
                >
                  <span className="flex items-center gap-3">
                    <Play className="h-5 w-5 text-[#B44209]" aria-hidden="true" />
                    Recordings
                  </span>
                  <ChevronRight className="h-4 w-4 text-[#5B6472]" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closePromoPopup();
                    router.push("/certificate");
                  }}
                  className="flex min-h-[52px] w-full items-center justify-between rounded-xl border border-[#DCE3ED] bg-white px-4 py-3 text-left text-sm font-semibold text-[#111827] transition-colors hover:border-[#2563C9] hover:bg-[#EEF4FD]/50"
                >
                  <span className="flex items-center gap-3">
                    <BadgeCheck className="h-5 w-5 text-[#12326B]" aria-hidden="true" />
                    View Certificate
                  </span>
                  <ChevronRight className="h-4 w-4 text-[#5B6472]" aria-hidden="true" />
                </button>

                <a
                  href="https://wa.me/9779763695665"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={closePromoPopup}
                  className="flex min-h-[52px] w-full items-center justify-between rounded-xl border border-[#DCE3ED] bg-white px-4 py-3 text-left text-sm font-semibold text-[#111827] transition-colors hover:border-[#2563C9] hover:bg-[#EEF4FD]/50"
                >
                  <span className="flex items-center gap-3">
                    <MessageSquare className="h-5 w-5 text-[#166534]" aria-hidden="true" />
                    Contact Administration (WhatsApp)
                  </span>
                  <ChevronRight className="h-4 w-4 text-[#5B6472]" aria-hidden="true" />
                </a>
              </div>
            )}

            {popupView === "online" && (
              <div className="flex flex-col gap-3">
                {promoCourses.length > 0 ? (
                  promoCourses.map((course) => (
                    <div
                      key={course.id}
                      className="rounded-xl border border-[#DCE3ED] bg-white p-4"
                    >
                      <h3 className="text-sm font-bold leading-snug text-[#111827]">
                        {course.title}
                      </h3>
                      <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
                        <span className="gh-num text-base font-extrabold text-[#12326B]">
                          {formatCurrency(course.fee)}
                        </span>
                        {!!course.discount && course.discount > 0 && (
                          <span className="gh-num text-xs text-[#5B6472] line-through">
                            {formatCurrency(course.original_fee)}
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-xs text-[#5B6472]">
                        {[
                          course.start_date ? `Starts ${course.start_date}` : null,
                          course.timing,
                          course.duration,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      <Link
                        onClick={closePromoPopup}
                        href={`/onlinecourse/${encodeURIComponent(
                          course.course_code || course.title
                        )}`}
                        className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#12326B] px-4 text-xs font-semibold text-white hover:bg-[#0C2350]"
                      >
                        View details
                      </Link>
                    </div>
                  ))
                ) : (
                  <p className="py-8 text-center text-sm text-[#5B6472]">
                    No online courses currently scheduled.
                  </p>
                )}
              </div>
            )}

            {popupView === "physical" && (
              <div className="flex flex-col gap-3">
                {sortedPhysicalClasses.length > 0 ? (
                  sortedPhysicalClasses.map((course) => {
                    const hasDisc =
                      course.discount_price !== null &&
                      course.discount_price !== undefined &&
                      Number(course.discount_price) > 0 &&
                      Number(course.discount_price) < Number(course.price);
                    return (
                      <div
                        key={course.id}
                        className="rounded-xl border border-[#DCE3ED] bg-white p-4"
                      >
                        <h3 className="text-sm font-bold leading-snug text-[#111827]">
                          {course.title}
                        </h3>
                        <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
                          <span className="gh-num text-base font-extrabold text-[#12326B]">
                            {formatCurrency(hasDisc ? course.discount_price : course.price)}
                          </span>
                          {hasDisc && (
                            <span className="gh-num text-xs text-[#5B6472] line-through">
                              {formatCurrency(course.price)}
                            </span>
                          )}
                        </div>
                        <p className="mt-2 text-xs text-[#5B6472]">
                          {[
                            course.start_date
                              ? `Starts ${formatDateString(course.start_date)}`
                              : null,
                            course.timing,
                            course.location,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        <Link
                          onClick={closePromoPopup}
                          href={`/offline-class/${encodeURIComponent(
                            course.course_code || course.id
                          )}`}
                          className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#12326B] px-4 text-xs font-semibold text-white hover:bg-[#0C2350]"
                        >
                          View details
                        </Link>
                      </div>
                    );
                  })
                ) : (
                  <p className="py-8 text-center text-sm text-[#5B6472]">
                    No physical classes available right now.
                  </p>
                )}
              </div>
            )}

            {popupView === "recordings" && (
              <div className="flex flex-col gap-3">
                {recordings.length > 0 ? (
                  recordings.map((course) => {
                    const salePrice = calculateRecordingSalePrice(
                      course.standard_fee,
                      course.discount
                    );
                    return (
                      <div
                        key={course.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE3ED] bg-white p-3.5"
                      >
                        <div className="min-w-0">
                          <h3 className="line-clamp-2 text-sm font-bold leading-snug text-[#111827]">
                            {course.course_name}
                          </h3>
                          <div className="mt-1 flex flex-wrap items-baseline gap-2">
                            <span className="gh-num text-sm font-extrabold text-[#12326B]">
                              {formatCurrency(salePrice)}
                            </span>
                            {!!course.discount && course.discount > 0 && (
                              <span className="gh-num text-xs text-[#5B6472] line-through">
                                {formatCurrency(course.standard_fee)}
                              </span>
                            )}
                            {course.course_hours && (
                              <span className="text-xs text-[#5B6472]">
                                · {course.course_hours} hrs
                              </span>
                            )}
                          </div>
                        </div>
                        <Link
                          onClick={closePromoPopup}
                          href={`/recording/${encodeURIComponent(course.course_name)}`}
                          className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-[#12326B] px-3 text-xs font-semibold text-[#12326B] hover:bg-[#12326B] hover:text-white"
                        >
                          Details
                        </Link>
                      </div>
                    );
                  })
                ) : (
                  <p className="py-8 text-center text-sm text-[#5B6472]">
                    No recordings available.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </dialog>

      {/* ============================================================
          NATIVE <dialog> — BUNDLE DETAILS MODAL
         ============================================================ */}
      <Modal
        open={Boolean(selectedBundle)}
        onClose={() => setSelectedBundle(null)}
        title={selectedBundle ? `${selectedBundle.title} Bundle` : "Bundle details"}
        subtitle={
          selectedBundle && selectedBundleSummary
            ? `${selectedBundle.courses.length} courses${
                selectedBundleSummary.totalHours > 0
                  ? ` · ${selectedBundleSummary.totalHours} hours total`
                  : ""
              } · ${selectedBundle.highlight}`
            : undefined
        }
        size="lg"
      >
        {selectedBundle && selectedBundleSummary && (
          <div className="space-y-6">
            {/* Pricing Summary Strip — leads with actual bundle facts, zero fabricated ratings */}
            <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-[#DCE3ED] bg-[#12326B] p-5 text-white sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-white/75">
                  Bundle price · Save {selectedBundleSummary.savePercent}% (
                  {formatCurrency(selectedBundleSummary.savings)})
                </p>
                <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
                  <span className="gh-num text-3xl font-extrabold text-white">
                    {formatCurrency(selectedBundle.price)}
                  </span>
                  <span className="gh-num text-base text-white/65 line-through">
                    {formatCurrency(selectedBundle.originalPrice)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-white/80">
                  One-time payment · Lifetime access · Individual certificates
                </p>
              </div>
              <Link
                href={`/order?type=recording&courseName=${encodeURIComponent(
                  selectedBundle.title + " Bundle"
                )}`}
                onClick={() => setSelectedBundle(null)}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-white px-6 text-sm font-bold text-[#12326B] transition-colors hover:bg-[#EEF4FD] sm:w-auto"
              >
                Order this bundle <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            {/* Key Facts */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3.5 text-center">
                <p className="gh-num text-lg font-extrabold text-[#12326B]">
                  {selectedBundle.courses.length}
                </p>
                <p className="text-xs font-medium text-[#5B6472]">Courses included</p>
              </div>
              <div className="rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3.5 text-center">
                <p className="gh-num text-lg font-extrabold text-[#12326B]">
                  {selectedBundleSummary.totalHours > 0
                    ? `${selectedBundleSummary.totalHours}+ hrs`
                    : "Self-paced"}
                </p>
                <p className="text-xs font-medium text-[#5B6472]">Video content</p>
              </div>
              <div className="rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3.5 text-center">
                <p className="gh-num text-lg font-extrabold text-[#12326B]">
                  {selectedBundle.courses.length}
                </p>
                <p className="text-xs font-medium text-[#5B6472]">Certificates</p>
              </div>
              <div className="rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3.5 text-center">
                <p className="text-lg font-extrabold text-[#12326B]">Lifetime</p>
                <p className="text-xs font-medium text-[#5B6472]">Recording access</p>
              </div>
            </div>

            {/* Progression Path */}
            <div>
              <h3 className="mb-2.5 flex items-center gap-2 text-sm font-bold text-[#111827]">
                <Briefcase className="h-4 w-4 text-[#12326B]" aria-hidden="true" />
                Learning progression
              </h3>
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3.5">
                {selectedBundle.careerPath.map((step, idx) => (
                  <React.Fragment key={step}>
                    <span className="rounded-md border border-[#DCE3ED] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827]">
                      {idx + 1}. {step}
                    </span>
                    {idx < selectedBundle.careerPath.length - 1 && (
                      <ChevronRight
                        className="hidden h-4 w-4 text-[#5B6472] sm:block"
                        aria-hidden="true"
                      />
                    )}
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* Audience */}
            <div className="rounded-xl border border-[#DCE3ED] bg-white p-4">
              <h3 className="mb-2.5 flex items-center gap-2 text-sm font-bold text-[#111827]">
                <Package className="h-4 w-4 text-[#12326B]" aria-hidden="true" />
                Recommended for
              </h3>
              <div className="flex flex-wrap gap-2">
                {selectedBundle.targetAudience.map((audience) => (
                  <span
                    key={audience}
                    className="rounded-md bg-[#EEF4FD] px-2.5 py-1 text-xs font-semibold text-[#12326B]"
                  >
                    {audience}
                  </span>
                ))}
              </div>
            </div>

            {/* Included Courses */}
            <div>
              <h3 className="mb-3 text-base font-bold text-[#111827]">Included courses</h3>
              <div className="space-y-3">
                {selectedBundleSummary.courses.map((course) => (
                  <div
                    key={course.name}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-4 sm:flex-row sm:items-start"
                  >
                    <div className="flex items-start gap-3">
                      <PlayCircle
                        className="mt-0.5 h-5 w-5 shrink-0 text-[#12326B]"
                        aria-hidden="true"
                      />
                      <div>
                        <h4 className="text-sm font-bold text-[#111827]">{course.name}</h4>
                        {course.hoursStr && (
                          <p className="mt-0.5 text-xs font-semibold text-[#2563C9]">
                            {course.hoursStr} hours recorded
                          </p>
                        )}
                        {course.outcomes.length > 0 && (
                          <ul className="mt-2 space-y-1">
                            {course.outcomes.map((outcome) => (
                              <li
                                key={outcome}
                                className="flex items-start gap-1.5 text-xs text-[#5B6472]"
                              >
                                <CheckCircle2
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#166534]"
                                  aria-hidden="true"
                                />
                                <span>{outcome}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                    <Link
                      href={`/recording/${encodeURIComponent(course.name)}`}
                      onClick={() => setSelectedBundle(null)}
                      className="inline-flex min-h-[40px] shrink-0 items-center gap-1 text-xs font-semibold text-[#2563C9] hover:underline"
                    >
                      View course <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
