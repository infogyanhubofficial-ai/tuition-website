import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  aggregateCourseAndBatchAnalytics,
  normalizeReferenceBatchName,
  sameReferenceBatch,
} from '../lib/course-analytics-batches.ts';
import {
  countPendingDepositVerifications,
  hasSubmittedPaymentProof,
  isPendingDepositVerification,
} from '../lib/orders-verification-filter.ts';
import {
  GYANHUB_LINKEDIN_COMPANY_URL,
  buildCertificateDownloadUrl,
  buildCertificateEmailVariables,
  buildCertificateVerifyUrl,
  buildCourseReviewUrl,
  buildLinkedInAddCredentialUrl,
  parseValidSyllabusId,
  resolveSafeCertificateDownloadUrl,
} from '../lib/email/certificate-links.ts';
import { DEFAULT_TEMPLATE_BY_SLUG } from '../lib/email/default-templates.ts';
import { renderBrandedEmail } from '../lib/email/design-system.ts';

// ---------------------------------------------------------------------------
// 1. Course Analytics — Reference Batch Consistency
// ---------------------------------------------------------------------------

test('Course Analytics uses ONLY manual accounting reference batch names and never creates duplicate DB-batch rows', () => {
  const syllabi = [{ id: 1, name: 'Architectural Visualization' }];
  const accountingRows = [
    {
      transaction_date: '2026-11-10',
      category: 'COURSE_INCOME',
      accounting_status: 'CURRENT',
      syllabus_id: 1,
      batch_name: '21',
      amount: 150000,
      is_accounting: true,
    },
    {
      transaction_date: '2026-11-12',
      category: 'TUTOR_PAYMENT',
      accounting_status: 'OUTSTANDING',
      syllabus_id: 1,
      batch_name: '21',
      amount: 40000,
      is_accounting: true,
    },
    {
      transaction_date: '2026-11-15',
      category: 'COURSE_INCOME',
      accounting_status: 'CURRENT',
      syllabus_id: 1,
      batch_name: 'Batch 22 (Physical)',
      amount: 80000,
      is_accounting: true,
    },
  ];

  // Billing rows from orders_v2 -> enrollments_v2 -> course_batches_v2
  // Batch 21 matches existing manual reference batch "21"; Batch 99 has NO manual accounting entry!
  const billingRows = [
    { syllabusId: 1, batchNo: 21, agreedFee: 200000, verifiedPaid: 150000, pendingVerification: 0, createdAt: '2026-11-01' },
    { syllabusId: 1, batchNo: 99, agreedFee: 50000, verifiedPaid: 10000, pendingVerification: 0, createdAt: '2026-12-01' },
  ];

  const { courseMap, batchMap } = aggregateCourseAndBatchAnalytics({
    accountingRows,
    syllabi,
    billingRows,
  });

  // Course-level totals still include ALL billing rows
  const course = courseMap.get(1);
  assert.ok(course);
  assert.equal(course.agreedFees, 250000);
  assert.equal(course.orderVerifiedRevenue, 160000);
  assert.equal(course.revenue, 230000);
  assert.equal(course.tutorOutstanding, 40000);

  // Batch-level map contains ONLY the 2 manual reference batches — NO synthetic "Batch 21" duplicate or "Batch 99"!
  const batches = Array.from(batchMap.values());
  assert.equal(batches.length, 2);
  assert.deepEqual(
    batches.map((b) => b.batch).sort(),
    ['21', 'Batch 22 (Physical)']
  );

  // Reference batch "21" received the matched billing data without renaming "21"
  const ref21 = batches.find((b) => b.batch === '21');
  assert.ok(ref21);
  assert.equal(ref21.agreedFees, 200000);
  assert.equal(ref21.revenue, 150000);
});

test('Reference batch matching is case-insensitive and preserves exact trimmed label', () => {
  assert.equal(normalizeReferenceBatchName('  Batch 14 (Online)  '), 'Batch 14 (Online)');
  assert.equal(sameReferenceBatch('Batch 14', ' batch 14 '), true);
  assert.equal(sameReferenceBatch('Batch 14', 'Batch 15'), false);
  assert.equal(sameReferenceBatch('', ''), false);
});

// ---------------------------------------------------------------------------
// 2. Orders — Pending Deposit Verification Filter
// ---------------------------------------------------------------------------

test('Pending Deposit Verification filter includes ONLY submitted deposits awaiting admin action', () => {
  const orders = [
    // Included: student submitted checkout proof, pending_amount > 0, status = pending
    {
      id: 'o1',
      deleted: false,
      status: 'pending',
      pending_amount: 5000,
      paid_amount: 0,
      payment_screenshots: ['/api/payment-proof/o1/file1'],
      screenshot_url: '/api/payment-proof/o1/file1',
    },
    // Included: student submitted remaining payment proof while previously verified
    {
      id: 'o2',
      deleted: false,
      status: 'pending',
      pending_amount: 10000,
      paid_amount: 5000,
      payment_screenshots: ['/api/payment-proof/o2/file1', '/api/payment-proof/o2/file2'],
    },
    // Excluded: unpaid booking with NO submitted payment proof
    {
      id: 'o3',
      deleted: false,
      status: 'pending',
      pending_amount: 0,
      paid_amount: 0,
      payment_screenshots: [],
      screenshot_url: '',
    },
    // Excluded: pending_amount > 0 but NO payment proof submitted
    {
      id: 'o4',
      deleted: false,
      status: 'pending',
      pending_amount: 3000,
      paid_amount: 0,
      payment_screenshots: [],
      screenshot_url: '',
    },
    // Excluded: already accepted deposit (pending_amount === 0)
    {
      id: 'o5',
      deleted: false,
      status: 'verified',
      pending_amount: 0,
      paid_amount: 15000,
      payment_screenshots: ['/api/payment-proof/o5/file1'],
    },
    // Excluded: rejected deposit
    {
      id: 'o6',
      deleted: false,
      status: 'rejected',
      pending_amount: 0,
      paid_amount: 0,
      payment_screenshots: ['/api/payment-proof/o6/file1'],
    },
    // Excluded: rejected status even if pending_amount lingered
    {
      id: 'o7',
      deleted: false,
      status: 'rejected',
      pending_amount: 2000,
      paid_amount: 0,
      payment_screenshots: ['/api/payment-proof/o7/file1'],
    },
    // Excluded: archived/deleted order
    {
      id: 'o8',
      deleted: true,
      status: 'pending',
      pending_amount: 5000,
      paid_amount: 0,
      payment_screenshots: ['/api/payment-proof/o8/file1'],
    },
  ];

  assert.equal(hasSubmittedPaymentProof(orders[0]), true);
  assert.equal(hasSubmittedPaymentProof(orders[2]), false);
  assert.equal(countPendingDepositVerifications(orders), 2);
  assert.deepEqual(
    orders.filter(isPendingDepositVerification).map((o) => o.id),
    ['o1', 'o2']
  );

  // After admin accepts o1 (pending_amount -> 0, status -> verified), it disappears automatically
  const afterAccept = { ...orders[0], pending_amount: 0, paid_amount: 5000, status: 'verified' };
  assert.equal(isPendingDepositVerification(afterAccept), false);

  // After admin rejects o2 (pending_amount -> 0), it disappears automatically
  const afterReject = { ...orders[1], pending_amount: 0, status: 'verified' };
  assert.equal(isPendingDepositVerification(afterReject), false);
});

// ---------------------------------------------------------------------------
// 3. Certificate Email Links: Download Fix (No 404 NoSuchBucket), LinkedIn, Review
// ---------------------------------------------------------------------------

test('Certificate download link NEVER exposes private Supabase Storage bucket URLs', () => {
  const brokenPublicUrl =
    'https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/certificates/generated/ar-2026-087-anish-kushwaha.jpg';

  const resolved = resolveSafeCertificateDownloadUrl(
    brokenPublicUrl,
    'AR-2026-087',
    'https://www.gyanhub.com.np'
  );
  assert.equal(resolved, 'https://www.gyanhub.com.np/certificate/AR-2026-087/download');
  assert.ok(!resolved.includes('/storage/v1/object/public/certificates/'));

  // Even without a certificate code, raw private storage URL is rejected safely
  const fallback = resolveSafeCertificateDownloadUrl(
    brokenPublicUrl,
    '',
    'https://www.gyanhub.com.np'
  );
  assert.equal(fallback, 'https://www.gyanhub.com.np/certificate');
});

test('Certificate email generates dynamic /review/[syllabus_id] URLs for syllabus 1, 2, 6 and handles missing safely', () => {
  assert.equal(buildCourseReviewUrl(1, 'https://www.gyanhub.com.np'), 'https://www.gyanhub.com.np/review/1');
  assert.equal(buildCourseReviewUrl('2', 'https://www.gyanhub.com.np'), 'https://www.gyanhub.com.np/review/2');
  assert.equal(buildCourseReviewUrl(6, 'https://www.gyanhub.com.np'), 'https://www.gyanhub.com.np/review/6');

  // Missing or invalid syllabus_id must NEVER hardcode a review URL
  assert.equal(buildCourseReviewUrl(null), '');
  assert.equal(buildCourseReviewUrl(undefined), '');
  assert.equal(buildCourseReviewUrl(0), '');
  assert.equal(buildCourseReviewUrl(-3), '');
  assert.equal(buildCourseReviewUrl('batch-uuid-123'), '');
  assert.equal(parseValidSyllabusId('6'), 6);
  assert.equal(parseValidSyllabusId('not-an-id'), null);
});

test('Certificate email generates valid LinkedIn Add-to-Profile URL and omits review CTA when syllabus_id is absent', () => {
  const varsWithSyllabus = buildCertificateEmailVariables({
    certificateCode: 'AR-2026-087',
    courseName: 'Architectural Visualization',
    issueDateIso: '2026-11-06',
    syllabusId: 1,
    candidateDownloadUrl:
      'https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/certificates/generated/ar-2026-087.jpg',
    baseUrl: 'https://www.gyanhub.com.np',
  });

  assert.equal(
    varsWithSyllabus.download_url,
    'https://www.gyanhub.com.np/certificate/AR-2026-087/download'
  );
  assert.equal(
    varsWithSyllabus.verify_url,
    'https://www.gyanhub.com.np/certificate/AR-2026-087'
  );
  assert.equal(varsWithSyllabus.review_url, 'https://www.gyanhub.com.np/review/1');
  assert.ok(varsWithSyllabus.review_cta_html.includes('https://www.gyanhub.com.np/review/1'));
  assert.ok(varsWithSyllabus.review_cta_html.includes('Write a Course Review'));
  assert.equal(varsWithSyllabus.linkedin_company_url, GYANHUB_LINKEDIN_COMPANY_URL);

  const liUrl = new URL(varsWithSyllabus.linkedin_url);
  assert.equal(liUrl.origin + liUrl.pathname, 'https://www.linkedin.com/profile/add');
  assert.equal(liUrl.searchParams.get('startTask'), 'CERTIFICATION_NAME');
  assert.equal(liUrl.searchParams.get('organizationName'), 'GyanHub');
  assert.equal(liUrl.searchParams.get('name'), 'Architectural Visualization');
  assert.equal(liUrl.searchParams.get('certId'), 'AR-2026-087');
  assert.equal(liUrl.searchParams.get('certUrl'), 'https://www.gyanhub.com.np/certificate/AR-2026-087');
  assert.equal(liUrl.searchParams.get('issueYear'), '2026');
  assert.equal(liUrl.searchParams.get('issueMonth'), '11');

  const varsMissingSyllabus = buildCertificateEmailVariables({
    certificateCode: 'GH-2026-NO-SYL',
    courseName: 'Custom Workshop',
    issueDateIso: '2026-12-01',
    syllabusId: null,
    baseUrl: 'https://www.gyanhub.com.np',
  });
  assert.equal(varsMissingSyllabus.review_url, '');
  assert.equal(varsMissingSyllabus.review_cta_html, '');
  assert.equal(varsMissingSyllabus.review_cta_text, '');
  assert.equal(
    buildCertificateVerifyUrl('GH-2026-NO-SYL', 'https://www.gyanhub.com.np'),
    'https://www.gyanhub.com.np/certificate/GH-2026-NO-SYL'
  );
  assert.equal(
    buildCertificateDownloadUrl('GH-2026-NO-SYL', 'https://www.gyanhub.com.np'),
    'https://www.gyanhub.com.np/certificate/GH-2026-NO-SYL/download'
  );
  assert.ok(buildLinkedInAddCredentialUrl({ courseName: 'Revit', certificateCode: 'R-1' }).startsWith('https://www.linkedin.com/profile/add?'));
});

test('Rendered a5_certificate_ready HTML renders real clickable Download, LinkedIn, and dynamic /review/[syllabus_id] anchors (never escaped HTML)', () => {
  const spec = DEFAULT_TEMPLATE_BY_SLUG.get('a5_certificate_ready');
  assert.ok(spec);

  for (const [code, syllabusId] of [
    ['AR-2026-087', 1],
    ['CERT-SYL-2', 2],
    ['ARCGIS-2026-091', 6],
  ]) {
    const vars = {
      student_name: 'Test Learner',
      course_name: `Course #${syllabusId}`,
      certificate_number: code,
      issue_date: 'Poush 9, 2083',
      ...buildCertificateEmailVariables({
        certificateCode: code,
        courseName: `Course #${syllabusId}`,
        issueDateIso: '2026-11-06',
        syllabusId,
        baseUrl: 'https://www.gyanhub.com.np',
      }),
    };

    const rendered = renderBrandedEmail({
      subjectTemplate: spec.subject_template,
      htmlBodyTemplate: spec.html_template,
      textBodyTemplate: spec.text_template,
      preheaderTemplate: spec.preheader_template,
      badgeText: spec.badgeText,
      badgeTone: spec.badgeTone,
      senderType: 'transactional',
      includeActivityDisclaimer: false,
      variables: vars,
    });

    assert.ok(
      rendered.html.includes(`href="https://www.gyanhub.com.np/certificate/${code}/download"`),
      `Expected clickable Download Certificate anchor for ${code}`
    );
    assert.ok(
      rendered.html.includes('href="https://www.linkedin.com/profile/add?'),
      `Expected clickable Add to LinkedIn anchor for ${code}`
    );
    assert.ok(
      rendered.html.includes(`href="https://www.gyanhub.com.np/review/${syllabusId}"`),
      `Expected clickable Write a Course Review anchor for syllabus ${syllabusId}`
    );
    assert.ok(
      !rendered.html.includes('&lt;table'),
      'review_cta_html must NOT be HTML-escaped into literal text'
    );
    assert.ok(
      rendered.text.includes(`https://www.gyanhub.com.np/review/${syllabusId}`),
      `Expected plain-text review link for syllabus ${syllabusId}`
    );
  }
});

// ---------------------------------------------------------------------------
// 4. Migration 049 Security, Data Separation & Attribution Safeguards
// ---------------------------------------------------------------------------

test('Migration 049 enforces Priya Mam note attribution, idempotency, and strict commission data separation', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/202612250049_priya_commission_and_notes.sql'
  );
  const rollbackPath = path.resolve(
    process.cwd(),
    'supabase/migrations/rollback_049_priya_commission_and_notes.sql'
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');
  const rollbackSql = fs.readFileSync(rollbackPath, 'utf8');

  // Commission edit/delete RPCs exist and are locked to service_role only
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.admin_update_desk_commission'));
  assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.admin_delete_desk_commission'));
  assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.admin_update_desk_commission'));
  assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.admin_delete_desk_commission'));

  // Data separation: admin_update_desk_commission and admin_delete_desk_commission
  // NEVER UPDATE or DELETE enrollments_v2, orders_v2, physical_leads, or gyanhub_accounting
  const commFunctionsSection = sql.slice(
    sql.indexOf('CREATE OR REPLACE FUNCTION public.admin_update_desk_commission'),
    sql.indexOf('CREATE OR REPLACE FUNCTION public.append_priya_admission_note')
  );
  assert.ok(!/UPDATE\s+public\.(enrollments_v2|orders_v2|physical_leads|gyanhub_accounting)/i.test(commFunctionsSection));
  assert.ok(!/DELETE\s+FROM\s+public\.(enrollments_v2|orders_v2|physical_leads|gyanhub_accounting)/i.test(commFunctionsSection));

  // Priya Mam note RPC attributes with "Notes added by Priya Mam" and uses admission_requests idempotency
  const noteSection = sql.slice(
    sql.indexOf('CREATE OR REPLACE FUNCTION public.append_priya_admission_note')
  );
  assert.ok(noteSection.includes('Notes added by Priya Mam'));
  assert.ok(noteSection.includes('public.admission_requests'));
  assert.ok(noteSection.includes('public.desk_audit_markers'));
  assert.ok(!/is_confirmed|locked_price|paid_amount|pending_amount|gyanhub_accounting|desk_commissions/i.test(noteSection));

  // Rollback script cleanly drops new functions
  assert.ok(rollbackSql.includes('DROP FUNCTION IF EXISTS public.append_priya_admission_note'));
  assert.ok(rollbackSql.includes('DROP FUNCTION IF EXISTS public.admin_delete_desk_commission'));
  assert.ok(rollbackSql.includes('DROP FUNCTION IF EXISTS public.admin_update_desk_commission'));
});
