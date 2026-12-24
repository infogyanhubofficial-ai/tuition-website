'use client';

import { useCallback, useEffect, useState } from 'react';
import { Mail, X, Send, Eye, AlertTriangle, CheckCircle2 } from 'lucide-react';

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
  defaultTemplate?: 'm2_payment_reminder' | 'orientation_schedule' | 'm1_orientation_reminder';
}

export default function BookingsEmailModal({
  open,
  context,
  onClose,
}: {
  open: boolean;
  context: BookingsEmailContext | null;
  onClose: () => void;
}) {
  const [templateChoice, setTemplateChoice] = useState<'m2_payment_reminder' | 'orientation_schedule' | 'm1_orientation_reminder'>('m2_payment_reminder');
  const templateSlug = templateChoice === 'm2_payment_reminder' ? 'm2_payment_reminder' : 'm1_orientation_reminder';
  const [subjectOverride, setSubjectOverride] = useState<string>('');
  const [bookingStatus, setBookingStatus] = useState<string>('confirmed');
  const [paymentStatus, setPaymentStatus] = useState<string>('all');
  const [courseFilter, setCourseFilter] = useState<string>('');
  const [orientationDate, setOrientationDate] = useState<string>('');
  const [orientationTime, setOrientationTime] = useState<string>('19:00');
  const [orientationLink, setOrientationLink] = useState<string>('');
  const [venue, setVenue] = useState<string>('GyanHub, Near Eyeplex Mall, New Baneshwor, Kathmandu');
  const [mapLink, setMapLink] = useState<string>('https://maps.app.goo.gl/5ejsLX3YUsPtJjgQ9');
  const [startDate, setStartDate] = useState<string>('');
  const [timing, setTiming] = useState<string>('');
  const [batchLabel, setBatchLabel] = useState<string>('');
  const [instructions, setInstructions] = useState<string>('');
  const [updateTitle, setUpdateTitle] = useState<string>('');
  const [revisedDate, setRevisedDate] = useState<string>('');
  const [revisedTime, setRevisedTime] = useState<string>('');
  const [noticeBody, setNoticeBody] = useState<string>('');

  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [previewData, setPreviewData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!open || !context) return;
    const initialTpl = context.defaultTemplate || 'm2_payment_reminder';
    setTemplateChoice(initialTpl);
    setSubjectOverride(initialTpl === 'orientation_schedule' ? 'Orientation Schedule: {{course_name}} ({{batch_name}}) | GyanHub' : '');
    setCourseFilter(context.courseName || '');
    setStartDate(context.startDate || '');
    setTiming(context.timing || '');
    setBatchLabel(context.batchNo ? `Batch ${context.batchNo}` : '');
    if (context.venue) setVenue(context.venue);
    setBookingStatus(context.selectedOrderIds?.length ? 'all' : context.bookingStatus || 'all');
    setPaymentStatus(initialTpl === 'm2_payment_reminder' ? 'outstanding' : context.paymentStatus || 'all');
    setFeedback(null);
    setPreviewData(null);
  }, [open, context]);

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
      overrides: {
        subjectOverride,
        orientationDate,
        orientationTime,
        orientationLink,
        venue,
        mapLink,
        startDate,
        timing,
        batchLabel,
        instructions,
        updateTitle,
        revisedDate,
        revisedTime,
        noticeBody,
      },
    }),
    [
      context,
      courseFilter,
      bookingStatus,
      paymentStatus,
      templateSlug,
      orientationDate,
      orientationTime,
      orientationLink,
      venue,
      mapLink,
      startDate,
      timing,
      batchLabel,
      instructions,
      updateTitle,
      revisedDate,
      revisedTime,
      noticeBody,
    ]
  );

  const runPreview = useCallback(async () => {
    if (!context) return;
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch('/gh-command/email-management/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload('bookings_email_preview')),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Preview failed');
      setPreviewData(data);
    } catch (e: unknown) {
      setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Preview failed' });
    } finally {
      setLoading(false);
    }
  }, [context, buildPayload]);

  useEffect(() => {
    if (open && context) runPreview();
  }, [open, context, templateSlug, bookingStatus, paymentStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open || !context) return null;

  const isSelectedMode = Boolean(context.selectedOrderIds && context.selectedOrderIds.length > 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-[#12326B] text-white">
          <div className="flex items-center gap-2.5">
            <Mail size={18} />
            <div>
              <h2 className="text-sm font-bold">
                Send Email · {context.mode === 'physical' ? 'Physical Classes' : 'Online Courses'}
              </h2>
              <p className="text-[11px] text-blue-100">
                {isSelectedMode
                  ? `Target: ${context.selectedLabel || `${context.selectedOrderIds?.length} selected record(s)`}`
                  : 'Queries ALL matching server-side records across every page (never limited to page 1)'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Left column: Filters + Template + Event Fields */}
          <div className="space-y-4 text-xs">
            {feedback && (
              <div
                className={`p-3 rounded-xl border flex items-center gap-2 ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {feedback.type === 'ok' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                <span>{feedback.text}</span>
              </div>
            )}

            {/* Inherited Active Filters Summary */}
            {!isSelectedMode && (
              <div className="p-3 rounded-xl bg-[#EEF4FD] border border-[#C2CEE0] space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#12326B]">
                  Inherited From Bookings &amp; Leads Table (All Server Pages)
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <span className="px-2 py-0.5 rounded-full bg-white border border-[#C2CEE0] font-semibold text-[#12326B]">
                    Mode: {context.mode === 'physical' ? 'Physical' : 'Online'}
                  </span>
                  {courseFilter && (
                    <span className="px-2 py-0.5 rounded-full bg-white border border-[#C2CEE0] font-semibold text-[#12326B]">
                      Course: {courseFilter}
                    </span>
                  )}
                  {context.batchNo && (
                    <span className="px-2 py-0.5 rounded-full bg-white border border-[#C2CEE0] font-semibold text-[#12326B]">
                      Batch: {context.batchNo}
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-full bg-white border border-[#C2CEE0] font-semibold text-[#12326B]">
                    Booking: {bookingStatus}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white border border-[#C2CEE0] font-semibold text-[#12326B]">
                    Payment: {paymentStatus.replace('_', ' ')}
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Choose Template (Bookings &amp; Leads)</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { key: 'm2_payment_reminder', title: 'Due Payment', desc: 'Shareable no-login pay link' },
                    { key: 'orientation_schedule', title: 'Orientation Schedule', desc: 'Announce date & Meet/venue' },
                    { key: 'm1_orientation_reminder', title: 'Orientation Reminder', desc: 'Reminder + .ics calendar' },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        const k = opt.key as 'm2_payment_reminder' | 'orientation_schedule' | 'm1_orientation_reminder';
                        setTemplateChoice(k);
                        if (k === 'm2_payment_reminder') {
                          setPaymentStatus('outstanding');
                          setSubjectOverride('');
                        } else if (k === 'orientation_schedule') {
                          setPaymentStatus('all');
                          setSubjectOverride('Orientation Schedule: {{course_name}} ({{batch_name}}) | GyanHub');
                        } else {
                          setPaymentStatus('all');
                          setSubjectOverride('');
                        }
                      }}
                      className={`text-left p-2.5 rounded-xl border transition-colors ${
                        templateChoice === opt.key
                          ? 'bg-[#EEF4FD] border-[#12326B] text-[#12326B]'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <div className="font-bold text-xs">{opt.title}</div>
                      <div className="text-[10.5px] text-slate-500 mt-0.5">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Editable Subject (optional)</label>
                <input
                  value={subjectOverride}
                  onChange={(e) => setSubjectOverride(e.target.value)}
                  placeholder="Leave blank to use default branded subject"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
                />
              </div>

              {!isSelectedMode && (
                <>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Booking Status (Independent)</label>
                    <select
                      value={bookingStatus}
                      onChange={(e) => setBookingStatus(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    >
                      <option value="all">All Bookings</option>
                      <option value="confirmed">Confirmed Only</option>
                      <option value="pending">Pending Only</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Payment Status (Independent)</label>
                    <select
                      value={paymentStatus}
                      onChange={(e) => setPaymentStatus(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    >
                      <option value="all">All Payment Statuses</option>
                      <option value="fully_paid">Fully Paid</option>
                      <option value="partially_paid">Partially Paid</option>
                      <option value="unpaid">Unpaid</option>
                      <option value="outstanding">Any Outstanding Due</option>
                      <option value="pending_verification">Awaiting Verification</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">Course Filter</label>
                    <input
                      value={courseFilter}
                      onChange={(e) => setCourseFilter(e.target.value)}
                      placeholder="Course name (leave blank for all)"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Template-specific editable fields */}
            {templateSlug === 'm1_orientation_reminder' && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="font-bold text-slate-800">Orientation &amp; Batch Details (Campaign Override Only)</div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-slate-600 mb-1">Orientation Date</label>
                    <input type="date" value={orientationDate} onChange={(e) => setOrientationDate(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5" />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Orientation Time (NPT)</label>
                    <input type="time" value={orientationTime} onChange={(e) => setOrientationTime(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5" />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Class Start Date</label>
                    <input value={startDate} onChange={(e) => setStartDate(e.target.value)} placeholder="YYYY-MM-DD" className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5" />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Batch Label</label>
                    <input value={batchLabel} onChange={(e) => setBatchLabel(e.target.value)} placeholder="Batch 12" className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5" />
                  </div>
                </div>
                {context.mode === 'online' ? (
                  <div>
                    <label className="block text-slate-600 mb-1">Google Meet / Orientation URL</label>
                    <input value={orientationLink} onChange={(e) => setOrientationLink(e.target.value)} placeholder="https://meet.google.com/..." className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5" />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2">
                    <div>
                      <label className="block text-slate-600 mb-1">Physical Venue</label>
                      <input value={venue} onChange={(e) => setVenue(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5" />
                    </div>
                    <div>
                      <label className="block text-slate-600 mb-1">Google Maps Link (optional)</label>
                      <input value={mapLink} onChange={(e) => setMapLink(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5" />
                    </div>
                  </div>
                )}
                <div>
                  <label className="block text-slate-600 mb-1">Additional Instructions (optional)</label>
                  <textarea rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5" />
                </div>
              </div>
            )}

            {templateSlug === 'm2_payment_reminder' && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                <strong>Automatic Verified Financial Details:</strong> Each recipient receives their exact live server-verified Agreed Fee, Paid Amount, Remaining Balance, Activity Record link, and full Pay Remaining link. Fully paid, archived, and pending-verification orders are automatically excluded.
              </div>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={runPreview}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Eye size={14} /> {loading ? 'Calculating Recipients & Preview...' : 'Refresh Recipient Count & Preview'}
            </button>

            {previewData && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex justify-between">
                  <span>Eligible Recipients (all pages):</span>
                  <strong className="text-emerald-700 text-sm">{previewData.eligibleCount}</strong>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Excluded Records:</span>
                  <strong>{previewData.excludedCount}</strong>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Provider / Remaining Daily Quota:</span>
                  <strong>Resend ({previewData.remainingDailyQuota} left today)</strong>
                </div>
                {previewData.quotaWarning && (
                  <div className="p-2 rounded bg-amber-100 text-amber-900 text-[11px] font-medium">
                    {previewData.quotaWarning}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right column: Exact Branded Live Preview */}
          <div className="flex flex-col space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800">Exact Branded Email Preview</span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setPreviewMode('desktop')}
                  className={`px-2 py-1 rounded border text-[11px] ${previewMode === 'desktop' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-300'}`}
                >
                  Desktop
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('mobile')}
                  className={`px-2 py-1 rounded border text-[11px] ${previewMode === 'mobile' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-300'}`}
                >
                  Mobile
                </button>
              </div>
            </div>
            {previewData?.samplePreview && (
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px]">
                <strong>Subject:</strong> {previewData.samplePreview.subject}
              </div>
            )}
            <div className="flex-1 min-h-[380px] bg-slate-100 rounded-xl p-2 border border-slate-200 flex justify-center overflow-auto">
              <iframe
                title="Bookings Email Preview"
                sandbox=""
                srcDoc={previewData?.samplePreview?.html || '<p style="padding:16px;font-family:sans-serif;color:#64748b;">Click Refresh Preview to render...</p>'}
                style={{ width: previewMode === 'mobile' ? 360 : '100%', height: 420 }}
                className="bg-white rounded-lg border border-slate-300"
              />
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={sending}
            onClick={async () => {
              setSending(true);
              setFeedback(null);
              try {
                const r = await fetch('/gh-command/email-management/api', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'send_test',
                    templateSlug,
                    recipientEmail: 'infogyanhubofficial@gmail.com',
                  }),
                });
                const d = await r.json();
                setFeedback({
                  type: d.ok ? 'ok' : 'err',
                  text: d.ok
                    ? `Test email sent to infogyanhubofficial@gmail.com (ID: ${d.result?.providerMessageId})`
                    : `Test failed: ${d.result?.error || d.error}`,
                });
              } finally {
                setSending(false);
              }
            }}
            className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Send Test to Official Gmail
          </button>

          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700">
              Cancel
            </button>
            <button
              type="button"
              disabled={sending || !previewData || previewData.eligibleCount === 0}
              onClick={async () => {
                if (
                  !window.confirm(
                    `Confirm sending "${templateSlug}" to ${previewData.eligibleCount} eligible student(s)?`
                  )
                )
                  return;
                setSending(true);
                setFeedback(null);
                try {
                  const res = await fetch('/gh-command/email-management/api', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(buildPayload('bookings_email_send')),
                  });
                  const d = await res.json();
                  if (!res.ok) throw new Error(d.error || 'Send failed');
                  setFeedback({
                    type: 'ok',
                    text: `Queued ${d.queued} email(s) cleanly (${d.skipped} skipped by cooldown/idempotency). Background worker notified.`,
                  });
                } catch (e: unknown) {
                  setFeedback({ type: 'err', text: e instanceof Error ? e.message : 'Send failed' });
                } finally {
                  setSending(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F26B1D] text-white text-xs font-bold hover:bg-[#d95a12] disabled:opacity-50"
            >
              <Send size={14} /> {sending ? 'Queueing...' : `Confirm & Send (${previewData?.eligibleCount ?? 0})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
