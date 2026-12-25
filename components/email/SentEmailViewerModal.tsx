'use client';

import { useEffect, useState } from 'react';
import { X, Monitor, Smartphone, FileText, ExternalLink, AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { formatBsDateTime } from '@/lib/email/nepali-date';

export interface SentEmailDetail {
  id: string;
  recipient_email: string;
  recipient_name: string | null;
  subject: string | null;
  html_body: string | null;
  text_body: string | null;
  previewAvailable: boolean;
  template_slug: string;
  rule_key: string | null;
  purpose: string;
  provider: string;
  status: string;
  attempts: number;
  provider_message_id: string | null;
  last_error: string | null;
  scheduled_at: string | null;
  sent_at: string | null;
  created_at: string;
  deliveries: Array<{
    id: string;
    event_type: string;
    provider: string;
    http_status: number | null;
    detail: string | null;
    created_at: string;
  }>;
  linkedRecord: {
    orderId: string;
    studentName: string;
    courseName: string;
    orderType: string;
    lockedPrice: number;
    paidAmount: number;
    remainingAmount: number;
    activityRecordUrl: string;
  } | null;
}

const STATUS_BADGE: Record<string, string> = {
  delivered: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  sent: 'bg-blue-50 text-blue-800 border-blue-200',
  queued: 'bg-amber-50 text-amber-800 border-amber-200',
  processing: 'bg-amber-50 text-amber-800 border-amber-200',
  failed: 'bg-red-50 text-red-800 border-red-200',
  dead_letter: 'bg-red-50 text-red-800 border-red-200',
  suppressed: 'bg-slate-100 text-slate-700 border-slate-200',
  uncertain: 'bg-orange-50 text-orange-800 border-orange-200',
};

export default function SentEmailViewerModal({
  jobId,
  onClose,
}: {
  jobId: string | null;
  onClose: () => void;
}) {
  const [viewMode, setViewMode] = useState<'desktop' | 'mobile' | 'text'>('desktop');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<SentEmailDetail | null>(null);

  useEffect(() => {
    if (!jobId) {
      setDetail(null);
      setError(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    setViewMode('desktop');
    fetch(`/gh-command/email-management/api?view=sent_email_detail&id=${encodeURIComponent(jobId)}`, {
      cache: 'no-store',
    })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Failed to load email');
        return j.email as SentEmailDetail;
      })
      .then((email) => {
        if (active) setDetail(email);
      })
      .catch((e: unknown) => {
        if (active) setError(e instanceof Error ? e.message : 'Failed to load email');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [jobId]);

  if (!jobId) return null;

  return (
    <div
      className="fixed inset-0 z-[10060] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Sent email preview"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE5F7] w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-[#1B3B8B] text-white shrink-0">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider text-blue-200 font-semibold">
              Exact Sent Email Record
            </div>
            <h2 className="text-sm sm:text-base font-bold truncate">
              {detail?.subject || (loading ? 'Loading email...' : 'Sent Email Preview')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close email preview"
            className="p-2 rounded-lg hover:bg-white/10 text-white shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#F4F7FC]">
          {loading && (
            <div className="bg-white rounded-xl border border-[#DCE5F7] p-8 text-center text-sm text-slate-500">
              Loading stored email content...
            </div>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-800 flex items-center gap-2">
              <AlertCircle size={16} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {detail && !loading && (
            <>
              {/* Metadata & Delivery Status */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-white rounded-xl border border-[#DCE5F7] p-4 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#1B3B8B]">Delivery Details</span>
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold capitalize ${
                        STATUS_BADGE[detail.status] || 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {detail.status}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Recipient:</span>{' '}
                    <span className="font-semibold text-slate-900">
                      {detail.recipient_name ? `${detail.recipient_name} ` : ''}
                      <span className="font-mono text-slate-700">&lt;{detail.recipient_email}&gt;</span>
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Type / Template:</span>{' '}
                    <span className="font-medium text-slate-800">
                      {detail.rule_key || detail.template_slug} ({detail.provider.toUpperCase()})
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Sent / Scheduled:</span>{' '}
                    <span className="font-medium text-slate-800">
                      {formatBsDateTime(detail.sent_at || detail.scheduled_at || detail.created_at, { fallback: '—' })}
                    </span>
                  </div>
                  {detail.provider_message_id && (
                    <div className="truncate">
                      <span className="text-slate-500">Provider ID:</span>{' '}
                      <span className="font-mono text-[11px] text-slate-600">{detail.provider_message_id}</span>
                    </div>
                  )}
                  {detail.last_error && (
                    <div className="text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5 mt-1">
                      {detail.last_error}
                    </div>
                  )}
                </div>

                {/* Linked Booking / Lead + Delivery Timeline */}
                <div className="bg-white rounded-xl border border-[#DCE5F7] p-4 space-y-2 text-xs">
                  <div className="font-bold text-[#1B3B8B]">Linked Booking / Lead</div>
                  {detail.linkedRecord ? (
                    <div className="space-y-1">
                      <div className="font-semibold text-slate-900">
                        {detail.linkedRecord.studentName} · {detail.linkedRecord.courseName}
                      </div>
                      <div className="text-slate-600">
                        {detail.linkedRecord.orderType} · Agreed NPR {detail.linkedRecord.lockedPrice.toLocaleString('en-NP')} ·
                        Paid NPR {detail.linkedRecord.paidAmount.toLocaleString('en-NP')} ·
                        Due NPR {detail.linkedRecord.remainingAmount.toLocaleString('en-NP')}
                      </div>
                      <a
                        href={detail.linkedRecord.activityRecordUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#1B3B8B] font-semibold hover:underline pt-0.5"
                      >
                        Open Customer Activity Record <ExternalLink size={12} />
                      </a>
                    </div>
                  ) : (
                    <div className="text-slate-500">No linked booking or lead record for this send.</div>
                  )}

                  {detail.deliveries.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-1">
                      <div className="font-semibold text-slate-600">Delivery Events</div>
                      {detail.deliveries.slice(0, 4).map((ev) => (
                        <div key={ev.id} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="inline-flex items-center gap-1 capitalize font-medium text-slate-800">
                            {ev.event_type === 'delivered' || ev.event_type === 'accepted' ? (
                              <CheckCircle2 size={12} className="text-emerald-600" />
                            ) : (
                              <Clock size={12} className="text-slate-400" />
                            )}
                            {ev.event_type}
                            {ev.http_status ? ` (${ev.http_status})` : ''}
                          </span>
                          <span className="text-slate-500">{formatBsDateTime(ev.created_at, { fallback: '—' })}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* View Mode Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#1B3B8B]">Stored Email Content</div>
                <div className="inline-flex rounded-lg border border-[#DCE5F7] bg-white overflow-hidden text-xs">
                  <button
                    type="button"
                    onClick={() => setViewMode('desktop')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold ${
                      viewMode === 'desktop' ? 'bg-[#1B3B8B] text-white' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Monitor size={13} /> Desktop
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('mobile')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold ${
                      viewMode === 'mobile' ? 'bg-[#1B3B8B] text-white' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Smartphone size={13} /> Mobile
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('text')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold ${
                      viewMode === 'text' ? 'bg-[#1B3B8B] text-white' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <FileText size={13} /> Plain Text
                  </button>
                </div>
              </div>

              {/* Sandboxed Preview or "Preview not available" */}
              {!detail.previewAvailable ? (
                <div className="bg-white rounded-xl border border-[#DCE5F7] p-10 text-center space-y-1">
                  <div className="text-sm font-bold text-slate-800">Preview not available</div>
                  <p className="text-xs text-slate-500">
                    This historical email has no stored message body. GyanHub never rebuilds old emails from current templates.
                  </p>
                </div>
              ) : viewMode === 'text' ? (
                <pre className="bg-white rounded-xl border border-[#DCE5F7] p-4 text-xs font-mono whitespace-pre-wrap text-slate-800 max-h-[520px] overflow-auto">
                  {detail.text_body || 'No plain-text body stored.'}
                </pre>
              ) : (
                <div className="flex justify-center bg-slate-200/70 rounded-xl p-3 overflow-auto">
                  <iframe
                    title="Sandboxed sent email preview"
                    sandbox=""
                    srcDoc={detail.html_body || ''}
                    className={`bg-white rounded-lg shadow border border-slate-200 transition-all ${
                      viewMode === 'mobile' ? 'w-[375px] min-h-[520px]' : 'w-full min-h-[520px]'
                    }`}
                  />
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
