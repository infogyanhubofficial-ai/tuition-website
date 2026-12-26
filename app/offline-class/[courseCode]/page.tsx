"use client";

import { publicCertificateCount } from "@/lib/public-certificate-count";
import { ensureGuestSession } from "@/lib/ensure-guest-session";
import { useEffect, useState, useRef, type FormEvent } from "react";
import { useParams, useRouter } from "next/navigation";
import Image from "next/image";
import { shouldBypassVercelOptimizer } from "@/lib/image-delivery";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  ArrowRight,
  MapPin,
  Clock,
  Calendar,
  MessageCircle,
  ChevronDown,
  ChevronLeft,
  FileWarning,
  PlayCircle,
  ExternalLink,
  Star,
  CheckCircle2,
  BookOpen,
} from "lucide-react";
import { Modal } from "@/components/ui/learning-ui";
import { CourseIllustration } from "@/components/ui/CourseIllustration";

const supabase = createClient();

type CourseCategory = "Professional Training" | "University Subjects";
type CourseStatus = "upcoming" | "ongoing" | "completed" | "cancelled";

interface LearningOutcomesJson {
  learning_outcomes?: string[];
}

interface PhysicalCourse {
  id: string;
  title: string;
  course_code: string | null;
  batch_no?: string | number | null;
  syllabus_id?: number | null;
  course_image_url: string | null;
  instructor_image_url: string | null;
  category: CourseCategory;
  description: string | null;
  learning_outcomes: LearningOutcomesJson | null;
  instructor_name: string | null;
  tutor_bio: string | null;
  location: string | null;
  start_date: string | null;
  timing: string | null;
  duration_weeks: number | null;
  price: number;
  discount_price: number | null;
  max_seats: number | null;
  enrolled_count: number | null;
  status: CourseStatus;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface ReviewWithProfile {
  id: string;
  overall_rating: number;
  testimonial: string;
  name: string;
  avatar_url: string | null;
  course: string;
}

function formatNPR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return "—";
  return `NPR ${amount.toLocaleString("en-NP")}`;
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "To be announced";
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kathmandu",
  });
}

function formatDateShort(dateStr: string | null): string {
  if (!dateStr) return "TBA";
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kathmandu",
  });
}

function discountPercent(course: PhysicalCourse): number | null {
  if (!course.discount_price || course.discount_price >= course.price) return null;
  return Math.round(((course.price - course.discount_price) / course.price) * 100);
}

function resolveStatusLabel(status: CourseStatus): string {
  switch (status) {
    case "upcoming":
      return "Upcoming";
    case "ongoing":
      return "Ongoing";
    case "completed":
      return "Completed";
    case "cancelled":
      return "Cancelled";
    default:
      return status;
  }
}

function extractOutcomes(course: PhysicalCourse): string[] {
  const raw = course.learning_outcomes?.learning_outcomes;
  if (Array.isArray(raw) && raw.length > 0) return raw;
  return [];
}

function initials(name: string | null): string {
  if (!name) return "GH";
  const parts = name
    .replace(/^(Er\.|Mr\.|Ms\.|Dr\.)\s*/i, "")
    .split(" ")
    .filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

const getYouTubeVideoId = (url: string | null) => {
  if (!url) return null;
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  return match && match[2].length === 11 ? match[2] : null;
};

const getYouTubeEmbedUrl = (url: string | null) => {
  const id = getYouTubeVideoId(url);
  return id ? `https://www.youtube.com/embed/${id}?autoplay=0&rel=0` : null;
};

const PARKING_VIDEO_URL = "https://youtu.be/KVTGqQwRCGY";
const WHATSAPP_NUMBER = "9779763695665";

const FAQ_ITEMS = [
  {
    q: "Do I need prior experience to join this course?",
    a: "No prior experience is required for most classes. The course is structured to take you from fundamentals to practical, job-ready workflows step by step.",
  },
  {
    q: "Is a laptop required for the classes?",
    a: "Yes, a laptop is required for practical sessions. If you don't have one, reach out to us before enrolling and we will help you plan around it.",
  },
  {
    q: "Will I get access to class recordings?",
    a: "Yes, every enrolled student receives recordings of sessions so you can revisit any topic at your pace.",
  },
  {
    q: "What happens if I miss a class?",
    a: "Recordings are shared after sessions, and our support team can help you catch up before the next class.",
  },
  {
    q: "Is there a refund policy?",
    a: "If you are unable to continue within the first two sessions for a genuine reason, contact our support team to review options under our refund policy.",
  },
  {
    q: "Will I receive a certificate after completion?",
    a: "Yes, an industry-recognized GyanHub certificate with online verification and instructor signature is issued on completion.",
  },
];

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
    caption: "Physical Class",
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

function InstantBookingForm({
  courseTitle,
  venue,
  bookingAmount,
  websitePrice,
  onSubmit,
}: {
  courseTitle: string;
  venue: string;
  bookingAmount: number;
  websitePrice: number;
  onSubmit: (details: { name: string; email: string; phone: string }) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  const submissionLock = useRef(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submissionLock.current) return;
    setError(null);

    if (name.trim().length < 3) {
      setError("Please enter your full name.");
      return;
    }
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      ["unknown@gmail.com", "student@example.com"].includes(email.trim().toLowerCase())
    ) {
      setError("Please enter a valid email address.");
      return;
    }
    if (phone.replace(/\D/g, "").length < 10) {
      setError("Please enter a valid 10-digit WhatsApp number.");
      return;
    }

    submissionLock.current = true;
    setRedirecting(true);
    try {
      await onSubmit({ name: name.trim(), email: email.trim(), phone: phone.trim() });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong processing your request. Please try again."
      );
      submissionLock.current = false;
      setRedirecting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Clear separation of Full Course Fee vs Amount Due Now */}
      <div className="rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-4">
        <p className="text-xs font-semibold text-[#12326B]">{courseTitle}</p>
        <p className="mt-0.5 text-xs text-[#5B6472]">{venue}</p>
        <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-[#DCE3ED] pt-3 text-sm">
          <div>
            <dt className="text-xs text-[#5B6472]">Full course fee</dt>
            <dd className="gh-num font-bold text-[#111827]">{formatNPR(websitePrice)}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#5B6472]">Amount due now (10%)</dt>
            <dd className="gh-num font-extrabold text-[#12326B]">{formatNPR(bookingAmount)}</dd>
          </div>
        </dl>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="offline-join-name" className="mb-1.5 block text-sm font-semibold text-[#111827]">
            Full name
          </label>
          <input
            id="offline-join-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="min-h-[48px] w-full rounded-lg border border-[#DCE3ED] bg-white px-3.5 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9]"
            placeholder="Your full name"
          />
        </div>
        <div>
          <label htmlFor="offline-join-email" className="mb-1.5 block text-sm font-semibold text-[#111827]">
            Email address
          </label>
          <input
            id="offline-join-email"
            type="email"
            required
            maxLength={254}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="min-h-[48px] w-full rounded-lg border border-[#DCE3ED] bg-white px-3.5 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9]"
            placeholder="you@example.com"
          />
        </div>
        <div>
          <label htmlFor="offline-join-phone" className="mb-1.5 block text-sm font-semibold text-[#111827]">
            WhatsApp number
          </label>
          <input
            id="offline-join-phone"
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="min-h-[48px] w-full rounded-lg border border-[#DCE3ED] bg-white px-3.5 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9]"
            placeholder="98XXXXXXXX"
          />
          <p className="mt-1 text-xs text-[#5B6472]">
            10-digit Nepal mobile number used for batch updates and receipts.
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] px-3 py-2 text-xs font-semibold text-[#991B1B]">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={redirecting}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#12326B] px-5 text-sm font-bold text-white transition-colors hover:bg-[#0C2350] disabled:opacity-60"
        >
          {redirecting ? "Preparing checkout…" : `Continue to ${formatNPR(bookingAmount)} booking deposit`}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}

export default function OfflineCourseDetailPage() {
  const params = useParams();
  const router = useRouter();
  const courseCode = decodeURIComponent(String(params?.courseCode ?? ""));

  const [course, setCourse] = useState<PhysicalCourse | null>(null);
  const [studentCount, setStudentCount] = useState<number>(0);
  const [reviews, setReviews] = useState<ReviewWithProfile[]>([]);
  const [avgRating, setAvgRating] = useState<number>(0);

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [showInstantModal, setShowInstantModal] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [activeVideo, setActiveVideo] = useState<{ url: string; title: string } | null>(null);

  // Coordinate Footer Back-to-top clearance above mobile sticky enrollment bar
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

  useEffect(() => {
    let active = true;
    async function fetchData() {
      setLoading(true);
      setNotFound(false);
      setStudentCount(0);
      setReviews([]);
      setAvgRating(0);

      const { data: courseData, error } = await supabase
        .from("physicalcourses")
        .select("*")
        .eq("course_code", courseCode)
        .eq("is_active", true)
        .maybeSingle();

      if (!active) return;
      if (error || !courseData) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      setCourse(courseData as PhysicalCourse);
      setLoading(false);

      if (courseData.syllabus_id) {
        const syllabusId = courseData.syllabus_id;
        try {
          const { data: certCount } = await publicCertificateCount([syllabusId]);
          if (active) setStudentCount(certCount || 0);
        } catch {
          // non-fatal
        }

        try {
          const { data: revsData } = await supabase
            .from("reviews")
            .select("id, overall_rating, testimonial, name")
            .eq("syllabus_id", syllabusId)
            .eq("status", "approved")
            .order("overall_rating", { ascending: false })
            .limit(10);

          if (!active) return;

          if (revsData && revsData.length > 0) {
            const { data: profilesData } = await supabase.rpc("registry_review_profiles", {
              course_id: syllabusId,
            });
            if (!active) return;
            const combinedReviews = revsData.map((r) => {
              const profile = profilesData?.find(
                (p: { review_id: string }) => p.review_id === String(r.id)
              );
              return {
                id: r.id,
                overall_rating: r.overall_rating || 5,
                testimonial: r.testimonial || "Great course!",
                name: profile?.full_name || r.name || "Verified Student",
                avatar_url: profile?.avatar_url || null,
                course: courseData.title,
              };
            });

            setReviews(combinedReviews);
            const sum = combinedReviews.reduce((acc, curr) => acc + curr.overall_rating, 0);
            setAvgRating(sum / combinedReviews.length);
          }
        } catch {
          // non-fatal
        }
      }
    }

    if (courseCode) void fetchData();
    return () => {
      active = false;
    };
  }, [courseCode]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F9FC] py-16" aria-busy="true" aria-label="Loading physical course">
        <div className="gh-container-public grid gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <div className="h-8 w-40 animate-pulse rounded bg-[#DCE3ED]" />
            <div className="h-12 w-3/4 animate-pulse rounded bg-[#DCE3ED]" />
            <div className="h-64 animate-pulse rounded-xl bg-white" />
          </div>
          <div className="h-80 animate-pulse rounded-xl bg-white lg:col-span-4" />
        </div>
      </div>
    );
  }

  if (notFound || !course) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center bg-[#F7F9FC] px-4 py-16">
        <div className="w-full max-w-md rounded-xl border border-[#DCE3ED] bg-white p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl bg-[#EEF4FD] text-[#12326B]">
            <FileWarning className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#111827]">
            Physical course unavailable
          </h1>
          <p className="mt-2 text-sm text-[#5B6472]">
            We could not find an active classroom batch for code{" "}
            <code className="rounded bg-[#F7F9FC] px-1.5 py-0.5 font-mono text-xs text-[#12326B]">
              {courseCode}
            </code>
            .
          </p>
          <Link
            href="/offline-class"
            className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#12326B] px-5 text-sm font-semibold text-white hover:bg-[#0C2350]"
          >
            Browse physical classes <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    );
  }

  const outcomes = extractOutcomes(course);
  const statusLabel = resolveStatusLabel(course.status);
  const heroImage = course.course_image_url || null;
  const venue = course.location || "Near Eyeplex Mall, New Baneshwor, Kathmandu";
  const websitePrice = course.discount_price ?? course.price;
  const bookingAmount = Math.round(websitePrice * 0.1);
  const discPct = discountPercent(course);

  const hasSeatLimit = typeof course.max_seats === "number" && course.max_seats > 0;
  const enrolled = course.enrolled_count ?? 0;
  const seatsLeft = hasSeatLimit ? Math.max(course.max_seats! - enrolled, 0) : null;
  const filledPct = hasSeatLimit ? Math.min((enrolled / course.max_seats!) * 100, 100) : 0;

  const classDetails = [
    { label: "Location", value: venue },
    { label: "Batch start", value: formatDate(course.start_date) },
    { label: "Class timing", value: course.timing || "To be announced" },
    { label: "Duration", value: course.duration_weeks ? `${course.duration_weeks} weeks` : "TBA" },
    { label: "Equipment", value: "Laptop required · classroom Wi-Fi provided" },
    { label: "Certificate", value: "Verifiable certificate on completion" },
  ];

  async function handleInstantBookingSubmit(details: {
    name: string;
    email: string;
    phone: string;
  }) {
    if (!course?.id) throw new Error("Course information unavailable.");

    await ensureGuestSession();

    const response = await fetch("/api/booking", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "physical",
        item: course.id,
        learner: details.name.trim(),
        address: details.email.trim().toLowerCase(),
        phone: details.phone.trim(),
      }),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || typeof data?.orderId !== "string" || !data.orderId) {
      throw new Error(
        "Your reservation could not be completed. Please try again or contact support."
      );
    }

    const redirectParams = new URLSearchParams({
      order_id: data.orderId,
      payment_mode: "deposit",
    });

    router.push(`/order?${redirectParams.toString()}`);
  }

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ_ITEMS.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };

  return (
    <div className="min-h-screen bg-[#F7F9FC] pb-24 text-[#111827] lg:pb-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />

      {/* Top Breadcrumb Bar */}
      <div className="border-b border-[#DCE3ED] bg-white">
        <div className="gh-container-public py-4">
          <Link
            href="/offline-class"
            className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-[#5B6472] hover:text-[#12326B]"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            All physical classes
          </Link>
        </div>
      </div>

      {/* Main 8 + 4 Grid */}
      <div className="gh-container-public py-8 sm:py-10">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Left Content Column */}
          <div className="min-w-0 space-y-8 lg:col-span-8">
            {/* Hero Summary Card */}
            <section className="overflow-hidden rounded-xl border border-[#DCE3ED] bg-white">
              <div className="relative aspect-[16/9] w-full border-b border-[#DCE3ED] bg-[#F7F9FC]">
                {heroImage ? (
                  <Image
                    src={heroImage}
                    alt={course.title}
                    fill
                    quality={75}
                    unoptimized={shouldBypassVercelOptimizer(heroImage)}
                    className="object-cover"
                    sizes="(max-width: 1024px) 640px, 768px"
                    priority
                  />
                ) : (
                  <CourseIllustration title={course.title} courseCode={course.course_code} />
                )}
              </div>

              <div className="p-6 sm:p-8">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[#12326B] px-2.5 py-1 font-mono text-xs font-semibold text-white">
                    {course.course_code ?? "Physical"}
                    {course.batch_no ? ` · Batch ${course.batch_no}` : ""}
                  </span>
                  <span className="rounded-md border border-[#DCE3ED] bg-[#F7F9FC] px-2.5 py-1 text-xs font-semibold text-[#5B6472]">
                    {course.category}
                  </span>
                  {statusLabel && (
                    <span className="rounded-md border border-[#BBF7D0] bg-[#DCFCE7] px-2.5 py-1 text-xs font-semibold text-[#166534]">
                      {statusLabel}
                    </span>
                  )}
                </div>

                <h1 className="text-2xl font-extrabold tracking-tight text-[#111827] sm:text-4xl">
                  {course.title}
                </h1>

                <p className="mt-3 text-sm leading-relaxed text-[#5B6472] sm:text-base">
                  {course.description ||
                    "Hands-on classroom training at New Baneshwor with practical exercises, session recordings, and a verifiable completion certificate."}
                </p>

                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setShowInstantModal(true)}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-[#12326B] px-6 text-sm font-bold text-white transition-colors hover:bg-[#0C2350]"
                  >
                    Reserve seat · {formatNPR(bookingAmount)} deposit
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                  {course.syllabus_id && (
                    <Link
                      href={`/syllabus/${course.syllabus_id}`}
                      className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-[#DCE3ED] bg-white px-5 text-sm font-semibold text-[#12326B] hover:bg-[#EEF4FD]"
                    >
                      <BookOpen className="h-4 w-4" aria-hidden="true" />
                      View syllabus
                    </Link>
                  )}
                </div>

                {/* Verified counts only (placed below CTA to avoid post-hydration CTA shift) */}
                {(studentCount > 0 || avgRating > 0) && (
                  <div className="mt-5 flex flex-wrap items-center gap-6 border-t border-[#DCE3ED] pt-4 text-sm">
                    {studentCount > 0 && (
                      <div>
                        <span className="gh-num block text-lg font-extrabold text-[#12326B]">
                          {studentCount.toLocaleString("en-NP")}
                        </span>
                        <span className="text-xs text-[#5B6472]">Certified learners</span>
                      </div>
                    )}
                    {avgRating > 0 && (
                      <div>
                        <span className="gh-num block text-lg font-extrabold text-[#12326B]">
                          {avgRating.toFixed(1)}/5
                        </span>
                        <span className="text-xs text-[#5B6472]">
                          Average rating ({reviews.length} reviews)
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Course Overview (renamed from "Course Blueprint") */}
            <section className="rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-8">
              <p className="gh-eyebrow">Classroom Details</p>
              <h2 className="mt-2 text-xl font-extrabold text-[#111827] sm:text-2xl">
                Course overview
              </h2>
              <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {classDetails.map((d) => (
                  <div
                    key={d.label}
                    className="rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] p-4"
                  >
                    <dt className="text-xs font-semibold uppercase tracking-wider text-[#5B6472]">
                      {d.label}
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-[#111827]">{d.value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* Curriculum Breakdown */}
            {outcomes.length > 0 && (
              <section
                id="learn"
                className="scroll-mt-24 rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-8"
              >
                <p className="gh-eyebrow">Modules</p>
                <h2 className="mt-2 text-xl font-extrabold text-[#111827] sm:text-2xl">
                  Curriculum breakdown
                </h2>
                <ol className="mt-5 divide-y divide-[#DCE3ED] border-t border-[#DCE3ED]">
                  {outcomes.map((outcome, i) => (
                    <li key={i} className="flex items-start gap-3.5 py-3.5 text-sm sm:text-base">
                      <span className="gh-num mt-0.5 shrink-0 rounded bg-[#EEF4FD] px-2 py-0.5 font-mono text-xs font-bold text-[#12326B]">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span className="leading-relaxed text-[#111827]">{outcome}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {/* Finding Our Centre — kept right beside schedule & curriculum */}
            <section className="rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-8">
              <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-2">
                <div>
                  <p className="gh-eyebrow">Kathmandu Campus</p>
                  <h2 className="mt-2 text-xl font-extrabold text-[#111827]">
                    Finding our centre
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#5B6472]">
                    {venue}. Easy to reach via public transit, with dedicated nearby parking for
                    two-wheelers.
                  </p>
                  <div className="mt-5 flex flex-wrap gap-2.5">
                    <a
                      href="https://www.google.com/maps/place/Gyan+Hub+Pvt.+Ltd/@27.6920528,85.3336796,17z"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#12326B] px-4 text-xs font-semibold text-white hover:bg-[#0C2350]"
                    >
                      <MapPin size={15} aria-hidden="true" />
                      Open in Maps
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveVideo({ url: PARKING_VIDEO_URL, title: "Parking Guide" })
                      }
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] px-4 text-xs font-semibold text-[#111827] hover:border-[#2563C9]"
                    >
                      <PlayCircle size={15} aria-hidden="true" />
                      Watch parking guide
                    </button>
                  </div>
                </div>
                <div className="aspect-video w-full overflow-hidden rounded-lg border border-[#DCE3ED] bg-[#E6ECF5]">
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
                </div>
              </div>
            </section>

            {/* Instructor */}
            {course.instructor_name && (
              <section className="rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-8">
                <p className="gh-eyebrow">Instructor</p>
                <div className="mt-4 flex flex-col items-start gap-5 sm:flex-row">
                  <div className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#DCE3ED] bg-[#12326B] text-white">
                    {course.instructor_image_url ? (
                      <Image
                        src={course.instructor_image_url}
                        alt={course.instructor_name}
                        fill
                        quality={75}
                        unoptimized={shouldBypassVercelOptimizer(course.instructor_image_url)}
                        className="object-cover"
                        sizes="96px"
                      />
                    ) : (
                      <span className="text-xl font-bold">{initials(course.instructor_name)}</span>
                    )}
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-[#111827]">
                      {course.instructor_name}
                    </h2>
                    <p className="mt-1 text-xs font-semibold text-[#2563C9]">
                      {course.category} instructor · Practicing engineer
                    </p>
                    <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-[#5B6472]">
                      {course.tutor_bio ||
                        "Guides practical, project-based classroom sessions grounded in workflows used in Nepal's engineering offices."}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* Past Classroom Photos — static keyboard-scrollable strip */}
            <section className="rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-8">
              <h2 className="text-lg font-extrabold text-[#111827]">Classroom photos</h2>
              <div
                tabIndex={0}
                role="region"
                aria-label="Classroom photos"
                className="gh-table-region mt-4 flex gap-3.5 pb-2"
              >
                {GLIMPSE_PHOTOS.map((photo) => (
                  <figure
                    key={photo.url}
                    className="w-60 shrink-0 overflow-hidden rounded-lg border border-[#DCE3ED] bg-[#F7F9FC]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.url}
                      alt={photo.caption}
                      className="aspect-[16/10] w-full object-cover"
                      loading="lazy"
                    />
                    <figcaption className="px-3 py-2 text-xs font-medium text-[#111827]">
                      {photo.caption}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </section>

            {/* Approved Reviews */}
            {reviews.length > 0 && (
              <section className="rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-8">
                <h2 className="text-xl font-extrabold text-[#111827]">Past student reviews</h2>
                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {reviews.slice(0, 6).map((review) => (
                    <article
                      key={review.id}
                      className="flex flex-col rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] p-4"
                    >
                      <div
                        role="img"
                        className="mb-2 flex gap-0.5 text-[#F26B1D]"
                        aria-label={`${review.overall_rating} out of 5 stars`}
                      >
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            size={14}
                            fill={i < review.overall_rating ? "currentColor" : "none"}
                            className={i < review.overall_rating ? "" : "text-[#DCE3ED]"}
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                      <p className="flex-1 text-sm leading-relaxed text-[#111827]">
                        &ldquo;{review.testimonial}&rdquo;
                      </p>
                      <p className="mt-3 text-xs font-semibold text-[#12326B]">{review.name}</p>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {/* Accessible FAQ Accordion — React state synced to aria-expanded */}
            <section className="rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-8">
              <h2 className="text-xl font-extrabold text-[#111827]">
                Frequently asked questions
              </h2>
              <div className="mt-4 divide-y divide-[#DCE3ED] border-t border-[#DCE3ED]">
                {FAQ_ITEMS.map((item, i) => {
                  const isOpen = openFaqIdx === i;
                  const panelId = `offline-faq-panel-${i}`;
                  return (
                    <div key={item.q}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => setOpenFaqIdx(isOpen ? null : i)}
                        className="flex min-h-[52px] w-full items-center justify-between gap-4 py-3.5 text-left text-sm font-semibold text-[#111827] hover:text-[#12326B]"
                      >
                        <span>{item.q}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-[#5B6472] transition-transform ${
                            isOpen ? "rotate-180" : ""
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                      {isOpen && (
                        <div
                          id={panelId}
                          className="pb-4 pr-6 text-sm leading-relaxed text-[#5B6472]"
                        >
                          {item.a}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right Sticky Fee & Enrollment Rail */}
          <aside className="lg:sticky lg:top-24 lg:col-span-4">
            <div className="rounded-xl border border-[#DCE3ED] bg-white p-6 shadow-[0_6px_24px_rgba(18,50,107,0.06)]">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6472]">
                Fee summary
              </p>

              {/* Separate Full Course Fee vs Booking Amount Due Now */}
              <div className="mt-3 space-y-3 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-4">
                <div>
                  <span className="text-xs font-medium text-[#5B6472]">Full course fee</span>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                    <span className="gh-num text-2xl font-extrabold text-[#111827]">
                      {formatNPR(websitePrice)}
                    </span>
                    {course.discount_price && course.discount_price < course.price && (
                      <span className="gh-num text-xs text-[#5B6472] line-through">
                        {formatNPR(course.price)}
                      </span>
                    )}
                    {discPct !== null && (
                      <span className="rounded bg-[#FFF7ED] px-1.5 py-0.5 text-[11px] font-semibold text-[#B44209]">
                        Save {discPct}%
                      </span>
                    )}
                  </div>
                </div>

                <div className="border-t border-[#DCE3ED] pt-3">
                  <span className="text-xs font-semibold text-[#12326B]">
                    Amount due now (10% seat deposit)
                  </span>
                  <p className="gh-num mt-0.5 text-xl font-extrabold text-[#12326B]">
                    {formatNPR(bookingAmount)}
                  </p>
                  <p className="mt-0.5 text-xs text-[#5B6472]">
                    Remaining balance ({formatNPR(websitePrice - bookingAmount)}) payable at class
                    start.
                  </p>
                </div>
              </div>

              {hasSeatLimit && seatsLeft !== null && (
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                    <span className="gh-num text-[#5B6472]">
                      {enrolled}/{course.max_seats} enrolled
                    </span>
                    <span className="gh-num text-[#166534]">{seatsLeft} seats left</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EEF4FD]">
                    <div
                      className="h-full rounded-full bg-[#12326B]"
                      style={{ width: `${filledPct}%` }}
                    />
                  </div>
                </div>
              )}

              <dl className="mt-5 space-y-2.5 border-t border-[#DCE3ED] pt-4 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="flex items-center gap-1.5 text-[#5B6472]">
                    <Calendar size={14} aria-hidden="true" /> Starts
                  </dt>
                  <dd className="font-semibold text-[#111827]">{formatDate(course.start_date)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="flex items-center gap-1.5 text-[#5B6472]">
                    <Clock size={14} aria-hidden="true" /> Timing
                  </dt>
                  <dd className="text-right font-semibold text-[#111827]">
                    {course.timing || "TBA"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="flex items-center gap-1.5 text-[#5B6472]">
                    <CheckCircle2 size={14} aria-hidden="true" /> Duration
                  </dt>
                  <dd className="font-semibold text-[#111827]">
                    {course.duration_weeks ? `${course.duration_weeks} weeks` : "TBA"}
                  </dd>
                </div>
              </dl>

              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowInstantModal(true)}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#12326B] px-5 text-sm font-bold text-white transition-colors hover:bg-[#0C2350]"
                >
                  Reserve seat <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <a
                  href={`https://wa.me/${WHATSAPP_NUMBER}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#DCE3ED] bg-white px-5 text-sm font-semibold text-[#111827] hover:bg-[#F7F9FC]"
                >
                  <MessageCircle className="h-4 w-4 text-[#166534]" aria-hidden="true" />
                  Ask on WhatsApp
                </a>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* Mobile Sticky Bottom Dock */}
      <div
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#DCE3ED] bg-white/95 px-4 py-3 backdrop-blur-md lg:hidden"
        style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#5B6472]">
              Due now (10%): <strong className="gh-num text-[#12326B]">{formatNPR(bookingAmount)}</strong>
            </p>
            <p className="gh-num text-xs text-[#5B6472]">
              Full fee {formatNPR(websitePrice)} · Starts {formatDateShort(course.start_date)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowInstantModal(true)}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg bg-[#12326B] px-4 text-sm font-bold text-white hover:bg-[#0C2350]"
          >
            Reserve seat <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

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

      {/* Native <dialog> Booking Modal */}
      <Modal
        open={showInstantModal}
        onClose={() => setShowInstantModal(false)}
        title="Reserve classroom seat"
        subtitle="New Baneshwor Physical Batch"
        size="sm"
      >
        <InstantBookingForm
          courseTitle={course.title}
          venue={venue}
          bookingAmount={bookingAmount}
          websitePrice={websitePrice}
          onSubmit={handleInstantBookingSubmit}
        />
      </Modal>
    </div>
  );
}
