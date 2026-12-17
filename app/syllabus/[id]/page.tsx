import React from 'react';
import Script from 'next/script';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import {
  ArrowLeft,
  Clock,
  BarChart,
  CheckCircle,
  BookOpen,
  PlayCircle,
  User,
  Download,
  MessageCircle,
  Star,
  ChevronDown,
  ListChecks,
  BadgeCheck,
  MessagesSquare,
  CalendarClock,
} from 'lucide-react';

// --- DATABASE SETUP ---
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const supabase = createClient(supabaseUrl, supabaseKey);

// --- TYPES ---
interface TopicDay {
  day: number | string;
  title: string;
  topics: string[];
}

interface SyllabusSection {
  title: string;
  days: TopicDay[];
}

interface SyllabusData {
  sections: SyllabusSection[];
}

interface Tutor {
  id: number;
  name: string | null;
  designation: string | null;
  signature_url: string | null;
  tutor_pic_url: string | null;
  tutor_bio: string | null;
}

interface Course {
  id: string;
  course_code: string;
  title: string;
  category: string | null;
  difficulty_level: string | null;
  description: string | null;
  duration: string;
  timing: string | null;
  start_datetime: string | null;
  cover_pic: string | null;
  demo_video_url: string | null;
  learning_outcomes: string[] | null;
  syllabus: SyllabusData | null;
  tutor_id?: number | null;
  tutor_name: string | null;
  tutor_pic_url: string | null;
  tutor_bio: string | null;
}

interface Review {
  id: string;
  name: string | null;
  overall_rating: number | null;
  tutor_rating: number | null;
  content_rating: number | null;
  skill_improvement_rating: number | null;
  materials_rating: number | null;
  liked_most: string | null;
  testimonial: string | null;
  would_recommend: string | null;
  created_at: string;
}

// --- HELPER FUNCTIONS ---
function getYouTubeEmbedUrl(url: string | null) {
  if (!url) return null;
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  return match && match[2].length === 11
    ? `https://www.youtube.com/embed/${match[2]}?rel=0&modestbranding=1`
    : null;
}

// 🔒 Escape any DB-sourced string before it is ever concatenated into raw HTML
// (used only for the PDF-export path, which sets innerHTML on the client).
function escapeHtml(input: unknown): string {
  const str = input === null || input === undefined ? '' : String(input);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function slugify(input: string, fallback: string): string {
  const s = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || fallback;
}

// 🟢 SMART JSON PARSER: Fixes mismatched or "undefined" database JSON
function normalizeSyllabus(raw: any): SyllabusData | null {
  if (!raw) return null;

  let data = raw;

  while (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch (e) {
      break;
    }
  }

  let sectionsArray: any[] = [];
  if (data && Array.isArray(data.sections)) {
    sectionsArray = data.sections;
  } else if (Array.isArray(data)) {
    if (data[0] && (data[0].days || data[0].sections || data[0].title)) {
      sectionsArray = data;
    } else {
      sectionsArray = [{ title: 'Course Curriculum', days: data }];
    }
  }

  if (sectionsArray.length === 0) return null;

  const normalizedSections: SyllabusSection[] = sectionsArray.map((sec: any, sIdx: number) => {
    let daysArray: any[] = [];
    if (Array.isArray(sec.days)) daysArray = sec.days;
    else if (Array.isArray(sec.topics)) daysArray = [sec];

    const normalizedDays: TopicDay[] = daysArray.map((d: any, dIdx: number) => {
      let topicsArray: any[] = [];
      if (Array.isArray(d.topics)) topicsArray = d.topics;
      else if (typeof d.topics === 'string') topicsArray = [d.topics];
      else if (Array.isArray(d.items)) topicsArray = d.items;
      else topicsArray = ['Topic details provided in class'];

      return {
        day: d.day || dIdx + 1,
        title: d.title || d.name || `Topic ${dIdx + 1}`,
        topics: topicsArray.map(t => (typeof t === 'string' ? t : t.title || t.name || 'Content Segment')),
      };
    });

    return {
      title: sec.title || sec.module || sec.name || `Module ${sIdx + 1}`,
      days: normalizedDays,
    };
  });

  return { sections: normalizedSections };
}

// --- REAL DATA FETCHING FROM SYLLABI_V2 ---
async function getCourseAndTutorData(courseCode: string): Promise<{ course: Course | null; tutor: Tutor | null }> {
  const decodedCode = decodeURIComponent(courseCode).trim();
  const isNumeric = /^\d+$/.test(decodedCode);

  let query = supabase.from('syllabi_v2').select(`*, online_tutors (*)`);

  if (isNumeric) {
    query = query.or(`id.eq.${Number(decodedCode)},course_code.ilike.${decodedCode}`);
  } else {
    query = query.ilike('course_code', decodedCode);
  }

  const { data: syllabusData, error: courseError } = await query.maybeSingle();

  if (courseError || !syllabusData) {
    return { course: null, tutor: null };
  }

  const tutorData = Array.isArray(syllabusData.online_tutors)
    ? syllabusData.online_tutors[0]
    : syllabusData.online_tutors;

  const safeSyllabus = normalizeSyllabus(syllabusData.syllabus_content);

  const mappedCourse: Course = {
    id: syllabusData.id.toString(),
    course_code: syllabusData.course_code,
    title: syllabusData.name || '',
    category: syllabusData.category || null,
    difficulty_level: syllabusData.difficulty_level || null,
    description: syllabusData.description || null,
    duration: syllabusData.duration || 'TBA',
    timing: syllabusData.timing || null,
    start_datetime: syllabusData.start_datetime || null,
    cover_pic: syllabusData.cover_pic || null,
    demo_video_url: syllabusData.demo_video_url || null,
    learning_outcomes: syllabusData.learning_outcomes || null,
    syllabus: safeSyllabus,
    tutor_id: syllabusData.tutor_id || null,
    tutor_name: tutorData?.name || null,
    tutor_pic_url: tutorData?.tutor_pic_url || null,
    tutor_bio: tutorData?.tutor_bio || null,
  };

  return { course: mappedCourse, tutor: tutorData };
}

// --- REAL REVIEWS FROM public.reviews ---
function avgOf(reviews: Review[], key: keyof Review): number {
  const vals = reviews
    .map(r => r[key])
    .filter((v): v is number => typeof v === 'number');
  if (!vals.length) return 0;
  return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
}

async function getReviews(syllabusId: number): Promise<{ reviews: Review[]; avg: number; count: number }> {
  const { data, error } = await supabase
    .from('reviews')
    .select(
      'id, name, overall_rating, tutor_rating, content_rating, skill_improvement_rating, materials_rating, liked_most, testimonial, would_recommend, created_at'
    )
    .eq('syllabus_id', syllabusId)
    .eq('status', 'approved')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error || !data || data.length === 0) {
    return { reviews: [], avg: 0, count: 0 };
  }

  const rated = data.filter(r => typeof r.overall_rating === 'number');
  const avg = rated.length ? avgOf(data, 'overall_rating') : 0;

  return { reviews: data, avg, count: rated.length };
}

// --- SEO METADATA ---
export async function generateMetadata({ params }: { params: Promise<any> }): Promise<Metadata> {
  const resolvedParams = await params;
  const urlParam = resolvedParams.courseCode || resolvedParams.id;
  if (!urlParam) return {};

  const { course } = await getCourseAndTutorData(urlParam);
  if (!course) return {};

  const title = `${course.title} — Syllabus & Reviews`;
  const description = course.description
    ? course.description.slice(0, 155)
    : `Full day-wise syllabus for ${course.title}. Duration: ${course.duration}.`;

  return {
    title,
    alternates: { canonical: "/syllabus/" + resolvedParams.id },
    description,
    openGraph: {
      title,
      description,
      images: course.cover_pic ? [course.cover_pic] : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: course.cover_pic ? [course.cover_pic] : undefined,
    },
  };
}

// --- GENERATE HTML CONTENT FOR PDF COMPILER (all interpolated values escaped) ---
function generateSyllabusHTML(
  course: Course,
  syllabusData: SyllabusData | null,
  tutorName: string,
  tutorDesignation: string,
  tutorSignature: string | null | undefined
) {
  let htmlSyllabusContent = '';

  if (syllabusData && syllabusData.sections && syllabusData.sections.length > 0) {
    syllabusData.sections.forEach(section => {
      htmlSyllabusContent += `<div class="pdf-avoid-break" style="page-break-inside: avoid; break-inside: avoid;"><h3 style="color: #0f172a; border-bottom: 2px solid #cbd5e1; padding-bottom: 5px; margin-top: 25px; font-size: 18px;">${escapeHtml(
        section.title
      )}</h3></div>`;
      section.days.forEach(day => {
        htmlSyllabusContent += `
          <div class="pdf-avoid-break" style="margin-bottom: 15px; padding-left: 15px; border-left: 3px solid #0d9488; page-break-inside: avoid; break-inside: avoid;">
            <h4 style="margin: 0 0 5px 0; color: #334155; font-size: 16px;">Day ${escapeHtml(day.day)}: ${escapeHtml(
          day.title
        )}</h4>
            <ul style="margin: 0; padding-left: 20px; color: #475569; font-size: 14px;">
              ${day.topics
                .map(
                  topic =>
                    `<li style="margin-bottom: 4px; page-break-inside: avoid; break-inside: avoid;">${escapeHtml(
                      topic
                    )}</li>`
                )
                .join('')}
            </ul>
          </div>
        `;
      });
    });
  } else {
    htmlSyllabusContent = `<p>No syllabus data available.</p>`;
  }

  const safeSignatureUrl = tutorSignature ? escapeHtml(tutorSignature) : null;

  const signatureHtml = `
    <div class="pdf-avoid-break" style="margin-top: 50px; text-align: right; page-break-inside: avoid; break-inside: avoid;">
      ${
        safeSignatureUrl
          ? `<img src="${safeSignatureUrl}" alt="Signature" style="max-height: 60px; display: inline-block; margin-bottom: 10px;" crossorigin="anonymous" /><br/>`
          : ''
      }
      <span style="font-weight: bold; color: #0f172a; font-size: 16px; display: block;">${escapeHtml(
        tutorName
      )}</span>
      <span style="color: #475569; font-size: 14px; display: block;">${escapeHtml(tutorDesignation)}</span>
    </div>
  `;

  return `
    <div style="font-family: 'Helvetica Neue', Arial, sans-serif; color: #333; line-height: 1.5; padding: 0px; background: #ffffff;">
        <div style="text-align: center; border-bottom: 2px solid #eee; padding-bottom: 15px; margin-bottom: 20px;">
            <img style="height: 140px; margin: 0 auto 15px auto; display: block;" src="https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/GyanHub_logo_website-removebg-preview__1_-removebg-preview.webp" alt="Company Logo" crossorigin="anonymous" />
            <h1 style="margin: 0 0 10px 0; color: #0f172a; font-size: 24px;">"${escapeHtml(course.title)}"</h1>
            <p style="color: #0d9488; font-weight: bold; margin: 0; font-size: 14px;">Course Duration: ${escapeHtml(
              course.duration
            )}</p>
        </div>
        <div style="padding: 5px 0;">
            ${htmlSyllabusContent}
            ${signatureHtml}
        </div>
    </div>`;
}

// --- SMALL STAR RATING SUB-COMPONENT (server-rendered, animated via CSS + IntersectionObserver) ---
function StarRating({ value, size = 16, animate = false }: { value: number; size?: number; animate?: boolean }) {
  const rounded = Math.round(value);
  return (
    <div className={`flex text-amber-400 ${animate ? 'stars-animate' : ''}`} aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map(i => (
        <Star
          key={i}
          size={size}
          fill={i <= rounded ? 'currentColor' : 'none'}
          className={`${i <= rounded ? '' : 'text-slate-300'} ${animate ? 'star-item' : ''}`}
          style={animate ? ({ transitionDelay: `${i * 60}ms` } as React.CSSProperties) : undefined}
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

// --- MAIN PAGE COMPONENT ---
export default async function CourseSyllabusPage({ params }: { params: Promise<any> }) {
  const resolvedParams = await params;
  const urlParam = resolvedParams.courseCode || resolvedParams.id;

  if (!urlParam) {
    notFound();
  }

  const { course, tutor } = await getCourseAndTutorData(urlParam);

  if (!course) {
    notFound();
  }

  const { reviews, avg, count } = await getReviews(Number(course.id));

  const tutorAvg = avgOf(reviews, 'tutor_rating');
  const contentAvg = avgOf(reviews, 'content_rating');
  const materialsAvg = avgOf(reviews, 'materials_rating');
  const skillAvg = avgOf(reviews, 'skill_improvement_rating');

  const embedUrl = getYouTubeEmbedUrl(course.demo_video_url);

  const hasAssignedTutor = Boolean(tutor?.name || course.tutor_name);
  const displayTutorName = tutor?.name || course.tutor_name || 'Instructor to be announced';
  const displayTutorDesignation = tutor?.designation || 'Course Tutor';
  const displaySignature = tutor?.signature_url;

  const syllabusData = course.syllabus;
  const hasSections = syllabusData?.sections && Array.isArray(syllabusData.sections) && syllabusData.sections.length > 0;
  const moduleAnchors = hasSections
    ? syllabusData!.sections.map((s, i) => ({ id: `module-${i}-${slugify(s.title, `m${i}`)}`, title: s.title }))
    : [];

  const htmlContent = generateSyllabusHTML(course, syllabusData, displayTutorName, displayTutorDesignation, displaySignature);

  const startDate = course.start_datetime ? new Date(course.start_datetime) : null;
  const showUpcomingBatch = !!(startDate && !isNaN(startDate.getTime()) && startDate.getTime() > Date.now());

  // JSON-LD structured data — lets Google show star ratings directly in search results
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: course.title,
    description: course.description || undefined,
    provider: { '@type': 'Organization', name: 'GyanHub' },
    ...(count > 0
      ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: avg, reviewCount: count } }
      : {}),
  };

  return (
    <div className="min-h-screen bg-[#F7F9FC] pb-28 text-[#111827] lg:pb-16">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* Page-scoped styles: accordion chevron rotation, bar-fill / star reveal animation, focus rings, active nav state */}
      <style>{`
        details.syllabus-module summary { list-style: none; cursor: pointer; }
        details.syllabus-module summary::-webkit-details-marker { display: none; }
        details.syllabus-module .accordion-chevron { transition: transform 0.2s ease; }
        details.syllabus-module[open] .accordion-chevron { transform: rotate(180deg); }

        .rating-bar-fill { width: 0%; transition: width 0.7s cubic-bezier(0.16, 1, 0.3, 1); }
        .rating-bar-fill.in-view { width: var(--target-width); }

        .stars-animate .star-item { opacity: 1; }

        .nav-link { position: relative; color: #5B6472; }
        .nav-link.nav-active { color: #12326B; }
        .nav-link.nav-active::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: #12326B; border-radius: 2px 2px 0 0; }

        .day-card { transition: border-color 0.16s ease; }
        .day-card:hover { border-color: #2563C9; }

        .focus-ring:focus-visible { outline: 3px solid #2563C9; outline-offset: 2px; }

        #download-pdf-btn .spinner { display: none; }
        #download-pdf-btn.is-loading .spinner { display: inline-block; }
        #download-pdf-btn.is-loading .download-icon { display: none; }
        .spinner { width: 16px; height: 16px; border: 2px solid rgba(255,255,255,0.4); border-top-color: #fff; border-radius: 50%; animation: spin 0.7s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }

        .sort-btn[data-active="true"] { background: #12326B; color: #fff; border-color: #12326B; }

        .review-hidden { display: none; }

        @media (prefers-reduced-motion: reduce) {
          .rating-bar-fill { width: var(--target-width); transition: none; }
        }
      `}</style>

      {/* 1. HEADER / HERO */}
      <header className="border-b border-[#DCE3ED] bg-white">
        <div className="gh-container-public pt-6 pb-0">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              id="back-btn"
              data-fallback-href={`/onlinecourse/${course.course_code}`}
              className="focus-ring inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] px-3 text-sm font-semibold text-[#111827] transition-colors hover:bg-[#EEF4FD]"
            >
              <ArrowLeft size={16} aria-hidden="true" /> Back to course
            </button>

            <button
              id="download-pdf-btn"
              type="button"
              data-html={encodeURIComponent(htmlContent)}
              data-filename={`${course.title.replace(/\s+/g, '_')}_Syllabus.pdf`}
              className="focus-ring inline-flex min-h-[44px] shrink-0 cursor-pointer items-center gap-2 rounded-lg bg-[#12326B] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0C2350] disabled:opacity-50"
            >
              <span className="spinner" aria-hidden="true" />
              <Download size={16} className="download-icon" aria-hidden="true" />
              <span id="download-btn-text">Download PDF</span>
            </button>
          </div>

          <p className="gh-eyebrow">Official Course Curriculum</p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[#111827] sm:text-4xl">
            {course.title} <span className="text-[#12326B]">Syllabus</span>
          </h1>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            {count > 0 ? (
              <div className="flex items-center gap-2">
                <StarRating value={avg} size={17} animate />
                <span className="gh-num font-bold text-[#111827]">{avg}</span>
                <span className="text-sm text-[#5B6472]">
                  ({count} approved review{count === 1 ? '' : 's'})
                </span>
              </div>
            ) : (
              <span className="text-sm text-[#5B6472]">No reviews yet</span>
            )}

            {showUpcomingBatch && startDate && (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#FED7AA] bg-[#FFF7ED] px-2.5 py-1 text-xs font-semibold text-[#B44209]">
                <CalendarClock size={14} aria-hidden="true" />
                Next batch: {startDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Kathmandu' })}
              </span>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5 text-xs font-semibold text-[#111827]">
            {course.difficulty_level && (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-1.5">
                <BarChart size={14} className="text-[#12326B]" aria-hidden="true" />
                {course.difficulty_level}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-1.5">
              <Clock size={14} className="text-[#12326B]" aria-hidden="true" />
              {course.duration}
            </span>
          </div>

          {/* Wrapping section anchor bar — zero horizontal scroll trap */}
          <nav aria-label="Syllabus sections" className="mt-6 flex flex-wrap gap-x-6 gap-y-1 border-t border-[#DCE3ED] pt-1 text-sm font-semibold">
            <a href="#overview-section" data-target="overview-section" className="nav-link focus-ring inline-flex min-h-[44px] items-center">
              Overview
            </a>
            <a href="#syllabus-section" data-target="syllabus-section" className="nav-link focus-ring inline-flex min-h-[44px] items-center">
              Day-wise syllabus
            </a>
            <a href="#reviews-section" data-target="reviews-section" className="nav-link focus-ring inline-flex min-h-[44px] items-center">
              Reviews
            </a>
            <a href="#instructor-section" data-target="instructor-section" className="nav-link focus-ring inline-flex min-h-[44px] items-center">
              Instructor
            </a>
          </nav>
        </div>
      </header>

      {/* 2. TOP LAYOUT */}
      <div className="gh-container-public mt-8">
        <div className="flex flex-col gap-8 lg:flex-row">
          {/* LEFT COLUMN */}
          <div className="w-full space-y-8 lg:w-[65%]">
            <section id="overview-section" className="scroll-mt-28 rounded-xl border border-[#DCE3ED] bg-white p-6 md:p-8">
              <h2 className="mb-3 text-xl font-extrabold text-[#111827] sm:text-2xl">What you will learn</h2>
              <p className="mb-6 whitespace-pre-wrap text-sm leading-relaxed text-[#5B6472] sm:text-base">
                {course.description || 'Course overview is listed across the modules below.'}
              </p>

              {course.learning_outcomes && Array.isArray(course.learning_outcomes) && course.learning_outcomes.length > 0 && (
                <div>
                  <h3 className="mb-3 text-base font-bold text-[#111827]">Learning outcomes</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {course.learning_outcomes.map((outcome, idx) => (
                      <div key={idx} className="flex items-start gap-2.5 text-sm text-[#111827]">
                        <CheckCircle size={18} className="mt-0.5 shrink-0 text-[#166534]" aria-hidden="true" />
                        <span className="leading-relaxed">{outcome}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {moduleAnchors.length > 1 && (
                <div className="mt-6 border-t border-[#DCE3ED] pt-5">
                  <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#5B6472]">
                    <ListChecks size={15} className="text-[#12326B]" aria-hidden="true" /> Jump to a module
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {moduleAnchors.map((m, i) => (
                      <a
                        key={m.id}
                        href={`#${m.id}`}
                        className="focus-ring inline-flex min-h-[36px] items-center rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-1 text-xs font-semibold text-[#12326B] transition-colors hover:bg-[#EEF4FD]"
                      >
                        {i + 1}. {m.title}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <div className="flex flex-col items-start gap-4 rounded-xl border border-[#DCE3ED] bg-[#EEF4FD] p-5 sm:flex-row sm:items-center">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#12326B] text-white">
                <CheckCircle size={22} aria-hidden="true" />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-bold text-[#111827]">Lifetime recording access included</h3>
                <p className="mt-0.5 text-sm leading-relaxed text-[#5B6472]">
                  Enrolled learners receive session recordings and reference materials for ongoing review.
                </p>
              </div>
              <a
                href="https://wa.me/9763695665"
                target="_blank"
                rel="noopener noreferrer"
                className="focus-ring inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg bg-[#12326B] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0C2350]"
              >
                <MessageCircle size={16} aria-hidden="true" />
                Ask admissions
              </a>
            </div>

            <section id="syllabus-section" className="scroll-mt-28 overflow-hidden rounded-xl border border-[#DCE3ED] bg-white">
              <div className="flex flex-col items-start justify-between gap-3 border-b border-white/10 bg-[#12326B] px-6 py-4 sm:flex-row sm:items-center">
                <div className="flex items-center gap-3">
                  <BookOpen size={20} className="shrink-0 text-[#F26B1D]" aria-hidden="true" />
                  <h2 className="text-lg font-bold leading-tight text-white">
                    {course.title} — Day-wise curriculum
                  </h2>
                </div>
              </div>

              <div className="p-5 sm:p-6">
                {hasSections ? (
                  <div className="space-y-4">
                    {syllabusData!.sections.map((section, sIdx) => (
                      <details
                        key={sIdx}
                        id={moduleAnchors[sIdx]?.id}
                        className="syllabus-module group scroll-mt-28 overflow-hidden rounded-xl border border-[#DCE3ED]"
                        open={sIdx === 0}
                      >
                        <summary className="focus-ring flex min-h-[52px] items-center justify-between gap-3 bg-[#F7F9FC] px-4 py-3.5 transition-colors hover:bg-[#EEF4FD]">
                          <span className="flex flex-wrap items-center gap-2.5 text-left">
                            <span className="rounded bg-[#12326B] px-2 py-0.5 text-xs font-semibold text-white">
                              Part {sIdx + 1}
                            </span>
                            <span className="text-sm font-bold text-[#111827] sm:text-base">
                              {section.title}
                            </span>
                            <span className="text-xs text-[#5B6472]">
                              ({section.days.length} day{section.days.length === 1 ? '' : 's'})
                            </span>
                          </span>
                          <ChevronDown size={18} className="accordion-chevron shrink-0 text-[#5B6472]" aria-hidden="true" />
                        </summary>

                        <div className="bg-white p-4 sm:p-5">
                          <div className="space-y-4">
                            {section.days.map((day, dIdx) => (
                              <div key={dIdx} className="flex items-start gap-3.5">
                                {/* Visual day badge hidden from screen readers to avoid announcing "D1 Day 1" twice */}
                                <div
                                  aria-hidden="true"
                                  className="gh-num flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#DCE3ED] bg-[#EEF4FD] text-xs font-bold text-[#12326B]"
                                >
                                  D{day.day}
                                </div>

                                <div className="day-card flex-1 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-4">
                                  <h3 className="mb-2 text-sm font-bold leading-snug text-[#111827] sm:text-base">
                                    Day {day.day}: {day.title}
                                  </h3>
                                  <ul className="space-y-1.5">
                                    {day.topics.map((topic, tIdx) => (
                                      <li key={tIdx} className="flex items-start gap-2 text-sm text-[#5B6472]">
                                        <span className="mt-0.5 text-[#12326B]" aria-hidden="true">•</span>
                                        <span className="leading-relaxed">{topic}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </details>
                    ))}
                  </div>
                ) : (
                  <div className="py-10 text-center">
                    <BookOpen size={36} className="mx-auto mb-3 text-[#5B6472]" aria-hidden="true" />
                    <p className="text-sm font-semibold text-[#111827]">Detailed day-wise syllabus is being updated.</p>
                    <p className="mt-1 text-xs text-[#5B6472]">Message admissions on WhatsApp for the latest session breakdown.</p>
                  </div>
                )}
              </div>
            </section>

            {/* REVIEWS SECTION — pulled live from public.reviews */}
            <section id="reviews-section" className="scroll-mt-28 rounded-xl border border-[#DCE3ED] bg-white p-6 md:p-8">
              <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <h2 className="text-xl font-extrabold text-[#111827] sm:text-2xl">Student reviews</h2>
                {count > 0 && (
                  <div className="flex items-center gap-2">
                    <StarRating value={avg} />
                    <span className="gh-num text-sm font-bold text-[#111827]">{avg} / 5</span>
                  </div>
                )}
              </div>

              {count > 0 && (
                <div className="mb-6 overflow-x-auto rounded-xl border border-[#DCE3ED]">
                  <table className="w-full text-sm">
                    <caption className="sr-only">Rating breakdown across all {count} reviews</caption>
                    <thead>
                      <tr className="bg-[#F7F9FC] text-xs uppercase tracking-wide text-[#5B6472]">
                        <th scope="col" className="px-4 py-3 text-left font-semibold">Category</th>
                        <th scope="col" className="w-1/2 px-4 py-3 text-left font-semibold">Rating</th>
                        <th scope="col" className="px-4 py-3 text-right font-semibold">Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE3ED]">
                      {[
                        { label: 'Tutor', value: tutorAvg },
                        { label: 'Content', value: contentAvg },
                        { label: 'Materials', value: materialsAvg },
                        { label: 'Skill improvement', value: skillAvg },
                      ].map(cat => (
                        <tr key={cat.label}>
                          <td className="whitespace-nowrap px-4 py-3 font-medium text-[#111827]">{cat.label}</td>
                          <td className="px-4 py-3">
                            <div className="h-2 max-w-[200px] overflow-hidden rounded-full bg-[#EEF4FD]">
                              <div
                                className="rating-bar-fill h-full rounded-full bg-[#12326B]"
                                style={{ ['--target-width' as string]: `${(cat.value / 5) * 100}%` }}
                              />
                            </div>
                          </td>
                          <td className="gh-num whitespace-nowrap px-4 py-3 text-right font-semibold text-[#111827]">
                            {cat.value || '–'} / 5
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-[#F7F9FC]">
                        <td className="whitespace-nowrap px-4 py-3 font-bold text-[#111827]">Overall</td>
                        <td className="px-4 py-3">
                          <div className="h-2 max-w-[200px] overflow-hidden rounded-full bg-[#EEF4FD]">
                            <div
                              className="rating-bar-fill h-full rounded-full bg-[#F26B1D]"
                              style={{ ['--target-width' as string]: `${(avg / 5) * 100}%` }}
                            />
                          </div>
                        </td>
                        <td className="gh-num whitespace-nowrap px-4 py-3 text-right font-bold text-[#111827]">
                          {avg || '–'} / 5
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <p className="border-t border-[#DCE3ED] bg-[#F7F9FC] px-4 py-2 text-xs text-[#5B6472]">
                    Based on {count} approved review{count === 1 ? '' : 's'}.
                  </p>
                </div>
              )}

              {reviews.length === 0 ? (
                <div className="py-10 text-center">
                  <MessagesSquare size={36} className="mx-auto mb-3 text-[#5B6472]" aria-hidden="true" />
                  <p className="text-sm font-semibold text-[#111827]">No reviews yet.</p>
                  <p className="mt-1 text-xs text-[#5B6472]">Learner feedback will appear here once approved.</p>
                </div>
              ) : (
                <>
                  <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Sort reviews">
                    <button type="button" className="sort-btn focus-ring min-h-[40px] rounded-lg border border-[#DCE3ED] px-3.5 text-xs font-semibold text-[#111827] transition-colors" data-sort="recent" data-active="true">
                      Most recent
                    </button>
                    <button type="button" className="sort-btn focus-ring min-h-[40px] rounded-lg border border-[#DCE3ED] px-3.5 text-xs font-semibold text-[#111827] transition-colors" data-sort="rating" data-active="false">
                      Highest rated
                    </button>
                    <button type="button" className="sort-btn focus-ring min-h-[40px] rounded-lg border border-[#DCE3ED] px-3.5 text-xs font-semibold text-[#111827] transition-colors" data-sort="recommended" data-active="false">
                      Recommended first
                    </button>
                  </div>

                  <div id="reviews-grid" className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {reviews.map((r, idx) => (
                      <div
                        key={r.id}
                        className={`rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-4 ${idx >= 5 ? 'review-hidden' : ''}`}
                        data-rating={r.overall_rating ?? 0}
                        data-date={new Date(r.created_at).getTime()}
                        data-recommend={r.would_recommend === 'Yes' ? 1 : 0}
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {typeof r.overall_rating === 'number' && <StarRating value={r.overall_rating} size={14} />}
                            <span className="text-sm font-semibold text-[#111827]">{r.name || 'Learner'}</span>
                          </div>
                          {r.would_recommend === 'Yes' && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#BBF7D0] bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-semibold text-[#166534]">
                              <BadgeCheck size={12} aria-hidden="true" /> Recommends
                            </span>
                          )}
                        </div>
                        {r.testimonial && <p className="mb-2 text-sm leading-relaxed text-[#111827]">{r.testimonial}</p>}
                        {r.liked_most && <p className="text-xs font-medium text-[#12326B]">Liked most: {r.liked_most}</p>}
                      </div>
                    ))}
                  </div>

                  {reviews.length > 5 && (
                    <div className="mt-6 flex justify-center">
                      <button
                        type="button"
                        id="reviews-toggle-btn"
                        data-expanded="false"
                        data-total={reviews.length}
                        className="focus-ring inline-flex min-h-[44px] items-center rounded-lg border border-[#DCE3ED] bg-white px-5 text-sm font-semibold text-[#12326B] hover:bg-[#EEF4FD]"
                      >
                        Show all {reviews.length} reviews
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          </div>

          {/* RIGHT COLUMN */}
          <aside className="w-full space-y-6 lg:w-[35%]">
            <div className="space-y-6 lg:sticky lg:top-24">
              {embedUrl && (
                <div className="overflow-hidden rounded-xl border border-[#DCE3ED] bg-white">
                  <div className="flex items-center gap-2 border-b border-[#DCE3ED] px-4 py-3">
                    <PlayCircle size={18} className="text-[#12326B]" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-[#111827]">Course preview</h2>
                  </div>
                  <div className="relative aspect-video w-full bg-[#0D2350]">
                    <iframe
                      src={embedUrl}
                      title={`${course.title} Demo Video`}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="absolute inset-0 h-full w-full"
                    />
                  </div>
                </div>
              )}

              <div id="instructor-section" className="scroll-mt-28 rounded-xl border border-[#DCE3ED] bg-white p-6">
                <h2 className="mb-5 flex items-center gap-2 text-base font-bold text-[#111827]">
                  <User size={18} className="text-[#12326B]" aria-hidden="true" />
                  Course instructor
                </h2>

                <div className="mb-4 flex items-start gap-4">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#DCE3ED] bg-[#F7F9FC]">
                    {course.tutor_pic_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={course.tutor_pic_url} alt={displayTutorName} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#5B6472]">
                        <User size={28} aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-base font-bold text-[#111827]">{displayTutorName}</h3>
                      {hasAssignedTutor && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#EEF4FD] px-2 py-0.5 text-[11px] font-semibold text-[#12326B]">
                          <BadgeCheck size={11} aria-hidden="true" /> Verified
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs font-semibold text-[#2563C9]">{displayTutorDesignation}</p>
                    {tutorAvg > 0 && (
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <StarRating value={tutorAvg} size={12} />
                        <span className="gh-num text-xs text-[#5B6472]">{tutorAvg}/5 instructor rating</span>
                      </div>
                    )}
                  </div>
                </div>

                <p className="rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] p-4 text-sm leading-relaxed text-[#5B6472]">
                  {course.tutor_bio || 'Biography details are currently being updated.'}
                </p>

                {displaySignature && (
                  <div className="mt-4 flex justify-end border-t border-[#DCE3ED] pt-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={displaySignature}
                      alt={`${displayTutorName} Signature`}
                      className="h-10 opacity-80 mix-blend-multiply"
                    />
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* MOBILE STICKY CTA BAR — safe-area padded */}
      <div
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#DCE3ED] bg-white/95 px-4 py-3 backdrop-blur-md lg:hidden"
        style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
      >
        <a
          href="https://wa.me/9763695665"
          target="_blank"
          rel="noopener noreferrer"
          className="focus-ring flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#12326B] px-5 text-sm font-bold text-white transition-colors hover:bg-[#0C2350]"
        >
          <MessageCircle size={17} aria-hidden="true" />
          Enroll or ask a question (WhatsApp)
        </a>
      </div>

      {/* --- NEXT.JS NATIVE SCRIPTS --- */}
      <Script src="https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js" strategy="lazyOnload" />

      <Script id="page-interactivity" strategy="afterInteractive">
        {`
          if (typeof window !== 'undefined') {
            var setDockOffset = function () {
              document.documentElement.style.setProperty('--gh-bottom-dock-offset', window.innerWidth < 1024 ? '80px' : '0px');
            };
            setDockOffset();
            window.addEventListener('resize', setDockOffset, { passive: true });

            var reviewsExpanded = false;

            function applyReviewVisibility() {
              var grid = document.getElementById('reviews-grid');
              if (!grid) return;
              var cards = Array.prototype.slice.call(grid.children);
              cards.forEach(function (card, idx) {
                if (reviewsExpanded || idx < 5) {
                  card.classList.remove('review-hidden');
                } else {
                  card.classList.add('review-hidden');
                }
              });
            }

            document.addEventListener('click', function (e) {
              var backBtn = e.target.closest('#back-btn');
              if (backBtn) {
                e.preventDefault();
                var cameFromSameSite = document.referrer && document.referrer.indexOf(window.location.host) !== -1;
                if (cameFromSameSite && window.history.length > 1) {
                  window.history.back();
                } else {
                  window.location.href = backBtn.getAttribute('data-fallback-href');
                }
                return;
              }

              var btn = e.target.closest('#download-pdf-btn');
              if (btn) {
                e.preventDefault();
                if (btn.classList.contains('is-loading')) return;

                var btnText = document.getElementById('download-btn-text');
                var originalText = btnText ? btnText.innerText : 'Download PDF';
                if (btnText) btnText.innerText = 'Generating...';
                btn.classList.add('is-loading');
                btn.style.opacity = '0.85';
                btn.style.pointerEvents = 'none';

                var tryGeneratePDF = function () {
                  if (window.html2pdf) {
                    var element = document.createElement('div');
                    element.innerHTML = decodeURIComponent(btn.getAttribute('data-html'));

                    window.html2pdf().set({
                      margin: [15, 15, 30, 15],
                      filename: btn.getAttribute('data-filename'),
                      image: { type: 'jpeg', quality: 1 },
                      html2canvas: { scale: 2, useCORS: true, scrollY: 0 },
                      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
                      pagebreak: { mode: ['css', 'legacy'], avoid: ['.pdf-avoid-break', 'li', 'ul'] }
                    }).from(element).save().then(function () {
                      if (btnText) btnText.innerText = originalText;
                      btn.classList.remove('is-loading');
                      btn.style.opacity = '1';
                      btn.style.pointerEvents = 'auto';
                    });
                  } else {
                    setTimeout(tryGeneratePDF, 200);
                  }
                };

                tryGeneratePDF();
              }

              var sortBtn = e.target.closest('.sort-btn');
              if (sortBtn) {
                var mode = sortBtn.getAttribute('data-sort');
                var grid = document.getElementById('reviews-grid');
                if (grid) {
                  var cards = Array.prototype.slice.call(grid.children);
                  cards.sort(function (a, b) {
                    if (mode === 'rating') {
                      return parseFloat(b.getAttribute('data-rating')) - parseFloat(a.getAttribute('data-rating'));
                    }
                    if (mode === 'recommended') {
                      var recDiff = parseInt(b.getAttribute('data-recommend')) - parseInt(a.getAttribute('data-recommend'));
                      if (recDiff !== 0) return recDiff;
                      return parseFloat(b.getAttribute('data-date')) - parseFloat(a.getAttribute('data-date'));
                    }
                    return parseFloat(b.getAttribute('data-date')) - parseFloat(a.getAttribute('data-date'));
                  });
                  cards.forEach(function (card) { grid.appendChild(card); });
                }
                document.querySelectorAll('.sort-btn').forEach(function (b) { b.setAttribute('data-active', 'false'); });
                sortBtn.setAttribute('data-active', 'true');
                applyReviewVisibility();
              }

              var toggleBtn = e.target.closest('#reviews-toggle-btn');
              if (toggleBtn) {
                reviewsExpanded = !reviewsExpanded;
                var total = toggleBtn.getAttribute('data-total');
                toggleBtn.setAttribute('data-expanded', reviewsExpanded ? 'true' : 'false');
                toggleBtn.textContent = reviewsExpanded ? 'Show less' : 'Show all ' + total + ' reviews';
                applyReviewVisibility();
                if (!reviewsExpanded) {
                  var section = document.getElementById('reviews-section');
                  if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
              }
            });

            applyReviewVisibility();

            var navLinks = Array.prototype.slice.call(document.querySelectorAll('.nav-link'));
            var sections = navLinks
              .map(function (l) { return document.getElementById(l.getAttribute('data-target')); })
              .filter(Boolean);

            if ('IntersectionObserver' in window && sections.length) {
              var spyObserver = new IntersectionObserver(
                function (entries) {
                  entries.forEach(function (entry) {
                    if (entry.isIntersecting) {
                      navLinks.forEach(function (l) { l.classList.remove('nav-active'); });
                      var match = navLinks.find(function (l) { return l.getAttribute('data-target') === entry.target.id; });
                      if (match) match.classList.add('nav-active');
                    }
                  });
                },
                { rootMargin: '-45% 0px -50% 0px', threshold: 0 }
              );
              sections.forEach(function (s) { spyObserver.observe(s); });
            }

            if ('IntersectionObserver' in window) {
              var revealObserver = new IntersectionObserver(
                function (entries, obs) {
                  entries.forEach(function (entry) {
                    if (entry.isIntersecting) {
                      entry.target.classList.add('in-view');
                      obs.unobserve(entry.target);
                    }
                  });
                },
                { threshold: 0.4 }
              );
              document.querySelectorAll('.stars-animate, .rating-bar-fill').forEach(function (el) {
                revealObserver.observe(el);
              });
            }
          }
        `}
      </Script>
    </div>
  );
}