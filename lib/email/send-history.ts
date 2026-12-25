/**
 * Send History rules:
 * - One-time emails: Booking Confirmed (A1), Fully Enrolled (A2), Certificate Ready (A5)
 *   enforced once per (template, recipient_email, course, batch/certificate) unless explicitly
 *   resent with an audited reason.
 * - Payment Reminder (M2) dispatch-time sequence numbering:
 *   1st: normal subject
 *   2nd: "(Second Reminder)"
 *   3rd: "(Third Reminder)"
 *   4th+: "(Last Reminder)"
 */

export const ONE_TIME_TEMPLATE_SLUGS = new Set<string>([
  'a1_booking_confirmed_due',
  'a2_fully_enrolled',
  'a5_certificate_ready',
]);

export function isOneTimeTemplate(slug: string | null | undefined): boolean {
  return Boolean(slug && ONE_TIME_TEMPLATE_SLUGS.has(String(slug).trim().toLowerCase()));
}

/**
 * Canonical scope key matching PostgreSQL Migration 045 backfill & partial unique index.
 */
export function buildOneTimeScopeKey(
  templateSlug: string | null | undefined,
  recipientEmail: string | null | undefined,
  courseName?: string | number | null,
  batchOrCert?: string | number | null
): string | null {
  const slug = String(templateSlug || '').trim().toLowerCase();
  if (!ONE_TIME_TEMPLATE_SLUGS.has(slug)) return null;
  const email = String(recipientEmail || '').trim().toLowerCase();
  if (!email) return null;
  const course = String(courseName ?? '').trim().toLowerCase() || 'general';
  const batch = String(batchOrCert ?? '').trim().toLowerCase() || 'default';
  return `${slug}::${email}::${course}::${batch}`;
}

export function getPaymentReminderSuffix(sequenceNumber: number): string {
  if (!Number.isFinite(sequenceNumber) || sequenceNumber <= 1) return '';
  if (sequenceNumber === 2) return '(Second Reminder)';
  if (sequenceNumber === 3) return '(Third Reminder)';
  return '(Last Reminder)';
}

const EXISTING_REMINDER_SUFFIX_RE = /\s*\((?:Second|Third|Last)\s+Reminder\)\s*$/i;

/**
 * Idempotently appends the exact Payment Reminder sequence suffix at dispatch time
 * (or preview time) without ever double-appending.
 */
export function applyPaymentReminderSubject(baseSubject: string, sequenceNumber: number): string {
  const cleaned = String(baseSubject || '').trim().replace(EXISTING_REMINDER_SUFFIX_RE, '').trim();
  const suffix = getPaymentReminderSuffix(sequenceNumber);
  if (!suffix) return cleaned;
  return `${cleaned} ${suffix}`;
}

export function formatInitiatedByLabel(input: {
  initiatedBy?: string | null;
  ruleKey?: string | null;
  sourceEventType?: string | null;
}): string {
  if (input.initiatedBy && input.initiatedBy.trim()) return input.initiatedBy.trim();
  if (input.ruleKey) return `Automation (${input.ruleKey})`;
  const src = String(input.sourceEventType || '').toLowerCase();
  if (src.includes('bookings')) return 'Registrar (Bookings)';
  if (src.includes('certificates')) return 'Registrar (Certificates)';
  if (src.includes('crm')) return 'Registrar (CRM)';
  if (src.includes('campaign')) return 'Registrar (Email Management)';
  return 'Registrar';
}
