'use client';

import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { format } from 'date-fns';
import NepaliDate from 'nepali-date-converter';
import { createClient } from '@/lib/supabase/client';
import { ensureGuestSession } from '@/lib/ensure-guest-session';
import { Modal } from '@/components/ui/learning-ui';
import {
  CheckCircle2,
  ChevronLeft,
  Calendar,
  AlertCircle,
  Loader2,
  CreditCard,
  Clock,
  Check,
  Award,
  Lock,
  Info,
  BookOpen,
  HeadphonesIcon,
} from 'lucide-react';
import confetti from 'canvas-confetti';

const WhatsAppIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="text-[#15803D] shrink-0">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.414 0 .004 5.412 0 12.048c0 2.12.554 4.189 1.605 6.006L0 24l6.117-1.605a11.803 11.803 0 005.925 1.586h.005c6.637 0 12.048-5.414 12.052-12.051a11.83 11.83 0 00-3.528-8.521z" />
  </svg>
);

type Course = {
  id: string;
  course_code?: string;
  title: string;
  description?: string | null;
  batch_id?: string;
  fee: number;
  discount?: number | null;
  start_datetime?: string | null;
  timing?: string | null;
  duration?: string | null;
};

type EnrollmentForm = {
  full_name: string;
  email: string;
  whatsapp: string;
  remarks: string;
};

export default function CourseEnrollmentClient() {
  const params = useParams();
  const router = useRouter();

  const rawParam = params?.courseCode || params?.id;
  const courseSlug = Array.isArray(rawParam) ? rawParam[0] : rawParam || '';

  const supabase = useMemo(() => createClient(), []);

  const decodedCourseName = useMemo(() => {
    if (!courseSlug) return '';
    try {
      return decodeURIComponent(courseSlug);
    } catch {
      return courseSlug;
    }
  }, [courseSlug]);

  const [isSignedIn, setIsSignedIn] = useState(false);
  const [course, setCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [showValidationModal, setShowValidationModal] = useState(false);
  const [validationMessages, setValidationMessages] = useState<string[]>([]);
  const [createdOrderId, setCreatedOrderId] = useState<string | null>(null);

  const [, setUserId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const fullNameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const whatsappRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState<EnrollmentForm>({
    full_name: '',
    email: '',
    whatsapp: '',
    remarks: '',
  });

  // Coordinate mobile sticky bottom bar with global Back-to-top control
  useEffect(() => {
    document.documentElement.style.setProperty('--gh-bottom-dock-offset', '132px');
    return () => {
      document.documentElement.style.removeProperty('--gh-bottom-dock-offset');
    };
  }, []);

  const filledRequiredCount = useMemo(() => {
    let count = 0;
    if (form.full_name.trim()) count++;
    if (/^\S+@\S+\.\S+$/.test(form.email.trim())) count++;
    if (form.whatsapp.replace(/\D/g, '').length === 10) count++;
    return count;
  }, [form]);

  const getNepaliDateLine = (dateString?: string | null) => {
    if (!dateString) return null;
    try {
      const adDate = new Date(dateString);
      const bsDate = new NepaliDate(adDate);
      const nepaliDays = ['आइतबार', 'सोमबार', 'मंगलबार', 'बुधबार', 'बिहीबार', 'शुक्रबार', 'शनिबार'];
      const dayName = nepaliDays[adDate.getDay()];
      return `${bsDate.format('MMMM D, YYYY', 'np')} (${dayName})`;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    let isMounted = true;

    const initData = async () => {
      setLoading(true);
      setErrors({});

      try {
        const { data: userData } = await supabase.auth.getUser();
        const user = userData?.user ?? null;

        if (user && isMounted) {
          setIsSignedIn(true);
          setUserId(user.id);
          setForm((prev) => ({
            ...prev,
            full_name: user.user_metadata?.full_name || prev.full_name,
            email: user.email || prev.email,
          }));
        } else if (isMounted) {
          setIsSignedIn(false);
          setUserId(null);
        }

        if (decodedCourseName) {
          const res = await fetch(`/api/online_courses/${encodeURIComponent(decodedCourseName)}`);

          if (!res.ok) {
            const rawText = await res.text();
            let errorMessage = 'Course not found';
            try {
              const parsed = JSON.parse(rawText);
              if (parsed.error) errorMessage = parsed.error;
            } catch {}
            throw new Error(errorMessage);
          }

          const courseData = await res.json();
          if (isMounted) setCourse(courseData);
        } else {
          throw new Error('Invalid course parameter.');
        }
      } catch (error: unknown) {
        if (!isMounted) return;
        setErrors({
          general: error instanceof Error ? error.message : 'Could not load course details.',
        });
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    initData();

    return () => {
      isMounted = false;
    };
  }, [decodedCourseName, supabase]);

  const pricing = useMemo(() => {
    if (!course) return { fullFee: 0, lockedPrice: 0, savings: 0, depositAmount: 0, discountPercent: 0 };
    const lockedPrice = Math.round(Number(course.fee) || 0);
    const discountPercent = Number(course.discount) || 0;
    const fullFee =
      discountPercent > 0 && discountPercent < 100
        ? Math.round(lockedPrice / (1 - discountPercent / 100))
        : lockedPrice;
    return {
      fullFee,
      lockedPrice,
      savings: fullFee - lockedPrice,
      depositAmount: Math.round(lockedPrice * 0.1),
      discountPercent,
    };
  }, [course]);

  const hasCourseStarted = useMemo(() => {
    if (!course?.start_datetime) return false;
    return new Date(course.start_datetime) < new Date();
  }, [course?.start_datetime]);

  const amountToPay = hasCourseStarted ? pricing.lockedPrice : pricing.depositAmount;
  const remainingAfterDeposit = Math.max(0, pricing.lockedPrice - amountToPay);
  const nepaliStartDate = getNepaliDateLine(course?.start_datetime);

  const handleWhatsappChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '').slice(0, 10);
    let formatted = raw;
    if (raw.length > 4) formatted = `${raw.slice(0, 4)} ${raw.slice(4, 7)} ${raw.slice(7, 10)}`.trim();
    setForm((prev) => ({ ...prev, whatsapp: formatted }));
    if (errors.whatsapp && raw.length === 10) setErrors((prev) => ({ ...prev, whatsapp: '' }));
  };

  const validateForm = useCallback(() => {
    const newErrors: Record<string, string> = {};
    const missingFields: string[] = [];

    if (!form.full_name.trim()) {
      newErrors.full_name = 'Enter your full name.';
      missingFields.push('Full name');
    }
    if (!form.email.trim() || !/^\S+@\S+\.\S+$/.test(form.email.trim())) {
      newErrors.email = 'Enter a valid email address.';
      missingFields.push('Valid email address');
    }
    if (form.whatsapp.replace(/\D/g, '').length !== 10) {
      newErrors.whatsapp = 'Enter a 10-digit Nepal WhatsApp number.';
      missingFields.push('10-digit WhatsApp number');
    }

    setErrors(newErrors);

    if (missingFields.length > 0) {
      setValidationMessages(missingFields);
      setShowValidationModal(true);
      return false;
    }
    return true;
  }, [form]);

  const focusFirstInvalidField = () => {
    if (errors.full_name && fullNameRef.current) fullNameRef.current.focus();
    else if (errors.email && emailRef.current) emailRef.current.focus();
    else if (errors.whatsapp && whatsappRef.current) whatsappRef.current.focus();
  };

  const isFormValid = useMemo(() => {
    return (
      Boolean(form.full_name.trim()) &&
      /^\S+@\S+\.\S+$/.test(form.email.trim()) &&
      form.whatsapp.replace(/\D/g, '').length === 10
    );
  }, [form]);

  const triggerConfetti = () => {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    confetti({
      particleCount: 70,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#12326B', '#F26B1D', '#2563C9'],
    });
  };

  const handleEnrollment = async () => {
    if (!course || !course.batch_id) {
      setErrors({ general: 'Course details or batch information missing.' });
      return;
    }
    if (submitting || !validateForm()) return;

    setSubmitting(true);
    setErrors({});
    const formattedWhatsapp = `+977${form.whatsapp.replace(/\D/g, '')}`;

    try {
      await ensureGuestSession();
      const response = await fetch('/api/booking', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'online',
          item: course.batch_id,
          learner: form.full_name.trim(),
          address: form.email.trim(),
          phone: formattedWhatsapp,
          note: form.remarks.trim() || null,
        }),
      });
      const data = await response.json();
      if (!response.ok || typeof data.orderId !== 'string' || !data.orderId) {
        throw new Error(data.error || 'Your reservation could not be completed.');
      }
      setCreatedOrderId(data.orderId);
      triggerConfetti();
      setShowSuccessModal(true);
    } catch (error: unknown) {
      setErrors({ general: error instanceof Error ? error.message : 'Failed to enroll. Please try again.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleProceedToPayment = () => {
    if (!createdOrderId) {
      setShowSuccessModal(false);
      setErrors({ general: 'Order unavailable. Please try again.' });
      return;
    }
    const queryParams = new URLSearchParams({
      order_id: createdOrderId,
      payment_mode: hasCourseStarted ? 'full' : 'deposit',
    });
    router.push(`/order?${queryParams.toString()}`);
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100dvh-5rem)] bg-[#F7F9FC] flex flex-col items-center justify-center gap-3 px-4">
        <Loader2 className="w-8 h-8 text-[#12326B] animate-spin" aria-hidden="true" />
        <p role="status" aria-live="polite" className="text-sm font-medium text-[#5B6472]">
          Loading course enrollment details…
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100dvh-5rem)] bg-[#F7F9FC] text-[#111827] pb-[calc(148px+env(safe-area-inset-bottom))] lg:pb-16">
      {/* VALIDATION MODAL */}
      <Modal
        open={showValidationModal}
        onClose={() => {
          setShowValidationModal(false);
          setTimeout(focusFirstInvalidField, 0);
        }}
        title="Required details missing"
        subtitle="Complete the fields below to reserve your seat"
        size="sm"
      >
        <div className="space-y-5">
          <div className="flex items-start gap-3 p-3.5 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412] text-sm">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <p>Please fill in the following required fields before proceeding:</p>
          </div>
          <ul className="space-y-2 bg-[#F7F9FC] border border-[#DCE3ED] p-4 rounded-lg">
            {validationMessages.map((msg, idx) => (
              <li key={idx} className="flex items-center gap-2.5 text-sm font-medium text-[#111827]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#B44209] shrink-0" aria-hidden="true" />
                {msg}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              setShowValidationModal(false);
              setTimeout(focusFirstInvalidField, 0);
            }}
            className="w-full min-h-[48px] bg-[#12326B] hover:bg-[#0C2350] text-white font-semibold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
          >
            Return to form
          </button>
        </div>
      </Modal>

      {/* RESERVATION CREATED MODAL */}
      <Modal
        open={showSuccessModal}
        onClose={() => setShowSuccessModal(false)}
        title="Reservation created · Payment required"
        subtitle={course?.title}
        size="sm"
      >
        <div className="space-y-5">
          <div className="flex items-start gap-3 p-4 rounded-lg bg-[#EEF4FD] border border-[#BFDBFE] text-[#12326B]">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[#12326B]" aria-hidden="true" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-[#111827]">
                Your registration details are saved, but admission is not confirmed yet.
              </p>
              <p className="text-[#374151] leading-relaxed">
                {hasCourseStarted
                  ? 'Complete full payment on the next step to confirm admission. Class links unlock after payment verification.'
                  : 'Complete the 10% booking deposit on the next step to lock in your seat. Pay the remaining balance after orientation.'}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-[#DCE3ED] bg-white divide-y divide-[#EEF2F7] text-sm">
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-[#5B6472]">Full course fee</span>
              <span className="font-semibold text-[#111827] gh-num">NPR {pricing.lockedPrice.toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between px-4 py-3 bg-[#F7F9FC]">
              <span className="font-semibold text-[#111827]">
                {hasCourseStarted ? 'Amount due now (full fee)' : 'Amount due now (10% deposit)'}
              </span>
              <span className="text-lg font-bold text-[#12326B] gh-num">
                NPR {amountToPay.toLocaleString()}
              </span>
            </div>
            {!hasCourseStarted && remainingAfterDeposit > 0 && (
              <div className="flex items-center justify-between px-4 py-2.5 text-xs text-[#5B6472]">
                <span>Remaining balance after orientation</span>
                <span className="font-medium text-[#374151] gh-num">NPR {remainingAfterDeposit.toLocaleString()}</span>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={handleProceedToPayment}
              className="w-full min-h-[48px] flex items-center justify-center gap-2 bg-[#12326B] hover:bg-[#0C2350] text-white font-semibold px-5 py-3 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
            >
              <CreditCard className="w-4 h-4" aria-hidden="true" />
              <span>Proceed to payment (NPR {amountToPay.toLocaleString()})</span>
            </button>
            <button
              type="button"
              onClick={() => router.push('/')}
              className="w-full min-h-[44px] text-[#374151] hover:text-[#111827] hover:bg-[#F7F9FC] font-medium py-2.5 px-4 rounded-lg border border-[#DCE3ED] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
            >
              Pay later · Return to Home
            </button>
          </div>
        </div>
      </Modal>

      {/* OPAQUE CONTEXT BAR */}
      <div className="sticky top-[60px] lg:top-[72px] z-30 bg-white border-b border-[#DCE3ED]">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 min-h-[52px] py-2 flex items-center justify-between gap-4">
          <Link
            href={`/onlinecourse/${encodeURIComponent(course?.course_code || decodedCourseName)}`}
            className="inline-flex items-center gap-1.5 min-h-[44px] pr-2 text-sm font-semibold text-[#12326B] hover:text-[#0C2350] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 rounded-md"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to course</span>
          </Link>

          <div className="flex items-center gap-3 min-w-0">
            <span className="text-sm font-semibold text-[#111827] truncate">Course enrollment</span>
            <div role="img" className="hidden sm:flex items-center gap-1.5" aria-label={`${filledRequiredCount} of 3 required fields completed`}>
              {[1, 2, 3].map((step) => (
                <span
                  key={step}
                  aria-hidden="true"
                  className={`h-1.5 w-6 rounded-full transition-colors ${
                    filledRequiredCount >= step ? 'bg-[#12326B]' : 'bg-[#DCE3ED]'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* CONTENT */}
      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
        {/* PAGE HEADER */}
        <header className="mb-6 sm:mb-8 max-w-3xl">
          <p className="gh-eyebrow mb-2">Live online course registration</p>
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-[#111827] tracking-tight leading-tight">
            {course?.title || 'Course enrollment'}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#5B6472]">
            {course?.duration && (
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-[#12326B]" aria-hidden="true" />
                {course.duration}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <Award className="w-4 h-4 text-[#12326B]" aria-hidden="true" />
              Certificate included upon completion
            </span>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* SCHEDULE & FEE SUMMARY — FIRST ON MOBILE (< 1024px), STICKY RIGHT ON DESKTOP */}
          <aside className="order-1 lg:order-2 lg:col-span-5 lg:sticky lg:top-[140px] space-y-4">
            {/* Batch Schedule Card */}
            <section aria-labelledby="enroll-schedule-heading" className="bg-white border border-[#DCE3ED] rounded-xl p-5">
              <h2 id="enroll-schedule-heading" className="text-xs font-bold uppercase tracking-wider text-[#5B6472] mb-3.5">
                Upcoming batch schedule
              </h2>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <dt className="flex items-center gap-1.5 text-xs font-medium text-[#5B6472] mb-1">
                    <Calendar className="w-3.5 h-3.5 text-[#12326B]" aria-hidden="true" />
                    Start date
                  </dt>
                  <dd className="text-sm font-semibold text-[#111827]">
                    {nepaliStartDate && (
                      <span lang="ne" className="block gh-ne text-[#12326B]">
                        {nepaliStartDate}
                      </span>
                    )}
                    <span className={nepaliStartDate ? 'text-xs font-medium text-[#5B6472]' : ''}>
                      {course?.start_datetime ? format(new Date(course.start_datetime), 'MMMM d, yyyy') : 'To be confirmed'}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1.5 text-xs font-medium text-[#5B6472] mb-1">
                    <Clock className="w-3.5 h-3.5 text-[#12326B]" aria-hidden="true" />
                    Class timing (NPT)
                  </dt>
                  <dd className="text-sm font-semibold text-[#111827]">{course?.timing || 'To be confirmed'}</dd>
                </div>
              </dl>
            </section>

            {/* Fee & Payment Summary Card */}
            <section aria-labelledby="enroll-fee-heading" className="bg-[#12326B] text-white rounded-xl p-5 sm:p-6 border border-[#0C2350]">
              <h2 id="enroll-fee-heading" className="text-xs font-semibold uppercase tracking-wider text-[#CBD5E1] mb-4">
                Fee & payment summary
              </h2>

              <dl className="space-y-2.5 text-sm border-b border-white/15 pb-4 mb-4">
                {pricing.savings > 0 && (
                  <>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-[#CBD5E1]">Standard fee</dt>
                      <dd className="text-[#CBD5E1] line-through gh-num">NPR {pricing.fullFee.toLocaleString()}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-[#CBD5E1]">Offer savings</dt>
                      <dd className="font-semibold text-[#FDBA74] gh-num">− NPR {pricing.savings.toLocaleString()}</dd>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between gap-3">
                  <dt className="font-medium text-white">Full course fee</dt>
                  <dd className="text-lg font-bold text-white gh-num">NPR {pricing.lockedPrice.toLocaleString()}</dd>
                </div>
              </dl>

              <div className="bg-white/10 border border-white/15 rounded-lg p-4 mb-4">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#FDBA74]">
                    {hasCourseStarted ? 'Due now (Full fee)' : 'Due now (10% deposit)'}
                  </span>
                  <span className="text-2xl sm:text-3xl font-bold text-white gh-num">
                    NPR {amountToPay.toLocaleString()}
                  </span>
                </div>
                {!hasCourseStarted && remainingAfterDeposit > 0 && (
                  <p className="mt-2 text-xs text-[#E2E8F0] leading-relaxed">
                    Remaining balance of <strong className="text-white gh-num">NPR {remainingAfterDeposit.toLocaleString()}</strong> is payable after the orientation session.
                  </p>
                )}
                {hasCourseStarted && (
                  <p className="mt-2 text-xs text-[#E2E8F0] leading-relaxed">
                    This batch has started; full fee payment confirms admission and unlocks class links after verification.
                  </p>
                )}
              </div>

              {/* Desktop Primary Submit CTA */}
              <div className="hidden lg:block">
                <button
                  type="button"
                  onClick={handleEnrollment}
                  disabled={submitting || !course}
                  className="w-full min-h-[48px] bg-white hover:bg-[#EEF4FD] disabled:bg-[#475569] disabled:text-white text-[#12326B] font-bold px-5 py-3.5 rounded-lg transition-colors flex items-center justify-center gap-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#12326B]"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                      <span>Reserving seat…</span>
                    </>
                  ) : (
                    <span>Reserve seat · NPR {amountToPay.toLocaleString()} due next</span>
                  )}
                </button>
              </div>
            </section>

            {/* Trust / Support Info */}
            <div className="hidden lg:flex flex-col gap-2 px-1 text-xs text-[#5B6472]">
              <p className="flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-[#12326B] shrink-0" aria-hidden="true" />
                <span>Your details are sent securely to create your GyanHub enrollment order.</span>
              </p>
              <p className="flex items-center gap-2">
                <HeadphonesIcon className="w-3.5 h-3.5 text-[#12326B] shrink-0" aria-hidden="true" />
                <span>
                  Need assistance? Call or WhatsApp{' '}
                  <a href="tel:+9779763695665" className="text-[#12326B] font-semibold underline underline-offset-2">
                    9763695665
                  </a>
                  .
                </span>
              </p>
            </div>
          </aside>

          {/* STUDENT DETAILS FORM — SECOND ON MOBILE, LEFT COLUMN ON DESKTOP */}
          <div className="order-2 lg:order-1 lg:col-span-7 space-y-5">
            {course?.description && (
              <div className="bg-white border border-[#DCE3ED] rounded-xl p-5">
                <p className="text-sm text-[#374151] leading-relaxed">{course.description}</p>
              </div>
            )}

            <section aria-labelledby="enroll-details-heading" className="bg-white border border-[#DCE3ED] rounded-xl p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-[#EEF2F7]">
                <div>
                  <h2 id="enroll-details-heading" className="text-lg font-bold text-[#111827]">
                    Student details
                  </h2>
                  <p className="text-xs text-[#5B6472] mt-0.5">
                    Fields marked with * are required to create your reservation.
                  </p>
                </div>
                {isFormValid && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#166534] bg-[#DCFCE7] border border-[#BBF7D0] px-2.5 py-1 rounded-md">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Ready to reserve
                  </span>
                )}
              </div>

              <div className="space-y-5">
                {/* Full Name */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label htmlFor="enroll-full-name" className="text-sm font-semibold text-[#111827]">
                      Full name <span className="text-[#B44209]" aria-hidden="true">*</span>
                    </label>
                    {isSignedIn && (
                      <span className="text-xs font-medium text-[#5B6472]">From signed-in account</span>
                    )}
                  </div>
                  <div className="relative flex items-center">
                    <input
                      ref={fullNameRef}
                      id="enroll-full-name"
                      type="text"
                      autoComplete="name"
                      required
                      value={form.full_name}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, full_name: e.target.value }));
                        if (errors.full_name) setErrors((prev) => ({ ...prev, full_name: '' }));
                      }}
                      disabled={isSignedIn}
                      aria-invalid={Boolean(errors.full_name)}
                      aria-describedby={errors.full_name ? 'enroll-full-name-error' : undefined}
                      placeholder="e.g. Aarav Shrestha"
                      className={`w-full min-h-[48px] px-4 py-3 text-base rounded-lg bg-white text-[#111827] placeholder:text-[#9CA3AF] disabled:bg-[#F7F9FC] disabled:text-[#374151] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 ${
                        errors.full_name
                          ? 'border-2 border-[#B91C1C]'
                          : 'border border-[#CBD5E1] hover:border-[#94A3B8]'
                      }`}
                    />
                    {form.full_name.trim() && !errors.full_name && (
                      <Check className="absolute right-3.5 w-4 h-4 text-[#15803D] pointer-events-none" aria-hidden="true" />
                    )}
                  </div>
                  {errors.full_name && (
                    <p id="enroll-full-name-error" role="alert" className="mt-1.5 flex items-center gap-1.5 text-sm text-[#B91C1C] font-medium">
                      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{errors.full_name}</span>
                    </p>
                  )}
                </div>

                {/* Email */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label htmlFor="enroll-email" className="text-sm font-semibold text-[#111827]">
                      Email address <span className="text-[#B44209]" aria-hidden="true">*</span>
                    </label>
                    {isSignedIn && (
                      <span className="text-xs font-medium text-[#5B6472]">Read-only</span>
                    )}
                  </div>
                  <div className="relative flex items-center">
                    <input
                      ref={emailRef}
                      id="enroll-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={form.email}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, email: e.target.value }));
                        if (errors.email) setErrors((prev) => ({ ...prev, email: '' }));
                      }}
                      disabled={isSignedIn}
                      aria-invalid={Boolean(errors.email)}
                      aria-describedby={errors.email ? 'enroll-email-error' : 'enroll-email-help'}
                      placeholder="e.g. aarav@example.com"
                      className={`w-full min-h-[48px] px-4 py-3 text-base rounded-lg bg-white text-[#111827] placeholder:text-[#9CA3AF] disabled:bg-[#F7F9FC] disabled:text-[#374151] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 ${
                        errors.email
                          ? 'border-2 border-[#B91C1C]'
                          : 'border border-[#CBD5E1] hover:border-[#94A3B8]'
                      }`}
                    />
                    {form.email.trim() && !errors.email && /^\S+@\S+\.\S+$/.test(form.email.trim()) && (
                      <Check className="absolute right-3.5 w-4 h-4 text-[#15803D] pointer-events-none" aria-hidden="true" />
                    )}
                  </div>
                  <p id="enroll-email-help" className="mt-1.5 text-xs text-[#5B6472]">
                    Used for your enrollment receipt, class access link, and certificate record.
                  </p>
                  {errors.email && (
                    <p id="enroll-email-error" role="alert" className="mt-1.5 flex items-center gap-1.5 text-sm text-[#B91C1C] font-medium">
                      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{errors.email}</span>
                    </p>
                  )}
                </div>

                {/* WhatsApp Number */}
                <div>
                  <label htmlFor="enroll-whatsapp" className="block text-sm font-semibold text-[#111827] mb-1.5">
                    WhatsApp number <span className="text-[#B44209]" aria-hidden="true">*</span>
                  </label>
                  <div
                    className={`flex items-stretch rounded-lg bg-white transition-colors focus-within:ring-2 focus-within:ring-[#12326B] focus-within:ring-offset-2 ${
                      errors.whatsapp
                        ? 'border-2 border-[#B91C1C]'
                        : 'border border-[#CBD5E1] hover:border-[#94A3B8]'
                    }`}
                  >
                    <div className="px-3.5 flex items-center gap-2 border-r border-[#DCE3ED] bg-[#F7F9FC] rounded-l-lg shrink-0">
                      <WhatsAppIcon />
                      <span className="text-sm font-semibold text-[#111827] gh-num">+977</span>
                    </div>
                    <div className="relative flex-1 flex items-center">
                      <input
                        ref={whatsappRef}
                        id="enroll-whatsapp"
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        required
                        value={form.whatsapp}
                        onChange={handleWhatsappChange}
                        aria-invalid={Boolean(errors.whatsapp)}
                        aria-describedby={
                          errors.whatsapp ? 'enroll-whatsapp-error enroll-whatsapp-help' : 'enroll-whatsapp-help'
                        }
                        placeholder="98XX XXX XXX"
                        className="w-full min-h-[48px] px-4 py-3 text-base bg-transparent outline-none text-[#111827] placeholder:text-[#9CA3AF] gh-num"
                      />
                      {form.whatsapp.replace(/\D/g, '').length === 10 && !errors.whatsapp && (
                        <Check className="absolute right-3.5 w-4 h-4 text-[#15803D] pointer-events-none" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                  <p id="enroll-whatsapp-help" className="mt-1.5 text-xs text-[#5B6472]">
                    Enter 10 Nepal mobile digits without +977 (for example, 9841 234 567). Used for batch reminders.
                  </p>
                  {errors.whatsapp && (
                    <p id="enroll-whatsapp-error" role="alert" className="mt-1.5 flex items-center gap-1.5 text-sm text-[#B91C1C] font-medium">
                      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{errors.whatsapp}</span>
                    </p>
                  )}
                </div>

                {/* Remarks (Optional) */}
                <div className="pt-1">
                  <label htmlFor="enroll-remarks" className="block text-sm font-medium text-[#5B6472] mb-1.5">
                    Remarks (Optional)
                  </label>
                  <textarea
                    id="enroll-remarks"
                    value={form.remarks}
                    onChange={(e) => setForm((prev) => ({ ...prev, remarks: e.target.value }))}
                    placeholder="Share any questions or specific topics you want covered"
                    rows={3}
                    className="w-full px-4 py-3 text-base rounded-lg bg-white border border-[#CBD5E1] hover:border-[#94A3B8] text-[#111827] placeholder:text-[#9CA3AF] resize-y min-h-[96px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
                  />
                </div>

                {errors.general && (
                  <div role="alert" className="p-4 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm font-medium flex items-start gap-2.5">
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{errors.general}</span>
                  </div>
                )}

                <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#EEF4FD] border border-[#DCE3ED] text-xs text-[#374151]">
                  <Info className="w-4 h-4 text-[#12326B] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Submitting this form creates your reservation and opens the GyanHub payment page to upload payment proof.
                  </span>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* MOBILE STICKY BOTTOM ACTION */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#DCE3ED] px-4 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(18,50,107,0.08)]">
        <div className="max-w-lg mx-auto space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#5B6472]">
              Full fee: <strong className="text-[#111827] gh-num">NPR {pricing.lockedPrice.toLocaleString()}</strong>
            </span>
            <span className="font-semibold text-[#12326B] gh-num">
              Due now: NPR {amountToPay.toLocaleString()}
            </span>
          </div>
          <button
            type="button"
            onClick={handleEnrollment}
            disabled={submitting || !course}
            className="w-full min-h-[48px] bg-[#12326B] hover:bg-[#0C2350] disabled:bg-[#475569] disabled:text-white text-white font-semibold px-4 py-3 rounded-lg transition-colors flex items-center justify-center gap-2 text-sm sm:text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Reserving seat…</span>
              </>
            ) : !isFormValid ? (
              <span>Complete required details to reserve</span>
            ) : (
              <span>Reserve seat · NPR {amountToPay.toLocaleString()} due next</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
