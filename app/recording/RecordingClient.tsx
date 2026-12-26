"use client";

import { publicRecordingFields } from "@/lib/recording-catalog";
import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import { shouldBypassVercelOptimizer } from "@/lib/image-delivery";
import { createClient } from "@/lib/supabase/client";
import {
  Search,
  AlertTriangle,
  Star,
  CheckCircle2,
  Clock,
  Package,
  ArrowRight,
  Users,
  Video,
  PlayCircle,
  ChevronRight,
  Briefcase,
  ShieldCheck,
} from "lucide-react";
import { Modal } from "@/components/ui/learning-ui";
import { CourseIllustration } from "@/components/ui/CourseIllustration";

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
      "Complete architectural design workflow covering drafting, 3D modeling, BIM, rendering, and presentation.",
    courses: [
      "AutoCAD Basic to Advanced Course",
      "Autodesk Revit",
      "Architectural Visualization: AutoCAD, SketchUp, Enscape & Photoshop",
    ],
    price: 5555,
    originalPrice: 10000,
    badge: "Architecture track",
    highlight: "Design, modeling & visualization",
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
      "Practical civil engineering bundle covering structural analysis, estimation, contract billing, and property valuation.",
    courses: [
      "Structural Design and Analysis",
      "Estimation, Costing & Contract Billing",
      "Property Valuation",
    ],
    price: 5555,
    originalPrice: 8000,
    badge: "Civil track",
    highlight: "Design, costing & valuation",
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
      "All-in-one self-paced recording bundle covering architectural, civil, and GIS workflows.",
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

const formatCurrency = (amount: number | string) => {
  const num = Number(amount) || 0;
  return `NPR ${Math.round(num).toLocaleString("en-NP")}`;
};

const calculateSalePrice = (fee: number | string, discount: number | null) => {
  const f = Number(fee) || 0;
  const d = Number(discount) || 0;
  return f - (f * d) / 100;
};

const parseDescription = (desc: string | null) => {
  if (!desc) return [];
  return desc
    .split("\n")
    .map((line) => line.replace(/✔️|✔/g, "").trim())
    .filter(Boolean);
};

const getLearningHook = (course: RecordingCourse) => {
  const fallback = `Self-paced ${course.category || "engineering"} course with practical workflows.`;
  if (Array.isArray(course.learning_outcomes) && course.learning_outcomes.length > 0) {
    return String(course.learning_outcomes[0]);
  }
  if (typeof course.learning_outcomes === "string") {
    try {
      const parsed = JSON.parse(course.learning_outcomes);
      if (Array.isArray(parsed) && parsed.length > 0) return String(parsed[0]);
      if (parsed?.learning_outcomes?.length > 0) return String(parsed.learning_outcomes[0]);
    } catch {
      return fallback;
    }
  }
  return fallback;
};

const parseHours = (hoursStr: string | null | undefined): number => {
  if (!hoursStr) return 0;
  const match = hoursStr.match(/[\d.]+/);
  return match ? parseFloat(match[0]) : 0;
};

export default function RecordingClient({ initialCourses }: { initialCourses: RecordingCourse[] | null }) {
  const [supabase] = useState(() => createClient());

  const [courses, setCourses] = useState<RecordingCourse[]>(initialCourses ?? []);
  const [isLoading, setIsLoading] = useState(initialCourses === null);
  const [dbError, setDbError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const [sortBy, setSortBy] = useState("popular");
  const [selectedBundle, setSelectedBundle] = useState<BundlePackage | null>(null);

  // Hydrate optional ?search= query passed from homepage search bar
  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const q = sp.get("search");
      if (q) setSearchQuery(q);
    }
  }, []);

  useEffect(() => {
    if (initialCourses !== null) return;
    const fetchCourses = async () => {
      try {
        const { data, error } = await supabase
          .from("recordings")
          .select(publicRecordingFields)
          .eq("is_active", true)
          .order("created_at", { ascending: false });
        if (error) throw error;
        setCourses((data as RecordingCourse[]) || []);
      } catch (err: unknown) {
        setDbError(
          err instanceof Error ? err.message : "Could not load recorded courses."
        );
      } finally {
        setIsLoading(false);
      }
    };
    void fetchCourses();
  }, [initialCourses, supabase]);

  const categories = useMemo(() => {
    const cats = courses.map((c) => c.category).filter(Boolean) as string[];
    return ["All", ...Array.from(new Set(cats))];
  }, [courses]);

  const filteredAndSortedCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const result = courses.filter((course) => {
      if (course.is_active === false) return false;
      const matchSearch =
        !q ||
        course.course_name.toLowerCase().includes(q) ||
        (course.description || "").toLowerCase().includes(q) ||
        (course.category || "").toLowerCase().includes(q);
      const matchCategory = activeCategory === "All" || course.category === activeCategory;
      return matchSearch && matchCategory;
    });

    result.sort((a, b) => {
      const priceA = calculateSalePrice(a.standard_fee, a.discount);
      const priceB = calculateSalePrice(b.standard_fee, b.discount);
      const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
      const ratingA = a.rating || 0;
      const ratingB = b.rating || 0;
      const studentsA = a.enrolled_students || 0;
      const studentsB = b.enrolled_students || 0;

      switch (sortBy) {
        case "price_asc":
          return priceA - priceB;
        case "price_desc":
          return priceB - priceA;
        case "newest":
          return dateB - dateA;
        case "rating":
          return ratingB - ratingA;
        case "popular":
        default:
          return studentsB - studentsA;
      }
    });
    return result;
  }, [courses, searchQuery, activeCategory, sortBy]);

  const totalLibraryHours = useMemo(
    () => Math.round(courses.reduce((acc, c) => acc + parseHours(c.course_hours), 0)),
    [courses]
  );

  const selectedBundleData = useMemo(() => {
    if (!selectedBundle) return null;
    const savings = selectedBundle.originalPrice - selectedBundle.price;
    const savePercent = Math.round((savings / selectedBundle.originalPrice) * 100);
    const items = selectedBundle.courses.map((courseName) => {
      const found = courses.find((c) => c.course_name === courseName);
      const features = parseDescription(found?.description || "");
      return {
        name: courseName,
        hoursStr: found ? found.course_hours : null,
        hoursNum: parseHours(found?.course_hours),
        outcomes: features.slice(0, 3),
      };
    });
    const totalHours = items.reduce((sum, c) => sum + c.hoursNum, 0);
    return { savings, savePercent, items, totalHours };
  }, [selectedBundle, courses]);

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#111827]">
      {/* Compact Navy Masthead */}
      <header className="border-b border-[#DCE3ED] bg-[#12326B] text-white">
        <div className="gh-container-public py-8 sm:py-10">
          <nav
            aria-label="Breadcrumb"
            className="mb-4 flex items-center gap-1.5 text-xs font-semibold text-white/75"
          >
            <Link href="/" className="hover:text-white hover:underline">
              Home
            </Link>
            <ChevronRight size={14} aria-hidden="true" />
            <span aria-current="page" className="text-white">
              Recorded Courses
            </span>
          </nav>

          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/80">
                <span className="h-2 w-2 rounded-sm bg-[#F26B1D]" aria-hidden="true" />
                Self-Paced Library
              </p>
              <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Recorded courses
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-white/85 sm:text-base">
                Start immediately with lifetime access to project-based engineering recordings,
                downloadable study materials, and verifiable completion certificates.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <a
                href="#bundles-section"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 text-sm font-semibold text-white transition-colors hover:bg-white/20"
              >
                <Package className="h-4 w-4" aria-hidden="true" />
                Compare bundles
              </a>
            </div>
          </div>
        </div>
      </header>

      {/* Filter & Search Bar — immediately before catalogue */}
      <section
        id="course-catalog"
        aria-label="Filter recorded courses"
        className="border-b border-[#DCE3ED] bg-white"
      >
        <div className="gh-container-public space-y-3 py-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="min-w-0 sm:col-span-7 lg:col-span-8">
              <label
                htmlFor="recording-search"
                className="mb-1 block text-xs font-semibold text-[#5B6472]"
              >
                Search recordings
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5B6472]"
                  aria-hidden="true"
                />
                <input
                  id="recording-search"
                  type="search"
                  placeholder="Search AutoCAD, Revit, GIS, Valuation..."
                  className="min-h-[44px] w-full min-w-0 rounded-lg border border-[#DCE3ED] bg-white pl-9 pr-3 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9] sm:text-sm"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            <div className="min-w-0 sm:col-span-5 lg:col-span-4">
              <label
                htmlFor="recording-sort"
                className="mb-1 block text-xs font-semibold text-[#5B6472]"
              >
                Order
              </label>
              <select
                id="recording-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="min-h-[44px] w-full min-w-0 max-w-full rounded-lg border border-[#DCE3ED] bg-white px-3 text-base text-[#111827] focus:border-[#2563C9] sm:text-sm"
              >
                <option value="popular">Most enrolled</option>
                <option value="newest">Newest added</option>
                <option value="rating">Highest rated</option>
                <option value="price_asc">Fee: Low to high</option>
                <option value="price_desc">Fee: High to low</option>
              </select>
            </div>
          </div>

          {(isLoading || categories.length > 1) && (
            <div
              role="group"
              aria-label="Course categories"
              className="flex min-h-[44px] flex-wrap items-center gap-2 pt-1"
            >
              {isLoading && categories.length <= 1 ? (
                <>
                  <span className="h-10 w-16 rounded-lg bg-[#E8EDF4]" aria-hidden="true" />
                  <span className="h-10 w-28 rounded-lg bg-[#E8EDF4]" aria-hidden="true" />
                  <span className="h-10 w-24 rounded-lg bg-[#E8EDF4]" aria-hidden="true" />
                </>
              ) : (
                categories.map((cat) => {
                  const active = activeCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setActiveCategory(cat)}
                      className={`inline-flex min-h-[40px] items-center rounded-lg border px-3.5 text-xs font-semibold transition-colors ${
                        active
                          ? "border-[#12326B] bg-[#12326B] text-white"
                          : "border-[#DCE3ED] bg-[#F7F9FC] text-[#111827] hover:border-[#2563C9]"
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      </section>

      {/* Catalogue Grid */}
      <section aria-label="Recorded course list" className="gh-container-public py-8 sm:py-10">
        {dbError && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-xl border border-[#FECACA] bg-[#FEE2E2] p-4 text-[#991B1B]"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">Recorded courses could not load</p>
              <p className="mt-0.5 text-xs">{dbError}</p>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-[380px] animate-pulse rounded-xl border border-[#DCE3ED] bg-white"
              />
            ))}
          </div>
        ) : filteredAndSortedCourses.length === 0 && !dbError ? (
          <div className="mx-auto max-w-lg rounded-xl border border-dashed border-[#DCE3ED] bg-white px-6 py-12 text-center">
            <Search className="mx-auto mb-3 h-8 w-8 text-[#5B6472]" aria-hidden="true" />
            <h2 className="text-lg font-bold text-[#111827]">No matching recordings</h2>
            <p className="mt-1.5 text-sm text-[#5B6472]">
              No courses matched{" "}
              {searchQuery ? `"${searchQuery}"` : "the selected category"}.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setActiveCategory("All");
              }}
              className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#12326B] px-5 text-sm font-semibold text-white hover:bg-[#0C2350]"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredAndSortedCourses.map((course, idx) => {
              const price = calculateSalePrice(course.standard_fee, course.discount);
              const savings = Number(course.standard_fee) - price;
              const features = parseDescription(course.description);
              const url = encodeURIComponent(course.course_name);
              const hookLine = getLearningHook(course);
              const hasRating = typeof course.rating === "number" && course.rating > 0;
              const hasEnrolled =
                typeof course.enrolled_students === "number" && course.enrolled_students > 0;

              return (
                <article
                  key={course.id}
                  className="group flex h-full flex-col overflow-hidden rounded-xl border border-[#DCE3ED] bg-white shadow-[0_1px_2px_rgba(18,50,107,0.05)] transition-colors hover:border-[#2563C9]/55"
                >
                  <Link
                    href={`/recording/${url}`}
                    className="relative block aspect-[16/9] w-full overflow-hidden border-b border-[#DCE3ED] bg-[#0D2350]"
                  >
                    {course.cover_pic_url ? (
                      <Image
                        src={course.cover_pic_url}
                        alt={course.course_name}
                        fill
                        quality={75}
                        unoptimized={shouldBypassVercelOptimizer(course.cover_pic_url)}
                        sizes="(max-width: 639px) 384px, 320px"
                        priority={idx === 0}
                        className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <CourseIllustration title={course.course_name} />
                    )}

                    <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                      <span className="rounded-md bg-[#12326B] px-2.5 py-1 text-[11px] font-semibold text-white">
                        Self-paced
                      </span>
                      {course.category && (
                        <span className="rounded-md border border-[#DCE3ED] bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#111827]">
                          {course.category}
                        </span>
                      )}
                    </div>

                    {course.course_hours && (
                      <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-md bg-[#111827]/85 px-2 py-1 text-[11px] font-semibold text-white">
                        <Clock className="h-3 w-3 text-[#F26B1D]" aria-hidden="true" />
                        {course.course_hours} hrs
                      </span>
                    )}
                  </Link>

                  <div className="flex flex-1 flex-col p-5">
                    {(hasRating || hasEnrolled) && (
                      <div className="mb-2 flex flex-wrap items-center gap-3 text-xs font-medium text-[#5B6472]">
                        {hasRating && (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#111827]">
                            <Star
                              className="h-3.5 w-3.5 fill-[#F26B1D] text-[#F26B1D]"
                              aria-hidden="true"
                            />
                            <span className="gh-num">{course.rating!.toFixed(1)}</span>
                          </span>
                        )}
                        {hasEnrolled && (
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="gh-num">
                              {course.enrolled_students!.toLocaleString("en-NP")} learners
                            </span>
                          </span>
                        )}
                      </div>
                    )}

                    <h2 className="line-clamp-3 text-lg font-bold leading-snug text-[#111827]">
                      <Link
                        href={`/recording/${url}`}
                        className="hover:text-[#12326B] hover:underline"
                      >
                        {course.course_name}
                      </Link>
                    </h2>

                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#5B6472]">
                      {hookLine}
                    </p>

                    {features.length > 0 && (
                      <ul className="mt-4 flex-1 space-y-1.5 text-xs text-[#5B6472]">
                        {features.slice(0, 3).map((feature, index) => (
                          <li key={index} className="flex items-start gap-2">
                            <CheckCircle2
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#166534]"
                              aria-hidden="true"
                            />
                            <span className="line-clamp-2 leading-snug">{feature}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="mt-auto pt-4">
                      <div className="flex items-end justify-between gap-3 border-t border-[#DCE3ED] pt-3.5">
                        <div>
                          <span className="block text-[11px] font-medium text-[#5B6472]">
                            Recording fee
                          </span>
                          <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                            <span className="gh-num text-xl font-extrabold text-[#111827]">
                              {formatCurrency(price)}
                            </span>
                            {!!course.discount && Number(course.discount) > 0 && (
                              <span className="gh-num text-xs text-[#5B6472] line-through">
                                {formatCurrency(course.standard_fee)}
                              </span>
                            )}
                          </div>
                          {savings > 0 && (
                            <p className="gh-num mt-0.5 text-xs font-semibold text-[#166534]">
                              Save {formatCurrency(savings)}
                            </p>
                          )}
                        </div>

                        <Link
                          href={`/recording/${url}`}
                          aria-label={`View recorded course ${course.course_name}`}
                          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-lg bg-[#12326B] px-4 text-xs font-semibold text-white hover:bg-[#0C2350]"
                        >
                          Details <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Library Facts Strip — moved BELOW catalogue using genuine facts */}
        <div className="mt-12 grid grid-cols-2 gap-4 rounded-xl border border-[#DCE3ED] bg-white p-5 sm:grid-cols-4">
          <div className="flex items-start gap-3">
            <Video className="mt-0.5 h-5 w-5 shrink-0 text-[#12326B]" aria-hidden="true" />
            <div>
              <p className="gh-num text-lg font-extrabold text-[#12326B]">
                {courses.length || "—"}
              </p>
              <p className="text-xs text-[#5B6472]">Active courses</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#12326B]" aria-hidden="true" />
            <div>
              <p className="gh-num text-lg font-extrabold text-[#12326B]">
                {totalLibraryHours > 0 ? `${totalLibraryHours}+ hrs` : "HD Video"}
              </p>
              <p className="text-xs text-[#5B6472]">Recorded lessons</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#12326B]" aria-hidden="true" />
            <div>
              <p className="text-lg font-extrabold text-[#12326B]">Lifetime</p>
              <p className="text-xs text-[#5B6472]">On-demand access</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#166534]" aria-hidden="true" />
            <div>
              <p className="text-lg font-extrabold text-[#12326B]">Verifiable</p>
              <p className="text-xs text-[#5B6472]">Course certificates</p>
            </div>
          </div>
        </div>
      </section>

      {/* Career-Ready Bundles */}
      <section
        id="bundles-section"
        className="border-t border-[#DCE3ED] bg-white py-12 sm:py-16"
      >
        <div className="gh-container-public">
          <div className="mb-8 max-w-2xl">
            <p className="gh-eyebrow">Structured Bundles</p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
              Career-ready recording bundles
            </h2>
            <p className="mt-1.5 text-sm text-[#5B6472] sm:text-base">
              Combine complementary engineering courses in a single discounted one-time order.
            </p>
          </div>

          <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-3">
            {BUNDLES.map((bundle) => {
              const savings = bundle.originalPrice - bundle.price;
              const savePercent = Math.round((savings / bundle.originalPrice) * 100);
              const bundleCoursesData = bundle.courses.map((courseName) => {
                const found = courses.find((c) => c.course_name === courseName);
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
                      ? "border-[#12326B] bg-[#12326B] text-white"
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
                    className={`mt-4 text-xl font-extrabold ${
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
                    {totalBundleHours > 0 ? ` · ${totalBundleHours} hrs total` : ""}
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
                    {bundleCoursesData.map((c) => (
                      <li
                        key={c.name}
                        className="flex items-start justify-between gap-2 text-xs sm:text-sm"
                      >
                        <span className="flex items-start gap-2">
                          <CheckCircle2
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              isNavy ? "text-[#F26B1D]" : "text-[#166534]"
                            }`}
                            aria-hidden="true"
                          />
                          <span>{c.name}</span>
                        </span>
                        {c.hoursStr && (
                          <span
                            className={`gh-num shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                              isNavy
                                ? "bg-white/10 text-white/90"
                                : "border border-[#DCE3ED] bg-white text-[#5B6472]"
                            }`}
                          >
                            {c.hoursStr}h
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
                    <div className="flex items-baseline gap-2">
                      <span className="gh-num text-2xl font-extrabold">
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

      {/* Native <dialog> Bundle Details Modal */}
      <Modal
        open={Boolean(selectedBundle)}
        onClose={() => setSelectedBundle(null)}
        title={selectedBundle ? `${selectedBundle.title} Bundle` : "Bundle details"}
        subtitle={
          selectedBundle && selectedBundleData
            ? `${selectedBundle.courses.length} courses${
                selectedBundleData.totalHours > 0
                  ? ` · ${selectedBundleData.totalHours} hours total`
                  : ""
              }`
            : undefined
        }
        size="lg"
      >
        {selectedBundle && selectedBundleData && (
          <div className="space-y-6">
            <div className="flex flex-col items-start justify-between gap-4 rounded-xl bg-[#12326B] p-5 text-white sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-white/75">
                  Bundle price · Save {selectedBundleData.savePercent}% (
                  {formatCurrency(selectedBundleData.savings)})
                </p>
                <div className="mt-1 flex items-baseline gap-2.5">
                  <span className="gh-num text-3xl font-extrabold">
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
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-white px-6 text-sm font-bold text-[#12326B] hover:bg-[#EEF4FD] sm:w-auto"
              >
                Order bundle <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div>
              <h3 className="mb-2.5 flex items-center gap-2 text-sm font-bold text-[#111827]">
                <Briefcase className="h-4 w-4 text-[#12326B]" aria-hidden="true" />
                Learning progression
              </h3>
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3.5">
                {selectedBundle.careerPath.map((step, idx) => (
                  <span
                    key={step}
                    className="rounded-md border border-[#DCE3ED] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827]"
                  >
                    {idx + 1}. {step}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <h3 className="mb-3 text-base font-bold text-[#111827]">Included courses</h3>
              <div className="space-y-3">
                {selectedBundleData.items.map((course) => (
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
                            {course.outcomes.map((o) => (
                              <li key={o} className="text-xs text-[#5B6472]">
                                • {o}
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
