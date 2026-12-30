"use client";

import { publicCertificateCount } from "@/lib/public-certificate-count";
import { useEffect, useState, use, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import NepaliDate from "nepali-date-converter";
import { createClient } from "@/lib/supabase/client";
import {
  Calendar,
  Clock,
  BadgeCheck,
  ShieldCheck,
  User,
  SearchX,
  CheckCircle2,
  Users,
  Star,
  Target,
  Briefcase,
  TrendingUp,
  MonitorPlay,
  BookOpen,
  ChevronLeft,
  MessageSquareText,
  ThumbsUp,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  ExternalLink,
} from "lucide-react";
import { CourseIllustration } from "@/components/ui/CourseIllustration";

interface Course {
  id: string;
  course_code: string;
  title: string;
  fee: number;
  discount?: number;
  start_datetime?: string;
  duration?: string;
  timing?: string;
  demo_video_url?: string;
  cover_pic?: string;
  syllabus_url?: string;
  learning_outcomes?: unknown;
  faqs?: unknown;
  tutor_pic_url?: string;
  tutor_name?: string;
  tutor_bio?: string;
  active_batch_id?: string;
  syllabus_id?: number;
}

interface StudentAvatar {
  full_name?: string;
  avatar_url?: string;
}

interface Review {
  id: string;
  created_at: string;
  name: string | null;
  overall_rating: number | null;
  tutor_rating: number | null;
  content_rating: number | null;
  skill_improvement_rating: number | null;
  materials_rating: number | null;
  liked_most: string | null;
  testimonial: string | null;
  would_recommend: string | null;
  avatar_url?: string | null;
}

interface CategoryAverages {
  tutor: number;
  content: number;
  materials: number;
  skills: number;
}

const ReviewStars = ({ rating }: { rating: number }) => (
  <div
    role="img"
    className="inline-flex items-center gap-0.5 text-[#B44209]"
    aria-label={`${rating.toFixed(1)} out of 5 stars`}
  >
    {[1, 2, 3, 4, 5].map((star) => (
      <Star
        key={star}
        aria-hidden="true"
        className={`h-4 w-4 ${
          star <= Math.round(rating) ? "fill-current text-[#F26B1D]" : "text-[#DCE3ED]"
        }`}
      />
    ))}
  </div>
);

const SubRatingBar = ({ label, value }: { label: string; value: number }) => (
  <div className="flex w-full items-center justify-between gap-3 text-sm">
    <span className="font-semibold text-[#5B6472]">{label}</span>
    <div className="flex items-center gap-3">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-[#EEF4FD] sm:w-32">
        <div
          className="h-full rounded-full bg-[#12326B]"
          style={{ width: `${Math.min(100, (value / 5) * 100)}%` }}
        />
      </div>
      <span className="gh-num w-10 text-right font-bold text-[#111827]">
        {value.toFixed(1)}/5
      </span>
    </div>
  </div>
);

export function CourseDetailClient({
  params,
  initialCourse = null,
}: {
  params: Promise<{ courseCode?: string; id?: string }>;
  initialCourse?: Course | null;
}) {
  const resolvedParams = use(params);
  const router = useRouter();

  const urlCourseCode = resolvedParams.courseCode || resolvedParams.id;
  const [supabase] = useState(() => createClient());

  const [course, setCourse] = useState<Course | null>(initialCourse);
  const [loading, setLoading] = useState(!initialCourse);
  const [error, setError] = useState(false);

  const [avatars, setAvatars] = useState<StudentAvatar[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [showAllReviews, setShowAllReviews] = useState(false);
  const [averageRating, setAverageRating] = useState<string | null>(null);
  const [catAverages, setCatAverages] = useState<CategoryAverages | null>(null);
  const [certifiedStudentsCount, setCertifiedStudentsCount] = useState<number>(0);

  // Only populate seats when verified by live RPC — never invent fallback 15 seats
  const [verifiedSeatsLeft, setVerifiedSeatsLeft] = useState<number | null>(null);
  const [courseCountdown, setCourseCountdown] = useState<{
    days: number;
    hours: number;
    mins: number;
  } | null>(null);

  // Reserve space for Footer's floating Back-to-top above mobile sticky enrollment dock
  useEffect(() => {
    const updateOffset = () => {
      document.documentElement.style.setProperty(
        "--gh-bottom-dock-offset",
        window.innerWidth < 1024 ? "84px" : "0px"
      );
    };
    updateOffset();
    window.addEventListener("resize", updateOffset, { passive: true });
    return () => {
      window.removeEventListener("resize", updateOffset);
      document.documentElement.style.removeProperty("--gh-bottom-dock-offset");
    };
  }, []);

  const handleBookSeat = () => {
    if (urlCourseCode) {
      router.push(`/onlinecourse/${urlCourseCode}/enroll`);
    }
  };

  const getEmbedUrl = (url: string) => {
    if (!url) return null;
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
    const match = url.match(regExp);
    const videoId = match && match[2].length === 11 ? match[2] : null;
    return videoId ? `https://www.youtube.com/embed/${videoId}?autoplay=0&rel=0` : null;
  };

  const formatEnglishDate = (dateString: string) =>
    new Date(dateString).toLocaleDateString("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "Asia/Kathmandu",
    });

  const getNepaliDateLine = (dateString?: string) => {
    if (!dateString) return null;
    try {
      const adDate = new Date(dateString);
      const bsDate = new NepaliDate(adDate);
      const nepaliDays = [
        "आइतबार",
        "सोमबार",
        "मंगलबार",
        "बुधबार",
        "बिहीबार",
        "शुक्रबार",
        "शनिबार",
      ];
      return `नयाँ ब्याच सुरु मिति: ${bsDate.format("MMMM D, YYYY")} (${nepaliDays[adDate.getDay()]})`;
    } catch {
      return null;
    }
  };

  const smartExtract = (data: unknown, expectedKey: string): string[] => {
    if (!data) return [];
    let current: unknown = data;
    while (typeof current === "string") {
      try {
        current = JSON.parse(current);
      } catch {
        break;
      }
    }
    if (current && typeof current === "object" && !Array.isArray(current)) {
      const rec = current as Record<string, unknown>;
      if (rec[expectedKey] && Array.isArray(rec[expectedKey])) current = rec[expectedKey];
      else current = Object.values(rec).find((v) => Array.isArray(v)) || Object.values(rec);
    }
    if (Array.isArray(current)) {
      const flat = current.length === 1 && Array.isArray(current[0]) ? current[0] : current;
      return flat
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter(Boolean);
    }
    if (typeof current === "string") {
      return current
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
    }
    return [];
  };

  const parsedLearningOutcomes = useMemo(
    () => smartExtract(course?.learning_outcomes, "learning_outcomes"),
    [course?.learning_outcomes]
  );

  useEffect(() => {
    if (!course?.start_datetime) return;
    const update = () => {
      const diff = new Date(course.start_datetime!).getTime() - Date.now();
      if (diff > 0) {
        setCourseCountdown({
          days: Math.floor(diff / 864e5),
          hours: Math.floor((diff % 864e5) / 36e5),
          mins: Math.floor((diff % 36e5) / 6e4),
        });
      } else {
        setCourseCountdown(null);
      }
    };
    update();
    const timer = setInterval(update, 60000);
    return () => clearInterval(timer);
  }, [course?.start_datetime]);

  useEffect(() => {
    if (!urlCourseCode) return;
    let active = true;
    const controller = new AbortController();

    const hasMatchingInitial =
      Boolean(initialCourse) &&
      initialCourse!.course_code?.toLowerCase() === urlCourseCode.toLowerCase();

    if (!hasMatchingInitial) {
      setLoading(true);
    }
    setError(false);
    setReviews([]);
    setAverageRating(null);
    setCatAverages(null);
    setCertifiedStudentsCount(0);
    setVerifiedSeatsLeft(null);

    async function fetchCourseAndDynamicData() {
      let courseData: Course;
      if (hasMatchingInitial && initialCourse) {
        courseData = initialCourse;
        setCourse(courseData);
        setLoading(false);
      } else {
        try {
          const res = await fetch(`/api/online_courses/${urlCourseCode}`, {
            signal: controller.signal,
          });
          if (!res.ok) throw new Error("Course not found");
          courseData = await res.json();
          if (!active) return;
          setCourse(courseData);
          setLoading(false);
        } catch (err) {
          if (!active || (err instanceof DOMException && err.name === "AbortError")) return;
          setError(true);
          setLoading(false);
          return;
        }
      }

      // Run independent ancillary enrichments in parallel so total wait is max(t) instead of sum(t)
      const tasks: Promise<void>[] = [];

      if (courseData.syllabus_id) {
        tasks.push(
          (async () => {
            try {
              const { data: reviewsData } = await supabase
                .from("reviews")
                .select(
                  "id, created_at, name, overall_rating, tutor_rating, content_rating, materials_rating, skill_improvement_rating, liked_most, testimonial, would_recommend"
                )
                .eq("syllabus_id", courseData.syllabus_id)
                .eq("status", "approved");

              if (!active) return;

              if (reviewsData && reviewsData.length > 0) {
                const allValidReviews = reviewsData as Review[];

                const { data: profiles } = await supabase.rpc("registry_review_profiles", {
                  course_id: courseData.syllabus_id,
                });
                if (!active) return;

                const profileMap = new Map<string, string>(
                  (profiles ?? []).map((p: { review_id: string; avatar_url: string }) => [
                    p.review_id,
                    p.avatar_url,
                  ])
                );

                const enrichedReviews = allValidReviews
                  .filter((r) => r.testimonial || r.liked_most)
                  .map((r) => ({
                    ...r,
                    avatar_url: profileMap.get(String(r.id)) || null,
                  }));

                enrichedReviews.sort((a, b) => {
                  const aHasAvatar = a.avatar_url ? 1 : 0;
                  const bHasAvatar = b.avatar_url ? 1 : 0;
                  if (aHasAvatar !== bHasAvatar) return bHasAvatar - aHasAvatar;

                  const aRating = a.overall_rating || 0;
                  const bRating = b.overall_rating || 0;
                  if (aRating !== bRating) return bRating - aRating;

                  const aHasTest = a.testimonial?.trim() ? 1 : 0;
                  const bHasTest = b.testimonial?.trim() ? 1 : 0;
                  return bHasTest - aHasTest;
                });

                setReviews(enrichedReviews);
                setAvatars(
                  enrichedReviews
                    .filter((r) => r.name || r.avatar_url)
                    .slice(0, 4)
                    .map((r) => ({
                      full_name: r.name || undefined,
                      avatar_url: r.avatar_url || undefined,
                    }))
                );

                let tTotal = 0,
                  cTotal = 0,
                  mTotal = 0,
                  sTotal = 0,
                  oTotal = 0;
                let tCount = 0,
                  cCount = 0,
                  mCount = 0,
                  sCount = 0,
                  oCount = 0;

                allValidReviews.forEach((r) => {
                  if (r.overall_rating) {
                    oTotal += r.overall_rating;
                    oCount++;
                  }
                  if (r.tutor_rating) {
                    tTotal += r.tutor_rating;
                    tCount++;
                  }
                  if (r.content_rating) {
                    cTotal += r.content_rating;
                    cCount++;
                  }
                  if (r.materials_rating) {
                    mTotal += r.materials_rating;
                    mCount++;
                  }
                  if (r.skill_improvement_rating) {
                    sTotal += r.skill_improvement_rating;
                    sCount++;
                  }
                });

                if (oCount > 0) {
                  const avgOverall = oTotal / oCount;
                  setAverageRating(avgOverall.toFixed(1));
                  setCatAverages({
                    tutor: tCount > 0 ? tTotal / tCount : avgOverall,
                    content: cCount > 0 ? cTotal / cCount : avgOverall,
                    materials: mCount > 0 ? mTotal / mCount : avgOverall,
                    skills: sCount > 0 ? sTotal / sCount : avgOverall,
                  });
                }
              }
            } catch {
              // non-fatal: keep loaded course visible without review stats
            }
          })()
        );

        tasks.push(
          (async () => {
            try {
              const sid = Number(courseData.syllabus_id);
              let targetIds = [sid];
              if ([6, 13, 16].includes(sid)) targetIds = [6, 13, 16];
              else if ([1, 8, 7].includes(sid)) targetIds = [1, 8, 7];

              const { data: certCount } = await publicCertificateCount(targetIds);
              if (active && certCount !== null && certCount > 0) {
                setCertifiedStudentsCount(certCount);
              }
            } catch {
              // non-fatal
            }
          })()
        );
      }

      if (courseData.active_batch_id) {
        tasks.push(
          (async () => {
            try {
              const { data: count, error: countError } = await supabase.rpc(
                "published_batch_enrollment_count",
                { batch: courseData.active_batch_id }
              );
              if (active && !countError && typeof count === "number") {
                setVerifiedSeatsLeft(Math.max(0, 15 - count));
              }
            } catch {
              // omit seat count when unavailable
            }
          })()
        );
      }

      await Promise.allSettled(tasks);
    }
    void fetchCourseAndDynamicData();
    return () => {
      active = false;
      controller.abort();
    };
  }, [urlCourseCode, supabase, initialCourse]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F9FC]" aria-busy="true" aria-label="Loading course">
        <div className="bg-[#12326B] py-12">
          <div className="gh-container-public space-y-4">
            <div className="h-5 w-32 animate-pulse rounded bg-white/15" />
            <div className="h-10 w-2/3 animate-pulse rounded bg-white/20" />
            <div className="h-24 w-full max-w-xl animate-pulse rounded-xl bg-white/10" />
          </div>
        </div>
        <div className="gh-container-public grid gap-8 py-10 lg:grid-cols-12">
          <div className="h-64 animate-pulse rounded-xl bg-white lg:col-span-8" />
          <div className="h-64 animate-pulse rounded-xl bg-white lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (error || !course) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center bg-[#F7F9FC] px-4 py-16">
        <div className="w-full max-w-md rounded-xl border border-[#DCE3ED] bg-white p-8 text-center">
          <SearchX className="mx-auto mb-4 h-12 w-12 text-[#5B6472]" aria-hidden="true" />
          <h1 className="text-2xl font-extrabold text-[#111827]">Live course unavailable</h1>
          <p className="mt-2 text-sm text-[#5B6472]">
            This course code is not active right now. Browse upcoming live online batches to find
            the current schedule.
          </p>
          <Link
            href="/onlinecourse"
            className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#12326B] px-5 text-sm font-semibold text-white hover:bg-[#0C2350]"
          >
            Browse live courses
          </Link>
        </div>
      </div>
    );
  }

  const finalPrice = course.fee || 0;
  const discount = course.discount || 0;
  const originalPrice =
    discount > 0 ? Math.round(finalPrice / (1 - discount / 100)) : finalPrice;
  const formatPrice = (price: number) => `NPR ${Math.round(price).toLocaleString("en-NP")}`;

  const displayAvatars = avatars.slice(0, 4);
  const nepaliLine = getNepaliDateLine(course.start_datetime);
  const visibleReviews = showAllReviews ? reviews : reviews.slice(0, 4);
  const embedUrl = course.demo_video_url ? getEmbedUrl(course.demo_video_url) : null;

  return (
    <div className="min-h-screen bg-[#F7F9FC] pb-24 text-[#111827] lg:pb-16">
      {/* Stationary Factual Batch Notice — only shown when discount > 0 or start date exists */}
      {(discount > 0 || course.start_datetime) && (
        <div className="border-b border-white/10 bg-[#0D2350] text-white">
          <div className="gh-container-public flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs font-medium sm:text-sm">
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-sm bg-[#F26B1D]" aria-hidden="true" />
              {course.start_datetime
                ? `Next live batch starts ${formatEnglishDate(course.start_datetime)}`
                : "Enrollment open for upcoming live batch"}
            </span>
            <span className="gh-num font-semibold text-white/90">
              Fee: {formatPrice(finalPrice)}
              {discount > 0 ? ` (${discount}% off standard fee)` : ""}
            </span>
          </div>
        </div>
      )}

      {/* ============================================================
          HERO BAND — Navy Engineering Header + Demo / Cover
         ============================================================ */}
      <section className="border-b border-[#DCE3ED] bg-[#12326B] text-white">
        <div className="gh-container-public py-8 sm:py-12">
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <Link
              href="/onlinecourse"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              All live courses
            </Link>
            <span className="rounded-md bg-white/10 px-2.5 py-1 font-mono text-xs font-semibold text-white/90">
              {course.course_code}
            </span>
          </div>

          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl lg:leading-[1.1]">
                {course.title}
              </h1>

              {/* Real Schedule & Nepali Date */}
              <div className="mt-5 rounded-xl border border-white/15 bg-white/5 p-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Calendar className="h-4 w-4 shrink-0 text-[#F26B1D]" aria-hidden="true" />
                  <span>
                    {course.start_datetime
                      ? `Starts ${formatEnglishDate(course.start_datetime)}`
                      : "Next batch date TBA"}
                  </span>
                </p>
                {nepaliLine && (
                  <p lang="ne" className="gh-ne mt-1.5 text-sm font-medium text-white/85">
                    {nepaliLine}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 pt-3 text-xs text-white/85 sm:text-sm">
                  {course.duration && (
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-4 w-4 text-white/70" aria-hidden="true" />
                      Duration: <strong className="text-white">{course.duration}</strong>
                    </span>
                  )}
                  {course.timing && (
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-4 w-4 text-white/70" aria-hidden="true" />
                      Daily class: <strong className="text-white">{course.timing}</strong>
                    </span>
                  )}
                  {courseCountdown && (
                    <span className="gh-num font-semibold text-[#FED7AA]">
                      Starts in {courseCountdown.days}d {courseCountdown.hours}h{" "}
                      {courseCountdown.mins}m
                    </span>
                  )}
                </div>
              </div>

              {/* Primary Hero Actions — placed above async learner proof so CTAs never shift after hydration */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleBookSeat}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-white px-6 text-sm font-bold text-[#12326B] transition-colors hover:bg-[#EEF4FD]"
                >
                  Reserve seat · {formatPrice(finalPrice)}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>

                {course.syllabus_url && (
                  <a
                    href={course.syllabus_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-white/25 bg-white/10 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    <BookOpen className="h-4 w-4" aria-hidden="true" />
                    View syllabus
                    <ExternalLink className="h-3.5 w-3.5 opacity-80" aria-hidden="true" />
                  </a>
                )}

                {course.syllabus_id && (
                  <Link
                    href={`/syllabus/${course.syllabus_id}`}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-white/25 bg-white/5 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/15"
                  >
                    Day-wise outline
                  </Link>
                )}
              </div>

              {/* Verified Learner Proof — only render verified numbers (below CTA to prevent shift) */}
              {(certifiedStudentsCount > 0 || (averageRating && reviews.length > 0)) && (
                <div className="mt-5 flex flex-wrap items-center gap-4 text-sm text-white/90">
                  {displayAvatars.length > 0 && (
                    <div className="flex -space-x-2" aria-hidden="true">
                      {displayAvatars.map((avatar, i) => (
                        <div
                          key={i}
                          className="h-8 w-8 overflow-hidden rounded-full border-2 border-[#12326B] bg-white/15"
                        >
                          {avatar.avatar_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={avatar.avatar_url}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-xs font-bold text-white">
                              {(avatar.full_name || "S").charAt(0).toUpperCase()}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {certifiedStudentsCount > 0 && (
                      <span className="gh-num font-semibold">
                        {certifiedStudentsCount.toLocaleString("en-NP")} certified learners
                      </span>
                    )}
                    {averageRating && reviews.length > 0 && (
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <Star className="h-4 w-4 fill-[#F26B1D] text-[#F26B1D]" aria-hidden="true" />
                        <span className="gh-num">
                          {averageRating}/5 ({reviews.length} approved{" "}
                          {reviews.length === 1 ? "review" : "reviews"})
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Right: Demo Video or Cover */}
            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-xl border border-white/20 bg-[#0D2350]">
                <div className="relative aspect-video w-full bg-black">
                  {embedUrl ? (
                    <iframe
                      title={`${course.title} demo video`}
                      className="absolute inset-0 h-full w-full"
                      src={embedUrl}
                      allowFullScreen
                      loading="lazy"
                      sandbox="allow-scripts allow-same-origin allow-presentation"
                    />
                  ) : course.cover_pic ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={course.cover_pic}
                      alt={course.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <CourseIllustration title={course.title} courseCode={course.course_code} />
                  )}
                </div>
                {embedUrl && (
                  <div className="flex items-center gap-2 border-t border-white/10 px-4 py-3 text-xs text-white/85">
                    <MonitorPlay className="h-4 w-4 shrink-0 text-[#F26B1D]" aria-hidden="true" />
                    <span>Watch sample class walkthrough, teaching style, and audio quality</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          MAIN CONTENT + STICKY PRICING RAIL (8 + 4 Grid)
         ============================================================ */}
      <div className="gh-container-public py-8 sm:py-12">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Left 8 Columns */}
          <div className="space-y-8 lg:col-span-8">
            {/* Outcomes & Practical Value (Merged Single Section) */}
            <section className="rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-8">
              <p className="gh-eyebrow">Curriculum &amp; Outcomes</p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#111827]">
                What you will learn
              </h2>

              {parsedLearningOutcomes.length > 0 ? (
                <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {parsedLearningOutcomes.map((item, index) => (
                    <li
                      key={index}
                      className="flex items-start gap-2.5 rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] p-4 text-sm leading-relaxed text-[#111827]"
                    >
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#166534]"
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 rounded-lg border border-dashed border-[#DCE3ED] bg-[#F7F9FC] p-5 text-sm text-[#5B6472]">
                  Detailed learning outcomes are listed in the downloadable course syllabus.
                </p>
              )}

              {/* Included format benefits + Who it's for */}
              <div className="mt-6 grid grid-cols-1 gap-5 border-t border-[#DCE3ED] pt-6 sm:grid-cols-2">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[#111827]">
                    <Target className="h-4 w-4 text-[#12326B]" aria-hidden="true" />
                    Who this course is for
                  </h3>
                  <ul className="mt-3 space-y-2 text-sm text-[#5B6472]">
                    {[
                      "Beginners building software skills from scratch",
                      "Engineering students preparing for consulting roles",
                      "Working engineers standardizing daily workflows",
                      "Freelancers expanding technical deliverables",
                    ].map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#12326B]"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[#111827]">
                    <Briefcase className="h-4 w-4 text-[#12326B]" aria-hidden="true" />
                    Included with enrollment
                  </h3>
                  <ul className="mt-3 space-y-2 text-sm text-[#5B6472]">
                    {[
                      "Live interactive online classes + Q&A",
                      "Session recordings and reference files",
                      "Practical real-world engineering exercises",
                      "Publicly verifiable completion certificate",
                    ].map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <TrendingUp
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#B44209]"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>

            {/* Syllabus CTA Callout */}
            {(course.syllabus_url || course.syllabus_id) && (
              <section className="flex flex-col items-start justify-between gap-4 rounded-xl border border-[#DCE3ED] bg-[#EEF4FD] p-6 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#12326B] text-white">
                    <BookOpen className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[#111827]">
                      Inspect the complete syllabus
                    </h2>
                    <p className="mt-0.5 text-sm text-[#5B6472]">
                      Review every module and practical exercise before reserving your seat.
                    </p>
                  </div>
                </div>
                <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                  {course.syllabus_url && (
                    <a
                      href={course.syllabus_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#12326B] px-4 text-sm font-semibold text-white hover:bg-[#0C2350] sm:flex-none"
                    >
                      Open PDF syllabus
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                  {course.syllabus_id && (
                    <Link
                      href={`/syllabus/${course.syllabus_id}`}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg border border-[#12326B] bg-white px-4 text-sm font-semibold text-[#12326B] hover:bg-white/80 sm:flex-none"
                    >
                      Interactive syllabus
                    </Link>
                  )}
                </div>
              </section>
            )}

            {/* Instructor Card — restrained, credible presentation */}
            <section className="rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-8">
              <p className="gh-eyebrow">Instructor</p>
              <div className="mt-4 flex flex-col items-start gap-5 sm:flex-row sm:items-center">
                <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-[#DCE3ED] bg-[#F7F9FC]">
                  {course.tutor_pic_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={course.tutor_pic_url}
                      alt={course.tutor_name || "Course instructor"}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#5B6472]">
                      <User className="h-10 w-10" aria-hidden="true" />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-extrabold text-[#111827]">
                      {course.tutor_name || "GyanHub Instructor"}
                    </h2>
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#EEF4FD] px-2 py-0.5 text-xs font-semibold text-[#12326B]">
                      <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" /> Verified faculty
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-[#5B6472] sm:text-base">
                    {course.tutor_bio ||
                      "Practicing engineering instructor guiding project-based technical workflows."}
                  </p>
                </div>
              </div>
            </section>

            {/* Student Reviews — rendered ONLY when real approved reviews exist */}
            {reviews.length > 0 && averageRating && catAverages && (
              <section className="rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-8">
                <div className="flex items-center gap-2.5">
                  <MessageSquareText className="h-5 w-5 text-[#12326B]" aria-hidden="true" />
                  <h2 className="text-2xl font-extrabold tracking-tight text-[#111827]">
                    Approved student reviews
                  </h2>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-6 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-5 md:grid-cols-12 md:items-center">
                  <div className="text-center md:col-span-4 md:border-r md:border-[#DCE3ED] md:pr-6">
                    <p className="gh-num text-4xl font-extrabold text-[#12326B]">
                      {averageRating}
                    </p>
                    <div className="mt-1.5 flex justify-center">
                      <ReviewStars rating={parseFloat(averageRating)} />
                    </div>
                    <p className="mt-1 text-xs font-medium text-[#5B6472]">
                      Based on {reviews.length} approved{" "}
                      {reviews.length === 1 ? "review" : "reviews"}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:col-span-8">
                    <SubRatingBar label="Tutor" value={catAverages.tutor} />
                    <SubRatingBar label="Content" value={catAverages.content} />
                    <SubRatingBar label="Materials" value={catAverages.materials} />
                    <SubRatingBar label="Skills" value={catAverages.skills} />
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {visibleReviews.map((review) => (
                    <article
                      key={review.id}
                      className="flex flex-col rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-5"
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <ReviewStars rating={review.overall_rating || 5} />
                        {review.would_recommend?.toLowerCase() === "yes" && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#BBF7D0] bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-semibold text-[#166534]">
                            <ThumbsUp size={11} aria-hidden="true" /> Recommended
                          </span>
                        )}
                      </div>
                      <p className="flex-1 text-sm leading-relaxed text-[#111827]">
                        &ldquo;{review.testimonial || review.liked_most}&rdquo;
                      </p>
                      <div className="mt-4 flex items-center gap-3 border-t border-[#DCE3ED] pt-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#DCE3ED] bg-white text-xs font-bold text-[#12326B]">
                          {review.avatar_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={review.avatar_url}
                              alt={review.name || "Student"}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            (review.name || "S").charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-[#111827]">
                            {review.name || "Verified Student"}
                          </p>
                          <p className="text-[11px] text-[#5B6472]">
                            {new Date(review.created_at).toLocaleDateString("en-US", {
                              month: "short",
                              year: "numeric",
                            })}
                          </p>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>

                {reviews.length > 4 && (
                  <div className="mt-6 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowAllReviews(!showAllReviews)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#DCE3ED] bg-white px-5 text-sm font-semibold text-[#12326B] hover:bg-[#EEF4FD]"
                    >
                      {showAllReviews ? (
                        <>
                          Show fewer reviews <ChevronUp size={16} aria-hidden="true" />
                        </>
                      ) : (
                        <>
                          Read all {reviews.length} reviews{" "}
                          <ChevronDown size={16} aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Right 4 Columns — Enrollment Pricing Rail + Certificate Sample */}
          <aside className="space-y-6 lg:sticky lg:top-24 lg:col-span-4">
            <div className="rounded-xl border border-[#DCE3ED] bg-white p-6 shadow-[0_6px_24px_rgba(18,50,107,0.06)]">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6472]">
                Course fee
              </p>
              <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
                <span className="gh-num text-3xl font-extrabold text-[#12326B]">
                  {formatPrice(finalPrice)}
                </span>
                {discount > 0 && (
                  <span className="gh-num text-sm text-[#5B6472] line-through">
                    {formatPrice(originalPrice)}
                  </span>
                )}
              </div>
              {discount > 0 && (
                <p className="mt-1 text-xs font-semibold text-[#166534]">
                  {discount}% discount applied to standard fee
                </p>
              )}

              <dl className="mt-5 space-y-2.5 border-t border-[#DCE3ED] pt-4 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-[#5B6472]">Format</dt>
                  <dd className="font-semibold text-[#111827]">Live online</dd>
                </div>
                {course.duration && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-[#5B6472]">Duration</dt>
                    <dd className="font-semibold text-[#111827]">{course.duration}</dd>
                  </div>
                )}
                {course.timing && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-[#5B6472]">Schedule</dt>
                    <dd className="text-right font-semibold text-[#111827]">{course.timing}</dd>
                  </div>
                )}
              </dl>

              <button
                type="button"
                onClick={handleBookSeat}
                className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#12326B] px-5 text-sm font-bold text-white transition-colors hover:bg-[#0C2350]"
              >
                Reserve seat <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              {verifiedSeatsLeft !== null && (
                <div className="mt-3 rounded-lg border border-[#DCE3ED] bg-[#EEF4FD] px-3.5 py-2.5 text-xs font-semibold text-[#12326B]">
                  {verifiedSeatsLeft > 0 ? (
                    <span className="gh-num">
                      {verifiedSeatsLeft} seat{verifiedSeatsLeft === 1 ? "" : "s"} currently open in
                      active batch
                    </span>
                  ) : (
                    <span>Current batch is full — enroll to join the next intake</span>
                  )}
                </div>
              )}

              <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-[#5B6472]">
                <ShieldCheck className="h-4 w-4 text-[#166534]" aria-hidden="true" />
                Verified billing &amp; enrollment support
              </p>
            </div>

            {/* Industry Certificate Preview */}
            <div className="rounded-xl border border-[#DCE3ED] bg-white p-6">
              <div className="flex items-center gap-2">
                <BadgeCheck className="h-5 w-5 text-[#12326B]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[#111827]">Verifiable certificate</h2>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#5B6472]">
                Issued upon completion with a permanent GyanHub verification code for employers.
              </p>
              <Link
                href="/certificate"
                className="mt-4 block overflow-hidden rounded-lg border border-[#DCE3ED] transition-colors hover:border-[#2563C9]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/syllabi/Sample_Certificate.webp"
                  alt="Sample GyanHub completion certificate"
                  className="w-full object-cover"
                  loading="lazy"
                />
              </Link>
              <Link
                href="/certificate"
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#2563C9] hover:underline"
              >
                Open certificate verification registry{" "}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </aside>
        </div>
      </div>

      {/* Mobile Sticky Enrollment Dock — coordinates --gh-bottom-dock-offset with Footer Back-to-top */}
      <div
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#DCE3ED] bg-white/95 px-4 py-3 backdrop-blur-md lg:hidden"
        style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#5B6472]">Course fee</p>
            <p className="gh-num text-lg font-extrabold text-[#12326B]">
              {formatPrice(finalPrice)}
            </p>
          </div>
          <button
            type="button"
            onClick={handleBookSeat}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#12326B] px-5 text-sm font-bold text-white hover:bg-[#0C2350]"
          >
            Reserve seat <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
