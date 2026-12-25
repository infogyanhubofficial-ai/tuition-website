import { NextRequest, NextResponse } from 'next/server';
import { commandAccess, commandActor } from '@/lib/command-auth';
import { registryDatabase } from '@/lib/certificate-registry';
import {
  executeContactImport,
  previewContactImport,
  syncOperationalSourcesToContacts,
} from '@/lib/email/contacts';
import {
  enqueueEmailJob,
  getEmailSettings,
  processEmailQueueSlice,
  sendAllowlistedTestEmail,
} from '@/lib/email/engine';
import {
  classifyEmail,
  formatNpr,
  kathmanduLocalToUtcIso,
  parsePastedEmails,
  safeCsvCell,
} from '@/lib/email/normalize';
import { formatBsDate, formatBsDateTime, format24hTimeTo12h, formatOrientationDateTimeRange } from '@/lib/email/nepali-date';
import {
  buildGoogleCalendarUrl,
  buildIcsCalendarUrl,
  sanitizeOrientationUrl,
} from '@/lib/email/google-calendar';
import { syncUnsubscribeToBrevo } from '@/lib/email/providers';
import { getPublicSiteUrl } from '@/lib/email/tokens';
import { buildShareablePaymentUrl } from '@/lib/email/payment-link';
import { renderBrandedEmail } from '@/lib/email/design-system';
import { DEFAULT_EMAIL_TEMPLATES, DEFAULT_TEMPLATE_BY_SLUG } from '@/lib/email/default-templates';
import { resolveAudience, type AudienceDefinition } from '@/lib/email/audiences';
import { buildSurgicalTemplateOverride, plainTextToSafeHtml } from '@/lib/email/composer-copy';
import {
  applyPaymentReminderSubject,
  buildOneTimeScopeKey,
  formatInitiatedByLabel,
  getPaymentReminderSuffix,
  isOneTimeTemplate,
} from '@/lib/email/send-history';
import {
  FONEPAY_QR_DOWNLOAD_URL,
  FONEPAY_QR_PREVIEW_URL,
  buildBookingReference,
  buildPaymentScreenshotMailto,
} from '@/lib/email/fonepay-qr';
import {
  buildCertificateEmailVariables,
  parseValidSyllabusId,
} from '@/lib/email/certificate-links';
import {
  backfillMissingInboxAttachments,
  isGmailImapConfigured,
  sendThreadedInboxReply,
} from '@/lib/email/inbox-sync';
import { resolveInlineCidImages } from '@/lib/email/inbox-utils';
import { loadOfficialInboxState } from '@/lib/email/inbox-query';
import { evaluatePaymentReminderEligibility } from '@/lib/email/payment-reminder-policy';
import { explainEmailFailure, formatSourcePageLabel, isQuotaDelayedError } from '@/lib/email/failures';
import { recordEmailFailure } from '@/lib/email/failures-server';

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;

  const view = req.nextUrl.searchParams.get('view') || 'overview';
  const db = registryDatabase();

  try {
    if (view === 'overview') {
      const settings = await getEmailSettings();
      const todayKey = new Date().toISOString().slice(0, 10);
      const monthKey = new Date().toISOString().slice(0, 7);

      const [
        totalContacts,
        subscribedContacts,
        unsubscribedContacts,
        suppressedContacts,
        queuedJobs,
        sentJobs,
        deliveredJobs,
        failedJobs,
        uncertainJobs,
        sentTodayJobs,
        deliveredTodayJobs,
        bouncedDeliveries,
        complainedDeliveries,
        delayedDeliveries,
        rulesRes,
        campaignsRes,
        quotaRes,
        unresolvedFailRows,
        unreadFailRows,
        failJobIdsRes,
        legacyFailJobsRes,
        delayedQuotaJobs,
        inboxUnreadRes,
      ] = await Promise.all([
        db.from('email_contacts').select('id', { count: 'exact', head: true }),
        db
          .from('email_contacts')
          .select('id', { count: 'exact', head: true })
          .eq('marketing_status', 'subscribed')
          .eq('global_suppressed', false)
          .eq('validity_status', 'valid'),
        db.from('email_contacts').select('id', { count: 'exact', head: true }).eq('marketing_status', 'unsubscribed'),
        db.from('email_contacts').select('id', { count: 'exact', head: true }).or('global_suppressed.eq.true,validity_status.neq.valid'),
        db.from('email_jobs').select('id', { count: 'exact', head: true }).in('status', ['queued', 'processing']),
        db.from('email_jobs').select('id', { count: 'exact', head: true }).in('status', ['sent', 'delivered']),
        db.from('email_jobs').select('id', { count: 'exact', head: true }).eq('status', 'delivered'),
        db.from('email_jobs').select('id', { count: 'exact', head: true }).in('status', ['failed', 'dead_letter']),
        db.from('email_jobs').select('id', { count: 'exact', head: true }).eq('status', 'uncertain'),
        db.from('email_jobs').select('id', { count: 'exact', head: true }).in('status', ['sent', 'delivered']).gte('sent_at', `${todayKey}T00:00:00.000Z`),
        db.from('email_jobs').select('id', { count: 'exact', head: true }).eq('status', 'delivered').gte('updated_at', `${todayKey}T00:00:00.000Z`),
        db.from('email_deliveries').select('id', { count: 'exact', head: true }).in('event_type', ['hard_bounce', 'soft_bounce']),
        db.from('email_deliveries').select('id', { count: 'exact', head: true }).eq('event_type', 'complaint'),
        db.from('email_deliveries').select('id', { count: 'exact', head: true }).eq('event_type', 'deferred'),
        db.from('email_automation_rules').select('*').order('rule_key', { ascending: true }),
        db.from('email_campaigns').select('*').order('created_at', { ascending: false }).limit(30),
        db.from('email_quota_usage').select('*').in('period_key', [todayKey, monthKey]),
        db.from('email_failures').select('id', { count: 'exact', head: true }).is('resolved_at', null),
        db.from('email_failures').select('id', { count: 'exact', head: true }).is('resolved_at', null).is('read_at', null),
        db.from('email_failures').select('job_id').not('job_id', 'is', null).limit(500),
        db
          .from('email_jobs')
          .select('id, last_error')
          .in('status', ['failed', 'dead_letter', 'uncertain'])
          .limit(200),
        db.from('email_jobs').select('id', { count: 'exact', head: true }).eq('status', 'queued').ilike('last_error', 'Deferred:%cap reached%'),
        loadOfficialInboxState({ countsOnly: true }),
      ]);

      const trackedFailJobIds = new Set(
        (failJobIdsRes.data || []).map((r: any) => String(r.job_id)).filter(Boolean)
      );
      const untrackedLegacyFailCount = (legacyFailJobsRes.data || []).filter(
        (j: any) => !trackedFailJobIds.has(String(j.id)) && !isQuotaDelayedError(j.last_error)
      ).length;
      const unreadFailuresCount = (unreadFailRows.count ?? 0) + untrackedLegacyFailCount;

      const quotaMap: Record<string, number> = {};
      for (const q of quotaRes.data || []) {
        quotaMap[`${q.provider}_${q.period_type}`] = q.used_count;
      }

      const totalC = totalContacts.count ?? 0;
      const subC = subscribedContacts.count ?? 0;
      const unsubC = unsubscribedContacts.count ?? 0;
      const supC = suppressedContacts.count ?? 0;

      // Per-rule live monitoring telemetry (last execution, last success, pending, sent, failed, retries, failure reason + recent clickable sends)
      const { data: ruleJobs } = await db
        .from('email_jobs')
        .select('id, rule_key, recipient_email, recipient_name, subject, status, attempts, sent_at, created_at, updated_at, last_error')
        .not('rule_key', 'is', null)
        .order('created_at', { ascending: false })
        .limit(1000);

      const ruleStatsMap: Record<
        string,
        {
          pending: number;
          sent: number;
          failed: number;
          retrying: number;
          skippedDuplicates: number;
          lastSuccessAt: string | null;
          lastFailureReason: string | null;
          recentSends: Array<{
            id: string;
            recipient_email: string;
            recipient_name: string | null;
            subject: string;
            status: string;
            sent_at: string | null;
            created_at: string;
          }>;
        }
      > = {};

      for (const rj of ruleJobs || []) {
        const rk = String(rj.rule_key || '');
        if (!rk) continue;
        const st =
          ruleStatsMap[rk] ||
          (ruleStatsMap[rk] = {
            pending: 0,
            sent: 0,
            failed: 0,
            retrying: 0,
            skippedDuplicates: 0,
            lastSuccessAt: null,
            lastFailureReason: null,
            recentSends: [],
          });
        if (st.recentSends.length < 5) {
          st.recentSends.push({
            id: rj.id,
            recipient_email: rj.recipient_email,
            recipient_name: rj.recipient_name || null,
            subject: rj.subject || '(No subject)',
            status: rj.status,
            sent_at: rj.sent_at || null,
            created_at: rj.created_at,
          });
        }
        if (rj.status === 'queued' || rj.status === 'processing') {
          st.pending++;
          if ((rj.attempts ?? 0) > 0) st.retrying++;
        } else if (rj.status === 'sent' || rj.status === 'delivered') {
          st.sent++;
          const ts = rj.sent_at || rj.updated_at;
          if (ts && (!st.lastSuccessAt || ts > st.lastSuccessAt)) st.lastSuccessAt = ts;
        } else if (rj.status === 'failed' || rj.status === 'dead_letter' || rj.status === 'uncertain') {
          st.failed++;
          if (!st.lastFailureReason && rj.last_error) st.lastFailureReason = rj.last_error;
        } else if (rj.status === 'suppressed') {
          st.skippedDuplicates++;
        }
      }

      const enrichedRules = (rulesRes.data || []).map((r: any) => ({
        ...r,
        recentSends: ruleStatsMap[r.rule_key]?.recentSends || [],
        telemetry: ruleStatsMap[r.rule_key] || {
          pending: 0,
          sent: 0,
          failed: 0,
          retrying: 0,
          skippedDuplicates: 0,
          lastSuccessAt: null,
          lastFailureReason: null,
          recentSends: [],
        },
      }));

      return NextResponse.json(
        {
          metrics: {
            totalContacts: totalC,
            eligibleSubscribers: subC,
            serviceOnlyContacts: Math.max(0, totalC - subC - unsubC - supC),
            unsubscribed: unsubC,
            invalidOrSuppressed: supC,
            queued: queuedJobs.count ?? 0,
            sent: sentJobs.count ?? 0,
            delivered: deliveredJobs.count ?? 0,
            bounced: bouncedDeliveries.count ?? 0,
            complained: complainedDeliveries.count ?? 0,
            delayed: (delayedDeliveries.count ?? 0) + (delayedQuotaJobs.count ?? 0),
            delayedQuota: delayedQuotaJobs.count ?? 0,
            failed: failedJobs.count ?? 0,
            uncertain: uncertainJobs.count ?? 0,
            unresolvedFailures: (unresolvedFailRows.count ?? 0) + untrackedLegacyFailCount,
            unreadFailures: unreadFailuresCount,
            inboxUnread: inboxUnreadRes.counts.unread,
            inboxNeedsReplyUnread: inboxUnreadRes.counts.needsReply,
            inboxPaymentScreenshotsUnread: inboxUnreadRes.counts.paymentScreenshots,
            sentToday: sentTodayJobs.count ?? 0,
            deliveredToday: deliveredTodayJobs.count ?? 0,
          },
          quotas: {
            resendDayUsed: quotaMap.resend_day ?? 0,
            resendDayCap: settings.resend_daily_cap,
            resendMonthUsed: quotaMap.resend_month ?? 0,
            resendMonthCap: settings.resend_monthly_cap,
            brevoDayUsed: quotaMap.brevo_day ?? 0,
            brevoDayCap: settings.brevo_daily_cap,
            brevoMonthUsed: quotaMap.brevo_month ?? 0,
            brevoMonthCap: settings.brevo_monthly_cap,
          },
          providersConfigured: {
            resend: Boolean(process.env.RESEND_API_KEY),
            brevo: Boolean(process.env.BREVO_API_KEY),
            resendWebhook: Boolean(process.env.RESEND_WEBHOOK_SECRET),
            brevoWebhook: Boolean(process.env.BREVO_WEBHOOK_SECRET),
          },
          settings,
          rules: enrichedRules,
          recentCampaigns: campaignsRes.data || [],
        },
        { headers: NO_STORE }
      );
    }

    if (view === 'contacts' || view === 'suppressed') {
      const page = Math.max(1, Number(req.nextUrl.searchParams.get('page') || 1));
      const pageSize = Math.min(100, Math.max(10, Number(req.nextUrl.searchParams.get('pageSize') || 25)));
      const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();
      const status = req.nextUrl.searchParams.get('status') || '';

      let query = db
        .from('email_contacts')
        .select('*, email_contact_sources(source_type, course_ref, batch_ref, student_name)', { count: 'exact' })
        .order('updated_at', { ascending: false })
        .range((page - 1) * pageSize, page * pageSize - 1);

      if (view === 'suppressed') {
        query = query.or('global_suppressed.eq.true,marketing_status.eq.unsubscribed,validity_status.neq.valid');
      } else if (status === 'subscribed' || status === 'unsubscribed' || status === 'unknown') {
        query = query.eq('marketing_status', status);
      }

      if (q) {
        query = query.or(`email_normalized.ilike.%${q}%,display_name.ilike.%${q}%`);
      }

      const { data, count, error } = await query;
      if (error) throw error;
      return NextResponse.json({ rows: data || [], total: count ?? 0, page, pageSize }, { headers: NO_STORE });
    }

    if (view === 'export_contacts') {
      const { data, error } = await db
        .from('email_contacts')
        .select('email_normalized, display_name, validity_status, marketing_status, global_suppressed, suppression_reason, created_at')
        .order('created_at', { ascending: false })
        .limit(5000);
      if (error) throw error;

      const header = ['email', 'name', 'validity', 'marketing_status', 'global_suppressed', 'suppression_reason', 'created_at'];
      const lines = [header.join(',')];
      for (const r of data || []) {
        lines.push(
          [
            safeCsvCell(r.email_normalized),
            safeCsvCell(r.display_name),
            safeCsvCell(r.validity_status),
            safeCsvCell(r.marketing_status),
            safeCsvCell(r.global_suppressed ? 'true' : 'false'),
            safeCsvCell(r.suppression_reason),
            safeCsvCell(r.created_at),
          ].join(',')
        );
      }
      return new NextResponse(lines.join('\r\n'), {
        status: 200,
        headers: {
          ...NO_STORE,
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="gyanhub-email-contacts.csv"',
        },
      });
    }

    if (view === 'course_catalog') {
      const [onlineRes, batchesRes, physRes, certRes, crmRes] = await Promise.all([
        db.from('online_courses').select('id, title').limit(500),
        db.from('course_batches_v2').select('id, course_id, batch_no, start_datetime, timing').limit(1000),
        db.from('physical_courses').select('id, title').limit(500),
        db.from('certificates').select('syllabus_name').eq('deleted', false).eq('status', 'valid').limit(2000),
        db.from('crm_leads').select('interested_course').limit(2000),
      ]);

      const courseSet = new Set<string>();
      const batchesByCourse: Record<string, string[]> = {};
      const onlineTitleById = new Map<string, string>();

      for (const c of onlineRes.data || []) {
        if (c.title) {
          const t = String(c.title).trim();
          courseSet.add(t);
          onlineTitleById.set(String(c.id), t);
        }
      }
      for (const b of batchesRes.data || []) {
        const title = onlineTitleById.get(String(b.course_id));
        if (title && b.batch_no != null) {
          const label = `Batch ${b.batch_no}`;
          const arr = batchesByCourse[title] || (batchesByCourse[title] = []);
          if (!arr.includes(label)) arr.push(label);
        }
      }
      for (const p of physRes.data || []) {
        if (p.title) courseSet.add(String(p.title).trim());
      }
      for (const cert of certRes.data || []) {
        if (cert.syllabus_name) courseSet.add(String(cert.syllabus_name).trim());
      }
      for (const lead of crmRes.data || []) {
        if (lead.interested_course) courseSet.add(String(lead.interested_course).trim());
      }

      const courses = Array.from(courseSet).sort((a, b) => a.localeCompare(b));
      return NextResponse.json({ courses, batchesByCourse }, { headers: NO_STORE });
    }

    if (view === 'templates') {
      const { data, error } = await db
        .from('email_templates')
        .select('*')
        .eq('is_active', true)
        .order('slug', { ascending: true })
        .order('version', { ascending: false });
      if (error) throw error;
      return NextResponse.json({ templates: data || [] }, { headers: NO_STORE });
    }

    if (view === 'template_versions') {
      const slug = (req.nextUrl.searchParams.get('slug') || '').trim();
      if (!slug) return NextResponse.json({ error: 'Missing slug' }, { status: 400 });
      const { data, error } = await db
        .from('email_templates')
        .select('id, slug, version, name, subject_template, is_active, created_at')
        .eq('slug', slug)
        .order('version', { ascending: false })
        .limit(20);
      if (error) throw error;
      return NextResponse.json({ versions: data || [] }, { headers: NO_STORE });
    }

    if (view === 'campaigns') {
      const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();
      const statusFilter = (req.nextUrl.searchParams.get('status') || '').trim().toLowerCase();
      const scheduledOnly = req.nextUrl.searchParams.get('scheduledOnly') === '1';
      const page = Math.max(1, Number(req.nextUrl.searchParams.get('page') || 1));
      const pageSize = Math.min(50, Math.max(5, Number(req.nextUrl.searchParams.get('pageSize') || 20)));

      const { data, error } = await db
        .from('email_campaigns')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      const all = data || [];
      const savedAudiences = all.filter((c) => Boolean(c.filters?.isSavedAudience));
      let campaigns = all.filter((c) => !c.filters?.isSavedAudience);

      if (scheduledOnly) {
        campaigns = campaigns.filter((c) => ['scheduled', 'sending', 'paused'].includes(String(c.status || '')));
      } else if (statusFilter && statusFilter !== 'all') {
        campaigns = campaigns.filter((c) => String(c.status || '').toLowerCase() === statusFilter);
      }
      if (q) {
        campaigns = campaigns.filter(
          (c) =>
            String(c.name || '').toLowerCase().includes(q) ||
            String(c.template_slug || '').toLowerCase().includes(q)
        );
      }

      const total = campaigns.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const paged = campaigns.slice((page - 1) * pageSize, page * pageSize);

      // Attach live job progress counts per campaign
      const campIds = paged.map((c) => c.id);
      const progressByCamp: Record<string, { queued: number; sent: number; delivered: number; failed: number }> = {};
      if (campIds.length > 0) {
        const { data: jobRows } = await db
          .from('email_jobs')
          .select('campaign_id, status')
          .in('campaign_id', campIds);
        for (const j of jobRows || []) {
          if (!j.campaign_id) continue;
          const p = progressByCamp[j.campaign_id] || { queued: 0, sent: 0, delivered: 0, failed: 0 };
          if (j.status === 'queued' || j.status === 'processing') p.queued++;
          else if (j.status === 'delivered') p.delivered++;
          else if (j.status === 'sent') p.sent++;
          else if (j.status === 'failed' || j.status === 'dead_letter' || j.status === 'uncertain') p.failed++;
          progressByCamp[j.campaign_id] = p;
        }
      }

      return NextResponse.json(
        {
          campaigns: paged.map((c) => ({ ...c, progress: progressByCamp[c.id] || { queued: 0, sent: 0, delivered: 0, failed: 0 } })),
          savedAudiences,
          total,
          page,
          pageSize,
          totalPages,
        },
        { headers: NO_STORE }
      );
    }

    if (view === 'sent_emails') {
      const page = Math.max(1, Number(req.nextUrl.searchParams.get('page') || 1));
      const pageSize = Math.min(50, Math.max(5, Number(req.nextUrl.searchParams.get('pageSize') || 15)));
      const q = (req.nextUrl.searchParams.get('q') || '').trim();
      const type = (req.nextUrl.searchParams.get('type') || '').trim();
      const status = (req.nextUrl.searchParams.get('status') || '').trim();
      const dateFrom = (req.nextUrl.searchParams.get('from') || '').trim();
      const course = (req.nextUrl.searchParams.get('course') || '').trim().toLowerCase();
      const batch = (req.nextUrl.searchParams.get('batch') || '').trim().toLowerCase();

      let query = db
        .from('email_jobs')
        .select(
          'id, recipient_email, recipient_name, subject, purpose, provider, rule_key, template_slug, status, sent_at, scheduled_at, created_at, source_event_id, provider_message_id, last_error, variables',
          { count: 'exact' }
        )
        .order('created_at', { ascending: false });

      if (status) {
        query = query.eq('status', status);
      }
      if (type === 'automated') {
        query = query.not('rule_key', 'is', null);
      } else if (type === 'manual') {
        query = query.is('rule_key', null).eq('purpose', 'transactional');
      } else if (type === 'marketing') {
        query = query.eq('purpose', 'marketing');
      } else if (type) {
        query = query.eq('template_slug', type);
      }
      if (q) {
        query = query.or(
          `recipient_email.ilike.%${q}%,recipient_name.ilike.%${q}%,subject.ilike.%${q}%,template_slug.ilike.%${q}%`
        );
      }
      if (dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
        query = query.gte('created_at', `${dateFrom}T00:00:00.000Z`);
      }

      // If filtering by JSONB course/batch, fetch a bounded window and filter accurately
      if (course || batch) {
        const { data, error } = await query.limit(500);
        if (error) throw error;
        const filtered = (data || []).filter((r: any) => {
          const v = (r.variables || {}) as Record<string, unknown>;
          const cVal = String(v.course_name || v.recording_or_package_name || '').toLowerCase();
          const bVal = String(v.batch_name || '').toLowerCase();
          if (course && !cVal.includes(course)) return false;
          if (batch && !bVal.includes(batch)) return false;
          return true;
        });
        const total = filtered.length;
        const sliced = filtered.slice((page - 1) * pageSize, page * pageSize).map((r: any) => {
          const v = (r.variables || {}) as Record<string, unknown>;
          return {
            id: r.id,
            recipient_email: r.recipient_email,
            recipient_name: r.recipient_name,
            subject: r.subject,
            purpose: r.purpose,
            provider: r.provider,
            rule_key: r.rule_key,
            template_slug: r.template_slug,
            status: r.status,
            sent_at: r.sent_at,
            scheduled_at: r.scheduled_at,
            created_at: r.created_at,
            source_event_id: r.source_event_id,
            course_name: String(v.course_name || v.recording_or_package_name || ''),
            batch_name: String(v.batch_name || ''),
          };
        });
        return NextResponse.json({ rows: sliced, total, page, pageSize }, { headers: NO_STORE });
      }

      const { data, count, error } = await query.range((page - 1) * pageSize, page * pageSize - 1);
      if (error) throw error;
      const rows = (data || []).map((r: any) => {
        const v = (r.variables || {}) as Record<string, unknown>;
        return {
          id: r.id,
          recipient_email: r.recipient_email,
          recipient_name: r.recipient_name,
          subject: r.subject,
          purpose: r.purpose,
          provider: r.provider,
          rule_key: r.rule_key,
          template_slug: r.template_slug,
          status: r.status,
          sent_at: r.sent_at,
          scheduled_at: r.scheduled_at,
          created_at: r.created_at,
          source_event_id: r.source_event_id,
          course_name: String(v.course_name || v.recording_or_package_name || ''),
          batch_name: String(v.batch_name || ''),
        };
      });
      return NextResponse.json({ rows, total: count ?? 0, page, pageSize }, { headers: NO_STORE });
    }

    if (view === 'sent_email_detail') {
      const id = (req.nextUrl.searchParams.get('id') || '').trim();
      if (!/^[0-9a-f-]{36}$/i.test(id)) {
        return NextResponse.json({ error: 'Invalid email job ID' }, { status: 400 });
      }
      const { data: job, error } = await db
        .from('email_jobs')
        .select(
          'id, recipient_email, recipient_name, subject, html_body, text_body, template_slug, rule_key, purpose, provider, status, attempts, provider_message_id, last_error, scheduled_at, sent_at, created_at, source_event_id'
        )
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      if (!job) return NextResponse.json({ error: 'Email record not found' }, { status: 404 });

      const { data: deliveries } = await db
        .from('email_deliveries')
        .select('id, event_type, provider, http_status, detail, created_at')
        .eq('job_id', job.id)
        .order('created_at', { ascending: false })
        .limit(10);

      let linkedRecord = null;
      if (job.source_event_id && /^[0-9a-f-]{36}$/i.test(String(job.source_event_id))) {
        const { data: ord } = await db
          .from('orders_v2')
          .select('id, full_name, order_name, order_type, locked_price, paid_amount, remaining_amount')
          .eq('id', job.source_event_id)
          .maybeSingle();
        if (ord) {
          linkedRecord = {
            orderId: ord.id,
            studentName: ord.full_name || job.recipient_name || 'Student',
            courseName: ord.order_name || 'Course',
            orderType: ord.order_type || 'Course',
            lockedPrice: Number(ord.locked_price ?? 0),
            paidAmount: Number(ord.paid_amount ?? 0),
            remainingAmount: Math.max(0, Number(ord.remaining_amount ?? Number(ord.locked_price ?? 0) - Number(ord.paid_amount ?? 0))),
            activityRecordUrl: `/customer-record/${ord.id}`,
          };
        }
      }

      const hasHtml = typeof job.html_body === 'string' && job.html_body.trim().length > 0;
      const hasText = typeof job.text_body === 'string' && job.text_body.trim().length > 0;

      return NextResponse.json(
        {
          email: {
            ...job,
            previewAvailable: hasHtml || hasText,
            deliveries: deliveries || [],
            linkedRecord,
          },
        },
        { headers: NO_STORE }
      );
    }

    if (view === 'inbox_counts') {
      const state = await loadOfficialInboxState({ countsOnly: true });
      return NextResponse.json(
        {
          counts: state.counts,
          imapConfigured: state.imapConfigured,
          syncStates: state.syncStates,
        },
        { headers: NO_STORE }
      );
    }

    if (view === 'failures') {
      const includeResolved = req.nextUrl.searchParams.get('includeResolved') === '1';
      const stageFilter = (req.nextUrl.searchParams.get('stage') || '').trim();
      const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();

      // 1. Fetch recorded failures from email_failures
      let fQuery = db
        .from('email_failures')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (!includeResolved) fQuery = fQuery.is('resolved_at', null);
      if (stageFilter) fQuery = fQuery.eq('stage', stageFilter);

      const [{ data: failRows }, { data: failedJobs }] = await Promise.all([
        fQuery,
        db
          .from('email_jobs')
          .select('id, campaign_id, recipient_email, recipient_name, subject, template_slug, provider, status, attempts, last_error, source_event_type, rule_key, initiated_by, created_at, updated_at')
          .in('status', ['failed', 'dead_letter', 'uncertain'])
          .order('updated_at', { ascending: false })
          .limit(100),
      ]);

      const seenJobIds = new Set<string>();
      const unified: any[] = [];

      for (const f of failRows || []) {
        if (f.job_id) seenJobIds.add(String(f.job_id));
        unified.push({
          id: f.id,
          recordType: 'failure_row',
          jobId: f.job_id || null,
          stage: f.stage,
          sourcePage: f.source_page || 'Email Management',
          recipientEmail: f.recipient_email || '—',
          recipientName: f.recipient_name || '',
          subject: f.subject || f.template_slug || '(No subject)',
          templateSlug: f.template_slug || null,
          provider: f.provider || null,
          rawError: f.raw_error || '',
          plainReason: f.plain_reason,
          recommendedAction: f.recommended_action,
          attempts: f.attempts ?? 1,
          isUncertain: Boolean(f.is_uncertain),
          isRead: Boolean(f.read_at),
          resolvedAt: f.resolved_at || null,
          createdAt: f.created_at,
          createdAtBs: formatBsDateTime(f.created_at),
        });
      }

      // Include any legacy failed/dead_letter/uncertain jobs not yet mirrored in email_failures (excluding quota-delayed)
      if (!includeResolved) {
        for (const j of failedJobs || []) {
          if (seenJobIds.has(String(j.id))) continue;
          if (isQuotaDelayedError(j.last_error)) continue;
          const ex = explainEmailFailure({
            rawError: j.last_error,
            status: j.status,
            provider: j.provider,
          });
          if (stageFilter && ex.stage !== stageFilter) continue;
          unified.push({
            id: `job:${j.id}`,
            recordType: 'legacy_job',
            jobId: j.id,
            stage: ex.stage,
            sourcePage: formatSourcePageLabel(j.source_event_type, j.rule_key, j.initiated_by),
            recipientEmail: j.recipient_email || '—',
            recipientName: j.recipient_name || '',
            subject: j.subject || j.template_slug || '(No subject)',
            templateSlug: j.template_slug || null,
            provider: j.provider || null,
            rawError: j.last_error || '',
            plainReason: ex.plainReason,
            recommendedAction: ex.recommendedAction,
            attempts: j.attempts ?? 1,
            isUncertain: ex.isUncertain,
            isRead: false,
            resolvedAt: null,
            createdAt: j.updated_at || j.created_at,
            createdAtBs: formatBsDateTime(j.updated_at || j.created_at),
          });
        }
      }

      const filtered = q
        ? unified.filter((r) =>
            `${r.recipientEmail} ${r.subject} ${r.sourcePage} ${r.plainReason} ${r.stage}`
              .toLowerCase()
              .includes(q)
          )
        : unified;

      const page = Math.max(1, Number(req.nextUrl.searchParams.get('page') || 1));
      const pageSize = Math.min(50, Math.max(5, Number(req.nextUrl.searchParams.get('pageSize') || 25)));
      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

      return NextResponse.json(
        {
          failures: paged,
          total,
          page,
          pageSize,
          totalPages,
          unresolvedCount: filtered.filter((r) => !r.resolvedAt).length,
          unreadCount: filtered.filter((r) => !r.resolvedAt && !r.isRead).length,
        },
        { headers: NO_STORE }
      );
    }

    if (view === 'inbox_threads') {
      const filter = req.nextUrl.searchParams.get('filter') || 'all';
      const q = (req.nextUrl.searchParams.get('q') || '').trim();
      const page = Math.max(1, Number(req.nextUrl.searchParams.get('page') || 1));
      const pageSize = Math.min(50, Math.max(5, Number(req.nextUrl.searchParams.get('pageSize') || 20)));

      const state = await loadOfficialInboxState({ filter, q, page, pageSize });
      return NextResponse.json(state, { headers: NO_STORE });
    }

    if (view === 'inbox_thread_detail') {
      const threadKey = (req.nextUrl.searchParams.get('threadKey') || '').trim();
      if (!threadKey) return NextResponse.json({ error: 'Missing threadKey' }, { status: 400 });

      const { data: msgs, error: mErr } = await db
        .from('email_inbox_messages')
        .select('*')
        .eq('thread_key', threadKey)
        .order('received_at', { ascending: true });
      if (mErr) throw mErr;

      const list = msgs || [];
      if (list.length === 0) return NextResponse.json({ error: 'Thread not found' }, { status: 404 });

      // Generate short-lived (10-minute) signed preview & download URLs for private attachments
      // and rewrite inline cid: image references inside sanitized HTML.
      const enriched = [];
      let hasUncheckedAttachments = false;
      for (const m of list) {
        const atts = Array.isArray(m.attachments) ? m.attachments : [];
        if (m.gmail_uid != null && !m.attachments_synced_at && atts.length === 0) {
          hasUncheckedAttachments = true;
        }
        const signedAtts = [];
        for (const a of atts) {
          let signedUrl: string | null = null;
          let downloadUrl: string | null = null;
          if (a?.storagePath) {
            const [{ data: viewData }, { data: dlData }] = await Promise.all([
              db.storage.from('email-inbox-attachments').createSignedUrl(a.storagePath, 600),
              db.storage
                .from('email-inbox-attachments')
                .createSignedUrl(a.storagePath, 600, { download: a.filename || true }),
            ]);
            signedUrl = viewData?.signedUrl || null;
            downloadUrl = dlData?.signedUrl || signedUrl;
          }
          signedAtts.push({
            ...a,
            status: a?.status || (a?.storagePath ? 'stored' : 'not_allowed'),
            signedUrl,
            downloadUrl,
          });
        }
        const resolvedHtml = m.body_html_sanitized
          ? resolveInlineCidImages(m.body_html_sanitized, signedAtts)
          : null;
        enriched.push({ ...m, body_html_sanitized: resolvedHtml, attachments: signedAtts });
      }

      // Also fetch matching recent outbound email_jobs for this student to merge into timeline if not already represented
      const latest = list[list.length - 1];
      const counterpartyEmail =
        latest.direction === 'outbound'
          ? (Array.isArray(latest.to_emails) && latest.to_emails[0]) || latest.from_email
          : latest.from_email;

      const existingJobIds = new Set(list.map((m: any) => m.email_job_id).filter(Boolean));
      const { data: relatedJobs } = await db
        .from('email_jobs')
        .select('id, subject, html_body, text_body, sent_at, created_at, recipient_email, template_slug, status')
        .eq('recipient_email', String(counterpartyEmail || '').toLowerCase())
        .in('status', ['sent', 'delivered'])
        .order('sent_at', { ascending: true })
        .limit(10);

      for (const j of relatedJobs || []) {
        if (existingJobIds.has(j.id)) continue;
        // Include if subject shares normalized core
        const jNorm = String(j.subject || '').replace(/^(?:re|fwd|fw):\s*/gi, '').trim().toLowerCase();
        const tNorm = String(latest.subject || '').replace(/^(?:re|fwd|fw):\s*/gi, '').trim().toLowerCase();
        if (jNorm && tNorm && (jNorm.includes(tNorm) || tNorm.includes(jNorm))) {
          enriched.push({
            id: `job-${j.id}`,
            direction: 'outbound',
            mailbox_alias: latest.mailbox_alias,
            from_email: latest.mailbox_alias,
            from_name: 'GyanHub (Sent Email)',
            to_emails: [j.recipient_email],
            subject: j.subject,
            body_text: j.text_body,
            body_html_sanitized: j.html_body,
            received_at: j.sent_at || j.created_at,
            attachments: [],
          });
        }
      }
      enriched.sort((a: any, b: any) => String(a.received_at).localeCompare(String(b.received_at)));

      const summary = {
        threadKey,
        subject: latest.subject || '(No subject)',
        mailboxAlias: latest.mailbox_alias,
        counterpartyEmail,
        counterpartyName:
          latest.linked_student_name ||
          (latest.direction === 'inbound' ? latest.from_name : counterpartyEmail) ||
          counterpartyEmail,
        isArchived: list.every((m: any) => Boolean(m.is_archived)),
        hasPaymentScreenshot: list.some((m: any) => Boolean(m.has_payment_screenshot)),
        hasUncheckedAttachments,
        linkedOrderId: list.find((m: any) => m.linked_order_id)?.linked_order_id || null,
        linkedContactId: list.find((m: any) => m.linked_contact_id)?.linked_contact_id || null,
        linkedStudentName: list.find((m: any) => m.linked_student_name)?.linked_student_name || null,
        linkedCourseName: list.find((m: any) => m.linked_course_name)?.linked_course_name || null,
      };

      return NextResponse.json({ summary, messages: enriched }, { headers: NO_STORE });
    }

    if (view === 'resend_audit') {
      const { data: logs, error: auditErr } = await db
        .from('email_resend_audit_log')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (auditErr) {
        return NextResponse.json({ logs: [] }, { headers: NO_STORE });
      }
      return NextResponse.json(
        {
          logs: (logs || []).map((l: any) => ({
            ...l,
            created_at_bs: formatBsDateTime(l.created_at),
          })),
        },
        { headers: NO_STORE }
      );
    }

    if (view === 'deliveries') {
      const page = Math.max(1, Number(req.nextUrl.searchParams.get('page') || 1));
      const pageSize = 30;
      const status = req.nextUrl.searchParams.get('status') || '';
      const provider = req.nextUrl.searchParams.get('provider') || '';
      const q = (req.nextUrl.searchParams.get('q') || '').trim();
      const dateFrom = (req.nextUrl.searchParams.get('from') || '').trim();

      let query = db
        .from('email_jobs')
        .select(
          'id, recipient_email, recipient_name, purpose, provider, rule_key, campaign_id, template_slug, status, attempts, max_attempts, scheduled_at, sent_at, provider_message_id, last_error, created_at',
          { count: 'exact' }
        )
        .order('created_at', { ascending: false })
        .range((page - 1) * pageSize, page * pageSize - 1);

      if (status) query = query.eq('status', status);
      if (provider === 'resend' || provider === 'brevo') query = query.eq('provider', provider);
      if (q) {
        query = query.or(
          `recipient_email.ilike.%${q}%,recipient_name.ilike.%${q}%,template_slug.ilike.%${q}%,provider_message_id.ilike.%${q}%`
        );
      }
      if (dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
        query = query.gte('created_at', `${dateFrom}T00:00:00.000Z`);
      }

      const { data, count, error } = await query;
      if (error) throw error;
      return NextResponse.json({ jobs: data || [], total: count ?? 0, page, pageSize }, { headers: NO_STORE });
    }

    return NextResponse.json({ error: 'Unknown view' }, { status: 400 });
  } catch (err: unknown) {
    console.error('[email-management GET] error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load email management data' },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function POST(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  if (req.headers.get('origin') !== req.nextUrl.origin) {
    return NextResponse.json({ error: 'Invalid origin' }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || typeof body.action !== 'string') {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const db = registryDatabase();

  try {
    switch (body.action) {
      case 'sync_sources': {
        const summary = await syncOperationalSourcesToContacts('registrar');
        return NextResponse.json({ ok: true, summary }, { headers: NO_STORE });
      }

      case 'preview_import': {
        const rows = Array.isArray(body.rows)
          ? body.rows
          : typeof body.pastedText === 'string'
          ? parsePastedEmails(body.pastedText)
          : [];
        const preview = await previewContactImport(rows);
        return NextResponse.json({ ok: true, preview }, { headers: NO_STORE });
      }

      case 'execute_import': {
        const rows = Array.isArray(body.rows)
          ? body.rows
          : typeof body.pastedText === 'string'
          ? parsePastedEmails(body.pastedText)
          : [];
        const result = await executeContactImport(rows, {
          sourceLabel: String(body.sourceLabel || 'manual_import').slice(0, 60),
          courseRef: body.courseRef ? String(body.courseRef).slice(0, 100) : undefined,
          explicitMarketingConsent: Boolean(body.explicitMarketingConsent),
          consentEvidence: body.consentEvidence ? String(body.consentEvidence).slice(0, 200) : undefined,
          actor: 'registrar',
        });
        return NextResponse.json({ ok: true, result }, { headers: NO_STORE });
      }

      case 'update_contact_status': {
        const contactId = String(body.contactId || '');
        const mode = String(body.mode || '');
        if (!contactId) return NextResponse.json({ error: 'Missing contactId' }, { status: 400 });

        const { data: c } = await db
          .from('email_contacts')
          .select('id, email_normalized')
          .eq('id', contactId)
          .maybeSingle();
        if (!c) return NextResponse.json({ error: 'Contact not found' }, { status: 404 });

        if (mode === 'unsubscribe' || mode === 'suppress') {
          await db.rpc('suppress_contact_and_cancel_marketing', {
            p_contact_id: contactId,
            p_action: mode === 'suppress' ? 'suppressed' : 'unsubscribed',
            p_reason: mode === 'suppress' ? 'manual_suppress' : null,
            p_source: 'manual_admin',
            p_evidence: 'registrar_action',
            p_actor: 'registrar',
          });
          await syncUnsubscribeToBrevo(c.email_normalized);
        }
        return NextResponse.json({ ok: true }, { headers: NO_STORE });
      }

      case 'toggle_rule': {
        const ruleKey = String(body.ruleKey || '');
        const enabled = Boolean(body.enabled);
        const { error } = await db
          .from('email_automation_rules')
          .update({ enabled, updated_at: new Date().toISOString() })
          .eq('rule_key', ruleKey);
        if (error) throw error;
        return NextResponse.json({ ok: true, ruleKey, enabled }, { headers: NO_STORE });
      }

      case 'save_template': {
        const slug = String(body.slug || '').trim();
        const subject = String(body.subject_template || '').trim();
        const html = String(body.html_template || '').trim();
        const text = String(body.text_template || '').trim();
        if (!slug || !subject || !html) {
          return NextResponse.json({ error: 'Template slug, subject and HTML are required' }, { status: 400 });
        }
        const { data: latest } = await db
          .from('email_templates')
          .select('*')
          .eq('slug', slug)
          .order('version', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!latest) return NextResponse.json({ error: 'Template not found' }, { status: 404 });

        await db.from('email_templates').update({ is_active: false }).eq('slug', slug);
        const { data: created, error } = await db
          .from('email_templates')
          .insert({
            slug: latest.slug,
            version: latest.version + 1,
            name: latest.name,
            category: latest.category,
            sender_type: latest.sender_type,
            language: latest.language,
            subject_template: subject,
            html_template: html,
            text_template: text || latest.text_template,
            variables: latest.variables,
            is_active: true,
          })
          .select('*')
          .single();
        if (error) throw error;
        return NextResponse.json({ ok: true, template: created }, { headers: NO_STORE });
      }

      case 'update_settings': {
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString(), updated_by: 'registrar' };
        if (typeof body.global_enabled === 'boolean') patch.global_enabled = body.global_enabled;
        if (typeof body.test_mode === 'boolean') patch.test_mode = body.test_mode;
        if (Array.isArray(body.test_allowlist)) {
          patch.test_allowlist = body.test_allowlist
            .map((e: unknown) => String(e).trim().toLowerCase())
            .filter((e: string) => e.includes('@'));
        }
        for (const k of [
          'resend_daily_cap',
          'resend_monthly_cap',
          'brevo_daily_cap',
          'brevo_monthly_cap',
          'max_marketing_per_7d',
          'payment_reminder_cooldown_hours',
        ]) {
          if (typeof body[k] === 'number' && Number.isFinite(body[k]) && body[k] >= 0) {
            patch[k] = Math.floor(body[k]);
          }
        }
        const { data, error } = await db.from('email_settings').update(patch).eq('id', 1).select('*').single();
        if (error) throw error;
        return NextResponse.json({ ok: true, settings: data }, { headers: NO_STORE });
      }

      case 'send_test': {
        const result = await sendAllowlistedTestEmail({
          templateSlug: String(body.templateSlug || 'a1_booking_confirmed_due'),
          recipientEmail: String(body.recipientEmail || 'infogyanhubofficial@gmail.com'),
          variables: typeof body.variables === 'object' && body.variables ? body.variables : {},
          overrideSubject: body.overrideSubject ? String(body.overrideSubject) : undefined,
          overrideHtml: body.overrideHtml ? String(body.overrideHtml) : undefined,
          overrideText: body.overrideText ? String(body.overrideText) : undefined,
        });
        return NextResponse.json({ ok: result.outcome === 'accepted', result }, { headers: NO_STORE });
      }

      case 'preview_template': {
        const slug = String(body.slug || '').trim();
        const spec = DEFAULT_TEMPLATE_BY_SLUG.get(slug);
        const senderType = body.senderType === 'marketing' || spec?.sender_type === 'marketing' ? 'marketing' : 'transactional';
        const variables = {
          ...(spec?.sample_variables || {}),
          ...(typeof body.variables === 'object' && body.variables ? body.variables : {}),
        };
        const rendered = renderBrandedEmail({
          subjectTemplate: String(body.subject_template || spec?.subject_template || ''),
          htmlBodyTemplate: String(body.html_template || spec?.html_template || ''),
          textBodyTemplate: String(body.text_template || spec?.text_template || ''),
          preheaderTemplate: spec?.preheader_template,
          badgeText: spec?.badgeText,
          badgeTone: spec?.badgeTone,
          senderType,
          includeActivityDisclaimer: spec?.includeActivityDisclaimer ?? false,
          variables,
        });
        return NextResponse.json({ ok: true, preview: rendered }, { headers: NO_STORE });
      }

      case 'restore_default_template': {
        const slug = String(body.slug || '').trim();
        const spec = DEFAULT_TEMPLATE_BY_SLUG.get(slug);
        if (!spec) return NextResponse.json({ error: 'Unknown default template slug' }, { status: 404 });

        const { data: latest } = await db
          .from('email_templates')
          .select('version')
          .eq('slug', slug)
          .order('version', { ascending: false })
          .limit(1)
          .maybeSingle();

        await db.from('email_templates').update({ is_active: false }).eq('slug', slug);
        const { data: created, error } = await db
          .from('email_templates')
          .insert({
            slug: spec.slug,
            version: (latest?.version ?? 0) + 1,
            name: spec.name,
            category: spec.category,
            sender_type: spec.sender_type,
            language: 'en',
            subject_template: spec.subject_template,
            html_template: spec.html_template,
            text_template: spec.text_template,
            variables: spec.required_variables,
            is_active: true,
          })
          .select('*')
          .single();
        if (error) throw error;
        return NextResponse.json({ ok: true, template: created }, { headers: NO_STORE });
      }

      case 'upgrade_all_default_templates': {
        let upgraded = 0;
        for (const spec of DEFAULT_EMAIL_TEMPLATES) {
          const { data: latest } = await db
            .from('email_templates')
            .select('version')
            .eq('slug', spec.slug)
            .order('version', { ascending: false })
            .limit(1)
            .maybeSingle();

          await db.from('email_templates').update({ is_active: false }).eq('slug', spec.slug);
          const { error } = await db.from('email_templates').insert({
            slug: spec.slug,
            version: (latest?.version ?? 0) + 1,
            name: spec.name,
            category: spec.category,
            sender_type: spec.sender_type,
            language: 'en',
            subject_template: spec.subject_template,
            html_template: spec.html_template,
            text_template: spec.text_template,
            variables: spec.required_variables,
            is_active: true,
          });
          if (error) throw error;
          upgraded++;
        }
        return NextResponse.json({ ok: true, upgraded }, { headers: NO_STORE });
      }

      case 'send_all_test_templates': {
        const recipient = String(body.recipientEmail || 'infogyanhubofficial@gmail.com');
        const results = [];
        for (const spec of DEFAULT_EMAIL_TEMPLATES) {
          const r = await sendAllowlistedTestEmail({
            templateSlug: spec.slug,
            recipientEmail: recipient,
            variables: spec.sample_variables,
          });
          results.push({ slug: spec.slug, name: spec.name, ...r });
        }
        return NextResponse.json({ ok: true, results }, { headers: NO_STORE });
      }

      case 'preview_audience': {
        const def: AudienceDefinition = {
          purpose: body.purpose === 'transactional' ? 'transactional' : 'marketing',
          matchMode: body.matchMode === 'intersection' ? 'intersection' : 'union',
          includeScopes: Array.isArray(body.includeScopes) ? body.includeScopes : [],
          excludeScopes: Array.isArray(body.excludeScopes) ? body.excludeScopes : [],
          manualEmails: Array.isArray(body.manualEmails) ? body.manualEmails : [],
          excludedEmails: Array.isArray(body.excludedEmails) ? body.excludedEmails : [],
          audienceType: body.audienceType === 'fixed' ? 'fixed' : 'dynamic',
          fixedEmails: Array.isArray(body.fixedEmails) ? body.fixedEmails : [],
        };
        const resolved = await resolveAudience(def);
        const search = String(body.search || '').trim().toLowerCase();
        const page = Math.max(1, Number(body.page || 1));
        const pageSize = Math.min(100, Math.max(10, Number(body.pageSize || 25)));

        const allRows = [...resolved.eligible, ...resolved.excluded].filter((r) => {
          if (!search) return true;
          return (
            r.email.includes(search) ||
            r.name.toLowerCase().includes(search) ||
            r.courses.some((c) => c.toLowerCase().includes(search))
          );
        });

        return NextResponse.json(
          {
            ok: true,
            totalMatched: resolved.totalMatched,
            eligibleCount: resolved.eligible.length,
            excludedCount: resolved.excludedCount,
            exclusions: resolved.exclusions,
            rows: allRows.slice((page - 1) * pageSize, page * pageSize),
            totalFilteredRows: allRows.length,
            page,
            pageSize,
          },
          { headers: NO_STORE }
        );
      }

      case 'save_audience': {
        const name = String(body.name || '').trim();
        if (!name) return NextResponse.json({ error: 'Audience name is required' }, { status: 400 });
        const audienceType = body.audienceType === 'fixed' ? 'fixed' : 'dynamic';
        const def: AudienceDefinition = {
          purpose: body.purpose === 'transactional' ? 'transactional' : 'marketing',
          matchMode: body.matchMode === 'intersection' ? 'intersection' : 'union',
          includeScopes: Array.isArray(body.includeScopes) ? body.includeScopes : [],
          excludeScopes: Array.isArray(body.excludeScopes) ? body.excludeScopes : [],
          manualEmails: Array.isArray(body.manualEmails) ? body.manualEmails : [],
          excludedEmails: Array.isArray(body.excludedEmails) ? body.excludedEmails : [],
          audienceType,
          description: body.description ? String(body.description).slice(0, 240) : undefined,
        };
        const resolved = await resolveAudience(def);
        const storedFilters = {
          ...def,
          isSavedAudience: true,
          fixedEmails: audienceType === 'fixed' ? resolved.eligible.map((r) => r.email) : [],
        };
        const { data: saved, error } = await db
          .from('email_campaigns')
          .insert({
            name: name.slice(0, 120),
            template_slug: 'saved_audience',
            category: def.purpose === 'marketing' ? 'manual_marketing' : 'manual_service',
            sender_type: def.purpose,
            filters: storedFilters,
            status: 'draft',
            total_recipients: resolved.eligible.length,
            excluded_count: resolved.excludedCount,
            exclusion_summary: resolved.exclusions,
            created_by: 'registrar',
          })
          .select('*')
          .single();
        if (error) throw error;
        return NextResponse.json({ ok: true, audience: saved }, { headers: NO_STORE });
      }

      case 'reschedule_campaign': {
        const campaignId = String(body.campaignId || '');
        const utcIso = kathmanduLocalToUtcIso(String(body.scheduledKathmandu || ''));
        if (!campaignId || !utcIso) {
          return NextResponse.json({ error: 'Valid campaign ID and Nepal time schedule are required' }, { status: 400 });
        }
        await db
          .from('email_campaigns')
          .update({ scheduled_for: utcIso, status: 'scheduled', updated_at: new Date().toISOString() })
          .eq('id', campaignId)
          .in('status', ['draft', 'scheduled', 'paused']);
        await db
          .from('email_jobs')
          .update({ scheduled_at: utcIso, next_attempt_at: utcIso, updated_at: new Date().toISOString() })
          .eq('campaign_id', campaignId)
          .eq('status', 'queued');
        return NextResponse.json({ ok: true, scheduled_for: utcIso }, { headers: NO_STORE });
      }

      case 'delete_audience': {
        const audienceId = String(body.audienceId || '');
        if (!audienceId) return NextResponse.json({ error: 'Missing audienceId' }, { status: 400 });
        await db.from('email_campaigns').delete().eq('id', audienceId).eq('status', 'draft');
        return NextResponse.json({ ok: true }, { headers: NO_STORE });
      }

      case 'save_draft': {
        const name = String(body.name || '').trim();
        const templateSlug = String(body.templateSlug || 'm3_online_marketing').trim();
        const purpose = body.purpose === 'transactional' ? 'transactional' : 'marketing';
        if (!name) return NextResponse.json({ error: 'Draft name is required' }, { status: 400 });
        const { data: draft, error } = await db
          .from('email_campaigns')
          .insert({
            name: name.slice(0, 140),
            template_slug: templateSlug,
            category: purpose === 'marketing' ? 'manual_marketing' : 'manual_service',
            sender_type: purpose,
            subject_override: body.subjectOverride ? String(body.subjectOverride) : null,
            html_override: body.htmlOverride ? String(body.htmlOverride) : null,
            text_override: body.textOverride ? String(body.textOverride) : null,
            filters: {
              matchMode: body.matchMode === 'intersection' ? 'intersection' : 'union',
              includeScopes: Array.isArray(body.includeScopes) ? body.includeScopes : [],
              excludeScopes: Array.isArray(body.excludeScopes) ? body.excludeScopes : [],
              manualEmails: Array.isArray(body.manualEmails) ? body.manualEmails : [],
              courseFilter: String(body.courseFilter || ''),
            },
            status: 'draft',
            created_by: 'registrar',
          })
          .select('*')
          .single();
        if (error) throw error;
        return NextResponse.json({ ok: true, draft }, { headers: NO_STORE });
      }

      case 'preview_campaign': {
        const purpose = body.purpose === 'transactional' ? 'transactional' : 'marketing';
        const includeScopes = Array.isArray(body.includeScopes) && body.includeScopes.length > 0
          ? body.includeScopes
          : body.courseFilter
          ? [{ type: 'course', value: String(body.courseFilter) }]
          : [{ type: purpose === 'marketing' ? 'marketing_subscribers' : 'all_eligible_service' }];
        const resolved = await resolveAudience({
          purpose,
          matchMode: body.matchMode === 'intersection' ? 'intersection' : 'union',
          includeScopes,
          excludeScopes: Array.isArray(body.excludeScopes) ? body.excludeScopes : [],
          manualEmails: Array.isArray(body.manualEmails) ? body.manualEmails : [],
        });

        return NextResponse.json(
          {
            ok: true,
            eligible: resolved.eligible.length,
            excludedTotal: resolved.excludedCount,
            exclusions: resolved.exclusions,
          },
          { headers: NO_STORE }
        );
      }

      case 'launch_campaign': {
        const name = String(body.name || '').trim();
        const templateSlug = String(body.templateSlug || '').trim();
        const purpose = body.purpose === 'transactional' ? 'transactional' : 'marketing';
        const includeScopes = Array.isArray(body.includeScopes) && body.includeScopes.length > 0
          ? body.includeScopes
          : body.courseFilter
          ? [{ type: 'course', value: String(body.courseFilter) }]
          : [{ type: purpose === 'marketing' ? 'marketing_subscribers' : 'all_eligible_service' }];
        const scheduledLocal = typeof body.scheduledKathmandu === 'string' && body.scheduledKathmandu.trim()
          ? kathmanduLocalToUtcIso(body.scheduledKathmandu)
          : null;

        if (!name || !templateSlug) {
          return NextResponse.json({ error: 'Campaign name and template are required' }, { status: 400 });
        }

        const resolved = await resolveAudience({
          purpose,
          matchMode: body.matchMode === 'intersection' ? 'intersection' : 'union',
          includeScopes,
          excludeScopes: Array.isArray(body.excludeScopes) ? body.excludeScopes : [],
          manualEmails: Array.isArray(body.manualEmails) ? body.manualEmails : [],
        });

        const { data: campaign, error: cErr } = await db
          .from('email_campaigns')
          .insert({
            name,
            template_slug: templateSlug,
            category: purpose === 'marketing' ? 'manual_marketing' : 'manual_service',
            sender_type: purpose,
            subject_override: body.subjectOverride ? String(body.subjectOverride) : null,
            html_override: body.htmlOverride ? String(body.htmlOverride) : null,
            text_override: body.textOverride ? String(body.textOverride) : null,
            filters: {
              matchMode: body.matchMode === 'intersection' ? 'intersection' : 'union',
              includeScopes,
              excludeScopes: Array.isArray(body.excludeScopes) ? body.excludeScopes : [],
            },
            status: scheduledLocal ? 'scheduled' : 'sending',
            scheduled_for: scheduledLocal,
            timezone: 'Asia/Kathmandu',
            created_by: 'registrar',
            approved_by: 'registrar',
            approved_at: new Date().toISOString(),
          })
          .select('*')
          .single();
        if (cErr) throw cErr;

        let enqueued = 0;
        let excluded = resolved.excludedCount;

        // Build dynamic Google Calendar + Join Orientation variables when sending/scheduling M1 Orientation from Email Management
        const baseSite = getPublicSiteUrl();
        const extraVars: Record<string, string> = {};
        if (templateSlug === 'm1_orientation_reminder' && body.orientation && typeof body.orientation === 'object') {
          const o = body.orientation as Record<string, string>;
          const oCourse = (o.courseName || String(body.courseFilter || '') || 'GyanHub Course').trim();
          const oBatch = (o.batchName || 'Assigned Batch').trim();
          const oDate = (o.orientationDate || '').trim();
          const oStart = (o.startTime || '19:00').trim();
          const oEnd = (o.endTime || '20:00').trim();
          const oJoinRaw = (o.joinUrl || '').trim();
          if (oJoinRaw && !sanitizeOrientationUrl(oJoinRaw)) {
            return NextResponse.json({ error: 'Invalid orientation joining URL (must start with https:// or http://).' }, { status: 400 });
          }
          const oJoin = sanitizeOrientationUrl(oJoinRaw);
          const oInstr = (o.instructions || 'Please join 10 minutes early with a stable internet connection.').trim();
          const calInput = {
            courseName: oCourse,
            batchName: oBatch,
            adDate: oDate,
            startTime24: oStart,
            endTime24: oEnd,
            joinUrl: oJoin,
            instructions: oInstr,
          };
          extraVars.course_name = oCourse;
          extraVars.batch_name = oBatch;
          extraVars.mode = o.mode === 'physical' ? 'Physical Class' : 'Live Online';
          extraVars.orientation_datetime = formatOrientationDateTimeRange(oDate, oStart, oEnd);
          extraVars.venue_or_link = oJoin || o.venue || 'Google Meet link shared in official batch group';
          extraVars.arrival_instructions = oInstr;
          extraVars.join_button_label = o.mode === 'physical' ? 'View Venue & Directions' : 'Join Orientation';
          extraVars.join_orientation_url = oJoin || `${baseSite}/dashboard`;
          extraVars.google_calendar_url = buildGoogleCalendarUrl(calInput);
          extraVars.calendar_url = buildIcsCalendarUrl(baseSite, calInput);
        }

        for (const r of resolved.eligible) {
          const res = await enqueueEmailJob({
            idempotencyKey: `campaign:${campaign.id}:email:${r.email}`,
            recipientEmail: r.email,
            recipientName: r.name,
            purpose,
            campaignId: campaign.id,
            templateSlug,
            scheduledAt: scheduledLocal || new Date().toISOString(),
            overrideSubject: campaign.subject_override,
            overrideHtml: campaign.html_override,
            overrideText: campaign.text_override,
            variables: {
              ...(typeof body.variables === 'object' && body.variables ? body.variables : {}),
              ...extraVars,
              student_name: r.name,
            },
          });
          if (res.enqueued) enqueued++;
          else excluded++;
        }

        await db
          .from('email_campaigns')
          .update({ total_recipients: enqueued, excluded_count: excluded })
          .eq('id', campaign.id);

        return NextResponse.json({ ok: true, campaignId: campaign.id, enqueued, excluded }, { headers: NO_STORE });
      }

      case 'campaign_control': {
        const campaignId = String(body.campaignId || '');
        const control = String(body.control || '');
        if (!campaignId || !['pause', 'resume', 'cancel'].includes(control)) {
          return NextResponse.json({ error: 'Invalid campaign control' }, { status: 400 });
        }
        const nextStatus = control === 'pause' ? 'paused' : control === 'cancel' ? 'cancelled' : 'sending';
        await db.from('email_campaigns').update({ status: nextStatus, updated_at: new Date().toISOString() }).eq('id', campaignId);
        if (control === 'cancel') {
          await db
            .from('email_jobs')
            .update({ status: 'cancelled', updated_at: new Date().toISOString() })
            .eq('campaign_id', campaignId)
            .eq('status', 'queued');
        }
        return NextResponse.json({ ok: true, status: nextStatus }, { headers: NO_STORE });
      }

      case 'send_payment_reminders': {
        const orderIds: string[] = Array.isArray(body.orderIds)
          ? body.orderIds.map((id: unknown) => String(id)).filter(Boolean)
          : [];
        if (orderIds.length === 0) {
          return NextResponse.json({ error: 'Select at least one order' }, { status: 400 });
        }

        const { data: orders } = await db
          .from('orders_v2')
          .select('id, full_name, email, order_name, locked_price, paid_amount, remaining_amount, pending_amount, status, deleted')
          .in('id', orderIds);

        const base = getPublicSiteUrl();
        let queued = 0;
        const skipped: Array<{ orderId: string; reason: string }> = [];

        for (const o of orders || []) {
          const locked = Number(o.locked_price ?? 0);
          const paid = Number(o.paid_amount ?? 0);
          const remaining = Math.max(0, Number(o.remaining_amount ?? locked - paid));
          const pending = Number(o.pending_amount ?? 0);

          if (o.deleted) {
            skipped.push({ orderId: o.id, reason: 'archived' });
            continue;
          }
          if (pending > 0) {
            skipped.push({ orderId: o.id, reason: 'pending_verification' });
            continue;
          }
          if (remaining <= 0) {
            skipped.push({ orderId: o.id, reason: 'already_settled' });
            continue;
          }
          if (!o.email) {
            skipped.push({ orderId: o.id, reason: 'missing_email' });
            continue;
          }

          const res = await enqueueEmailJob({
            idempotencyKey: `m2_reminder:${o.id}:${new Date().toISOString().slice(0, 10)}`,
            recipientEmail: o.email,
            recipientName: o.full_name,
            purpose: 'transactional',
            templateSlug: 'm2_payment_reminder',
            priority: 15,
            sourceEventType: 'payment_reminder',
            sourceEventId: o.id,
            variables: {
              student_name: o.full_name || 'Student',
              course_name: o.order_name || 'GyanHub Course',
              batch_name: 'Your Assigned Batch',
              agreed_amount: formatNpr(locked),
              received_amount: formatNpr(paid),
              outstanding_amount: formatNpr(remaining),
              activity_record_url: `${base}/customer-record/${o.id}`,
              pay_remaining_url: buildShareablePaymentUrl(o.id),
            },
          });

          if (res.enqueued) queued++;
          else skipped.push({ orderId: o.id, reason: res.reason || 'skipped' });
        }

        return NextResponse.json({ ok: true, queued, skipped }, { headers: NO_STORE });
      }

      case 'retry_job': {
        const jobId = String(body.jobId || '');
        if (!jobId) return NextResponse.json({ error: 'Missing jobId' }, { status: 400 });
        await db
          .from('email_jobs')
          .update({
            status: 'queued',
            attempts: 0,
            next_attempt_at: new Date().toISOString(),
            last_error: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', jobId)
          .in('status', ['failed', 'dead_letter']);
        return NextResponse.json({ ok: true }, { headers: NO_STORE });
      }

      case 'run_sweep': {
        const result = await processEmailQueueSlice(20);
        return NextResponse.json({ ok: true, result }, { headers: NO_STORE });
      }

      case 'bookings_email_preview':
      case 'bookings_email_send': {
        const isSend = body.action === 'bookings_email_send';
        const mode = body.mode === 'physical' ? 'physical' : 'online';
        const bookingStatus = String(body.bookingStatus || 'all'); // all | confirmed | pending
        const paymentStatus = String(body.paymentStatus || 'all'); // all | fully_paid | partially_paid | unpaid | outstanding | pending_verification
        const templateSlug = String(body.templateSlug || 'm1_orientation_reminder');
        const courseFilter = String(body.courseFilter || '').trim().toLowerCase();
        const batchId = body.batchId ? String(body.batchId) : '';
        const batchNo = body.batchNo !== undefined && body.batchNo !== null && String(body.batchNo) !== '' ? String(body.batchNo) : '';
        const selectedOrderIds: string[] = Array.isArray(body.selectedOrderIds)
          ? body.selectedOrderIds.map((x: unknown) => String(x)).filter(Boolean)
          : [];
        const ov = (typeof body.overrides === 'object' && body.overrides ? body.overrides : {}) as Record<string, string>;

        // Load ALL matching server-side orders across pagination (1,000/page)
        const orderTypes = mode === 'physical' ? ['Physical Class'] : ['Online Course', 'enrollment'];
        const ordersRaw: any[] = [];
        if (selectedOrderIds.length > 0) {
          for (let i = 0; i < selectedOrderIds.length; i += 150) {
            const { data, error: oErr } = await db
              .from('orders_v2')
              .select('id, full_name, email, order_name, order_type, locked_price, paid_amount, remaining_amount, pending_amount, status, deleted, enrollment_id, leads_id')
              .eq('deleted', false)
              .in('order_type', orderTypes)
              .in('id', selectedOrderIds.slice(i, i + 150));
            if (oErr) throw oErr;
            if (data) ordersRaw.push(...data);
          }
        } else {
          for (let from = 0; from < 5000; from += 1000) {
            const { data, error: oErr } = await db
              .from('orders_v2')
              .select('id, full_name, email, order_name, order_type, locked_price, paid_amount, remaining_amount, pending_amount, status, deleted, enrollment_id, leads_id')
              .eq('deleted', false)
              .in('order_type', orderTypes)
              .range(from, from + 999);
            if (oErr) throw oErr;
            if (!data || data.length === 0) break;
            ordersRaw.push(...data);
            if (data.length < 1000) break;
          }
        }

        // Fetch linked admission confirmation + batch details in safe 150-ID chunks (avoids PostgREST URL length cap)
        const linkMap = new Map<string, { is_confirmed: boolean; batchLabel: string; batchId?: string; batchNo?: string; startDate?: string; timing?: string; venue?: string }>();
        if (mode === 'online') {
          const enrIds = Array.from(new Set(ordersRaw.map((o) => o.enrollment_id).filter(Boolean) as string[]));
          const enrs: any[] = [];
          for (let i = 0; i < enrIds.length; i += 150) {
            const { data } = await db
              .from('enrollments_v2')
              .select('id, is_confirmed, deleted, batch_id')
              .in('id', enrIds.slice(i, i + 150));
            if (data) enrs.push(...data);
          }
          const batchIds = Array.from(new Set(enrs.map((e) => e.batch_id).filter(Boolean) as string[]));
          const batchMap = new Map<string, { batch_no?: string; start_datetime?: string; timing?: string }>();
          for (let i = 0; i < batchIds.length; i += 150) {
            const { data: batches } = await db
              .from('course_batches_v2')
              .select('id, batch_no, start_datetime, timing')
              .in('id', batchIds.slice(i, i + 150));
            for (const b of batches || []) batchMap.set(String(b.id), b);
          }
          for (const e of enrs) {
            if (e.deleted) continue;
            const b = e.batch_id ? batchMap.get(String(e.batch_id)) : undefined;
            linkMap.set(String(e.id), {
              is_confirmed: Boolean(e.is_confirmed),
              batchLabel: b?.batch_no ? `Batch ${b.batch_no}` : 'Assigned Batch',
              batchId: e.batch_id ? String(e.batch_id) : undefined,
              batchNo: b?.batch_no ? String(b.batch_no) : undefined,
              startDate: b?.start_datetime ? String(b.start_datetime).slice(0, 10) : undefined,
              timing: b?.timing || undefined,
            });
          }
        } else {
          const leadIds = Array.from(new Set(ordersRaw.map((o) => o.leads_id).filter(Boolean) as string[]));
          const leads: any[] = [];
          for (let i = 0; i < leadIds.length; i += 150) {
            const { data } = await db
              .from('physical_leads')
              .select('id, is_confirmed, deleted, status, batch_no, course_id')
              .in('id', leadIds.slice(i, i + 150));
            if (data) leads.push(...data);
          }
          for (const l of leads) {
            if (l.deleted || l.status === 'cancelled') continue;
            linkMap.set(String(l.id), {
              is_confirmed: Boolean(l.is_confirmed),
              batchLabel: l.batch_no != null ? `Batch ${l.batch_no}` : 'Assigned Batch',
              batchNo: l.batch_no != null ? String(l.batch_no) : undefined,
              venue: 'GyanHub, Near Eyeplex Mall, New Baneshwor, Kathmandu',
            });
          }
        }

        const eligible: Array<{
          order: any;
          email: string;
          batchLabel: string;
          startDate: string;
          startDateIso: string;
          timing: string;
          venue: string;
          locked: number;
          paid: number;
          remaining: number;
        }> = [];
        const excludedList: Array<{ name: string; email: string; course: string; batch: string; reason: string }> = [];
        const exclusions: Record<string, number> = {
          invalid_or_missing_email: 0,
          booking_status_mismatch: 0,
          payment_status_mismatch: 0,
          course_or_batch_mismatch: 0,
          settled_or_pending_payment: 0,
          unconfirmed_booking_for_a1: 0,
          a1_already_sent_for_course_batch: 0,
          duplicate_email_in_batch: 0,
        };
        const seenEmailOrder = new Set<string>();

        // Preload prior A1 sends (queued/processing/sent/delivered) for strict once-per-(email, course, batch) enforcement
        const priorA1Combos = new Set<string>();
        if (templateSlug === 'a1_booking_confirmed_due') {
          const { data: priorA1 } = await db
            .from('email_jobs')
            .select('recipient_email, variables')
            .eq('template_slug', 'a1_booking_confirmed_due')
            .in('status', ['queued', 'processing', 'sent', 'delivered'])
            .limit(5000);
          for (const j of priorA1 || []) {
            const v = (j.variables || {}) as Record<string, unknown>;
            const key = `${String(j.recipient_email || '').trim().toLowerCase()}::${String(v.course_name || '').trim().toLowerCase()}::${String(v.batch_name || '').trim().toLowerCase()}`;
            priorA1Combos.add(key);
          }
        }

        const recordExcluded = (o: any, batchLbl: string, reason: string) => {
          if (excludedList.length < 60) {
            excludedList.push({
              name: o.full_name || 'Student',
              email: o.email || '(missing)',
              course: o.order_name || 'Course',
              batch: batchLbl,
              reason,
            });
          }
        };

        for (const o of ordersRaw || []) {
          const linkId = mode === 'online' ? o.enrollment_id : o.leads_id;
          const link = linkId ? linkMap.get(String(linkId)) : undefined;
          const isConfirmed = Boolean(link?.is_confirmed);
          const resolvedBatchLabel = ov.batchLabel || link?.batchLabel || 'Assigned Batch';

          if (courseFilter && !(o.order_name || '').toLowerCase().includes(courseFilter)) {
            exclusions.course_or_batch_mismatch++;
            continue;
          }
          if (batchId && link?.batchId && link.batchId !== batchId) {
            exclusions.course_or_batch_mismatch++;
            continue;
          }
          if (batchNo && link?.batchNo !== batchNo) {
            exclusions.course_or_batch_mismatch++;
            continue;
          }

          if (bookingStatus === 'confirmed' && !isConfirmed) {
            exclusions.booking_status_mismatch++;
            recordExcluded(o, resolvedBatchLabel, 'Booking not confirmed');
            continue;
          }
          if (bookingStatus === 'pending' && isConfirmed) {
            exclusions.booking_status_mismatch++;
            recordExcluded(o, resolvedBatchLabel, 'Booking already confirmed');
            continue;
          }

          const locked = Number(o.locked_price ?? 0);
          const paid = Number(o.paid_amount ?? 0);
          const remaining = Math.max(0, Number(o.remaining_amount ?? locked - paid));
          const pending = Number(o.pending_amount ?? 0);

          if (paymentStatus === 'fully_paid' && !(remaining === 0 && paid > 0)) {
            exclusions.payment_status_mismatch++;
            continue;
          }
          if (paymentStatus === 'partially_paid' && !(paid > 0 && remaining > 0)) {
            exclusions.payment_status_mismatch++;
            continue;
          }
          if (paymentStatus === 'unpaid' && !(paid === 0 && remaining > 0)) {
            exclusions.payment_status_mismatch++;
            continue;
          }
          if (paymentStatus === 'outstanding' && !(remaining > 0)) {
            exclusions.payment_status_mismatch++;
            continue;
          }
          if (paymentStatus === 'pending_verification' && !(pending > 0)) {
            exclusions.payment_status_mismatch++;
            continue;
          }

          // Financial safety rules for Payment Reminder (M2)
          if (templateSlug === 'm2_payment_reminder' && (remaining <= 0 || pending > 0)) {
            exclusions.settled_or_pending_payment++;
            recordExcluded(
              o,
              resolvedBatchLabel,
              remaining <= 0 ? 'Already fully paid (NPR 0 due)' : 'Payment proof awaiting verification'
            );
            continue;
          }

          // A1 · Confirmed Booking requires a confirmed admission
          if (templateSlug === 'a1_booking_confirmed_due' && !isConfirmed) {
            exclusions.unconfirmed_booking_for_a1++;
            recordExcluded(o, resolvedBatchLabel, 'Admission not yet confirmed');
            continue;
          }

          const c = classifyEmail(o.email);
          if (c.validity !== 'valid') {
            exclusions.invalid_or_missing_email++;
            recordExcluded(o, resolvedBatchLabel, 'Missing or invalid email address');
            continue;
          }

          // Strict once-per-(recipient, course, batch) deduplication for A1
          const courseLower = String(o.order_name || 'GyanHub Course').trim().toLowerCase();
          const batchLower = resolvedBatchLabel.trim().toLowerCase();
          if (templateSlug === 'a1_booking_confirmed_due') {
            const comboKey = `${c.normalized}::${courseLower}::${batchLower}`;
            if (priorA1Combos.has(comboKey)) {
              exclusions.a1_already_sent_for_course_batch++;
              recordExcluded(o, resolvedBatchLabel, `A1 already sent for ${o.order_name || 'course'} (${resolvedBatchLabel})`);
              continue;
            }
          }

          // Deduplicate broadcasts per recipient email (or per course+batch for A1, per order for M2)
          const dedupKey =
            templateSlug === 'm2_payment_reminder'
              ? `${c.normalized}:${o.id}`
              : templateSlug === 'a1_booking_confirmed_due'
              ? `${c.normalized}:${courseLower}:${batchLower}`
              : c.normalized;
          if (seenEmailOrder.has(dedupKey)) {
            exclusions.duplicate_email_in_batch++;
            recordExcluded(o, resolvedBatchLabel, 'Duplicate email in selection');
            continue;
          }
          seenEmailOrder.add(dedupKey);

          const rawStartIso = ov.startDate || link?.startDate || '';
          eligible.push({
            order: o,
            email: c.normalized,
            batchLabel: resolvedBatchLabel,
            startDateIso: rawStartIso,
            startDate: rawStartIso ? formatBsDate(rawStartIso, { fallback: rawStartIso }) : 'To be announced',
            timing: format24hTimeTo12h(ov.timing || link?.timing || '') || 'As scheduled',
            venue: ov.venue || link?.venue || 'GyanHub, Near Eyeplex Mall, New Baneshwor, Kathmandu',
            locked,
            paid,
            remaining,
          });
        }

        const base = getPublicSiteUrl();
        const escapeHtmlSafe = (s: string) =>
          s
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
        const plainToSafeHtml = (s: string) =>
          s
            .split(/\n{2,}/)
            .map((p) => p.trim())
            .filter(Boolean)
            .map((p) => `<p style="margin:0 0 12px 0;font-size:15px;line-height:1.65;color:#1F2937;">${escapeHtmlSafe(p).replace(/\n/g, '<br/>')}</p>`)
            .join('');

        const hasCustomContent = Boolean(
          (ov.greetingOverride || '').trim() ||
            (ov.mainMessageOverride || '').trim() ||
            (ov.extraParagraphs || '').trim() ||
            (ov.closingOverride || '').trim()
        );

        const buildCustomOverrides = (specObj: any) => {
          if (!hasCustomContent || !specObj) return { html: undefined as string | undefined, text: undefined as string | undefined };
          const partsHtml: string[] = [];
          const partsText: string[] = [];
          if ((ov.greetingOverride || '').trim()) {
            partsHtml.push(plainToSafeHtml(ov.greetingOverride.trim()));
            partsText.push(ov.greetingOverride.trim());
          }
          if ((ov.mainMessageOverride || '').trim()) {
            partsHtml.push(plainToSafeHtml(ov.mainMessageOverride.trim()));
            partsText.push(ov.mainMessageOverride.trim());
          }
          if ((ov.extraParagraphs || '').trim()) {
            partsHtml.push(plainToSafeHtml(ov.extraParagraphs.trim()));
            partsText.push(ov.extraParagraphs.trim());
          }
          // Preserve the structured info card & CTA buttons from the approved template
          const cardStartIdx = String(specObj.html_template).indexOf('<table');
          const preservedTailHtml = cardStartIdx >= 0 ? String(specObj.html_template).slice(cardStartIdx) : '';
          const closingHtml = (ov.closingOverride || '').trim() ? plainToSafeHtml(ov.closingOverride.trim()) : '';
          const html = `${partsHtml.join('\n')}\n${preservedTailHtml}\n${closingHtml}`;
          const text = `${partsText.join('\n\n')}\n\n${specObj.text_template}${(ov.closingOverride || '').trim() ? `\n\n${ov.closingOverride.trim()}` : ''}`;
          return { html, text };
        };

        const buildVars = (item: (typeof eligible)[number]) => {
          const effectiveCourseName = (ov.courseNameOverride || '').trim() || item.order.order_name || 'GyanHub Course';
          const orientDateIso = ov.orientationDate || '';
          const orientStartTime = ov.orientationTime || '19:00';
          const orientEndTime = ov.orientationEndTime || '20:00';
          const orientLabel = formatOrientationDateTimeRange(orientDateIso, orientStartTime, orientEndTime);
          const safeJoinUrl = sanitizeOrientationUrl(ov.orientationLink);
          const safeMapUrl = sanitizeOrientationUrl(ov.mapLink);
          const effectiveInstructions =
            ov.instructions ||
            (mode === 'online'
              ? 'Please join 10 minutes early with a stable internet connection.'
              : 'Please arrive 15 minutes early at GyanHub New Baneshwor.');

          const calInput = {
            courseName: effectiveCourseName,
            batchName: item.batchLabel,
            adDate: orientDateIso || item.startDateIso || '2026-12-28',
            startTime24: orientStartTime,
            endTime24: orientEndTime,
            joinUrl: mode === 'online' ? safeJoinUrl : safeMapUrl,
            venue: mode === 'physical' ? item.venue : undefined,
            instructions: effectiveInstructions,
          };
          const googleCalUrl = buildGoogleCalendarUrl(calInput);
          const icsCalUrl = buildIcsCalendarUrl(base, calInput);
          const joinBtnUrl =
            mode === 'online'
              ? safeJoinUrl || `${base}/dashboard`
              : safeMapUrl || `${base}/company/contact`;

          return {
            student_name: item.order.full_name || 'Student',
            course_name: effectiveCourseName,
            batch_name: item.batchLabel,
            mode: mode === 'physical' ? 'Physical Class' : 'Live Online',
            start_date: item.startDate,
            orientation_datetime: orientLabel,
            venue_or_link:
              mode === 'online'
                ? safeJoinUrl || 'Google Meet link shared in official batch group'
                : `${item.venue}${safeMapUrl ? ` (${safeMapUrl})` : ''}`,
            arrival_instructions: effectiveInstructions,
            join_button_label: mode === 'physical' ? 'View Venue & Directions' : 'Join Orientation',
            join_orientation_url: joinBtnUrl,
            google_calendar_url: googleCalUrl,
            calendar_url: icsCalUrl,
            notice_body:
              ov.noticeBody ||
              `${ov.updateTitle ? `${ov.updateTitle}: ` : ''}${ov.revisedDate ? `Revised schedule: ${formatBsDate(ov.revisedDate)} ${format24hTimeTo12h(ov.revisedTime || '')}. ` : ''}${safeJoinUrl ? `Meeting link: ${safeJoinUrl}. ` : ''}${ov.instructions || ''}`.trim() ||
              'Please review the updated class schedule with GyanHub support.',
            agreed_amount: formatNpr(item.locked),
            received_amount: formatNpr(item.paid),
            outstanding_amount: formatNpr(item.remaining),
            payment_instruction:
              ov.instructions || 'Please complete your remaining balance using the secure button below.',
            orientation_line_html: orientDateIso
              ? `<tr><td style="padding:4px 0;color:#5B6472;">Orientation</td><td style="padding:4px 0;font-weight:600;color:#111827;">${orientLabel}</td></tr>`
              : '',
            orientation_line_text: orientDateIso ? `- Orientation: ${orientLabel}\n` : '',
            activity_record_url: `${base}/customer-record/${item.order.id}`,
            pay_remaining_url:
              item.order.id && item.order.id !== 'sample'
                ? buildShareablePaymentUrl(item.order.id)
                : `${base}/order`,
          };
        };

        const settings = await getEmailSettings();
        const todayKey = new Date().toISOString().slice(0, 10);
        const { data: qRow } = await db
          .from('email_quota_usage')
          .select('used_count')
          .eq('provider', 'resend')
          .eq('period_type', 'day')
          .eq('period_key', todayKey)
          .maybeSingle();
        const remainingQuota = Math.max(0, settings.resend_daily_cap - (qRow?.used_count ?? 0));

        const spec = DEFAULT_TEMPLATE_BY_SLUG.get(templateSlug);
        const customTpl = buildCustomOverrides(spec);
        const sampleItem = eligible[0] || {
          order: { id: 'sample', full_name: 'Aarav Sharma', order_name: courseFilter || 'GyanHub Course' },
          email: 'infogyanhubofficial@gmail.com',
          batchLabel: ov.batchLabel || 'Batch 12',
          startDateIso: ov.startDate || '2026-12-28',
          startDate: formatBsDate(ov.startDate || '2026-12-28'),
          timing: format24hTimeTo12h(ov.timing || '19:00'),
          venue: ov.venue || 'GyanHub, New Baneshwor, Kathmandu',
          locked: 15000,
          paid: 5000,
          remaining: 10000,
        };
        const sampleRendered = spec
          ? renderBrandedEmail({
              subjectTemplate: ov.subjectOverride || spec.subject_template,
              htmlBodyTemplate: customTpl.html || spec.html_template,
              textBodyTemplate: customTpl.text || spec.text_template,
              preheaderTemplate: spec.preheader_template,
              badgeText: spec.badgeText,
              badgeTone: spec.badgeTone,
              senderType: 'transactional',
              includeActivityDisclaimer: spec.includeActivityDisclaimer,
              variables: buildVars(sampleItem),
            })
          : null;

        if (!isSend) {
          return NextResponse.json(
            {
              ok: true,
              eligibleCount: eligible.length,
              excludedCount: Object.values(exclusions).reduce((a, b) => a + b, 0),
              exclusions,
              eligibleRecipients: eligible.slice(0, 50).map((e) => ({
                orderId: e.order.id,
                name: e.order.full_name || 'Student',
                email: e.email,
                course: e.order.order_name || 'Course',
                batch: e.batchLabel,
                remaining: e.remaining,
              })),
              excludedRecipients: excludedList,
              provider: 'resend',
              remainingDailyQuota: remainingQuota,
              quotaWarning:
                eligible.length > remainingQuota
                  ? `Selected audience (${eligible.length}) exceeds today's remaining Resend quota (${remainingQuota}). Excess jobs will queue safely for the next window.`
                  : null,
              samplePreview: sampleRendered,
            },
            { headers: NO_STORE }
          );
        }

        // Support Send Now OR Schedule for Later directly from Bookings & Leads
        const scheduleMode = body.scheduleMode === 'later' ? 'later' : 'now';
        const scheduledAtUtc =
          scheduleMode === 'later' && typeof body.scheduledAtUtc === 'string' && Number.isFinite(Date.parse(body.scheduledAtUtc))
            ? new Date(body.scheduledAtUtc).toISOString()
            : null;
        if (scheduleMode === 'later' && (!scheduledAtUtc || Date.parse(scheduledAtUtc) < Date.now() - 60_000)) {
          return NextResponse.json({ error: 'Please choose a valid future Nepali date and time for scheduling.' }, { status: 400 });
        }

        // Confirmed send or schedule: create campaign audit record + enqueue individual jobs
        const campName = `${spec?.name || templateSlug} (${mode}${courseFilter ? ` · ${courseFilter}` : ''})`;
        const { data: camp } = await db
          .from('email_campaigns')
          .insert({
            name: campName.slice(0, 140),
            template_slug: templateSlug,
            category: 'manual_service',
            sender_type: 'transactional',
            subject_override: ov.subjectOverride || null,
            filters: {
              mode,
              bookingStatus,
              paymentStatus,
              courseFilter,
              batchId,
              batchNo,
              selectedCount: selectedOrderIds.length,
              overrides: ov,
            },
            status: scheduledAtUtc ? 'scheduled' : 'sending',
            scheduled_at: scheduledAtUtc,
            total_recipients: eligible.length,
            excluded_count: Object.values(exclusions).reduce((a, b) => a + b, 0),
            exclusion_summary: exclusions,
            created_by: 'registrar_bookings',
            approved_by: 'registrar_bookings',
            approved_at: new Date().toISOString(),
          })
          .select('id')
          .single();

        let queued = 0;
        let skipped = 0;
        const stamp = Date.now();
        for (const item of eligible) {
          const courseSlug = String(item.order.order_name || 'course').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
          const batchSlug = item.batchLabel.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
          const idempKey =
            templateSlug === 'a1_booking_confirmed_due'
              ? `a1_manual:${item.email}:${courseSlug}:${batchSlug}`
              : templateSlug === 'm2_payment_reminder'
              ? `m2_reminder:${item.order.id}:${scheduledAtUtc ? scheduledAtUtc.slice(0, 10) : todayKey}`
              : `bookings:${camp?.id || stamp}:${item.order.id}`;

          const res = await enqueueEmailJob({
            idempotencyKey: idempKey,
            recipientEmail: item.email,
            recipientName: item.order.full_name,
            purpose: 'transactional',
            campaignId: camp?.id || null,
            templateSlug,
            priority: 15,
            scheduledAt: scheduledAtUtc || undefined,
            sourceEventType: `bookings_${templateSlug}`,
            sourceEventId: item.order.id,
            overrideSubject: ov.subjectOverride || null,
            overrideHtml: customTpl.html || null,
            overrideText: customTpl.text || null,
            variables: buildVars(item),
          });
          if (res.enqueued) queued++;
          else skipped++;
        }

        return NextResponse.json(
          { ok: true, campaignId: camp?.id || null, scheduled: Boolean(scheduledAtUtc), scheduledAtUtc, queued, skipped },
          { headers: NO_STORE }
        );
      }

      case 'manual_compose_preview':
      case 'manual_compose_test':
      case 'manual_compose_send': {
        const isSend = body.action === 'manual_compose_send';
        const isTest = body.action === 'manual_compose_test';
        const source = String(body.source || 'bookings'); // bookings | crm | certificates | campaign | custom
        const templateSlug = String(body.templateSlug || 'm2_payment_reminder');
        const spec = DEFAULT_TEMPLATE_BY_SLUG.get(templateSlug);
        const purpose: 'transactional' | 'marketing' =
          body.purpose === 'marketing' || spec?.sender_type === 'marketing'
            ? 'marketing'
            : 'transactional';
        const mode: 'online' | 'physical' = body.mode === 'physical' ? 'physical' : 'online';
        const ov = (typeof body.overrides === 'object' && body.overrides ? body.overrides : {}) as Record<string, string>;
        const base = getPublicSiteUrl();
        const todayKey = new Date().toISOString().slice(0, 10);

        interface RawCandidate {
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
          syllabusId?: number | null;
          issueDate?: string;
          updateSavedRecord?: boolean;
        }

        const rawCandidates: RawCandidate[] = [];

        if (Array.isArray(body.customRecipients)) {
          for (let i = 0; i < body.customRecipients.length; i++) {
            const r = body.customRecipients[i] || {};
            rawCandidates.push({
              key: String(r.key || `row-${i}`),
              name: String(r.name || 'Student').trim() || 'Student',
              email: String(r.email || '').trim(),
              originalEmail: r.originalEmail ? String(r.originalEmail).trim() : undefined,
              orderId: r.orderId ? String(r.orderId) : undefined,
              sourceTable: r.sourceTable || 'manual',
              recordId: r.recordId ? String(r.recordId) : undefined,
              course: r.course ? String(r.course) : undefined,
              batch: r.batch ? String(r.batch) : undefined,
              locked: r.locked !== undefined ? Number(r.locked) : undefined,
              paid: r.paid !== undefined ? Number(r.paid) : undefined,
              remaining: r.remaining !== undefined ? Number(r.remaining) : undefined,
              pending: r.pending !== undefined ? Number(r.pending) : undefined,
              isConfirmed: r.isConfirmed !== undefined ? Boolean(r.isConfirmed) : true,
              startDateIso: r.startDateIso ? String(r.startDateIso) : undefined,
              timing: r.timing ? String(r.timing) : undefined,
              venue: r.venue ? String(r.venue) : undefined,
              certificateCode: r.certificateCode ? String(r.certificateCode) : undefined,
              certificateUrl: r.certificateUrl ? String(r.certificateUrl) : undefined,
              verifyUrl: r.verifyUrl ? String(r.verifyUrl) : undefined,
              syllabusId: parseValidSyllabusId(r.syllabusId),
              issueDate: r.issueDate ? String(r.issueDate) : undefined,
              updateSavedRecord: Boolean(r.updateSavedRecord),
            });
          }
        } else if (source === 'bookings') {
          const bq = (body.bookingsQuery || body) as Record<string, any>;
          const bMode = bq.mode === 'physical' ? 'physical' : 'online';
          const bStatus = String(bq.bookingStatus || 'all');
          const pStatus = String(bq.paymentStatus || 'all');
          const cFilter = String(bq.courseFilter || '').trim().toLowerCase();
          const bId = bq.batchId ? String(bq.batchId) : '';
          const bNo = bq.batchNo !== undefined && bq.batchNo !== null && String(bq.batchNo) !== '' ? String(bq.batchNo) : '';
          const selIds: string[] = Array.isArray(bq.selectedOrderIds)
            ? bq.selectedOrderIds.map((x: unknown) => String(x)).filter(Boolean)
            : [];

          const orderTypes = bMode === 'physical' ? ['Physical Class'] : ['Online Course', 'enrollment'];
          const ordersRaw: any[] = [];
          if (selIds.length > 0) {
            for (let i = 0; i < selIds.length; i += 150) {
              const { data, error: oErr } = await db
                .from('orders_v2')
                .select('id, full_name, email, order_name, order_type, locked_price, paid_amount, remaining_amount, pending_amount, status, deleted, enrollment_id, leads_id')
                .eq('deleted', false)
                .in('id', selIds.slice(i, i + 150));
              if (oErr) throw oErr;
              if (data) ordersRaw.push(...data);
            }
          } else {
            for (let from = 0; from < 5000; from += 1000) {
              const { data, error: oErr } = await db
                .from('orders_v2')
                .select('id, full_name, email, order_name, order_type, locked_price, paid_amount, remaining_amount, pending_amount, status, deleted, enrollment_id, leads_id')
                .eq('deleted', false)
                .in('order_type', orderTypes)
                .range(from, from + 999);
              if (oErr) throw oErr;
              if (!data || data.length === 0) break;
              ordersRaw.push(...data);
              if (data.length < 1000) break;
            }
          }

          const linkMap = new Map<string, { is_confirmed: boolean; batchLabel: string; batchId?: string; batchNo?: string; startDate?: string; timing?: string; venue?: string }>();
          if (bMode === 'online') {
            const enrIds = Array.from(new Set(ordersRaw.map((o) => o.enrollment_id).filter(Boolean) as string[]));
            const enrs: any[] = [];
            for (let i = 0; i < enrIds.length; i += 150) {
              const { data } = await db.from('enrollments_v2').select('id, is_confirmed, deleted, batch_id').in('id', enrIds.slice(i, i + 150));
              if (data) enrs.push(...data);
            }
            const batchIds = Array.from(new Set(enrs.map((e) => e.batch_id).filter(Boolean) as string[]));
            const batchMap = new Map<string, { batch_no?: string; start_datetime?: string; timing?: string }>();
            for (let i = 0; i < batchIds.length; i += 150) {
              const { data: batches } = await db.from('course_batches_v2').select('id, batch_no, start_datetime, timing').in('id', batchIds.slice(i, i + 150));
              for (const b of batches || []) batchMap.set(String(b.id), b);
            }
            for (const e of enrs) {
              if (e.deleted) continue;
              const b = e.batch_id ? batchMap.get(String(e.batch_id)) : undefined;
              linkMap.set(String(e.id), {
                is_confirmed: Boolean(e.is_confirmed),
                batchLabel: b?.batch_no ? `Batch ${b.batch_no}` : 'Assigned Batch',
                batchId: e.batch_id ? String(e.batch_id) : undefined,
                batchNo: b?.batch_no ? String(b.batch_no) : undefined,
                startDate: b?.start_datetime ? String(b.start_datetime).slice(0, 10) : undefined,
                timing: b?.timing || undefined,
              });
            }
          } else {
            const leadIds = Array.from(new Set(ordersRaw.map((o) => o.leads_id).filter(Boolean) as string[]));
            const leads: any[] = [];
            for (let i = 0; i < leadIds.length; i += 150) {
              const { data } = await db.from('physical_leads').select('id, is_confirmed, deleted, status, batch_no').in('id', leadIds.slice(i, i + 150));
              if (data) leads.push(...data);
            }
            for (const l of leads) {
              if (l.deleted || l.status === 'cancelled') continue;
              linkMap.set(String(l.id), {
                is_confirmed: Boolean(l.is_confirmed),
                batchLabel: l.batch_no != null ? `Batch ${l.batch_no}` : 'Assigned Batch',
                batchNo: l.batch_no != null ? String(l.batch_no) : undefined,
                venue: 'GyanHub, Near Eyeplex Mall, New Baneshwor, Kathmandu',
              });
            }
          }

          for (const o of ordersRaw) {
            const linkId = bMode === 'online' ? o.enrollment_id : o.leads_id;
            const link = linkId ? linkMap.get(String(linkId)) : undefined;
            const isConfirmed = Boolean(link?.is_confirmed);
            const resolvedBatchLabel = ov.batchLabel || link?.batchLabel || 'Assigned Batch';

            if (!selIds.length) {
              if (cFilter && !(o.order_name || '').toLowerCase().includes(cFilter)) continue;
              if (bId && link?.batchId && link.batchId !== bId) continue;
              if (bNo && link?.batchNo !== bNo) continue;
              if (bStatus === 'confirmed' && !isConfirmed) continue;
              if (bStatus === 'pending' && isConfirmed) continue;

              const locked = Number(o.locked_price ?? 0);
              const paid = Number(o.paid_amount ?? 0);
              const remaining = Math.max(0, Number(o.remaining_amount ?? locked - paid));
              const pending = Number(o.pending_amount ?? 0);
              if (pStatus === 'fully_paid' && !(remaining === 0 && paid > 0)) continue;
              if (pStatus === 'partially_paid' && !(paid > 0 && remaining > 0)) continue;
              if (pStatus === 'unpaid' && !(paid === 0 && remaining > 0)) continue;
              if (pStatus === 'outstanding' && !(remaining > 0)) continue;
              if (pStatus === 'pending_verification' && !(pending > 0)) continue;
            }

            const locked = Number(o.locked_price ?? 0);
            const paid = Number(o.paid_amount ?? 0);
            const remaining = Math.max(0, Number(o.remaining_amount ?? locked - paid));
            const pending = Number(o.pending_amount ?? 0);

            rawCandidates.push({
              key: `order:${o.id}`,
              name: o.full_name || 'Student',
              email: o.email || '',
              originalEmail: o.email || '',
              orderId: String(o.id),
              sourceTable: 'orders_v2',
              recordId: String(o.id),
              course: o.order_name || 'GyanHub Course',
              batch: resolvedBatchLabel,
              locked,
              paid,
              remaining,
              pending,
              isConfirmed,
              startDateIso: link?.startDate || '',
              timing: link?.timing || '',
              venue: link?.venue || 'GyanHub, Near Eyeplex Mall, New Baneshwor, Kathmandu',
            });
          }
        } else if (source === 'campaign') {
          const cq = (body.campaignQuery || body) as Record<string, any>;
          const includeScopes = Array.isArray(cq.includeScopes) && cq.includeScopes.length > 0
            ? cq.includeScopes
            : cq.courseFilter
            ? [{ type: 'course', value: String(cq.courseFilter) }]
            : [{ type: purpose === 'marketing' ? 'marketing_subscribers' : 'all_eligible_service' }];
          const resolved = await resolveAudience({
            purpose,
            matchMode: cq.matchMode === 'intersection' ? 'intersection' : 'union',
            includeScopes,
            excludeScopes: Array.isArray(cq.excludeScopes) ? cq.excludeScopes : [],
            manualEmails: Array.isArray(cq.manualEmails) ? cq.manualEmails : [],
          });
          for (let i = 0; i < resolved.eligible.length; i++) {
            const c = resolved.eligible[i];
            rawCandidates.push({
              key: `contact:${c.contactId || c.email || i}`,
              name: c.name || 'Student',
              email: c.email,
              originalEmail: c.email,
              sourceTable: c.contactId ? 'email_contacts' : 'manual',
              recordId: c.contactId || undefined,
              course: String(cq.courseFilter || ov.courseNameOverride || 'GyanHub Course'),
              batch: ov.batchLabel || 'Upcoming Batch',
              isConfirmed: true,
            });
          }
        }

        // Re-verify live orders_v2 balances for any candidates with an orderId (protects against stale client numbers)
        const candidateOrderIds = Array.from(new Set(rawCandidates.map((c) => c.orderId).filter(Boolean) as string[]));
        const liveOrderMap = new Map<string, any>();
        for (let i = 0; i < candidateOrderIds.length; i += 150) {
          const { data: liveOrders } = await db
            .from('orders_v2')
            .select('id, locked_price, paid_amount, remaining_amount, pending_amount, deleted, order_name, full_name')
            .in('id', candidateOrderIds.slice(i, i + 150));
          for (const lo of liveOrders || []) liveOrderMap.set(String(lo.id), lo);
        }

        // Load suppression & consent states for ALL candidate emails (uses exact email_contacts columns — eliminates Postgres 42703!)
        const normalizedLookup = Array.from(
          new Set(
            rawCandidates
              .map((c) => classifyEmail(c.email))
              .filter((cl) => cl.validity === 'valid')
              .map((cl) => cl.normalized)
          )
        );
        const contactStateMap = new Map<
          string,
          { global_suppressed: boolean; validity_status: string; marketing_status: string }
        >();
        for (let i = 0; i < normalizedLookup.length; i += 200) {
          const { data: cRows } = await db
            .from('email_contacts')
            .select('email_normalized, validity_status, marketing_status, global_suppressed')
            .in('email_normalized', normalizedLookup.slice(i, i + 200));
          for (const cr of cRows || []) {
            contactStateMap.set(String(cr.email_normalized).toLowerCase(), {
              global_suppressed: Boolean(cr.global_suppressed),
              validity_status: String(cr.validity_status || 'valid'),
              marketing_status: String(cr.marketing_status || 'unknown'),
            });
          }
        }

        // Load prior one-time sends for A1 / A2 / Certificate Ready enforcement & Send History badges
        interface PriorSendInfo {
          jobId: string;
          sentAt: string;
          sentAtBs: string;
          sentBy: string;
          status: string;
          subject: string;
        }
        const priorOneTimeMap = new Map<string, PriorSendInfo>();
        if (isOneTimeTemplate(templateSlug)) {
          const { data: priorJobs } = await db
            .from('email_jobs')
            .select('id, recipient_email, variables, status, sent_at, created_at, rule_key, source_event_type, initiated_by, subject, one_time_scope_key')
            .eq('template_slug', templateSlug)
            .in('status', ['queued', 'processing', 'sent', 'delivered'])
            .order('created_at', { ascending: false })
            .limit(5000);
          for (const j of priorJobs || []) {
            const v = (j.variables || {}) as Record<string, unknown>;
            const scopeKey =
              j.one_time_scope_key ||
              buildOneTimeScopeKey(
                templateSlug,
                j.recipient_email,
                v.course_name as string | undefined,
                (v.batch_name || v.certificate_number || v.certificate_code) as string | undefined
              );
            if (!scopeKey || priorOneTimeMap.has(scopeKey)) continue;
            const whenIso = j.sent_at || j.created_at;
            priorOneTimeMap.set(scopeKey, {
              jobId: j.id,
              sentAt: whenIso,
              sentAtBs: formatBsDateTime(whenIso),
              sentBy: formatInitiatedByLabel({
                initiatedBy: j.initiated_by,
                ruleKey: j.rule_key,
                sourceEventType: j.source_event_type,
              }),
              status: j.status,
              subject: j.subject || '',
            });
          }
        }

        // Load prior Payment Reminder history for stage-aware M2 eligibility & sequence numbering
        const emailSettingsForPolicy = await getEmailSettings();
        const priorM2JobsByOrder = new Map<string, any[]>();
        const priorReminderByOrder = new Map<string, { count: number; lastAt: string }>();
        const priorReminderByEmail = new Map<string, { count: number; lastAt: string }>();
        if (templateSlug === 'm2_payment_reminder') {
          const { data: priorM2 } = await db
            .from('email_jobs')
            .select('id, source_event_id, recipient_email, status, sent_at, scheduled_at, created_at, variables')
            .eq('template_slug', 'm2_payment_reminder')
            .in('status', ['queued', 'processing', 'sent', 'delivered'])
            .order('created_at', { ascending: false })
            .limit(5000);
          for (const m of priorM2 || []) {
            if (m.source_event_id) {
              const oid = String(m.source_event_id);
              const arr = priorM2JobsByOrder.get(oid) || [];
              arr.push(m);
              priorM2JobsByOrder.set(oid, arr);
            }
            if (m.status === 'sent' || m.status === 'delivered') {
              const whenIso = m.sent_at || m.created_at;
              if (m.source_event_id) {
                const cur = priorReminderByOrder.get(String(m.source_event_id));
                if (!cur) priorReminderByOrder.set(String(m.source_event_id), { count: 1, lastAt: whenIso });
                else cur.count++;
              }
              const em = String(m.recipient_email || '').trim().toLowerCase();
              if (em) {
                const curE = priorReminderByEmail.get(em);
                if (!curE) priorReminderByEmail.set(em, { count: 1, lastAt: whenIso });
                else curE.count++;
              }
            }
          }
        }

        // Map of explicitly confirmed audited "Resend anyway" approvals: { [recipientKey]: { originalJobId, reason } }
        const resendApprovals = (
          typeof body.resendApprovals === 'object' && body.resendApprovals ? body.resendApprovals : {}
        ) as Record<string, { originalJobId?: string; reason?: string }>;

        const eligible: Array<
          RawCandidate & {
            normalizedEmail: string;
            resolvedCourse: string;
            resolvedBatch: string;
            liveLocked: number;
            livePaid: number;
            liveRemaining: number;
            livePending: number;
            priorReminderCount: number;
            lastReminderBs: string | null;
            nextReminderSequence: number;
            nextReminderSuffix: string;
            resendApproval?: { originalJobId?: string; reason: string } | null;
            priorSend?: PriorSendInfo | null;
          }
        > = [];
        const alreadySentList: Array<{
          key: string;
          name: string;
          email: string;
          course: string;
          batch: string;
          priorJobId: string;
          sentAtBs: string;
          sentBy: string;
          status: string;
          subject: string;
          candidate: RawCandidate;
        }> = [];
        const excludedList: Array<{ key: string; name: string; email: string; course: string; batch: string; reason: string }> = [];
        const exclusions: Record<string, number> = {
          invalid_or_missing_email: 0,
          suppressed_or_bounced: 0,
          no_marketing_consent_or_unsubscribed: 0,
          settled_or_pending_payment: 0,
          unconfirmed_booking: 0,
          one_time_already_sent: 0,
          duplicate_email: 0,
        };
        const seenKeys = new Set<string>();

        for (const cand of rawCandidates) {
          const liveOrder = cand.orderId ? liveOrderMap.get(cand.orderId) : undefined;
          const resolvedCourse = (ov.courseNameOverride || '').trim() || cand.course || liveOrder?.order_name || 'GyanHub Course';
          const resolvedBatch = (ov.batchLabel || '').trim() || cand.batch || 'Assigned Batch';
          const liveLocked = liveOrder ? Number(liveOrder.locked_price ?? 0) : Number(cand.locked ?? 0);
          const livePaid = liveOrder ? Number(liveOrder.paid_amount ?? 0) : Number(cand.paid ?? 0);
          const liveRemaining = liveOrder
            ? Math.max(0, Number(liveOrder.remaining_amount ?? liveLocked - livePaid))
            : Math.max(0, Number(cand.remaining ?? liveLocked - livePaid));
          const livePending = liveOrder ? Number(liveOrder.pending_amount ?? 0) : Number(cand.pending ?? 0);

          const cl = classifyEmail(cand.email);
          if (cl.validity !== 'valid') {
            exclusions.invalid_or_missing_email++;
            excludedList.push({ key: cand.key, name: cand.name, email: cand.email || '(missing)', course: resolvedCourse, batch: resolvedBatch, reason: 'Invalid or missing email address' });
            continue;
          }

          const cState = contactStateMap.get(cl.normalized);
          if (cState && (cState.global_suppressed || cState.validity_status !== 'valid')) {
            exclusions.suppressed_or_bounced++;
            excludedList.push({
              key: cand.key,
              name: cand.name,
              email: cl.normalized,
              course: resolvedCourse,
              batch: resolvedBatch,
              reason: cState.global_suppressed ? 'Suppressed (globally blocked)' : `Invalid (${cState.validity_status})`,
            });
            continue;
          }

          if (purpose === 'marketing' && cState && cState.marketing_status !== 'subscribed') {
            exclusions.no_marketing_consent_or_unsubscribed++;
            excludedList.push({
              key: cand.key,
              name: cand.name,
              email: cl.normalized,
              course: resolvedCourse,
              batch: resolvedBatch,
              reason: cState.marketing_status === 'unsubscribed' ? 'Unsubscribed from marketing' : 'No marketing consent',
            });
            continue;
          }

          if (templateSlug === 'm2_payment_reminder' && cand.orderId && (liveRemaining <= 0 || livePending > 0)) {
            exclusions.settled_or_pending_payment++;
            excludedList.push({
              key: cand.key,
              name: cand.name,
              email: cl.normalized,
              course: resolvedCourse,
              batch: resolvedBatch,
              reason: liveRemaining <= 0 ? 'Already fully paid (NPR 0 due)' : 'Payment proof awaiting verification',
            });
            continue;
          }

          if (templateSlug === 'm2_payment_reminder' && cand.orderId) {
            const targetDispatchMs =
              body.scheduleMode === 'later' && typeof body.scheduledAtUtc === 'string' && Number.isFinite(Date.parse(body.scheduledAtUtc))
                ? Date.parse(body.scheduledAtUtc)
                : Date.now();
            const m2Policy = evaluatePaymentReminderEligibility({
              existingJobs: priorM2JobsByOrder.get(cand.orderId) || [],
              cooldownHours: emailSettingsForPolicy.payment_reminder_cooldown_hours,
              nowMs: Date.now(),
              targetDispatchMs,
              formatTime: (iso) => formatBsDateTime(iso, { fallback: iso }),
            });
            if (!m2Policy.eligible) {
              exclusions.payment_reminder_cooldown = (exclusions.payment_reminder_cooldown || 0) + 1;
              excludedList.push({
                key: cand.key,
                name: cand.name,
                email: cl.normalized,
                course: resolvedCourse,
                batch: resolvedBatch,
                reason: m2Policy.plainReason,
              });
              continue;
            }
          }

          if (templateSlug === 'a1_booking_confirmed_due' && cand.isConfirmed === false) {
            exclusions.unconfirmed_booking++;
            excludedList.push({ key: cand.key, name: cand.name, email: cl.normalized, course: resolvedCourse, batch: resolvedBatch, reason: 'Admission not yet confirmed' });
            continue;
          }

          // One-time guard across A1 (Booking Confirmed), A2 (Fully Enrolled), and A5 (Certificate Ready)
          let priorSend: PriorSendInfo | null = null;
          let approvedResend: { originalJobId?: string; reason: string } | null = null;
          if (isOneTimeTemplate(templateSlug)) {
            const scopeKey = buildOneTimeScopeKey(
              templateSlug,
              cl.normalized,
              resolvedCourse,
              templateSlug === 'a5_certificate_ready'
                ? cand.certificateCode || resolvedBatch
                : resolvedBatch
            );
            priorSend = scopeKey ? priorOneTimeMap.get(scopeKey) || null : null;
            if (priorSend) {
              const approval = resendApprovals[cand.key];
              const cleanReason = String(approval?.reason || '').trim();
              if (cleanReason.length >= 3) {
                approvedResend = {
                  originalJobId: approval?.originalJobId || priorSend.jobId,
                  reason: cleanReason,
                };
              } else {
                exclusions.one_time_already_sent++;
                alreadySentList.push({
                  key: cand.key,
                  name: cand.name,
                  email: cl.normalized,
                  course: resolvedCourse,
                  batch: resolvedBatch,
                  priorJobId: priorSend.jobId,
                  sentAtBs: priorSend.sentAtBs,
                  sentBy: priorSend.sentBy,
                  status: priorSend.status,
                  subject: priorSend.subject,
                  candidate: cand,
                });
                excludedList.push({
                  key: cand.key,
                  name: cand.name,
                  email: cl.normalized,
                  course: resolvedCourse,
                  batch: resolvedBatch,
                  reason: `Already sent on ${priorSend.sentAtBs} by ${priorSend.sentBy}`,
                });
                continue;
              }
            }
          }

          const dedupKey =
            templateSlug === 'm2_payment_reminder' && cand.orderId
              ? `${cl.normalized}:${cand.orderId}`
              : isOneTimeTemplate(templateSlug)
              ? `${cl.normalized}:${resolvedCourse.toLowerCase()}:${resolvedBatch.toLowerCase()}`
              : cl.normalized;
          if (seenKeys.has(dedupKey)) {
            exclusions.duplicate_email++;
            excludedList.push({ key: cand.key, name: cand.name, email: cl.normalized, course: resolvedCourse, batch: resolvedBatch, reason: 'Duplicate recipient removed' });
            continue;
          }
          seenKeys.add(dedupKey);

          const remInfo =
            templateSlug === 'm2_payment_reminder'
              ? (cand.orderId ? priorReminderByOrder.get(cand.orderId) : undefined) || priorReminderByEmail.get(cl.normalized)
              : undefined;
          const priorReminderCount = remInfo?.count ?? 0;
          const nextReminderSequence = templateSlug === 'm2_payment_reminder' ? priorReminderCount + 1 : 0;

          eligible.push({
            ...cand,
            normalizedEmail: cl.normalized,
            resolvedCourse,
            resolvedBatch,
            liveLocked,
            livePaid,
            liveRemaining,
            livePending,
            priorReminderCount,
            lastReminderBs: remInfo?.lastAt ? formatBsDateTime(remInfo.lastAt) : null,
            nextReminderSequence,
            nextReminderSuffix: templateSlug === 'm2_payment_reminder' ? getPaymentReminderSuffix(nextReminderSequence) : '',
            resendApproval: approvedResend,
            priorSend,
          });
        }

        // Authoritative syllabus_id & issue_date lookup for certificate emails
        const certSyllabusByCode = new Map<string, { syllabusId: number | null; issueDate: string | null }>();
        if (templateSlug === 'a5_certificate_ready') {
          const codes = Array.from(
            new Set(
              rawCandidates
                .map((r) => String(r.certificateCode || '').trim())
                .filter(Boolean)
            )
          );
          if (codes.length > 0) {
            const { data: certRows } = await db
              .from('certificates')
              .select('certificate_code, syllabus_id, issue_date')
              .in('certificate_code', codes)
              .eq('deleted', false);
            for (const row of certRows || []) {
              if (row.certificate_code) {
                certSyllabusByCode.set(String(row.certificate_code).trim(), {
                  syllabusId: parseValidSyllabusId(row.syllabus_id),
                  issueDate: row.issue_date ? String(row.issue_date).slice(0, 10) : null,
                });
              }
            }
          }
        }

        const customTpl = buildSurgicalTemplateOverride(templateSlug, spec, ov);

        const buildVars = (item: (typeof eligible)[number]) => {
          const orientDateIso = ov.orientationDate || '';
          const orientStartTime = ov.orientationTime || '19:00';
          const orientEndTime = ov.orientationEndTime || '20:00';
          const orientLabel = formatOrientationDateTimeRange(orientDateIso, orientStartTime, orientEndTime);
          const safeJoinUrl = sanitizeOrientationUrl(ov.orientationLink);
          const safeMapUrl = sanitizeOrientationUrl(ov.mapLink);
          const effectiveVenue = ov.venue || item.venue || 'GyanHub, Near Eyeplex Mall, New Baneshwor, Kathmandu';
          const effectiveInstructions =
            ov.instructions ||
            (mode === 'online'
              ? 'Please join 10 minutes early with a stable internet connection.'
              : 'Please arrive 15 minutes early at GyanHub New Baneshwor.');
          const rawStartIso = ov.startDate || item.startDateIso || '';
          const calInput = {
            courseName: item.resolvedCourse,
            batchName: item.resolvedBatch,
            adDate: orientDateIso || rawStartIso || '2026-12-28',
            startTime24: orientStartTime,
            endTime24: orientEndTime,
            joinUrl: mode === 'online' ? safeJoinUrl : safeMapUrl,
            venue: mode === 'physical' ? effectiveVenue : undefined,
            instructions: effectiveInstructions,
          };

          const certMeta = item.certificateCode
            ? certSyllabusByCode.get(item.certificateCode.trim())
            : undefined;
          const resolvedSyllabusId =
            parseValidSyllabusId(item.syllabusId) ?? certMeta?.syllabusId ?? null;
          const resolvedIssueDateIso = item.issueDate
            ? String(item.issueDate).slice(0, 10)
            : certMeta?.issueDate || '';
          const certLinks = buildCertificateEmailVariables({
            certificateCode: item.certificateCode || 'GH-CERT-SAMPLE',
            courseName: item.resolvedCourse,
            issueDateIso: resolvedIssueDateIso || todayKey,
            syllabusId: resolvedSyllabusId,
            candidateDownloadUrl: item.certificateUrl,
            candidateVerifyUrl: item.verifyUrl,
            baseUrl: base,
          });

          return {
            ...(spec?.sample_variables || {}),
            student_name: item.name || 'Student',
            course_name: item.resolvedCourse,
            batch_name: item.resolvedBatch,
            mode: mode === 'physical' ? 'Physical Class' : 'Live Online',
            start_date: rawStartIso ? formatBsDate(rawStartIso, { fallback: rawStartIso }) : 'To be announced',
            orientation_datetime: orientLabel,
            venue_or_link:
              mode === 'online'
                ? safeJoinUrl || 'Google Meet link shared in official batch group'
                : `${effectiveVenue}${safeMapUrl ? ` (${safeMapUrl})` : ''}`,
            arrival_instructions: effectiveInstructions,
            join_button_label: mode === 'physical' ? 'View Venue & Directions' : 'Join Orientation',
            join_orientation_url: mode === 'online' ? safeJoinUrl || `${base}/dashboard` : safeMapUrl || `${base}/company/contact`,
            google_calendar_url: buildGoogleCalendarUrl(calInput),
            calendar_url: buildIcsCalendarUrl(base, calInput),
            agreed_amount: formatNpr(item.liveLocked),
            received_amount: formatNpr(item.livePaid),
            outstanding_amount: formatNpr(item.liveRemaining),
            booking_reference: buildBookingReference(item.orderId),
            fonepay_qr_url: FONEPAY_QR_PREVIEW_URL,
            fonepay_qr_download_url: FONEPAY_QR_DOWNLOAD_URL,
            send_screenshot_mailto: buildPaymentScreenshotMailto({
              studentName: item.name || 'Student',
              courseName: item.resolvedCourse,
              batchName: item.resolvedBatch,
              outstandingAmount: formatNpr(item.liveRemaining),
              bookingReference: buildBookingReference(item.orderId),
            }),
            payment_instruction:
              ov.instructions || 'Please complete your remaining balance using the secure button below.',
            orientation_line_html: orientDateIso
              ? `<tr><td style="padding:4px 0;color:#5B6472;">Orientation</td><td style="padding:4px 0;font-weight:600;color:#111827;">${orientLabel}</td></tr>`
              : '',
            orientation_line_text: orientDateIso ? `- Orientation: ${orientLabel}\n` : '',
            activity_record_url: item.orderId ? `${base}/customer-record/${item.orderId}` : `${base}/dashboard`,
            pay_remaining_url: item.orderId ? buildShareablePaymentUrl(item.orderId) : `${base}/order`,
            certificate_number: item.certificateCode || 'GH-CERT-SAMPLE',
            certificate_code: item.certificateCode || 'GH-CERT-SAMPLE',
            syllabus_id: resolvedSyllabusId ?? undefined,
            issue_date_iso: resolvedIssueDateIso || todayKey,
            issue_date: resolvedIssueDateIso
              ? formatBsDate(resolvedIssueDateIso, { fallback: resolvedIssueDateIso })
              : formatBsDate(todayKey),
            ...certLinks,
          };
        };

        const requestedIdx = Number.isInteger(Number(body.previewRecipientIndex)) ? Number(body.previewRecipientIndex) : 0;
        const safeIdx = eligible.length > 0 ? Math.max(0, Math.min(requestedIdx, eligible.length - 1)) : 0;
        const sampleItem = eligible[safeIdx] || {
          key: 'sample',
          name: 'Aarav Sharma',
          email: 'infogyanhubofficial@gmail.com',
          normalizedEmail: 'infogyanhubofficial@gmail.com',
          resolvedCourse: (ov.courseNameOverride || '').trim() || 'GyanHub Course',
          resolvedBatch: (ov.batchLabel || '').trim() || 'Batch 12',
          liveLocked: 15000,
          livePaid: 5000,
          liveRemaining: 10000,
          livePending: 0,
          priorReminderCount: 0,
          lastReminderBs: null,
          nextReminderSequence: templateSlug === 'm2_payment_reminder' ? 1 : 0,
          nextReminderSuffix: '',
          resendApproval: null,
          priorSend: null,
        };

        const previewSubjectTemplate =
          templateSlug === 'm2_payment_reminder'
            ? applyPaymentReminderSubject(ov.subjectOverride || spec?.subject_template || '', sampleItem.nextReminderSequence || 1)
            : ov.subjectOverride || spec?.subject_template || '';

        if (isTest) {
          const testResult = await sendAllowlistedTestEmail({
            templateSlug,
            recipientEmail: 'infogyanhubofficial@gmail.com',
            variables: buildVars(sampleItem),
            overrideSubject: previewSubjectTemplate || undefined,
            overrideHtml: customTpl.html || undefined,
            overrideText: customTpl.text || undefined,
          });
          return NextResponse.json(
            {
              ok: testResult.outcome === 'accepted',
              provider: testResult.provider,
              outcome: testResult.outcome,
              error: testResult.error,
              result: testResult,
            },
            { headers: NO_STORE }
          );
        }

        const settings = await getEmailSettings();
        const providerName = purpose === 'marketing' ? 'brevo' : 'resend';
        const dailyCap = providerName === 'brevo' ? settings.brevo_daily_cap : settings.resend_daily_cap;
        const { data: qRow } = await db
          .from('email_quota_usage')
          .select('used_count')
          .eq('provider', providerName)
          .eq('period_type', 'day')
          .eq('period_key', todayKey)
          .maybeSingle();
        const remainingQuota = Math.max(0, dailyCap - (qRow?.used_count ?? 0));

        const sampleRendered = spec
          ? renderBrandedEmail({
              subjectTemplate: previewSubjectTemplate || spec.subject_template,
              htmlBodyTemplate: customTpl.html || spec.html_template,
              textBodyTemplate: customTpl.text || spec.text_template,
              preheaderTemplate: spec.preheader_template,
              badgeText: spec.badgeText,
              badgeTone: spec.badgeTone,
              senderType: purpose,
              includeActivityDisclaimer: spec.includeActivityDisclaimer,
              variables: buildVars(sampleItem),
            })
          : null;

        if (!isSend) {
          return NextResponse.json(
            {
              ok: true,
              eligibleCount: eligible.length,
              excludedCount: excludedList.length,
              alreadySentCount: alreadySentList.length,
              exclusions,
              previewRecipientIndex: safeIdx,
              eligibleRecipients: eligible.slice(0, 500).map((e) => ({
                key: e.key,
                orderId: e.orderId,
                sourceTable: e.sourceTable,
                recordId: e.recordId,
                name: e.name,
                email: e.normalizedEmail,
                originalEmail: e.originalEmail || e.normalizedEmail,
                course: e.resolvedCourse,
                batch: e.resolvedBatch,
                locked: e.liveLocked,
                paid: e.livePaid,
                remaining: e.liveRemaining,
                pending: e.livePending,
                isConfirmed: e.isConfirmed,
                startDateIso: e.startDateIso,
                timing: e.timing,
                venue: e.venue,
                certificateCode: e.certificateCode,
                certificateUrl: e.certificateUrl,
                verifyUrl: e.verifyUrl,
                syllabusId: e.syllabusId,
                issueDate: e.issueDate,
                priorReminderCount: e.priorReminderCount,
                lastReminderBs: e.lastReminderBs,
                nextReminderSequence: e.nextReminderSequence,
                nextReminderSuffix: e.nextReminderSuffix,
                resendApproved: Boolean(e.resendApproval),
                resendReason: e.resendApproval?.reason || null,
                priorSend: e.priorSend || null,
              })),
              alreadySentRecipients: alreadySentList.slice(0, 200),
              excludedRecipients: excludedList.slice(0, 150),
              provider: providerName,
              remainingDailyQuota: remainingQuota,
              quotaWarning:
                eligible.length > remainingQuota
                  ? `Selected audience (${eligible.length}) exceeds today's remaining ${providerName} quota (${remainingQuota}). Excess jobs will queue safely for the next window.`
                  : null,
              samplePreview: sampleRendered,
            },
            { headers: NO_STORE }
          );
        }

        // Send or Schedule
        const scheduleMode = body.scheduleMode === 'later' ? 'later' : 'now';
        const scheduledAtUtc =
          scheduleMode === 'later' && typeof body.scheduledAtUtc === 'string' && Number.isFinite(Date.parse(body.scheduledAtUtc))
            ? new Date(body.scheduledAtUtc).toISOString()
            : null;
        if (scheduleMode === 'later' && (!scheduledAtUtc || Date.parse(scheduledAtUtc) < Date.now() - 60_000)) {
          return NextResponse.json({ error: 'Please choose a valid future Nepali date and time for scheduling.' }, { status: 400 });
        }

        // Optional: persist edited email back to saved record ONLY when explicitly opted in per-recipient
        let updatedRecords = 0;
        for (const item of eligible) {
          if (
            item.updateSavedRecord &&
            item.recordId &&
            item.originalEmail &&
            item.normalizedEmail !== item.originalEmail.trim().toLowerCase()
          ) {
            if (item.sourceTable === 'orders_v2') {
              const { error: uErr } = await db.from('orders_v2').update({ email: item.normalizedEmail }).eq('id', item.recordId);
              if (!uErr) updatedRecords++;
            } else if (item.sourceTable === 'certificates') {
              const { error: uErr } = await db.from('certificates').update({ email: item.normalizedEmail }).eq('id', item.recordId);
              if (!uErr) updatedRecords++;
            } else if (item.sourceTable === 'email_contacts') {
              const { error: uErr } = await db
                .from('email_contacts')
                .update({ email_normalized: item.normalizedEmail })
                .eq('id', item.recordId);
              if (!uErr) updatedRecords++;
            }
          }
        }

        const campName =
          String(body.campaignName || '').trim() ||
          `${spec?.name || templateSlug} (${source}${ov.courseNameOverride ? ` · ${ov.courseNameOverride}` : ''})`;
        const { data: camp } = await db
          .from('email_campaigns')
          .insert({
            name: campName.slice(0, 140),
            template_slug: templateSlug,
            category: purpose === 'marketing' ? 'manual_marketing' : 'manual_service',
            sender_type: purpose,
            subject_override: ov.subjectOverride || null,
            html_override: customTpl.html || null,
            text_override: customTpl.text || null,
            filters: {
              source,
              mode,
              overrides: ov,
              recipientEmails: eligible.slice(0, 200).map((e) => e.normalizedEmail),
            },
            status: scheduledAtUtc ? 'scheduled' : 'sending',
            scheduled_for: scheduledAtUtc,
            scheduled_at: scheduledAtUtc,
            total_recipients: eligible.length,
            excluded_count: excludedList.length,
            exclusion_summary: exclusions,
            created_by: `registrar_${source}`,
            approved_by: `registrar_${source}`,
            approved_at: new Date().toISOString(),
          })
          .select('id')
          .single();

        let queued = 0;
        let skipped = 0;
        let failed = 0;
        const sourcePageLabel = formatSourcePageLabel(`manual_${source}_${templateSlug}`);
        const subjectForAudit = previewSubjectTemplate || spec?.subject_template || templateSlug;

        // Record validation / suppression failures for excluded recipients so every failure appears in Email Management -> Failed
        for (const ex of excludedList) {
          const rLow = ex.reason.toLowerCase();
          if (rLow.includes('invalid') || rLow.includes('missing')) {
            failed++;
            await recordEmailFailure({
              recipientEmail: ex.email,
              recipientName: ex.name,
              subject: subjectForAudit,
              templateSlug,
              sourcePage: sourcePageLabel,
              stage: 'validation',
              rawError: ex.reason,
              attempts: 1,
            });
          } else if (rLow.includes('suppressed') || rLow.includes('unsubscribed') || rLow.includes('no marketing consent')) {
            failed++;
            await recordEmailFailure({
              recipientEmail: ex.email,
              recipientName: ex.name,
              subject: subjectForAudit,
              templateSlug,
              sourcePage: sourcePageLabel,
              stage: 'suppressed',
              rawError: ex.reason,
              attempts: 1,
            });
          }
        }

        const stamp = Date.now();
        for (const item of eligible) {
          const courseSlug = item.resolvedCourse.toLowerCase().replace(/[^a-z0-9]+/g, '-');
          const batchSlug = item.resolvedBatch.toLowerCase().replace(/[^a-z0-9]+/g, '-');
          const isAuditedResend = Boolean(item.resendApproval);
          const stageNum = templateSlug === 'm2_payment_reminder' ? Math.min(4, item.nextReminderSequence || 1) : 0;
          const idempKey = isAuditedResend
            ? `resend:${templateSlug}:${item.normalizedEmail}:${stamp}:${item.key}`
            : templateSlug === 'a1_booking_confirmed_due'
            ? `a1_manual:${item.normalizedEmail}:${courseSlug}:${batchSlug}`
            : templateSlug === 'a2_fully_enrolled'
            ? `a2_manual:${item.normalizedEmail}:${courseSlug}:${batchSlug}`
            : templateSlug === 'a5_certificate_ready'
            ? `a5_manual:${item.normalizedEmail}:${item.certificateCode || courseSlug}`
            : templateSlug === 'm2_payment_reminder' && item.orderId
            ? `m2_reminder:${item.orderId}:stage-${stageNum}:w${Math.floor(stamp / 30_000)}`
            : `manual:${camp?.id || stamp}:${item.key}:${item.normalizedEmail}`;

          const itemSubjectOverride =
            templateSlug === 'm2_payment_reminder'
              ? applyPaymentReminderSubject(ov.subjectOverride || spec?.subject_template || '', item.nextReminderSequence || 1)
              : ov.subjectOverride || null;

          const itemVars = {
            ...buildVars(item),
            ...(templateSlug === 'm2_payment_reminder' ? { reminder_stage: stageNum } : {}),
          };

          const res = await enqueueEmailJob({
            idempotencyKey: idempKey,
            recipientEmail: item.normalizedEmail,
            recipientName: item.name,
            purpose,
            campaignId: camp?.id || null,
            templateSlug,
            priority: purpose === 'transactional' ? 15 : 50,
            scheduledAt: scheduledAtUtc || undefined,
            sourceEventType: `manual_${source}_${templateSlug}`,
            sourceEventId: item.orderId || item.recordId || undefined,
            overrideSubject: itemSubjectOverride,
            overrideHtml: customTpl.html || null,
            overrideText: customTpl.text || null,
            variables: itemVars,
            isResendOverride: isAuditedResend,
            initiatedBy: formatInitiatedByLabel({ sourceEventType: `manual_${source}_${templateSlug}` }),
            resendAudit: isAuditedResend
              ? {
                  originalJobId: item.resendApproval?.originalJobId || null,
                  reason: item.resendApproval!.reason,
                  resentBy: formatInitiatedByLabel({ sourceEventType: `manual_${source}_${templateSlug}` }),
                }
              : null,
          });
          if (res.enqueued) {
            queued++;
          } else if (res.reason && res.reason !== 'duplicate') {
            failed++;
            await recordEmailFailure({
              recipientEmail: item.normalizedEmail,
              recipientName: item.name,
              subject: subjectForAudit,
              templateSlug,
              sourcePage: sourcePageLabel,
              stage: res.reason.includes('suppressed') || res.reason.includes('unsubscribed') ? 'suppressed' : 'validation',
              rawError: res.reason,
              attempts: 1,
            });
          } else {
            skipped++;
          }
        }

        return NextResponse.json(
          {
            ok: true,
            campaignId: camp?.id || null,
            scheduled: Boolean(scheduledAtUtc),
            scheduledAtUtc,
            queued,
            skipped,
            failed,
            updatedRecords,
          },
          { headers: NO_STORE }
        );
      }

      case 'inbox_mark_thread': {
        const threadKey = String(body.threadKey || '').trim();
        if (!threadKey) return NextResponse.json({ error: 'Missing threadKey' }, { status: 400 });
        const patch: Record<string, unknown> = {};
        if (typeof body.isRead === 'boolean') patch.is_read = body.isRead;
        if (typeof body.isArchived === 'boolean') patch.is_archived = body.isArchived;
        if (typeof body.needsReply === 'boolean') patch.needs_reply = body.needsReply;
        if (Object.keys(patch).length > 0) {
          await db.from('email_inbox_messages').update(patch).eq('thread_key', threadKey);
        }
        return NextResponse.json({ ok: true }, { headers: NO_STORE });
      }

      case 'inbox_reply': {
        const threadKey = String(body.threadKey || '').trim();
        const toEmail = String(body.toEmail || '').trim();
        const replyText = String(body.replyText || '').trim();
        const fromAlias =
          body.fromAlias === 'info@gyanhub.com.np' ? 'info@gyanhub.com.np' : 'admin@gyanhub.com.np';
        if (!threadKey || !toEmail || !replyText) {
          return NextResponse.json({ error: 'Thread, recipient, and reply message are required.' }, { status: 400 });
        }
        const attachments = Array.isArray(body.attachments)
          ? body.attachments.slice(0, 3).map((a: any) => ({
              filename: String(a.filename || 'attachment').slice(0, 100),
              contentBase64: String(a.contentBase64 || ''),
              contentType: a.contentType ? String(a.contentType) : undefined,
            }))
          : undefined;
        const result = await sendThreadedInboxReply({
          threadKey,
          toEmail,
          toName: body.toName ? String(body.toName) : null,
          fromAlias,
          subject: String(body.subject || 'GyanHub Support'),
          replyText,
          inReplyTo: body.inReplyTo ? String(body.inReplyTo) : null,
          references: body.references ? String(body.references) : null,
          linkedOrderId: body.linkedOrderId ? String(body.linkedOrderId) : null,
          linkedContactId: body.linkedContactId ? String(body.linkedContactId) : null,
          attachments,
          repliedBy: 'Registrar (Inbox)',
        });
        return NextResponse.json(result, { status: result.ok ? 200 : 400, headers: NO_STORE });
      }

      case 'resolve_failure': {
        const ids: string[] = Array.isArray(body.failureIds)
          ? body.failureIds.map((x: unknown) => String(x)).filter(Boolean)
          : body.failureId
          ? [String(body.failureId)]
          : [];
        const note = String(body.note || 'Marked resolved by Registrar').trim().slice(0, 300);
        if (ids.length === 0) return NextResponse.json({ error: 'Missing failureId' }, { status: 400 });

        const nowIso = new Date().toISOString();
        let resolved = 0;
        for (const id of ids) {
          if (id.startsWith('job:')) {
            const jobId = id.slice(4);
            // Record a resolved entry in email_failures so legacy job doesn't reappear
            const { data: job } = await db
              .from('email_jobs')
              .select('id, recipient_email, subject, template_slug, provider, last_error, status, attempts, source_event_type, rule_key, initiated_by')
              .eq('id', jobId)
              .maybeSingle();
            if (job) {
              const ex = explainEmailFailure({ rawError: job.last_error, status: job.status, provider: job.provider });
              await db.from('email_failures').insert({
                job_id: job.id,
                stage: ex.stage,
                source_page: formatSourcePageLabel(job.source_event_type, job.rule_key, job.initiated_by),
                recipient_email: job.recipient_email,
                subject: job.subject,
                template_slug: job.template_slug,
                provider: job.provider,
                raw_error: job.last_error || job.status,
                plain_reason: ex.plainReason,
                recommended_action: ex.recommendedAction,
                attempts: job.attempts || 1,
                is_uncertain: ex.isUncertain,
                resolved_at: nowIso,
                resolved_by: 'Registrar',
                resolution_note: note,
              });
              resolved++;
            }
          } else {
            const { error: uErr } = await db
              .from('email_failures')
              .update({
                resolved_at: nowIso,
                resolved_by: 'Registrar',
                resolution_note: note,
                updated_at: nowIso,
              })
              .eq('id', id);
            if (!uErr) resolved++;
          }
        }
        return NextResponse.json({ ok: true, resolved }, { headers: NO_STORE });
      }

      case 'mark_failure_read': {
        const failureId = String(body.failureId || '').trim();
        if (!failureId) return NextResponse.json({ error: 'Missing failureId' }, { status: 400 });
        const nowIso = new Date().toISOString();
        const actor = commandActor(req);

        if (failureId.startsWith('job:')) {
          const jobId = failureId.slice(4);
          const { data: existing } = await db
            .from('email_failures')
            .select('id')
            .eq('job_id', jobId)
            .is('resolved_at', null)
            .maybeSingle();
          if (existing?.id) {
            await db
              .from('email_failures')
              .update({ read_at: nowIso, read_by: actor })
              .eq('id', existing.id);
          } else {
            const { data: job } = await db
              .from('email_jobs')
              .select('id, recipient_email, recipient_name, subject, template_slug, provider, last_error, status, attempts, source_event_type, rule_key, initiated_by')
              .eq('id', jobId)
              .maybeSingle();
            if (job) {
              const ex = explainEmailFailure({ rawError: job.last_error, status: job.status, provider: job.provider });
              await db.from('email_failures').insert({
                job_id: job.id,
                stage: ex.stage,
                source_page: formatSourcePageLabel(job.source_event_type, job.rule_key, job.initiated_by),
                recipient_email: job.recipient_email,
                recipient_name: job.recipient_name || null,
                subject: job.subject,
                template_slug: job.template_slug,
                provider: job.provider,
                raw_error: job.last_error || job.status,
                plain_reason: ex.plainReason,
                recommended_action: ex.recommendedAction,
                attempts: job.attempts || 1,
                is_uncertain: ex.isUncertain,
                read_at: nowIso,
                read_by: actor,
              });
            }
          }
        } else {
          await db
            .from('email_failures')
            .update({ read_at: nowIso, read_by: actor })
            .eq('id', failureId)
            .is('read_at', null);
        }

        const [{ count: unreadRows }, { data: trackedJobs }, { data: legacyJobs }] = await Promise.all([
          db.from('email_failures').select('id', { count: 'exact', head: true }).is('resolved_at', null).is('read_at', null),
          db.from('email_failures').select('job_id').not('job_id', 'is', null).limit(500),
          db.from('email_jobs').select('id, last_error').in('status', ['failed', 'dead_letter', 'uncertain']).limit(200),
        ]);
        const trackedSet = new Set((trackedJobs || []).map((r: any) => String(r.job_id)).filter(Boolean));
        const legacyUnread = (legacyJobs || []).filter(
          (j: any) => !trackedSet.has(String(j.id)) && !isQuotaDelayedError(j.last_error)
        ).length;

        return NextResponse.json(
          { ok: true, unreadFailures: (unreadRows ?? 0) + legacyUnread },
          { headers: NO_STORE }
        );
      }

      case 'inbox_refetch_attachments': {
        const threadKey = typeof body.threadKey === 'string' ? body.threadKey.trim() : undefined;
        const result = await backfillMissingInboxAttachments({
          threadKey: threadKey || undefined,
          limit: threadKey ? 15 : 10,
        });
        return NextResponse.json(result, { headers: NO_STORE });
      }

      case 'retry_failure': {
        const ids: string[] = Array.isArray(body.failureIds)
          ? body.failureIds.map((x: unknown) => String(x)).filter(Boolean)
          : body.failureId
          ? [String(body.failureId)]
          : [];
        const confirmUncertain = Boolean(body.confirmUncertain);
        if (ids.length === 0) return NextResponse.json({ error: 'Missing failureId' }, { status: 400 });

        let retried = 0;
        let blocked = 0;
        const details: Array<{ id: string; outcome: string; message: string }> = [];

        for (const id of ids) {
          let jobId: string | null = null;
          let failRowId: string | null = null;
          let isUncertain = false;

          if (id.startsWith('job:')) {
            jobId = id.slice(4);
          } else {
            const { data: fRow } = await db.from('email_failures').select('*').eq('id', id).maybeSingle();
            if (!fRow) {
              blocked++;
              details.push({ id, outcome: 'missing', message: 'Failure record not found.' });
              continue;
            }
            failRowId = fRow.id;
            jobId = fRow.job_id || null;
            isUncertain = Boolean(fRow.is_uncertain);
          }

          if (!jobId) {
            blocked++;
            details.push({
              id,
              outcome: 'no_job',
              message: 'No linked email job to retry (e.g. sync or validation failure). Fix the underlying issue or use Edit Address & Retry.',
            });
            continue;
          }

          const { data: job } = await db.from('email_jobs').select('*').eq('id', jobId).maybeSingle();
          if (!job) {
            blocked++;
            details.push({ id, outcome: 'missing_job', message: 'Original email job not found.' });
            continue;
          }

          if ((job.status === 'uncertain' || isUncertain) && !confirmUncertain) {
            blocked++;
            details.push({
              id,
              outcome: 'uncertain_confirm_required',
              message: 'May have been sent, check before retrying.',
            });
            continue;
          }

          // Respect one-time rules: never retry if a sent/delivered sibling already exists for the same one_time_scope_key
          if (job.one_time_scope_key) {
            const { data: priorSent } = await db
              .from('email_jobs')
              .select('id')
              .eq('one_time_scope_key', job.one_time_scope_key)
              .neq('id', job.id)
              .in('status', ['queued', 'processing', 'sent', 'delivered'])
              .limit(1);
            if (priorSent && priorSent.length > 0) {
              blocked++;
              details.push({
                id,
                outcome: 'one_time_already_sent',
                message: 'Blocked: this one-time email was already sent for this person, course, and batch.',
              });
              continue;
            }
          }

          const nowIso = new Date().toISOString();
          await db
            .from('email_jobs')
            .update({
              status: 'queued',
              attempts: 0,
              next_attempt_at: nowIso,
              last_error: null,
              lease_token: null,
              lease_expires_at: null,
              updated_at: nowIso,
            })
            .eq('id', job.id)
            .in('status', ['failed', 'dead_letter', 'uncertain', 'suppressed']);

          if (failRowId) {
            await db
              .from('email_failures')
              .update({
                resolved_at: nowIso,
                resolved_by: 'Registrar',
                resolution_note: 'Re-queued for retry from Failed tab',
                updated_at: nowIso,
              })
              .eq('id', failRowId);
          }
          retried++;
          details.push({ id, outcome: 'retried', message: 'Queued for retry.' });
        }

        return NextResponse.json({ ok: retried > 0 || blocked === 0, retried, blocked, details }, { headers: NO_STORE });
      }

      case 'edit_and_retry_failure': {
        const failureId = String(body.failureId || '').trim();
        const newEmailRaw = String(body.newEmail || '').trim();
        const cl = classifyEmail(newEmailRaw);
        if (!failureId || cl.validity !== 'valid') {
          return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
        }

        let jobId: string | null = null;
        let failRow: any = null;
        if (failureId.startsWith('job:')) {
          jobId = failureId.slice(4);
        } else {
          const { data } = await db.from('email_failures').select('*').eq('id', failureId).maybeSingle();
          failRow = data;
          jobId = data?.job_id || null;
        }

        if (!jobId) {
          return NextResponse.json(
            { error: 'This failure has no linked email job body to resend. Please re-compose from the original page.' },
            { status: 400 }
          );
        }

        const { data: origJob } = await db.from('email_jobs').select('*').eq('id', jobId).maybeSingle();
        if (!origJob) return NextResponse.json({ error: 'Original email job not found.' }, { status: 404 });

        const enq = await enqueueEmailJob({
          idempotencyKey: `edit_retry:${origJob.id}:${cl.normalized}:${Date.now()}`,
          recipientEmail: cl.normalized,
          recipientName: origJob.recipient_name,
          purpose: origJob.purpose === 'marketing' ? 'marketing' : 'transactional',
          campaignId: origJob.campaign_id,
          templateSlug: origJob.template_slug,
          priority: 15,
          sourceEventType: origJob.source_event_type || 'failed_edit_retry',
          sourceEventId: origJob.source_event_id || undefined,
          overrideSubject: origJob.subject || null,
          overrideHtml: origJob.html_body || null,
          overrideText: origJob.text_body || null,
          variables: (origJob.variables || {}) as Record<string, any>,
          initiatedBy: 'Registrar (Failed Tab Edit & Retry)',
        });

        if (!enq.enqueued) {
          return NextResponse.json(
            { ok: false, error: `Could not queue retry for ${cl.normalized}: ${enq.reason}` },
            { status: 400, headers: NO_STORE }
          );
        }

        const nowIso = new Date().toISOString();
        if (failRow?.id) {
          await db
            .from('email_failures')
            .update({
              resolved_at: nowIso,
              resolved_by: 'Registrar',
              resolution_note: `Retried with edited email: ${cl.normalized} (new job ${enq.jobId})`,
              updated_at: nowIso,
            })
            .eq('id', failRow.id);
        }

        return NextResponse.json({ ok: true, newJobId: enq.jobId, recipientEmail: cl.normalized }, { headers: NO_STORE });
      }

      default:
        return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }
  } catch (err: unknown) {
    console.error('[email-management POST] error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Action failed' },
      { status: 500, headers: NO_STORE }
    );
  }
}
