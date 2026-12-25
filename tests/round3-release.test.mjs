import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  BS_MONTH_NAMES,
  buildBsMonthGrid,
  classifyCalendarColorGroup,
  getBsMonthLength,
  groupTransactionsByBsMonth,
  shiftBsMonth,
} from '../lib/bs-calendar-grid.ts';
import {
  classifyAttachmentCandidate,
  formatAttachmentSize,
  resolveInlineCidImages,
  sanitizeInboxHtml,
} from '../lib/email/inbox-utils.ts';

// ---------------------------------------------------------------------------
// Item 1 — Course Analytics UI removes Agreed Fees & Student Due while keeping calculations & Tutor Due
// ---------------------------------------------------------------------------

test('Item 1: Course Analytics removes Agreed Fees, Student Due & separate Tutor Due column, hides inactive courses, renames Karobar Breakdown, and adds Owner Withdrawals time filter', () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), 'app/gh-command/CommandClient.tsx'),
    'utf8'
  );

  // Agreed Fees, Student Due, and separate Tutor Due table headers are removed from Course Analytics
  assert.ok(!src.includes('>Agreed Fees<'));
  assert.ok(!src.includes('>Student Due<'));
  assert.ok(!src.includes('>Tutor Due<'));
  // Tutor Due shown as suffix inside Tutor (NPR) column only when > 0
  assert.ok(src.includes('Due: {money(c.tutorOutstanding)}'));
  assert.ok(src.includes('Due: {money(b.tutorOutstanding)}'));
  // Inactive courses with zero accounting activity are hidden from Course Analytics
  assert.ok(src.includes('.filter((raw) => raw.revenue > 0 || raw.tutor > 0 || raw.marketing > 0)'));
  // Underlying billing calculations stay intact
  assert.ok(src.includes('billingRows'));
  assert.ok(src.includes('aggregateCourseAndBatchAnalytics'));
  // Empty row colSpans updated to 6 (Course table) and 5 (Batch table)
  assert.ok(src.includes('colSpan={6}'));
  assert.ok(src.includes('colSpan={5}'));
  assert.ok(!src.includes('colSpan={9}'));
  // Karobar Breakdown includes Course Income and excludes Owner Withdrawal
  assert.ok(src.includes('Karobar Breakdown'));
  assert.ok(src.includes('name: "Course Income"'));
  assert.ok(!src.includes('>Expense Breakdown<'));
  // Owner Withdrawals time filter defaults to All Time ("ALL")
  assert.ok(src.includes('useState<DateRangeOption>("ALL")'));
  assert.ok(src.includes('Filter owner withdrawals by Nepali date range'));
});

// ---------------------------------------------------------------------------
// Item 2 — Priya Mam Commission: Editable Status + Permissions + Zero Accounting Side Effects
// ---------------------------------------------------------------------------

test('Item 2: Migration 050 + Commission API/UI allow admin-only editable status with who/when audit and zero accounting side effects', () => {
  const mig50 = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/202612250050_round3_commission_status_and_unread_alerts.sql'),
    'utf8'
  );
  const rollback50 = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/rollback_050_round3_commission_status_and_unread_alerts.sql'),
    'utf8'
  );
  const routeSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'app/gh-command/commission/route.ts'),
    'utf8'
  );
  const uiSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'components/CommissionDashboard.tsx'),
    'utf8'
  );

  // Migration 050 supports all 4 system statuses + audit columns
  assert.ok(mig50.includes('status_override'));
  assert.ok(mig50.includes('status_changed_at'));
  assert.ok(mig50.includes('status_changed_by'));
  assert.ok(mig50.includes("('pending', 'payable', 'paid', 'excluded')"));
  // Never mutates gyanhub_accounting, enrollments_v2, or orders_v2
  assert.ok(!/UPDATE\s+public\.(gyanhub_accounting|enrollments_v2|orders_v2)/i.test(mig50));
  assert.ok(rollback50.includes('DROP FUNCTION IF EXISTS public.admin_update_desk_commission'));

  // Route enforces admin-only commandAccess + records actor
  assert.ok(routeSrc.includes('commandAccess(req)'));
  assert.ok(routeSrc.includes('commandActor(req)'));
  assert.ok(routeSrc.includes('p_status: status'));

  // Priya Mam endpoint (/api/admissions/commission) remains GET-only
  const priyaCommRoute = fs.readFileSync(
    path.resolve(process.cwd(), 'app/api/admissions/commission/route.ts'),
    'utf8'
  );
  assert.ok(!/export\s+async\s+function\s+(POST|PATCH|PUT|DELETE)/i.test(priyaCommRoute));

  // UI Update Details modal exposes Status dropdown + displays who changed & when
  assert.ok(uiSrc.includes('Update Details · Priya Mam Commission'));
  assert.ok(uiSrc.includes('id="edit-comm-status"'));
  assert.ok(uiSrc.includes('statusChangedBy'));
  assert.ok(uiSrc.includes('statusChangedAt'));
});

// ---------------------------------------------------------------------------
// Item 3 — All Email Management Alert Badges Are Unread-Only & Hidden When Zero
// ---------------------------------------------------------------------------

test('Item 3: Email Management alert badges count unopened items only, persist read_at in DB, and reset on repeat failure', () => {
  const mig50 = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/202612250050_round3_commission_status_and_unread_alerts.sql'),
    'utf8'
  );
  const inboxQuerySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'lib/email/inbox-query.ts'),
    'utf8'
  );
  const failServerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'lib/email/failures-server.ts'),
    'utf8'
  );
  const emailClientSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'app/gh-command/email-management/EmailManagementClient.tsx'),
    'utf8'
  );

  assert.ok(mig50.includes('ADD COLUMN IF NOT EXISTS read_at timestamptz'));
  assert.ok(mig50.includes('idx_email_failures_unread'));
  // Needs Reply and Payment Screenshots badges count unread threads ONLY
  assert.ok(inboxQuerySrc.includes('needsReply: nonArchived.filter((t) => t.needsReply && t.unreadCount > 0).length'));
  assert.ok(inboxQuerySrc.includes('paymentScreenshots: nonArchived.filter((t) => t.hasPaymentScreenshot && t.unreadCount > 0).length'));
  // Repeat failure on same item resets read_at = null so it becomes unread again
  assert.ok(failServerSrc.includes('read_at: null'));
  // Failed tab badge is hidden when count is 0
  assert.ok(emailClientSrc.includes("t.key === 'failed' && failBadge > 0 &&"));
});

// ---------------------------------------------------------------------------
// Item 4 — Inbox Attachments, Inline cid: Images, Size/MIME Guards, Signed URLs
// ---------------------------------------------------------------------------

test('Item 4: Attachment classification blocks oversized (>10MB) and disallowed types with clear human messages', () => {
  const okImg = classifyAttachmentCandidate({
    filename: 'fonepay.jpg',
    contentType: 'image/jpeg',
    size: 420_000,
  });
  assert.equal(okImg.allowed, true);
  assert.equal(okImg.status, 'stored');

  const okPdf = classifyAttachmentCandidate({
    filename: 'receipt.pdf',
    contentType: 'application/pdf',
    size: 1_200_000,
  });
  assert.equal(okPdf.allowed, true);

  const tooBig = classifyAttachmentCandidate({
    filename: 'huge.png',
    contentType: 'image/png',
    size: 12 * 1024 * 1024,
  });
  assert.equal(tooBig.allowed, false);
  assert.equal(tooBig.status, 'too_large');
  assert.ok(tooBig.reason?.includes('10 MB'));

  const disallowed = classifyAttachmentCandidate({
    filename: 'malware.exe',
    contentType: 'application/x-msdownload',
    size: 50_000,
  });
  assert.equal(disallowed.allowed, false);
  assert.equal(disallowed.status, 'not_allowed');
  assert.ok(disallowed.reason?.includes('not allowed'));

  assert.equal(formatAttachmentSize(512), '512 B');
  assert.equal(formatAttachmentSize(15360), '15 KB');
  assert.equal(formatAttachmentSize(2 * 1024 * 1024), '2.0 MB');
});

test('Item 4: Inline cid: pasted screenshots resolve to short-lived signed HTTPS URLs inside sanitized HTML', () => {
  const rawHtml =
    '<p>Payment done:</p><img src="cid:ii_abc123" alt="screenshot" onclick="alert(1)" /><script>evil()</script>';
  const sanitized = sanitizeInboxHtml(rawHtml);
  assert.ok(!sanitized.includes('<script'));
  assert.ok(!sanitized.includes('onclick'));
  assert.ok(sanitized.includes('src="cid:ii_abc123"'));

  const resolved = resolveInlineCidImages(sanitized, [
    {
      filename: 'inline-image.png',
      contentType: 'image/png',
      size: 20480,
      contentId: '<ii_abc123>',
      isInline: true,
      status: 'stored',
      signedUrl: 'https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/sign/email-inbox-attachments/inbox/test.png?token=xyz',
    },
  ]);
  assert.ok(!resolved.includes('cid:ii_abc123'));
  assert.ok(resolved.includes('https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/sign/email-inbox-attachments/inbox/test.png?token=xyz'));
});

// ---------------------------------------------------------------------------
// Item 5 — Nepali BS Transaction Calendar View Math & Exact Colour Grouping
// ---------------------------------------------------------------------------

test('Item 5: Nepali BS calendar grid generates exact month lengths, weekdays, shifting, and transaction colour groups', () => {
  assert.equal(BS_MONTH_NAMES.length, 12);
  assert.equal(BS_MONTH_NAMES[0], 'Baisakh');
  assert.equal(BS_MONTH_NAMES[8], 'Poush');
  assert.equal(BS_MONTH_NAMES[11], 'Chaitra');

  const poushLen = getBsMonthLength(2083, 8);
  assert.ok(poushLen >= 29 && poushLen <= 32);

  const grid = buildBsMonthGrid({ year: 2083, month: 8 }, '2026-12-25');
  assert.equal(grid.days.length, poushLen);
  assert.ok(grid.leadingEmpty >= 0 && grid.leadingEmpty <= 6);
  assert.equal(grid.days.filter((d) => d.isToday).length, 1);

  assert.deepEqual(shiftBsMonth({ year: 2083, month: 0 }, -1), { year: 2082, month: 11 });
  assert.deepEqual(shiftBsMonth({ year: 2083, month: 11 }, 1), { year: 2084, month: 0 });

  // Exact colour grouping matching the transaction list
  assert.equal(classifyCalendarColorGroup({ category: 'COURSE_INCOME', is_accounting: true }), 'income');
  assert.equal(classifyCalendarColorGroup({ category: 'OWNER_INVESTMENT', is_accounting: true }), 'income');
  assert.equal(classifyCalendarColorGroup({ category: 'TUTOR_PAYMENT', is_accounting: true }), 'expense');
  assert.equal(classifyCalendarColorGroup({ category: 'OWNER_WITHDRAWAL', is_accounting: true }), 'withdrawal');
  assert.equal(classifyCalendarColorGroup({ category: 'MARKETING', is_accounting: false }), 'untraced');

  const grouped = groupTransactionsByBsMonth(
    [
      { id: '1', transaction_date: '2026-12-25', category: 'COURSE_INCOME', accounting_status: 'CURRENT', amount: 12000, is_accounting: true },
      { id: '2', transaction_date: '2026-12-25', category: 'OWNER_INVESTMENT', accounting_status: 'CURRENT', amount: 5000, is_accounting: true },
      { id: '3', transaction_date: '2026-12-25', category: 'TUTOR_PAYMENT', accounting_status: 'OUTSTANDING', amount: 8000, is_accounting: true },
      { id: '4', transaction_date: '2026-12-25', category: 'OWNER_WITHDRAWAL', accounting_status: 'CURRENT', amount: 3000, is_accounting: true },
      { id: '5', transaction_date: '2026-12-25', category: 'MARKETING', accounting_status: 'CURRENT', amount: 1500, is_accounting: false },
    ],
    { year: 2083, month: 8 }
  );

  const todayCell = grid.days.find((d) => d.isToday);
  assert.ok(todayCell);
  const bucket = grouped.get(todayCell.bsDay);
  assert.ok(bucket);
  // Income + Investment both green; Expense (non-outstanding) red; Withdrawal blue
  // Outstanding (DUE) and Untraced entries are excluded from Calendar View
  assert.equal(bucket.incomeTotal, 17000);
  assert.equal(bucket.expenseTotal, 0); // TUTOR_PAYMENT in fixture was OUTSTANDING -> excluded
  assert.equal(bucket.withdrawalTotal, 3000);
  assert.equal(bucket.untracedTotal, 0); // untraced excluded
  assert.equal(bucket.hasDue, false);
  assert.equal(bucket.items.length, 3);
});
