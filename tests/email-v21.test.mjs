import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatBsDate,
  format24hTimeTo12h,
  formatBsDateTime,
  formatOrientationDateTimeRange,
  bsPartsToAdIsoDate,
  bsDateAnd12hTimeToUtcIso,
  dateToBsParts,
  getDaysInBsMonth,
} from '../lib/email/nepali-date.ts';
import {
  buildGoogleCalendarUrl,
  buildIcsCalendarUrl,
  sanitizeOrientationUrl,
} from '../lib/email/google-calendar.ts';
import { DEFAULT_TEMPLATE_BY_SLUG } from '../lib/email/default-templates.ts';

test('Nepali calendar (Bikram Sambat) conversions and English/Nepali formatting are accurate', () => {
  // 2026-12-24 AD is Poush 9, 2083 (Thursday)
  assert.equal(formatBsDate('2026-12-24'), 'Poush 9, 2083 (Thursday)');
  assert.equal(formatBsDate('2026-12-24', { script: 'ne' }), 'पौष ९ गते, २०८३ (बिहीबार)');
  assert.equal(bsPartsToAdIsoDate(2083, 9, 9), '2026-12-24');
  // Reject invalid day in BS month
  assert.equal(bsPartsToAdIsoDate(2083, 9, 32), null);
  const days = getDaysInBsMonth(2083, 9);
  assert.ok(days >= 29 && days <= 32);

  // Round-trip UTC timestamp across Nepal UTC+05:45 boundary (2026-12-23T18:30:00Z = 2026-12-24 00:15 AM NPT = Poush 9, 2083)
  const parts = dateToBsParts('2026-12-23T18:30:00.000Z');
  assert.deepEqual(parts, { year: 2083, month: 9, day: 9, weekday: 4 });
});

test('12-hour AM/PM Nepal time formatting and BS scheduling UTC conversion', () => {
  assert.equal(format24hTimeTo12h('20:00'), '8:00 PM');
  assert.equal(format24hTimeTo12h('21:30'), '9:30 PM');
  assert.equal(format24hTimeTo12h('07:30'), '7:30 AM');
  assert.equal(format24hTimeTo12h('00:05'), '12:05 AM');
  assert.equal(format24hTimeTo12h('12:00'), '12:00 PM');
  assert.equal(format24hTimeTo12h('20:00 NPT'), '8:00 PM');

  // Poush 9, 2083 at 8:00 PM NPT -> 2026-12-24T14:15:00.000Z
  const utc = bsDateAnd12hTimeToUtcIso(2083, 9, 9, 8, 0, 'PM');
  assert.equal(utc, '2026-12-24T14:15:00.000Z');
  assert.equal(formatBsDateTime(utc), 'Poush 9, 2083 (Thursday), 8:00 PM');
});

test('All Registrar /gh-command pages include Email Management navigation', () => {
  const pages = [
    'app/gh-command/CommandClient.tsx',
    'app/gh-command/batches/CommandClient.tsx',
    'app/gh-command/bookings/CommandClient.tsx',
    'app/gh-command/certificate/CommandClient.tsx',
    'app/gh-command/crm/CommandClient.tsx',
    'app/gh-command/orders/CommandClient.tsx',
    'app/gh-command/review/CommandClient.tsx',
    'app/gh-command/tax/CommandClient.tsx',
    'app/gh-command/email-management/EmailManagementClient.tsx',
  ];
  for (const rel of pages) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.ok(
      src.includes('/gh-command/email-management') ||
        src.includes('REGISTRAR_EMAIL_NAV_ITEM') ||
        src.includes('RegistrarShell'),
      `${rel} must include unified Email Management navigation`
    );
  }
});

test('All authorized admission and payment mutation routes invoke emitAdmissionMilestoneEmail for A2', () => {
  const routes = [
    'app/gh-command/verify-payment/route.ts',
    'app/gh-command/confirm-admission/route.ts',
    'app/gh-command/set-confirmation/route.ts',
    'app/gh-command/edit-order/route.ts',
    'app/gh-command/edit-booking/route.ts',
    'app/gh-command/resolve-change/route.ts',
    'app/gh-command/orders/operation/route.ts',
    'lib/admissions-entry.ts',
  ];
  for (const rel of routes) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.ok(
      src.includes('emitAdmissionMilestoneEmail'),
      `${rel} must call emitAdmissionMilestoneEmail after committed mutation`
    );
  }
});

test('BookingsEmailModal exposes exactly 3 templates, editable content, and Schedule for Later', () => {
  const src =
    fs.readFileSync(path.join(process.cwd(), 'components/email/BookingsEmailModal.tsx'), 'utf8') +
    '\n' +
    fs.readFileSync(path.join(process.cwd(), 'components/email/UnifiedEmailComposer.tsx'), 'utf8');
  assert.ok(src.includes("title: 'Orientation'"));
  assert.ok(src.includes("title: 'Remaining Due Payment'"));
  assert.ok(src.includes("title: 'A1 · Confirmed Booking'"));
  assert.ok(src.includes('Restore Default'));
  assert.ok(src.includes('Schedule for Later'));
  assert.ok(src.includes('NepaliDatePicker'));
  assert.ok(src.includes('Time12hPicker'));
  assert.ok(src.includes('orientationEndTime'));
  assert.ok(src.includes('courseNameOverride'));
});

test('Google Calendar URL generator encodes Asia/Kathmandu start/end times, course/batch, Meet link, and instructions', () => {
  const adDate = bsPartsToAdIsoDate(2083, 9, 12); // Poush 12, 2083 -> 2026-12-27
  assert.equal(adDate, '2026-12-27');

  const gcal = buildGoogleCalendarUrl({
    courseName: 'Procurement & E-Bidding',
    batchName: 'Batch 12',
    adDate,
    startTime24: '19:00',
    endTime24: '20:30',
    joinUrl: 'https://meet.google.com/abc-defg-hij',
    instructions: 'Join 10 minutes early with notebook.',
  });
  const u = new URL(gcal);
  assert.equal(u.origin, 'https://calendar.google.com');
  assert.equal(u.searchParams.get('action'), 'TEMPLATE');
  assert.equal(u.searchParams.get('ctz'), 'Asia/Kathmandu');
  assert.equal(u.searchParams.get('dates'), '20261227T190000/20261227T203000');
  assert.equal(u.searchParams.get('location'), 'https://meet.google.com/abc-defg-hij');
  assert.ok(u.searchParams.get('text')?.includes('Procurement & E-Bidding'));
  assert.ok(u.searchParams.get('text')?.includes('Batch 12'));
  assert.ok(u.searchParams.get('details')?.includes('https://meet.google.com/abc-defg-hij'));
  assert.ok(u.searchParams.get('details')?.includes('Join 10 minutes early'));

  // Secondary .ics fallback preserves exact 90-minute duration
  const ics = buildIcsCalendarUrl('https://www.gyanhub.com.np', {
    courseName: 'Procurement & E-Bidding',
    batchName: 'Batch 12',
    adDate,
    startTime24: '19:00',
    endTime24: '20:30',
    joinUrl: 'https://meet.google.com/abc-defg-hij',
  });
  assert.ok(ics.includes('/api/email/calendar?'));
  assert.ok(ics.includes('duration=90'));

  // Orientation time range in Nepali BS + AM/PM
  assert.equal(
    formatOrientationDateTimeRange(adDate, '19:00', '20:30'),
    'Poush 12, 2083 (Sunday), 7:00 PM – 8:30 PM'
  );

  // URL sanitization rejects unsafe protocols
  assert.equal(sanitizeOrientationUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeOrientationUrl('https://meet.google.com/abc-defg-hij'), 'https://meet.google.com/abc-defg-hij');

  // Orientation template includes both Join Orientation (dynamic label) and Add to Google Calendar buttons + .ics fallback
  const tpl = DEFAULT_TEMPLATE_BY_SLUG.get('m1_orientation_reminder');
  assert.ok(tpl);
  assert.ok(tpl.html_template.includes('{{join_button_label}}'));
  assert.ok(tpl.html_template.includes('{{join_orientation_url}}'));
  assert.ok(tpl.html_template.includes('Add to Google Calendar'));
  assert.ok(tpl.html_template.includes('{{google_calendar_url}}'));
  assert.ok(tpl.html_template.includes('Download .ics calendar file'));
});

test('Vercel CPU & Origin Transfer optimizations are enforced across public routes, middleware, and polling', () => {
  const home = fs.readFileSync(path.join(process.cwd(), 'app/page.tsx'), 'utf8');
  assert.ok(home.includes('export const revalidate = 300') && !home.includes('force-dynamic'));

  const coursePage = fs.readFileSync(path.join(process.cwd(), 'app/onlinecourse/[courseCode]/page.tsx'), 'utf8');
  assert.ok(coursePage.includes('export const revalidate = 300') && !coursePage.includes('force-dynamic'));

  const mw = fs.readFileSync(path.join(process.cwd(), 'middleware.ts'), 'utf8');
  assert.ok(mw.includes('/gh-command/email-management'));
  assert.ok(mw.includes('svg|png|jpg|jpeg|gif|webp'));

  const monitor = fs.readFileSync(path.join(process.cwd(), 'lib/command-session-monitor.tsx'), 'utf8');
  assert.ok(monitor.includes('300_000') && monitor.includes('document.visibilityState === "visible"'));

  const regRoute = fs.readFileSync(path.join(process.cwd(), 'app/gh-command/registry/route.ts'), 'utf8');
  assert.ok(regRoute.includes("revalidatePath('/certificate/[certificate_code]', 'page')"));

  const dataRoute = fs.readFileSync(path.join(process.cwd(), 'app/gh-command/data/[table]/route.ts'), 'utf8');
  assert.ok(dataRoute.includes('PUBLIC_CATALOG_TABLES') && dataRoute.includes("revalidatePath('/')"));

  const m044 = fs.readFileSync(path.join(process.cwd(), 'supabase/migrations/202612240044_zero_cost_email_scheduler.sql'), 'utf8');
  assert.ok(m044.includes('dispatch_due_email_jobs_if_any') && m044.includes('vault.decrypted_secrets') && m044.includes('*/2 * * * *'));
  assert.ok(m044.includes('IF v_global_enabled IS NOT TRUE THEN'));
  assert.ok(m044.includes('DO $scheduler$') && !m044.includes('DO $$'));
});

test('Phase 2: SentEmailViewerModal uses sandboxed iframe, handles missing preview, and /gh-command/email redirects', () => {
  const viewer = fs.readFileSync(path.join(process.cwd(), 'components/email/SentEmailViewerModal.tsx'), 'utf8');
  assert.ok(viewer.includes('sandbox=""'));
  assert.ok(viewer.includes('Preview not available'));
  assert.ok(viewer.includes('linkedRecord'));

  const redirectPage = fs.readFileSync(path.join(process.cwd(), 'app/gh-command/email/page.tsx'), 'utf8');
  assert.ok(redirectPage.includes("redirect('/gh-command/email-management')"));

  const api = fs.readFileSync(path.join(process.cwd(), 'app/gh-command/email-management/api/route.ts'), 'utf8');
  assert.ok(api.includes("view === 'sent_emails'"));
  assert.ok(api.includes("view === 'sent_email_detail'"));
  assert.ok(api.includes('previewAvailable'));
  assert.ok(api.includes('recentSends'));
});

test('Phase 3: Unified Review & Edit Composer wired into Bookings, CRM, Certificates, and Email Management', () => {
  const composer = fs.readFileSync(path.join(process.cwd(), 'components/email/UnifiedEmailComposer.tsx'), 'utf8');
  assert.ok(composer.includes('Also update saved record'));
  assert.ok(composer.includes('detectMissingPersonalVariables'));
  assert.ok(composer.includes('sandbox=""'));
  assert.ok(composer.includes('Previewing as:'));
  assert.ok(composer.includes('Send Test to Myself'));
  assert.ok(!composer.includes('window.confirm') && !composer.includes('window.prompt'));

  const bookings = fs.readFileSync(path.join(process.cwd(), 'app/gh-command/bookings/CommandClient.tsx'), 'utf8');
  assert.ok(!bookings.includes('action: "send_payment_reminders"'));

  const crm = fs.readFileSync(path.join(process.cwd(), 'app/gh-command/crm/CommandClient.tsx'), 'utf8');
  assert.ok(crm.includes('UnifiedEmailComposer'));

  const cert = fs.readFileSync(path.join(process.cwd(), 'app/gh-command/certificate/CommandClient.tsx'), 'utf8');
  assert.ok(cert.includes('UnifiedEmailComposer') && cert.includes('a5_certificate_ready'));

  const emailMgmt = fs.readFileSync(path.join(process.cwd(), 'app/gh-command/email-management/EmailManagementClient.tsx'), 'utf8');
  assert.ok(emailMgmt.includes('UnifiedEmailComposer') && emailMgmt.includes('normalizeMojibake'));
  assert.ok(!emailMgmt.includes('window.confirm') && !emailMgmt.includes('window.prompt'));

  const copyMod = fs.readFileSync(path.join(process.cwd(), 'lib/email/composer-copy.ts'), 'utf8');
  assert.ok(copyMod.includes('escapeHtmlSafe') && copyMod.includes('plainTextToSafeHtml'));
  assert.ok(copyMod.includes('buildSurgicalTemplateOverride'));
  assert.ok(copyMod.includes('NPR {{outstanding_amount}}'));
});

test('Phase 4: Send History one-time DB guard, audited resend, payment reminder numbering, and 45s timeout', async () => {
  const sh = await import('../lib/email/send-history.ts');
  assert.equal(sh.isOneTimeTemplate('a1_booking_confirmed_due'), true);
  assert.equal(sh.isOneTimeTemplate('a2_fully_enrolled'), true);
  assert.equal(sh.isOneTimeTemplate('a5_certificate_ready'), true);
  assert.equal(sh.isOneTimeTemplate('m2_payment_reminder'), false);

  assert.equal(
    sh.buildOneTimeScopeKey('a1_booking_confirmed_due', ' Test@Example.com ', 'Revit Course', 'Batch 12'),
    'a1_booking_confirmed_due::test@example.com::revit course::batch 12'
  );
  assert.equal(sh.buildOneTimeScopeKey('m2_payment_reminder', 'a@b.com', 'Revit', 'Batch 1'), null);

  assert.equal(sh.applyPaymentReminderSubject('Friendly Reminder: Revit | GyanHub', 1), 'Friendly Reminder: Revit | GyanHub');
  assert.equal(sh.applyPaymentReminderSubject('Friendly Reminder: Revit | GyanHub', 2), 'Friendly Reminder: Revit | GyanHub (Second Reminder)');
  assert.equal(sh.applyPaymentReminderSubject('Friendly Reminder: Revit | GyanHub', 3), 'Friendly Reminder: Revit | GyanHub (Third Reminder)');
  assert.equal(sh.applyPaymentReminderSubject('Friendly Reminder: Revit | GyanHub', 4), 'Friendly Reminder: Revit | GyanHub (Last Reminder)');
  assert.equal(sh.applyPaymentReminderSubject('Friendly Reminder: Revit | GyanHub (Second Reminder)', 3), 'Friendly Reminder: Revit | GyanHub (Third Reminder)');

  const m045 = fs.readFileSync(path.join(process.cwd(), 'supabase/migrations/202612250045_email_send_history_and_timeout.sql'), 'utf8');
  assert.ok(m045.includes('uq_email_jobs_one_time_active'));
  assert.ok(m045.includes('email_resend_audit_log'));
  assert.ok(m045.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(m045.includes('timeout_milliseconds := 45000'));
  assert.ok(m045.includes('ROLLBACK PROCEDURE'));

  const composer = fs.readFileSync(path.join(process.cwd(), 'components/email/UnifiedEmailComposer.tsx'), 'utf8');
  assert.ok(composer.includes('Already sent on') && composer.includes('View email') && composer.includes('Resend anyway'));
  assert.ok(composer.includes('Confirm Audited Resend'));
});

test('Phase 5: Payment Reminder embeds Fonepay QR preview, Download QR button, and pre-filled screenshot mailto', async () => {
  const qr = await import('../lib/email/fonepay-qr.ts');
  assert.equal(qr.FONEPAY_QR_PREVIEW_URL, 'https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/GyanHubQR.jpeg');
  assert.equal(qr.FONEPAY_QR_DOWNLOAD_URL, 'https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/GyanHubQR.jpeg?download=GyanHubQR.jpeg');
  const mailto = qr.buildPaymentScreenshotMailto({
    studentName: 'Aarav Sharma',
    courseName: 'Revit BIM',
    batchName: 'Batch 12',
    outstandingAmount: '3,500',
    bookingReference: 'GH-1234ABCD',
  });
  assert.ok(mailto.startsWith('mailto:admin@gyanhub.com.np?subject='));
  assert.ok(decodeURIComponent(mailto).includes('GH-1234ABCD'));
  assert.ok(decodeURIComponent(mailto).includes('Revit BIM'));

  const templates = fs.readFileSync(path.join(process.cwd(), 'lib/email/default-templates.ts'), 'utf8');
  assert.ok(templates.includes('Download GyanHub Fonepay QR'));
  assert.ok(templates.includes('Send Payment Screenshot'));
  assert.ok(templates.includes('{{fonepay_qr_url}}'));

  const composer = fs.readFileSync(path.join(process.cwd(), 'components/email/UnifiedEmailComposer.tsx'), 'utf8');
  assert.ok(composer.includes('Preview QR') && composer.includes('Download QR'));
});

test('Phase 6: Gmail IMAP Inbox filters strictly to admin@/info@, sanitizes HTML, flags payment screenshots without marking paid', async () => {
  const u = await import('../lib/email/inbox-utils.ts');

  // Strict alias isolation: unrelated personal mail MUST be rejected
  assert.equal(
    u.extractAliasMatch({ from: ['friend@gmail.com'], to: ['infogyanhubofficial@gmail.com'] }).matched,
    false
  );
  // Inbound to admin@gyanhub.com.np matches
  const m1 = u.extractAliasMatch({
    from: ['student@example.com'],
    to: ['admin@gyanhub.com.np'],
  });
  assert.equal(m1.matched, true);
  assert.equal(m1.alias, 'admin@gyanhub.com.np');
  assert.equal(m1.direction, 'inbound');

  // Outbound reply from info@gyanhub.com.np matches
  const m2 = u.extractAliasMatch({
    from: ['GyanHub <info@gyanhub.com.np>'],
    to: ['student@example.com'],
  });
  assert.equal(m2.matched, true);
  assert.equal(m2.alias, 'info@gyanhub.com.np');
  assert.equal(m2.direction, 'outbound');

  // HTML sanitization strips scripts, inline handlers, and javascript: URLs
  const clean = u.sanitizeInboxHtml(
    '<p onclick="alert(1)">Hello</p><script>evil()</script><a href="javascript:alert(2)">Click</a>'
  );
  assert.ok(!clean.includes('<script') && !clean.includes('onclick') && !clean.includes('javascript:'));

  // Payment screenshot detection flags visual/PDF + payment terms
  assert.equal(
    u.detectPaymentScreenshotSignal({
      subject: 'Fonepay payment screenshot',
      bodyText: 'Paid remaining fee',
      attachments: [{ contentType: 'image/jpeg', filename: 'receipt.jpg' }],
    }),
    true
  );
  assert.equal(
    u.detectPaymentScreenshotSignal({
      subject: 'Course syllabus inquiry',
      bodyText: 'Please share details',
      attachments: [],
    }),
    false
  );

  const m046 = fs.readFileSync(path.join(process.cwd(), 'supabase/migrations/202612250046_email_inbox_and_sync.sql'), 'utf8');
  assert.ok(m046.includes('email_inbox_messages') && m046.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(m046.includes('email-inbox-attachments') && m046.includes('*/10 * * * *'));
  assert.ok(m046.includes('ROLLBACK PROCEDURE'));
});

test('Phase 7: Unified GyanHub Command Center theme primitives and layout tokens across all /gh-command pages', () => {
  const ui = fs.readFileSync(path.join(process.cwd(), 'components/registrar/CommandUI.tsx'), 'utf8');
  assert.ok(ui.includes('#1B3B8B') && ui.includes('#F37021') && ui.includes('#F4F7FC') && ui.includes('#DCE5F7'));
  assert.ok(ui.includes('CommandBrandChip') && ui.includes('CommandPageHeader') && ui.includes('CommandModal'));

  const layout = fs.readFileSync(path.join(process.cwd(), 'app/gh-command/layout.tsx'), 'utf8');
  assert.ok(layout.includes('command-theme.css') && layout.includes('gh-command-theme'));

  const shell = fs.readFileSync(path.join(process.cwd(), 'components/registrar/RegistrarShell.tsx'), 'utf8');
  assert.ok(shell.includes('CommandBrandChip') && shell.includes('#1B3B8B') && shell.includes('#F37021'));
});
