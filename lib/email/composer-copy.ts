/**
 * Shared plain-text copy defaults, personal-variable safety checks,
 * HTML escaping, and mojibake normalization for the Unified Review & Edit Composer.
 */

export interface ComposerCopyFields {
  subject: string;
  greeting: string;
  mainMessage: string;
  extraParagraphs?: string;
  closing: string;
}

export interface TemplateDefaultCopy extends ComposerCopyFields {
  slug: string;
  label: string;
  purpose: 'transactional' | 'marketing';
  importantVariables: Array<{ token: string; label: string }>;
}

export const TEMPLATE_DEFAULT_COPY: Record<string, TemplateDefaultCopy> = {
  m1_orientation_reminder: {
    slug: 'm1_orientation_reminder',
    label: 'Orientation',
    purpose: 'transactional',
    subject: 'Orientation Details: {{course_name}} ({{batch_name}}) | GyanHub',
    greeting: 'Dear {{student_name}},',
    mainMessage:
      'Your orientation session for {{course_name}} ({{batch_name}}) is scheduled. Please review the session details below and join on time.',
    closing: 'Warm regards,\nGyanHub Academic Team',
    importantVariables: [
      { token: '{{student_name}}', label: 'Student Name' },
      { token: '{{course_name}}', label: 'Course Name' },
      { token: '{{batch_name}}', label: 'Batch Name' },
    ],
  },
  m2_payment_reminder: {
    slug: 'm2_payment_reminder',
    label: 'Remaining Due Payment',
    purpose: 'transactional',
    subject: 'Friendly Reminder: Remaining Fee Balance for {{course_name}} | GyanHub',
    greeting: 'Dear {{student_name}},',
    mainMessage:
      'We hope you are doing well. This is a friendly reminder regarding your remaining fee balance of {{outstanding_amount}} for {{course_name}} ({{batch_name}}). You or your parent/sponsor can complete the payment directly using the secure no-login payment link below.',
    closing: 'Thank you for learning with GyanHub.\nGyanHub Academic Team',
    importantVariables: [
      { token: '{{student_name}}', label: 'Student Name' },
      { token: '{{course_name}}', label: 'Course Name' },
      { token: '{{outstanding_amount}}', label: 'Due Amount' },
    ],
  },
  a1_booking_confirmed_due: {
    slug: 'a1_booking_confirmed_due',
    label: 'A1 · Confirmed Booking',
    purpose: 'transactional',
    subject: 'Booking Confirmed: {{course_name}} ({{batch_name}}) | GyanHub',
    greeting: 'Dear {{student_name}},',
    mainMessage:
      'Your booking for {{course_name}} ({{batch_name}}) has been confirmed! Please find your booking summary and remaining balance details below.',
    closing: 'We look forward to seeing you in class!\nGyanHub Academic Team',
    importantVariables: [
      { token: '{{student_name}}', label: 'Student Name' },
      { token: '{{course_name}}', label: 'Course Name' },
      { token: '{{batch_name}}', label: 'Batch Name' },
    ],
  },
  a2_fully_enrolled: {
    slug: 'a2_fully_enrolled',
    label: 'A2 · Fully Enrolled',
    purpose: 'transactional',
    subject: 'Enrollment Confirmed (Fully Paid): {{course_name}} ({{batch_name}}) | GyanHub',
    greeting: 'Dear {{student_name}},',
    mainMessage:
      'Congratulations! Your full payment for {{course_name}} ({{batch_name}}) has been verified and your enrollment is now complete.',
    closing: 'Welcome to GyanHub!\nGyanHub Academic Team',
    importantVariables: [
      { token: '{{student_name}}', label: 'Student Name' },
      { token: '{{course_name}}', label: 'Course Name' },
    ],
  },
  a3_recording_purchase: {
    slug: 'a3_recording_purchase',
    label: 'A3 · Recording Purchase',
    purpose: 'transactional',
    subject: 'Recording Access Ready: {{course_name}} | GyanHub',
    greeting: 'Dear {{student_name}},',
    mainMessage:
      'Thank you for purchasing {{course_name}}. Your recorded course access is now active in your Student Dashboard.',
    closing: 'Happy learning!\nGyanHub Academic Team',
    importantVariables: [
      { token: '{{student_name}}', label: 'Student Name' },
      { token: '{{course_name}}', label: 'Course Name' },
    ],
  },
  a4_account_welcome: {
    slug: 'a4_account_welcome',
    label: 'A4 · Account Welcome',
    purpose: 'transactional',
    subject: 'Welcome to GyanHub, {{student_name}}!',
    greeting: 'Dear {{student_name}},',
    mainMessage:
      'Welcome to GyanHub! Your student account is ready. You can explore live online classes, physical classes in New Baneshwor, and recorded courses from your dashboard.',
    closing: 'Learn Today, Lead Tomorrow.\nGyanHub Team',
    importantVariables: [{ token: '{{student_name}}', label: 'Student Name' }],
  },
  a5_certificate_ready: {
    slug: 'a5_certificate_ready',
    label: 'Certificate Ready',
    purpose: 'transactional',
    subject: 'Your GyanHub Certificate is Ready: {{course_name}}',
    greeting: 'Dear {{student_name}},',
    mainMessage:
      'Congratulations on successfully completing {{course_name}}! Your official GyanHub certificate is now published and ready to download or verify online.',
    closing: 'Wishing you continued success!\nGyanHub Academic Team',
    importantVariables: [
      { token: '{{student_name}}', label: 'Student Name' },
      { token: '{{course_name}}', label: 'Course Name' },
    ],
  },
  m3_online_marketing: {
    slug: 'm3_online_marketing',
    label: 'Online Course Announcement',
    purpose: 'marketing',
    subject: 'New Live Online Batch: {{course_name}} | GyanHub',
    greeting: 'Dear {{student_name}},',
    mainMessage:
      'Admissions are now open for our upcoming live online batch of {{course_name}}. Learn interactively from experienced instructors with full class recordings included.',
    closing: 'Warm regards,\nGyanHub Team',
    importantVariables: [
      { token: '{{student_name}}', label: 'Student Name' },
      { token: '{{course_name}}', label: 'Course Name' },
    ],
  },
  m4_physical_marketing: {
    slug: 'm4_physical_marketing',
    label: 'Physical Class Announcement',
    purpose: 'marketing',
    subject: 'New Physical Batch at New Baneshwor: {{course_name}} | GyanHub',
    greeting: 'Dear {{student_name}},',
    mainMessage:
      'Seats are now open for our upcoming in-person physical class for {{course_name}} at GyanHub, New Baneshwor, Kathmandu.',
    closing: 'Warm regards,\nGyanHub Team',
    importantVariables: [
      { token: '{{student_name}}', label: 'Student Name' },
      { token: '{{course_name}}', label: 'Course Name' },
    ],
  },
  m5_recorded_marketing: {
    slug: 'm5_recorded_marketing',
    label: 'Recorded Course Announcement',
    purpose: 'marketing',
    subject: 'Learn at Your Own Pace: {{course_name}} Recordings | GyanHub',
    greeting: 'Dear {{student_name}},',
    mainMessage:
      'Study anytime with structured HD recordings and resources for {{course_name}} on GyanHub.',
    closing: 'Warm regards,\nGyanHub Team',
    importantVariables: [
      { token: '{{student_name}}', label: 'Student Name' },
      { token: '{{course_name}}', label: 'Course Name' },
    ],
  },
  m6_schedule_update: {
    slug: 'm6_schedule_update',
    label: 'Schedule Update / Notice',
    purpose: 'transactional',
    subject: 'Important Class Schedule Update: {{course_name}} | GyanHub',
    greeting: 'Dear {{student_name}},',
    mainMessage:
      'Please note the following important schedule update for {{course_name}} ({{batch_name}}).',
    closing: 'Thank you for your cooperation.\nGyanHub Academic Team',
    importantVariables: [
      { token: '{{student_name}}', label: 'Student Name' },
      { token: '{{course_name}}', label: 'Course Name' },
    ],
  },
  m7_reengagement: {
    slug: 'm7_reengagement',
    label: 'General Announcement / Follow-up',
    purpose: 'marketing',
    subject: 'Updates & Upcoming Courses from GyanHub',
    greeting: 'Dear {{student_name}},',
    mainMessage:
      'We have new upcoming live online, physical, and recorded courses at GyanHub tailored to help you advance your engineering and technical skills.',
    closing: 'Warm regards,\nGyanHub Team',
    importantVariables: [{ token: '{{student_name}}', label: 'Student Name' }],
  },
};

export function getDefaultCopyForTemplate(slug: string): TemplateDefaultCopy {
  return (
    TEMPLATE_DEFAULT_COPY[slug] || {
      slug,
      label: slug,
      purpose: 'transactional',
      subject: 'Update from GyanHub',
      greeting: 'Dear {{student_name}},',
      mainMessage: 'Please review the details below from GyanHub.',
      closing: 'Warm regards,\nGyanHub Academic Team',
      importantVariables: [{ token: '{{student_name}}', label: 'Student Name' }],
    }
  );
}

/**
 * Checks whether the user removed any important personal variable tokens
 * across the editable plain-text fields (subject + greeting + mainMessage + extraParagraphs + closing).
 */
export function detectMissingPersonalVariables(
  slug: string,
  fields: ComposerCopyFields
): Array<{ token: string; label: string }> {
  const def = getDefaultCopyForTemplate(slug);
  const combined = [
    fields.subject || '',
    fields.greeting || '',
    fields.mainMessage || '',
    fields.extraParagraphs || '',
    fields.closing || '',
  ].join('\n');

  return def.importantVariables.filter((v) => !combined.includes(v.token));
}

export function escapeHtmlSafe(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function plainTextToSafeHtml(s: string): string {
  return s
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        `<p style="margin:0 0 12px 0;font-size:15px;line-height:1.65;color:#1F2937;">${escapeHtmlSafe(p).replace(
          /\n/g,
          '<br/>'
        )}</p>`
    )
    .join('');
}

/**
 * Fixes common UTF-8 double-encoded mojibake in DB labels (e.g. "A2 Â· Fully Enrolled" -> "A2 · Fully Enrolled").
 */
export function normalizeMojibake(s: string | null | undefined): string {
  if (!s) return '';
  return s
    .replace(/Â·/g, '·')
    .replace(/â€”/g, '—')
    .replace(/â€“/g, '–')
    .replace(/â€™/g, "'")
    .replace(/â€œ/g, '"')
    .replace(/â€\u009d/g, '"');
}
