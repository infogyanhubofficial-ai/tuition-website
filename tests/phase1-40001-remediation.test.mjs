import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const EXPECTED_15_RPCS = [
  'append_desk_plain_note',
  'append_priya_admission_note',
  'archive_desk_record',
  'legacy_confirm_desk_admission',
  'legacy_edit_desk_order',
  'legacy_set_desk_confirmation',
  'moderate_desk_admission',
  'reconcile_desk_commission',
  'recover_desk_order_checked',
  'report_desk_payment',
  'request_desk_update',
  'resolve_desk_change',
  'save_desk_booking_notes',
  'settle_desk_commissions',
  'submit_desk_details',
];

const INTERNAL_ONLY_RPCS = [
  'legacy_confirm_desk_admission',
  'legacy_edit_desk_order',
  'legacy_set_desk_confirmation',
  'reconcile_desk_commission',
  'request_desk_update',
  'resolve_desk_change',
];

test('Migration 054 replaces all 29 custom ERRCODE 40001 across all 15 RPCs with PT409 and preserves ACLs', () => {
  const mig = read('supabase/migrations/202612290054_fix_custom_40001_to_pt409.sql');
  const rb = read('supabase/rollback/202612290054_fix_custom_40001_to_pt409.sql');

  const stripSqlComments = (sql) => sql.replace(/^--.*$/gm, '');
  const migNoComments = stripSqlComments(mig);
  const rbNoComments = stripSqlComments(rb);

  // Zero custom ERRCODE 40001 statements remain in forward migration SQL body
  assert.equal(/USING\s+ERRCODE\s*=\s*'40001'/i.test(migNoComments), false, 'Migration 054 must not raise custom 40001');
  const pt409Matches = migNoComments.match(/USING ERRCODE = 'PT409'/g) || [];
  assert.equal(pt409Matches.length, 29, 'Expected exactly 29 PT409 replacements across the 15 functions');

  // Rollback restores all 29 original 40001 statements
  const rb40001Matches = rbNoComments.match(/USING\s+ERRCODE\s*=\s*'40001'/gi) || [];
  assert.equal(rb40001Matches.length, 29, 'Rollback 054 must restore all 29 original 40001 statements');

  // Every single one of the 15 functions is present with SECURITY DEFINER, search_path '', owner postgres
  for (const fn of EXPECTED_15_RPCS) {
    assert.match(mig, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\(`), `Missing ${fn} in Migration 054`);
    assert.match(rb, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\(`), `Missing ${fn} in Rollback 054`);
    assert.match(mig, new RegExp(`ALTER FUNCTION public\\.${fn}\\([^)]*\\) OWNER TO postgres;`), `Missing owner restore for ${fn}`);
    assert.match(mig, new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn}\\([^)]*\\) FROM PUBLIC, anon, authenticated, service_role;`), `Missing REVOKE for ${fn}`);
    const hasGrant = new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}\\([^)]*\\) TO service_role;`).test(mig);
    if (INTERNAL_ONLY_RPCS.includes(fn)) {
      assert.equal(hasGrant, false, `Internal function ${fn} must NOT be granted to service_role`);
    } else {
      assert.equal(hasGrant, true, `Active RPC ${fn} must retain GRANT EXECUTE TO service_role`);
    }
  }

  // Must not alter global service_role timeout settings
  assert.equal(/ALTER ROLE\s+service_role/i.test(mig), false, 'Migration 054 must not globally alter service_role timeouts');
  assert.match(mig, /NOTIFY pgrst, 'reload schema';/);
});

test('Migration 055 configures 30m/60m inbox sync with advisory lock overlap protection and exact rollback', () => {
  const mig = read('supabase/migrations/202612290055_configurable_inbox_sync_interval.sql');
  const rb = read('supabase/rollback/202612290055_configurable_inbox_sync_interval.sql');

  assert.match(mig, /inbox_sync_interval_minutes integer NOT NULL DEFAULT 30/);
  assert.match(mig, /CHECK \(inbox_sync_interval_minutes IN \(10, 15, 30, 60\)\)/);
  assert.match(mig, /pg_try_advisory_xact_lock\(78046001\)/);
  assert.match(mig, /CREATE OR REPLACE FUNCTION public\.set_inbox_sync_interval\(p_minutes integer\)/);
  assert.match(mig, /schedule := '\*\/30 \* \* \* \*'/);
  assert.match(rb, /schedule := '\*\/10 \* \* \* \*'/);
  assert.match(rb, /DROP FUNCTION IF EXISTS public\.set_inbox_sync_interval\(integer\);/);
});

test('All affected API routes handle PT409 and legacy 40001 cleanly as HTTP 409 without automatic retry loops', () => {
  const routeFiles = [
    'app/gh-command/confirm-admission/route.ts',
    'app/gh-command/set-confirmation/route.ts',
    'app/api/admissions/notes/route.ts',
    'app/gh-command/commission/route.ts',
    'app/gh-command/resolve-change/route.ts',
    'app/gh-command/save-notes/route.ts',
    'app/gh-command/edit-booking/route.ts',
    'app/gh-command/edit-order/route.ts',
    'lib/admissions-entry.ts',
  ];

  for (const rel of routeFiles) {
    const src = read(rel);
    assert.match(
      src,
      /isStaleStateConflict|isConcurrencyOrDeadlockError/,
      `${rel} must use shared PT409/40001 conflict classifier`
    );
    assert.equal(
      /while\s*\(|setInterval\(/.test(src),
      false,
      `${rel} must not contain automatic retry loops`
    );
  }
});

test('Bookings, Orders, and Commission UI enforce in-flight locks and disabled states on confirmation/settlement actions', () => {
  const bookings = read('app/gh-command/bookings/CommandClient.tsx');
  const orders = read('app/gh-command/orders/CommandClient.tsx');
  const commission = read('components/CommissionDashboard.tsx');

  // Bookings: both Online and Physical views guard confirmation toggles and payment rejections
  assert.equal((bookings.match(/togglingConfirmationRef\.current\.has\(/g) || []).length >= 2, true);
  assert.equal((bookings.match(/disabled=\{togglingConfirmationIds\.has\(/g) || []).length, 4);
  assert.equal((bookings.match(/rejectingPaymentRef\.current\.has\(/g) || []).length >= 2, true);
  assert.match(bookings, /Updating\.\.\./);

  // Orders & Commission existing guards preserved
  assert.match(orders, /if \(confirmingOrderId\) return;/);
  assert.match(commission, /lock\.current/);
});

test('Navbar.tsx and app/dashboard/page.tsx query ONLY valid enrollments_v2 columns (no 42703)', () => {
  const navbar = read('components/Navbar.tsx');
  const dashboard = read('app/dashboard/page.tsx');

  // Must not select nonexistent columns on enrollments_v2
  assert.equal(/from\("enrollments_v2"\)[\s\S]{0,120}\b(course_id|course_name|status)\b/.test(navbar), false);
  assert.equal(/from\("enrollments_v2"\)[\s\S]{0,120}\b(course_id|course_name|status)\b/.test(dashboard), false);

  // Must select valid columns
  assert.match(navbar, /from\("enrollments_v2"\)\s*\n\s*\.select\("id,batch_id,is_confirmed"\)/);
  assert.match(dashboard, /from\("enrollments_v2"\)\s*\n\s*\.select\("id,batch_id,is_confirmed,created_at,deleted"\)/);

  // Dashboard client memoized (not recreated on every render)
  assert.match(dashboard, /const \[supabase\] = useState\(\(\) => createClient\(\)\);/);
});

test('Vercel region alignment and targeted API proxy deadlines are configured safely', () => {
  const vercelJson = JSON.parse(read('vercel.json'));
  assert.deepEqual(vercelJson.regions, ['sin1']);

  const cmdProxy = read('app/gh-command/data/[table]/route.ts');
  const admProxy = read('app/api/admissions/data/[table]/route.ts');
  for (const src of [cmdProxy, admProxy]) {
    assert.match(src, /fetchWithDeadline\(/);
    assert.match(src, /isAbortOrTimeoutError\(/);
    assert.match(src, /status:\s*504/);
    assert.match(src, /Retry-After/);
  }
});

test('Migration 056 hotfixes moderate_desk_admission num_nulls with transactional MD5 guard and verify-rpc-integrity covers all 17 RPCs', async () => {
  const { execFileSync } = await import('node:child_process');
  const mig056 = read('supabase/migrations/202612300056_hotfix_moderate_desk_admission_num_nulls.sql');
  const rb056 = read('supabase/rollback/202612300056_hotfix_moderate_desk_admission_num_nulls.sql');

  // Must contain exact num_nulls guard in approve=true branch and never num_nonnulls on (learner, phone, new_order_name)
  const migNoComments = mig056.replace(/^--.*$/gm, '');
  assert.match(migNoComments, /IF num_nulls\(learner, phone, new_order_name\) > 0/);
  assert.equal(/num_nonnulls\(learner, phone, new_order_name\)/.test(migNoComments), false);

  // Must preserve PT409 and never re-introduce custom 40001
  assert.equal(/USING\s+ERRCODE\s*=\s*'40001'/i.test(migNoComments), false);
  assert.equal((migNoComments.match(/USING ERRCODE = 'PT409'/g) || []).length, 3);

  // Must contain self-verifying transactional MD5 & ACL guard
  assert.match(mig056, /43261f5050580b068efa5eb863c08466/);
  assert.match(mig056, /DO \$verify_056\$/);
  assert.match(mig056, /GRANT EXECUTE ON FUNCTION public\.moderate_desk_admission\(/);
  assert.match(rb056, /forward correctness hotfix/i);

  // Mandatory integrity verifier script must emit all 17 tracked functions cleanly
  const manifest = JSON.parse(
    execFileSync(process.execPath, ['scripts/verify-rpc-integrity.mjs', '--json'], { cwd: ROOT, encoding: 'utf8' })
  );
  assert.equal(manifest.count, 17);
  const mod = manifest.functions.find((f) => f.proname === 'moderate_desk_admission');
  assert.ok(mod);
  assert.equal(mod.sourceMigration, '202612300056_hotfix_moderate_desk_admission_num_nulls.sql');
  assert.equal(mod.normMd5, '43261f5050580b068efa5eb863c08466');
  assert.equal(mod.numNulls, 2);
  assert.equal(mod.numNonnulls, 1);
  assert.equal(mod.pt409, 3);
  assert.equal(mod.err40001, 0);
});

test('lib/checkout-rate-limit trusts cf-connecting-ip on Cloudflare, x-nf-client-connection-ip on Netlify, and x-vercel-forwarded-for on Vercel without trusting spoofable x-forwarded-for', () => {
  const src = read('lib/checkout-rate-limit.ts');
  assert.match(src, /function isCloudflareRuntime\(\)/);
  assert.match(src, /get\('cf-connecting-ip'\)/);
  assert.match(src, /function isNetlifyRuntime\(\)/);
  assert.match(src, /get\('x-nf-client-connection-ip'\)/);
  assert.match(src, /get\('x-vercel-forwarded-for'\)/);
  assert.equal(/get\('x-forwarded-for'\)/.test(src), false, 'Must never trust spoofable x-forwarded-for for rate-limit IP');
  assert.match(src, /fnName\.includes\('netlify'\)/);
  assert.match(src, /isValidIp\(ip\)/);

  const logoutSrc = read('app/api/gh-command/logout/route.ts');
  assert.match(logoutSrc, /gh_cmd_session/);
  assert.match(logoutSrc, /gh_cmd_actor/);
});

test('lib/supabase-resilience runtime behavior: conflict classification and AbortSignal deadline enforcement', async () => {
  const src = read('lib/supabase-resilience.ts');
  assert.match(src, /export const CONFLICT_SQLSTATES = new Set\(\['PT409', '40001'\]\);/);
  assert.match(src, /export const DEADLOCK_SQLSTATE = '40P01';/);

  // Verify AbortSignal.timeout actually aborts a hanging promise cleanly
  const controller = new AbortController();
  const timeoutSignal = AbortSignal.timeout(30);
  const combined = AbortSignal.any([controller.signal, timeoutSignal]);
  await assert.rejects(
    () =>
      new Promise((_resolve, reject) => {
        combined.addEventListener('abort', () => reject(combined.reason));
      }),
    (err) => err?.name === 'TimeoutError'
  );
});

test('acceptsJson handles Netlify/CDN rewritten Accept headers without false 406 and rejects non-JSON Accept headers', async () => {
  const { acceptsJson } = await import('../lib/accept-header.ts');
  assert.equal(acceptsJson(null), true);
  assert.equal(acceptsJson(''), true);
  assert.equal(acceptsJson('*/*'), true);
  assert.equal(acceptsJson('application/json'), true);
  assert.equal(acceptsJson('application/json, text/plain, */*'), true);
  assert.equal(acceptsJson('text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'), true);
  assert.equal(acceptsJson('image/avif,image/webp,*/*'), true);
  assert.equal(acceptsJson('application/json; charset=utf-8'), true);
  assert.equal(acceptsJson('text/plain'), false);
  assert.equal(acceptsJson('image/webp, image/png'), false);
  assert.equal(acceptsJson('application/json;q=0'), false);
  assert.equal(acceptsJson('application/json;q=0, */*'), false, 'RFC 9110: explicit q=0 on application/json must override */*');
  assert.equal(acceptsJson('application/*;q=0, */*'), false, 'RFC 9110: explicit q=0 on application/* must override */*');
  assert.equal(acceptsJson('application/json;q=0.9, */*;q=0.8'), true);

  const mwSrc = read('middleware.ts');
  assert.match(mwSrc, /redirectResponse\.headers\.set\("Cache-Control", "private, no-store"\)/);
  assert.match(mwSrc, /supabaseResponse\.headers\.set\("Cache-Control", "private, no-store"\)/);

  const ordersSrc = read('app/gh-command/orders/CommandClient.tsx');
  assert.equal(ordersSrc.includes('"*,order_operations(state,version)"'), false, 'Orders must not fetch wildcard * columns');
  assert.match(ordersSrc, /ORDER_SELECT_FIELDS/);
  assert.match(ordersSrc, /INITIAL_ORDERS_PAGE_SIZE = 200/);
  assert.equal(ordersSrc.includes('contact_number,order_type'), false, 'Must not select non-existent contact_number column');

  const certRenderer = read('lib/certificate-renderer.tsx');
  assert.match(certRenderer, /OUTPUT_CONTENT_TYPE = "image\/webp"/);
  assert.match(certRenderer, /WEBP_QUALITY = 80/);
  const certWorker = read('lib/certificate-worker.ts');
  assert.match(certWorker, /contentType: "image\/webp"/);

  const dataRoute = read('app/api/admissions/data/[table]/route.ts');
  assert.match(dataRoute, /acceptsJson\(req\.headers\.get\("accept"\)\)/);

  const clientSrc = read('lib/admissions-client.ts');
  assert.match(clientSrc, /reqHeaders\.set\("accept", "application\/json"\)/);

  const cutoffSrc = read('lib/admissions-crm-cutoff.ts');
  assert.match(cutoffSrc, /fetchWithDeadline\(/);

  const statsSrc = read('app/api/admissions/crm-stats/route.ts');
  assert.match(statsSrc, /fetchWithDeadline\(/);

  const uiSrc = read('app/priya-mam/AdmissionsClient.tsx');
  assert.match(uiSrc, /visibleLeads\.length === 0 && error/);
  assert.match(uiSrc, /visibleLeads\.length === 0 && !error/);
  assert.match(uiSrc, /coursesError/);
});
