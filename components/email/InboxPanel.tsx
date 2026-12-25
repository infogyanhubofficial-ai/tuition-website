'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Inbox,
  RefreshCw,
  Search,
  Send,
  Paperclip,
  Archive,
  ArchiveRestore,
  MailOpen,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  FileText,
  Download,
  ShieldCheck,
  X,
} from 'lucide-react';
import { formatBsDateTime } from '@/lib/email/nepali-date';
import { formatAttachmentSize, type InboxAttachmentMeta } from '@/lib/email/inbox-utils';

type InboxFilter = 'all' | 'unread' | 'needs_reply' | 'payment_screenshots' | 'archived';

interface InboxThreadSummary {
  threadKey: string;
  subject: string;
  mailboxAlias: 'admin@gyanhub.com.np' | 'info@gyanhub.com.np';
  counterpartyEmail: string;
  counterpartyName: string;
  snippet: string;
  lastAt: string;
  unreadCount: number;
  messageCount: number;
  attachmentCount: number;
  needsReply: boolean;
  hasPaymentScreenshot: boolean;
  isArchived: boolean;
  linkedOrderId: string | null;
  linkedContactId: string | null;
  linkedStudentName: string | null;
  linkedCourseName: string | null;
}

export default function InboxPanel({
  onOpenFailedTab,
  onUnreadChange,
}: {
  onOpenFailedTab?: () => void;
  onUnreadChange?: (unreadCount: number) => void;
}) {
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [q, setQ] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [threads, setThreads] = useState<InboxThreadSummary[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [counts, setCounts] = useState({ unread: 0, needsReply: 0, paymentScreenshots: 0 });
  const [imapConfigured, setImapConfigured] = useState<boolean>(true);
  const [syncStates, setSyncStates] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [refetchingAtts, setRefetchingAtts] = useState(false);

  const [selectedThreadKey, setSelectedThreadKey] = useState<string | null>(null);
  const [threadDetail, setThreadDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; filename: string; downloadUrl?: string | null } | null>(null);

  // Reply state
  const [replyText, setReplyText] = useState('');
  const [replyFiles, setReplyFiles] = useState<Array<{ filename: string; contentType: string; contentBase64: string }>>([]);
  const [replying, setReplying] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string; showFailedLink?: boolean } | null>(null);

  const applyCounts = useCallback(
    (next: { unread: number; needsReply: number; paymentScreenshots: number }) => {
      setCounts(next);
      onUnreadChange?.(next.unread);
    },
    [onUnreadChange]
  );

  // Load summary unread alert counts ONLY on open (no thread rows fetched before Search!)
  const loadCountsOnly = useCallback(async () => {
    try {
      const res = await fetch('/gh-command/email-management/api?view=inbox_counts', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) {
        applyCounts(data.counts || { unread: 0, needsReply: 0, paymentScreenshots: 0 });
        setImapConfigured(Boolean(data.imapConfigured));
        setSyncStates(data.syncStates || []);
      }
    } catch {
      // non-fatal
    }
  }, [applyCounts]);

  // Load server-filtered, paginated threads ONLY when user explicitly presses Search or Enter
  const loadThreads = useCallback(
    async (pageNum = 1, nextFilter = filter, nextQ = q) => {
      setLoading(true);
      setHasSearched(true);
      try {
        const params = new URLSearchParams({
          view: 'inbox_threads',
          filter: nextFilter,
          page: String(pageNum),
          pageSize: '20',
        });
        if (nextQ.trim()) params.set('q', nextQ.trim());
        const res = await fetch(`/gh-command/email-management/api?${params.toString()}`, { cache: 'no-store' });
        const data = await res.json();
        if (res.ok) {
          setThreads(data.threads || []);
          setTotal(data.total ?? (data.threads || []).length);
          setPage(data.page ?? pageNum);
          setTotalPages(data.totalPages ?? 1);
          applyCounts(data.counts || { unread: 0, needsReply: 0, paymentScreenshots: 0 });
          setImapConfigured(Boolean(data.imapConfigured));
          setSyncStates(data.syncStates || []);
        }
      } finally {
        setLoading(false);
      }
    },
    [filter, q, applyCounts]
  );

  const loadThreadDetail = useCallback(async (threadKey: string) => {
    setDetailLoading(true);
    try {
      const res = await fetch(
        `/gh-command/email-management/api?view=inbox_thread_detail&threadKey=${encodeURIComponent(threadKey)}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (res.ok) {
        setThreadDetail(data);
      }
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const triggerSync = useCallback(
    async (silent = false) => {
      setSyncing(true);
      if (!silent) setBanner(null);
      try {
        const res = await fetch('/api/email/inbox-sync', { method: 'POST' });
        const data = await res.json();
        if (!res.ok || data.ok === false) {
          throw new Error(data.error || 'Gmail sync failed');
        }
        setImapConfigured(Boolean(data.configured));
        if (!silent) {
          const syncErrCount = Array.isArray(data.errors) ? data.errors.length : 0;
          if (syncErrCount > 0) {
            setBanner({
              type: 'err',
              text: `Gmail sync reported an issue: ${data.errors[0]}. Details are logged in Email Management → Failed.`,
              showFailedLink: true,
            });
          } else {
            setBanner({
              type: 'ok',
              text: data.configured
                ? `Synced Gmail (${data.imported} new official message(s) imported; ${data.skippedPersonal ?? 0} personal message(s) skipped).`
                : data.message || 'Gmail IMAP App Password not configured yet.',
            });
          }
        }
        await loadCountsOnly();
        if (hasSearched) {
          await loadThreads(page);
        }
      } catch (e: unknown) {
        if (!silent) {
          setBanner({
            type: 'err',
            text: `${e instanceof Error ? e.message : 'Sync failed'}. Recorded in Email Management → Failed.`,
            showFailedLink: true,
          });
        }
      } finally {
        setSyncing(false);
      }
    },
    [hasSearched, loadCountsOnly, loadThreads, page]
  );

  useEffect(() => {
    void loadCountsOnly();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleOpenThread = async (t: InboxThreadSummary) => {
    setSelectedThreadKey(t.threadKey);
    setReplyText('');
    setReplyFiles([]);
    setBanner(null);

    // Immediately decrement unread alert badges (Inbox, Unread, Needs Reply, Payment Screenshots)
    // WITHOUT removing the thread from Needs Reply (needs_reply stays true until a reply is sent!)
    if (t.unreadCount > 0) {
      setThreads((prev) =>
        prev.map((row) => (row.threadKey === t.threadKey ? { ...row, unreadCount: 0 } : row))
      );
      applyCounts({
        unread: Math.max(0, counts.unread - 1),
        needsReply: t.needsReply ? Math.max(0, counts.needsReply - 1) : counts.needsReply,
        paymentScreenshots: t.hasPaymentScreenshot
          ? Math.max(0, counts.paymentScreenshots - 1)
          : counts.paymentScreenshots,
      });
    }

    await loadThreadDetail(t.threadKey);

    if (t.unreadCount > 0) {
      await fetch('/gh-command/email-management/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'inbox_mark_thread', threadKey: t.threadKey, isRead: true }),
      });
      await loadCountsOnly();
    }
  };

  const handleRefetchAttachments = async (threadKey: string) => {
    setRefetchingAtts(true);
    setBanner(null);
    try {
      const res = await fetch('/gh-command/email-management/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'inbox_refetch_attachments', threadKey }),
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || 'Could not re-fetch attachments');
      }
      setBanner({
        type: 'ok',
        text:
          data.updated > 0
            ? `Fetched missing attachments for ${data.updated} message(s) without creating duplicates.`
            : 'Checked Gmail — no additional attachments found for this thread.',
      });
      await loadThreadDetail(threadKey);
      if (hasSearched) await loadThreads(page);
    } catch (e: unknown) {
      setBanner({
        type: 'err',
        text: e instanceof Error ? e.message : 'Attachment check failed.',
      });
    } finally {
      setRefetchingAtts(false);
    }
  };

  const handleFilePick = async (files: FileList | null) => {
    if (!files) return;
    const picked: Array<{ filename: string; contentType: string; contentBase64: string }> = [];
    for (const f of Array.from(files).slice(0, 3)) {
      if (f.size > 5 * 1024 * 1024) {
        setBanner({ type: 'err', text: `${f.name} exceeds the 5 MB attachment limit.` });
        continue;
      }
      const b64 = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => {
          const raw = String(reader.result || '');
          resolve(raw.includes(',') ? raw.split(',')[1] : raw);
        };
        reader.readAsDataURL(f);
      });
      picked.push({ filename: f.name, contentType: f.type || 'application/octet-stream', contentBase64: b64 });
    }
    setReplyFiles((prev) => [...prev, ...picked].slice(0, 3));
  };

  const handleSendReply = async () => {
    if (!threadDetail?.summary || !replyText.trim()) return;
    setReplying(true);
    setBanner(null);
    try {
      const latestMsg = threadDetail.messages?.[threadDetail.messages.length - 1];
      const res = await fetch('/gh-command/email-management/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'inbox_reply',
          threadKey: threadDetail.summary.threadKey,
          toEmail: threadDetail.summary.counterpartyEmail,
          toName: threadDetail.summary.counterpartyName,
          fromAlias: threadDetail.summary.mailboxAlias,
          subject: threadDetail.summary.subject,
          replyText: replyText.trim(),
          inReplyTo: latestMsg?.message_id_header || null,
          references: latestMsg?.references_header || null,
          linkedOrderId: threadDetail.summary.linkedOrderId || null,
          linkedContactId: threadDetail.summary.linkedContactId || null,
          attachments: replyFiles,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Reply failed');
      setReplyText('');
      setReplyFiles([]);
      setBanner({
        type: 'ok',
        text: `Reply sent from ${threadDetail.summary.mailboxAlias} and threaded cleanly.`,
      });
      await loadThreadDetail(threadDetail.summary.threadKey);
      await loadCountsOnly();
      if (hasSearched) await loadThreads(page);
    } catch (e: unknown) {
      setBanner({
        type: 'err',
        text: `${e instanceof Error ? e.message : 'Network error — could not send reply'}. Your reply draft was preserved.`,
        showFailedLink: true,
      });
    } finally {
      setReplying(false);
    }
  };

  const handleToggleArchive = async (threadKey: string, nextArchived: boolean) => {
    await fetch('/gh-command/email-management/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'inbox_mark_thread', threadKey, isArchived: nextArchived }),
    });
    setBanner({ type: 'ok', text: nextArchived ? 'Thread archived.' : 'Thread moved back to Inbox.' });
    await loadCountsOnly();
    if (hasSearched) await loadThreads(page);
    if (selectedThreadKey === threadKey) await loadThreadDetail(threadKey);
  };

  const lastSyncedLabel = syncStates[0]?.last_synced_at
    ? formatBsDateTime(syncStates[0].last_synced_at)
    : 'Not synced yet';
  const lastSyncError = syncStates.find((s) => s.last_error)?.last_error || null;

  return (
    <div className="space-y-4">
      {/* Header & Sync Bar */}
      <div className="bg-white rounded-2xl border border-[#DCE5F7] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#EEF3FC] text-[#1B3B8B] flex items-center justify-center shrink-0">
            <Inbox size={18} />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-[#1B3B8B] flex flex-wrap items-center gap-2">
              <span>Official Inbox (admin@ &amp; info@gyanhub.com.np)</span>
              {counts.unread > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFilter('unread');
                    void loadThreads(1, 'unread', q);
                  }}
                  title="Click to view unread official emails"
                  className="px-2 py-0.5 rounded-full bg-[#F37021] hover:bg-[#d95a12] text-white text-[11px] font-bold transition-colors cursor-pointer"
                >
                  {counts.unread} unread
                </button>
              )}
            </div>
            <div className="text-[11px] text-slate-500">
              Auto-syncs every 10 minutes + manual Refresh Inbox · Personal Gmail mail is strictly excluded · Last sync: {lastSyncedLabel}
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={syncing}
          onClick={() => triggerSync(false)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B3B8B] text-white text-xs font-bold hover:bg-[#142B6F] disabled:opacity-50"
        >
          <RefreshCw size={13} className={syncing ? 'animate-spin' : ''} />
          {syncing ? 'Syncing Gmail...' : 'Refresh Inbox'}
        </button>
      </div>

      {lastSyncError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900 flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertTriangle size={14} className="shrink-0" />
            <span>Last Gmail sync error: {lastSyncError}</span>
          </span>
          {onOpenFailedTab ? (
            <button type="button" onClick={onOpenFailedTab} className="font-bold underline text-[#1B3B8B]">
              View in Failed tab →
            </button>
          ) : (
            <a href="/gh-command/email-management?tab=failed" className="font-bold underline text-[#1B3B8B]">
              View in Failed tab →
            </a>
          )}
        </div>
      )}

      {!imapConfigured && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 space-y-2">
          <div className="font-bold flex items-center gap-1.5 text-sm">
            <ShieldCheck size={16} className="text-amber-700" />
            Connect Gmail IMAP App Password in Vercel (1-minute setup · Rs. 0)
          </div>
          <p className="text-amber-900">
            Your Inbox database, 10-minute scheduler, private attachment storage, and threaded reply engine are all live. Add{' '}
            <code className="px-1.5 py-0.5 rounded bg-white border border-amber-300 font-bold">GMAIL_IMAP_PASSWORD</code> in Vercel Production settings to pull official emails.
          </p>
        </div>
      )}

      {banner && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            banner.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            {banner.type === 'ok' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
            <span>{banner.text}</span>
            {banner.showFailedLink &&
              (onOpenFailedTab ? (
                <button type="button" onClick={onOpenFailedTab} className="font-bold underline text-[#1B3B8B]">
                  Open Failed tab →
                </button>
              ) : (
                <a href="/gh-command/email-management?tab=failed" className="font-bold underline text-[#1B3B8B]">
                  Open Failed tab →
                </a>
              ))}
          </div>
          <button type="button" onClick={() => setBanner(null)} className="p-1">
            <X size={13} />
          </button>
        </div>
      )}

      {/* Filter & Explicit Search Bar — alert badges show ONLY unread counts and hide when 0 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(
            [
              { k: 'all' as const, label: 'All Mail', badge: 0 },
              { k: 'unread' as const, label: 'Unread', badge: counts.unread },
              { k: 'needs_reply' as const, label: 'Needs Reply', badge: counts.needsReply },
              { k: 'payment_screenshots' as const, label: 'Payment Screenshots', badge: counts.paymentScreenshots },
              { k: 'archived' as const, label: 'Archived', badge: 0 },
            ]
          ).map(({ k, label, badge }) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setFilter(k);
                void loadThreads(1, k, q);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold border transition-colors ${
                filter === k
                  ? 'bg-[#1B3B8B] text-white border-[#1B3B8B]'
                  : 'bg-white text-slate-700 border-[#DCE5F7] hover:bg-[#F4F7FC]'
              }`}
            >
              <span>{label}</span>
              {badge > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none ${
                    filter === k ? 'bg-[#F37021] text-white' : 'bg-[#F37021] text-white'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search size={13} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadThreads(1, filter, q)}
              placeholder="Search sender, subject, or message..."
              className="w-full rounded-xl border border-[#DCE5F7] bg-white pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => loadThreads(1, filter, q)}
            className="px-3.5 py-1.5 rounded-xl bg-[#1B3B8B] text-white text-xs font-bold hover:bg-[#142B6F] disabled:opacity-50 shrink-0"
          >
            Search
          </button>
        </div>
      </div>

      {/* Two-Column Inbox Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Thread List */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#DCE5F7] overflow-hidden flex flex-col max-h-[680px]">
          <div className="px-4 py-2.5 bg-[#F4F7FC] border-b border-[#DCE5F7] text-xs font-bold text-[#1B3B8B] flex items-center justify-between">
            <span>{hasSearched ? `Threads (${total})` : 'Inbox Threads'}</span>
            {loading && <span className="text-[11px] font-normal text-slate-500">Searching...</span>}
          </div>
          <div className="divide-y divide-[#EBF0FA] overflow-y-auto flex-1">
            {!hasSearched ? (
              <div className="p-10 text-center text-xs text-slate-500 space-y-2">
                <Search size={24} className="mx-auto text-slate-300" />
                <div className="font-bold text-[#1B3B8B] text-sm">Search to see results</div>
                <div>
                  Choose a filter pill (such as <strong>All Mail</strong> or <strong>Unread</strong>) or enter a search term and press <strong>Search</strong> / <strong>Enter</strong>.
                </div>
              </div>
            ) : loading && threads.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">Searching inbox threads...</div>
            ) : threads.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 space-y-1">
                <div className="font-semibold text-slate-700">No threads match this search</div>
                <div>
                  {imapConfigured
                    ? 'Incoming replies to admin@gyanhub.com.np and info@gyanhub.com.np will appear here after syncing.'
                    : 'Add GMAIL_IMAP_PASSWORD in Vercel to begin importing official threads.'}
                </div>
              </div>
            ) : (
              threads.map((t) => {
                const active = selectedThreadKey === t.threadKey;
                return (
                  <button
                    key={t.threadKey}
                    type="button"
                    onClick={() => handleOpenThread(t)}
                    className={`w-full text-left p-3.5 transition-colors space-y-1 ${
                      active ? 'bg-[#EEF3FC]' : t.unreadCount > 0 ? 'bg-blue-50/40 hover:bg-[#F4F7FC]' : 'bg-white hover:bg-[#F4F7FC]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className={`text-xs truncate flex items-center gap-1.5 ${t.unreadCount > 0 ? 'font-extrabold text-[#1B3B8B]' : 'font-semibold text-slate-900'}`}>
                          {t.unreadCount > 0 && (
                            <span className="inline-block w-2 h-2 rounded-full bg-[#F37021] shrink-0" aria-label="Unread" />
                          )}
                          <span className="truncate">{t.linkedStudentName || t.counterpartyName || t.counterpartyEmail}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{t.counterpartyEmail}</div>
                      </div>
                      <span className="text-[10px] text-slate-500 shrink-0 whitespace-nowrap">
                        {formatBsDateTime(t.lastAt)}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-800 truncate flex items-center justify-between gap-2">
                      <span className="truncate">{t.subject}</span>
                      {t.attachmentCount > 0 && (
                        <span
                          title={`${t.attachmentCount} attachment${t.attachmentCount === 1 ? '' : 's'}`}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#EEF3FC] border border-[#DCE5F7] text-[#1B3B8B] text-[10px] font-bold shrink-0"
                        >
                          <Paperclip size={10} />
                          <span>{t.attachmentCount}</span>
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 line-clamp-2">{t.snippet}</div>
                    <div className="flex flex-wrap items-center gap-1 pt-1">
                      {t.unreadCount > 0 && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F37021] text-white font-bold">
                          Unread
                        </span>
                      )}
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EEF3FC] text-[#1B3B8B] font-semibold">
                        {t.mailboxAlias}
                      </span>
                      {t.needsReply && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-orange-100 text-[#B44209] font-semibold">
                          Needs reply
                        </span>
                      )}
                      {t.hasPaymentScreenshot && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold inline-flex items-center gap-0.5">
                          <ImageIcon size={10} /> Payment screenshot
                        </span>
                      )}
                      {t.linkedCourseName && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 font-medium truncate max-w-[160px]">
                          {t.linkedCourseName}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
          {hasSearched && totalPages > 1 && (
            <div className="px-3.5 py-2 border-t border-[#DCE5F7] bg-[#F4F7FC] flex items-center justify-between text-[11px] text-slate-600">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => loadThreads(page - 1)}
                  className="px-2.5 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages || loading}
                  onClick={() => loadThreads(page + 1)}
                  className="px-2.5 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Thread Conversation & Reply Pane */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#DCE5F7] overflow-hidden flex flex-col min-h-[540px] max-h-[680px]">
          {!selectedThreadKey || !threadDetail?.summary ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-slate-500 space-y-2">
              <MailOpen size={28} className="text-slate-300" />
              <div className="font-semibold text-slate-700">Select a conversation thread</div>
              <div>View student replies, our sent emails, private attachments, and reply from the dashboard.</div>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="px-4 py-3 bg-[#F4F7FC] border-b border-[#DCE5F7] flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <div className="text-sm font-bold text-[#1B3B8B] break-words">
                    {threadDetail.summary.subject}
                  </div>
                  <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-2">
                    <span>
                      <strong>{threadDetail.summary.linkedStudentName || threadDetail.summary.counterpartyName}</strong> (
                      {threadDetail.summary.counterpartyEmail})
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-white border border-[#DCE5F7] text-[#1B3B8B] font-semibold">
                      via {threadDetail.summary.mailboxAlias}
                    </span>
                    {threadDetail.summary.linkedOrderId && (
                      <a
                        href={`/customer-record/${threadDetail.summary.linkedOrderId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#F37021] font-semibold hover:underline"
                      >
                        Activity Record <ExternalLink size={11} />
                      </a>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {threadDetail.summary.hasUncheckedAttachments && imapConfigured && (
                    <button
                      type="button"
                      disabled={refetchingAtts}
                      onClick={() => void handleRefetchAttachments(threadDetail.summary.threadKey)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#FED7AA] bg-[#FFF7ED] text-xs font-semibold text-[#9A3412] hover:bg-[#FFEDD5] disabled:opacity-50"
                    >
                      <Paperclip size={12} />
                      {refetchingAtts ? 'Checking...' : 'Fetch missing attachments'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch('/gh-command/email-management/api', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          action: 'inbox_mark_thread',
                          threadKey: threadDetail.summary.threadKey,
                          isRead: false,
                        }),
                      });
                      setBanner({ type: 'ok', text: 'Marked thread as unread.' });
                      await loadCountsOnly();
                      if (hasSearched) await loadThreads(page);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCE5F7] bg-white text-xs font-semibold text-[#1B3B8B] hover:bg-blue-50"
                  >
                    Mark unread
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleToggleArchive(threadDetail.summary.threadKey, !threadDetail.summary.isArchived)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCE5F7] bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {threadDetail.summary.isArchived ? (
                      <>
                        <ArchiveRestore size={12} /> Unarchive
                      </>
                    ) : (
                      <>
                        <Archive size={12} /> Archive
                      </>
                    )}
                  </button>
                </div>
              </div>

              {threadDetail.summary.hasPaymentScreenshot && (
                <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-950 flex items-center gap-2">
                  <AlertTriangle size={13} className="text-amber-700 shrink-0" />
                  <span>
                    <strong>Payment screenshot detected for manual review only:</strong> Receiving a screenshot never marks a payment as paid automatically. Verify payment in <strong>Orders &amp; Payments</strong>.
                  </span>
                </div>
              )}

              {/* Messages Timeline */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F4F7FC]/40">
                {detailLoading ? (
                  <div className="text-center text-xs text-slate-500 py-8">Loading thread...</div>
                ) : (
                  (threadDetail.messages || []).map((m: any) => {
                    const attachments: InboxAttachmentMeta[] = Array.isArray(m.attachments) ? m.attachments : [];
                    return (
                      <div
                        key={m.id}
                        className={`rounded-xl border p-3.5 text-xs space-y-2.5 ${
                          m.direction === 'outbound'
                            ? 'bg-blue-50/70 border-[#DCE5F7] ml-4'
                            : 'bg-white border-slate-200 mr-4'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                          <div>
                            <span className="font-bold text-[#1B3B8B]">
                              {m.from_name || m.from_email}
                            </span>{' '}
                            <span className="text-[11px] text-slate-500">&lt;{m.from_email}&gt;</span>
                            <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 uppercase font-semibold">
                              {m.direction === 'outbound' ? 'Sent' : 'Received'}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-500">{formatBsDateTime(m.received_at)}</span>
                        </div>

                        {m.body_html_sanitized ? (
                          <iframe
                            title={`Message ${m.id}`}
                            sandbox=""
                            srcDoc={m.body_html_sanitized}
                            className="w-full min-h-[160px] rounded-lg border border-slate-200 bg-white"
                          />
                        ) : (
                          <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 leading-relaxed">
                            {m.body_text || '(Empty message)'}
                          </pre>
                        )}

                        {attachments.length > 0 && (
                          <div className="pt-2 border-t border-slate-100 space-y-2">
                            <div className="text-[11px] font-bold text-[#1B3B8B] flex items-center gap-1.5">
                              <Paperclip size={12} />
                              <span>
                                Attachments ({attachments.length}) · Private signed links (10 min)
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {attachments.map((att, idx) => {
                                const ct = String(att.contentType || '').toLowerCase();
                                const isImage = ct.startsWith('image/');
                                const isPdf = ct === 'application/pdf';
                                const isBlocked =
                                  att.status === 'too_large' ||
                                  att.status === 'not_allowed' ||
                                  att.status === 'upload_failed' ||
                                  !att.signedUrl;

                                if (isBlocked) {
                                  return (
                                    <div
                                      key={idx}
                                      className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-950 space-y-1"
                                    >
                                      <div className="font-bold flex items-center gap-1.5">
                                        <AlertTriangle size={12} className="text-amber-700 shrink-0" />
                                        <span className="truncate">{att.filename}</span>
                                        <span className="text-[10px] font-mono text-amber-800 shrink-0">
                                          ({formatAttachmentSize(att.size)})
                                        </span>
                                      </div>
                                      <p className="text-[10px] leading-snug text-amber-900">
                                        {att.reason ||
                                          'Attachment could not be loaded (unsupported type, size over 10 MB, or missing storage file).'}
                                      </p>
                                    </div>
                                  );
                                }

                                return (
                                  <div
                                    key={idx}
                                    className="rounded-xl border border-[#DCE5F7] bg-[#F8FAFF] p-2.5 flex flex-col gap-2"
                                  >
                                    {isImage && att.signedUrl && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setLightboxImage({
                                            url: att.signedUrl!,
                                            filename: att.filename,
                                            downloadUrl: att.downloadUrl,
                                          })
                                        }
                                        className="block w-full overflow-hidden rounded-lg border border-[#DCE5F7] bg-white hover:opacity-95 transition-opacity"
                                      >
                                        <img
                                          src={att.signedUrl}
                                          alt={att.filename}
                                          className="w-full h-32 object-contain bg-white"
                                          loading="lazy"
                                        />
                                      </button>
                                    )}

                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0 flex items-start gap-1.5">
                                        {isPdf ? (
                                          <FileText size={14} className="text-[#B23B3B] shrink-0 mt-0.5" />
                                        ) : (
                                          <ImageIcon size={14} className="text-[#1B3B8B] shrink-0 mt-0.5" />
                                        )}
                                        <div className="min-w-0">
                                          <p className="font-bold text-[#1B3B8B] truncate" title={att.filename}>
                                            {att.filename}
                                          </p>
                                          <p className="text-[10px] text-slate-500">
                                            {formatAttachmentSize(att.size)}
                                            {att.isInline ? ' · Inline image' : ''}
                                          </p>
                                        </div>
                                      </div>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {isImage && att.signedUrl && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setLightboxImage({
                                              url: att.signedUrl!,
                                              filename: att.filename,
                                              downloadUrl: att.downloadUrl,
                                            })
                                          }
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE5F7] bg-white text-[11px] font-semibold text-[#1B3B8B] hover:bg-[#EEF3FC]"
                                        >
                                          <ExternalLink size={11} /> Preview
                                        </button>
                                      )}
                                      {isPdf && att.signedUrl && (
                                        <a
                                          href={att.signedUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE5F7] bg-white text-[11px] font-semibold text-[#1B3B8B] hover:bg-[#EEF3FC]"
                                        >
                                          <ExternalLink size={11} /> Open PDF
                                        </a>
                                      )}
                                      {att.downloadUrl && (
                                        <a
                                          href={att.downloadUrl}
                                          download={att.filename}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1B3B8B] text-white text-[11px] font-semibold hover:bg-[#142B6F]"
                                        >
                                          <Download size={11} /> Download
                                        </a>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Threaded Reply Box */}
              <div className="p-3.5 border-t border-[#DCE5F7] bg-white space-y-2 text-xs">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    Replying from <strong className="text-[#1B3B8B]">{threadDetail.summary.mailboxAlias}</strong> to{' '}
                    <strong>{threadDetail.summary.counterpartyEmail}</strong>
                  </span>
                  <label className="inline-flex items-center gap-1 text-[#1B3B8B] font-semibold cursor-pointer hover:underline">
                    <Paperclip size={12} /> Attach file
                    <input
                      type="file"
                      multiple
                      accept="image/*,application/pdf"
                      className="hidden"
                      onChange={(e) => handleFilePick(e.target.files)}
                    />
                  </label>
                </div>
                {replyFiles.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {replyFiles.map((f, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#EEF3FC] text-[#1B3B8B] text-[11px]"
                      >
                        {f.filename}
                        <button
                          type="button"
                          onClick={() => setReplyFiles((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex gap-2">
                  <textarea
                    rows={3}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write your reply (sent through GyanHub's email engine & quota guard)..."
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={replying || !replyText.trim()}
                    onClick={handleSendReply}
                    className="self-end inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F37021] text-white font-bold hover:bg-[#d95a12] disabled:opacity-50"
                  >
                    <Send size={13} /> {replying ? 'Sending...' : 'Reply'}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Image Attachment Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[10070] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="bg-white rounded-2xl border border-[#DCE5F7] shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#1B3B8B] text-white flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-bold truncate">{lightboxImage.filename}</span>
              <div className="flex items-center gap-2 shrink-0">
                {lightboxImage.downloadUrl && (
                  <a
                    href={lightboxImage.downloadUrl}
                    download={lightboxImage.filename}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F37021] text-white text-xs font-bold hover:bg-[#d95a12]"
                  >
                    <Download size={12} /> Download
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  className="p-1.5 rounded-lg hover:bg-white/15"
                  aria-label="Close image preview"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-auto flex items-center justify-center bg-slate-50">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.filename}
                className="max-w-full max-h-[76vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
