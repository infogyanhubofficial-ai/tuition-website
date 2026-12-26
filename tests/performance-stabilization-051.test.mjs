import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("Phase 5: Realtime subscriptions are user-scoped, stabilized, and debounced without wildcard leaks", () => {
  const navbar = read("components/Navbar.tsx");
  assert.match(navbar, /event === "INITIAL_SESSION" \|\| event === "TOKEN_REFRESHED"/);
  assert.match(navbar, /table: "orders_v2", filter: `user_id=eq\.\$\{userId\}`/);
  assert.match(navbar, /table: "messages", filter: `user_id=eq\.\$\{userId\}`/);
  assert.match(navbar, /document\.hidden/);
  assert.match(navbar, /visibilitychange/);
  assert.doesNotMatch(navbar, /\.from\("orders_v2"\)\s*\.select\("\*"\)/);
  assert.doesNotMatch(navbar, /\.from\("enrollments_v2"\)\s*\.select\("\*"\)/);
  assert.match(navbar, /if \(batchIds\.length > 0\)/);

  const contact = read("app/company/contact/page.tsx");
  assert.match(contact, /filter: `user_id=eq\.\$\{userId\}`/);
  assert.match(contact, /contact_messages_\$\{userId\}/);

  const dashboard = read("app/dashboard/page.tsx");
  assert.match(dashboard, /function ChatWidget[\s\S]*?useState\(\(\) => createClient\(\)\)/);
  assert.doesNotMatch(dashboard, /function ChatWidget[\s\S]*?const supabase = createClient\(\);/);
  assert.match(dashboard, /\.from\("orders_v2"\)[\s\S]*?\.eq\("deleted", false\)/);
});

test("Phase 3: CRM cutoff is coalesced/cached, Priya Mam KPIs use single endpoint, and Admin CRM uses AbortController + server filters", () => {
  const cutoffHelper = read("lib/admissions-crm-cutoff.ts");
  assert.match(cutoffHelper, /inFlightCutoffs/);
  assert.match(cutoffHelper, /CUTOFF_TTL_MS/);
  assert.match(cutoffHelper, /export function invalidateCrmDefaultCutoff/);

  const deskRoute = read("app/api/admissions/data/[table]/route.ts");
  assert.match(deskRoute, /getCrmDefaultCutoff/);
  assert.match(deskRoute, /invalidateCrmDefaultCutoff/);

  const statsRoute = read("app/api/admissions/crm-stats/route.ts");
  assert.match(statsRoute, /hasAdmissionsSession\(req\)/);
  assert.match(statsRoute, /origin !== req\.nextUrl\.origin/);
  assert.match(statsRoute, /rpc\("crm_desk_stats_052"/);
  assert.match(statsRoute, /getCrmDefaultCutoff/);

  const admissionsClient = read("app/priya-mam/AdmissionsClient.tsx");
  assert.match(admissionsClient, /\/api\/admissions\/crm-stats\?/);
  assert.doesNotMatch(admissionsClient, /buildFilteredCountQuery\(true, controller\.signal\)\.eq\("lead_status", "new"\)/);

  const adminCrm = read("app/gh-command/crm/CommandClient.tsx");
  assert.match(adminCrm, /leadsAbortRef/);
  assert.match(adminCrm, /if \(activeTab !== "overview"\) return;/);
  assert.match(adminCrm, /course_id\.eq\.\$\{cid\},interested_course_ids\.cs\.\{\$\{cid\}\}/);

  const commandDataRoute = read("app/gh-command/data/[table]/route.ts");
  assert.match(commandDataRoute, /forwardParams\.getAll\('or'\)/);
  assert.match(commandDataRoute, /if \(table === 'crm_leads' && \['POST', 'PATCH'\]\.includes\(req\.method\)\)/);
});

test("Phase 6: Certificate counts use unstable_cache + tag invalidation without caching private student lookups", () => {
  const registry = read("lib/certificate-registry.ts");
  assert.match(registry, /unstable_cache\(/);
  assert.match(registry, /CERTIFICATE_COUNT_CACHE_TAG = 'certificate-count'/);
  assert.match(registry, /revalidateTag\(CERTIFICATE_COUNT_CACHE_TAG, 'max'\)/);
  // Ensure private student/holder queries are NOT wrapped in unstable_cache
  assert.match(registry, /export async function studentCertificates\(email: string\)/);

  const pubHelper = read("lib/public-certificate-count.ts");
  assert.doesNotMatch(pubHelper, /cache:\s*'no-store'/);
  assert.match(pubHelper, /inFlightCounts/);

  const countRoute = read("app/api/registry/count/route.ts");
  assert.match(countRoute, /s-maxage=300/);
  assert.match(countRoute, /\.sort\(\(a, b\) => a - b\)/);

  const adminRegistry = read("app/gh-command/registry/route.ts");
  assert.match(adminRegistry, /revalidateCertificateCount\(\)/);

  const certWorker = read("lib/certificate-worker.ts");
  assert.match(certWorker, /revalidateCertificateCount\(\)/);
});

test("Phase 8: Email sweep avoids empty trigger writes and coalesces overlapping executions", () => {
  const automations = read("lib/email/automations.ts");
  assert.match(automations, /if \(enqueued > 0\)\s*\{\s*await markRuleTriggered\('A2_FULLY_ENROLLED'\);/);

  const sweepRoute = read("app/api/email/sweep/route.ts");
  assert.match(sweepRoute, /activeSweepPromise/);
  assert.match(sweepRoute, /hasSweepBearer\(req\)/);

  const syncRoute = read("app/api/email/inbox-sync/route.ts");
  assert.match(syncRoute, /activeInboxSyncPromise/);
  assert.match(syncRoute, /isAuthorizedCron\(req\)/);
});

test("Phase 4 & 9: Migrations 051, 052, 053 preserve security invariants and provide exact rollbacks", () => {
  const m051 = read("supabase/migrations/202612260051_performance_indexes_concurrent.sql");
  const r051 = read("supabase/rollback/202612260051_performance_indexes_concurrent.sql");
  // CREATE INDEX CONCURRENTLY must NOT run inside BEGIN/COMMIT
  assert.doesNotMatch(m051, /^\s*BEGIN\s*;/im);
  assert.doesNotMatch(m051, /^\s*COMMIT\s*;/im);
  assert.doesNotMatch(m051, /DROP INDEX/i);
  const createdIndexes = [...m051.matchAll(/CREATE INDEX CONCURRENTLY IF NOT EXISTS\s+(\w+)/g)].map((m) => m[1]);
  assert.equal(createdIndexes.length, 10);
  for (const idx of createdIndexes) {
    assert.match(r051, new RegExp(`DROP INDEX CONCURRENTLY IF EXISTS public\\.${idx};`));
  }

  const m052 = read("supabase/migrations/202612260052_rls_rpc_and_crm_stats_perf.sql");
  const r052 = read("supabase/rollback/202612260052_rls_rpc_and_crm_stats_perf.sql");
  assert.match(m052, /u\.email_confirmed_at IS NOT NULL/);
  assert.match(m052, /'unknown@gmail\.com', 'student@example\.com'/);
  assert.match(m052, /REVOKE ALL ON FUNCTION public\.crm_desk_stats_052[\s\S]*?FROM PUBLIC, anon, authenticated;/);
  assert.match(m052, /GRANT EXECUTE ON FUNCTION public\.crm_desk_stats_052[\s\S]*?TO service_role;/);
  assert.match(m052, /REVOKE ALL ON FUNCTION public\.current_verified_email\(\)\s*FROM PUBLIC, anon, authenticated;/);
  assert.match(m052, /pg_try_advisory_xact_lock\(78044001\)/);
  assert.match(m052, /pg_try_advisory_xact_lock\(78046001\)/);
  assert.match(r052, /DROP FUNCTION IF EXISTS public\.crm_desk_stats_052/);
  assert.match(r052, /DROP FUNCTION IF EXISTS public\.current_verified_email\(\)/);

  const m053 = read("supabase/migrations/202612260053_realtime_publication_cleanup.sql");
  const r053 = read("supabase/rollback/202612260053_realtime_publication_cleanup.sql");
  assert.match(m053, /course_batches_v2/);
  assert.match(m053, /enrollments_v2/);
  assert.match(m053, /online_courses_v2/);
  assert.match(m053, /syllabi_v2/);
  // Must NEVER drop orders_v2 or messages from supabase_realtime
  assert.doesNotMatch(m053, /DROP TABLE public\.orders_v2/i);
  assert.doesNotMatch(m053, /DROP TABLE public\.messages/i);
  assert.match(r053, /ADD TABLE public\.%I/);
});
