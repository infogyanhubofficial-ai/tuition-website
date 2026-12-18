'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import WorkflowDialog from '@/components/ui/WorkflowDialog';
import confetti from 'canvas-confetti';
import { CourseIllustration } from '@/components/ui/CourseIllustration';
import {
  Star,
  Send,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ThumbsUp,
  HelpCircle,
  ThumbsDown,
  GraduationCap,
  Clock,
  Lock,
  Check,
} from 'lucide-react';

interface ReviewFormProps {
  syllabusId: string;
  initialAuthUser: boolean;
}

type CourseReviewState = {
  overallRating: number;
  tutorRating: number;
  contentRating: number;
  skillRating: number;
  materialsRating: number;
  likedMost: string;
  improvements: string;
  recommend: string;
};

const RATING_LABELS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
const RATING_EMOJIS = ['😠', '😕', '😐', '🙂', '🤩'];

const RECOMMEND_OPTIONS = [
  {
    value: 'Yes',
    icon: ThumbsUp,
    text: 'Yes, definitely',
    activeClass: 'bg-[#166534] border-[#166534] text-white',
  },
  {
    value: 'Maybe',
    icon: HelpCircle,
    text: 'Maybe',
    activeClass: 'bg-[#12326B] border-[#12326B] text-white',
  },
  {
    value: 'No',
    icon: ThumbsDown,
    text: 'No',
    activeClass: 'bg-[#991B1B] border-[#991B1B] text-white',
  },
] as const;

function HeroStarRating({
  label,
  field,
  value,
  onSelect,
}: {
  label: string;
  field: 'overallRating';
  value: number;
  onSelect: (field: 'overallRating', star: number) => void;
}) {
  const [hovered, setHovered] = useState(0);
  const display = hovered || value;
  return (
    <fieldset aria-label="Overall course rating (required)" className="p-5 sm:p-6 mb-5 bg-[#EEF4FD] border border-[#DCE3ED] rounded-xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
        <legend className="text-base font-bold text-[#111827]">{label}</legend>
        <span className="text-sm font-semibold text-[#12326B] min-w-[130px] sm:text-right">
          {display ? `${display}/5 · ${RATING_LABELS[display - 1]}` : 'Choose a rating'}
        </span>
      </div>
      <div className="flex items-center gap-2 sm:gap-3" onMouseLeave={() => setHovered(0)}>
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= display;
          const selected = value === star;
          return (
            <button
              key={star}
              type="button"
              aria-label={`${label}: ${star} out of 5 stars (${RATING_LABELS[star - 1]})`}
              aria-pressed={selected}
              onClick={() => onSelect(field, star)}
              onMouseEnter={() => setHovered(star)}
              className={`min-w-[48px] min-h-[48px] inline-flex items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 ${
                selected ? 'bg-[#FEF3C7] border-[#D97706]' : 'bg-white border-[#DCE3ED] hover:bg-[#F7F9FC]'
              }`}
            >
              <Star
                aria-hidden="true"
                className={`w-7 h-7 transition-colors ${
                  filled ? 'fill-[#D97706] text-[#B45309]' : 'fill-transparent text-[#64748B] stroke-[1.8]'
                }`}
              />
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function StarRating({
  label,
  field,
  value,
  onSelect,
}: {
  label: string;
  field: 'tutorRating' | 'contentRating' | 'skillRating' | 'materialsRating';
  value: number;
  onSelect: (field: 'tutorRating' | 'contentRating' | 'skillRating' | 'materialsRating', star: number) => void;
}) {
  const [hovered, setHovered] = useState(0);
  const display = hovered || value;
  return (
    <fieldset className="p-4 bg-[#F7F9FC] border border-[#DCE3ED] rounded-lg space-y-3">
      <div className="flex items-start justify-between gap-3">
        <legend className="text-sm font-semibold text-[#111827] leading-snug">{label}</legend>
        <span className="text-xs font-semibold text-[#12326B] min-w-[78px] text-right shrink-0">
          {display ? RATING_LABELS[display - 1] : 'Choose'}
        </span>
      </div>
      <div className="flex items-center gap-1" onMouseLeave={() => setHovered(0)}>
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= display;
          const selected = value === star;
          return (
            <button
              key={star}
              type="button"
              aria-label={`${label}: ${star} out of 5 stars (${RATING_LABELS[star - 1]})`}
              aria-pressed={selected}
              onClick={() => onSelect(field, star)}
              onMouseEnter={() => setHovered(star)}
              className={`min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 ${
                selected ? 'bg-[#FEF3C7] border-[#D97706]' : 'bg-white border-transparent hover:border-[#DCE3ED]'
              }`}
            >
              <Star
                aria-hidden="true"
                className={`w-6 h-6 transition-colors ${
                  filled ? 'fill-[#D97706] text-[#B45309]' : 'fill-transparent text-[#64748B] stroke-[1.8]'
                }`}
              />
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export default function ReviewForm({ syllabusId, initialAuthUser }: ReviewFormProps) {
  const statusNoticeRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const [mounted, setMounted] = useState(false);
  const [courseDetails, setCourseDetails] = useState<{
    name: string;
    course_code?: string;
    cover_pic?: string | null;
    online_tutors?: { id?: number; name?: string } | null;
  } | null>(null);
  const [isLoadingCourse, setIsLoadingCourse] = useState(true);

  const [formData, setFormData] = useState<CourseReviewState>({
    overallRating: 0,
    tutorRating: 0,
    contentRating: 0,
    skillRating: 0,
    materialsRating: 0,
    likedMost: '',
    improvements: '',
    recommend: '',
  });

  const [anonymous, setAnonymous] = useState(false);
  const [ratingError, setRatingError] = useState(false);
  const choiceKey = 'anonymous_review_' + syllabusId;
  const requestId = useRef('');
  const submitting = useRef(false);
  const chooseAnonymous = () => {
    setAnonymous(true);
    try { sessionStorage.setItem(choiceKey, 'yes'); } catch {}
  };
  useEffect(() => {
    try { setAnonymous(!initialAuthUser && sessionStorage.getItem(choiceKey) === 'yes'); } catch {}
  }, [choiceKey, initialAuthUser]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Coordinate mobile fixed submit dock with global Back-to-top
  useEffect(() => {
    document.documentElement.style.setProperty('--gh-bottom-dock-offset', '88px');
    return () => {
      document.documentElement.style.removeProperty('--gh-bottom-dock-offset');
    };
  }, []);

  // Hydration & Auto-save
  useEffect(() => {
    setMounted(true);
    try {
      const savedDraft = localStorage.getItem(`draft_review_${syllabusId}`);
      if (savedDraft) {
        const draft = JSON.parse(savedDraft);
        // Retain only fields still shown on this form, even for older saved drafts.
        setFormData(current => Object.fromEntries(Object.entries(current).map(([key, value]) =>
          [key, typeof draft?.[key] === typeof value ? draft[key] : value]
        )) as typeof current);
      }
    } catch {}
  }, [syllabusId]);

  useEffect(() => {
    if (!mounted || submitting.current) return;
    try { localStorage.setItem(`draft_review_${syllabusId}`, JSON.stringify(formData)); } catch {}
  }, [formData, mounted, syllabusId]);

  // Fetch Course Data
  useEffect(() => {
    async function fetchCourseData() {
      if (!syllabusId) return;
      try {
        const { data, error } = await supabase
          .from('syllabi_v2')
          .select('name, course_code, cover_pic, online_tutors ( id, name )')
          .eq('id', syllabusId)
          .single();
        if (error) throw error;
        const normalizedTutor = Array.isArray(data?.online_tutors)
          ? data.online_tutors[0] ?? null
          : data?.online_tutors ?? null;
        setCourseDetails(data ? { ...data, online_tutors: normalizedTutor } : null);
      } catch {
        setCourseDetails(null);
      } finally {
        setIsLoadingCourse(false);
      }
    }
    fetchCourseData();
  }, [syllabusId]);

  const updateField = <K extends keyof CourseReviewState>(field: K, value: CourseReviewState[K]) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const completedSteps = [formData.overallRating, formData.likedMost.trim() || formData.improvements.trim(), formData.recommend].filter(Boolean).length;
  const progressPercentage = (completedSteps / 3) * 100;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting.current || (!initialAuthUser && !anonymous)) return;
    setStatusNotice(null);
    if (![1, 2, 3, 4, 5].includes(formData.overallRating)) {
      setRatingError(true);
      document.querySelector<HTMLButtonElement>('#course-review-form fieldset button')?.focus();
      return;
    }
    submitting.current = true;
    setIsSubmitting(true);
    try {
      requestId.current ||= crypto.randomUUID();
      const response = await fetch('/api/reviews/course', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, id: requestId.current, syllabusId: Number(syllabusId), anonymous }),
      });
      if (!response.ok && response.status !== 409) {
        throw new Error((await response.json()).error || 'Please try again.');
      }
      if (typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 }, colors: ['#12326B', '#F26B1D', '#2563C9'] });
      }
      setStatusNotice({
        type: 'success',
        message: 'Feedback submitted. Redirecting you to the certificate portal…',
      });
      try { localStorage.removeItem(`draft_review_${syllabusId}`); sessionStorage.removeItem(choiceKey); } catch {}
      setTimeout(() => router.push('/certificate'), 3000);
    } catch (error: unknown) {
      submitting.current = false;
      setIsSubmitting(false);
      setStatusNotice({
        type: 'error',
        message: `Failed to submit feedback: ${error instanceof Error ? error.message : 'Please try again.'}`,
      });
    }
  };

  const getSentimentSummary = () => {
    if (!formData.overallRating) return { emoji: '—', text: 'Not rated yet' };
    return {
      emoji: RATING_EMOJIS[formData.overallRating - 1],
      text: `${formData.overallRating}/5 · ${RATING_LABELS[formData.overallRating - 1]}`,
    };
  };

  useEffect(() => {
    if (statusNotice && statusNoticeRef.current) {
      statusNoticeRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [statusNotice]);

  if (isLoadingCourse || !mounted) {
    return (
      <div className="min-h-[calc(100dvh-5rem)] bg-[#F7F9FC] flex flex-col items-center justify-center gap-3 px-4">
        <Loader2 className="w-8 h-8 animate-spin text-[#12326B]" aria-hidden="true" />
        <p role="status" aria-live="polite" className="text-sm font-medium text-[#5B6472]">
          Loading course feedback form…
        </p>
      </div>
    );
  }

  if (!courseDetails) {
    return (
      <div className="min-h-[calc(100dvh-5rem)] bg-[#F7F9FC] flex items-center justify-center px-4 py-12">
        <div className="max-w-md w-full bg-white border border-[#DCE3ED] rounded-xl p-6 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-[#B44209] mx-auto" aria-hidden="true" />
          <h1 className="text-xl font-bold text-[#111827]">Course record not found</h1>
          <p className="text-sm text-[#5B6472]">
            We could not locate the syllabus linked to this feedback URL. You can still submit general course feedback.
          </p>
          <div className="flex flex-col gap-2.5 pt-2">
            <Link
              href="/review"
              className="min-h-[48px] inline-flex items-center justify-center rounded-lg bg-[#12326B] hover:bg-[#0C2350] text-white text-sm font-semibold px-5"
            >
              Open general feedback form
            </Link>
            <Link
              href="/"
              className="min-h-[44px] inline-flex items-center justify-center rounded-lg text-sm font-medium text-[#12326B] underline underline-offset-4"
            >
              Return to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const sentiment = getSentimentSummary();

  return (
    <div className="min-h-[calc(100dvh-5rem)] bg-[#F7F9FC] text-[#111827] pb-[calc(108px+env(safe-area-inset-bottom))] md:pb-16">
      {mounted && !initialAuthUser && !anonymous && (
        <WorkflowDialog compact title="Share your feedback">
          <p>Want to make your review public? Sign in with your Google account, or continue anonymously to share your feedback.</p>
          <p lang="ne" className="text-base leading-7 text-[#475569]">आफ्नो समीक्षा सार्वजनिक गर्न चाहनुहुन्छ? Google Account बाट लगइन गर्नुहोस् वा आफ्नो परिचय नखुलाई प्रतिक्रिया दिनुहोस्।</p>
          <button type="button" className="w-full rounded-xl bg-[#12326B] px-3 py-3 font-semibold text-white hover:bg-[#0C2350]"
            onClick={() => router.push('/login?next=' + encodeURIComponent('/review/' + syllabusId))}>
            Continue with Google <span lang="ne" className="block font-normal">Google Account बाट लगइन गर्नुहोस्</span>
          </button>
          <button type="button" className="w-full rounded-xl border border-[#CBD5E1] px-3 py-3 font-semibold text-[#12326B] hover:bg-[#EEF4FD]" onClick={chooseAnonymous}>
            Continue Anonymously <span lang="ne" className="block font-normal">परिचय नखुलाई समीक्षा दिनुहोस्</span>
          </button>
        </WorkflowDialog>
      )}
      {/* PROGRESS STRIP */}
      <div className="bg-white border-b border-[#DCE3ED] px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#111827]">
            <span>{completedSteps} of 3 sections filled</span>
            <span className="text-[#5B6472] font-normal hidden sm:inline">· Draft saved on this device</span>
          </div>
          <div className="w-28 sm:w-44 h-2 bg-[#E2E8F0] rounded-full overflow-hidden" aria-hidden="true">
            <div
              className="h-full bg-[#12326B] transition-all duration-200"
              style={{ width: `${progressPercentage}%` }}
            />
          </div>
        </div>
      </div>

      {/* HEADER + LINKED COURSE SUMMARY */}
      <section className="bg-[#12326B] text-white border-b border-[#0C2350]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-7 sm:py-9 space-y-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#FDBA74] mb-1.5">
              Course feedback · Linked syllabus
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-white">
              Feedback for {courseDetails.name}
            </h1>
          </div>

          <div className="bg-white/10 border border-white/15 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div className="w-20 h-14 rounded-lg overflow-hidden border border-white/20 shrink-0 bg-white">
              {courseDetails.cover_pic ? (
                <img
                  src={courseDetails.cover_pic}
                  alt={courseDetails.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <CourseIllustration title={courseDetails.name} category={courseDetails.course_code} />
              )}
            </div>
            <div className="min-w-0 space-y-1">
              {courseDetails.course_code && (
                <p className="text-xs font-mono uppercase tracking-wider text-[#FDBA74]">
                  {courseDetails.course_code}
                </p>
              )}
              <p className="text-sm text-[#E2E8F0] flex items-center gap-1.5">
                <GraduationCap className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Instructor: <strong className="text-white">{courseDetails.online_tutors?.name || 'GyanHub Tutor'}</strong>
                </span>
              </p>
              <p className="text-xs text-[#CBD5E1] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{anonymous ? 'Your feedback is private and anonymous.' : 'After approval, your name, ratings and what you liked may appear publicly.'}</span>
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
        <form id="course-review-form" onSubmit={handleSubmit} className="space-y-6">
          {/* SECTION 1: RATINGS */}
          <section aria-labelledby="course-ratings-heading" className="bg-white border border-[#DCE3ED] rounded-xl p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-[#EEF2F7]">
              <div>
                <h2 id="course-ratings-heading" className="text-lg font-bold text-[#111827]">
                  Course ratings
                </h2>
                <p className="text-xs text-[#5B6472] mt-0.5">
                  Choose an overall rating. The other ratings are optional.
                </p>
              </div>
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#F7F9FC] border border-[#DCE3ED] text-sm font-semibold text-[#12326B]">
                {formData.overallRating > 0 && (
                  <span aria-hidden="true" className="text-base leading-none">
                    {sentiment.emoji}
                  </span>
                )}
                <span>{sentiment.text}</span>
              </div>
            </div>

            {ratingError && !formData.overallRating && <p role="alert" className="mb-3 font-semibold text-rose-700">Select an overall course rating from 1 to 5.</p>}
            <HeroStarRating label="Overall course rating (required)" field="overallRating" value={formData.overallRating} onSelect={updateField} />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <StarRating label="Tutor's teaching style" field="tutorRating" value={formData.tutorRating} onSelect={updateField} />
              <StarRating label="Course content and flow" field="contentRating" value={formData.contentRating} onSelect={updateField} />
              <StarRating label="Knowledge and skills improvement" field="skillRating" value={formData.skillRating} onSelect={updateField} />
              <StarRating label="Recordings and study materials" field="materialsRating" value={formData.materialsRating} onSelect={updateField} />
            </div>
          </section>

          {/* SECTION 2: DETAILED FEEDBACK */}
          <section aria-labelledby="course-details-heading" className="bg-white border border-[#DCE3ED] rounded-xl p-5 sm:p-7">
            <h2 id="course-details-heading" className="text-lg font-bold text-[#111827] pb-4 mb-5 border-b border-[#EEF2F7]">
              Detailed feedback
            </h2>
            <div className="space-y-5">
              <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="course-liked-most" className="text-sm font-semibold text-[#111827]">
                    What did you like most about this course?
                  </label>
                  <span id="course-liked-most-count" className="text-xs font-medium text-[#5B6472] gh-num shrink-0">
                    {formData.likedMost.length} / 500
                  </span>
                </div>
                <textarea
                  id="course-liked-most"
                  maxLength={500}
                  aria-describedby="course-liked-most-count"
                  value={formData.likedMost}
                  onChange={(e) => updateField('likedMost', e.target.value)}
                  placeholder="What practical skill helped you most? What did the instructor do well?"
                  rows={3}
                  className="w-full px-4 py-3 text-base rounded-lg bg-white border border-[#CBD5E1] hover:border-[#94A3B8] text-[#111827] placeholder:text-[#9CA3AF] resize-y min-h-[96px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <label htmlFor="course-improvements" className="text-sm font-semibold text-[#111827]">
                    What improvements or additional topics would you suggest?
                  </label>
                  <span id="course-improvements-count" className="text-xs font-medium text-[#5B6472] gh-num shrink-0">
                    {formData.improvements.length} / 500
                  </span>
                </div>
                <textarea
                  id="course-improvements"
                  maxLength={500}
                  aria-describedby="course-improvements-count"
                  value={formData.improvements}
                  onChange={(e) => updateField('improvements', e.target.value)}
                  placeholder="For example: more practice assignments, extra case studies..."
                  rows={3}
                  className="w-full px-4 py-3 text-base rounded-lg bg-white border border-[#CBD5E1] hover:border-[#94A3B8] text-[#111827] placeholder:text-[#9CA3AF] resize-y min-h-[96px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
                />
              </div>
            </div>
          </section>

          {/* SECTION 3: RECOMMENDATION & SUBMIT */}
          <section className="bg-white border border-[#DCE3ED] rounded-xl p-5 sm:p-7 space-y-6">
            <fieldset>
              <legend className="text-base font-bold text-[#111827] mb-3">
                Would you recommend this course to others?
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {RECOMMEND_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  const isSelected = formData.recommend === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => updateField('recommend', option.value)}
                      className={`min-h-[48px] px-4 py-3 rounded-lg border font-semibold text-sm flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 ${
                        isSelected
                          ? option.activeClass
                          : 'bg-white border-[#CBD5E1] text-[#374151] hover:bg-[#F7F9FC]'
                      }`}
                    >
                      {isSelected ? (
                        <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>{option.text}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {statusNotice && (
              <div
                ref={statusNoticeRef}
                role={statusNotice.type === 'error' ? 'alert' : 'status'}
                aria-live="polite"
                className={`p-4 rounded-lg border text-sm font-medium flex items-start gap-2.5 ${
                  statusNotice.type === 'success'
                    ? 'bg-[#DCFCE7] border-[#86EFAC] text-[#14532D]'
                    : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                }`}
              >
                {statusNotice.type === 'success' ? (
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[#166534]" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#B91C1C]" aria-hidden="true" />
                )}
                <span>{statusNotice.message}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting || (!initialAuthUser && !anonymous)}
              className="hidden md:flex w-full min-h-[48px] items-center justify-center gap-2 px-6 py-3.5 rounded-lg bg-[#12326B] hover:bg-[#0C2350] disabled:bg-[#475569] disabled:text-white text-white font-semibold text-base transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                  <span>Submitting feedback…</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>Submit course feedback</span>
                </>
              )}
            </button>
          </section>
        </form>
      </div>

      {/* MOBILE FIXED SUBMIT BAR */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#DCE3ED] px-4 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(18,50,107,0.08)] space-y-2">
        {statusNotice && (
          <p
            role={statusNotice.type === 'error' ? 'alert' : 'status'}
            className={`text-xs font-semibold px-3 py-2 rounded-lg border ${
              statusNotice.type === 'success'
                ? 'bg-[#DCFCE7] border-[#86EFAC] text-[#14532D]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
            }`}
          >
            {statusNotice.message}
          </p>
        )}
        <button
          type="submit"
          form="course-review-form"
          disabled={isSubmitting || (!initialAuthUser && !anonymous)}
          className="w-full min-h-[48px] flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#12326B] hover:bg-[#0C2350] disabled:bg-[#475569] disabled:text-white text-white font-semibold text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Submitting feedback…</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>Submit course feedback</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
