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
  Search,
  UserPlus,
  Pencil,
  Check,
  Users,
  Monitor,
  Smartphone,
  FileText,
} from 'lucide-react';
import { NepaliDatePicker, Time12hPicker } from './NepaliDatePicker';
import { formatBsDate, format24hTimeTo12h, todayBsParts, bsPartsToAdIsoDate } from '@/lib/email/nepali-date';
import {
  detectMissingPersonalVariables,
  getDefaultCopyForTemplate,
} from '@/lib/email/composer-copy';

export interface ComposerRecipient {
  key: string;
  name: string;
  email: string;
  originalEmail?: string;
  orderId?: string;
  sourceTable?: 'orders_v2' | 'certificates' | 'email_contacts' | 'manual';
  recordId?: string;
  course?: string;
  batch?: string;
  locked?: number;
  paid?: number;
  remaining?: number;
  pending?: number;
  isConfirmed?: boolean;
  startDateIso?: string;
  timing?: string;
  venue?: string;
  certificateCode?: string;
  certificateUrl?: string;
  verifyUrl?: string;
  issueDate?: string;
  selected: boolean;
  updateSavedRecord?: boolean;
}

export interface UnifiedComposerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  source: 'bookings' | 'crm' | 'certificates' | 'campaign' | 'custom';
  mode?: 'online' | 'physical';
  allowedTemplates: Array<{ slug: string; title: string; subtitle: string }>;
  defaultTemplate: string;
  /** Optional pre-populated recipients (CRM, Certificates, Campaign) */
  initialRecipients?: Omit<ComposerRecipient, 'selected'>[];
  /** Optional bookings query when source === 'bookings' */
  bookingsQuery?: {
    mode: 'online' | 'physical';
    courseFilter?: string;
    batchId?: string;
    batchNo?: string;
    bookingStatus?: string;
    paymentStatus?: string;
    selectedOrderIds?: string[];
  };
  /** Optional campaign query when source === 'campaign' */
  campaignQuery?: {
    purpose: 'transactional' | 'marketing';
    matchMode: 'union' | 'intersection';
    includeScopes: Array<{ type: string; value?: string }>;
    excludeScopes: Array<{ type: string; value?: string }>;
    courseFilter?: string;
    manualEmails?: string[];
  };
  campaignName?: string;
  initialCourseName?: string;
  initialBatchLabel?: string;
  initialStartDate?: string;
  initialTiming?: string;
  initialVenue?: string;
  /** Render inline inside a page instead of a modal overlay */
  inline?: boolean;
  onSuccess?: (result: { queued: number; skipped: number; scheduled: boolean }) => void;
}

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export default function UnifiedEmailComposer({
  open,
  onClose,
  title,
  subtitle,
  source,
  mode = 'online',
  allowedTemplates,
  defaultTemplate,
  initialRecipients,
  bookingsQuery,
  campaignQuery,
  campaignName,
  initialCourseName = '',
  initialBatchLabel = '',
  initialStartDate = '',
  initialTiming = '19:00',
  initialVenue = 'GyanHub, Near Eyeplex Mall, New Baneshwor, Kathmandu',
  inline = false,
  onSuccess,
}: UnifiedComposerProps) {
  const [templateSlug, setTemplateSlug] = useState<string>(defaultTemplate);
  const [bookingStatus, setBookingStatus] = useState<string>(bookingsQuery?.bookingStatus || 'all');
  const [paymentStatus, setPaymentStatus] = useState<string>(bookingsQuery?.paymentStatus || 'all');

  // Recipients state (full editable list)
  const [recipients, setRecipients] = useState<ComposerRecipient[]>([]);
  const [recipientsLoaded, setRecipientsLoaded] = useState(false);
  const [recipientSearch, setRecipientSearch] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingEmailVal, setEditingEmailVal] = useState('');
  const [newRecName, setNewRecName] = useState('');
  const [newRecEmail, setNewRecEmail] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [updateAllEditedRecords, setUpdateAllEditedRecords] = useState(false);

  // Pre-filled plain-text copy (always initialized with complete plain-text copy)
  const [subject, setSubject] = useState('');
  const [greeting, setGreeting] = useState('');
  const [mainMessage, setMainMessage] = useState('');
  const [extraParagraphs, setExtraParagraphs] = useState('');
  const [closing, setClosing] = useState('');

  // Orientation / Schedule details
  const [courseNameOverride, setCourseNameOverride] = useState(initialCourseName);
  const [batchLabel, setBatchLabel] = useState(initialBatchLabel);
  const [orientationDate, setOrientationDate] = useState('');
  const [orientationTime, setOrientationTime] = useState('19:00');
  const [orientationEndTime, setOrientationEndTime] = useState('20:00');
  const [orientationLink, setOrientationLink] = useState('');
  const [venue, setVenue] = useState(initialVenue);
  const [mapLink, setMapLink] = useState('https://maps.app.goo.gl/5ejsLX3YUsPtJjgQ9');
  const [startDate, setStartDate] = useState(initialStartDate);
  const [timing, setTiming] = useState(initialTiming);
  const [instructions, setInstructions] = useState('');

  // Schedule
  const [scheduleMode, setScheduleMode] = useState<'now' | 'later'>('now');
  const [scheduleDateAd, setScheduleDateAd] = useState<string>(() => {
    const t = todayBsParts();
    return bsPartsToAdIsoDate(t.year, t.month, t.day) || '';
  });
  const [scheduleTime24, setScheduleTime24] = useState<string>('20:00');

  // Preview state
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile' | 'text'>('desktop');
  const [previewIdx, setPreviewIdx] = useState<number>(0);
  const [previewData, setPreviewData] = useState<any>(null);
  const [showExcluded, setShowExcluded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [confirmingSend, setConfirmingSend] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const applyDefaults = useCallback((slug: string) => {
    const d = getDefaultCopyForTemplate(slug);
    setSubject(d.subject);
    setGreeting(d.greeting);
    setMainMessage(d.mainMessage);
    setExtraParagraphs('');
    setClosing(d.closing);
  }, []);

  // Reset when opened
  useEffect(() => {
    if (!open) return;
    setTemplateSlug(defaultTemplate);
    applyDefaults(defaultTemplate);
    setCourseNameOverride(initialCourseName);
    setBatchLabel(initialBatchLabel);
    setStartDate(initialStartDate);
    setTiming(initialTiming || '19:00');
    setVenue(initialVenue || 'GyanHub, Near Eyeplex Mall, New Baneshwor, Kathmandu');
    setBookingStatus(
      bookingsQuery?.selectedOrderIds?.length
        ? 'all'
        : defaultTemplate === 'a1_booking_confirmed_due'
        ? 'confirmed'
        : bookingsQuery?.bookingStatus || 'all'
    );
    setPaymentStatus(
      defaultTemplate === 'm2_payment_reminder'
        ? 'outstanding'
        : bookingsQuery?.paymentStatus || 'all'
    );
    setScheduleMode('now');
    setConfirmingSend(false);
    setFeedback(null);
    setPreviewIdx(0);
    setUpdateAllEditedRecords(false);
    setRecipientSearch('');
    setEditingKey(null);
    setAddError(null);

    if (initialRecipients && initialRecipients.length > 0) {
      setRecipients(
        initialRecipients.map((r) => ({
          ...r,
          originalEmail: r.originalEmail ?? r.email,
          selected: true,
          updateSavedRecord: false,
        }))
      );
      setRecipientsLoaded(true);
    } else {
      setRecipients([]);
      setRecipientsLoaded(false);
    }
  }, [
    open,
    defaultTemplate,
    applyDefaults,
    initialCourseName,
    initialBatchLabel,
    initialStartDate,
    initialTiming,
    initialVenue,
    bookingsQuery,
    initialRecipients,
  ]);

  const scheduledAtUtc = useMemo(() => {
    if (scheduleMode !== 'later' || !scheduleDateAd || !scheduleTime24) return null;
    const d = new Date(`${scheduleDateAd}T${scheduleTime24}:00+05:45`);
    return Number.isFinite(d.getTime()) ? d.toISOString() : null;
  }, [scheduleMode, scheduleDateAd, scheduleTime24]);

  const selectedRecipients = useMemo(
    () => recipients.filter((r) => r.selected),
    [recipients]
  );

  const editedCount = useMemo(
    () =>
      recipients.filter(
        (r) =>
          r.selected &&
          r.recordId &&
          r.originalEmail &&
          r.email.trim().toLowerCase() !== r.originalEmail.trim().toLowerCase()
      ).length,
    [recipients]
  );

  const missingVariables = useMemo(
    () =>
      detectMissingPersonalVariables(templateSlug, {
        subject,
        greeting,
        mainMessage,
        extraParagraphs,
        closing,
      }),
    [templateSlug, subject, greeting, mainMessage, extraParagraphs, closing]
  );

  const buildPayload = useCallback(
    (action: 'manual_compose_preview' | 'manual_compose_test' | 'manual_compose_send') => ({
      action,
      source,
      mode,
      templateSlug,
      campaignName,
      previewRecipientIndex: previewIdx,
      scheduleMode,
      scheduledAtUtc,
      bookingsQuery:
        source === 'bookings'
          ? {
              mode,
              courseFilter: bookingsQuery?.selectedOrderIds?.length ? '' : bookingsQuery?.courseFilter || '',
              batchId: bookingsQuery?.selectedOrderIds?.length ? '' : bookingsQuery?.batchId || '',
              batchNo: bookingsQuery?.selectedOrderIds?.length ? '' : bookingsQuery?.batchNo || '',
              bookingStatus,
              paymentStatus,
              selectedOrderIds: bookingsQuery?.selectedOrderIds || [],
            }
          : undefined,
      campaignQuery: source === 'campaign' ? campaignQuery : undefined,
      customRecipients: recipientsLoaded
        ? selectedRecipients.map((r) => ({
            ...r,
            updateSavedRecord: updateAllEditedRecords && Boolean(r.recordId),
          }))
        : undefined,
      overrides: {
        subjectOverride: subject,
        greetingOverride: greeting,
        mainMessageOverride: mainMessage,
        extraParagraphs,
        closingOverride: closing,
        courseNameOverride,
        batchLabel,
        orientationDate,
        orientationTime,
        orientationEndTime,
        orientationLink,
        venue,
        mapLink,
        startDate,
        timing,
        instructions,
      },
    }),
    [
      source,
      mode,
      templateSlug,
      campaignName,
      previewIdx,
      scheduleMode,
      scheduledAtUtc,
      bookingsQuery,
      bookingStatus,
      paymentStatus,
      campaignQuery,
      recipientsLoaded,
      selectedRecipients,
      updateAllEditedRecords,
      subject,
      greeting,
      mainMessage,
      extraParagraphs,
      closing,
      courseNameOverride,
      batchLabel,
      orientationDate,
      orientationTime,
      orientationEndTime,
      orientationLink,
      venue,
      mapLink,
      startDate,
      timing,
      instructions,
    ]
  );

  // Initial load & live preview refresh
  const loadPreview = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    try {
      const res = await fetch('/gh-command/email-management/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload('manual_compose_preview')),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: json.error || 'Preview failed' });
        return;
      }
      setPreviewData(json);
      if (!recipientsLoaded && Array.isArray(json.eligibleRecipients)) {
        setRecipients(
          json.eligibleRecipients.map((r: any) => ({
            ...r,
            selected: true,
            updateSavedRecord: false,
          }))
        );
        setRecipientsLoaded(true);
      }
    } catch {
      setFeedback({ type: 'err', text: 'Unable to load email preview.' });
    } finally {
      setLoading(false);
    }
  }, [open, buildPayload, recipientsLoaded]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      void loadPreview();
    }, 260);
    return () => clearTimeout(t);
  }, [open, loadPreview]);

  // Reload server recipient list when bookings filter changes
  const handleFilterChange = (kind: 'booking' | 'payment', val: string) => {
    if (kind === 'booking') setBookingStatus(val);
    else setPaymentStatus(val);
    setRecipientsLoaded(false);
    setPreviewIdx(0);
  };

  const handleTemplateSwitch = (slug: string) => {
    setTemplateSlug(slug);
    applyDefaults(slug);
    if (source === 'bookings' && !bookingsQuery?.selectedOrderIds?.length) {
      if (slug === 'm2_payment_reminder') setPaymentStatus('outstanding');
      else if (slug === 'a1_booking_confirmed_due') {
        setBookingStatus('confirmed');
        setPaymentStatus('all');
      } else {
        setPaymentStatus('all');
      }
      setRecipientsLoaded(false);
    }
    setConfirmingSend(false);
  };

  const handleToggleRecipient = (key: string) => {
    setRecipients((prev) =>
      prev.map((r) => (r.key === key ? { ...r, selected: !r.selected } : r))
    );
    setPreviewIdx(0);
    setConfirmingSend(false);
  };

  const handleSaveEditedEmail = (key: string) => {
    const trimmed = editingEmailVal.trim().toLowerCase();
    if (!SIMPLE_EMAIL_RE.test(trimmed)) {
      setAddError('Enter a valid email address before saving.');
      return;
    }
    setAddError(null);
    setRecipients((prev) =>
      prev.map((r) => (r.key === key ? { ...r, email: trimmed } : r))
    );
    setEditingKey(null);
    setEditingEmailVal('');
  };

  const handleAddRecipient = () => {
    const email = newRecEmail.trim().toLowerCase();
    const name = newRecName.trim() || 'Student';
    if (!SIMPLE_EMAIL_RE.test(email)) {
      setAddError('Enter a valid email address to add.');
      return;
    }
    if (recipients.some((r) => r.email.trim().toLowerCase() === email)) {
      setAddError('This email address is already in the recipient list.');
      return;
    }
    setAddError(null);
    setRecipients((prev) => [
      {
        key: `added:${Date.now()}:${email}`,
        name,
        email,
        originalEmail: email,
        sourceTable: 'manual',
        course: courseNameOverride || initialCourseName || 'GyanHub Course',
        batch: batchLabel || initialBatchLabel || 'Assigned Batch',
        selected: true,
      },
      ...prev,
    ]);
    setNewRecName('');
    setNewRecEmail('');
    setRecipientsLoaded(true);
    setPreviewIdx(0);
  };

  const handleSendTest = async () => {
    setSending(true);
    setFeedback(null);
    try {
      const res = await fetch('/gh-command/email-management/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload('manual_compose_test')),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || json.result?.error || 'Test email failed');
      }
      setFeedback({
        type: 'ok',
        text: `Test email sent to infogyanhubofficial@gmail.com with your exact edited text (${json.provider || 'resend'}).`,
      });
    } catch (e: unknown) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Test send failed' });
    } finally {
      setSending(false);
    }
  };

  const handleExecuteSend = async () => {
    if (!previewData || previewData.eligibleCount === 0) {
      setFeedback({ type: 'err', text: 'No eligible recipients selected.' });
      setConfirmingSend(false);
      return;
    }
    if (scheduleMode === 'later') {
      if (!scheduledAtUtc || Date.parse(scheduledAtUtc) < Date.now() - 60_000) {
        setFeedback({ type: 'err', text: 'Please select a future Nepali date and time.' });
        setConfirmingSend(false);
        return;
      }
    }
    setSending(true);
    setFeedback(null);
    try {
      const res = await fetch('/gh-command/email-management/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload('manual_compose_send')),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Send failed');
      setConfirmingSend(false);
      setFeedback({
        type: 'ok',
        text: json.scheduled
          ? `Scheduled ${json.queued} email(s) for ${formatBsDate(scheduleDateAd)}, ${format24hTimeTo12h(scheduleTime24)} (${json.skipped} skipped${json.updatedRecords ? `, ${json.updatedRecords} saved record(s) updated` : ''}).`
          : `Queued ${json.queued} email(s) for delivery (${json.skipped} skipped${json.updatedRecords ? `, ${json.updatedRecords} saved record(s) updated` : ''}).`,
      });
      onSuccess?.({ queued: json.queued, skipped: json.skipped, scheduled: Boolean(json.scheduled) });
    } catch (e: unknown) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Send failed' });
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  const filteredRecipients = recipients.filter((r) => {
    const q = recipientSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      r.name.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      (r.course || '').toLowerCase().includes(q)
    );
  });

  const eligibleForPreview: any[] = Array.isArray(previewData?.eligibleRecipients)
    ? previewData.eligibleRecipients
    : [];

  const shellContent = (
    <div
      className={`bg-white flex flex-col overflow-hidden ${
        inline
          ? 'rounded-2xl border border-[#DCE5F7] shadow-2xs w-full'
          : 'rounded-2xl shadow-2xl border border-[#DCE5F7] w-full max-w-6xl max-h-[94vh]'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3.5 bg-[#1B3B8B] text-white shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Mail size={19} className="text-[#F37021] shrink-0" />
          <div className="min-w-0">
            <h2 className="font-bold text-base leading-tight truncate">{title}</h2>
            {subtitle && <p className="text-xs text-blue-100 truncate">{subtitle}</p>}
          </div>
        </div>
        {!inline && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-white"
            aria-label="Close composer"
          >
            <X size={18} />
          </button>
        )}
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#DCE5F7]">
        {/* Left: Recipients + Message + Schedule */}
        <div className="lg:col-span-6 p-4 sm:p-5 space-y-4 text-xs">
          {feedback && (
            <div
              className={`p-3 rounded-xl border flex items-start gap-2 ${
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

          {/* 1. Template Selector */}
          {allowedTemplates.length > 1 && (
            <div>
              <label className="block font-bold text-[#1B3B8B] mb-1.5">1. Email Template</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {allowedTemplates.map((item) => (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => handleTemplateSwitch(item.slug)}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      templateSlug === item.slug
                        ? 'border-[#1B3B8B] bg-[#F4F7FC] ring-2 ring-[#1B3B8B]/15'
                        : 'border-[#DCE5F7] hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="font-bold text-[#1B3B8B] text-xs">{item.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{item.subtitle}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Optional bookings filter quick-adjust */}
          {source === 'bookings' && !bookingsQuery?.selectedOrderIds?.length && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Booking Status</label>
                <select
                  value={bookingStatus}
                  onChange={(e) => handleFilterChange('booking', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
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
                  onChange={(e) => handleFilterChange('payment', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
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

          {/* 2. Full Editable Recipient List */}
          <div className="rounded-xl border border-[#DCE5F7] bg-[#F4F7FC]/60 overflow-hidden">
            <div className="px-3.5 py-2.5 bg-[#EEF3FC] border-b border-[#DCE5F7] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-[#1B3B8B]">
                <Users size={14} className="text-[#F37021]" />
                <span>
                  2. Recipients ({selectedRecipients.length} selected of {recipients.length})
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setRecipients((prev) => prev.map((r) => ({ ...r, selected: true })))}
                  className="font-semibold text-[#1B3B8B] hover:underline"
                >
                  Tick all
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => setRecipients((prev) => prev.map((r) => ({ ...r, selected: false })))}
                  className="font-semibold text-slate-600 hover:underline"
                >
                  Untick all
                </button>
              </div>
            </div>

            <div className="p-3 space-y-2.5">
              {/* Search & Add recipient */}
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  value={recipientSearch}
                  onChange={(e) => setRecipientSearch(e.target.value)}
                  placeholder="Search recipients by name, email, or course..."
                  className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 py-1.5 text-xs"
                />
              </div>

              {/* Scrollable full list */}
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                {filteredRecipients.length === 0 ? (
                  <div className="p-3 text-center text-slate-500">
                    {loading ? 'Loading recipients...' : 'No recipients in list yet. Add one below.'}
                  </div>
                ) : (
                  filteredRecipients.map((r) => {
                    const isEdited =
                      r.originalEmail &&
                      r.email.trim().toLowerCase() !== r.originalEmail.trim().toLowerCase();
                    const isEditing = editingKey === r.key;
                    return (
                      <div key={r.key} className="px-2.5 py-2 flex items-center justify-between gap-2 hover:bg-slate-50">
                        <div className="flex items-start gap-2 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={r.selected}
                            onChange={() => handleToggleRecipient(r.key)}
                            className="mt-1 rounded border-slate-300 text-[#1B3B8B]"
                            aria-label={`Select ${r.name}`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                              <span className="truncate max-w-full">{r.name}</span>
                              {r.batch && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium shrink-0">
                                  {r.batch}
                                </span>
                              )}
                              {typeof r.remaining === 'number' && r.remaining > 0 && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-semibold shrink-0">
                                  Due NPR {r.remaining.toLocaleString()}
                                </span>
                              )}
                            </div>
                            {isEditing ? (
                              <div className="flex items-center gap-1 mt-1">
                                <input
                                  type="email"
                                  value={editingEmailVal}
                                  onChange={(e) => setEditingEmailVal(e.target.value)}
                                  className="flex-1 rounded border border-[#1B3B8B] px-2 py-0.5 text-xs"
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditedEmail(r.key)}
                                  className="p-1 rounded bg-[#1B3B8B] text-white"
                                  title="Save email"
                                >
                                  <Check size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingKey(null);
                                    setAddError(null);
                                  }}
                                  className="p-1 rounded border border-slate-300 text-slate-600"
                                  title="Cancel edit"
                                >
                                  <X size={12} />
                                </button>
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-600 truncate flex items-center gap-1.5">
                                <span className="truncate">{r.email}</span>
                                {isEdited && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-[#1B3B8B] font-semibold shrink-0">
                                    Edited
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                        {!isEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingKey(r.key);
                              setEditingEmailVal(r.email);
                            }}
                            className="p-1 rounded hover:bg-slate-200 text-slate-500 hover:text-[#1B3B8B] shrink-0"
                            title="Fix email address"
                            aria-label={`Edit email for ${r.name}`}
                          >
                            <Pencil size={12} />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Opt-in "Also update saved record" checkbox (OFF by default) */}
              {editedCount > 0 && (
                <label className="flex items-start gap-2 p-2 rounded-lg bg-blue-50 border border-blue-200 text-[#1B3B8B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={updateAllEditedRecords}
                    onChange={(e) => setUpdateAllEditedRecords(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span>
                    <strong>Also update saved record</strong> ({editedCount} edited address
                    {editedCount > 1 ? 'es' : ''}) — leave unticked to apply only to this send.
                  </span>
                </label>
              )}

              {/* Add new recipient inline */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 pt-1">
                <input
                  value={newRecName}
                  onChange={(e) => setNewRecName(e.target.value)}
                  placeholder="Add name"
                  className="sm:col-span-4 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="email"
                  value={newRecEmail}
                  onChange={(e) => setNewRecEmail(e.target.value)}
                  placeholder="Add email address"
                  className="sm:col-span-5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddRecipient}
                  className="sm:col-span-3 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1B3B8B] text-white font-semibold hover:bg-[#142B6F]"
                >
                  <UserPlus size={12} /> Add
                </button>
              </div>
              {addError && <p className="text-[11px] text-red-600">{addError}</p>}
            </div>
          </div>

          {/* Orientation Details (when Orientation or A1 selected) */}
          {(templateSlug === 'm1_orientation_reminder' || templateSlug === 'a1_booking_confirmed_due') && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="font-bold text-[#1B3B8B]">
                {templateSlug === 'm1_orientation_reminder'
                  ? 'Orientation Details (Nepali BS Date & 12h Time)'
                  : 'Batch & Optional Orientation Details'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-slate-600 mb-1">Course Name</label>
                  <input
                    value={courseNameOverride}
                    onChange={(e) => setCourseNameOverride(e.target.value)}
                    placeholder="Auto-inherited from booking"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Orientation Date (Nepali BS)</label>
                  <NepaliDatePicker value={orientationDate} onChange={setOrientationDate} placeholder="Select Nepali date" />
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
              </div>
              {mode === 'online' ? (
                <div>
                  <label className="block text-slate-600 mb-1">Google Meet / Orientation Joining Link</label>
                  <input
                    value={orientationLink}
                    onChange={(e) => setOrientationLink(e.target.value)}
                    placeholder="https://meet.google.com/xxx-xxxx-xxx"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
                  />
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
                    <label className="block text-slate-600 mb-1">Google Maps Link</label>
                    <input
                      value={mapLink}
                      onChange={(e) => setMapLink(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
                    />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-slate-600 mb-1">Additional Instructions</label>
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

          {/* 3. Pre-filled Complete Plain-Text Message (This Send Only) */}
          <div className="rounded-xl border border-[#DCE5F7] overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#EEF3FC] border-b border-[#DCE5F7]">
              <span className="font-bold text-[#1B3B8B]">3. Review &amp; Edit Message (Plain Text · This Send Only)</span>
              <button
                type="button"
                onClick={() => {
                  applyDefaults(templateSlug);
                  setInstructions('');
                  setFeedback({ type: 'ok', text: 'Restored default text for this send.' });
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B3B8B] hover:text-[#F37021]"
              >
                <RotateCcw size={12} /> Restore Default
              </button>
            </div>
            <div className="p-3.5 space-y-2.5 bg-white">
              {missingVariables.length > 0 && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 flex items-start gap-2">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" />
                  <div>
                    <strong>Personal field removed:</strong>{' '}
                    {missingVariables.map((v) => `${v.label} (${v.token})`).join(', ')}. Each recipient
                    normally gets their own personalized value. Click <em>Restore Default</em> if removed by
                    mistake.
                  </div>
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Subject</label>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Greeting</label>
                <input
                  value={greeting}
                  onChange={(e) => setGreeting(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Main Message</label>
                <textarea
                  rows={3}
                  value={mainMessage}
                  onChange={(e) => setMainMessage(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Additional Notes (optional)</label>
                <textarea
                  rows={2}
                  value={extraParagraphs}
                  onChange={(e) => setExtraParagraphs(e.target.value)}
                  placeholder="Optional extra note for this send only..."
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Closing</label>
                <textarea
                  rows={2}
                  value={closing}
                  onChange={(e) => setClosing(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <p className="text-[11px] text-slate-500">
                Plain text only — design, colours, buttons, and footer stay locked. Edits apply to this send
                only and never change the saved template.
              </p>
            </div>
          </div>

          {/* 4. Delivery Timing */}
          <div className="p-3.5 rounded-xl border border-[#DCE5F7] bg-[#F4F7FC]/60 space-y-2.5">
            <div className="font-bold text-[#1B3B8B] flex items-center gap-1.5">
              <CalendarClock size={14} className="text-[#F37021]" />
              <span>4. Delivery Timing</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setScheduleMode('now')}
                className={`py-2 px-3 rounded-lg font-bold border text-center ${
                  scheduleMode === 'now'
                    ? 'bg-[#1B3B8B] text-white border-[#1B3B8B]'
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
                    ? 'bg-[#F37021] text-white border-[#F37021]'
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
                    <NepaliDatePicker value={scheduleDateAd} onChange={setScheduleDateAd} allowClear={false} />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Time (AM/PM, Nepal Time)</label>
                    <Time12hPicker value={scheduleTime24} onChange={setScheduleTime24} className="w-full" />
                  </div>
                </div>
                {scheduleDateAd && (
                  <div className="p-2 rounded-lg bg-white border border-orange-200 text-[11px] text-slate-800">
                    <strong>Scheduled dispatch:</strong> {formatBsDate(scheduleDateAd)},{' '}
                    {format24hTimeTo12h(scheduleTime24)} (Nepal Time). Keeps your edited message and recipient list.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Safety & Quota Summary */}
          {previewData && (
            <div className="p-3.5 rounded-xl bg-[#1B3B8B] text-white space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold">Ready to Send (Server-Verified)</span>
                <span className="text-base font-extrabold text-[#F37021]">{previewData.eligibleCount}</span>
              </div>
              <div className="flex items-center justify-between text-blue-100">
                <span>Excluded by Safety / Suppression Rules</span>
                <button
                  type="button"
                  onClick={() => setShowExcluded((v) => !v)}
                  className="underline font-semibold text-amber-200"
                >
                  {previewData.excludedCount} {showExcluded ? '(hide)' : '(view reasons)'}
                </button>
              </div>
              <div className="flex items-center justify-between text-blue-100">
                <span>Provider · Remaining Daily Quota</span>
                <span className="capitalize">
                  {previewData.provider || 'resend'} · {previewData.remainingDailyQuota} left today
                </span>
              </div>
              {previewData.quotaWarning && (
                <div className="p-2 rounded bg-amber-500/20 border border-amber-300/40 text-amber-100 text-[11px]">
                  {previewData.quotaWarning}
                </div>
              )}
              {showExcluded &&
                Array.isArray(previewData.excludedRecipients) &&
                previewData.excludedRecipients.length > 0 && (
                  <div className="mt-2 max-h-36 overflow-y-auto rounded-lg bg-slate-900/50 p-2 space-y-1 text-[11px]">
                    {previewData.excludedRecipients.map((ex: any, i: number) => (
                      <div key={i} className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
                        <span className="truncate text-blue-50">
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

        {/* Right: Live Branded Preview + Recipient Switcher */}
        <div className="lg:col-span-6 p-4 sm:p-5 bg-[#F4F7FC] flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#1B3B8B]">
              <Eye size={14} className="text-[#F37021]" /> Live Preview (Updates as You Type)
              {loading && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-100 text-[#1B3B8B]">
                  Updating…
                </span>
              )}
            </div>
            <div className="flex rounded-lg border border-[#DCE5F7] bg-white overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => setPreviewMode('desktop')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 font-semibold ${
                  previewMode === 'desktop' ? 'bg-[#1B3B8B] text-white' : 'text-slate-600'
                }`}
              >
                <Monitor size={12} /> Desktop
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('mobile')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 font-semibold ${
                  previewMode === 'mobile' ? 'bg-[#1B3B8B] text-white' : 'text-slate-600'
                }`}
              >
                <Smartphone size={12} /> Mobile
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('text')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 font-semibold ${
                  previewMode === 'text' ? 'bg-[#1B3B8B] text-white' : 'text-slate-600'
                }`}
              >
                <FileText size={12} /> Plain Text
              </button>
            </div>
          </div>

          {/* Recipient Switcher */}
          {eligibleForPreview.length > 0 && (
            <div className="mb-2.5 flex items-center gap-2 text-xs">
              <label className="font-semibold text-slate-600 shrink-0">Previewing as:</label>
              <select
                value={previewIdx}
                onChange={(e) => setPreviewIdx(Number(e.target.value))}
                className="flex-1 rounded-lg border border-[#DCE5F7] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1B3B8B]"
              >
                {eligibleForPreview.map((r: any, idx: number) => (
                  <option key={r.key || idx} value={idx}>
                    {r.name} ({r.email}){r.remaining > 0 ? ` — Due NPR ${r.remaining.toLocaleString()}` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {previewData?.samplePreview ? (
            <div className="flex-1 flex flex-col">
              <div className="mb-2 p-2.5 rounded-lg bg-white border border-[#DCE5F7] text-xs">
                <span className="font-bold text-slate-500">Subject:</span>{' '}
                <span className="font-semibold text-slate-900">{previewData.samplePreview.subject}</span>
              </div>
              {previewMode === 'text' ? (
                <pre className="flex-1 whitespace-pre-wrap font-mono text-xs bg-white border border-[#DCE5F7] rounded-xl p-4 overflow-auto min-h-[500px] text-slate-800">
                  {previewData.samplePreview.text}
                </pre>
              ) : (
                <div className="flex-1 flex justify-center bg-slate-200/70 rounded-xl p-3 overflow-auto">
                  <iframe
                    title="Live sandboxed email preview"
                    sandbox=""
                    srcDoc={previewData.samplePreview.html}
                    className={`bg-white rounded-lg shadow border border-slate-200 transition-all ${
                      previewMode === 'mobile' ? 'w-[375px] min-h-[520px]' : 'w-full min-h-[520px]'
                    }`}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-500 min-h-[320px]">
              {loading ? 'Rendering live preview...' : 'Select a template and recipient to preview.'}
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions (with in-app confirmation dialog) */}
      <div className="px-5 py-3 bg-white border-t border-[#DCE5F7] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          disabled={sending}
          onClick={handleSendTest}
          className="px-3.5 py-2 rounded-lg border border-[#DCE5F7] text-xs font-semibold text-[#1B3B8B] hover:bg-[#F4F7FC] disabled:opacity-50"
        >
          Send Test to Myself (Gmail)
        </button>

        {confirmingSend ? (
          <div className="flex flex-wrap items-center gap-2 bg-amber-50 border border-amber-300 rounded-xl px-3 py-1.5 text-xs">
            <span className="font-semibold text-amber-900">
              {scheduleMode === 'later'
                ? `Schedule for ${previewData?.eligibleCount ?? 0} recipient(s) on ${formatBsDate(scheduleDateAd)}, ${format24hTimeTo12h(scheduleTime24)}?`
                : `Send now to ${previewData?.eligibleCount ?? 0} verified recipient(s)?`}
            </span>
            <button
              type="button"
              disabled={sending}
              onClick={handleExecuteSend}
              className="px-3 py-1 rounded-lg bg-[#F37021] text-white font-bold hover:bg-[#d95a12] disabled:opacity-50"
            >
              {sending ? 'Processing...' : 'Yes, Confirm'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingSend(false)}
              className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold"
            >
              Back
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {!inline && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              disabled={sending || loading || !previewData?.eligibleCount}
              onClick={() => setConfirmingSend(true)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#F37021] hover:bg-[#d95a12] text-white text-xs font-bold disabled:opacity-50"
            >
              {scheduleMode === 'later' ? <CalendarClock size={14} /> : <Send size={14} />}
              <span>
                {(() => {
                  const n = previewData?.eligibleCount ?? 0;
                  const unit = n === 1 ? 'Person' : 'People';
                  return scheduleMode === 'later'
                    ? `Schedule for ${n} ${unit}`
                    : `Send to ${n} ${unit}`;
                })()}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  if (inline) return shellContent;

  return (
    <div className="fixed inset-0 z-[10050] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      {shellContent}
    </div>
  );
}
