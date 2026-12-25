'use client';

import { useCallback, useEffect, useState } from 'react';
import AudienceWizard from '@/components/email/AudienceWizard';
import SentEmailViewerModal from '@/components/email/SentEmailViewerModal';
import UnifiedEmailComposer from '@/components/email/UnifiedEmailComposer';
import InboxPanel from '@/components/email/InboxPanel';
import FailedEmailsPanel from '@/components/email/FailedEmailsPanel';
import { RegistrarShell } from '@/components/registrar/RegistrarShell';
import { NepaliDatePicker, Time12hPicker } from '@/components/email/NepaliDatePicker';
import { formatBsDateTime, todayBsParts, bsPartsToAdIsoDate } from '@/lib/email/nepali-date';
import { normalizeMojibake } from '@/lib/email/composer-copy';
import {
  Mail,
  Inbox,
  Users,
  FileText,
  Zap,
  Send,
  Clock,
  History,
  Settings,
  RefreshCw,
  Download,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Play,
  Pause,
  XCircle,
  Plus,
  Eye,
  X,
  ShieldAlert,
  Search,
} from 'lucide-react';

type TabKey =
  | 'overview'
  | 'inbox'
  | 'failed'
  | 'contacts'
  | 'audiences'
  | 'templates'
  | 'automations'
  | 'campaigns'
  | 'scheduled'
  | 'deliveries'
  | 'suppressed'
  | 'settings';

interface OverviewData {
  metrics: {
    totalContacts: number;
    eligibleSubscribers: number;
    serviceOnlyContacts?: number;
    unsubscribed: number;
    invalidOrSuppressed: number;
    queued: number;
    sent: number;
    delivered: number;
    bounced?: number;
    complained?: number;
    delayed?: number;
    delayedQuota?: number;
    failed: number;
    unresolvedFailures?: number;
    unreadFailures?: number;
    inboxUnread?: number;
    inboxNeedsReplyUnread?: number;
    inboxPaymentScreenshotsUnread?: number;
    uncertain?: number;
    sentToday?: number;
    deliveredToday?: number;
  };
  quotas: {
    resendDayUsed: number;
    resendDayCap: number;
    resendMonthUsed: number;
    resendMonthCap: number;
    brevoDayUsed: number;
    brevoDayCap: number;
    brevoMonthUsed: number;
    brevoMonthCap: number;
  };
  providersConfigured: {
    resend: boolean;
    brevo: boolean;
    resendWebhook: boolean;
    brevoWebhook: boolean;
  };
  settings: {
    global_enabled: boolean;
    test_mode: boolean;
    test_allowlist: string[];
    from_transactional: string;
    from_marketing: string;
    reply_to: string;
    resend_daily_cap: number;
    resend_monthly_cap: number;
    brevo_daily_cap: number;
    brevo_monthly_cap: number;
    max_marketing_per_7d: number;
    payment_reminder_cooldown_hours: number;
  };
  rules: Array<{
    rule_key: string;
    name: string;
    description: string;
    template_slug: string;
    sender_type: string;
    enabled: boolean;
    last_triggered_at: string | null;
    recentSends?: Array<{
      id: string;
      recipient_email: string;
      recipient_name: string | null;
      subject: string;
      status: string;
      sent_at: string | null;
      created_at: string;
    }>;
    telemetry?: {
      pending: number;
      sent: number;
      failed: number;
      retrying: number;
      skippedDuplicates: number;
      lastSuccessAt: string | null;
      lastFailureReason: string | null;
    };
  }>;
  recentCampaigns: Array<{
    id: string;
    name: string;
    template_slug: string;
    status: string;
    scheduled_for?: string | null;
    scheduled_at?: string | null;
    total_recipients: number;
    excluded_count: number;
    created_at: string;
  }>;
}

const TABS: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
  { key: 'overview', label: 'Overview', icon: <Mail size={14} /> },
  { key: 'inbox', label: 'Inbox', icon: <Inbox size={14} /> },
  { key: 'failed', label: 'Failed', icon: <ShieldAlert size={14} /> },
  { key: 'contacts', label: 'Contacts', icon: <Users size={14} /> },
  { key: 'audiences', label: 'Audiences', icon: <Users size={14} /> },
  { key: 'campaigns', label: 'Compose & Campaigns', icon: <Send size={14} /> },
  { key: 'scheduled', label: 'Scheduled Emails', icon: <Clock size={14} /> },
  { key: 'templates', label: 'Templates', icon: <FileText size={14} /> },
  { key: 'automations', label: 'Automations', icon: <Zap size={14} /> },
  { key: 'deliveries', label: 'Email History', icon: <History size={14} /> },
  { key: 'settings', label: 'Settings', icon: <Settings size={14} /> },
];

export default function EmailManagementClient() {
  const [tab, setTab] = useState<TabKey>('overview');
  const [liveUnreadFailures, setLiveUnreadFailures] = useState<number | null>(null);
  const [liveInboxUnread, setLiveInboxUnread] = useState<number | null>(null);
  const [campStatusTab, setCampStatusTab] = useState<string>('all');
  const [campSearchQ, setCampSearchQ] = useState<string>('');
  const [campPage, setCampPage] = useState<number>(1);
  const [campTotal, setCampTotal] = useState<number>(0);
  const [campTotalPages, setCampTotalPages] = useState<number>(1);
  const [campaignsSearched, setCampaignsSearched] = useState<boolean>(false);
  const [scheduledSearched, setScheduledSearched] = useState<boolean>(false);
  const [audiencesSearched, setAudiencesSearched] = useState<boolean>(false);
  const [campaignsLoading, setCampaignsLoading] = useState<boolean>(false);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Contacts state (Item 3: load ONLY after clicking Search or pressing Enter)
  const [contacts, setContacts] = useState<any[]>([]);
  const [contactsTotal, setContactsTotal] = useState(0);
  const [contactsPage, setContactsPage] = useState(1);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactsSearched, setContactsSearched] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const [contactStatus, setContactStatus] = useState('');
  const [pastedImport, setPastedImport] = useState('');
  const [importSource, setImportSource] = useState('manual_paste');
  const [importCourse, setImportCourse] = useState('');
  const [importConsent, setImportConsent] = useState(false);
  const [importPreview, setImportPreview] = useState<any>(null);

  // Templates state (Item 1: manual Refresh Preview + stale guard)
  const [templates, setTemplates] = useState<any[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>('');
  const [editSubject, setEditSubject] = useState('');
  const [editHtml, setEditHtml] = useState('');
  const [editText, setEditText] = useState('');
  const [tplPreviewStale, setTplPreviewStale] = useState(false);
  const [tplPreviewLoading, setTplPreviewLoading] = useState(false);
  const [testRecipient, setTestRecipient] = useState('infogyanhubofficial@gmail.com');
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [renderedPreview, setRenderedPreview] = useState<{
    subject: string;
    preheader: string;
    html: string;
    missingPlaceholders: string[];
    brokenLinks: string[];
  } | null>(null);
  const [templateVersions, setTemplateVersions] = useState<any[]>([]);

  // Campaigns & Audiences state
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [savedAudiences, setSavedAudiences] = useState<any[]>([]);
  const [audName, setAudName] = useState('');
  const [audPurpose, setAudPurpose] = useState<'marketing' | 'transactional'>('marketing');
  const [audMatchMode, setAudMatchMode] = useState<'union' | 'intersection'>('union');
  const [audInclude, setAudInclude] = useState<string[]>(['marketing_subscribers']);
  const [audExclude, setAudExclude] = useState<string[]>([]);
  const [audCourseVal, setAudCourseVal] = useState('');
  const [audPreview, setAudPreview] = useState<any>(null);

  const [campName, setCampName] = useState('');
  const [campSlug, setCampSlug] = useState('m3_online_marketing');
  const [campPurpose, setCampPurpose] = useState<'marketing' | 'transactional'>('marketing');
  const [campMatchMode, setCampMatchMode] = useState<'union' | 'intersection'>('union');
  const [campInclude, setCampInclude] = useState<string[]>(['marketing_subscribers']);
  const [campExclude, setCampExclude] = useState<string[]>([]);
  const [campCourseFilter, setCampCourseFilter] = useState('');
  const [campManualEmails, setCampManualEmails] = useState('');
  const [campSubjectOverride, setCampSubjectOverride] = useState('');
  const [campScheduleKtm, setCampScheduleKtm] = useState('');
  const [campPreview, setCampPreview] = useState<any>(null);
  const [campOrientCourse, setCampOrientCourse] = useState('');
  const [campOrientBatch, setCampOrientBatch] = useState('');
  const [campOrientDate, setCampOrientDate] = useState('');
  const [campOrientStart, setCampOrientStart] = useState('19:00');
  const [campOrientEnd, setCampOrientEnd] = useState('20:00');
  const [campOrientLink, setCampOrientLink] = useState('');
  const [campOrientInstr, setCampOrientInstr] = useState('');

  // Deliveries state (Item 3: load ONLY after clicking Search or pressing Enter)
  const [jobs, setJobs] = useState<any[]>([]);
  const [jobsTotal, setJobsTotal] = useState(0);
  const [jobsPage, setJobsPage] = useState(1);
  const [deliveriesSearched, setDeliveriesSearched] = useState(false);
  const [deliveriesLoading, setDeliveriesLoading] = useState(false);
  const [resendAuditLogs, setResendAuditLogs] = useState<any[]>([]);
  const [jobStatusFilter, setJobStatusFilter] = useState('');
  const [jobProviderFilter, setJobProviderFilter] = useState('');
  const [jobSearch, setJobSearch] = useState('');
  const [jobDateFrom, setJobDateFrom] = useState('');

  // Phase 2: Sent emails viewer & Overview Sent Emails list (Item 3: Search-only) + Automation template preview
  const [viewingJobId, setViewingJobId] = useState<string | null>(null);
  const [sentRows, setSentRows] = useState<any[]>([]);
  const [sentTotal, setSentTotal] = useState(0);
  const [sentPage, setSentPage] = useState(1);
  const [sentSearched, setSentSearched] = useState(false);
  const [sentLoading, setSentLoading] = useState(false);
  const [sentQ, setSentQ] = useState('');
  const [sentType, setSentType] = useState('');
  const [sentStatus, setSentStatus] = useState('');
  const [sentCourse, setSentCourse] = useState('');
  const [sentBatch, setSentBatch] = useState('');
  const [sentDateFrom, setSentDateFrom] = useState('');
  const [autoPreviewModal, setAutoPreviewModal] = useState<{
    title: string;
    subject: string;
    html: string;
    text: string;
    mode: 'desktop' | 'mobile' | 'text';
  } | null>(null);

  // Phase 3: Unified Review & Edit Composer modal + in-app reschedule & confirm dialogs
  const [composeReviewOpen, setComposeReviewOpen] = useState(false);
  const [rescheduleModal, setRescheduleModal] = useState<{
    id: string;
    name: string;
    dateAd: string;
    time24: string;
  } | null>(null);
  const [confirmRestoreTpl, setConfirmRestoreTpl] = useState(false);
  const [confirmSendAllPilots, setConfirmSendAllPilots] = useState(false);

  // Settings form state
  const [settingsForm, setSettingsForm] = useState<OverviewData['settings'] | null>(null);
  const [allowlistText, setAllowlistText] = useState('infogyanhubofficial@gmail.com');

  const postAction = async (payload: Record<string, unknown>) => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/gh-command/email-management/api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Operation failed');
      return data;
    } catch (e: unknown) {
      setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Request failed' });
      return null;
    } finally {
      setBusy(false);
    }
  };

  const loadSentEmails = useCallback(
    async (pageNum = 1) => {
      setSentLoading(true);
      setSentSearched(true);
      try {
        const params = new URLSearchParams({ view: 'sent_emails', page: String(pageNum), pageSize: '15' });
        if (sentQ.trim()) params.set('q', sentQ.trim());
        if (sentType) params.set('type', sentType);
        if (sentStatus) params.set('status', sentStatus);
        if (sentCourse.trim()) params.set('course', sentCourse.trim());
        if (sentBatch.trim()) params.set('batch', sentBatch.trim());
        if (sentDateFrom) params.set('from', sentDateFrom);
        const res = await fetch(`/gh-command/email-management/api?${params.toString()}`, { cache: 'no-store' });
        const data = await res.json();
        if (res.ok) {
          setSentRows(data.rows || []);
          setSentTotal(data.total ?? 0);
          setSentPage(pageNum);
        }
      } finally {
        setSentLoading(false);
      }
    },
    [sentQ, sentType, sentStatus, sentCourse, sentBatch, sentDateFrom]
  );

  // Deep-link support (e.g. /gh-command/email-management?tab=failed)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const t = new URLSearchParams(window.location.search).get('tab') as TabKey | null;
    if (t && TABS.some((x) => x.key === t)) {
      setTab(t);
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/gh-command/email-management/api?view=overview', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load overview');
      setOverview(data);
      setLiveUnreadFailures(data.metrics?.unreadFailures ?? 0);
      setLiveInboxUnread(data.metrics?.inboxUnread ?? 0);
      setSettingsForm(data.settings);
      setAllowlistText((data.settings?.test_allowlist || []).join(', '));
      // Item 3: Do NOT auto-load sent email rows on page open; wait for Search!
    } catch (e: unknown) {
      setBanner({ type: 'err', text: e instanceof Error ? e.message : 'Failed to load Email Management' });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadContacts = useCallback(
    async (view: 'contacts' | 'suppressed', pageNum = 1) => {
      setContactsLoading(true);
      setContactsSearched(true);
      try {
        const params = new URLSearchParams({ view, page: String(pageNum), pageSize: '25' });
        if (contactSearch.trim()) params.set('q', contactSearch.trim());
        if (view === 'contacts' && contactStatus) params.set('status', contactStatus);
        const res = await fetch(`/gh-command/email-management/api?${params.toString()}`, { cache: 'no-store' });
        const data = await res.json();
        if (res.ok) {
          setContacts(data.rows || []);
          setContactsTotal(data.total ?? 0);
          setContactsPage(pageNum);
        }
      } finally {
        setContactsLoading(false);
      }
    },
    [contactSearch, contactStatus]
  );

  const loadTemplatePreview = useCallback(
    async (slug: string, subj: string, html: string, txt: string) => {
      if (!slug) return;
      setTplPreviewLoading(true);
      try {
        const res = await fetch('/gh-command/email-management/api', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'preview_template',
            slug,
            subject_template: subj,
            html_template: html,
            text_template: txt,
          }),
        });
        const data = await res.json();
        if (res.ok && data.preview) {
          setRenderedPreview(data.preview);
          setTplPreviewStale(false);
        }
      } finally {
        setTplPreviewLoading(false);
      }
    },
    []
  );

  const loadTemplateVersions = useCallback(async (slug: string) => {
    if (!slug) return;
    const res = await fetch(`/gh-command/email-management/api?view=template_versions&slug=${encodeURIComponent(slug)}`);
    const data = await res.json();
    if (res.ok) setTemplateVersions(data.versions || []);
  }, []);

  const loadTemplates = useCallback(async () => {
    const res = await fetch('/gh-command/email-management/api?view=templates', { cache: 'no-store' });
    const data = await res.json();
    if (res.ok) {
      const list = data.templates || [];
      setTemplates(list);
      if (list.length > 0 && !selectedSlug) {
        const first = list[0];
        setSelectedSlug(first.slug);
        setEditSubject(first.subject_template);
        setEditHtml(first.html_template);
        setEditText(first.text_template);
        setTplPreviewStale(false);
        // Render preview ONCE when the Templates editor opens
        void loadTemplatePreview(first.slug, first.subject_template, first.html_template, first.text_template);
        void loadTemplateVersions(first.slug);
      }
    }
  }, [selectedSlug, loadTemplatePreview, loadTemplateVersions]);

  const loadCampaigns = useCallback(
    async (opts?: { pageNum?: number; scheduledOnly?: boolean; forAudiences?: boolean; status?: string; q?: string }) => {
      const pageNum = opts?.pageNum ?? 1;
      const scheduledOnly = Boolean(opts?.scheduledOnly);
      const statusVal = opts?.status ?? campStatusTab;
      const qVal = opts?.q ?? campSearchQ;
      setCampaignsLoading(true);
      if (opts?.forAudiences) setAudiencesSearched(true);
      else if (scheduledOnly) setScheduledSearched(true);
      else setCampaignsSearched(true);
      try {
        const params = new URLSearchParams({ view: 'campaigns', page: String(pageNum), pageSize: '15' });
        if (scheduledOnly) params.set('scheduledOnly', '1');
        else if (statusVal && statusVal !== 'all') params.set('status', statusVal);
        if (qVal.trim()) params.set('q', qVal.trim());
        const res = await fetch(`/gh-command/email-management/api?${params.toString()}`, { cache: 'no-store' });
        const data = await res.json();
        if (res.ok) {
          setCampaigns(data.campaigns || []);
          setSavedAudiences(data.savedAudiences || []);
          setCampPage(data.page ?? pageNum);
          setCampTotal(data.total ?? (data.campaigns || []).length);
          setCampTotalPages(data.totalPages ?? 1);
        }
      } finally {
        setCampaignsLoading(false);
      }
    },
    [campStatusTab, campSearchQ]
  );

  const loadDeliveries = useCallback(
    async (pageNum = 1) => {
      setDeliveriesLoading(true);
      setDeliveriesSearched(true);
      try {
        const params = new URLSearchParams({ view: 'deliveries', page: String(pageNum) });
        if (jobStatusFilter) params.set('status', jobStatusFilter);
        if (jobProviderFilter) params.set('provider', jobProviderFilter);
        if (jobSearch.trim()) params.set('q', jobSearch.trim());
        if (jobDateFrom) params.set('from', jobDateFrom);
        const [res, auditRes] = await Promise.all([
          fetch(`/gh-command/email-management/api?${params.toString()}`, { cache: 'no-store' }),
          fetch('/gh-command/email-management/api?view=resend_audit', { cache: 'no-store' }),
        ]);
        const data = await res.json();
        if (res.ok) {
          setJobs(data.jobs || []);
          setJobsTotal(data.total ?? 0);
          setJobsPage(pageNum);
        }
        if (auditRes.ok) {
          const aData = await auditRes.json();
          setResendAuditLogs(aData.logs || []);
        }
      } finally {
        setDeliveriesLoading(false);
      }
    },
    [jobStatusFilter, jobProviderFilter, jobSearch, jobDateFrom]
  );

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  // Item 3: Only load templates metadata when Templates tab opens — NEVER auto-load contacts, sent emails, campaigns, scheduled, or deliveries!
  useEffect(() => {
    if (tab === 'templates') loadTemplates();
  }, [tab, loadTemplates]);

  const selectTemplate = (slug: string) => {
    setSelectedSlug(slug);
    const t = templates.find((x) => x.slug === slug);
    if (t) {
      setEditSubject(t.subject_template);
      setEditHtml(t.html_template);
      setEditText(t.text_template);
      setTplPreviewStale(false);
      loadTemplatePreview(slug, t.subject_template, t.html_template, t.text_template);
      loadTemplateVersions(slug);
    }
  };

  return (
    <RegistrarShell
      title="Email Management"
      eyebrow="Communications"
      subtitle="Inbox, audiences, campaigns, templates & automated student notifications"
      headerRight={
        <>
          {overview && (
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                overview.settings.global_enabled
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {overview.settings.global_enabled
                ? overview.settings.test_mode
                  ? 'TEST ALLOWLIST'
                  : 'OPERATIONAL'
                : 'PAUSED (KILL SWITCH)'}
            </span>
          )}
          <a
            href="https://mail.google.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
          >
            Gmail Inbox <ExternalLink size={13} />
          </a>
          <button
            type="button"
            onClick={() => loadOverview()}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50"
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Section Tabs */}
        <div className="bg-white rounded-2xl border border-[#DCE5F7] px-3 py-2 flex items-center gap-1 overflow-x-auto shadow-2xs">
          {TABS.map((t) => {
            const failBadge = t.key === 'failed' ? (liveUnreadFailures ?? overview?.metrics.unreadFailures ?? 0) : 0;
            const unreadBadge = t.key === 'inbox' ? (liveInboxUnread ?? overview?.metrics.inboxUnread ?? 0) : 0;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                  tab === t.key
                    ? 'bg-[#1B3B8B] text-white shadow-2xs'
                    : 'text-[#5A6A85] hover:bg-[#F4F7FC] hover:text-[#1B3B8B]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {t.key === 'failed' && failBadge > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-red-600 text-white">
                    {failBadge}
                  </span>
                )}
                {t.key === 'inbox' && unreadBadge > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#F37021] text-white">
                    {unreadBadge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

      <div className="space-y-6">
        {banner && (
          <div
            className={`p-3.5 rounded-xl border text-sm flex items-center gap-2 ${
              banner.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {banner.type === 'ok' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            <span>{banner.text}</span>
          </div>
        )}

        {loading && !overview && <div className="text-sm text-slate-500 py-8">Loading Email Management...</div>}

        {/* INBOX TAB (Phase 6: Gmail IMAP Official Inbox & Threaded Reply) */}
        {tab === 'inbox' && (
          <InboxPanel
            onOpenFailedTab={() => setTab('failed')}
            onUnreadChange={(n) => setLiveInboxUnread(n)}
          />
        )}

        {/* FAILED TAB (Item 4: Every email failure across all pages, automations, sweeps & Gmail sync) */}
        {tab === 'failed' && (
          <FailedEmailsPanel onUnreadCountChange={(c) => setLiveUnreadFailures(c)} />
        )}

        {/* OVERVIEW TAB */}
        {tab === 'overview' && overview && (
          <div className="space-y-6">
            {/* Primary Quick Actions */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setTab('campaigns')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F26B1D] text-white text-xs font-bold hover:bg-[#d95a12]"
              >
                <Send size={14} /> Compose Email
              </button>
              <button
                type="button"
                onClick={() => setTab('audiences')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#12326B] text-white text-xs font-bold hover:bg-[#0C2350]"
              >
                <Plus size={14} /> Create Audience
              </button>
              <button
                type="button"
                onClick={() => setTab('scheduled')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-[#DCE3ED] text-[#12326B] text-xs font-semibold hover:bg-[#EEF4FD]"
              >
                <Clock size={14} /> Scheduled Emails
              </button>
              <button
                type="button"
                onClick={() => setTab('automations')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-[#DCE3ED] text-[#12326B] text-xs font-semibold hover:bg-[#EEF4FD]"
              >
                <Zap size={14} /> Automations ({overview.rules.filter((r) => r.enabled).length} Active)
              </button>
              <button
                type="button"
                onClick={() => setTab('failed')}
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold border ${
                  (liveUnreadFailures ?? overview.metrics.unreadFailures ?? 0) > 0
                    ? 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
                    : 'bg-white border-[#DCE3ED] text-[#12326B] hover:bg-[#EEF4FD]'
                }`}
              >
                <ShieldAlert size={14} />
                <span>Failed</span>
                {(liveUnreadFailures ?? overview.metrics.unreadFailures ?? 0) > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold">
                    {liveUnreadFailures ?? overview.metrics.unreadFailures ?? 0}
                  </span>
                )}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                { label: 'Total Unique Contacts', val: overview.metrics.totalContacts },
                { label: 'Marketing Subscribers', val: overview.metrics.eligibleSubscribers },
                { label: 'Service-Only Contacts', val: overview.metrics.serviceOnlyContacts ?? 0 },
                { label: 'Unsubscribed / Suppressed', val: overview.metrics.unsubscribed + overview.metrics.invalidOrSuppressed },
                { label: 'Sent Today (Accepted)', val: overview.metrics.sentToday ?? 0 },
                { label: 'Delivered Today (Webhook)', val: overview.metrics.deliveredToday ?? 0 },
                { label: 'Delayed (Waiting for Quota)', val: (overview.metrics.delayedQuota ?? 0) + (overview.metrics.delayed ?? 0) },
                { label: 'Unresolved Failed / Uncertain', val: `${overview.metrics.unresolvedFailures ?? overview.metrics.failed} / ${overview.metrics.uncertain ?? 0}` },
              ].map((m) => (
                <div key={m.label} className="bg-white rounded-xl border border-slate-200 p-4">
                  <div className="text-xs text-slate-500">{m.label}</div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">{m.val}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">Provider Quotas (Free Tier Guard)</h2>
                <div className="text-xs space-y-2 text-slate-700">
                  <div className="flex justify-between">
                    <span>Resend Daily — Website Recorded (admin@)</span>
                    <span className="font-semibold">
                      {overview.quotas.resendDayUsed} / {overview.quotas.resendDayCap} (Provider Free: 100/day)
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 pl-2">
                    Allocation: Manual 65/day · Reserved Automation 25/day · Gmail SMTP Buffer 10/day
                  </div>
                  <div className="flex justify-between">
                    <span>Resend Monthly — Website Recorded</span>
                    <span className="font-semibold">
                      {overview.quotas.resendMonthUsed} / {overview.quotas.resendMonthCap} (Provider Free: 3,000/mo)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Brevo Daily — Website Recorded (info@)</span>
                    <span className="font-semibold">
                      {overview.quotas.brevoDayUsed} / {overview.quotas.brevoDayCap} (Provider Free: 300/day, no rollover)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>ImprovMX Incoming Forwarding</span>
                    <span className="font-semibold text-slate-600">Free Plan: 500 incoming/day</span>
                  </div>
                  <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
                    <div>
                      <strong>Next Daily Reset:</strong> 5:45 AM Nepal Time (00:00 UTC) ·{' '}
                      <strong>Pending:</strong> {overview.metrics.queued} ·{' '}
                      <strong>Failed:</strong> {overview.metrics.failed}
                    </div>
                    <div>
                      <strong>Note (Estimated vs Provider-Wide):</strong> Figures reflect website-dispatched emails recorded in Supabase. Manual Gmail replies sent via Resend SMTP also consume Resend&apos;s 100/day provider allowance.
                    </div>
                    {(overview.quotas.resendDayUsed >= overview.quotas.resendDayCap * 0.85 ||
                      overview.quotas.brevoDayUsed >= overview.quotas.brevoDayCap * 0.85) && (
                      <div className="p-2 rounded bg-amber-50 border border-amber-200 text-amber-900 font-semibold">
                        Quota Warning: Daily sending usage is above 85%. Excess campaign emails will automatically queue for the next reset window.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">Operations &amp; Sync</h2>
                <p className="text-xs text-slate-600">
                  Sync existing Supabase operational tables into centralized contacts (creates contact records only, sends zero emails) or run a bounded queue sweep.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const r = await postAction({ action: 'sync_sources' });
                      if (r) {
                        setBanner({ type: 'ok', text: 'Operational sources synced into email_contacts.' });
                        loadOverview();
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
                  >
                    Sync Existing Supabase Sources
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const r = await postAction({ action: 'run_sweep' });
                      if (r) {
                        setBanner({
                          type: 'ok',
                          text: r.result?.skippedGlobalOff
                            ? 'Queue sweep skipped: Global Sending is OFF.'
                            : `Queue sweep processed ${r.result?.processed ?? 0} job(s) (${r.result?.sent ?? 0} sent).`,
                        });
                        loadOverview();
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
                  >
                    Run Queue Sweep
                  </button>
                </div>
              </div>
            </div>

            {/* Phase 2 + Item 3: Overview Sent Emails List (Load ONLY after clicking Search or pressing Enter) */}
            <div className="bg-white rounded-xl border border-[#DCE5F7] overflow-hidden">
              <div className="p-4 border-b border-[#DCE5F7] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#1B3B8B]">
                      Sent Emails{sentSearched ? ` (${sentTotal})` : ''}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Press Search to load sent emails. Click any row to view the exact stored email (desktop, mobile, plain text), delivery status, and linked booking or lead.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={sentLoading}
                    onClick={() => loadSentEmails(1)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1B3B8B] text-white text-xs font-bold hover:opacity-95 disabled:opacity-50"
                  >
                    <Search size={13} /> Search
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 text-xs">
                  <input
                    value={sentQ}
                    onChange={(e) => setSentQ(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && loadSentEmails(1)}
                    placeholder="Search recipient or subject..."
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5"
                  />
                  <select
                    value={sentType}
                    onChange={(e) => setSentType(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5"
                  >
                    <option value="">All types</option>
                    <option value="automated">Automated (A1–A5)</option>
                    <option value="manual">Manual Service</option>
                    <option value="marketing">Marketing</option>
                    <option value="a1_booking_confirmed_due">A1 · Booking Confirmed</option>
                    <option value="a2_fully_enrolled">A2 · Fully Enrolled</option>
                    <option value="m1_orientation_reminder">Orientation</option>
                    <option value="m2_payment_reminder">Payment Reminder</option>
                  </select>
                  <select
                    value={sentStatus}
                    onChange={(e) => setSentStatus(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5"
                  >
                    <option value="">All statuses</option>
                    <option value="delivered">Delivered</option>
                    <option value="sent">Sent (Accepted)</option>
                    <option value="queued">Queued / Delayed</option>
                    <option value="failed">Failed</option>
                    <option value="dead_letter">Dead Letter</option>
                    <option value="suppressed">Suppressed</option>
                    <option value="uncertain">Uncertain</option>
                  </select>
                  <input
                    value={sentCourse}
                    onChange={(e) => setSentCourse(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && loadSentEmails(1)}
                    placeholder="Filter course..."
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5"
                  />
                  <input
                    value={sentBatch}
                    onChange={(e) => setSentBatch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && loadSentEmails(1)}
                    placeholder="Filter batch..."
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5"
                  />
                  <NepaliDatePicker
                    value={sentDateFrom}
                    onChange={setSentDateFrom}
                    placeholder="From date (BS)"
                  />
                </div>
              </div>

              {!sentSearched ? (
                <div className="px-4 py-10 text-center space-y-1.5 text-xs text-slate-500">
                  <Search size={22} className="mx-auto text-slate-300" />
                  <div className="font-bold text-sm text-[#1B3B8B]">Search to see results</div>
                  <div>Enter filters or click <strong>Search</strong> (or press <strong>Enter</strong>) to load sent emails.</div>
                </div>
              ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#F4F7FC] text-slate-600 border-b border-[#DCE5F7]">
                    <tr>
                      <th className="px-4 py-2.5">Recipient</th>
                      <th className="px-4 py-2.5">Subject</th>
                      <th className="px-4 py-2.5">Type / Course</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Date &amp; Time (BS)</th>
                      <th className="px-4 py-2.5 text-right">Preview</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sentRows.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => setViewingJobId(row.id)}
                        className="hover:bg-[#F4F7FC] cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-slate-900">{row.recipient_name || 'Student'}</div>
                          <div className="font-mono text-[11px] text-slate-500">{row.recipient_email}</div>
                        </td>
                        <td className="px-4 py-2.5 max-w-xs truncate font-medium text-slate-800">
                          {row.subject || '(No subject)'}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="text-slate-700 font-medium">{row.rule_key || row.template_slug}</div>
                          {(row.course_name || row.batch_name) && (
                            <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                              {[row.course_name, row.batch_name].filter(Boolean).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize border ${
                              row.status === 'delivered'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : row.status === 'sent'
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : row.status === 'failed' || row.status === 'dead_letter'
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">
                          {formatBsDateTime(row.sent_at || row.scheduled_at || row.created_at, { fallback: '—' })}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setViewingJobId(row.id);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DCE5F7] bg-white text-[#1B3B8B] font-semibold hover:bg-[#F4F7FC]"
                          >
                            <Eye size={12} /> View
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!sentLoading && sentRows.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          No emails match the selected filters.
                        </td>
                      </tr>
                    )}
                    {sentLoading && (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                          Loading sent emails...
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              )}

              {sentSearched && sentTotal > 15 && (
                <div className="px-4 py-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Page {sentPage} of {Math.max(1, Math.ceil(sentTotal / 15))} ({sentTotal} total)
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={sentPage <= 1 || sentLoading}
                      onClick={() => loadSentEmails(sentPage - 1)}
                      className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={sentPage * 15 >= sentTotal || sentLoading}
                      onClick={() => loadSentEmails(sentPage + 1)}
                      className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* CONTACTS / SUPPRESSED TABS */}
        {(tab === 'contacts' || tab === 'suppressed') && (
          <div className="space-y-5">
            {tab === 'contacts' && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                <h2 className="text-sm font-bold text-slate-900">Import Contacts (CSV / Pasted List)</h2>
                <p className="text-xs text-slate-600">
                  Upload a CSV file or paste one email per line (optionally <code>email, Name</code> or <code>Name &lt;email&gt;</code>). Imports never reverse existing unsubscribes.
                </p>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 cursor-pointer font-medium text-slate-700">
                    Upload CSV / TXT
                    <input
                      type="file"
                      accept=".csv,.txt,text/csv,text/plain"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const text = await file.text();
                        const lines = text.split(/\r?\n/).filter((l) => l.trim() && !/^email[,;\t]/i.test(l.trim()));
                        setPastedImport(lines.join('\n'));
                        setImportSource(file.name.replace(/\.[^.]+$/, '').slice(0, 50) || 'csv_upload');
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <span className="text-slate-500">Supports CSV columns: email, name</span>
                </div>
                <textarea
                  rows={4}
                  value={pastedImport}
                  onChange={(e) => setPastedImport(e.target.value)}
                  placeholder="student@example.org, Student Name"
                  className="w-full rounded-lg border border-slate-300 p-2.5 text-xs font-mono"
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <input
                    value={importSource}
                    onChange={(e) => setImportSource(e.target.value)}
                    placeholder="Source label (e.g. seminar_2026)"
                    className="rounded-lg border border-slate-300 px-3 py-2"
                  />
                  <input
                    value={importCourse}
                    onChange={(e) => setImportCourse(e.target.value)}
                    placeholder="Course interest (optional)"
                    className="rounded-lg border border-slate-300 px-3 py-2"
                  />
                  <label className="inline-flex items-center gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={importConsent}
                      onChange={(e) => setImportConsent(e.target.checked)}
                    />
                    Verified explicit marketing consent
                  </label>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy || !pastedImport.trim()}
                    onClick={async () => {
                      const r = await postAction({ action: 'preview_import', pastedText: pastedImport });
                      if (r) setImportPreview(r.preview);
                    }}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
                  >
                    Preview Import
                  </button>
                  <button
                    type="button"
                    disabled={busy || !pastedImport.trim()}
                    onClick={async () => {
                      const r = await postAction({
                        action: 'execute_import',
                        pastedText: pastedImport,
                        sourceLabel: importSource,
                        courseRef: importCourse,
                        explicitMarketingConsent: importConsent,
                      });
                      if (r) {
                        setBanner({
                          type: 'ok',
                          text: `Imported ${r.result.imported} contacts (skipped ${r.result.skippedInvalid} invalid, ${r.result.skippedPlaceholder} placeholder).`,
                        });
                        setPastedImport('');
                        setImportPreview(null);
                        loadContacts('contacts');
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
                  >
                    Confirm &amp; Import
                  </button>
                </div>
                {importPreview && (
                  <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>Valid Unique: <strong>{importPreview.validUnique}</strong></div>
                    <div>New: <strong>{importPreview.newContacts}</strong></div>
                    <div>Duplicates: <strong>{importPreview.duplicateInBatch}</strong></div>
                    <div>Invalid/Placeholder: <strong>{importPreview.invalidCount + importPreview.placeholderCount}</strong></div>
                    <div>Unsubscribed Preserved: <strong>{importPreview.existingUnsubscribedPreserved}</strong></div>
                  </div>
                )}
              </div>
            )}

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={contactSearch}
                    onChange={(e) => setContactSearch(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && loadContacts(tab === 'suppressed' ? 'suppressed' : 'contacts', 1)}
                    placeholder="Search email or name..."
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  {tab === 'contacts' && (
                    <select
                      value={contactStatus}
                      onChange={(e) => setContactStatus(e.target.value)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    >
                      <option value="">All marketing statuses</option>
                      <option value="subscribed">Subscribed</option>
                      <option value="unknown">No marketing consent</option>
                      <option value="unsubscribed">Unsubscribed</option>
                    </select>
                  )}
                  <button
                    type="button"
                    disabled={contactsLoading}
                    onClick={() => loadContacts(tab === 'suppressed' ? 'suppressed' : 'contacts', 1)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1B3B8B] text-white text-xs font-bold hover:opacity-95 disabled:opacity-50"
                  >
                    <Search size={13} /> Search
                  </button>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-500">
                  <span>{contactsSearched ? `Matched: ${contactsTotal}` : `Total Contacts: ${overview?.metrics.totalContacts ?? 0}`}</span>
                  <a
                    href="/gh-command/email-management/api?view=export_contacts"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
                  >
                    <Download size={13} /> Export Safe CSV
                  </a>
                </div>
              </div>
              {!contactsSearched ? (
                <div className="px-4 py-10 text-center space-y-1.5 text-xs text-slate-500">
                  <Search size={22} className="mx-auto text-slate-300" />
                  <div className="font-bold text-sm text-[#1B3B8B]">Search to see results</div>
                  <div>Enter a name, email, or status filter, then click <strong>Search</strong> or press <strong>Enter</strong>.</div>
                </div>
              ) : (
              <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5">Email</th>
                      <th className="px-4 py-2.5">Name</th>
                      <th className="px-4 py-2.5">Marketing</th>
                      <th className="px-4 py-2.5">Validity / Block</th>
                      <th className="px-4 py-2.5">Sources</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {contacts.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 font-mono">{c.email_normalized}</td>
                        <td className="px-4 py-2.5">{c.display_name || '—'}</td>
                        <td className="px-4 py-2.5 capitalize">{c.marketing_status}</td>
                        <td className="px-4 py-2.5">
                          {c.global_suppressed ? `Suppressed (${c.suppression_reason || 'blocked'})` : c.validity_status}
                        </td>
                        <td className="px-4 py-2.5">{(c.email_contact_sources || []).length}</td>
                        <td className="px-4 py-2.5 text-right space-x-1">
                          {c.marketing_status !== 'unsubscribed' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                await postAction({ action: 'update_contact_status', contactId: c.id, mode: 'unsubscribe' });
                                loadContacts(tab === 'suppressed' ? 'suppressed' : 'contacts', contactsPage);
                              }}
                              className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-100"
                            >
                              Unsubscribe
                            </button>
                          )}
                          {!c.global_suppressed && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                await postAction({ action: 'update_contact_status', contactId: c.id, mode: 'suppress' });
                                loadContacts(tab === 'suppressed' ? 'suppressed' : 'contacts', contactsPage);
                              }}
                              className="px-2 py-1 rounded border border-red-200 text-red-700 hover:bg-red-50"
                            >
                              Suppress
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {contacts.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                          {contactsLoading ? 'Searching contacts...' : 'No contacts match your search.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {contactsTotal > 25 && (
                <div className="px-4 py-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Page {contactsPage} of {Math.max(1, Math.ceil(contactsTotal / 25))} ({contactsTotal} total)
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={contactsPage <= 1 || contactsLoading}
                      onClick={() => loadContacts(tab === 'suppressed' ? 'suppressed' : 'contacts', contactsPage - 1)}
                      className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={contactsPage * 25 >= contactsTotal || contactsLoading}
                      onClick={() => loadContacts(tab === 'suppressed' ? 'suppressed' : 'contacts', contactsPage + 1)}
                      className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
              </>
              )}
            </div>
          </div>
        )}

        {/* TEMPLATES TAB */}
        {tab === 'templates' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1">
              <h2 className="text-sm font-bold text-slate-900 mb-2">Templates</h2>
              {templates.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => selectTemplate(t.slug)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs ${
                    selectedSlug === t.slug ? 'bg-blue-50 text-blue-700 font-semibold' : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div>{t.name}</div>
                  <div className="text-[11px] text-slate-500">
                    v{t.version} · {t.sender_type}
                  </div>
                </button>
              ))}
            </div>

            <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900">Edit &amp; Test Template ({selectedSlug})</h2>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Subject</label>
                  <input
                    value={editSubject}
                    onChange={(e) => { setEditSubject(e.target.value); setTplPreviewStale(true); }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">HTML Body (sanitized on render)</label>
                  <textarea
                    rows={7}
                    value={editHtml}
                    onChange={(e) => { setEditHtml(e.target.value); setTplPreviewStale(true); }}
                    className="w-full rounded-lg border border-slate-300 p-2.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Plain Text Fallback</label>
                  <textarea
                    rows={4}
                    value={editText}
                    onChange={(e) => { setEditText(e.target.value); setTplPreviewStale(true); }}
                    className="w-full rounded-lg border border-slate-300 p-2.5 font-mono"
                  />
                </div>
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <label className="font-medium text-slate-700">Branded Email Preview</label>
                      <button
                        type="button"
                        disabled={tplPreviewLoading || !selectedSlug}
                        onClick={() => loadTemplatePreview(selectedSlug, editSubject, editHtml, editText)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-50 ${
                          tplPreviewStale
                            ? 'bg-[#F37021] text-white hover:bg-[#d95a12]'
                            : 'bg-[#1B3B8B] text-white hover:bg-[#142B6F]'
                        }`}
                      >
                        <RefreshCw size={11} className={tplPreviewLoading ? 'animate-spin' : ''} />
                        {tplPreviewLoading ? 'Refreshing...' : 'Refresh Preview'}
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewMode('desktop')}
                        className={`px-2.5 py-1 rounded border text-[11px] font-medium ${previewMode === 'desktop' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'}`}
                      >
                        Desktop (620px)
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewMode('mobile')}
                        className={`px-2.5 py-1 rounded border text-[11px] font-medium ${previewMode === 'mobile' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'}`}
                      >
                        Mobile (375px)
                      </button>
                    </div>
                  </div>
                  {tplPreviewStale && (
                    <div className="mb-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-xs flex items-center gap-1.5 font-semibold">
                      <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                      Preview is out of date, click Refresh (Save &amp; Send Test stay locked until refreshed)
                    </div>
                  )}
                  {renderedPreview && (
                    <div className="mb-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] space-y-1">
                      <div><strong>Subject:</strong> {renderedPreview.subject}</div>
                      <div className="text-slate-600"><strong>Preheader:</strong> {renderedPreview.preheader}</div>
                      {renderedPreview.missingPlaceholders.length > 0 && (
                        <div className="text-amber-700 font-semibold">
                          Missing sample placeholders: {renderedPreview.missingPlaceholders.join(', ')}
                        </div>
                      )}
                      {renderedPreview.brokenLinks.length > 0 && (
                        <div className="text-red-700 font-semibold">
                          Broken / non-HTTPS links detected: {renderedPreview.brokenLinks.join(', ')}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="flex justify-center bg-slate-100 rounded-xl p-3 border border-slate-200 overflow-x-auto">
                    <iframe
                      title="Template Preview"
                      sandbox=""
                      srcDoc={renderedPreview?.html || editHtml}
                      style={{ width: previewMode === 'mobile' ? 375 : 640, height: 520 }}
                      className="rounded-lg border border-slate-300 bg-white shadow-sm"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    disabled={busy || !selectedSlug || tplPreviewStale}
                    title={tplPreviewStale ? 'Click Refresh Preview before saving' : undefined}
                    onClick={async () => {
                      const r = await postAction({
                        action: 'save_template',
                        slug: selectedSlug,
                        subject_template: editSubject,
                        html_template: editHtml,
                        text_template: editText,
                      });
                      if (r) {
                        setBanner({ type: 'ok', text: `Saved ${selectedSlug} v${r.template.version}.` });
                        loadTemplates();
                        loadTemplateVersions(selectedSlug);
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-slate-900 text-white font-medium hover:bg-slate-800 disabled:opacity-50"
                  >
                    Save New Version
                  </button>
                  {confirmRestoreTpl ? (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs">
                      <span>Restore default for {selectedSlug}?</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setConfirmRestoreTpl(false);
                          const r = await postAction({ action: 'restore_default_template', slug: selectedSlug });
                          if (r?.template) {
                            setEditSubject(r.template.subject_template);
                            setEditHtml(r.template.html_template);
                            setEditText(r.template.text_template);
                            setBanner({ type: 'ok', text: `Restored ${selectedSlug} to default (v${r.template.version}).` });
                            loadTemplates();
                            loadTemplatePreview(selectedSlug, r.template.subject_template, r.template.html_template, r.template.text_template);
                            loadTemplateVersions(selectedSlug);
                          }
                        }}
                        className="px-2 py-0.5 rounded bg-[#1B3B8B] text-white font-semibold"
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRestoreTpl(false)}
                        className="px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy || !selectedSlug}
                      onClick={() => setConfirmRestoreTpl(true)}
                      className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 font-medium hover:bg-slate-50 disabled:opacity-50"
                    >
                      Restore Default
                    </button>
                  )}

                  <input
                    value={testRecipient}
                    onChange={(e) => setTestRecipient(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2"
                    placeholder="Allowlisted test inbox"
                  />
                  <button
                    type="button"
                    disabled={busy || !selectedSlug || tplPreviewStale}
                    title={tplPreviewStale ? 'Click Refresh Preview before sending a test email' : undefined}
                    onClick={async () => {
                      const r = await postAction({
                        action: 'send_test',
                        templateSlug: selectedSlug,
                        recipientEmail: testRecipient,
                        overrideSubject: editSubject,
                        overrideHtml: editHtml,
                        overrideText: editText,
                      });
                      if (r) {
                        setBanner({
                          type: r.ok ? 'ok' : 'err',
                          text: r.ok
                            ? `Test sent via ${r.result.provider} (ID: ${r.result.providerMessageId})`
                            : `Test failed: ${r.result?.error}`,
                        });
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700 disabled:opacity-50"
                  >
                    Send Test Email
                  </button>
                  {confirmSendAllPilots ? (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-orange-50 border border-orange-300 text-orange-900 text-xs">
                      <span>Send all 12 pilots to {testRecipient}?</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setConfirmSendAllPilots(false);
                          const r = await postAction({ action: 'send_all_test_templates', recipientEmail: testRecipient });
                          if (r?.results) {
                            const okCount = r.results.filter((x: any) => x.outcome === 'accepted').length;
                            setBanner({ type: okCount === r.results.length ? 'ok' : 'err', text: `Sent ${okCount}/${r.results.length} pilot templates to ${testRecipient}.` });
                          }
                        }}
                        className="px-2 py-0.5 rounded bg-[#F37021] text-white font-semibold"
                      >
                        Yes, Send
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmSendAllPilots(false)}
                        className="px-2 py-0.5 rounded border border-slate-300 bg-white text-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmSendAllPilots(true)}
                      className="px-3.5 py-2 rounded-lg bg-orange-600 text-white font-medium hover:bg-orange-700 disabled:opacity-50"
                    >
                      Send All 12 Test Templates
                    </button>
                  )}
                </div>
                {templateVersions.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                    <strong>Version history:</strong>{' '}
                    {templateVersions.map((v) => `v${v.version}${v.is_active ? ' (active)' : ''}`).join(' · ')}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* AUTOMATIONS TAB */}
        {tab === 'automations' && overview && (
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
            {overview.rules.map((rule) => {
              const tel = rule.telemetry;
              return (
                <div key={rule.rule_key} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="text-sm font-bold text-[#0D2350]">{normalizeMojibake(rule.name)}</div>
                      <div className="text-xs text-slate-600 mt-0.5">{normalizeMojibake(rule.description)}</div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        Template: <span className="font-mono">{rule.template_slug}</span> · Sender: {rule.sender_type}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const r = await postAction({ action: 'toggle_rule', ruleKey: rule.rule_key, enabled: !rule.enabled });
                        if (r) {
                          setBanner({
                            type: 'ok',
                            text: `${rule.rule_key} ${!rule.enabled ? 'enabled' : 'disabled'}.`,
                          });
                          loadOverview();
                        }
                      }}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border ${
                        rule.enabled
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                          : 'bg-slate-100 border-slate-300 text-slate-700'
                      }`}
                    >
                      {rule.enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {/* Automation Monitoring Telemetry */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 pt-2 border-t border-slate-100 text-[11px]">
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="text-slate-400">Last Execution</div>
                      <div className="font-semibold text-slate-800 mt-0.5">
                        {formatBsDateTime(rule.last_triggered_at, { fallback: 'Never' })}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                      <div className="text-slate-400">Last Successful Send</div>
                      <div className="font-semibold text-emerald-700 mt-0.5">
                        {formatBsDateTime(tel?.lastSuccessAt, { fallback: 'None yet' })}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-emerald-50/60 border border-emerald-100">
                      <div className="text-emerald-700">Successful</div>
                      <div className="font-bold text-emerald-900 text-sm">{tel?.sent ?? 0}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-blue-50/60 border border-blue-100">
                      <div className="text-blue-700">Pending / Retrying</div>
                      <div className="font-bold text-blue-900 text-sm">
                        {tel?.pending ?? 0} / {tel?.retrying ?? 0}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-amber-50/60 border border-amber-100">
                      <div className="text-amber-700">Skipped / Suppressed</div>
                      <div className="font-bold text-amber-900 text-sm">{tel?.skippedDuplicates ?? 0}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-red-50/60 border border-red-100">
                      <div className="text-red-700">Failed</div>
                      <div className="font-bold text-red-900 text-sm">{tel?.failed ?? 0}</div>
                    </div>
                  </div>
                  {tel?.lastFailureReason && (
                    <div className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                      <strong>Latest failure reason:</strong> {tel.lastFailureReason}
                    </div>
                  )}

                  {/* Phase 2: Automation Email Preview + Clickable Recent Sends */}
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await postAction({ action: 'preview_template', slug: rule.template_slug });
                        if (r?.preview) {
                          setAutoPreviewModal({
                            title: `${normalizeMojibake(rule.name)} — Template Preview`,
                            subject: r.preview.subject,
                            html: r.preview.html,
                            text: r.preview.text,
                            mode: 'desktop',
                          });
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE5F7] bg-[#F4F7FC] text-[#1B3B8B] text-xs font-semibold hover:bg-blue-50"
                    >
                      <Eye size={13} /> Preview Automation Email
                    </button>
                    <span className="text-[11px] text-slate-500">
                      Recent sends: {rule.recentSends?.length ?? 0}
                    </span>
                  </div>

                  {rule.recentSends && rule.recentSends.length > 0 && (
                    <div className="rounded-lg border border-[#DCE5F7] bg-[#F4F7FC]/60 divide-y divide-slate-200/70">
                      {rule.recentSends.map((rs) => (
                        <button
                          key={rs.id}
                          type="button"
                          onClick={() => setViewingJobId(rs.id)}
                          className="w-full px-3 py-2 text-left flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-white transition-colors"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900">{rs.recipient_name || rs.recipient_email}</span>{' '}
                            <span className="text-slate-500 font-mono text-[11px]">({rs.recipient_email})</span>
                            <div className="text-[11px] text-slate-600 truncate max-w-md">{rs.subject}</div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize bg-white border border-slate-200 text-slate-700">
                              {rs.status}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {formatBsDateTime(rs.sent_at || rs.created_at, { fallback: '—' })}
                            </span>
                            <span className="text-[#1B3B8B] font-semibold inline-flex items-center gap-0.5">
                              <Eye size={11} /> View
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* AUDIENCES TAB (4-Step Guided Wizard) */}
        {tab === 'audiences' && (
          <div className="space-y-6">
            <AudienceWizard
              onSaved={() => {
                setBanner({ type: 'ok', text: 'Reusable audience saved.' });
                loadCampaigns();
              }}
            />

            <div className="bg-white rounded-2xl border border-[#DCE3ED] overflow-hidden">
              <div className="p-4 border-b border-[#DCE3ED] flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold text-[#12326B]">Saved Reusable Audiences</div>
                <button
                  type="button"
                  disabled={campaignsLoading}
                  onClick={() => loadCampaigns({ forAudiences: true })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1B3B8B] text-white text-xs font-bold hover:opacity-95 disabled:opacity-50"
                >
                  <Search size={13} /> Search Saved Audiences
                </button>
              </div>
              {!audiencesSearched ? (
                <div className="p-8 text-center text-xs text-[#5B6472] space-y-1">
                  <div className="font-bold text-sm text-[#1B3B8B]">Search to see results</div>
                  <div>Click <strong>Search Saved Audiences</strong> to load your saved reusable groups.</div>
                </div>
              ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {savedAudiences.map((a) => (
                  <div key={a.id} className="p-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-[#111827] flex items-center gap-2">
                        <span>{a.name}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#EEF4FD] text-[#12326B] uppercase">
                          {a.filters?.audienceType || 'dynamic'}
                        </span>
                      </div>
                      <div className="text-[#5B6472] mt-0.5">
                        {a.filters?.description ? `${a.filters.description} · ` : ''}
                        Purpose: {a.sender_type} · Last verified count: <strong>{a.total_recipients}</strong> eligible
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCampPurpose(a.sender_type === 'transactional' ? 'transactional' : 'marketing');
                          setCampMatchMode(a.filters?.matchMode === 'intersection' ? 'intersection' : 'union');
                          setCampInclude((a.filters?.includeScopes || []).filter((s: any) => s.type !== 'course').map((s: any) => s.type));
                          setCampExclude((a.filters?.excludeScopes || []).map((s: any) => s.type));
                          const cf = (a.filters?.includeScopes || []).find((s: any) => s.type === 'course')?.value || '';
                          setCampCourseFilter(cf);
                          setTab('campaigns');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#EEF4FD] border border-[#C2CEE0] text-[#12326B] font-semibold"
                      >
                        Use in Compose
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await postAction({ action: 'delete_audience', audienceId: a.id });
                          loadCampaigns({ forAudiences: true });
                        }}
                        className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
                {savedAudiences.length === 0 && (
                  <div className="p-6 text-center text-[#5B6472]">No saved audiences yet. Use the 4-step wizard above to create one.</div>
                )}
              </div>
              )}
            </div>
          </div>
        )}

        {/* CAMPAIGNS TAB */}
        {tab === 'campaigns' && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Compose Email &amp; Campaign Manager</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Campaign / Draft Name</label>
                <input
                  value={campName}
                  onChange={(e) => setCampName(e.target.value)}
                  placeholder="e.g. Poush Civil Engineering Batch Announcement"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Template</label>
                <select
                  value={campSlug}
                  onChange={(e) => {
                    const s = e.target.value;
                    setCampSlug(s);
                    setCampPurpose(s.startsWith('m1_') || s.startsWith('m2_') || s.startsWith('m5_') ? 'transactional' : 'marketing');
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  <option value="m1_orientation_reminder">M1 · Orientation Day Reminder (Service)</option>
                  <option value="m3_online_marketing">M3 · Online Course Marketing (Brevo)</option>
                  <option value="m4_physical_marketing">M4 · Physical Course Marketing (Brevo)</option>
                  <option value="m5_schedule_notice">M5 · Cancellation / Reschedule Notice (Service)</option>
                  <option value="m6_course_feedback">M6 · Course Feedback Request</option>
                  <option value="m7_general_announcement">M7 · General Announcement</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Subject Override (optional)</label>
                <input
                  value={campSubjectOverride}
                  onChange={(e) => setCampSubjectOverride(e.target.value)}
                  placeholder="Leave blank to use template default subject"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Match Mode</label>
                <select
                  value={campMatchMode}
                  onChange={(e) => setCampMatchMode(e.target.value as 'union' | 'intersection')}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  <option value="union">Union (OR)</option>
                  <option value="intersection">Intersection (AND)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Course Interest Filter (optional)</label>
                <input
                  value={campCourseFilter}
                  onChange={(e) => setCampCourseFilter(e.target.value)}
                  placeholder="e.g. Civil, Revit, GIS"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Schedule in Nepali Date &amp; Time (leave date blank for Send Now)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <NepaliDatePicker
                    value={campScheduleKtm ? campScheduleKtm.slice(0, 10) : ''}
                    onChange={(ad) =>
                      setCampScheduleKtm(ad ? `${ad}T${campScheduleKtm.slice(11, 16) || '20:00'}` : '')
                    }
                    placeholder="Select Nepali date (BS)"
                    className="flex-1 min-w-[180px]"
                  />
                  {campScheduleKtm && (
                    <Time12hPicker
                      value={campScheduleKtm.slice(11, 16) || '20:00'}
                      onChange={(hhmm) => setCampScheduleKtm(`${campScheduleKtm.slice(0, 10)}T${hhmm}`)}
                    />
                  )}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">Additional Manual Recipients (comma-separated, optional)</label>
                <input
                  value={campManualEmails}
                  onChange={(e) => setCampManualEmails(e.target.value)}
                  placeholder="email1@domain.com, email2@domain.com"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                />
              </div>

              {campSlug === 'm1_orientation_reminder' && (
                <div className="sm:col-span-2 p-4 rounded-xl bg-blue-50/60 border border-blue-200 space-y-3">
                  <div className="font-bold text-[#0D2350]">
                    Orientation Event &amp; Google Calendar Settings
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Course Name</label>
                      <input
                        value={campOrientCourse}
                        onChange={(e) => setCampOrientCourse(e.target.value)}
                        placeholder={campCourseFilter || 'e.g. Civil Engineering License Preparation'}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Batch Label</label>
                      <input
                        value={campOrientBatch}
                        onChange={(e) => setCampOrientBatch(e.target.value)}
                        placeholder="e.g. Batch 12"
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Orientation Date (Nepali BS)</label>
                      <NepaliDatePicker
                        value={campOrientDate}
                        onChange={setCampOrientDate}
                        placeholder="Select Nepali date"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">Start Time</label>
                        <Time12hPicker value={campOrientStart} onChange={setCampOrientStart} className="w-full" />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">End Time</label>
                        <Time12hPicker value={campOrientEnd} onChange={setCampOrientEnd} className="w-full" />
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-medium text-slate-700 mb-1">Google Meet / Orientation Joining Link</label>
                      <input
                        value={campOrientLink}
                        onChange={(e) => setCampOrientLink(e.target.value)}
                        placeholder="https://meet.google.com/xxx-xxxx-xxx"
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-medium text-slate-700 mb-1">Additional Instructions</label>
                      <textarea
                        rows={2}
                        value={campOrientInstr}
                        onChange={(e) => setCampOrientInstr(e.target.value)}
                        placeholder="Optional joining instructions..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const inc = campInclude.map((t) => ({ type: t }));
                  if (campCourseFilter.trim()) inc.push({ type: 'course', value: campCourseFilter.trim() } as any);
                  const r = await postAction({
                    action: 'preview_campaign',
                    purpose: campPurpose,
                    matchMode: campMatchMode,
                    includeScopes: inc,
                    excludeScopes: campExclude.map((t) => ({ type: t })),
                    manualEmails: campManualEmails.split(',').map((s) => s.trim()).filter(Boolean),
                  });
                  if (r) setCampPreview(r);
                }}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-50"
              >
                Preview Recipients &amp; Exclusions
              </button>
              <button
                type="button"
                disabled={busy || !campName.trim()}
                onClick={async () => {
                  const inc = campInclude.map((t) => ({ type: t }));
                  if (campCourseFilter.trim()) inc.push({ type: 'course', value: campCourseFilter.trim() } as any);
                  const r = await postAction({
                    action: 'save_draft',
                    name: campName,
                    templateSlug: campSlug,
                    purpose: campPurpose,
                    matchMode: campMatchMode,
                    includeScopes: inc,
                    excludeScopes: campExclude.map((t) => ({ type: t })),
                    subjectOverride: campSubjectOverride || undefined,
                    courseFilter: campCourseFilter,
                    manualEmails: campManualEmails.split(',').map((s) => s.trim()).filter(Boolean),
                  });
                  if (r) {
                    setBanner({ type: 'ok', text: `Saved draft "${campName}".` });
                    loadCampaigns();
                  }
                }}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-50 text-xs font-medium hover:bg-slate-100 disabled:opacity-50"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setComposeReviewOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F37021] text-white text-xs font-bold hover:bg-[#d95a12] disabled:opacity-50"
              >
                <Send size={13} /> Review Recipients &amp; Edit Email Before Sending
              </button>
            </div>

            {campPreview && (
              <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                <div>
                  Eligible Recipients: <strong>{campPreview.eligible}</strong> · Excluded:{' '}
                  <strong>{campPreview.excludedTotal}</strong>
                </div>
                <div className="text-slate-600">
                  Exclusions — No Marketing Consent: {campPreview.exclusions.no_marketing_consent}, Suppressed:{' '}
                  {campPreview.exclusions.suppressed}, Invalid: {campPreview.exclusions.invalid}, Course Mismatch:{' '}
                  {campPreview.exclusions.course_mismatch}
                </div>
              </div>
            )}
          </div>
        )}

        {/* SCHEDULED / CAMPAIGNS LIST (Item 3: Search-only with server pagination) */}
        {(tab === 'scheduled' || tab === 'campaigns') && (
          <div className="bg-white rounded-2xl border border-[#DCE3ED] overflow-hidden">
            <div className="p-4 border-b border-[#DCE3ED] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold text-[#12326B]">
                  {tab === 'scheduled' ? 'Upcoming Scheduled Emails (Nepal Time)' : 'Campaigns & Drafts'}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    value={campSearchQ}
                    onChange={(e) => setCampSearchQ(e.target.value)}
                    onKeyDown={(e) =>
                      e.key === 'Enter' &&
                      loadCampaigns({ pageNum: 1, scheduledOnly: tab === 'scheduled', status: campStatusTab, q: campSearchQ })
                    }
                    placeholder="Search campaign or template..."
                    className="rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                  {tab === 'campaigns' && (
                    <select
                      value={campStatusTab}
                      onChange={(e) => setCampStatusTab(e.target.value)}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5"
                    >
                      <option value="all">All statuses</option>
                      <option value="draft">Drafts</option>
                      <option value="scheduled">Scheduled</option>
                      <option value="sending">In Progress</option>
                      <option value="completed">Completed</option>
                      <option value="paused">Paused</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  )}
                  <button
                    type="button"
                    disabled={campaignsLoading}
                    onClick={() =>
                      loadCampaigns({ pageNum: 1, scheduledOnly: tab === 'scheduled', status: campStatusTab, q: campSearchQ })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1B3B8B] text-white font-bold hover:opacity-95 disabled:opacity-50"
                  >
                    <Search size={13} /> Search
                  </button>
                </div>
              </div>
            </div>
            {!(tab === 'scheduled' ? scheduledSearched : campaignsSearched) ? (
              <div className="px-4 py-10 text-center space-y-1.5 text-xs text-slate-500">
                <Search size={22} className="mx-auto text-slate-300" />
                <div className="font-bold text-sm text-[#1B3B8B]">Search to see results</div>
                <div>
                  Enter a name or filter, then click <strong>Search</strong> or press <strong>Enter</strong> to load{' '}
                  {tab === 'scheduled' ? 'scheduled emails' : 'campaigns'}.
                </div>
              </div>
            ) : (
            <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F7F9FC] text-[#5B6472] border-b border-[#DCE3ED]">
                  <tr>
                    <th className="px-4 py-2.5">Name</th>
                    <th className="px-4 py-2.5">Template</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Recipients / Progress</th>
                    <th className="px-4 py-2.5">Scheduled (NPT)</th>
                    <th className="px-4 py-2.5 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {campaigns.map((c) => (
                      <tr key={c.id}>
                        <td className="px-4 py-2.5 font-medium">{c.name}</td>
                        <td className="px-4 py-2.5">{c.template_slug}</td>
                        <td className="px-4 py-2.5 capitalize">{c.status}</td>
                        <td className="px-4 py-2.5">
                          {c.total_recipients} / {c.excluded_count}
                          {c.progress && (
                            <div className="text-[11px] text-slate-500">
                              Q:{c.progress.queued} · S:{c.progress.sent} · D:{c.progress.delivered} · F:{c.progress.failed}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          {c.scheduled_for || c.scheduled_at
                            ? formatBsDateTime(c.scheduled_for || c.scheduled_at)
                            : 'Immediate'}
                        </td>
                        <td className="px-4 py-2.5 text-right space-x-1">
                          {['scheduled', 'paused', 'draft'].includes(c.status) && (
                            <button
                              type="button"
                              onClick={() => {
                                const t = todayBsParts();
                                setRescheduleModal({
                                  id: c.id,
                                  name: c.name,
                                  dateAd: bsPartsToAdIsoDate(t.year, t.month, t.day) || '',
                                  time24: '20:00',
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-blue-200 text-blue-700"
                            >
                              <Clock size={12} /> Reschedule
                            </button>
                          )}
                          {c.status === 'sending' || c.status === 'scheduled' ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await postAction({ action: 'campaign_control', campaignId: c.id, control: 'pause' });
                                loadCampaigns({ pageNum: campPage, scheduledOnly: tab === 'scheduled' });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300"
                            >
                              <Pause size={12} /> Pause
                            </button>
                          ) : null}
                          {c.status === 'paused' ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await postAction({ action: 'campaign_control', campaignId: c.id, control: 'resume' });
                                loadCampaigns({ pageNum: campPage, scheduledOnly: tab === 'scheduled' });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-emerald-300 text-emerald-700"
                            >
                              <Play size={12} /> Resume
                            </button>
                          ) : null}
                          {['scheduled', 'sending', 'paused'].includes(c.status) ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await postAction({ action: 'campaign_control', campaignId: c.id, control: 'cancel' });
                                loadCampaigns({ pageNum: campPage, scheduledOnly: tab === 'scheduled' });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-200 text-red-700"
                            >
                              <XCircle size={12} /> Cancel
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  {campaigns.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        {campaignsLoading ? 'Searching...' : 'No campaigns match your search.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {campTotalPages > 1 && (
              <div className="px-4 py-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Page {campPage} of {campTotalPages} ({campTotal} total)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={campPage <= 1 || campaignsLoading}
                    onClick={() => loadCampaigns({ pageNum: campPage - 1, scheduledOnly: tab === 'scheduled' })}
                    className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={campPage >= campTotalPages || campaignsLoading}
                    onClick={() => loadCampaigns({ pageNum: campPage + 1, scheduledOnly: tab === 'scheduled' })}
                    className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
            </>
            )}

            {resendAuditLogs.length > 0 && (
              <div className="border-t border-slate-200 p-4 bg-amber-50/40 space-y-2">
                <div className="text-xs font-bold text-[#1B3B8B]">
                  Audited One-Time Resends ({resendAuditLogs.length})
                </div>
                <div className="divide-y divide-amber-200/70 rounded-xl border border-amber-200 bg-white overflow-hidden">
                  {resendAuditLogs.slice(0, 20).map((log: any) => (
                    <div key={log.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold text-slate-900">
                          {log.recipient_email} · <span className="font-mono text-[11px] text-[#1B3B8B]">{log.template_slug}</span>
                        </div>
                        <div className="text-[11px] text-slate-600">
                          Reason: <strong>{log.reason}</strong> · By {log.resent_by} · {log.created_at_bs}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {log.original_job_id && (
                          <button
                            type="button"
                            onClick={() => setViewingJobId(log.original_job_id)}
                            className="px-2 py-1 rounded border border-[#DCE5F7] text-[#1B3B8B] text-[11px] font-semibold hover:bg-[#F4F7FC]"
                          >
                            View Original
                          </button>
                        )}
                        {log.new_job_id && (
                          <button
                            type="button"
                            onClick={() => setViewingJobId(log.new_job_id)}
                            className="px-2 py-1 rounded border border-amber-300 text-amber-900 text-[11px] font-semibold hover:bg-amber-50"
                          >
                            View Resent
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* DELIVERY HISTORY TAB (Item 3: Search-only with server pagination) */}
        {tab === 'deliveries' && (
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-slate-900">
                Searchable Delivery History &amp; Queue{deliveriesSearched ? ` (${jobsTotal})` : ''}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  value={jobSearch}
                  onChange={(e) => setJobSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadDeliveries(1)}
                  placeholder="Search email, template, msg ID..."
                  className="rounded-lg border border-slate-300 px-3 py-1.5"
                />
                <select
                  value={jobProviderFilter}
                  onChange={(e) => setJobProviderFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5"
                >
                  <option value="">All providers</option>
                  <option value="resend">Resend</option>
                  <option value="brevo">Brevo</option>
                </select>
                <select
                  value={jobStatusFilter}
                  onChange={(e) => setJobStatusFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5"
                >
                  <option value="">All statuses</option>
                  <option value="queued">Queued / Delayed</option>
                  <option value="sent">Sent (Accepted)</option>
                  <option value="delivered">Delivered (Webhook)</option>
                  <option value="suppressed">Suppressed</option>
                  <option value="failed">Failed</option>
                  <option value="dead_letter">Dead Letter</option>
                  <option value="uncertain">Uncertain (Reconcile First)</option>
                </select>
                <NepaliDatePicker
                  value={jobDateFrom}
                  onChange={setJobDateFrom}
                  placeholder="From date (BS)"
                  className="w-48"
                />
                <button
                  type="button"
                  disabled={deliveriesLoading}
                  onClick={() => loadDeliveries(1)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1B3B8B] text-white font-bold hover:opacity-95 disabled:opacity-50"
                >
                  <Search size={13} /> Search
                </button>
              </div>
            </div>
            {!deliveriesSearched ? (
              <div className="px-4 py-10 text-center space-y-1.5 text-xs text-slate-500">
                <Search size={22} className="mx-auto text-slate-300" />
                <div className="font-bold text-sm text-[#1B3B8B]">Search to see results</div>
                <div>Choose filters or enter a search term, then click <strong>Search</strong> or press <strong>Enter</strong> to load email history.</div>
              </div>
            ) : (
            <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Recipient</th>
                    <th className="px-4 py-2.5">Template / Rule</th>
                    <th className="px-4 py-2.5">Provider</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Date &amp; Time (BS)</th>
                    <th className="px-4 py-2.5">Message ID / Detail</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {jobs.map((j) => (
                    <tr key={j.id}>
                      <td className="px-4 py-2.5 font-mono">{j.recipient_email}</td>
                      <td className="px-4 py-2.5">{j.rule_key || j.template_slug}</td>
                      <td className="px-4 py-2.5 uppercase">{j.provider}</td>
                      <td className="px-4 py-2.5 capitalize">{j.status}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">
                        {formatBsDateTime(j.sent_at || j.scheduled_at || j.created_at, { fallback: '—' })}
                      </td>
                      <td className="px-4 py-2.5 max-w-xs truncate text-slate-500">
                        {j.provider_message_id || j.last_error || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right space-x-1">
                        <button
                          type="button"
                          onClick={() => setViewingJobId(j.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#DCE5F7] text-[#1B3B8B] font-semibold hover:bg-[#F4F7FC]"
                        >
                          <Eye size={11} /> View
                        </button>
                        {['failed', 'dead_letter'].includes(j.status) && (
                          <button
                            type="button"
                            onClick={async () => {
                              await postAction({ action: 'retry_job', jobId: j.id });
                              loadDeliveries(jobsPage);
                            }}
                            className="px-2 py-1 rounded border border-blue-200 text-blue-700"
                          >
                            Retry
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {jobs.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        {deliveriesLoading ? 'Searching email delivery history...' : 'No email delivery jobs match your search.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {jobsTotal > 30 && (
              <div className="px-4 py-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Page {jobsPage} of {Math.max(1, Math.ceil(jobsTotal / 30))} ({jobsTotal} total)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={jobsPage <= 1 || deliveriesLoading}
                    onClick={() => loadDeliveries(jobsPage - 1)}
                    className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={jobsPage * 30 >= jobsTotal || deliveriesLoading}
                    onClick={() => loadDeliveries(jobsPage + 1)}
                    className="px-3 py-1 rounded border border-slate-300 bg-white disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
            </>
            )}

            {resendAuditLogs.length > 0 && (
              <div className="border-t border-slate-200 p-4 bg-amber-50/40 space-y-2">
                <div className="text-xs font-bold text-[#1B3B8B]">
                  Audited One-Time Resends ({resendAuditLogs.length})
                </div>
                <div className="divide-y divide-amber-200/70 rounded-xl border border-amber-200 bg-white overflow-hidden">
                  {resendAuditLogs.slice(0, 20).map((log: any) => (
                    <div key={log.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold text-slate-900">
                          {log.recipient_email} · <span className="font-mono text-[11px] text-[#1B3B8B]">{log.template_slug}</span>
                        </div>
                        <div className="text-[11px] text-slate-600">
                          Reason: <strong>{log.reason}</strong> · By {log.resent_by} · {log.created_at_bs}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {log.original_job_id && (
                          <button
                            type="button"
                            onClick={() => setViewingJobId(log.original_job_id)}
                            className="px-2 py-1 rounded border border-[#DCE5F7] text-[#1B3B8B] text-[11px] font-semibold hover:bg-[#F4F7FC]"
                          >
                            View Original
                          </button>
                        )}
                        {log.new_job_id && (
                          <button
                            type="button"
                            onClick={() => setViewingJobId(log.new_job_id)}
                            className="px-2 py-1 rounded border border-amber-300 text-amber-900 text-[11px] font-semibold hover:bg-amber-50"
                          >
                            View Resent
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* SETTINGS TAB */}
        {tab === 'settings' && settingsForm && overview && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-5 max-w-2xl">
            <h2 className="text-sm font-bold text-slate-900">Email Infrastructure &amp; Safety Controls</h2>

            <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
              <div>Transactional Sender: <strong>{settingsForm.from_transactional}</strong> (Resend: {overview.providersConfigured.resend ? 'Configured' : 'Missing Key'})</div>
              <div>Marketing Sender: <strong>{settingsForm.from_marketing}</strong> (Brevo: {overview.providersConfigured.brevo ? 'Configured' : 'Missing Key'})</div>
              <div>Default Reply-To: <strong>{settingsForm.reply_to}</strong></div>
            </div>

            <div className="space-y-3 text-xs">
              <label className="flex items-center gap-2 font-semibold text-slate-900">
                <input
                  type="checkbox"
                  checked={settingsForm.global_enabled}
                  onChange={(e) => setSettingsForm({ ...settingsForm, global_enabled: e.target.checked })}
                />
                Global Email Sending Enabled (Kill Switch — keep OFF until pilot approval)
              </label>

              <label className="flex items-center gap-2 font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={settingsForm.test_mode}
                  onChange={(e) => setSettingsForm({ ...settingsForm, test_mode: e.target.checked })}
                />
                Test Allowlist Mode (only allowlisted inboxes can receive emails)
              </label>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Test Allowlist (comma-separated)</label>
                <input
                  value={allowlistText}
                  onChange={(e) => setAllowlistText(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 mb-1">Resend Daily Cap</label>
                  <input
                    type="number"
                    value={settingsForm.resend_daily_cap}
                    onChange={(e) => setSettingsForm({ ...settingsForm, resend_daily_cap: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 mb-1">Brevo Daily Cap</label>
                  <input
                    type="number"
                    value={settingsForm.brevo_daily_cap}
                    onChange={(e) => setSettingsForm({ ...settingsForm, brevo_daily_cap: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 mb-1">Max Marketing / 7 Days</label>
                  <input
                    type="number"
                    value={settingsForm.max_marketing_per_7d}
                    onChange={(e) => setSettingsForm({ ...settingsForm, max_marketing_per_7d: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 mb-1">Payment Reminder Cooldown (hrs)</label>
                  <input
                    type="number"
                    value={settingsForm.payment_reminder_cooldown_hours}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, payment_reminder_cooldown_hours: Number(e.target.value) })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const r = await postAction({
                    action: 'update_settings',
                    ...settingsForm,
                    test_allowlist: allowlistText.split(',').map((s) => s.trim()).filter(Boolean),
                  });
                  if (r) {
                    setBanner({ type: 'ok', text: 'Email settings updated.' });
                    loadOverview();
                  }
                }}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white font-medium hover:bg-slate-800 disabled:opacity-50"
              >
                Save Settings
              </button>
            </div>
          </div>
        )}
      </div>
      </div>

      {/* Sandboxed Exact Sent Email Viewer Modal */}
      <SentEmailViewerModal jobId={viewingJobId} onClose={() => setViewingJobId(null)} />

      {/* Sandboxed Automation Template Preview Modal */}
      {autoPreviewModal && (
        <div
          className="fixed inset-0 z-[10060] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Automation template preview"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-[#DCE5F7] w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 bg-[#1B3B8B] text-white shrink-0">
              <div className="min-w-0">
                <div className="text-[11px] uppercase tracking-wider text-blue-200 font-semibold">
                  Sample Template Preview (Not an actual sent record)
                </div>
                <h2 className="text-sm sm:text-base font-bold truncate">{autoPreviewModal.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setAutoPreviewModal(null)}
                aria-label="Close template preview"
                className="p-2 rounded-lg hover:bg-white/10 text-white"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 sm:p-5 bg-[#F4F7FC] flex-1 overflow-y-auto space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-xl border border-[#DCE5F7] text-xs">
                <div className="truncate">
                  <span className="font-bold text-slate-500">Subject:</span>{' '}
                  <span className="font-semibold text-slate-900">{autoPreviewModal.subject}</span>
                </div>
                <div className="inline-flex rounded-lg border border-[#DCE5F7] overflow-hidden">
                  {(['desktop', 'mobile', 'text'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setAutoPreviewModal({ ...autoPreviewModal, mode: m })}
                      className={`px-2.5 py-1 font-semibold capitalize ${
                        autoPreviewModal.mode === m ? 'bg-[#1B3B8B] text-white' : 'bg-white text-slate-600'
                      }`}
                    >
                      {m === 'text' ? 'Plain Text' : m}
                    </button>
                  ))}
                </div>
              </div>
              {autoPreviewModal.mode === 'text' ? (
                <pre className="bg-white rounded-xl border border-[#DCE5F7] p-4 text-xs font-mono whitespace-pre-wrap text-slate-800 max-h-[500px] overflow-auto">
                  {autoPreviewModal.text}
                </pre>
              ) : (
                <div className="flex justify-center bg-slate-200/70 rounded-xl p-3 overflow-auto">
                  <iframe
                    title="Sandboxed automation email preview"
                    sandbox=""
                    srcDoc={autoPreviewModal.html}
                    className={`bg-white rounded-lg shadow border border-slate-200 transition-all ${
                      autoPreviewModal.mode === 'mobile' ? 'w-[375px] min-h-[500px]' : 'w-full min-h-[500px]'
                    }`}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {composeReviewOpen && (
        <UnifiedEmailComposer
          open={composeReviewOpen}
          onClose={() => setComposeReviewOpen(false)}
          title={`Review & Send Campaign${campName.trim() ? ` · ${campName.trim()}` : ''}`}
          subtitle="Inspect the full recipient list, edit plain-text copy for this send only, and preview per recipient before sending"
          source="campaign"
          allowedTemplates={[
            { slug: campSlug, title: campSlug, subtitle: campPurpose === 'marketing' ? 'Marketing campaign' : 'Service email' },
          ]}
          defaultTemplate={campSlug}
          campaignName={campName.trim() || undefined}
          campaignQuery={{
            purpose: campPurpose,
            matchMode: campMatchMode,
            includeScopes: [
              ...campInclude.map((t) => ({ type: t })),
              ...(campCourseFilter.trim() ? [{ type: 'course', value: campCourseFilter.trim() }] : []),
            ],
            excludeScopes: campExclude.map((t) => ({ type: t })),
            courseFilter: campCourseFilter.trim() || undefined,
            manualEmails: campManualEmails.split(',').map((s) => s.trim()).filter(Boolean),
          }}
          initialCourseName={campOrientCourse || campCourseFilter}
          initialBatchLabel={campOrientBatch}
          onSuccess={() => {
            setCampName('');
            loadCampaigns();
            loadOverview();
          }}
        />
      )}

      {rescheduleModal && (
        <div className="fixed inset-0 z-[10060] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#DCE5F7] shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#1B3B8B] text-white flex items-center justify-between">
              <div className="font-bold text-sm">Reschedule Campaign (Nepal Time)</div>
              <button type="button" onClick={() => setRescheduleModal(null)} className="p-1 rounded hover:bg-white/10">
                <X size={16} />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="font-semibold text-[#1B3B8B] truncate">{rescheduleModal.name}</div>
              <div>
                <label className="block text-slate-600 mb-1">Nepali Date (BS)</label>
                <NepaliDatePicker
                  value={rescheduleModal.dateAd}
                  onChange={(d) => setRescheduleModal({ ...rescheduleModal, dateAd: d })}
                  allowClear={false}
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Time (AM/PM, Nepal Time)</label>
                <Time12hPicker
                  value={rescheduleModal.time24}
                  onChange={(t) => setRescheduleModal({ ...rescheduleModal, time24: t })}
                  className="w-full"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRescheduleModal(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy || !rescheduleModal.dateAd}
                  onClick={async () => {
                    const nextKtm = `${rescheduleModal.dateAd}T${rescheduleModal.time24}`;
                    const r = await postAction({
                      action: 'reschedule_campaign',
                      campaignId: rescheduleModal.id,
                      scheduledKathmandu: nextKtm,
                    });
                    if (r) {
                      setBanner({ type: 'ok', text: `Rescheduled "${rescheduleModal.name}".` });
                      setRescheduleModal(null);
                      loadCampaigns();
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-[#F37021] text-white font-bold hover:bg-[#d95a12] disabled:opacity-50"
                >
                  Save Schedule
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </RegistrarShell>
  );
}
