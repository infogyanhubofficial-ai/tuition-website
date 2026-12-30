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

test('All Registrar /gh-command pages share one unified CommandLayoutShell via app/gh-command/layout.tsx', () => {
  const layout = fs.readFileSync(path.join(process.cwd(), 'app/gh-command/layout.tsx'), 'utf8');
  assert.ok(layout.includes('CommandLayoutShell'), 'app/gh-command/layout.tsx must mount CommandLayoutShell');

  const shell = fs.readFileSync(path.join(process.cwd(), 'components/registrar/CommandLayoutShell.tsx'), 'utf8');
  assert.ok(shell.includes('/gh-command/email-management'), 'CommandLayoutShell must include Email Management nav');
  assert.ok(shell.includes('/gh-command/login'), 'CommandLayoutShell must bypass shell on /gh-command/login');
  assert.ok(shell.includes('fixed inset-0') && shell.includes('w-64'), 'CommandLayoutShell must lock the outer frame & 256px sidebar');

  const pages = [
    'app/gh-command/CommandClient.tsx',
    'app/gh-command/batches/CommandClient.tsx',
    'app/gh-command/bookings/CommandClient.tsx',
    'app/gh-command/certificate/CommandClient.tsx',
    'app/gh-command/certificate/bulk-upload/CommandClient.tsx',
    'app/gh-command/crm/CommandClient.tsx',
    'app/gh-command/orders/CommandClient.tsx',
    'app/gh-command/review/CommandClient.tsx',
    'app/gh-command/tax/CommandClient.tsx',
    'app/gh-command/email-management/EmailManagementClient.tsx',
  ];
  for (const rel of pages) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
    assert.ok(
      !src.includes('const navItems') && !src.includes('REGISTRAR_EMAIL_NAV_ITEM') && !src.includes('lg:hidden fixed top-0'),
      `${rel} must not contain a duplicated navigation sidebar or mobile top bar — layout comes from app/gh-command/layout.tsx`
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
  assert.ok(/export const revalidate = (?:300|600)\b/.test(home) && !home.includes('force-dynamic'));

  const coursePage = fs.readFileSync(path.join(process.cwd(), 'app/onlinecourse/[courseCode]/page.tsx'), 'utf8');
  assert.ok(/export const revalidate = (?:300|600)\b/.test(coursePage) && !coursePage.includes('force-dynamic'));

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

  const shell = fs.readFileSync(path.join(process.cwd(), 'components/registrar/CommandLayoutShell.tsx'), 'utf8');
  assert.ok(shell.includes('#0D2350') && shell.includes('#F37021') && shell.includes('#F4F7FC'));
  const regShell = fs.readFileSync(path.join(process.cwd(), 'components/registrar/RegistrarShell.tsx'), 'utf8');
  assert.ok(regShell.includes('CommandPageHeader'));
});

test('Round 2 Item 1: All email composers use manual Refresh Preview and block Send/Schedule while stale', () => {
  const composer = fs.readFileSync(path.join(process.cwd(), 'components/email/UnifiedEmailComposer.tsx'), 'utf8');
  assert.ok(composer.includes('initializedOpenRef'), 'Must initialize and fetch preview strictly once on open');
  assert.ok(composer.includes('Refresh Preview'), 'Must show Refresh Preview button');
  assert.ok(composer.includes('Preview is out of date, click Refresh'), 'Must warn when preview is stale');
  assert.ok(composer.includes('disabled={sending || loading || previewStale || !previewData?.eligibleCount}'), 'Send/Schedule must be disabled while preview is stale');
  assert.ok(!composer.includes('setTimeout(() => { void loadPreview'), 'Must not debounce auto-fetch preview on edits');

  const emailMgmt = fs.readFileSync(path.join(process.cwd(), 'app/gh-command/email-management/EmailManagementClient.tsx'), 'utf8');
  assert.ok(emailMgmt.includes('tplPreviewStale') && emailMgmt.includes('Preview is out of date, click Refresh'));
});

test('Round 2 Item 3: Email Management lists require Search before loading rows (except Failed tab)', () => {
  const emailMgmt = fs.readFileSync(path.join(process.cwd(), 'app/gh-command/email-management/EmailManagementClient.tsx'), 'utf8');
  assert.ok(emailMgmt.includes('Search to see results'));
  assert.ok(!emailMgmt.includes("if (tab === 'contacts') loadContacts"), 'Contacts must not auto-load on tab open');
  assert.ok(!emailMgmt.includes("if (tab === 'deliveries') loadDeliveries"), 'Email History must not auto-load on tab open');
  assert.ok(!emailMgmt.includes('void loadSentEmails(1)'), 'Sent emails must not auto-load inside loadOverview');

  const inbox = fs.readFileSync(path.join(process.cwd(), 'components/email/InboxPanel.tsx'), 'utf8');
  assert.ok(inbox.includes('Search to see results'));
  assert.ok(inbox.includes('view=inbox_counts'), 'Inbox must load counts only on open');

  const wizard = fs.readFileSync(path.join(process.cwd(), 'components/email/AudienceWizard.tsx'), 'utf8');
  assert.ok(wizard.includes('Search to see results'));
});

test('Round 2 Item 4 & 5: Failure explanations, quota-delayed exclusion, Migration 047, and Gmail sync failure logging', async () => {
  const f = await import('../lib/email/failures.ts');

  // Quota-waiting emails must be Delayed, NOT Failed
  assert.equal(f.isQuotaDelayedError('deferred: resend daily cap reached'), true);
  assert.equal(f.isQuotaDelayedError('deferred: brevo daily cap reached for tomorrow'), true);
  assert.equal(f.isQuotaDelayedError('550 5.1.1 User unknown'), false);

  // Uncertain outcomes MUST display exact required warning
  const unc = f.explainEmailFailure({ stage: 'uncertain', rawError: 'ETIMEDOUT after request dispatch' });
  assert.equal(unc.isUncertain, true);
  assert.ok(unc.recommendedAction.includes('May have been sent, check before retrying'));

  // Gmail sync auth failure produces plain-language actionable message
  const gs = f.explainEmailFailure({ stage: 'gmail_sync_failure', rawError: 'AUTHENTICATIONFAILED Invalid credentials' });
  assert.equal(gs.isUncertain, false);
  assert.ok(gs.plainReason.toLowerCase().includes('gmail'));
  assert.ok(gs.recommendedAction.includes('GMAIL_IMAP_PASSWORD'));

  // Validation, bounce, complaint, suppression, sweep failures all explain cleanly
  for (const stage of ['validation', 'provider_rejected', 'bounced', 'complained', 'suppressed', 'sweep_failure']) {
    const exp = f.explainEmailFailure({ stage, rawError: 'test error' });
    assert.ok(exp.plainReason.length > 10, `${stage} must have plain reason`);
    assert.ok(exp.recommendedAction.length > 10, `${stage} must have recommended action`);
  }

  // Source page labels map cleanly
  assert.equal(f.formatSourcePageLabel(null, 'a2_fully_enrolled'), 'Automation (a2_fully_enrolled)');
  assert.equal(f.formatSourcePageLabel('manual_bookings_m2_payment_reminder'), 'Bookings & Leads');
  assert.equal(f.formatSourcePageLabel('manual_crm_m3_online_marketing'), 'CRM');
  assert.equal(f.formatSourcePageLabel('manual_certificates_a5_certificate_ready'), 'Certificates');

  // Migration 047 has table, RLS, and rollback
  const m047 = fs.readFileSync(path.join(process.cwd(), 'supabase/migrations/202612250047_email_failures_tracking.sql'), 'utf8');
  assert.ok(m047.includes('public.email_failures') && m047.includes('ENABLE ROW LEVEL SECURITY') && m047.includes('ROLLBACK PROCEDURE'));

  // Inbox sync records failures into email_failures
  const syncSrc = fs.readFileSync(path.join(process.cwd(), 'lib/email/inbox-sync.ts'), 'utf8');
  assert.ok(syncSrc.includes('recordEmailFailure') && syncSrc.includes("'gmail_sync_failure'"));

  // Failed tab UI exists with required actions
  const failedUi = fs.readFileSync(path.join(process.cwd(), 'components/email/FailedEmailsPanel.tsx'), 'utf8');
  assert.ok(failedUi.includes('May have been sent, check before retrying'));
  assert.ok(failedUi.includes('Retry Selected') && failedUi.includes('Edit &amp; Retry') && failedUi.includes('View email'));
});

test('Master Release Part 1: Stage-aware payment reminder cooldown allows 1st -> 2nd -> 3rd -> Last, ignores failures, blocks simultaneous duplicates', async () => {
  const pol = await import('../lib/email/payment-reminder-policy.ts');
  const now = Date.parse('2026-12-25T15:00:00.000Z');
  const twoHoursAgo = new Date(now - 2 * 3600 * 1000).toISOString();
  const tenSecAgo = new Date(now - 10 * 1000).toISOString();

  // 1. First Reminder eligible when no prior jobs
  const s1 = pol.evaluatePaymentReminderEligibility({ existingJobs: [], cooldownHours: 72, nowMs: now });
  assert.equal(s1.eligible, true);
  assert.equal(s1.nextStage, 1);
  assert.equal(s1.stageLabel, 'First Reminder');

  // 2. Failed / dead_letter / cancelled / suppressed attempts NEVER count as completed or trigger cooldown
  const afterFail = pol.evaluatePaymentReminderEligibility({
    existingJobs: [
      { status: 'failed', sent_at: null, created_at: tenSecAgo, variables: { reminder_stage: 1 } },
      { status: 'dead_letter', sent_at: null, created_at: tenSecAgo },
      { status: 'suppressed', sent_at: null, created_at: tenSecAgo },
    ],
    cooldownHours: 72,
    nowMs: now,
  });
  assert.equal(afterFail.eligible, true);
  assert.equal(afterFail.completedCount, 0);
  assert.equal(afterFail.nextStage, 1);

  // 3. Second Reminder is eligible after First Reminder succeeded 2 hours ago (NOT blocked by Stage 1's 72h cooldown!)
  const s2 = pol.evaluatePaymentReminderEligibility({
    existingJobs: [{ status: 'delivered', sent_at: twoHoursAgo, variables: { reminder_stage: 1 } }],
    cooldownHours: 72,
    nowMs: now,
  });
  assert.equal(s2.eligible, true);
  assert.equal(s2.completedCount, 1);
  assert.equal(s2.nextStage, 2);
  assert.equal(s2.stageLabel, 'Second Reminder');

  // 4. Third Reminder eligible after 2 delivered reminders
  const s3 = pol.evaluatePaymentReminderEligibility({
    existingJobs: [
      { status: 'delivered', sent_at: twoHoursAgo, variables: { reminder_stage: 2 } },
      { status: 'delivered', sent_at: new Date(now - 24 * 3600 * 1000).toISOString(), variables: { reminder_stage: 1 } },
    ],
    cooldownHours: 72,
    nowMs: now,
  });
  assert.equal(s3.eligible, true);
  assert.equal(s3.nextStage, 3);
  assert.equal(s3.stageLabel, 'Third Reminder');

  // 5. Last Reminder (stage 4) eligible after 3 delivered reminders
  const s4 = pol.evaluatePaymentReminderEligibility({
    existingJobs: [
      { status: 'delivered', sent_at: twoHoursAgo, variables: { reminder_stage: 3 } },
      { status: 'delivered', sent_at: new Date(now - 24 * 3600 * 1000).toISOString(), variables: { reminder_stage: 2 } },
      { status: 'delivered', sent_at: new Date(now - 48 * 3600 * 1000).toISOString(), variables: { reminder_stage: 1 } },
    ],
    cooldownHours: 72,
    nowMs: now,
  });
  assert.equal(s4.eligible, true);
  assert.equal(s4.nextStage, 4);
  assert.equal(s4.stageLabel, 'Last Reminder');

  // 6. Once Last Reminder (stage 4) was sent, another reminder within 72h IS blocked with meaningful BS unlock time
  const afterLast = pol.evaluatePaymentReminderEligibility({
    existingJobs: [
      { status: 'delivered', sent_at: twoHoursAgo, variables: { reminder_stage: 4 } },
      { status: 'delivered', sent_at: new Date(now - 24 * 3600 * 1000).toISOString(), variables: { reminder_stage: 3 } },
      { status: 'delivered', sent_at: new Date(now - 48 * 3600 * 1000).toISOString(), variables: { reminder_stage: 2 } },
      { status: 'delivered', sent_at: new Date(now - 72 * 3600 * 1000).toISOString(), variables: { reminder_stage: 1 } },
    ],
    cooldownHours: 72,
    nowMs: now,
  });
  assert.equal(afterLast.eligible, false);
  assert.equal(afterLast.reasonCode, 'payment_reminder_cooldown');
  assert.ok(afterLast.plainReason.includes('cooldown active until'));

  // 7. Simultaneous duplicate guard blocks queued/processing OR sends within 90s
  const inFlight = pol.evaluatePaymentReminderEligibility({
    existingJobs: [{ status: 'queued', created_at: tenSecAgo }],
    cooldownHours: 72,
    nowMs: now,
  });
  assert.equal(inFlight.eligible, false);
  assert.equal(inFlight.reasonCode, 'reminder_already_in_progress');

  const rapidDup = pol.evaluatePaymentReminderEligibility({
    existingJobs: [{ status: 'sent', sent_at: tenSecAgo, variables: { reminder_stage: 1 } }],
    cooldownHours: 72,
    nowMs: now,
  });
  assert.equal(rapidDup.eligible, false);
  assert.equal(rapidDup.reasonCode, 'simultaneous_duplicate_guard');

  // 8. Verify Postgres 42703 undefined-column bug is gone from email-management API
  const apiSrc = fs.readFileSync(path.join(process.cwd(), 'app/gh-command/email-management/api/route.ts'), 'utf8');
  assert.ok(!apiSrc.includes('normalized_email'), 'Must use email_normalized, never nonexistent normalized_email');
  assert.ok(!apiSrc.includes('status, marketing_consent'), 'Must use marketing_status, never nonexistent marketing_consent column');
  assert.ok(!apiSrc.includes('global_suppressed, unsubscribed_at'), 'Must not select nonexistent email_contacts.unsubscribed_at column');
});

test('Master Release Parts 2-6: Shared inbox query, no polling/focus storms, lazy auth client, Fonepay QR on /pay, Go to Pay on Activity Record, Migration 048', () => {
  // Part 2: Shared inbox query + UIDVALIDITY + upsert (zero 23505) + clickable Unread pill
  const inboxQuery = fs.readFileSync(path.join(process.cwd(), 'lib/email/inbox-query.ts'), 'utf8');
  assert.ok(inboxQuery.includes('loadOfficialInboxState') && inboxQuery.includes('existing.isArchived = existing.isArchived && Boolean(m.is_archived)'));

  const inboxSync = fs.readFileSync(path.join(process.cwd(), 'lib/email/inbox-sync.ts'), 'utf8');
  assert.ok(inboxSync.includes('uid_validity') && inboxSync.includes("onConflict: 'message_id_header', ignoreDuplicates: true"));

  const inboxPanel = fs.readFileSync(path.join(process.cwd(), 'components/email/InboxPanel.tsx'), 'utf8');
  assert.ok(!inboxPanel.includes('void triggerSync(true)'), 'Must not trigger heavy IMAP sync automatically on every tab open');
  assert.ok(inboxPanel.includes("loadThreads(1, 'unread', q)") && inboxPanel.includes('Mark unread'));

  // Part 3 & 5: useCommandRefresh fetches ONCE — zero 60s setInterval, zero window focus refetching
  const refreshHook = fs.readFileSync(path.join(process.cwd(), 'lib/use-command-refresh.ts'), 'utf8');
  assert.ok(!refreshHook.includes('setInterval('), 'useCommandRefresh must not poll on setInterval');
  assert.ok(!refreshHook.includes('addEventListener('), 'useCommandRefresh must not attach focus/visibility refetch listeners');

  // Part 5: Lazy command-client + centralized cache + deduplicated session check
  const cmdClient = fs.readFileSync(path.join(process.cwd(), 'lib/command-client.ts'), 'utf8');
  assert.ok(cmdClient.includes('cachedCommandFetch') && cmdClient.includes('getLazyBrowserClient'));

  const cmdCache = fs.readFileSync(path.join(process.cwd(), 'lib/command-cache.ts'), 'utf8');
  assert.ok(cmdCache.includes('STATIC_CATALOG_TABLES') && cmdCache.includes('inFlightGets'));

  const cmdSession = fs.readFileSync(path.join(process.cwd(), 'lib/command-session.ts'), 'utf8');
  assert.ok(cmdSession.includes('inFlightSessionCheck') && cmdSession.includes('SESSION_CACHE_MS'));

  // Part 6: Verified Fonepay QR card shared across /pay/[token] and /order + Go to Pay on Activity Record
  const qrCard = fs.readFileSync(path.join(process.cwd(), 'components/payment/FonepayQrCard.tsx'), 'utf8');
  assert.ok(qrCard.includes('FONEPAY_QR_PREVIEW_URL') && qrCard.includes('FONEPAY_QR_DOWNLOAD_URL'));
  assert.ok(qrCard.includes('Scan the QR using a mobile banking application'));

  const payPage = fs.readFileSync(path.join(process.cwd(), 'app/pay/[token]/page.tsx'), 'utf8');
  assert.ok(payPage.includes('FonepayQrCard') && payPage.includes('bookingReference') && payPage.includes('Submit for Verification'));

  const orderPage = fs.readFileSync(path.join(process.cwd(), 'app/order/page.tsx'), 'utf8');
  assert.ok(orderPage.includes('FonepayQrCard') && !orderPage.includes('Bank%20QR.jpg'));

  const arPage = fs.readFileSync(path.join(process.cwd(), 'app/customer-record/[id]/page.tsx'), 'utf8');
  assert.ok(arPage.includes('Copy Pay Link') && arPage.includes('Go to Pay') && arPage.includes('target="_blank"'));

  // Migration 048 additive with rollback
  const m048 = fs.readFileSync(path.join(process.cwd(), 'supabase/migrations/202612250048_supabase_health_indexes_and_inbox_uidvalidity.sql'), 'utf8');
  assert.ok(m048.includes('uid_validity') && m048.includes('idx_email_jobs_m2_order_status') && m048.includes('ROLLBACK PROCEDURE'));
});
