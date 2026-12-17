import { publicRecordingFields } from "@/lib/recording-catalog";
import React from "react";
import { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  Clock,
  CheckCircle2,
  ShoppingCart,
  ExternalLink,
  BarChart,
  BookOpen,
  ShieldCheck,
  Infinity as InfinityIcon,
  Award,
  ChevronDown,
  HelpCircle,
  FileText,
  ChevronLeft,
} from "lucide-react";
import { CourseIllustration } from "@/components/ui/CourseIllustration";
import { BottomDockOffset } from "@/components/ui/BottomDockOffset";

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
  demo_video_url: string | null;
  syllabus_url: string | null;
  learning_outcomes: unknown;
  faqs: unknown;
  is_active: boolean | null;
}

interface PageProps {
  params: Promise<{ courseName: string }>;
}

const formatCurrency = (amount: number | string) => {
  const num = Number(amount) || 0;
  return `NPR ${Math.round(num).toLocaleString("en-NP")}`;
};

const calculateSalePrice = (fee: number | string, discount: number | null) => {
  const numericFee = Number(fee) || 0;
  const activeDiscount = Number(discount) || 0;
  return numericFee - (numericFee * activeDiscount) / 100;
};

const getLearningOutcomes = (data: unknown): string[] => {
  if (!data) return [];
  if (Array.isArray(data)) return data.map(String).filter(Boolean);
  if (typeof data === "object" && data !== null) {
    const rec = data as { learning_outcomes?: unknown };
    if (Array.isArray(rec.learning_outcomes)) {
      return rec.learning_outcomes.map(String).filter(Boolean);
    }
  }
  return [];
};

const getFaqs = (data: unknown): { question: string; answer: string }[] => {
  if (!data) return [];
  const arr = Array.isArray(data)
    ? data
    : typeof data === "object" &&
      data !== null &&
      Array.isArray((data as { faqs?: unknown }).faqs)
    ? ((data as { faqs: unknown[] }).faqs)
    : [];
  return arr.filter(
    (item): item is { question: string; answer: string } =>
      Boolean(item) &&
      typeof item === "object" &&
      typeof (item as { question?: unknown }).question === "string" &&
      typeof (item as { answer?: unknown }).answer === "string"
  );
};

const getYouTubeEmbedUrl = (url: string | null) => {
  if (!url) return null;
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  return match && match[2].length === 11
    ? `https://www.youtube.com/embed/${match[2]}?autoplay=0&rel=0`
    : null;
};

const parseDescription = (desc: string | null) => {
  if (!desc) return [];
  return desc
    .split("\n")
    .map((line) => line.replace(/✔️|✔/g, "").trim())
    .filter((line) => line.length > 0);
};

async function getCourse(rawCourseName: string): Promise<RecordingCourse | null> {
  const supabase = createClient();

  let searchName = rawCourseName;
  try {
    searchName = decodeURIComponent(rawCourseName);
  } catch {
    // already decoded
  }

  const { data, error } = await supabase
    .from("recordings")
    .select(publicRecordingFields)
    .eq("is_active", true)
    .ilike("course_name", searchName.replace(/[\\%_]/g, (char) => "\\" + char))
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return data as RecordingCourse;
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const resolvedParams = await props.params;
  const course = await getCourse(resolvedParams.courseName);

  if (!course) {
    return { title: "Course Not Found" };
  }

  const plainDescription = course.description
    ? course.description.replace(/✔️|\n/g, " ").substring(0, 160) + "..."
    : `Enroll in ${course.course_name} today.`;

  return {
    title: `${course.course_name} | Recorded Course`,
    alternates: { canonical: "/recording/" + resolvedParams.courseName },
    description: plainDescription,
    openGraph: {
      title: course.course_name,
      description: plainDescription,
      images: course.cover_pic_url ? [{ url: course.cover_pic_url }] : [],
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: course.course_name,
      description: plainDescription,
      images: course.cover_pic_url ? [course.cover_pic_url] : [],
    },
  };
}

export default async function RecordingDetailPage(props: PageProps) {
  const resolvedParams = await props.params;
  const course = await getCourse(resolvedParams.courseName);

  if (!course) {
    notFound();
  }

  const extractedOutcomes = getLearningOutcomes(course.learning_outcomes);
  const extractedFaqs = getFaqs(course.faqs);
  const activeDiscount = course.discount || 0;
  const salePrice = calculateSalePrice(course.standard_fee, activeDiscount);
  const embedUrl = getYouTubeEmbedUrl(course.demo_video_url);
  const orderUrl = `/order?type=recording&courseName=${encodeURIComponent(course.course_name)}`;

  return (
    <div className="min-h-screen bg-[#F7F9FC] pb-28 text-[#111827] md:pb-16">
      <div className="border-b border-[#DCE3ED] bg-white">
        <div className="gh-container-public py-4">
          <Link
            href="/recording"
            className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-[#5B6472] hover:text-[#12326B]"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            All recorded courses
          </Link>
        </div>
      </div>

      <div className="gh-container-public py-6 sm:py-10">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Left Content Column */}
          <div className="min-w-0 space-y-6 lg:col-span-8">
            <div className="overflow-hidden rounded-xl border border-[#DCE3ED] bg-white">
              <div className="relative aspect-video w-full border-b border-[#DCE3ED] bg-[#0D2350]">
                {embedUrl ? (
                  <iframe
                    src={embedUrl}
                    title={`${course.course_name} preview video`}
                    className="absolute inset-0 h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : course.cover_pic_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={course.cover_pic_url}
                    alt={course.course_name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <CourseIllustration title={course.course_name} />
                )}
              </div>

              <div className="p-6 sm:p-8">
                <div className="mb-3 flex flex-wrap gap-2">
                  <span className="rounded-md bg-[#12326B] px-2.5 py-1 text-xs font-semibold text-white">
                    Self-paced recording
                  </span>
                  {course.category && (
                    <span className="rounded-md border border-[#DCE3ED] bg-[#EEF4FD] px-2.5 py-1 text-xs font-semibold text-[#12326B]">
                      {course.category}
                    </span>
                  )}
                  {course.difficulty_level && (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3ED] bg-[#F7F9FC] px-2.5 py-1 text-xs font-medium text-[#5B6472]">
                      <BarChart size={13} aria-hidden="true" />
                      {course.difficulty_level}
                    </span>
                  )}
                </div>

                <h1 className="text-balance text-2xl font-extrabold tracking-tight text-[#111827] sm:text-4xl">
                  {course.course_name}
                </h1>

                {course.description && (
                  <div className="mt-6 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-5">
                    <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#5B6472]">
                      Included in this recording
                    </h2>
                    <ul className="grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2">
                      {parseDescription(course.description).map((feature, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-sm text-[#111827]">
                          <CheckCircle2
                            size={16}
                            className="mt-0.5 shrink-0 text-[#166534]"
                            aria-hidden="true"
                          />
                          <span className="leading-relaxed">{feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {extractedOutcomes.length > 0 && (
                  <div className="mt-8">
                    <h2 className="mb-4 flex items-center gap-2 text-lg font-extrabold text-[#111827]">
                      <Award size={18} className="text-[#12326B]" aria-hidden="true" />
                      What you will learn
                    </h2>
                    <ol className="space-y-2.5">
                      {extractedOutcomes.map((outcome, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-3 rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] p-4"
                        >
                          <span className="gh-num flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#EEF4FD] font-mono text-xs font-bold text-[#12326B]">
                            {idx + 1}
                          </span>
                          <p className="text-sm leading-relaxed text-[#111827]">{outcome}</p>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Checkout & FAQ Rail */}
          <aside className="space-y-6 lg:sticky lg:top-24 lg:col-span-4">
            <div className="rounded-xl border border-[#DCE3ED] bg-white p-6 shadow-[0_6px_24px_rgba(18,50,107,0.06)]">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#2563C9]">
                Self-paced recording
              </p>

              <div className="mt-2">
                <p className="text-xs font-medium text-[#5B6472]">Recording fee</p>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-2.5">
                  <span className="gh-num text-3xl font-extrabold text-[#12326B]">
                    {formatCurrency(salePrice)}
                  </span>
                  {activeDiscount > 0 && (
                    <span className="gh-num text-sm text-[#5B6472] line-through">
                      {formatCurrency(course.standard_fee)}
                    </span>
                  )}
                </div>
                {activeDiscount > 0 && (
                  <p className="mt-1 text-xs font-semibold text-[#B44209]">
                    {activeDiscount}% off standard fee
                  </p>
                )}
              </div>

              <Link
                href={orderUrl}
                className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#12326B] px-5 text-sm font-bold text-white transition-colors hover:bg-[#0C2350]"
              >
                <ShoppingCart size={16} aria-hidden="true" />
                Buy recording
              </Link>

              {course.syllabus_url && course.syllabus_url !== "#" && (
                <a
                  href={course.syllabus_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`View full syllabus for ${course.course_name} (opens in new tab)`}
                  className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#DCE3ED] bg-white px-4 text-sm font-semibold text-[#111827] hover:bg-[#F7F9FC]"
                >
                  <BookOpen size={15} aria-hidden="true" />
                  View syllabus
                  <ExternalLink size={13} className="text-[#5B6472]" aria-hidden="true" />
                </a>
              )}

              <ul className="mt-6 space-y-3 border-t border-[#DCE3ED] pt-5 text-sm text-[#5B6472]">
                <li className="flex items-center gap-2.5">
                  <Clock size={16} className="shrink-0 text-[#12326B]" aria-hidden="true" />
                  <span>{course.course_hours} hours of HD recorded lessons</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <InfinityIcon size={16} className="shrink-0 text-[#12326B]" aria-hidden="true" />
                  <span>Full lifetime access on demand</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <ShieldCheck size={16} className="shrink-0 text-[#166534]" aria-hidden="true" />
                  <span>Verified checkout &amp; invoice receipt</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <FileText size={16} className="mt-0.5 shrink-0 text-[#12326B]" aria-hidden="true" />
                  <span>Includes class notes, sheets, and sample project files</span>
                </li>
              </ul>
            </div>

            {extractedFaqs.length > 0 && (
              <div className="rounded-xl border border-[#DCE3ED] bg-white p-6">
                <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-[#111827]">
                  <HelpCircle size={17} className="text-[#12326B]" aria-hidden="true" />
                  Questions &amp; answers
                </h2>
                <div className="space-y-2.5">
                  {extractedFaqs.map((faq, idx) => (
                    <details
                      key={idx}
                      className="group overflow-hidden rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] [&_summary::-webkit-details-marker]:hidden"
                    >
                      <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold text-[#111827] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563C9]">
                        <span className="leading-snug">{faq.question}</span>
                        <ChevronDown
                          size={15}
                          className="shrink-0 text-[#5B6472] transition-transform group-open:rotate-180"
                          aria-hidden="true"
                        />
                      </summary>
                      <div className="border-t border-[#DCE3ED] bg-white px-4 py-3 text-sm leading-relaxed text-[#5B6472] whitespace-pre-line">
                        {faq.answer}
                      </div>
                    </details>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>

      {/* Mobile Sticky CTA — identical verb ("Buy recording") & exact price as desktop */}
      <BottomDockOffset offset="76px" maxWidth={768} />
      <div
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#DCE3ED] bg-white/95 px-4 py-3 backdrop-blur-md md:hidden"
        style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium text-[#5B6472]">Self-paced recording</p>
            <div className="flex items-baseline gap-2">
              <span className="gh-num text-lg font-extrabold text-[#12326B]">
                {formatCurrency(salePrice)}
              </span>
              {activeDiscount > 0 && (
                <span className="gh-num text-xs text-[#5B6472] line-through">
                  {formatCurrency(course.standard_fee)}
                </span>
              )}
            </div>
          </div>

          <Link
            href={orderUrl}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#12326B] px-5 text-sm font-bold text-white hover:bg-[#0C2350]"
          >
            <ShoppingCart size={15} aria-hidden="true" />
            Buy recording
          </Link>
        </div>
      </div>
    </div>
  );
}
