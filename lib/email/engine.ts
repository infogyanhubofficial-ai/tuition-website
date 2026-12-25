import 'server-only';
import crypto from 'node:crypto';
import { registryDatabase } from '@/lib/certificate-registry';
import { classifyEmail } from './normalize';
import { renderBrandedEmail } from './design-system';
import { DEFAULT_TEMPLATE_BY_SLUG } from './default-templates';
import { sendViaProvider, type EmailProviderName } from './providers';
import { dispatchEmailWorker } from './dispatch';
import { buildUnsubscribeUrls } from './tokens';
import { buildShareablePaymentUrl } from './payment-link';
import {
  applyPaymentReminderSubject,
  buildOneTimeScopeKey,
  formatInitiatedByLabel,
  isOneTimeTemplate,
} from './send-history';
import {
  FONEPAY_QR_DOWNLOAD_URL,
  FONEPAY_QR_PREVIEW_URL,
  buildBookingReference,
  buildPaymentScreenshotMailto,
} from './fonepay-qr';
import { buildCertificateEmailVariables } from './certificate-links';
import { recordEmailFailure } from './failures-server';
import { evaluatePaymentReminderEligibility } from './payment-reminder-policy';

export interface EmailSettings {
  id: number;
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
  automation_cutover_at: string;
}

export async function getEmailSettings(): Promise<EmailSettings> {
  const db = registryDatabase();
  const { data, error } = await db.from('email_settings').select('*').eq('id', 1).single();
  if (error || !data) throw new Error('Email settings unavailable');
  return data as EmailSettings;
}

export interface EnqueueJobInput {
  idempotencyKey: string;
  recipientEmail: string;
  recipientName?: string | null;
  purpose: 'transactional' | 'marketing';
  ruleKey?: string | null;
  campaignId?: string | null;
  templateSlug: string;
  variables: Record<string, string | number | null | undefined>;
  priority?: number;
  scheduledAt?: string;
  sourceEventType?: string;
  sourceEventId?: string;
  overrideSubject?: string | null;
  overrideHtml?: string | null;
  overrideText?: string | null;
  isResendOverride?: boolean;
  initiatedBy?: string | null;
  resendAudit?: {
    originalJobId?: string | null;
    reason: string;
    resentBy: string;
  } | null;
}

export async function enqueueEmailJob(input: EnqueueJobInput): Promise<{
  enqueued: boolean;
  jobId?: string;
  reason?: string;
}> {
  const { normalized, validity } = classifyEmail(input.recipientEmail);
  if (validity !== 'valid') {
    await recordEmailFailure({
      campaignId: input.campaignId,
      stage: 'validation',
      sourceEventType: input.sourceEventType,
      ruleKey: input.ruleKey,
      initiatedBy: input.initiatedBy,
      recipientEmail: input.recipientEmail,
      recipientName: input.recipientName,
      subject: input.overrideSubject || input.templateSlug,
      templateSlug: input.templateSlug,
      rawError: `Invalid recipient email (${validity})`,
    });
    return { enqueued: false, reason: `recipient_${validity}` };
  }

  const db = registryDatabase();
  const settings = await getEmailSettings();

  // Look up or create contact record so consent & suppression are authoritative
  let { data: contact } = await db
    .from('email_contacts')
    .select('id, marketing_status, global_suppressed, validity_status')
    .eq('email_normalized', normalized)
    .maybeSingle();

  if (!contact) {
    const { data: created } = await db
      .from('email_contacts')
      .insert({
        email_normalized: normalized,
        display_name: input.recipientName || null,
        validity_status: 'valid',
        marketing_status: 'unknown',
      })
      .select('id, marketing_status, global_suppressed, validity_status')
      .single();
    contact = created;
  }

  if (!contact) return { enqueued: false, reason: 'contact_lookup_failed' };
  if (contact.global_suppressed || contact.validity_status !== 'valid') {
    return { enqueued: false, reason: 'globally_suppressed' };
  }
  if (input.purpose === 'marketing' && contact.marketing_status !== 'subscribed') {
    return { enqueued: false, reason: 'no_marketing_consent' };
  }

  // Enforce 7-day marketing frequency cap
  if (input.purpose === 'marketing' && settings.max_marketing_per_7d > 0) {
    const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
    const { count } = await db
      .from('email_jobs')
      .select('id', { count: 'exact', head: true })
      .eq('contact_id', contact.id)
      .eq('purpose', 'marketing')
      .in('status', ['queued', 'processing', 'sent', 'delivered'])
      .gte('created_at', since);
    if ((count ?? 0) >= settings.max_marketing_per_7d) {
      return { enqueued: false, reason: 'marketing_frequency_cap' };
    }
  }

  // Enforce stage-aware payment reminder cooldown & simultaneous duplicate guard (M2)
  if (input.templateSlug === 'm2_payment_reminder' && input.sourceEventId) {
    const { data: priorM2Jobs } = await db
      .from('email_jobs')
      .select('id, status, sent_at, scheduled_at, created_at, variables')
      .eq('template_slug', 'm2_payment_reminder')
      .eq('source_event_id', input.sourceEventId)
      .order('created_at', { ascending: false })
      .limit(25);

    const requestedStageRaw = input.variables?.reminder_stage ?? input.variables?.reminderStage;
    const requestedStage = Number.isInteger(Number(requestedStageRaw)) ? Number(requestedStageRaw) : null;
    const targetDispatchMs = input.scheduledAt && Number.isFinite(Date.parse(input.scheduledAt))
      ? Date.parse(input.scheduledAt)
      : Date.now();

    const eligibility = evaluatePaymentReminderEligibility({
      existingJobs: (priorM2Jobs || []) as any[],
      requestedStage,
      cooldownHours: settings.payment_reminder_cooldown_hours,
      nowMs: Date.now(),
      targetDispatchMs,
    });

    if (!eligibility.eligible) {
      return { enqueued: false, reason: eligibility.reasonCode };
    }
    // Persist authoritative reminder stage on job variables so stage progression is durable
    if (!input.variables.reminder_stage) {
      input.variables.reminder_stage = eligibility.nextStage;
    }
  }

  // Load latest active template version
  const { data: tpl } = await db
    .from('email_templates')
    .select('*')
    .eq('slug', input.templateSlug)
    .eq('is_active', true)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!tpl) return { enqueued: false, reason: 'template_not_found' };

  const urls = buildUnsubscribeUrls(contact.id, normalized);
  const bookingRef = String(input.variables.booking_reference || buildBookingReference(input.sourceEventId));
  const certVars =
    tpl.slug === 'a5_certificate_ready'
      ? buildCertificateEmailVariables({
          certificateCode: String(
            input.variables.certificate_number || input.variables.certificate_code || ''
          ),
          courseName: String(input.variables.course_name || ''),
          issueDateIso: String(
            input.variables.issue_date_iso || input.variables.issue_date || ''
          ),
          syllabusId: input.variables.syllabus_id,
          candidateDownloadUrl: String(
            input.variables.download_url || input.variables.certificate_download_url || ''
          ),
          candidateVerifyUrl: String(
            input.variables.verify_url || input.variables.certificate_verify_url || ''
          ),
        })
      : {};

  const vars: Record<string, string | number | null | undefined> = {
    ...input.variables,
    ...certVars,
    booking_reference: bookingRef,
    fonepay_qr_url: input.variables.fonepay_qr_url || FONEPAY_QR_PREVIEW_URL,
    fonepay_qr_download_url: input.variables.fonepay_qr_download_url || FONEPAY_QR_DOWNLOAD_URL,
    send_screenshot_mailto:
      input.variables.send_screenshot_mailto ||
      buildPaymentScreenshotMailto({
        studentName: String(input.variables.student_name || input.recipientName || 'Student'),
        courseName: String(input.variables.course_name || 'GyanHub Course'),
        batchName: input.variables.batch_name ? String(input.variables.batch_name) : undefined,
        outstandingAmount: input.variables.outstanding_amount,
        bookingReference: bookingRef,
      }),
    unsubscribe_url: urls.unsubscribeUrl,
    preferences_url: urls.preferencesUrl,
  };

  const spec = DEFAULT_TEMPLATE_BY_SLUG.get(tpl.slug);
  // Ensure Orientation (Google Calendar), Payment Reminder (Fonepay QR + Download + Screenshot mailto),
  // and Certificate Ready (Direct Download + Add to LinkedIn + Dynamic Course Review)
  // automatically use the upgraded branded template even when DB holds an older HTML version.
  const useUpgradedOrientation =
    tpl.slug === 'm1_orientation_reminder' &&
    Boolean(spec) &&
    !String(tpl.html_template || '').includes('{{google_calendar_url}}');
  const useUpgradedPaymentReminder =
    tpl.slug === 'm2_payment_reminder' &&
    Boolean(spec) &&
    !String(tpl.html_template || '').includes('{{fonepay_qr_url}}');
  const useUpgradedCertificate =
    tpl.slug === 'a5_certificate_ready' &&
    Boolean(spec) &&
    !String(tpl.html_template || '').includes('{{linkedin_url}}');
  const useUpgradedSpec =
    useUpgradedOrientation || useUpgradedPaymentReminder || useUpgradedCertificate;

  const rendered = renderBrandedEmail({
    subjectTemplate: input.overrideSubject || tpl.subject_template,
    htmlBodyTemplate: input.overrideHtml || (useUpgradedSpec ? spec!.html_template : tpl.html_template),
    textBodyTemplate: input.overrideText || (useUpgradedSpec ? spec!.text_template : tpl.text_template),
    preheaderTemplate: spec?.preheader_template,
    badgeText: spec?.badgeText,
    badgeTone: spec?.badgeTone,
    senderType: tpl.sender_type === 'marketing' ? 'marketing' : 'transactional',
    includeActivityDisclaimer: spec?.includeActivityDisclaimer ?? false,
    variables: vars,
  });

  const provider: EmailProviderName = input.purpose === 'marketing' ? 'brevo' : 'resend';
  const defaultPriority = input.purpose === 'marketing' ? 80 : 20;
  const oneTimeScopeKey = buildOneTimeScopeKey(
    tpl.slug,
    normalized,
    vars.course_name,
    vars.batch_name || vars.certificate_number || vars.certificate_code
  );
  const initiatedBy = formatInitiatedByLabel({
    initiatedBy: input.initiatedBy,
    ruleKey: input.ruleKey,
    sourceEventType: input.sourceEventType,
  });

  const { data: inserted, error } = await db
    .from('email_jobs')
    .insert({
      idempotency_key: input.idempotencyKey,
      contact_id: contact.id,
      recipient_email: normalized,
      recipient_name: input.recipientName || null,
      purpose: input.purpose,
      provider,
      rule_key: input.ruleKey || null,
      campaign_id: input.campaignId || null,
      template_slug: tpl.slug,
      template_version: tpl.version,
      priority: input.priority ?? defaultPriority,
      subject: rendered.subject,
      html_body: rendered.html,
      text_body: rendered.text,
      variables: vars,
      source_event_type: input.sourceEventType || null,
      source_event_id: input.sourceEventId || null,
      one_time_scope_key: oneTimeScopeKey,
      is_resend_override: Boolean(input.isResendOverride),
      initiated_by: initiatedBy,
      scheduled_at: input.scheduledAt || new Date().toISOString(),
      next_attempt_at: input.scheduledAt || new Date().toISOString(),
    })
    .select('id')
    .single();

  if (error) {
    if (error.code === '23505') {
      const isOneTimeDup = String(error.message || '').includes('uq_email_jobs_one_time_active');
      return { enqueued: false, reason: isOneTimeDup ? 'already_sent_one_time' : 'duplicate_idempotency_key' };
    }
    throw error;
  }

  // Record audited "Resend anyway" entry when explicitly overriding a one-time rule
  if (input.isResendOverride && input.resendAudit && inserted?.id) {
    await db.from('email_resend_audit_log').insert({
      original_job_id: input.resendAudit.originalJobId || null,
      new_job_id: inserted.id,
      template_slug: tpl.slug,
      recipient_email: normalized,
      course_name: vars.course_name ? String(vars.course_name) : null,
      batch_name: vars.batch_name ? String(vars.batch_name) : vars.certificate_number ? String(vars.certificate_number) : null,
      one_time_scope_key: oneTimeScopeKey,
      reason: input.resendAudit.reason.trim().slice(0, 500),
      resent_by: input.resendAudit.resentBy.trim().slice(0, 120),
    });
  }

  if (settings.global_enabled) {
    const scheduledMs = input.scheduledAt ? Date.parse(input.scheduledAt) : Date.now();
    const delaySec = Number.isFinite(scheduledMs)
      ? Math.max(1, Math.ceil((scheduledMs - Date.now()) / 1000))
      : 1;
    const dispatched = await dispatchEmailWorker(
      input.ruleKey || input.templateSlug,
      delaySec <= 3600 ? delaySec : 3600
    );
    // Immediate belt-and-suspenders execution for due automatic rules when queue trigger isn't active
    if (!dispatched && delaySec <= 5 && input.ruleKey) {
      await processEmailQueueSlice(5).catch(() => {});
    }
  }

  return { enqueued: true, jobId: inserted.id };
}

function utcPeriodKeys(now = new Date()) {
  const iso = now.toISOString();
  return { dayKey: iso.slice(0, 10), monthKey: iso.slice(0, 7) };
}

/**
 * Bounded durable worker slice.
 * Respects global kill switch, test allowlist, just-before-send consent/suppression,
 * atomic daily/monthly quota caps, exponential backoff, and uncertain-outcome fencing.
 */
export async function processEmailQueueSlice(limit = 15): Promise<{
  processed: number;
  sent: number;
  suppressed: number;
  deferred: number;
  failed: number;
  skippedGlobalOff?: boolean;
}> {
  const db = registryDatabase();
  const settings = await getEmailSettings();

  if (!settings.global_enabled) {
    return { processed: 0, sent: 0, suppressed: 0, deferred: 0, failed: 0, skippedGlobalOff: true };
  }

  const leaseToken = crypto.randomUUID();
  const { data: jobs, error } = await db.rpc('claim_email_jobs', {
    p_limit: limit,
    p_lease_token: leaseToken,
    p_lease_seconds: 120,
  });

  if (error || !Array.isArray(jobs) || jobs.length === 0) {
    return { processed: 0, sent: 0, suppressed: 0, deferred: 0, failed: 0 };
  }

  const allowlist = new Set((settings.test_allowlist || []).map((e) => e.trim().toLowerCase()));
  let sent = 0;
  let suppressed = 0;
  let deferred = 0;
  let failed = 0;

  for (const job of jobs) {
    // 1. Check test mode allowlist
    if (settings.test_mode && !allowlist.has(String(job.recipient_email).toLowerCase())) {
      await db
        .from('email_jobs')
        .update({
          status: 'suppressed',
          last_error: 'Blocked by test_mode allowlist',
          lease_token: null,
          lease_expires_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', job.id)
        .eq('lease_token', leaseToken);
      await recordEmailFailure({
        jobId: job.id,
        campaignId: job.campaign_id,
        stage: 'suppressed',
        sourceEventType: job.source_event_type,
        ruleKey: job.rule_key,
        initiatedBy: job.initiated_by,
        recipientEmail: job.recipient_email,
        recipientName: job.recipient_name,
        subject: job.subject,
        templateSlug: job.template_slug,
        provider: job.provider,
        rawError: 'Blocked by test_mode allowlist',
        status: 'suppressed',
        attempts: job.attempts || 1,
      });
      suppressed++;
      continue;
    }

    // 2. Check campaign pause/cancel state
    if (job.campaign_id) {
      const { data: camp } = await db
        .from('email_campaigns')
        .select('status')
        .eq('id', job.campaign_id)
        .maybeSingle();
      if (camp?.status === 'cancelled') {
        await db
          .from('email_jobs')
          .update({ status: 'cancelled', lease_token: null, lease_expires_at: null, updated_at: new Date().toISOString() })
          .eq('id', job.id)
          .eq('lease_token', leaseToken);
        suppressed++;
        continue;
      }
      if (camp?.status === 'paused') {
        await db
          .from('email_jobs')
          .update({
            status: 'queued',
            next_attempt_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
            lease_token: null,
            lease_expires_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', job.id)
          .eq('lease_token', leaseToken);
        deferred++;
        continue;
      }
    }

    // 3. Re-check contact consent & global suppression JUST BEFORE SEND (opt-out race guard!)
    if (job.contact_id) {
      const { data: contact } = await db
        .from('email_contacts')
        .select('global_suppressed, marketing_status, validity_status')
        .eq('id', job.contact_id)
        .maybeSingle();

      const blocked =
        !contact ||
        contact.global_suppressed ||
        contact.validity_status !== 'valid' ||
        (job.purpose === 'marketing' && contact.marketing_status !== 'subscribed');

      if (blocked) {
        await db
          .from('email_jobs')
          .update({
            status: 'suppressed',
            last_error: 'Suppressed or unsubscribed before dispatch',
            lease_token: null,
            lease_expires_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', job.id)
          .eq('lease_token', leaseToken);
        suppressed++;
        continue;
      }
    }

    // 3b. Dispatch-time order & eligibility revalidation + one-time guard + Payment Reminder numbering
    let subjectToSend: string = job.subject;
    let htmlToSend: string = job.html_body;
    let textToSend: string = job.text_body;
    let reminderSequence: number | null = null;
    let dispatchSkipReason: string | null = null;

    // One-time dispatch guard across A1, A2, and Certificate Ready (unless explicitly audited resend override)
    if (isOneTimeTemplate(job.template_slug) && !job.is_resend_override) {
      const scopeKey =
        job.one_time_scope_key ||
        buildOneTimeScopeKey(
          job.template_slug,
          job.recipient_email,
          job.variables?.course_name,
          job.variables?.batch_name || job.variables?.certificate_number || job.variables?.certificate_code
        );
      if (scopeKey) {
        const { data: priorSame } = await db
          .from('email_jobs')
          .select('id')
          .eq('one_time_scope_key', scopeKey)
          .neq('id', job.id)
          .in('status', ['sent', 'delivered'])
          .limit(1);
        if (priorSame && priorSame.length > 0) {
          dispatchSkipReason = `Skipped at dispatch: one-time email (${job.template_slug}) already sent for this person, course, and batch`;
        }
      }
    }

    if (
      !dispatchSkipReason &&
      job.source_event_id &&
      ['m2_payment_reminder', 'a1_booking_confirmed_due', 'm1_orientation_reminder'].includes(job.template_slug)
    ) {
      const { data: liveOrder } = await db
        .from('orders_v2')
        .select('id, locked_price, paid_amount, remaining_amount, pending_amount, status, deleted, enrollment_id, leads_id')
        .eq('id', job.source_event_id)
        .maybeSingle();

      if (!liveOrder || liveOrder.deleted || ['cancelled', 'refunded', 'rejected'].includes(String(liveOrder.status || '').toLowerCase())) {
        dispatchSkipReason = 'Skipped at dispatch: order deleted or cancelled';
      } else {
        const liveLocked = Number(liveOrder.locked_price ?? 0);
        const livePaid = Number(liveOrder.paid_amount ?? 0);
        const livePending = Number(liveOrder.pending_amount ?? 0);
        const liveRemaining = Math.max(0, Number(liveOrder.remaining_amount ?? liveLocked - livePaid));

        if (job.template_slug === 'm2_payment_reminder') {
          if (liveRemaining <= 0) {
            dispatchSkipReason = 'Skipped at dispatch: remaining balance already cleared (NPR 0)';
          } else if (livePending > 0) {
            dispatchSkipReason = 'Skipped at dispatch: payment proof already awaiting verification';
          } else {
            // Refresh shareable login-free payment URL right before dispatch so it never expires early
            const freshPayUrl = buildShareablePaymentUrl(liveOrder.id);
            const oldPayUrl = typeof job.variables?.pay_remaining_url === 'string' ? job.variables.pay_remaining_url : '';
            if (oldPayUrl && oldPayUrl !== freshPayUrl) {
              htmlToSend = htmlToSend.split(oldPayUrl).join(freshPayUrl);
              textToSend = textToSend.split(oldPayUrl).join(freshPayUrl);
            }
          }
        } else if (job.template_slug === 'a1_booking_confirmed_due' && !job.is_resend_override) {
          let confirmedNow = false;
          if (liveOrder.enrollment_id) {
            const { data: enr } = await db.from('enrollments_v2').select('is_confirmed, deleted').eq('id', liveOrder.enrollment_id).maybeSingle();
            confirmedNow = Boolean(enr && !enr.deleted && enr.is_confirmed);
          } else if (liveOrder.leads_id) {
            const { data: ld } = await db.from('physical_leads').select('is_confirmed, deleted, status').eq('id', liveOrder.leads_id).maybeSingle();
            confirmedNow = Boolean(ld && !ld.deleted && ld.is_confirmed && ld.status !== 'cancelled');
          }
          if (!confirmedNow) {
            dispatchSkipReason = 'Skipped at dispatch: admission no longer confirmed';
          }
        }
      }
    }

    if (dispatchSkipReason) {
      await db
        .from('email_jobs')
        .update({
          status: 'suppressed',
          last_error: dispatchSkipReason,
          lease_token: null,
          lease_expires_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', job.id)
        .eq('lease_token', leaseToken);
      suppressed++;
      continue;
    }

    // 3c. Dispatch-time Payment Reminder numbering (2nd: "(Second Reminder)", 3rd: "(Third Reminder)", 4th+: "(Last Reminder)")
    if (job.template_slug === 'm2_payment_reminder') {
      let priorCount = 0;
      if (job.source_event_id) {
        const { count } = await db
          .from('email_jobs')
          .select('id', { count: 'exact', head: true })
          .eq('template_slug', 'm2_payment_reminder')
          .eq('source_event_id', job.source_event_id)
          .neq('id', job.id)
          .in('status', ['sent', 'delivered']);
        priorCount = count ?? 0;
      } else {
        const { count } = await db
          .from('email_jobs')
          .select('id', { count: 'exact', head: true })
          .eq('template_slug', 'm2_payment_reminder')
          .eq('recipient_email', job.recipient_email)
          .neq('id', job.id)
          .in('status', ['sent', 'delivered']);
        priorCount = count ?? 0;
      }
      reminderSequence = priorCount + 1;
      subjectToSend = applyPaymentReminderSubject(job.subject, reminderSequence);
    }

    // 4. Atomic quota reservation (zero paid overage + transactional headroom!)
    // Reserve 25 Resend daily sends exclusively for automatic transactional rules (e.g. A2_FULLY_ENROLLED)
    // so large manual campaigns can never starve automatic enrollment confirmations.
    const RESEND_AUTO_HEADROOM = 25;
    const provider: EmailProviderName = job.provider === 'brevo' ? 'brevo' : 'resend';
    const { dayKey, monthKey } = utcPeriodKeys();
    const isAutoRule = Boolean(job.rule_key);
    const rawDailyCap = provider === 'resend' ? settings.resend_daily_cap : settings.brevo_daily_cap;
    const dailyCap =
      provider === 'resend' && !isAutoRule
        ? Math.max(0, rawDailyCap - RESEND_AUTO_HEADROOM)
        : rawDailyCap;
    const monthlyCap = provider === 'resend' ? settings.resend_monthly_cap : settings.brevo_monthly_cap;

    const { data: reserved } = await db.rpc('reserve_email_quota', {
      p_provider: provider,
      p_day_key: dayKey,
      p_month_key: monthKey,
      p_daily_cap: dailyCap,
      p_monthly_cap: monthlyCap,
    });

    if (!reserved) {
      // Postpone until next window; never exceed free quota
      await db
        .from('email_jobs')
        .update({
          status: 'queued',
          attempts: Math.max(0, job.attempts - 1),
          next_attempt_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          last_error: `Deferred: ${provider} daily/monthly cap reached`,
          lease_token: null,
          lease_expires_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', job.id)
        .eq('lease_token', leaseToken);
      deferred++;
      continue;
    }

    // 5. Send via provider
    const unsubscribeUrl =
      job.purpose === 'marketing' && job.contact_id
        ? buildUnsubscribeUrls(job.contact_id, job.recipient_email).unsubscribeUrl
        : undefined;

    const result = await sendViaProvider({
      provider,
      from: job.purpose === 'marketing' ? settings.from_marketing : settings.from_transactional,
      to: job.recipient_email,
      toName: job.recipient_name,
      replyTo: settings.reply_to,
      subject: subjectToSend,
      html: htmlToSend,
      text: textToSend,
      idempotencyKey: job.idempotency_key,
      unsubscribeUrl,
      tags: [job.template_slug],
    });

    await db.from('email_deliveries').insert({
      job_id: job.id,
      provider,
      provider_message_id: result.providerMessageId,
      event_type:
        result.outcome === 'accepted'
          ? 'accepted'
          : result.outcome === 'uncertain'
          ? 'uncertain'
          : 'failed',
      recipient_email: job.recipient_email,
      http_status: result.httpStatus,
      detail: result.error,
    });

    const nowIso = new Date().toISOString();

    if (result.outcome === 'accepted') {
      await db
        .from('email_jobs')
        .update({
          status: 'sent',
          subject: subjectToSend,
          html_body: htmlToSend,
          text_body: textToSend,
          reminder_sequence: reminderSequence,
          provider_message_id: result.providerMessageId,
          sent_at: nowIso,
          last_error: null,
          lease_token: null,
          lease_expires_at: null,
          updated_at: nowIso,
        })
        .eq('id', job.id)
        .eq('lease_token', leaseToken);

      if (job.purpose === 'marketing' && job.contact_id) {
        await db
          .from('email_contacts')
          .update({ last_marketing_sent_at: nowIso, updated_at: nowIso })
          .eq('id', job.contact_id);
      }
      sent++;
    } else if (result.outcome === 'uncertain') {
      // NEVER blindly retry or fail over on timeout/uncertain acceptance!
      await db
        .from('email_jobs')
        .update({
          status: 'uncertain',
          last_error: `Uncertain outcome (needs reconciliation): ${result.error}`,
          lease_token: null,
          lease_expires_at: null,
          updated_at: nowIso,
        })
        .eq('id', job.id)
        .eq('lease_token', leaseToken);
      await recordEmailFailure({
        jobId: job.id,
        campaignId: job.campaign_id,
        stage: 'uncertain',
        sourceEventType: job.source_event_type,
        ruleKey: job.rule_key,
        initiatedBy: job.initiated_by,
        recipientEmail: job.recipient_email,
        recipientName: job.recipient_name,
        subject: subjectToSend,
        templateSlug: job.template_slug,
        provider,
        rawError: `Uncertain outcome: ${result.error || 'timeout'}`,
        status: 'uncertain',
        attempts: job.attempts || 1,
      });
      failed++;
    } else if (result.outcome === 'transient_error' && job.attempts < job.max_attempts) {
      const backoffMs = Math.min(3600_000, 60_000 * 2 ** job.attempts);
      await db
        .from('email_jobs')
        .update({
          status: 'queued',
          next_attempt_at: new Date(Date.now() + backoffMs).toISOString(),
          last_error: result.error,
          lease_token: null,
          lease_expires_at: null,
          updated_at: nowIso,
        })
        .eq('id', job.id)
        .eq('lease_token', leaseToken);
      deferred++;
    } else {
      await db
        .from('email_jobs')
        .update({
          status: 'dead_letter',
          last_error: result.error,
          lease_token: null,
          lease_expires_at: null,
          updated_at: nowIso,
        })
        .eq('id', job.id)
        .eq('lease_token', leaseToken);
      await recordEmailFailure({
        jobId: job.id,
        campaignId: job.campaign_id,
        stage: result.httpStatus === 429 ? 'quota_exhausted' : 'provider_rejected',
        sourceEventType: job.source_event_type,
        ruleKey: job.rule_key,
        initiatedBy: job.initiated_by,
        recipientEmail: job.recipient_email,
        recipientName: job.recipient_name,
        subject: subjectToSend,
        templateSlug: job.template_slug,
        provider,
        rawError: result.error || `HTTP ${result.httpStatus || 'error'}`,
        status: 'dead_letter',
        attempts: job.attempts || 1,
      });
      failed++;
    }
  }

  return { processed: jobs.length, sent, suppressed, deferred, failed };
}

/**
 * Controlled single test send to an allowlisted inbox ONLY (e.g. infogyanhubofficial@gmail.com).
 * Works even when global_enabled is false, strictly enforcing test_allowlist.
 */
export async function sendAllowlistedTestEmail(input: {
  templateSlug: string;
  recipientEmail: string;
  variables?: Record<string, string | number | null | undefined>;
  overrideSubject?: string;
  overrideHtml?: string;
  overrideText?: string;
}) {
  const settings = await getEmailSettings();
  const { normalized, validity } = classifyEmail(input.recipientEmail);
  if (validity !== 'valid') throw new Error('Invalid test recipient email');

  const allowlist = new Set((settings.test_allowlist || []).map((e) => e.trim().toLowerCase()));
  if (!allowlist.has(normalized)) {
    throw new Error('Recipient is not in the approved test allowlist');
  }

  const db = registryDatabase();
  const { data: tpl } = await db
    .from('email_templates')
    .select('*')
    .eq('slug', input.templateSlug)
    .eq('is_active', true)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!tpl) throw new Error('Template not found');

  const provider: EmailProviderName = tpl.sender_type === 'marketing' ? 'brevo' : 'resend';
  const spec = DEFAULT_TEMPLATE_BY_SLUG.get(tpl.slug);
  const useUpgradedOrientation =
    tpl.slug === 'm1_orientation_reminder' &&
    Boolean(spec) &&
    !String(tpl.html_template || '').includes('{{google_calendar_url}}');
  const useUpgradedPaymentReminder =
    tpl.slug === 'm2_payment_reminder' &&
    Boolean(spec) &&
    !String(tpl.html_template || '').includes('{{fonepay_qr_url}}');
  const useUpgradedSpec = useUpgradedOrientation || useUpgradedPaymentReminder;
  const mergedVars = {
    ...(spec?.sample_variables || {}),
    ...(input.variables || {}),
  };
  const rendered = renderBrandedEmail({
    subjectTemplate: `[PILOT] ${input.overrideSubject || tpl.subject_template}`,
    htmlBodyTemplate: input.overrideHtml || (useUpgradedSpec ? spec!.html_template : tpl.html_template),
    textBodyTemplate: input.overrideText || (useUpgradedSpec ? spec!.text_template : tpl.text_template),
    preheaderTemplate: spec?.preheader_template,
    badgeText: spec?.badgeText,
    badgeTone: spec?.badgeTone,
    senderType: tpl.sender_type === 'marketing' ? 'marketing' : 'transactional',
    includeActivityDisclaimer: spec?.includeActivityDisclaimer ?? false,
    variables: mergedVars,
  });

  const result = await sendViaProvider({
    provider,
    from: tpl.sender_type === 'marketing' ? settings.from_marketing : settings.from_transactional,
    to: normalized,
    replyTo: settings.reply_to,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    idempotencyKey: `test:${tpl.slug}:${Date.now()}`,
    tags: ['gh-controlled-test', tpl.slug],
  });

  await db.from('email_deliveries').insert({
    provider,
    provider_message_id: result.providerMessageId,
    event_type: result.outcome === 'accepted' ? 'accepted' : 'failed',
    recipient_email: normalized,
    http_status: result.httpStatus,
    detail: result.error || 'Controlled test send',
    raw_metadata: { templateSlug: tpl.slug, test: true },
  });

  return { provider, ...result };
}
