'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  Star,
  Send,
  User,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ThumbsUp,
  HelpCircle,
  ThumbsDown,
  Quote,
  ChevronDown,
  Check,
} from 'lucide-react';

const RATING_LABELS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

const RATING_DIMENSIONS = [
  { label: 'Overall satisfaction', field: 'overallRating' as const },
  { label: "Tutor's teaching and style", field: 'tutorRating' as const },
  { label: 'Content clarity and organization', field: 'contentRating' as const },
  { label: 'Knowledge and skills improvement', field: 'skillRating' as const },
  { label: 'Recordings and study materials', field: 'materialsRating' as const },
];

type FormState = {
  overallRating: number;
  tutorRating: number;
  contentRating: number;
  skillRating: number;
  materialsRating: number;
  likedMost: string;
  improvements: string;
  testimonial: string;
  name: string;
  email: string;
  recommend: string;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const RATING_FIELDS = new Set<keyof FormState>([
  'overallRating',
  'tutorRating',
  'contentRating',
  'skillRating',
  'materialsRating',
]);

function StarRatingRow({
  label,
  field,
  value,
  onSelect,
}: {
  label: string;
  field: 'overallRating' | 'tutorRating' | 'contentRating' | 'skillRating' | 'materialsRating';
  value: number;
  onSelect: (field: 'overallRating' | 'tutorRating' | 'contentRating' | 'skillRating' | 'materialsRating', star: number) => void;
}) {
  const [hovered, setHovered] = useState(0);
  const activeDisplay = hovered || value;

  return (
    <fieldset className="border border-[#DCE3ED] rounded-lg p-4 bg-[#F7F9FC]/60">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <legend className="text-sm font-semibold text-[#111827] leading-snug">
            {label} <span className="text-[#B44209]" aria-hidden="true">*</span>
          </legend>
          <p className="text-xs text-[#5B6472] mt-0.5 min-h-[1rem]">
            {activeDisplay ? `${activeDisplay}/5 · ${RATING_LABELS[activeDisplay - 1]}` : 'Choose a rating from 1 to 5'}
          </p>
        </div>

        <div
          className="flex items-center gap-1 shrink-0"
          onMouseLeave={() => setHovered(0)}
        >
          {[1, 2, 3, 4, 5].map((star) => {
            const filled = star <= activeDisplay;
            const isSelected = value === star;
            return (
              <button
                key={star}
                type="button"
                aria-label={`${label}: ${star} out of 5 stars (${RATING_LABELS[star - 1]})`}
                aria-pressed={isSelected}
                onClick={() => onSelect(field, star)}
                onMouseEnter={() => setHovered(star)}
                className={`min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 ${
                  isSelected
                    ? 'bg-[#FEF3C7] border-[#D97706]'
                    : 'bg-white border-transparent hover:bg-[#EEF4FD] hover:border-[#DCE3ED]'
                }`}
              >
                <Star
                  aria-hidden="true"
                  className={`w-6 h-6 transition-colors ${
                    filled
                      ? 'fill-[#D97706] text-[#B45309]'
                      : 'fill-transparent text-[#64748B] stroke-[1.8]'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>
    </fieldset>
  );
}

export default function StudentReviewPage() {
  const [formData, setFormData] = useState<FormState>({
    overallRating: 0,
    tutorRating: 0,
    contentRating: 0,
    skillRating: 0,
    materialsRating: 0,
    likedMost: '',
    improvements: '',
    testimonial: '',
    name: '',
    email: '',
    recommend: '',
  });

  const [showTestimonial, setShowTestimonial] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const updateField = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      let changed = false;
      if (next[field]) {
        delete next[field];
        changed = true;
      }
      if (RATING_FIELDS.has(field) && next.ratings) {
        delete next.ratings;
        changed = true;
      }
      if ((field === 'name' || field === 'email' || field === 'testimonial') && next.testimonialIdentity) {
        delete next.testimonialIdentity;
        changed = true;
      }
      return changed ? next : prev;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusNotice(null);

    const nextErrors: Record<string, string> = {};

    if (!formData.overallRating || !formData.tutorRating || !formData.contentRating || !formData.skillRating || !formData.materialsRating) {
      nextErrors.ratings = 'Please select a star rating for all 5 criteria before submitting.';
    }
    if (!formData.likedMost.trim()) {
      nextErrors.likedMost = 'Please tell us what you liked most about the course.';
    }
    if (!formData.recommend) {
      nextErrors.recommend = 'Please select whether you would recommend this course.';
    }
    if (
      showTestimonial &&
      formData.testimonial.trim() &&
      (!formData.name.trim() || !EMAIL_REGEX.test(formData.email.trim()))
    ) {
      nextErrors.testimonialIdentity =
        'Please provide both your full name and a valid email address to publish a testimonial.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      const firstMessage = Object.values(nextErrors)[0];
      setStatusNotice({ type: 'error', message: firstMessage });
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    // Handle anonymous fallback to prevent DB errors
    const hasCustomIdentity = Boolean(showTestimonial && formData.name.trim() && formData.email.trim());
    const finalName = showTestimonial && formData.name.trim() ? formData.name.trim() : 'Anonymous Student';
    const finalEmail =
      showTestimonial && formData.email.trim()
        ? formData.email.trim().toLowerCase()
        : 'anonymous@gyanhub.com.np';

    try {
      const { error } = await supabase.from('reviews').insert([
        {
          name: finalName,
          email: finalEmail,
          overall_rating: formData.overallRating,
          tutor_rating: formData.tutorRating,
          content_rating: formData.contentRating,
          skill_improvement_rating: formData.skillRating,
          materials_rating: formData.materialsRating,
          liked_most: formData.likedMost.trim(),
          improvements_suggested: formData.improvements.trim(),
          testimonial: showTestimonial ? formData.testimonial.trim() : null,
          would_recommend: formData.recommend,
          status: 'pending',
        },
      ]);

      if (error) throw error;

      setStatusNotice({
        type: 'success',
        message: hasCustomIdentity
          ? 'Feedback submitted. Your testimonial will be reviewed before publication.'
          : 'Feedback submitted. Thank you for helping us improve GyanHub courses.',
      });

      setFormData({
        overallRating: 0,
        tutorRating: 0,
        contentRating: 0,
        skillRating: 0,
        materialsRating: 0,
        likedMost: '',
        improvements: '',
        testimonial: '',
        name: '',
        email: '',
        recommend: '',
      });
      setShowTestimonial(false);
    } catch (error: unknown) {
      console.error('Error submitting review:', error);
      setStatusNotice({
        type: 'error',
        message: 'Failed to submit feedback. Please check your connection and try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100dvh-5rem)] bg-[#F7F9FC] text-[#111827]">
      {/* COMPACT NAVY MASTHEAD */}
      <section className="bg-[#12326B] text-white border-b border-[#0C2350]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#FDBA74] mb-2">
            Student course evaluation
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
            Rate your experience with GyanHub
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-[#E2E8F0] max-w-2xl leading-relaxed">
            Your ratings and comments help instructors improve curriculum clarity, exercises, and study materials.
            General feedback is recorded anonymously unless you opt into sharing a public testimonial below.
          </p>
        </div>
      </section>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          {/* SECTION 1: RATINGS */}
          <section aria-labelledby="review-ratings-heading" className="bg-white border border-[#DCE3ED] rounded-xl p-5 sm:p-7">
            <div className="pb-4 mb-5 border-b border-[#EEF2F7]">
              <h2 id="review-ratings-heading" className="text-lg font-bold text-[#111827]">
                Course ratings
              </h2>
              <p className="text-sm text-[#5B6472] mt-1">
                All 5 ratings and your recommendation at the bottom of this form are required.
              </p>
            </div>

            <div className="space-y-3">
              {RATING_DIMENSIONS.map((dim) => (
                <StarRatingRow
                  key={dim.field}
                  label={dim.label}
                  field={dim.field}
                  value={formData[dim.field]}
                  onSelect={updateField}
                />
              ))}
            </div>

            {fieldErrors.ratings && (
              <p role="alert" className="mt-3 flex items-center gap-2 text-sm font-medium text-[#B91C1C]">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{fieldErrors.ratings}</span>
              </p>
            )}
          </section>

          {/* SECTION 2: DETAILED FEEDBACK */}
          <section aria-labelledby="review-details-heading" className="bg-white border border-[#DCE3ED] rounded-xl p-5 sm:p-7">
            <h2 id="review-details-heading" className="text-lg font-bold text-[#111827] pb-4 mb-5 border-b border-[#EEF2F7]">
              Detailed feedback
            </h2>

            <div className="space-y-5">
              <div className="flex flex-col gap-2">
                <label htmlFor="review-liked-most" className="text-sm font-semibold text-[#111827]">
                  What did you like most about this course? <span className="text-[#B44209]" aria-hidden="true">*</span>
                </label>
                <textarea
                  id="review-liked-most"
                  required
                  value={formData.likedMost}
                  onChange={(e) => updateField('likedMost', e.target.value)}
                  aria-invalid={Boolean(fieldErrors.likedMost)}
                  aria-describedby={fieldErrors.likedMost ? 'review-liked-most-error' : undefined}
                  placeholder="For example: practical assignments, instructor clarity, live Q&A..."
                  rows={3}
                  className={`w-full px-4 py-3 text-base rounded-lg bg-white text-[#111827] placeholder:text-[#9CA3AF] resize-y min-h-[96px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 ${
                    fieldErrors.likedMost
                      ? 'border-2 border-[#B91C1C]'
                      : 'border border-[#CBD5E1] hover:border-[#94A3B8]'
                  }`}
                />
                {fieldErrors.likedMost && (
                  <p id="review-liked-most-error" role="alert" className="flex items-center gap-1.5 text-sm text-[#B91C1C] font-medium">
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{fieldErrors.likedMost}</span>
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <label htmlFor="review-improvements" className="text-sm font-semibold text-[#111827]">
                  What improvements or additional topics would you suggest?{' '}
                  <span className="font-normal text-[#5B6472]">(Optional)</span>
                </label>
                <textarea
                  id="review-improvements"
                  value={formData.improvements}
                  onChange={(e) => updateField('improvements', e.target.value)}
                  placeholder="For example: more real-world projects, extra practice sets..."
                  rows={3}
                  className="w-full px-4 py-3 text-base rounded-lg bg-white border border-[#CBD5E1] hover:border-[#94A3B8] text-[#111827] placeholder:text-[#9CA3AF] resize-y min-h-[96px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
                />
              </div>
            </div>
          </section>

          {/* SECTION 3: OPTIONAL PUBLIC TESTIMONIAL */}
          <section className="bg-white border border-[#DCE3ED] rounded-xl overflow-hidden">
            <button
              type="button"
              aria-expanded={showTestimonial}
              aria-controls="review-testimonial-panel"
              onClick={() => setShowTestimonial((prev) => !prev)}
              className="w-full min-h-[64px] flex items-center justify-between gap-4 p-5 sm:p-6 text-left hover:bg-[#F7F9FC] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#12326B]"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className={`p-2.5 rounded-lg shrink-0 ${showTestimonial ? 'bg-[#EEF4FD] text-[#12326B]' : 'bg-[#F1F5F9] text-[#5B6472]'}`}>
                  <Quote className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <span className="block text-base font-bold text-[#111827]">
                    Add an optional public testimonial
                  </span>
                  <span className="block text-sm text-[#5B6472] mt-0.5">
                    Only expand this section if you want to share an attributed quote on GyanHub.
                  </span>
                </div>
              </div>
              <ChevronDown
                aria-hidden="true"
                className={`w-5 h-5 text-[#5B6472] shrink-0 transition-transform ${showTestimonial ? 'rotate-180' : ''}`}
              />
            </button>

            {showTestimonial && (
              <div id="review-testimonial-panel" className="px-5 sm:px-6 pb-6 pt-5 border-t border-[#EEF2F7] space-y-5">
                <div className="flex flex-col gap-2">
                  <label htmlFor="review-testimonial" className="text-sm font-semibold text-[#111827]">
                    Public testimonial quote
                  </label>
                  <textarea
                    id="review-testimonial"
                    value={formData.testimonial}
                    onChange={(e) => updateField('testimonial', e.target.value)}
                    placeholder="Write a short quote about your learning experience..."
                    rows={3}
                    className="w-full px-4 py-3 text-base rounded-lg bg-white border border-[#CBD5E1] hover:border-[#94A3B8] text-[#111827] placeholder:text-[#9CA3AF] resize-y min-h-[96px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
                  />
                </div>

                <div className="rounded-lg bg-[#EEF4FD] border border-[#DCE3ED] p-4 sm:p-5 space-y-4">
                  <p className="text-sm text-[#12326B] font-medium flex items-start gap-2">
                    <User className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Your full name and email are required only when submitting a public testimonial so our team can
                      attribute and verify your quote.
                    </span>
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="review-name" className="text-sm font-semibold text-[#111827]">
                        Full name
                      </label>
                      <input
                        id="review-name"
                        type="text"
                        autoComplete="name"
                        value={formData.name}
                        onChange={(e) => updateField('name', e.target.value)}
                        placeholder="e.g. Sita Gurung"
                        className="w-full min-h-[48px] px-4 py-2.5 text-base rounded-lg bg-white border border-[#CBD5E1] text-[#111827] placeholder:text-[#9CA3AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="review-email" className="text-sm font-semibold text-[#111827]">
                        Email address
                      </label>
                      <input
                        id="review-email"
                        type="email"
                        autoComplete="email"
                        value={formData.email}
                        onChange={(e) => updateField('email', e.target.value)}
                        placeholder="e.g. sita@example.com"
                        className="w-full min-h-[48px] px-4 py-2.5 text-base rounded-lg bg-white border border-[#CBD5E1] text-[#111827] placeholder:text-[#9CA3AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
                      />
                    </div>
                  </div>

                  {fieldErrors.testimonialIdentity && (
                    <p role="alert" className="flex items-center gap-1.5 text-sm text-[#B91C1C] font-medium">
                      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{fieldErrors.testimonialIdentity}</span>
                    </p>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* SECTION 4: RECOMMENDATION & SUBMIT */}
          <section className="bg-white border border-[#DCE3ED] rounded-xl p-5 sm:p-7 space-y-6">
            <fieldset>
              <legend className="text-base font-bold text-[#111827] mb-3">
                Would you recommend this course to others? <span className="text-[#B44209]" aria-hidden="true">*</span>
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { value: 'Yes', label: 'Yes', icon: ThumbsUp, activeClass: 'bg-[#166534] border-[#166534] text-white' },
                  { value: 'Maybe', label: 'Maybe', icon: HelpCircle, activeClass: 'bg-[#12326B] border-[#12326B] text-white' },
                  { value: 'No', label: 'No', icon: ThumbsDown, activeClass: 'bg-[#991B1B] border-[#991B1B] text-white' },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const selected = formData.recommend === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateField('recommend', opt.value)}
                      className={`min-h-[48px] px-4 py-3 rounded-lg border font-semibold text-sm flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 ${
                        selected
                          ? opt.activeClass
                          : 'bg-white border-[#CBD5E1] text-[#374151] hover:bg-[#F7F9FC]'
                      }`}
                    >
                      {selected ? (
                        <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
              {fieldErrors.recommend && (
                <p role="alert" className="mt-2.5 flex items-center gap-1.5 text-sm text-[#B91C1C] font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{fieldErrors.recommend}</span>
                </p>
              )}
            </fieldset>

            {statusNotice && (
              <div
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
              disabled={isSubmitting}
              className="w-full min-h-[48px] flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg bg-[#12326B] hover:bg-[#0C2350] disabled:bg-[#475569] disabled:text-white text-white font-semibold text-base transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                  <span>Submitting feedback…</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>Submit feedback</span>
                </>
              )}
            </button>
          </section>
        </form>
      </div>
    </div>
  );
}
