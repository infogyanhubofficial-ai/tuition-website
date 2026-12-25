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
  ShieldCheck,
  X,
} from 'lucide-react';
import { formatBsDateTime } from '@/lib/email/nepali-date';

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
  needsReply: boolean;
  hasPaymentScreenshot: boolean;
  isArchived: boolean;
  linkedOrderId: string | null;
  linkedContactId: string | null;
  linkedStudentName: string | null;
  linkedCourseName: string | null;
}

export default function InboxPanel() {
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [q, setQ] = useState('');
  const [threads, setThreads] = useState<InboxThreadSummary[]>([]);
  const [counts, setCounts] = useState({ unread: 0, needsReply: 0, paymentScreenshots: 0 });
  const [imapConfigured, setImapConfigured] = useState<boolean>(true);
  const [syncStates, setSyncStates] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [selectedThreadKey, setSelectedThreadKey] = useState<string | null>(null);
  const [threadDetail, setThreadDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Reply state
  const [replyText, setReplyText] = useState('');
  const [replyFiles, setReplyFiles] = useState<Array<{ filename: string; contentType: string; contentBase64: string }>>([]);
  const [replying, setReplying] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadThreads = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ view: 'inbox_threads', filter });
      if (q.trim()) params.set('q', q.trim());
      const res = await fetch(`/gh-command/email-management/api?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) {
        setThreads(data.threads || []);
        setCounts(data.counts || { unread: 0, needsReply: 0, paymentScreenshots: 0 });
        setImapConfigured(Boolean(data.imapConfigured));
        setSyncStates(data.syncStates || []);
      }
    } finally {
      setLoading(false);
    }
  }, [filter, q]);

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
        if (!res.ok) throw new Error(data.error || 'Sync failed');
        setImapConfigured(Boolean(data.configured));
        if (!silent) {
          setBanner({
            type: 'ok',
            text: data.configured
              ? `Synced Gmail (${data.imported} new official message(s) imported; personal mail skipped).`
              : data.message || 'Gmail IMAP App Password not configured yet.',
          });
        }
        await loadThreads();
      } catch (e: unknown) {
        if (!silent) {
          setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Sync failed' });
        }
      } finally {
        setSyncing(false);
      }
    },
    [loadThreads]
  );

  // Sync automatically when Inbox opens (silent if unconfigured)
  useEffect(() => {
    void loadThreads();
    void triggerSync(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadThreads();
  }, [filter, loadThreads]);

  const handleOpenThread = async (t: InboxThreadSummary) => {
    setSelectedThreadKey(t.threadKey);
    setReplyText('');
    setReplyFiles([]);
    setBanner(null);
    await loadThreadDetail(t.threadKey);
    if (t.unreadCount > 0) {
      await fetch('/gh-command/email-management/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'inbox_mark_thread', threadKey: t.threadKey, isRead: true }),
      });
      void loadThreads();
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
      await loadThreads();
    } catch (e: unknown) {
      setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Reply failed' });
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
    await loadThreads();
    if (selectedThreadKey === threadKey) await loadThreadDetail(threadKey);
  };

  const lastSyncedLabel = syncStates[0]?.last_synced_at
    ? formatBsDateTime(syncStates[0].last_synced_at)
    : 'Not synced yet';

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
                <span className="px-2 py-0.5 rounded-full bg-[#F37021] text-white text-[11px] font-bold">
                  {counts.unread} unread
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500">
              Auto-syncs every 10 minutes + on open · Personal Gmail mail is strictly excluded · Last sync: {lastSyncedLabel}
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

      {/* Setup guidance when Gmail App Password has not been added to Vercel yet */}
      {!imapConfigured && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 space-y-2">
          <div className="font-bold flex items-center gap-1.5 text-sm">
            <ShieldCheck size={16} className="text-amber-700" />
            Connect Gmail IMAP App Password in Vercel (1-minute setup · Rs. 0)
          </div>
          <p className="text-amber-900">
            Your Inbox database, 10-minute scheduler, private attachment storage, and threaded reply engine are all live. To start pulling incoming emails addressed to{' '}
            <strong>admin@gyanhub.com.np</strong> and <strong>info@gyanhub.com.np</strong>:
          </p>
          <ol className="list-decimal pl-5 space-y-1 text-amber-950">
            <li>
              Sign in to <strong>infogyanhubofficial@gmail.com</strong> → Google Account → Security → <strong>2-Step Verification → App passwords</strong> → create a new App Password named <code>GyanHub Inbox</code>.
            </li>
            <li>
              In <strong>Vercel → tuition-website-live → Settings → Environment Variables</strong>, add a hidden Production variable named{' '}
              <code className="px-1.5 py-0.5 rounded bg-white border border-amber-300 font-bold">GMAIL_IMAP_PASSWORD</code> with that 16-character password (never paste it in chat).
            </li>
            <li>
              Redeploy once (or click <strong>Refresh Inbox</strong> after redeploy) — official threads will sync automatically every 10 minutes.
            </li>
          </ol>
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(
            [
              ['all', 'All Mail'],
              ['unread', `Unread (${counts.unread})`],
              ['needs_reply', `Needs Reply (${counts.needsReply})`],
              ['payment_screenshots', `Payment Screenshots (${counts.paymentScreenshots})`],
              ['archived', 'Archived'],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`px-3 py-1.5 rounded-xl font-semibold border transition-colors ${
                filter === k
                  ? 'bg-[#1B3B8B] text-white border-[#1B3B8B]'
                  : 'bg-white text-slate-700 border-[#DCE5F7] hover:bg-[#F4F7FC]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search size={13} className="absolute left-3 top-2.5 text-slate-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadThreads()}
            placeholder="Search sender, subject, or message..."
            className="w-full rounded-xl border border-[#DCE5F7] bg-white pl-8 pr-3 py-1.5 text-xs"
          />
        </div>
      </div>

      {/* Two-Column Inbox Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Thread List */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#DCE5F7] overflow-hidden flex flex-col max-h-[680px]">
          <div className="px-4 py-2.5 bg-[#F4F7FC] border-b border-[#DCE5F7] text-xs font-bold text-[#1B3B8B] flex items-center justify-between">
            <span>Threads ({threads.length})</span>
            {loading && <span className="text-[11px] font-normal text-slate-500">Loading...</span>}
          </div>
          <div className="divide-y divide-[#EBF0FA] overflow-y-auto flex-1">
            {threads.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 space-y-1">
                <div className="font-semibold text-slate-700">No threads in this view</div>
                <div>
                  {imapConfigured
                    ? 'Incoming replies to admin@gyanhub.com.np and info@gyanhub.com.np will appear here automatically.'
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
                        <div className={`text-xs truncate ${t.unreadCount > 0 ? 'font-extrabold text-[#1B3B8B]' : 'font-semibold text-slate-900'}`}>
                          {t.linkedStudentName || t.counterpartyName || t.counterpartyEmail}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{t.counterpartyEmail}</div>
                      </div>
                      <span className="text-[10px] text-slate-500 shrink-0 whitespace-nowrap">
                        {formatBsDateTime(t.lastAt)}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-800 truncate">{t.subject}</div>
                    <div className="text-[11px] text-slate-500 line-clamp-2">{t.snippet}</div>
                    <div className="flex flex-wrap items-center gap-1 pt-1">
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
                  (threadDetail.messages || []).map((m: any) => (
                    <div
                      key={m.id}
                      className={`rounded-xl border p-3.5 text-xs space-y-2 ${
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

                      {Array.isArray(m.attachments) && m.attachments.length > 0 && (
                        <div className="pt-1 flex flex-wrap gap-1.5">
                          {m.attachments.map((att: any, idx: number) => (
                            <a
                              key={idx}
                              href={att.signedUrl || '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#DCE5F7] text-[#1B3B8B] font-semibold hover:bg-[#EEF3FC]"
                            >
                              <Paperclip size={11} />
                              <span className="truncate max-w-[180px]">{att.filename}</span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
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
    </div>
  );
}
