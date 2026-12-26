# GyanHub — Master Performance Optimization & Production Stabilization Report

**Date:** December 26, 2026  
**Prepared on Branch:** `perf/disk-io-optimization-051` (branched cleanly from `origin/main` at `c5d52d1`)  
**Production Baseline:** `https://www.gyanhub.com.np` · Commit `c5d52d1` · Vercel Deployment `dpl_4zubySsvEwxGpkGYwqVBxhCcLoFa`  
**Supabase Project:** `zuktarghyexwodqnnxlu` (Free Plan — Rs. 0 additional cost)  
**Production Database Status:** **NOT MODIFIED** (read-only audit queries only; Migrations `051`–`053` are prepared on branch and awaiting explicit owner approval)

---

## 1. Executive Summary

Supabase triggered a Disk IO Budget depletion warning on project `zuktarghyexwodqnnxlu`. Through a combination of full repository analysis and strictly read-only production catalog/plan inspection (`pg_indexes`, `pg_trigger`, `pg_policies`, `pg_stat_user_indexes`, `pg_publication_tables`, `cron.job`, `extensions.pg_stat_statements`, and non-executing `EXPLAIN` plans), we identified six concrete, actively recurring database and client-side bottlenecks that waste CPU, logical buffers, and physical temporary disk writes—and separated them cleanly from historical, non-recurring statistics.

All application-side optimizations and three individually reversible SQL migrations (`051`, `052`, `053`) have been implemented, type-checked (`npx tsc --noEmit` = 0 errors), tested (`71/71` unit & regression tests passing), and production-built (`npm run build` = exit `0`, 86 routes) on branch `perf/disk-io-optimization-051` **without altering financial logic, weakening RLS/security, adding any paid infrastructure, pushing to `main`, or mutating the production database**.

---

## 2. Verified Root Cause & Remaining Uncertainty

### Confirmed Ongoing Workload Drivers (Evidence-Backed from Live `pg_stat_statements` + `EXPLAIN`)

1. **Unfiltered Realtime Subscriptions + Unused Publication Tables (`realtime.list_changes`: 273,780 calls · 2,867,421 ms · 385.69M buffer hits; `set_config`: 46.60M calls)**
   - `components/Navbar.tsx` mounted on every page subscribed every logged-in user to unfiltered `orders_v2` (`event: "*"`) and unfiltered `messages` (`event: "INSERT"`), tore down and recreated the channel on every `TOKEN_REFRESHED` event because the effect depended on the full `user` object reference, and fired 4 parallel `select("*")` queries (including a full `course_batches_v2` scan) even in hidden tabs.
   - `app/company/contact/page.tsx` subscribed to unfiltered `messages` (`event: "INSERT"`) without `filter: user_id=eq.${userId}`.
   - `app/dashboard/page.tsx` (`ChatWidget`) instantiated `createClient()` directly in the render body with `supabase` in its `useEffect` dependency array.
   - `supabase_realtime` publication includes **4 tables with zero subscribers anywhere in the codebase** (`course_batches_v2`, `enrollments_v2`, `online_courses_v2`, `syllabi_v2`), emitting unnecessary WAL records into logical replication.
2. **Repeated CRM Exact-Count Scans & Temp-Disk Spills (`crm_leads`: 7,400+ exact-count calls · 1,313,520 ms; 4-date OR query: 1,099 disk reads + 4,180 temp blocks written)**
   - Every single Priya Mam CRM load or filter change sent 1 `GET` + 6 parallel `HEAD` requests to `/api/admissions/data/crm_leads`, and **each of those 7 requests independently executed `fetchCrmDefaultCutoff()`** (`offset=1999, limit=1, Prefer: count=exact` on `effective_import_at DESC`) plus its own `count=exact` query (**14 exact-count CRM scans per load/filter change**).
   - Admin CRM (`app/gh-command/crm/CommandClient.tsx`) ran un-abortable multi-page `while(true)` loops pulling `call_notes` JSONB across all matching rows without pushing `courseFilter` or `statusFilter` to PostgreSQL, and with **no indexes on `crm_leads(updated_at)` or `crm_leads(last_contacted_at)`**, causing Incremental Sorts and physical temporary disk spills (`4,180`–`11,426` temp blocks written).
3. **Uncached Certificate Exact Counts (`certificates`: 6,054 calls · 870,045 ms · 346 disk reads)**
   - `certificateCount()` in `lib/certificate-registry.ts` executed an uncached `SELECT count(id)` Sequential Scan (confirmed by live `EXPLAIN`) on every `/certificate` SSR visit (`force-dynamic`), homepage ISR refresh, and course-page client visit (`lib/public-certificate-count.ts` explicitly passed `{ cache: 'no-store' }`, defeating both browser and CDN caching).
4. **Unindexed Guest Orders/Enrollments + Per-Row `auth.users` RLS Subqueries (`orders_v2` lookup: 372 ms avg; `student_learning_batches()`: ~610 ms avg)**
   - Live catalog counts proved **94.1% of `orders_v2` (1,525 / 1,621)** and **97.2% of `enrollments_v2` (1,196 / 1,231)** have `user_id IS NULL`.
   - Neither table had indexes on `user_id`, `email`, or `lower(btrim(email))` (`EXPLAIN` confirmed `Seq Scan on orders_v2`).
   - Because `owns_learning_record()` → `is_verified_email()` is a `SECURITY DEFINER` SQL function taking a row column, PostgreSQL evaluated `SELECT 1 FROM auth.users WHERE id = auth.uid() ...` up to **1,525 times per student query**.
5. **Email Cron & Sweep Overhead (`dispatch_due_email_jobs_if_any`: 1,266 calls · 92,008 ms · 622,354 buffer hits)**
   - `email_jobs` lacked a partial index matching `(next_attempt_at, scheduled_at) WHERE status = 'queued'`, `dispatch_due_email_jobs_if_any` / `dispatch_inbox_sync_10m` lacked non-blocking advisory locks against overlapping ticks, and `sweepEligibleFullyPaidAdmissions()` wrote an `UPDATE public.email_automation_rules` row even when 0 jobs were enqueued.

### Historical Findings & Honest Remaining Uncertainty

- **`desk_review_events` (46,476,371 historical sequential scans) & `orders_v2_pkey` (92,995,897 historical index scans):**
  - Live production inspection confirmed `pg_stat_database.stats_reset` is `NULL` (table/index counters accumulate since database creation, whereas `pg_stat_statements` covers only the recent ~11d 16h window).
  - `desk_review_events` currently contains only **7 total rows (0 open)**, is **not** in `supabase_realtime`, already has `idx_desk_review_events_open` (Migration `035`), had **0 new scans** during the Dec 26 measurement window, and did **not** appear in the top 25 `pg_stat_statements` queries.
  - **Remaining uncertainty:** Because historical `pg_stat_statements` entries from earlier deployments have rotated out, we cannot attribute the 46.47M historical `desk_review_events` / 92.99M `orders_v2_pkey` totals to a single historical commit with 100% certainty; however, verified live evidence confirms they are **not** actively recurring under current production commit `c5d52d1`.
- **Note on logical vs. physical I/O:** Shared buffer hits (`385.69M` on `realtime.list_changes`, `14.55M` on CRM) represent in-memory logical page accesses (CPU cost), whereas actual Disk IO Budget consumption is driven primarily by physical reads (`shared_blks_read`), WAL writes (including unnecessary `UPDATE`s and logical decoding), and **temporary disk spills** (`temp_blks_written`: `4,180`–`11,426` blocks on CRM queries).

---

## 3. Existing Deployment Baseline

| Component | Verified Baseline State |
|---|---|
| Production Commit (`origin/main`) | `c5d52d1` |
| Production Vercel Deployment | `dpl_4zubySsvEwxGpkGYwqVBxhCcLoFa` (`https://www.gyanhub.com.np`) |
| Latest Applied DB Migration | `050` (`202612250050_round3_commission_status_and_unread_alerts.sql`) |
| Next Available Migration Numbers | `051`, `052`, `053` |
| Active `pg_cron` Jobs | `gyanhub_email_due_sweep_2m` (`*/2 * * * *`), `gyanhub_email_inbox_sync_10m` (`*/10 * * * *`) |
| Vercel Cron (`vercel.json`) | `/api/email/sweep` (`0 3 * * *`) |
| Existing Backups | Controlled `pg_dump` + DPAPI-encrypted archive workflow in `scripts/apply-email-migrations-prod.ps1` (last verified backup SHA256 recorded during Migration 042/043; fresh pre-migration backup recommended before running 051–053) |
| Legacy Unauthenticated `/api/send-email` | Disabled (`410 Gone`) |
| Obsolete Deployments / Browser Tabs | No service worker (`sw.js`) exists in `public/`; old open browser tabs running pre-fix `Navbar.tsx` or `AdmissionsClient.tsx` will stop generating legacy requests once reloaded after frontend deployment. |

---

## 4. Database & Application Findings (Candidate Index Validation)

All candidate indexes from Phase 4 were validated against live `pg_indexes` (47 existing indexes), row/NULL distribution, and non-executing `EXPLAIN` plans:

| Index Candidate | Existing Equivalent? | Live Evidence | Decision |
|---|---|---|---|
| `orders_v2.user_id` | None | `EXPLAIN`: `Seq Scan on orders_v2`; grows as users link accounts | **Create** (`idx_orders_v2_user_active`, partial, ~16 KB) |
| `orders_v2` normalized guest email (`lower(btrim(email))`) | None | 1,525 / 1,621 (94.1%) rows have `user_id IS NULL` | **Create** (`idx_orders_v2_guest_email_lower`, partial, ~48 KB) |
| `orders_v2.email` (exact guest match) | None | PostgREST `email = $2` in `Navbar` & `dashboard` (463 calls, 372 ms avg) | **Create** (`idx_orders_v2_guest_email_exact`, partial, ~48 KB) |
| `enrollments_v2` normalized guest email + `batch_id` | None (`unique_student_batch` is `(user_id, batch_id)`) | 1,196 / 1,231 (97.2%) rows have `user_id IS NULL`; `student_learning_batches()` ~610 ms avg | **Create** (`idx_enrollments_v2_guest_email_lower` + `idx_enrollments_v2_batch_active`) |
| `crm_leads.updated_at` | None | Used by 4-date OR window (4,180 temp blocks written) & `enrolledToday` | **Create** (`idx_crm_leads_updated_active`, partial `WHERE deleted_at IS NULL`) |
| `crm_leads.last_contacted_at` | None | `EXPLAIN` Query D: `Bitmap Heap Scan + Sort` on Priya Mam default sort | **Create** (`idx_crm_leads_last_contacted_active`, partial `WHERE deleted_at IS NULL`) |
| `crm_leads.follow_up_date` | `idx_crm_leads_followup` **already exists** (6,044 scans) | Already indexed & actively used | **Unnecessary** (preserve existing) |
| `desk_review_events` open by invoice | `idx_desk_review_events_open` **already exists** (Migration `035`) | 0 open / 7 total rows (1 page) | **Unnecessary** (preserve existing) |
| `certificates (syllabus_id)` active | None | `EXPLAIN` Query E: `Seq Scan on certificates` | **Create** (`idx_certificates_active_syllabus`, partial) |
| `messages (user_id, created_at DESC)` | None (only PK) | Queried by `Navbar`, Contact `ChatBox`, Dashboard `ChatWidget` | **Create** (`idx_messages_user_created`) |
| `email_jobs` queued due check | `email_jobs_runnable_idx` omits `scheduled_at` | `dispatch_due_email_jobs_if_any` 1,266 calls / 92 s | **Create** (`idx_email_jobs_queued_due`, partial) |

**Existing indexes removed:** **0** (zero existing indexes dropped).

---

## 5. Implemented Improvements & Task Classification Matrix

| Area | Improvement | Classification |
|---|---|---|
| **Realtime (`Navbar.tsx`)** | User-scoped `filter: user_id=eq.${userId}` on `orders_v2` & `messages`; ignore `TOKEN_REFRESHED` channel churn; 1.5s debounce + hidden-tab deferral (`visibilitychange`); minimal column projection; skip `course_batches_v2` query when user has 0 enrollments | **Implemented but awaiting deployment** |
| **Realtime (`contact/page.tsx`, `dashboard/page.tsx`)** | Added server-side `filter: user_id=eq.${userId}` + deduplication in Contact `ChatBox`; stabilized `createClient()` via `useState` in Dashboard `ChatWidget` (fixes re-subscribe on render); explicit column selection + `.eq("deleted", false)` pushdown | **Implemented but awaiting deployment** |
| **Priya Mam CRM (`crm-stats`, `admissions-crm-cutoff.ts`, `AdmissionsClient.tsx`)** | Shared 15s TTL + in-flight coalesced `getCrmDefaultCutoff()` (invalidated on CRM mutations); consolidated 6 parallel browser `HEAD` requests into 1 `/api/admissions/crm-stats` endpoint using 1-pass `crm_desk_stats_052` RPC with safe zero-downtime fallback | **Implemented but awaiting deployment** |
| **Admin CRM (`gh-command/crm/CommandClient.tsx`, `gh-command/data/[table]/route.ts`)** | Added `AbortController` cancellation on multi-page `fetchLeads()`; pushed `courseFilter` and `statusFilter` to PostgreSQL; normalized multiple `or=` filters cleanly to `and=(or(...),or(...))`; lazy-loaded Insights leads only when `activeTab === "overview"` | **Implemented but awaiting deployment** |
| **Commission Polling (`CommissionDashboard.tsx`)** | Reduced Priya Mam desk polling from 30s → 120s and throttled window `focus` refresh to ≥30s | **Implemented but awaiting deployment** |
| **Certificate Count Caching (`certificate-registry.ts`, `public-certificate-count.ts`, `/api/registry/count`, `registry/route.ts`, `certificate-worker.ts`)** | Added 300s Next.js `unstable_cache` (`certificate-count` tag) with immediate `revalidateTag` invalidation on certificate create/update/delete/restore; sorted/deduplicated `syllabusIds` cache keys; removed `{ cache: 'no-store' }` and added client in-flight deduplication; kept all private student/holder queries uncached | **Implemented but awaiting deployment** |
| **Email Automation & Cron (`automations.ts`, `sweep/route.ts`, `inbox-sync/route.ts`)** | Eliminated unnecessary `UPDATE email_automation_rules` on empty A2 sweeps (`enqueued === 0`); added in-process single-flight concurrency coalescing | **Implemented but awaiting deployment** |
| **Migration `051` (10 Concurrent Indexes)** | Zero-lock `CREATE INDEX CONCURRENTLY IF NOT EXISTS` SQL + exact `DROP INDEX CONCURRENTLY` rollback | **Awaiting owner approval** |
| **Migration `052` (InitPlan Verified-Email RLS, Fast `student_learning_batches()`, `crm_desk_stats_052`, Advisory-Locked Cron)** | Transactional function optimizations + exact verbatim rollback | **Awaiting owner approval** |
| **Migration `053` (`supabase_realtime` Publication Cleanup)** | Safely drops only the 4 unused tables (`course_batches_v2`, `enrollments_v2`, `online_courses_v2`, `syllabi_v2`), preserving `orders_v2` and `messages`, with exact rollback | **Awaiting owner approval** |
| **Legacy Permissive RLS Policy Consolidation** | All inspected tables already protected by active `RESTRICTIVE` policies; legacy policy cleanup deferred to separate dedicated audit to avoid behavioral regressions | **Unnecessary based on evidence (optional future cleanup)** |
| **Adding `desk_review_events` or `crm_leads.follow_up_date` Indexes** | Both `idx_desk_review_events_open` and `idx_crm_leads_followup` already exist in production | **Unnecessary based on evidence** |
| **Rewriting `crm_moderation_040`** | Not in top 25 `pg_stat_statements` queries; already lazy-loaded only when Moderation tab is clicked | **Unnecessary based on evidence** |
| **TypeScript, Unit/Regression Tests, Production Build** | `npx tsc --noEmit` (0 errors), `71/71` tests passing (including 5 new stabilization tests), `npm run build` exit `0` | **Completed and verified** |

---

## 6. Changed File Paths (`perf/disk-io-optimization-051`)

### Modified Application Files
- `components/Navbar.tsx`
- `components/CommissionDashboard.tsx`
- `app/company/contact/page.tsx`
- `app/dashboard/page.tsx`
- `app/api/admissions/data/[table]/route.ts`
- `app/priya-mam/AdmissionsClient.tsx`
- `app/gh-command/crm/CommandClient.tsx`
- `app/gh-command/data/[table]/route.ts`
- `lib/certificate-registry.ts`
- `lib/public-certificate-count.ts`
- `app/api/registry/count/route.ts`
- `app/gh-command/registry/route.ts`
- `lib/certificate-worker.ts`
- `lib/email/automations.ts`
- `app/api/email/sweep/route.ts`
- `app/api/email/inbox-sync/route.ts`

### New Application, Test, Migration & Report Files
- `lib/admissions-crm-cutoff.ts`
- `app/api/admissions/crm-stats/route.ts`
- `supabase/migrations/202612260051_performance_indexes_concurrent.sql`
- `supabase/rollback/202612260051_performance_indexes_concurrent.sql`
- `supabase/migrations/202612260052_rls_rpc_and_crm_stats_perf.sql`
- `supabase/rollback/202612260052_rls_rpc_and_crm_stats_perf.sql`
- `supabase/migrations/202612260053_realtime_publication_cleanup.sql`
- `supabase/rollback/202612260053_realtime_publication_cleanup.sql`
- `tests/performance-stabilization-051.test.mjs`
- `docs/GyanHub_Master_Performance_Optimization_Report_051.md`

---

## 7. Proposed SQL Migrations & Lock Risk Analysis

1. **Migration `051` — `supabase/migrations/202612260051_performance_indexes_concurrent.sql`**
   - **Contents:** 10 partial/targeted `CREATE INDEX CONCURRENTLY IF NOT EXISTS` statements (`orders_v2`, `enrollments_v2`, `crm_leads`, `certificates`, `messages`, `email_jobs`).
   - **Lock risk:** **Minimal (no write blocking)** because `CONCURRENTLY` acquires only `SHARE UPDATE EXCLUSIVE` locks. **Must run outside a `BEGIN/COMMIT` transaction block** (run each statement individually or via `psql` autocommit).
   - **Estimated total disk footprint:** ~0.85 MB total across all 10 partial indexes.
2. **Migration `052` — `supabase/migrations/202612260052_rls_rpc_and_crm_stats_perf.sql`**
   - **Contents:** Creates `current_verified_email()`, optimizes `is_verified_email()`, `owns_learning_record()`, `student_learning_batches()`, adds `service_role`-only `crm_desk_stats_052()`, and adds `pg_try_advisory_xact_lock` to `dispatch_due_email_jobs_if_any()` and `dispatch_inbox_sync_10m()`.
   - **Lock risk:** **Very low** (brief catalog metadata lock on `CREATE OR REPLACE FUNCTION` only; zero table rewrites).
3. **Migration `053` — `supabase/migrations/202612260053_realtime_publication_cleanup.sql`**
   - **Contents:** Drops `course_batches_v2`, `enrollments_v2`, `online_courses_v2`, `syllabi_v2` from `supabase_realtime` while keeping `orders_v2` and `messages`.
   - **Lock risk:** **Low** (brief metadata lock on publication catalog).

---

## 8. Rollback Instructions

Every layer is independently reversible with zero data loss:
- **Application Rollback:** Revert to commit `c5d52d1` / re-alias Vercel deployment `dpl_4zubySsvEwxGpkGYwqVBxhCcLoFa`.
- **Migration `053` Rollback:** Run `supabase/rollback/202612260053_realtime_publication_cleanup.sql`.
- **Migration `052` Rollback:** Run `supabase/rollback/202612260052_rls_rpc_and_crm_stats_perf.sql` (frontend `/api/admissions/crm-stats` automatically falls back if `crm_desk_stats_052` is absent).
- **Migration `051` Rollback:** Run `supabase/rollback/202612260051_performance_indexes_concurrent.sql` outside a transaction block.

---

## 9. Before-and-After Performance Measurements

### Measured Pre-Deployment Production Baseline (Dec 26, 2026 — 11d 16h `pg_stat_statements` Window)

| Metric / Query | Pre-Deployment Baseline (Measured) | Expected Post-Deployment Impact (To Be Verified Live) |
|---|---:|---|
| `realtime.list_changes` | 273,780 calls · 2,867.4 s · 385.69M buffer hits | Substantially lower calls & RLS evaluations via user-scoped filters + dropping 4 unused tables |
| CRM `effective_import_at` + `created_at` exact counts | 6,672+ calls · 1,223.5 s · 14.55M buffer hits | Target ≥60–85% call reduction (14 → 2 DB queries per Priya Mam load/filter change) |
| CRM 4-date OR query temp spills | 182 calls · 1,099 disk reads · **4,180 temp blocks written** | Eliminated/drastically reduced via `updated_at` & `last_contacted_at` partial indexes + server-side course/status pushdown |
| Certificate exact count (`certificates`) | 6,054 calls · 870.0 s · 346 disk reads (`Seq Scan`) | Target ≥85–95% DB call reduction (300s `unstable_cache` + browser/CDN cache + `idx_certificates_active_syllabus`) |
| `orders_v2` user/email lookup | 572 calls · 197.7 s · **372 ms avg** (`Seq Scan`) | Index Scan + 1× InitPlan verified email (projected sub-10 ms) |
| `student_learning_batches()` RPC | ~610 ms avg | Partial index scan + 1× `caller` CTE (projected sub-10 ms) |
| `dispatch_due_email_jobs_if_any()` | 1,266 calls · 92.0 s · 622K hits | Indexed queued check + non-blocking advisory lock |

### Post-Deployment Interval Verification SQL (Read-Only, No Stats Reset)
After owner-approved deployment, run this snapshot at **T+0** and **T+24h** to measure real delta improvements without resetting `pg_stat_*`:
```sql
SELECT now() AS captured_at,
       calls, round(total_exec_time::numeric, 1) AS total_ms, round(mean_exec_time::numeric, 2) AS mean_ms,
       shared_blks_hit, shared_blks_read, temp_blks_written,
       left(regexp_replace(query, '\s+', ' ', 'g'), 140) AS query_snippet
FROM extensions.pg_stat_statements
WHERE query ILIKE '%crm_leads%' OR query ILIKE '%certificates%' OR query ILIKE '%orders_v2%'
   OR query ILIKE '%realtime%' OR query ILIKE '%student_learning_batches%' OR query ILIKE '%dispatch_due_email%'
ORDER BY total_exec_time DESC
LIMIT 20;
```

---

## 10. Functional & Security Test Results

- **TypeScript (`npx tsc --noEmit`):** **PASS (0 errors)**
- **Unit & Regression Suite (`node --test tests/*.test.mjs`):** **PASS (71 / 71 tests, 0 failures)** — covers:
  - Activity records, payment links, remaining-payment guards, legacy `/api/send-email` (`410`), story sanitization, email design system & management, Nepali BS calendar & Round 3 features, commission isolation, certificate download proxy, AND 5 new Phase 3/4/5/6/8/9 stabilization tests (`tests/performance-stabilization-051.test.mjs`).
- **ESLint:** **0 new errors/warnings** across all newly created files and modified lines (pre-existing `no-explicit-any` warnings in untouched legacy blocks of `AdmissionsClient.tsx` / `CommandClient.tsx` left untouched to avoid risky churn).
- **Production Build (`npm run build`):** **PASS (`exit 0`, all 86 routes compiled & optimized, including `/api/admissions/crm-stats`)**.
- **Security Checks Verified:**
  - Zero RLS policies disabled or weakened; `current_verified_email()` / `is_verified_email()` strictly enforce `auth.users.email_confirmed_at IS NOT NULL` and block placeholder emails.
  - `crm_desk_stats_052`, `dispatch_due_email_jobs_if_any`, and `dispatch_inbox_sync_10m` remain strictly `service_role`-only (`REVOKE ALL FROM PUBLIC, anon, authenticated`).
  - `/api/admissions/crm-stats` enforces `hasAdmissionsSession(req)` (`401`), same-origin check (`403`), strict allowlist validation (`400`), and `Cache-Control: private, no-store`.
  - No private student, payment, certificate-holder, or classroom links are placed in shared caches.

---

## 11. Free-Tier Infrastructure Impact

- **Supabase Free Plan:** Rs. 0 additional cost. Reduces physical temporary disk spills, eliminates unindexed sequential scans, slashes CRM exact-count load, eliminates unnecessary `realtime.list_changes` WAL decoding on 4 unused tables, and stops empty-sweep WAL writes.
- **Vercel Free Plan:** Rs. 0 additional cost. Consolidates 6 browser HTTP requests → 1 on Priya Mam CRM stats, adds browser/CDN caching to `/api/registry/count`, and prevents hidden-tab/token-refresh Realtime refetch storms.

---

## 12. Remaining Risks

1. **Guest Orders (`user_id IS NULL`) & Scoped `Navbar` Realtime:** Because `Navbar.tsx` now filters `orders_v2` by `user_id=eq.${userId}`, a newly created unlinked guest order won't trigger a Realtime toast until linked via `link_guest_bookings()` on login or next page load. (Authenticated users already link guest bookings on login via `link_guest_bookings()`, and `/dashboard` queries both `user_id` and verified `email`.)
2. **Serverless In-Memory Cache Scope:** `getCrmDefaultCutoff()`'s 15s TTL cache is per Vercel serverless instance; once Migration `052` (`crm_desk_stats_052`) is applied, KPI stats execute in 1 DB pass regardless of serverless cold starts.
3. **Existing Open Admin/Student Tabs:** Browser tabs opened before deployment will continue running older client JS until refreshed.
4. **Disk IO Budget Recovery Window:** Supabase Free Disk IO Balance replenishes gradually over time once physical reads/temp spills drop; monitor the Supabase Health/Reports Disk IO Balance chart over 24–72 hours post-deployment.

---

## 13. Exact Manual Actions Required From the Owner

1. **Review & approve** the diff on branch `perf/disk-io-optimization-051` and Migrations `051`, `052`, `053`.
2. **Confirm fresh backup:** Run a fresh `pg_dump` backup before applying migrations (using the established PowerShell procedure).
3. **Authorize deployment sequence** (recommended safe zero-downtime order):
   - **Step A:** Apply Migration `051` (`202612260051_performance_indexes_concurrent.sql`) **outside a transaction block** (zero write locks).
   - **Step B:** Apply Migration `052` (`202612260052_rls_rpc_and_crm_stats_perf.sql`) inside its `BEGIN/COMMIT` block.
   - **Step C:** Apply Migration `053` (`202612260053_realtime_publication_cleanup.sql`) inside its `BEGIN/COMMIT` block.
   - **Step D:** Merge/push `perf/disk-io-optimization-051` → `main` and deploy to Vercel Production (note: frontend is also 100% backward-compatible if deployed before Migration `052`).
   - **Step E:** Verify live user journeys (public home, `/certificate`, student `/dashboard` + chat, `/priya-mam` CRM & admissions, `/gh-command/crm`, `/gh-command/orders`, `/gh-command/email-management`) and capture T+0 and T+24h `pg_stat_statements` deltas.

---

## 14. Production Deployment Recommendation

**RECOMMENDED FOR INCREMENTAL PRODUCTION DEPLOYMENT UPON OWNER APPROVAL.**  
Every change is strictly additive/reversible, preserves 100% of GyanHub's financial, admission, certificate, email, and security guarantees, stays at **Rs. 0** extra infrastructure cost, and directly targets every measured ongoing driver of Supabase Disk IO, CPU, and Vercel function consumption.
