'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Mail,
  X,
  Send,
  Eye,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  CalendarClock,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { NepaliDatePicker, Time12hPicker } from './NepaliDatePicker';
import { formatBsDate, format24hTimeTo12h, todayBsParts, bsPartsToAdIsoDate } from '@/lib/email/nepali-date';

export type BookingsTemplateSlug =
  | 'm1_orientation_reminder'
  | 'm2_payment_reminder'
  | 'a1_booking_confirmed_due';

export interface BookingsEmailContext {
  mode: 'online' | 'physical';
  courseName?: string;
  batchId?: string;
  batchNo?: string;
  bookingStatus?: 'all' | 'confirmed' | 'pending';
  paymentStatus?: 'all' | 'fully_paid' | 'partially_paid' | 'unpaid' | 'outstanding' | 'pending_verification';
  searchQuery?: string;
  startDate?: string;
  timing?: string;
  venue?: string;
  selectedOrderIds?: string[];
  selectedLabel?: string;
  defaultTemplate?: BookingsTemplateSlug | 'orientation_schedule';
}

const DEFAULT_CONTENT: Record<
  BookingsTemplateSlug,
  { subject: string; greeting: string; mainMessage: string; closing: string }
> = {
  m1_orientation_reminder: {
    subject: 'Orientation Details: {{course_name}} ({{batch_name}}) | GyanHub',
    greeting: 'Dear {{student_name}},',
    mainMessage:
      'Your orientation session for {{course_name}} ({{batch_name}}) is scheduled. Please review the session details below and join on time.',
    closing: 'Warm regards,\nGyanHub Academic Team',
  },
  m2_payment_reminder: {
    subject: 'Friendly Reminder: Remaining Fee Balance for {{course_name}} | GyanHub',
    greeting: 'Dear {{student_name}},',
    mainMessage:
      'We hope you are doing well. This is a friendly reminder regarding your remaining fee balance for {{course_name}} ({{batch_name}}). You or your parent/sponsor can complete the payment directly using the secure no-login payment link below.',
    closing: 'Thank you for learning with GyanHub.',
  },
  a1_booking_confirmed_due: {
    subject: 'Booking Confirmed: {{course_name}} ({{batch_name}}) | GyanHub',
    greeting: 'Dear {{student_name}},',
    mainMessage:
      'Your booking for {{course_name}} ({{batch_name}}) has been confirmed! Please find your booking summary and remaining balance details below.',
    closing: 'We look forward to seeing you in class!\nGyanHub Academic Team',
  },
};

export default function BookingsEmailModal({
  open,
  context,
  onClose,
}: {
  open: boolean;
  context: BookingsEmailContext | null;
  onClose: () => void;
}) {
  const [templateSlug, setTemplateSlug] = useState<BookingsTemplateSlug>('m2_payment_reminder');
  const [bookingStatus, setBookingStatus] = useState<string>('all');
  const [paymentStatus, setPaymentStatus] = useState<string>('all');
  const [courseFilter, setCourseFilter] = useState<string>('');

  // Orientation & batch fields (stored internally as Gregorian YYYY-MM-DD + 24h HH:MM; displayed in BS + 12h AM/PM)
  const [courseNameOverride, setCourseNameOverride] = useState<string>('');
  const [orientationDate, setOrientationDate] = useState<string>('');
  const [orientationTime, setOrientationTime] = useState<string>('19:00');
  const [orientationEndTime, setOrientationEndTime] = useState<string>('20:00');
  const [orientationLink, setOrientationLink] = useState<string>('');
  const [venue, setVenue] = useState<string>('GyanHub, Near Eyeplex Mall, New Baneshwor, Kathmandu');
  const [mapLink, setMapLink] = useState<string>('https://maps.app.goo.gl/5ejsLX3YUsPtJjgQ9');
  const [startDate, setStartDate] = useState<string>('');
  const [timing, setTiming] = useState<string>('19:00');
  const [batchLabel, setBatchLabel] = useState<string>('');
  const [instructions, setInstructions] = useState<string>('');

  // Editable campaign-only content fields (never overwrites global master template)
  const [showContentEditor, setShowContentEditor] = useState(false);
  const [subjectOverride, setSubjectOverride] = useState<string>('');
  const [greetingOverride, setGreetingOverride] = useState<string>('');
  const [mainMessageOverride, setMainMessageOverride] = useState<string>('');
  const [extraParagraphs, setExtraParagraphs] = useState<string>('');
  const [closingOverride, setClosingOverride] = useState<string>('');

  // Direct scheduling (Send Now vs Schedule for Later in Nepali BS + 12h AM/PM)
  const [scheduleMode, setScheduleMode] = useState<'now' | 'later'>('now');
  const [scheduleDateAd, setScheduleDateAd] = useState<string>(() => {
    const t = todayBsParts();
    return bsPartsToAdIsoDate(t.year, t.month, t.day) || '';
  });
  const [scheduleTime24, setScheduleTime24] = useState<string>('20:00');

  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [previewData, setPreviewData] = useState<any>(null);
  const [showExcluded, setShowExcluded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const applyTemplateDefaults = useCallback((slug: BookingsTemplateSlug) => {
    const d = DEFAULT_CONTENT[slug];
    setSubjectOverride(d.subject);
    setGreetingOverride('');
    setMainMessageOverride('');
    setExtraParagraphs('');
    setClosingOverride('');
  }, []);

  useEffect(() => {
    if (!open || !context) return;
    const rawTpl = context.defaultTemplate || 'm2_payment_reminder';
    const initialTpl: BookingsTemplateSlug =
      rawTpl === 'orientation_schedule' ? 'm1_orientation_reminder' : rawTpl;
    setTemplateSlug(initialTpl);
    applyTemplateDefaults(initialTpl);
    setShowContentEditor(false);
    setShowExcluded(false);
    setScheduleMode('now');
    setCourseFilter(context.courseName || '');
    setCourseNameOverride(context.courseName || '');
    setStartDate(context.startDate || '');
    setTiming(context.timing || '19:00');
    setBatchLabel(context.batchNo ? `Batch ${context.batchNo}` : '');
    if (context.venue) setVenue(context.venue);
    setBookingStatus(
      context.selectedOrderIds?.length
        ? 'all'
        : initialTpl === 'a1_booking_confirmed_due'
        ? 'confirmed'
        : context.bookingStatus || 'all'
    );
    setPaymentStatus(
      initialTpl === 'm2_payment_reminder' ? 'outstanding' : context.paymentStatus || 'all'
    );
    setFeedback(null);
    setPreviewData(null);
  }, [open, context, applyTemplateDefaults]);

  const scheduledAtUtc = useMemo(() => {
    if (scheduleMode !== 'later' || !scheduleDateAd || !scheduleTime24) return null;
    const d = new Date(`${scheduleDateAd}T${scheduleTime24}:00+05:45`);
    return Number.isFinite(d.getTime()) ? d.toISOString() : null;
  }, [scheduleMode, scheduleDateAd, scheduleTime24]);

  const buildPayload = useCallback(
    (action: 'bookings_email_preview' | 'bookings_email_send') => ({
      action,
      mode: context?.mode || 'online',
      courseFilter: context?.selectedOrderIds?.length ? '' : courseFilter,
      batchId: context?.selectedOrderIds?.length ? '' : context?.batchId || '',
      batchNo: context?.selectedOrderIds?.length ? '' : context?.batchNo || '',
      bookingStatus,
      paymentStatus,
      selectedOrderIds: context?.selectedOrderIds || [],
      templateSlug,
      scheduleMode,
      scheduledAtUtc,
      overrides: {
        subjectOverride,
        greetingOverride,
        mainMessageOverride,
        extraParagraphs,
        closingOverride,
        courseNameOverride,
        orientationDate,
        orientationTime,
        orientationEndTime,
        orientationLink,
        venue,
        mapLink,
        startDate,
        timing,
        batchLabel,
        instructions,
      },
    }),
    [
      context,
      courseFilter,
      bookingStatus,
      paymentStatus,
      templateSlug,
      scheduleMode,
      scheduledAtUtc,
      subjectOverride,
      greetingOverride,
      mainMessageOverride,
      extraParagraphs,
      closingOverride,
      courseNameOverride,
      orientationDate,
      orientationTime,
      orientationEndTime,
      orientationLink,
      venue,
      mapLink,
      startDate,
      timing,
      batchLabel,
      instructions,
    ]
  );

  const loadPreview = useCallback(async () => {
    if (!open || !context) return;
    setLoading(true);
    try {
      const res = await fetch('/gh-command/email-management/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload('bookings_email_preview')),
      });
      const json = await res.json();
      if (res.ok) setPreviewData(json);
      else setFeedback({ type: 'err', text: json.error || 'Preview failed' });
    } catch {
      setFeedback({ type: 'err', text: 'Failed to connect to email preview service.' });
    } finally {
      setLoading(false);
    }
  }, [open, context, buildPayload]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      void loadPreview();
    }, 280);
    return () => clearTimeout(t);
  }, [open, loadPreview]);

  if (!open || !context) return null;

  const handleSelectTemplate = (slug: BookingsTemplateSlug) => {
    setTemplateSlug(slug);
    applyTemplateDefaults(slug);
    if (slug === 'm2_payment_reminder') {
      setPaymentStatus('outstanding');
    } else if (slug === 'a1_booking_confirmed_due') {
      setBookingStatus('confirmed');
      setPaymentStatus('all');
    } else {
      setPaymentStatus('all');
    }
  };

  const handleRestoreDefault = () => {
    applyTemplateDefaults(templateSlug);
    setInstructions('');
    setFeedback({ type: 'ok', text: 'Restored default template content for this send.' });
  };

  const handleSendTest = async () => {
    setSending(true);
    setFeedback(null);
    try {
      const res = await fetch('/gh-command/email-management/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_test',
          templateSlug,
          recipientEmail: 'infogyanhubofficial@gmail.com',
          overrideSubject: subjectOverride || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Test send failed');
      setFeedback({
        type: 'ok',
        text: `Test email sent to infogyanhubofficial@gmail.com via ${json.provider} (${json.outcome}).`,
      });
    } catch (e: unknown) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Test send failed' });
    } finally {
      setSending(false);
    }
  };

  const handleConfirmSend = async () => {
    if (!previewData || previewData.eligibleCount === 0) {
      setFeedback({ type: 'err', text: 'No eligible recipients match the current filters.' });
      return;
    }
    if (scheduleMode === 'later') {
      if (!scheduledAtUtc || Date.parse(scheduledAtUtc) < Date.now() - 60_000) {
        setFeedback({ type: 'err', text: 'Please select a future Nepali date and time for scheduling.' });
        return;
      }
    }
    const scheduleSummary =
      scheduleMode === 'later'
        ? `SCHEDULE for ${formatBsDate(scheduleDateAd)}, ${format24hTimeTo12h(scheduleTime24)}`
        : 'SEND NOW';
    const confirmed = window.confirm(
      `Confirm ${scheduleSummary} to ${previewData.eligibleCount} eligible student(s)?\n(${previewData.excludedCount} excluded by safety filters)`
    );
    if (!confirmed) return;

    setSending(true);
    setFeedback(null);
    try {
      const res = await fetch('/gh-command/email-management/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload('bookings_email_send')),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Send failed');
      setFeedback({
        type: 'ok',
        text: json.scheduled
          ? `Scheduled ${json.queued} email(s) for ${formatBsDate(scheduleDateAd)}, ${format24hTimeTo12h(scheduleTime24)} (${json.skipped} skipped). View anytime in Email Management → Scheduled Emails.`
          : `Queued ${json.queued} email(s) for immediate delivery (${json.skipped} skipped).`,
      });
    } catch (e: unknown) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Send failed' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[10050] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#0D2350] text-white shrink-0">
          <div className="flex items-center gap-2.5">
            <Mail size={19} className="text-[#F26B1D]" />
            <div>
              <h2 className="font-bold text-base leading-tight">
                Send Email · {context.mode === 'physical' ? 'Physical Class' : 'Online Course'} Bookings
              </h2>
              <p className="text-xs text-blue-200">
                {context.selectedOrderIds?.length
                  ? `Targeted selection: ${context.selectedLabel || `${context.selectedOrderIds.length} selected record(s)`}`
                  : 'Automatically inherits your active table filters across all server pages'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-white"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* Left Controls */}
          <div className="lg:col-span-6 p-4 sm:p-5 space-y-4 text-xs">
            {feedback && (
              <div
                className={`p-3 rounded-lg border flex items-start gap-2 ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {feedback.type === 'ok' ? (
                  <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
                ) : (
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            {/* Inherited filter pills */}
            <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200/80 space-y-1.5">
              <div className="font-bold text-[#0D2350]">Active Recipient Scope</div>
              <div className="flex flex-wrap gap-1.5">
                <span className="px-2 py-0.5 rounded-full bg-white border border-blue-200 text-[#0D2350] font-semibold">
                  Mode: {context.mode === 'physical' ? 'Physical' : 'Online'}
                </span>
                {courseFilter && (
                  <span className="px-2 py-0.5 rounded-full bg-white border border-blue-200 text-[#0D2350] font-semibold">
                    Course: {courseFilter}
                  </span>
                )}
                {batchLabel && (
                  <span className="px-2 py-0.5 rounded-full bg-white border border-blue-200 text-[#0D2350] font-semibold">
                    {batchLabel}
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-full bg-white border border-blue-200 text-[#0D2350] font-semibold">
                  Booking: {bookingStatus}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white border border-blue-200 text-[#0D2350] font-semibold">
                  Payment: {paymentStatus.replace('_', ' ')}
                </span>
              </div>
            </div>

            {/* Step 1: Exactly 3 simplified template choices */}
            <div>
              <label className="block font-bold text-slate-700 mb-1.5">1. Choose Email Template</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    {
                      slug: 'm1_orientation_reminder' as const,
                      title: 'Orientation',
                      sub: 'Schedule, link, venue & calendar',
                    },
                    {
                      slug: 'm2_payment_reminder' as const,
                      title: 'Remaining Due Payment',
                      sub: 'Live balance + no-login pay link',
                    },
                    {
                      slug: 'a1_booking_confirmed_due' as const,
                      title: 'A1 · Confirmed Booking',
                      sub: 'Once per student, course & batch',
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => handleSelectTemplate(item.slug)}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      templateSlug === item.slug
                        ? 'border-[#0D2350] bg-blue-50 ring-2 ring-[#0D2350]/15'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="font-bold text-[#0D2350] text-xs">{item.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{item.sub}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Optional quick filter adjustments when not targeting selected rows */}
            {!context.selectedOrderIds?.length && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Booking Status</label>
                  <select
                    value={bookingStatus}
                    onChange={(e) => setBookingStatus(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                  >
                    <option value="all">All Bookings</option>
                    <option value="confirmed">Confirmed Only</option>
                    <option value="pending">Pending Only</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Payment Status</label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                  >
                    <option value="all">All Payment Statuses</option>
                    <option value="outstanding">Outstanding Balance (&gt; 0)</option>
                    <option value="fully_paid">Fully Paid</option>
                    <option value="partially_paid">Partially Paid</option>
                    <option value="unpaid">Unpaid</option>
                    <option value="pending_verification">Awaiting Verification</option>
                  </select>
                </div>
              </div>
            )}

            {/* Orientation-specific fields (with Nepali BS Date Picker + 12h AM/PM Time Picker) */}
            {(templateSlug === 'm1_orientation_reminder' || templateSlug === 'a1_booking_confirmed_due') && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="font-bold text-slate-800">
                  {templateSlug === 'm1_orientation_reminder'
                    ? 'Orientation Details (Nepali Date & 12-Hour Time)'
                    : 'Batch & Optional Orientation Details'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className="block text-slate-600 mb-1">Course Name (auto-inherited, editable)</label>
                    <input
                      value={courseNameOverride}
                      onChange={(e) => setCourseNameOverride(e.target.value)}
                      placeholder="e.g. Civil Engineering License Preparation"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Orientation Date (Nepali BS)</label>
                    <NepaliDatePicker
                      value={orientationDate}
                      onChange={setOrientationDate}
                      placeholder="Select Nepali date"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Batch Label</label>
                    <input
                      value={batchLabel}
                      onChange={(e) => setBatchLabel(e.target.value)}
                      placeholder="Batch 12"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Start Time (AM/PM)</label>
                    <Time12hPicker value={orientationTime} onChange={setOrientationTime} className="w-full" />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">End Time (AM/PM)</label>
                    <Time12hPicker value={orientationEndTime} onChange={setOrientationEndTime} className="w-full" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-slate-600 mb-1">Class Start Date (Nepali BS, optional)</label>
                    <NepaliDatePicker
                      value={startDate}
                      onChange={setStartDate}
                      placeholder="Select class start date"
                    />
                  </div>
                </div>
                {context.mode === 'online' ? (
                  <div>
                    <label className="block text-slate-600 mb-1">Google Meet / Orientation Joining Link</label>
                    <input
                      value={orientationLink}
                      onChange={(e) => setOrientationLink(e.target.value)}
                      placeholder="https://meet.google.com/xxx-xxxx-xxx"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
                    />
                    {orientationLink.trim() && !/^https?:\/\/\S+/i.test(orientationLink.trim()) && (
                      <p className="text-[11px] text-red-600 mt-1">
                        Enter a valid URL starting with https:// so the Join Orientation and Google Calendar links work.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2">
                    <div>
                      <label className="block text-slate-600 mb-1">Physical Venue</label>
                      <input
                        value={venue}
                        onChange={(e) => setVenue(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 mb-1">Google Maps Link (optional)</label>
                      <input
                        value={mapLink}
                        onChange={(e) => setMapLink(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
                      />
                    </div>
                  </div>
                )}
                <div>
                  <label className="block text-slate-600 mb-1">Orientation / Additional Instructions</label>
                  <textarea
                    rows={2}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder="Optional instructions shown inside the email..."
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
                  />
                </div>
              </div>
            )}

            {templateSlug === 'm2_payment_reminder' && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                <strong>Automatic Live Balance &amp; No-Login Payment Link:</strong> Each student receives their
                live verified total, paid amount, remaining NPR balance, and a secure shareable payment link
                (parents/sponsors can pay without signing in). Fully paid and pending-verification orders are
                automatically excluded.
              </div>
            )}

            {templateSlug === 'a1_booking_confirmed_due' && (
              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-[#0D2350]">
                <strong>A1 Duplicate Protection Active:</strong> Restricted to 1 send per student for each
                course + batch. Students who already received A1 for this course and batch are automatically
                skipped (a different batch remains eligible).
              </div>
            )}

            {/* Step 2: Editable Email Content (Campaign-Only Override, Safe Plain Text) */}
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50">
                <button
                  type="button"
                  onClick={() => setShowContentEditor((v) => !v)}
                  className="flex items-center gap-1.5 font-bold text-[#0D2350]"
                >
                  <span>2. Customize Email Content (This Send Only)</span>
                  {showContentEditor ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
                <button
                  type="button"
                  onClick={handleRestoreDefault}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-[#F26B1D]"
                >
                  <RotateCcw size={12} /> Restore Default
                </button>
              </div>
              {showContentEditor && (
                <div className="p-3.5 space-y-2.5 bg-white border-t border-slate-200">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Subject</label>
                    <input
                      value={subjectOverride}
                      onChange={(e) => setSubjectOverride(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Greeting (optional)</label>
                    <input
                      value={greetingOverride}
                      onChange={(e) => setGreetingOverride(e.target.value)}
                      placeholder="Dear {{student_name}},"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Main Message (optional)</label>
                    <textarea
                      rows={3}
                      value={mainMessageOverride}
                      onChange={(e) => setMainMessageOverride(e.target.value)}
                      placeholder="Leave blank to keep the approved default message. Plain text with blank lines for paragraphs."
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Additional Paragraphs (optional)</label>
                    <textarea
                      rows={2}
                      value={extraParagraphs}
                      onChange={(e) => setExtraParagraphs(e.target.value)}
                      placeholder="Extra notes, reminders, or announcements..."
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Closing Message (optional)</label>
                    <input
                      value={closingOverride}
                      onChange={(e) => setClosingOverride(e.target.value)}
                      placeholder="Warm regards, GyanHub Academic Team"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Edits apply only to this send and never modify the approved global master template. Required
                    branding, summary cards, and secure payment links are preserved automatically.
                  </p>
                </div>
              )}
            </div>

            {/* Step 3: Delivery Timing (Send Now vs Schedule for Later in Nepali BS) */}
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
              <div className="font-bold text-[#0D2350] flex items-center gap-1.5">
                <CalendarClock size={14} className="text-[#F26B1D]" />
                <span>3. Delivery Timing</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setScheduleMode('now')}
                  className={`py-2 px-3 rounded-lg font-bold border text-center ${
                    scheduleMode === 'now'
                      ? 'bg-[#0D2350] text-white border-[#0D2350]'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  Send Now
                </button>
                <button
                  type="button"
                  onClick={() => setScheduleMode('later')}
                  className={`py-2 px-3 rounded-lg font-bold border text-center ${
                    scheduleMode === 'later'
                      ? 'bg-[#F26B1D] text-white border-[#F26B1D]'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  Schedule for Later
                </button>
              </div>
              {scheduleMode === 'later' && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-slate-600 mb-1">Nepali Date (BS)</label>
                      <NepaliDatePicker
                        value={scheduleDateAd}
                        onChange={setScheduleDateAd}
                        allowClear={false}
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 mb-1">Time (AM/PM, Nepal Time)</label>
                      <Time12hPicker value={scheduleTime24} onChange={setScheduleTime24} className="w-full" />
                    </div>
                  </div>
                  {scheduleDateAd && (
                    <div className="p-2 rounded-lg bg-white border border-orange-200 text-[11px] text-slate-800">
                      <strong>Scheduled dispatch:</strong> {formatBsDate(scheduleDateAd)},{' '}
                      {format24hTimeTo12h(scheduleTime24)} (Nepal Time). Balance &amp; eligibility will be
                      re-verified right before sending, and payment links will be refreshed automatically.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Recipient Summary & Excluded Reasons */}
            {previewData && (
              <div className="p-3.5 rounded-xl bg-slate-900 text-white space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold">Eligible Recipients</span>
                  <span className="text-lg font-extrabold text-[#F26B1D]">
                    {previewData.eligibleCount}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                  <span>Excluded by Safety Filters</span>
                  <button
                    type="button"
                    onClick={() => setShowExcluded((v) => !v)}
                    className="underline font-semibold text-amber-300 hover:text-amber-200"
                  >
                    {previewData.excludedCount} {showExcluded ? '(hide)' : '(view reasons)'}
                  </button>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                  <span>Provider / Remaining Daily Quota</span>
                  <span>
                    Resend · {previewData.remainingDailyQuota} left today
                  </span>
                </div>
                {previewData.quotaWarning && (
                  <div className="p-2 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px]">
                    {previewData.quotaWarning}
                  </div>
                )}
                {showExcluded && Array.isArray(previewData.excludedRecipients) && previewData.excludedRecipients.length > 0 && (
                  <div className="mt-2 max-h-36 overflow-y-auto rounded-lg bg-slate-800 p-2 space-y-1 text-[11px]">
                    {previewData.excludedRecipients.map((ex: any, i: number) => (
                      <div key={i} className="flex items-center justify-between gap-2 border-b border-slate-700/70 pb-1">
                        <span className="truncate text-slate-200">
                          {ex.name} ({ex.email})
                        </span>
                        <span className="text-amber-300 shrink-0">{ex.reason}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Live Branded Preview */}
          <div className="lg:col-span-6 p-4 sm:p-5 bg-slate-50 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#0D2350]">
                <Eye size={14} /> Live Branded Email Preview
              </div>
              <div className="flex rounded-lg border border-slate-300 bg-white overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => setPreviewMode('desktop')}
                  className={`px-3 py-1 font-semibold ${
                    previewMode === 'desktop' ? 'bg-[#0D2350] text-white' : 'text-slate-600'
                  }`}
                >
                  Desktop
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('mobile')}
                  className={`px-3 py-1 font-semibold ${
                    previewMode === 'mobile' ? 'bg-[#0D2350] text-white' : 'text-slate-600'
                  }`}
                >
                  Mobile
                </button>
              </div>
            </div>

            {previewData?.samplePreview ? (
              <div className="flex-1 flex flex-col">
                <div className="mb-2 p-2.5 rounded-lg bg-white border border-slate-200 text-xs">
                  <div>
                    <span className="font-bold text-slate-500">Subject:</span>{' '}
                    <span className="font-semibold text-slate-900">
                      {previewData.samplePreview.subject}
                    </span>
                  </div>
                </div>
                <div className="flex-1 flex justify-center bg-slate-200/70 rounded-xl p-3 overflow-auto">
                  <iframe
                    title="Live email preview"
                    srcDoc={previewData.samplePreview.html}
                    className={`bg-white rounded-lg shadow border border-slate-200 transition-all ${
                      previewMode === 'mobile' ? 'w-[375px] min-h-[540px]' : 'w-full min-h-[540px]'
                    }`}
                  />
                </div>
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
                {loading ? 'Loading live preview...' : 'Select a template to preview.'}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            disabled={sending}
            onClick={handleSendTest}
            className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Send Test to Gmail
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={sending || loading || !previewData?.eligibleCount}
              onClick={handleConfirmSend}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#F26B1D] hover:bg-[#d95a12] text-white text-xs font-bold disabled:opacity-50"
            >
              {scheduleMode === 'later' ? <CalendarClock size={14} /> : <Send size={14} />}
              <span>
                {sending
                  ? scheduleMode === 'later'
                    ? 'Scheduling...'
                    : 'Queueing...'
                  : scheduleMode === 'later'
                  ? `Schedule for ${previewData?.eligibleCount ?? 0} Student(s)`
                  : `Send Now to ${previewData?.eligibleCount ?? 0} Student(s)`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
