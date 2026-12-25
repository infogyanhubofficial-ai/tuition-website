'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import SentEmailViewerModal from '@/components/email/SentEmailViewerModal';

interface FailureRow {
  id: string;
  recordType: 'failure_row' | 'legacy_job';
  jobId: string | null;
  createdAt: string;
  createdAtBs: string;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  templateSlug: string | null;
  sourcePage: string;
  stage: string;
  plainReason: string;
  recommendedAction: string;
  rawError: string;
  attempts: number;
  isUncertain: boolean;
  isRead: boolean;
}

const STAGE_OPTIONS = [
  { value: '', label: 'All failure stages' },
  { value: 'validation', label: 'Invalid / Missing Email' },
  { value: 'provider_rejected', label: 'Provider Rejected' },
  { value: 'bounced', label: 'Bounced' },
  { value: 'complained', label: 'Spam Complaint' },
  { value: 'suppressed', label: 'Suppressed / Unsubscribed' },
  { value: 'quota_exhausted', label: 'Quota Exhausted' },
  { value: 'server_error', label: 'Server / Network Error' },
  { value: 'sweep_failure', label: 'Scheduler / Sweep Failure' },
  { value: 'gmail_sync_failure', label: 'Gmail Inbox Sync Failure' },
  { value: 'uncertain', label: 'Uncertain Delivery' },
];

export default function FailedEmailsPanel({
  onUnreadCountChange,
}: {
  onUnreadCountChange?: (count: number) => void;
}) {
  const [rows, setRows] = useState<FailureRow[]>([]);
  const [total, setTotal] = useState(0);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [stage, setStage] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(null);

  // Modals
  const [viewingJobId, setViewingJobId] = useState<string | null>(null);
  const [detailRow, setDetailRow] = useState<FailureRow | null>(null);
  const [editTarget, setEditTarget] = useState<{ row: FailureRow; email: string } | null>(null);
  const [uncertainConfirm, setUncertainConfirm] = useState<FailureRow | null>(null);

  const loadFailures = useCallback(
    async (pageNum = 1, nextStage = stage, nextQ = q) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          view: 'failures',
          page: String(pageNum),
          pageSize: '25',
        });
        if (nextStage) params.set('stage', nextStage);
        if (nextQ.trim()) params.set('q', nextQ.trim());
        const res = await fetch(`/gh-command/email-management/api?${params.toString()}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load email failures');
        const list: FailureRow[] = data.failures || [];
        setRows(list);
        setTotal(data.total ?? list.length);
        setPage(data.page ?? pageNum);
        setTotalPages(data.totalPages ?? 1);
        setSelectedIds([]);
        const nextUnread = Number(data.unreadCount ?? list.filter((r) => !r.isRead).length);
        setUnreadTotal(nextUnread);
        if (!nextStage && !nextQ.trim()) {
          onUnreadCountChange?.(nextUnread);
        }
      } catch (e: unknown) {
        setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Unable to load failures' });
      } finally {
        setLoading(false);
      }
    },
    [stage, q, onUnreadCountChange]
  );

  // Mark a failure as read in DB when opened — decreases badge immediately without resolving the item
  const markFailureOpened = useCallback(
    async (row: FailureRow) => {
      if (row.isRead) return;
      // Optimistic local & badge update immediately
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, isRead: true } : r)));
      setUnreadTotal((prev) => {
        const next = Math.max(0, prev - 1);
        onUnreadCountChange?.(next);
        return next;
      });
      try {
        const res = await fetch('/gh-command/email-management/api', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'mark_failure_read', failureId: row.id }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && typeof data?.unreadFailures === 'number') {
          setUnreadTotal(data.unreadFailures);
          onUnreadCountChange?.(data.unreadFailures);
        }
      } catch {
        // non-fatal
      }
    },
    [onUnreadCountChange]
  );

  // Loads immediately when the Failed tab opens (the single intentional exception to search-only lists)
  useEffect(() => {
    void loadFailures(1, '', '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runRetry = async (ids: string[], confirmUncertain = false) => {
    if (ids.length === 0) return;
    setBusyId(ids.length === 1 ? ids[0] : 'bulk');
    setBanner(null);
    try {
      const res = await fetch('/gh-command/email-management/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'retry_failure', failureIds: ids, confirmUncertain }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Retry failed');
      const retried = Number(data.retried ?? 0);
      const blockedCount = Number(data.blocked ?? 0);
      const blockedMsgs = Array.isArray(data.details)
        ? data.details.filter((d: any) => d.outcome !== 'retried').map((d: any) => d.message)
        : [];
      if (retried > 0 && blockedCount === 0) {
        setBanner({ type: 'ok', text: `Queued ${retried} failed email(s) for retry without creating duplicates.` });
      } else if (retried > 0) {
        setBanner({
          type: 'warn',
          text: `Queued ${retried} email(s) for retry; ${blockedCount} skipped (${blockedMsgs.slice(0, 2).join('; ')}).`,
        });
      } else {
        setBanner({
          type: 'err',
          text: blockedMsgs.join('; ') || 'No selected rows could be retried.',
        });
      }
      await loadFailures(page);
    } catch (e: unknown) {
      setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Retry request failed' });
    } finally {
      setBusyId(null);
    }
  };

  const runEditAndRetry = async () => {
    if (!editTarget) return;
    const trimmed = editTarget.email.trim();
    if (!trimmed) return;
    setBusyId(editTarget.row.id);
    setBanner(null);
    try {
      const res = await fetch('/gh-command/email-management/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'edit_and_retry_failure',
          failureId: editTarget.row.id,
          newEmail: trimmed,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Edit and retry failed');
      setEditTarget(null);
      setBanner({ type: 'ok', text: `Updated recipient address to ${trimmed} and queued email for retry.` });
      await loadFailures(page);
    } catch (e: unknown) {
      setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Edit & retry failed' });
    } finally {
      setBusyId(null);
    }
  };

  const runResolve = async (ids: string[]) => {
    if (ids.length === 0) return;
    setBusyId(ids.length === 1 ? ids[0] : 'bulk');
    setBanner(null);
    try {
      const res = await fetch('/gh-command/email-management/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'resolve_failure', failureIds: ids }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not mark resolved');
      setBanner({ type: 'ok', text: `Marked ${data.resolved ?? ids.length} failure(s) as resolved.` });
      await loadFailures(page);
    } catch (e: unknown) {
      setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Resolve failed' });
    } finally {
      setBusyId(null);
    }
  };

  const retryableVisibleIds = rows.filter((r) => Boolean(r.jobId) && !r.isUncertain).map((r) => r.id);
  const allChecked = retryableVisibleIds.length > 0 && retryableVisibleIds.every((id) => selectedIds.includes(id));

  return (
    <div className="space-y-4">
      {/* Header Card */}
      <div className="bg-white rounded-2xl border border-[#DCE5F7] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-red-50 text-red-700 flex items-center justify-center shrink-0 border border-red-200">
            <ShieldAlert size={18} />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-[#1B3B8B] flex flex-wrap items-center gap-2">
              <span>Failed Emails &amp; Sync Issues</span>
              {unreadTotal > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-600 text-white">
                  {unreadTotal} unread
                </span>
              )}
              <span className="text-[11px] font-semibold text-slate-500">
                ({total} unresolved)
              </span>
            </div>
            <div className="text-[11px] text-slate-500">
              Every failure across Bookings, Leads, CRM, Certificates, Automations, Scheduled sends, Inbox replies, Webhooks &amp; Gmail Sync appears here. Emails waiting for tomorrow&apos;s free quota are marked &quot;Delayed&quot;, not Failed.
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 && (
            <>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => runRetry(selectedIds, false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F37021] text-white text-xs font-bold hover:bg-[#d95a12] disabled:opacity-50"
              >
                <RotateCcw size={13} /> Retry Selected ({selectedIds.length})
              </button>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => runResolve(selectedIds)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
              >
                <CheckCircle2 size={13} /> Resolve Selected
              </button>
            </>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => loadFailures(1)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B3B8B] text-white text-xs font-bold hover:bg-[#142B6F] disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : banner.type === 'warn'
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.type === 'ok' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
            {banner.text}
          </span>
          <button type="button" onClick={() => setBanner(null)} className="p-1">
            <X size={13} />
          </button>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-2xl border border-[#DCE5F7] overflow-hidden">
        <div className="p-3.5 border-b border-[#DCE5F7] bg-[#F4F7FC] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search size={13} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadFailures(1, stage, q)}
                placeholder="Search recipient, subject, page, or reason..."
                className="w-full rounded-xl border border-[#DCE5F7] bg-white pl-8 pr-3 py-1.5"
              />
            </div>
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value)}
              className="rounded-xl border border-[#DCE5F7] bg-white px-3 py-1.5"
            >
              {STAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => loadFailures(1, stage, q)}
              className="px-3.5 py-1.5 rounded-xl bg-[#1B3B8B] text-white font-semibold hover:bg-[#142B6F]"
            >
              Search
            </button>
          </div>
          <span className="text-[11px] text-slate-500 font-medium">
            Showing {rows.length} of {total}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F4F7FC] text-slate-600 border-b border-[#DCE5F7]">
              <tr>
                <th className="px-3 py-2.5 w-8">
                  <input
                    type="checkbox"
                    checked={allChecked}
                    disabled={retryableVisibleIds.length === 0}
                    onChange={(e) => setSelectedIds(e.target.checked ? retryableVisibleIds : [])}
                    aria-label="Select all retryable failures"
                  />
                </th>
                <th className="px-3 py-2.5">Time (BS)</th>
                <th className="px-3 py-2.5">Recipient</th>
                <th className="px-3 py-2.5">Subject &amp; Sent From</th>
                <th className="px-3 py-2.5">Reason &amp; What To Do</th>
                <th className="px-3 py-2.5 text-center">Attempts</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Loading failed emails...
                  </td>
                </tr>
              )}
              {!loading && rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-emerald-700 font-bold text-sm">
                      <CheckCircle2 size={16} /> No unresolved email failures
                    </div>
                    <div className="text-slate-500">
                      All deliveries, webhooks, scheduler sweeps, and Gmail inbox syncs are currently healthy.
                    </div>
                  </td>
                </tr>
              )}
              {rows.map((row) => {
                const checked = selectedIds.includes(row.id);
                const isBusy = busyId === row.id || busyId === 'bulk';
                return (
                  <tr
                    key={row.id}
                    className={`align-top transition-colors ${
                      !row.isRead ? 'bg-red-50/40 hover:bg-red-50/70' : 'hover:bg-[#F4F7FC]/60'
                    }`}
                  >
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!row.jobId || row.isUncertain}
                        title={
                          row.isUncertain
                            ? 'Uncertain deliveries must be confirmed individually before retrying'
                            : !row.jobId
                            ? 'Not eligible for direct retry'
                            : 'Select for bulk retry'
                        }
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked ? [...prev, row.id] : prev.filter((id) => id !== row.id)
                          )
                        }
                      />
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-600 font-medium">
                      <span className="inline-flex items-center gap-1.5">
                        {!row.isRead && (
                          <span
                            className="inline-block w-2 h-2 rounded-full bg-red-600 shrink-0"
                            title="Unread failure"
                            aria-label="Unread failure"
                          />
                        )}
                        <span>{row.createdAtBs}</span>
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-slate-900">{row.recipientName || '—'}</div>
                      <div className="font-mono text-[11px] text-slate-600 break-all">{row.recipientEmail}</div>
                    </td>
                    <td className="px-3 py-3 max-w-[220px]">
                      <div className="font-semibold text-slate-900 truncate" title={row.subject}>
                        {row.subject}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <span className="px-2 py-0.5 rounded-full bg-[#EEF3FC] text-[#1B3B8B] text-[10px] font-bold">
                          {row.sourcePage}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 text-[10px] font-semibold">
                          {row.stage.replace(/_/g, ' ')}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 max-w-md space-y-1">
                      {row.isUncertain && (
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold">
                          <AlertTriangle size={11} /> May have been sent, check before retrying
                        </div>
                      )}
                      <div className="font-semibold text-slate-900">{row.plainReason}</div>
                      <div className="text-[11px] text-slate-600">
                        <strong className="text-[#1B3B8B]">What to do:</strong> {row.recommendedAction}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-center font-bold text-slate-700">{row.attempts}</td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            void markFailureOpened(row);
                            if (row.jobId) setViewingJobId(row.jobId);
                            else setDetailRow(row);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#DCE5F7] bg-white text-[#1B3B8B] font-semibold hover:bg-[#F4F7FC]"
                        >
                          <Eye size={11} /> View email
                        </button>
                        {row.jobId && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              if (row.isUncertain) setUncertainConfirm(row);
                              else runRetry([row.id], false);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F37021] text-white font-semibold hover:bg-[#d95a12] disabled:opacity-50"
                          >
                            <RotateCcw size={11} /> Retry
                          </button>
                        )}
                        {row.jobId && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              setEditTarget({
                                row,
                                email: row.recipientEmail.includes('@') ? row.recipientEmail : '',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-blue-200 bg-blue-50 text-[#1B3B8B] font-semibold hover:bg-blue-100 disabled:opacity-50"
                          >
                            <Pencil size={11} /> Edit &amp; Retry
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => runResolve([row.id])}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-50"
                        >
                          <CheckCircle2 size={11} /> Resolve
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-4 py-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              Page {page} of {totalPages} ({total} total)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => loadFailures(page - 1)}
                className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => loadFailures(page + 1)}
                className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Stored Email Viewer Modal */}
      <SentEmailViewerModal jobId={viewingJobId} onClose={() => setViewingJobId(null)} />

      {/* Failure Detail Modal (for sync / sweep / pre-job validation failures) */}
      {detailRow && (
        <div className="fixed inset-0 z-[10060] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#DCE5F7] shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1B3B8B] text-white flex items-center justify-between">
              <div className="font-bold text-sm">Failure Details · {detailRow.sourcePage}</div>
              <button type="button" onClick={() => setDetailRow(null)} className="p-1 rounded hover:bg-white/10">
                <X size={16} />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div><strong>Time (BS):</strong> {detailRow.createdAtBs}</div>
              <div><strong>Recipient / Target:</strong> <span className="font-mono">{detailRow.recipientEmail}</span></div>
              <div><strong>Subject:</strong> {detailRow.subject}</div>
              <div><strong>Reason:</strong> {detailRow.plainReason}</div>
              <div className="p-3 rounded-xl bg-[#F4F7FC] border border-[#DCE5F7]">
                <strong className="text-[#1B3B8B]">What to do:</strong> {detailRow.recommendedAction}
              </div>
              {detailRow.rawError && (
                <div className="p-2.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] break-all">
                  {detailRow.rawError}
                </div>
              )}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setDetailRow(null)}
                  className="px-4 py-1.5 rounded-lg bg-[#1B3B8B] text-white font-semibold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Address & Retry Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-[10065] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#DCE5F7] shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1B3B8B] text-white flex items-center justify-between">
              <div className="font-bold text-sm">Edit Address &amp; Retry</div>
              <button type="button" onClick={() => setEditTarget(null)} className="p-1 rounded hover:bg-white/10">
                <X size={16} />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="text-slate-600">
                Current address: <strong className="font-mono text-slate-900">{editTarget.row.recipientEmail}</strong>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Corrected Email Address</label>
                <input
                  type="email"
                  value={editTarget.email}
                  onChange={(e) => setEditTarget({ ...editTarget, email: e.target.value })}
                  placeholder="student@example.com"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                  autoFocus
                />
              </div>
              <p className="text-[11px] text-slate-500">
                This queues one safe retry to the corrected address without duplicating already-delivered emails.
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyId !== null || !editTarget.email.trim()}
                  onClick={runEditAndRetry}
                  className="px-4 py-2 rounded-lg bg-[#F37021] text-white font-bold hover:bg-[#d95a12] disabled:opacity-50"
                >
                  Save Address &amp; Retry
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Uncertain Delivery Confirmation Modal */}
      {uncertainConfirm && (
        <div className="fixed inset-0 z-[10065] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-amber-300 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-amber-600 text-white flex items-center justify-between">
              <div className="font-bold text-sm flex items-center gap-2">
                <AlertTriangle size={16} /> May have been sent, check before retrying
              </div>
              <button type="button" onClick={() => setUncertainConfirm(null)} className="p-1 rounded hover:bg-white/10">
                <X size={16} />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs text-slate-700">
              <p>
                Delivery to <strong className="font-mono">{uncertainConfirm.recipientEmail}</strong> had an uncertain
                provider response (network interruption after dispatch).
              </p>
              <p className="font-semibold text-amber-950">
                Please check Resend / Brevo logs first so the student does not receive a duplicate email.
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setUncertainConfirm(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => {
                    const target = uncertainConfirm;
                    setUncertainConfirm(null);
                    void runRetry([target.id], true);
                  }}
                  className="px-4 py-2 rounded-lg bg-[#F37021] text-white font-bold hover:bg-[#d95a12] disabled:opacity-50"
                >
                  I Checked — Retry Now
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
