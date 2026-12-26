import 'server-only';
import { registryDatabase } from '@/lib/certificate-registry';
import { upsertContactWithSource } from './contacts';
import { enqueueEmailJob, getEmailSettings } from './engine';
import { formatNpr, classifyEmail } from './normalize';
import { formatBsDate } from './nepali-date';
import { buildCertificateEmailVariables } from './certificate-links';
import { getPublicSiteUrl } from './tokens';
import { buildShareablePaymentUrl } from './payment-link';

async function isRuleActive(ruleKey: string): Promise<boolean> {
  try {
    const db = registryDatabase();
    const { data: settings } = await db.from('email_settings').select('global_enabled').eq('id', 1).maybeSingle();
    if (!settings?.global_enabled) return false;
    const { data: rule } = await db
      .from('email_automation_rules')
      .select('enabled')
      .eq('rule_key', ruleKey)
      .maybeSingle();
    return Boolean(rule?.enabled);
  } catch {
    return false;
  }
}

async function markRuleTriggered(ruleKey: string) {
  try {
    await registryDatabase()
      .from('email_automation_rules')
      .update({ last_triggered_at: new Date().toISOString() })
      .eq('rule_key', ruleKey);
  } catch {
    // non-fatal
  }
}

/**
 * A1 (Confirmed Booking with Due) & A2 (Fully Enrolled)
 * Evaluated mutually exclusively after committed confirmation or payment verification.
 * Never throws into admission/payment verification flows.
 */
export async function emitAdmissionMilestoneEmail(orderId: string): Promise<void> {
  try {
    const db = registryDatabase();
    const settings = await getEmailSettings();

    const { data: order } = await db
      .from('orders_v2')
      .select('id, full_name, email, order_name, order_type, locked_price, paid_amount, remaining_amount, pending_amount, status, deleted, enrollment_id, leads_id, created_at, updated_at')
      .eq('id', orderId)
      .eq('deleted', false)
      .maybeSingle();

    if (!order || !order.email) return;

    // Collect contact as service source even while automations are OFF
    await upsertContactWithSource({
      email: order.email,
      displayName: order.full_name,
      studentName: order.full_name,
      sourceType: order.order_type === 'recording' ? 'recording_order' : 'order',
      sourceRecordId: order.id,
      courseRef: order.order_name,
      explicitMarketingConsent: false,
    });

    // Cutover protection: never fire automated emails while global_enabled is OFF
    // or for historical records whose latest update predates automation_cutover_at.
    if (!settings.global_enabled) return;
    const cutoverMs = Date.parse(settings.automation_cutover_at || '');
    const eventMs = Date.parse(order.updated_at || order.created_at || '');
    if (Number.isFinite(cutoverMs) && Number.isFinite(eventMs) && eventMs < cutoverMs) {
      return;
    }

    const locked = Number(order.locked_price ?? 0);
    const paid = Number(order.paid_amount ?? 0);
    const pending = Number(order.pending_amount ?? 0);
    const remaining = Math.max(0, Number(order.remaining_amount ?? locked - paid));
    const statusLower = String(order.status || '').toLowerCase();
    const isRejectedOrCancelled = ['rejected', 'cancelled', 'refunded'].includes(statusLower);

    if (isRejectedOrCancelled) return;

    // Check A3 (Recording Purchase)
    if (order.order_type === 'recording') {
      if (paid > 0 && remaining === 0 && pending === 0) {
        if (await isRuleActive('A3_RECORDING_PURCHASE')) {
          const base = getPublicSiteUrl();
          await enqueueEmailJob({
            idempotencyKey: `a3:order:${order.id}`,
            recipientEmail: order.email,
            recipientName: order.full_name,
            purpose: 'transactional',
            ruleKey: 'A3_RECORDING_PURCHASE',
            templateSlug: 'a3_recording_purchase',
            priority: 15,
            sourceEventType: 'recording_purchase',
            sourceEventId: order.id,
            variables: {
              student_name: order.full_name || 'Student',
              recording_or_package_name: order.order_name || 'Recorded Course',
              received_amount: formatNpr(paid),
              access_terms: 'Active in your GyanHub Student Dashboard',
              recordings_url: `${base}/dashboard`,
              activity_record_url: `${base}/customer-record/${order.id}`,
            },
          });
          await markRuleTriggered('A3_RECORDING_PURCHASE');
        }
      }
      return;
    }

    // Online or Physical admission confirmation check
    let isConfirmed = false;
    let batchName = 'Assigned Batch';
    let startDate = 'To be announced';
    const mode = order.order_type === 'Physical Class' ? 'Physical Class' : 'Live Online';

    if (order.enrollment_id) {
      const { data: enr } = await db
        .from('enrollments_v2')
        .select('id, is_confirmed, deleted, batch_id')
        .eq('id', order.enrollment_id)
        .eq('deleted', false)
        .maybeSingle();
      if (!enr?.is_confirmed) return;
      isConfirmed = true;
      if (enr.batch_id) {
        const { data: batch } = await db
          .from('course_batches_v2')
          .select('batch_no, start_datetime')
          .eq('id', enr.batch_id)
          .maybeSingle();
        if (batch?.batch_no) batchName = `Batch ${batch.batch_no}`;
        if (batch?.start_datetime) startDate = formatBsDate(String(batch.start_datetime).slice(0, 10), { fallback: 'To be announced' });
      }
    } else if (order.leads_id) {
      const { data: lead } = await db
        .from('physical_leads')
        .select('id, is_confirmed, deleted, status, batch_no, course_id')
        .eq('id', order.leads_id)
        .eq('deleted', false)
        .maybeSingle();
      if (!lead?.is_confirmed || ['cancelled', 'refunded', 'rejected'].includes(String(lead.status || '').toLowerCase())) return;
      isConfirmed = true;
      if (lead.batch_no) batchName = `Batch ${lead.batch_no}`;
    }

    if (!isConfirmed) return;

    const base = getPublicSiteUrl();
    const recordUrl = `${base}/customer-record/${order.id}`;
    const payUrl = buildShareablePaymentUrl(order.id);
    const courseName = order.order_name || 'GyanHub Course';

    // Evaluate A2 (Fully Enrolled) FIRST — never send both A1 and A2 on initial full payment!
    // Authoritative check: confirmed admission, remaining === 0, paid >= locked (>0), pending === 0 (never on unverified screenshot).
    if (remaining === 0 && paid > 0 && paid >= locked && pending === 0) {
      if (await isRuleActive('A2_FULLY_ENROLLED')) {
        const { normalized } = classifyEmail(order.email);
        // Secondary durable dedup across confirmed admission / course / batch combination
        if (normalized) {
          const { data: prior } = await db
            .from('email_jobs')
            .select('id, variables')
            .eq('rule_key', 'A2_FULLY_ENROLLED')
            .eq('recipient_email', normalized)
            .in('status', ['queued', 'processing', 'sent', 'delivered'])
            .limit(20);
          const alreadySentForCombo = (prior || []).some((j: any) => {
            const v = j.variables || {};
            return (
              String(v.course_name || '').trim().toLowerCase() === courseName.trim().toLowerCase() &&
              String(v.batch_name || '').trim().toLowerCase() === batchName.trim().toLowerCase()
            );
          });
          if (alreadySentForCombo) {
            await markRuleTriggered('A2_FULLY_ENROLLED');
            return;
          }
        }

        const enq = await enqueueEmailJob({
          idempotencyKey: `a2:order:${order.id}`,
          recipientEmail: order.email,
          recipientName: order.full_name,
          purpose: 'transactional',
          ruleKey: 'A2_FULLY_ENROLLED',
          templateSlug: 'a2_fully_enrolled',
          priority: 10,
          sourceEventType: 'fully_enrolled',
          sourceEventId: order.id,
          variables: {
            student_name: order.full_name || 'Student',
            course_name: courseName,
            batch_name: batchName,
            start_date: startDate,
            received_amount: formatNpr(paid),
            activity_record_url: recordUrl,
            whatsapp_guidance:
              'If you have not been added to the official WhatsApp group within 24 hours of the course start date, please WhatsApp us at 9763695665.',
          },
        });
        if (enq.enqueued || enq.reason === 'duplicate_idempotency_key') {
          await markRuleTriggered('A2_FULLY_ENROLLED');
        }
      }
      return;
    }

    // Evaluate A1 (Confirmed Booking with Outstanding Balance)
    if (remaining > 0) {
      if (await isRuleActive('A1_BOOKING_CONFIRMED_DUE')) {
        await enqueueEmailJob({
          idempotencyKey: `a1:order:${order.id}`,
          recipientEmail: order.email,
          recipientName: order.full_name,
          purpose: 'transactional',
          ruleKey: 'A1_BOOKING_CONFIRMED_DUE',
          templateSlug: 'a1_booking_confirmed_due',
          priority: 10,
          sourceEventType: 'booking_confirmed_due',
          sourceEventId: order.id,
          variables: {
            student_name: order.full_name || 'Student',
            course_name: order.order_name || 'GyanHub Course',
            batch_name: batchName,
            mode,
            start_date: startDate,
            orientation_line_html: '',
            orientation_line_text: '',
            agreed_amount: formatNpr(locked),
            received_amount: formatNpr(paid),
            outstanding_amount: formatNpr(remaining),
            payment_instruction: 'Please complete your remaining balance using the secure link below.',
            activity_record_url: recordUrl,
            pay_remaining_url: payUrl,
          },
        });
        await markRuleTriggered('A1_BOOKING_CONFIRMED_DUE');
      }
    }
  } catch (err) {
    console.error('[email-automation] emitAdmissionMilestoneEmail non-fatal error:', err);
  }
}

/**
 * A4 · New Account Welcome (first verified login after cutover ONLY, never on repeat logins).
 */
export async function emitAccountWelcomeEmail(input: {
  userId: string;
  email: string;
  name?: string | null;
  createdAt?: string | null;
  explicitMarketingOptIn?: boolean;
}): Promise<void> {
  try {
    await upsertContactWithSource({
      email: input.email,
      displayName: input.name,
      studentName: input.name,
      sourceType: 'auth_user',
      sourceRecordId: input.userId,
      explicitMarketingConsent: Boolean(input.explicitMarketingOptIn),
      consentSource: input.explicitMarketingOptIn ? 'signup_opt_in' : undefined,
      consentEvidence: input.explicitMarketingOptIn ? 'explicit_signup_checkbox' : undefined,
    });

    const settings = await getEmailSettings();
    if (!settings.global_enabled) return;
    if (input.createdAt && Date.parse(input.createdAt) < Date.parse(settings.automation_cutover_at)) {
      return; // Historical account before cutover — do not send!
    }
    if (!(await isRuleActive('A4_ACCOUNT_WELCOME'))) return;

    const base = getPublicSiteUrl();
    const subscriptionNotice = input.explicitMarketingOptIn
      ? 'You are subscribed to upcoming exciting offers and course updates from GyanHub.'
      : 'Want batch dates and upcoming offers? You can opt in anytime from your email preferences below.';

    await enqueueEmailJob({
      idempotencyKey: `a4:user:${input.userId}`,
      recipientEmail: input.email,
      recipientName: input.name,
      purpose: 'transactional',
      ruleKey: 'A4_ACCOUNT_WELCOME',
      templateSlug: 'a4_account_welcome',
      priority: 30,
      sourceEventType: 'account_welcome',
      sourceEventId: input.userId,
      variables: {
        student_name: input.name || 'Learner',
        dashboard_url: `${base}/dashboard`,
        website_url: base,
        subscription_notice: subscriptionNotice,
      },
    });
    await markRuleTriggered('A4_ACCOUNT_WELCOME');
  } catch (err) {
    console.error('[email-automation] emitAccountWelcomeEmail non-fatal error:', err);
  }
}

/**
 * A5 · Certificate Ready (genuinely new issuance with verified image upload ONLY;
 * never sends on regeneration, retry, or revoked/deleted records).
 */
export async function emitCertificateReadyEmail(certificateId: number, isRegeneration: boolean): Promise<void> {
  try {
    if (isRegeneration) return; // Never re-email on image regeneration!

    const db = registryDatabase();
    const { data: cert } = await db
      .from('certificates')
      .select('id, certificate_code, name, email, syllabus_id, syllabus_name, issue_date, status, deleted, certificate_image')
      .eq('id', certificateId)
      .eq('deleted', false)
      .maybeSingle();

    const normalizedStatus = String(cert?.status || '').trim().toLowerCase();
    if (!cert || !cert.email || !['active', 'valid'].includes(normalizedStatus) || !cert.certificate_image) return;

    await upsertContactWithSource({
      email: cert.email,
      displayName: cert.name,
      studentName: cert.name,
      sourceType: 'certificate',
      sourceRecordId: String(cert.id),
      courseRef: cert.syllabus_name,
      explicitMarketingConsent: false,
    });

    if (!(await isRuleActive('A5_CERTIFICATE_READY'))) return;

    const base = getPublicSiteUrl();
    const issueDateIso = cert.issue_date ? String(cert.issue_date).slice(0, 10) : '';
    const certLinks = buildCertificateEmailVariables({
      certificateCode: cert.certificate_code,
      courseName: cert.syllabus_name || 'GyanHub Course',
      issueDateIso,
      syllabusId: cert.syllabus_id,
      baseUrl: base,
    });

    await enqueueEmailJob({
      idempotencyKey: `a5:cert:${cert.id}`,
      recipientEmail: cert.email,
      recipientName: cert.name,
      purpose: 'transactional',
      ruleKey: 'A5_CERTIFICATE_READY',
      templateSlug: 'a5_certificate_ready',
      priority: 25,
      sourceEventType: 'certificate_ready',
      sourceEventId: String(cert.id),
      variables: {
        student_name: cert.name || 'Student',
        course_name: cert.syllabus_name || 'GyanHub Course',
        certificate_number: cert.certificate_code,
        certificate_code: cert.certificate_code,
        syllabus_id: cert.syllabus_id ?? undefined,
        issue_date_iso: issueDateIso,
        issue_date: issueDateIso ? formatBsDate(issueDateIso) : '',
        ...certLinks,
      },
    });
    await markRuleTriggered('A5_CERTIFICATE_READY');
  } catch (err) {
    console.error('[email-automation] emitCertificateReadyEmail non-fatal error:', err);
  }
}

/**
 * Safety-net background sweep for A2 · Fully Enrolled.
 * Scans post-cutover confirmed admissions whose authoritative DB remaining balance is NPR 0
 * and enqueues any missed A2 job idempotently (never backfills historical pre-cutover rows).
 */
export async function sweepEligibleFullyPaidAdmissions(limit = 25): Promise<{
  checked: number;
  enqueued: number;
  skipped: number;
}> {
  try {
    const db = registryDatabase();
    const settings = await getEmailSettings();
    if (!settings.global_enabled) return { checked: 0, enqueued: 0, skipped: 0 };
    if (!(await isRuleActive('A2_FULLY_ENROLLED'))) return { checked: 0, enqueued: 0, skipped: 0 };

    const cutoverIso = settings.automation_cutover_at;
    if (!cutoverIso) return { checked: 0, enqueued: 0, skipped: 0 };

    const { data: candidates } = await db
      .from('orders_v2')
      .select('id, updated_at, created_at')
      .eq('deleted', false)
      .eq('remaining_amount', 0)
      .eq('pending_amount', 0)
      .gt('paid_amount', 0)
      .neq('order_type', 'recording')
      .gte('updated_at', cutoverIso)
      .order('updated_at', { ascending: false })
      .limit(limit);

    if (!candidates || candidates.length === 0) {
      return { checked: 0, enqueued: 0, skipped: 0 };
    }

    // Filter out orders that already have an A2 job in email_jobs
    const keys = candidates.map((c: any) => `a2:order:${c.id}`);
    const { data: existing } = await db
      .from('email_jobs')
      .select('idempotency_key')
      .in('idempotency_key', keys);
    const seen = new Set((existing || []).map((e: any) => e.idempotency_key));

    let enqueued = 0;
    let skipped = 0;
    for (const cand of candidates) {
      if (seen.has(`a2:order:${cand.id}`)) {
        skipped++;
        continue;
      }
      await emitAdmissionMilestoneEmail(cand.id);
      enqueued++;
    }
    if (enqueued > 0) {
      await markRuleTriggered('A2_FULLY_ENROLLED');
    }
    return { checked: candidates.length, enqueued, skipped };
  } catch (err) {
    console.error('[email-automation] sweepEligibleFullyPaidAdmissions error:', err);
    return { checked: 0, enqueued: 0, skipped: 0 };
  }
}
