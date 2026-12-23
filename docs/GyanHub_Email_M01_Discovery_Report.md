# GyanHub email discovery · Milestone 01

23 December 2026 · Read-only inspection · Roadmap M0

## Release baseline

Both production domains (apex and www) resolved through Vercel's deployment API to **dpl_4f89kfvmYzMo4ByFodUJa8Kf5KFA**, READY, created 11:54:32 UTC. GitHub metadata, local main, origin/main and a fresh git ls-remote agree on **1ca8bea5527c4cda9ff8b453d1ba4f6e042b3743**. Two preceding READY builds also used that SHA. The public site's bundled Supabase project URL and anonymous key matched the inspected configuration. No deployment or checkout change.

The open folder is feature/post-deploy-improvements-032 at 40ad78d. Preserve its modified .gitignore and untracked HANDOFF.md, admissions handoffs, docs/round-2 and scripts. These three reports belong in its docs directory and must be carried separately to a fresh production-based worktree before release. Inspected committed code in next_gen_frontend_redesign (main), ignoring two untracked review HTML files.

|Other worktrees (11 of 13)|HEAD and state before audit|
|---|---|
|certificate-cleanup-041, gh-record|1ca8bea, f401abd clean|
|integrated_production_release_033, production_release_migration|c3a3f79, 9410558 clean|
|codebase_architecture_summary|a1872d9 clean, fix/certificate-essential-fixes has one commit outside main. Review independently, never auto-merge|
|code_base_overview, supabase_migrations_audit, website_architecture_summary|a06a9cb clean|
|gyanhub_dashboard_security_fixes, synthetic_student_security_audit|a06a9cb with 14 and 1 status entries respectively|

Remote branches codex/admissions-upgrade-032 and codex/customer-record are ancestors. CRM 038 (450953c/bcd0d78), jobs 039 (51922c5), CRM/operations 040 (3b818f0), Customer Record (f401abd) and duplicate protection 041 (1ca8bea) are in production history. No separate pending release for these found in branch heads. One visible issue job, 15 done items, no unfinished items observed. Duplicate preview/trash RPCs exist, 16 certificates marked deleted. That does not prove every cleanup decision was executed. No manual cleanup attempted.

**Main lockfile** · Next 16.5.1, React/DOM 19.2.3, Supabase JS 2.108.1, SSR 0.9.0, auth helpers 0.15.0, @vercel/queue 0.12.1, Nodemailer 10.6.7, sharp 0.35.6, jsPDF 4.2.1, html-to-image 1.11.13, fflate 0.8.4, PapaParse 5.5.3, sanitize-html 2.19.0, date-fns 4.1.0. See package-lock.json for full tree. No Resend/Brevo SDK found.

**Production project variables** · NEXT_PUBLIC_SITE_URL, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, GH_COMMAND_USER, GH_COMMAND_PASS, GH_COMMAND_USER_2, GH_COMMAND_PASS_2, GH_ADMISSIONS_PIN, GH_ADMISSIONS_SESSION_SECRET, GUEST_CHECKOUT_SECRET, MAINTENANCE_MODE. Runtime also reads VERCEL, VERCEL_ENV, VERCEL_REGION, NODE_ENV. Local-only names observed include DATABASE_URL, EMAIL_USER, EMAIL_PASSWORD, VERCEL_OIDC_TOKEN and legacy NEXT_PUBLIC_ADMIN_USER/PASS (never use public variables for credentials, check historical exposure before rollout).

**Schema evidence** · 43 files under supabase/migrations. Three dated 0001s (20261207 registry, 08 registry access, 09 order access), then 0002–0007 permissions/guest/checkout, 0008–0015 limits/admissions/verification/editing, 0016–0029 archive/recovery/requests/audit, 0030–0032 moderation/activity/commission, 0033–0036 invoice cleanup/archive/optional email/pending guards, 0037 stories, 0038 reviews, 0039 jobs, 0040 operations, 202612230041_certificate_duplicates.sql. Direct PostgreSQL authentication failed. Public API schema and RPC visibility confirm features, not migration history, complete policies, hidden schemas or function bodies. Verify supabase_migrations.schema_migrations, grants, generated columns and drift via authorized read-only SQL before selecting the next migration. No credential changes.

## Contact inventory

Live Supabase REST schema plus paginated GETs and Auth admin reads. No current isolated clone established. Direct aggregate SQL unavailable, so reduced pages in memory, retaining only counts in reports. Auth list returns full objects, only address, deletion and confirmation flags used. No saved lists. Pages are not a single consistent snapshot. Each public source below has id as primary key except where indicated. Email column is email unless specified. Counts include archived rows for discovery. “Duplicates” counts distinct valid-looking keys occurring multiple times within that source.

|Source|Name, relationship, status, deletion|Rows|Present|Looks valid|Missing|Suspect|Unique valid|Duplicates|
|---|---|---:|---:|---:|---:|---:|---:|---:|
|auth.users via Admin|user_metadata name if provided, no course, email_confirmed_at, deleted_at if exposed|514|514|514|0|0|514|0|
|profiles|full_name, role/subscription_tier, no course or delete flag|514|514|514|0|0|514|0|
|newsletter_subscribers|no name/course, subscribed_at, no status/delete|47|47|47|0|0|47|0|
|enrollments_v2|full_name, batch_id, is_confirmed, deleted/deleted_at|1212|1211|1179|1|32|1099|67|
|physical_leads|full_name, course_id/course_code/batch_no, status/is_confirmed, deleted/deleted_at|254|245|219|9|26|193|13|
|orders_v2|full_name, enrollment_id/leads_id or order_name/type, status, deleted|1594|1579|1503|15|76|1284|161|
|certificates|name, syllabus_id/name, status, deleted|2515|2515|2470|0|45|2318|128|
|contact_inquiries|name, no course/status/delete|0|0|0|0|0|0|0|
|reviews|name, syllabus_id/tutor_id, status, no delete|96|49|49|47|0|47|2|
|vat_bills|customer_email, customer_name, reference, payment_status/cancelled_at, no delete|19|16|14|3|2|12|1|
|crm_leads|no email column, name, course_id/interested_course_ids, lead_status/payment_status, deleted_at|13667|0|0|13667|0|0|0|
|orders_syllabus_15_export (exclude copy)|same fields as orders_v2|689|689|659|0|30|641|18|
|outgoing_vat_bills (exclude vendors)|vendor_email, vendor_name, vat_paid, no course/delete|0|0|0|0|0|0|0|

Normalize trim and lowercase with dots and plus tags intact. Screen for one @, no spaces, dotted domain with alphabetic suffix of at least two characters. Flag example.com/net/org, reserved test/local/invalid suffixes and exact generic local parts noemail, none, unknown, dummy, na, noreply or test. Includes the two placeholders rejected by lib/certificate.ts. Heuristic only, review possible false positives, never infer ownership.

**Across original customer sources** including reviews and VAT for measurement only, 6,690 populated occurrences, 181 suspect, 6,509 plausible, **2,833 unique**, **1,530 across multiple sources**. Excluding deleted records, VAT, reviews and inquiries gives **2,812** distinct core candidates before ownership, status and suppression checks. No financial imports recommended. 514 confirmed Auth addresses, 25 overlap newsletter. 47 recorded subscriptions, 2,786 addresses without even that evidence. Zero independently proven double opt-ins from available subscription fields. All 2,833 need evidence evaluation before campaigns. No standalone unsubscribe, preference or suppression table visible. External blocks unknown. No other source demonstrates marketing permission.

Remaining public API relations inspected by schema, with no dedicated email field

- course_batches_v2, online_courses_v2, physicalcourses, syllabi_v2, recordings, online_tutors, tutors, gyanhub_stories, messages
- guest_checkout_sessions, checkout_rate_limits, order_operations, admission_requests, crm_leads_backup_20261219_fix, gyanhub_accounting
- desk_history_pages, desk_commission_status, desk_commissions, desk_receipts, desk_review_events, desk_commission_review, certificate_jobs, certificate_job_items

Do not mine notes, job snapshots, backups or message bodies, or join CRM by phone alone.

## Newsletter and transport

The production homepage renders “Course updates by email” covering batch dates, syllabus announcements and Kathmandu workshops. components/Footer.tsx handleSubscribe trims, lowercases, regex-checks and inserts directly into newsletter_subscribers. SQLSTATE 23505 is treated as success. Unique index and anonymous insert policy unverified. Anonymous schema requests returned 401, which does not establish insert failure. Rows exist but no test insert was authorized. No visible bot gate, server rate limit in this flow, confirmation receipt or unsubscribe control. Preserve original timestamps and scope. Move submission behind a server endpoint with validation, IP/address throttling, bot checks, neutral responses, versioned wording and confirmation. Record pending evidence separately. Never silently lift a suppression.

app/api/send-email/route.ts uses Nodemailer over TLS to mail.gyanhub.com.np port 465, from admin, for COURSE_ENROLLMENT and ORDER_VERIFIED. No in-app caller found. Handler accepts caller-selected destination and template inputs without an evident Registrar guard. EMAIL_USER/PASSWORD absent from production project variable list. Treat as an unverified send path, disable or restrict before provisioning credentials. No live test. Supabase Auth SMTP configuration is separate and unknown. Check dashboard Auth SMTP settings and logs manually. [Supabase default](https://supabase.com/docs/guides/auth/auth-smtp) is best effort, team addresses only, currently two messages/hour.

Google Public DNS over HTTPS returned Vercel NS ns1/ns2.vercel-dns.com, SOA primary ns1.vercel-dns.com, MX 10 mx.zoho.com, 20 mx2.zoho.com, 50 mx3.zoho.com, one apex SPF v=spf1 include:zohomail.com ~all and _dmarc v=DMARC1\; p=none\;. Zoho verification TXT present. default._domainkey publishes RSA DKIM, signing provider and active use unknown. google, selector1, resend TXT and brevo1/2 CNAME selectors returned NXDOMAIN. send TXT had no answer. Selectors cannot be exhaustively discovered. Registrar ownership unknown.

**Manual setup later** · Confirm existing Zoho tenant, admin@gyanhub.com.np inbox, recovery and licensing. Prefer [Zoho user alias](https://www.zoho.com/mail/help/adminconsole/user-settings.html) info@gyanhub.com.np on admin, otherwise one forwarding rule without loops. Keep MX. Authorize both sender identities, Reply-To admin, mailbox UI initially. In Vercel DNS apply only provider-issued [Resend records](https://resend.com/docs/dashboard/domains/introduction) for DKIM and dedicated return-path SPF/MX and [Brevo verification and DKIM](https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC) on separate selectors. One SPF per hostname, merge only required mechanisms. Preserve a single DMARC policy, verify alignment and reports before tightening. Owner must verify senders, create scoped server secrets, configure authenticated webhooks, confirm suppression exports and authorize inbox/reply/header tests.

[Resend Free](https://resend.com/features/email-api) 100/day and 3,000/month, [one webhook endpoint on Free](https://resend.com/pricing). [Brevo Free](https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans) 300/day, no carryover, up to 100,000 stored contacts. Verify account-specific restrictions, branding, sender approval and quotas at setup. Never assume paid capacity.

## Application map

Paths refer to main. Under app/gh-command, CommandClient.tsx lines 4962–4985 define navigation. CRM is last. Append Email Management immediately after it with route /gh-command/email-management. Mirror bookings/page.tsx requireCommandPage (lib/command-page.ts), keep layout.tsx session monitor, enforce commandAccess (lib/command-auth.ts) plus explicit send permission on every new API. Test mobile navigation. No second /email dashboard.

- crm/CommandClient.tsx, NumberTools.tsx, crm/{numbers,review}/route.ts handle lead work. bookings/CommandClient.tsx, orders/CommandClient.tsx, certificate/CommandClient.tsx and certificate/bulk-upload/CommandClient.tsx are operational entry points. batches/CommandClient.tsx manages course_batches_v2 and batches/revalidate.ts exports refreshPublishedCourses. Read through data/[table]/route.ts where applicable.
- Root CommandClient.tsx manages manual gyanhub_accounting. tax/CommandClient.tsx manages vat_bills and outgoing_vat_bills. Keep app/api/finance, app/api/vat-proof, VAT numbering, commissions, and staff accounting independent.
- app/priya-mam/AdmissionsClient.tsx → app/api/admissions/entry/route.ts (hasAdmissionsSession) and Registrar app/gh-command/booking/route.ts → lib/admissions-entry.ts saveDeskEntry. Optional address, max 254, regex if supplied. Migration 035 allows null. create_desk_admission creates unconfirmed enrollment and order online, checks linked order for physical lead, paid zero, reported amount pending. report_desk_payment, submit_desk_details, append_desk_plain_note serve subsequent changes. app/api/admissions/{data/[table],review-events,commission} and lib/admissions-fields.ts support review. Public app/api/booking/route.ts uses reserve_learning_order or reserve_guest_learning_order.
- Registrar route.ts handlers under app/gh-command map resolve-change → moderate_desk_admission, confirm-admission and set-confirmation → set_desk_confirmation, verify-payment → verify_desk_payment, edit-booking → edit_desk_order_details, edit-order → edit_desk_order, archive → archive_desk_record. Follow current wrappers including 032 commission guards. Verification can confirm and pay together. orders/operation → change_order_operation_040 records independent pending/confirmed state, never evidence of payment.
- app/login/page.tsx Google signInWithOAuth → app/auth/callback/route.ts safeNext, exchangeCodeForSession, link_guest_bookings. Already signed-in flow can link too. lib/student-session.ts validates student sessions. profiles.id associates profile with account, used by app/api/reviews/course and app/gh-command/registry. app/dashboard/page.tsx reads orders and learning data and fetches app/api/dashboard/{recordings,certificates}/route.ts. Certificates require confirmed email via certificateEmail and studentCertificates, use certificatePath and app/certificate/[certificate_code]/image/route.ts under current permissions.
- f401abd replaced the invoice view, dropping handlePayRemaining. app/invoice/[id]/page.tsx re-exports app/customer-record/[id]/page.tsx. app/api/dashboard/order/route.ts returns activityRecord early for record=1, omitting checkout policy. Existing /order supports order_id and protected proofs. Staff record access does not confer checkout rights. See [payment plan](GyanHub_Email_M02_Payment_Restoration_Plan.md).

## Committed event rules

Capture final transitions across all writers, including moderation and verification in one transaction. Use a cutover baseline and stable business keys. Resolve authorized recipient ownership per service, quarantine conflicts, skip and audit missing/invalid addresses. Recheck active status at dispatch.

|Rule and unique scope|Evidence and variables|
|---|---|
|A1 · admission kind + id + booking|First committed is_confirmed=true in enrollments_v2 or physical_leads with matching active orders_v2 and verified due positive. Recheck after pending review, hold collection CTA while pending. Use full_name, order_name, order_type, locked_price, paid_amount, reconciled remaining_amount, record and secure order links. Show pending separately.|
|A2 · admission kind + id + fully paid|Same confirmation with full verified payment or later verified positive-to-zero balance transition while confirmed. Evaluate A2 first, suppress stale A1. Exclude free/fee-edit-only settlement pending policy. Include verified received, record, course/batch and 9763695665. Only promise 24-hour WhatsApp follow-up relative to reliable upcoming start.|
|A3 · order id + access|Mirror dashboard recordings GET. Active recording order, status verified/confirmed, paid positive, no remaining or pending, account owner or eligible unowned confirmed email. Normalize featured suffix and expand lib/recording-catalog.ts BUNDLES. Require actual accessible recordings.course_name matches for all promised items. Reconcile delayed catalog grants. Send product, verified status, dashboard and authorized record, no media URLs or invented terms.|
|A4 · Auth user id + welcome|First new verified Auth identity after cutover, using auth.users creation/confirmation and first successful session evidence. Callback success can signal evaluation, never count repeated logins, profile edits or guest links. Baseline existing accounts. Offer separate unchecked opt-in with purpose/version/time, show subscription claim only with active consent.|
|A5 · certificate id + issue|app/api/certificate/route.tsx → lib/certificate-jobs-api.ts startJob → start_certificate_job. lib/certificate-worker.ts processItem renders, uploads private JPEG, reads MIME and compares bytes, then finish_certificate_item. Require committed issue item done, result_id, active valid certificate and verified image. Exclude regenerate, retries, deleted/revoked or failed publication. Use name, syllabus_name, certificate_code, issue_date, protected dashboard and verification URL. One per new certificate.|

Online enrollment.batch_id → course_batches_v2.id → syllabus_id, batch_no, course_name, start_datetime, timing. Physical lead.course_id → physicalcourses.id with matching batch_no, course_title, location, timing and start_date. Prefer verified historical batch details, omit mismatches. **No separate orientation field** found. Collect explicit schedule or staff-confirmed input. Do not derive orientation or payment deadlines from start dates.

## Manual sends

No dedicated campaign permission or compose backend observed. Restrict all presets to authorized Registrar accounts, including launches from Bookings. Reception and student sessions cannot send. Use shared preview with inclusion/exclusion reasons, per-service privacy, locked server variables, quota and finish estimate, confirmation and final eligibility check.

|Preset|Selection and data|Purpose and exclusions|
|---|---|---|
|Orientation|Online/physical mapping above, batch, confirmed, date, venue or meeting link, arrival instructions|Service, require actual orientation, exclude cancelled/archived|
|Payment|Bookings row/selection or central, active service, paid and due, both protected links|Service, exclude pending, settled, cancelled, archived, enforce 72-hour cooldown with audited override|
|Online promotion|Consented interest, alumni/subscriber, language, online_courses_v2 by syllabus, active batch, fee/discount and landing page|Marketing, exclude stale offers and unproven interests/permission|
|Physical promotion|Consented mode/course, physicalcourses batch, location, timing, price and booking URL|Marketing, exclude inactive or obsolete schedules|
|Cancellation/reschedule|Affected confirmed roster and original batch, old/new time, location and support|Essential service, include affected cancellations, exclude unrelated/previous withdrawals|
|Feedback|Confirmed attendees with verified completion, syllabus and app/api/reviews/course eligibility|Optional, require permission pending classification, exclude prior respondents and unverified attendance|
|Announcement|Named affected cohort, language, date, action and support|Default marketing with consent. Service only for necessary operational information|

## Proposed private schema and delivery

```mermaid
erDiagram
  email_contacts ||--o{ email_contact_sources : traces
  email_contacts ||--o{ email_consents : records
  email_contacts ||--o{ email_jobs : receives
  email_templates ||--o{ email_automation_rules : configures
  email_templates ||--o{ email_jobs : pins
  email_automation_rules o|--o{ email_jobs : triggers
  email_campaigns o|--o{ email_jobs : includes
  email_jobs ||--o{ email_deliveries : tracks
```

- Contacts have UUID, unique normalized address, optional display name, verification evidence, global block reason/time and timestamps. Sources have unique contact/type/record reference, course/batch references, ownership evidence and active period. Preserve separate students. Consents append purpose, action, time, evidence, wording version and actor. Derive preferences from latest authorized events. Suppression wins over imports and stale webhooks. Only explicit fresh resubscription can restore marketing subject to global blocks.
- Templates key by slug/version/language with sanitized subject/body and typed variables. Rules store sender, enabled flag, eligibility and timing. Campaigns store draft, filter snapshot, creator, approval, schedule and state. Use jobs as recipient rows, unique per campaign/contact for marketing and per service event for operational mail. No financial ledger or document copies.
- Jobs store immutable business key, recipient, rule/campaign, pinned template, priority, state, attempts, next_at, lease and provider correlation. Unique service milestone independent of address changes. Deliveries append unique provider/event ID, message ID, attempt, outcome and UTC timestamps. Index runnable state/time/priority, source references, consent history and provider IDs. Private RLS, minimal service-only grants, redacted logs, retention limits and paginated queries.
- Capture lightweight outbox keys on committed changes with exception isolation and reconciliation from durable business history. Validate recoverability for each writer before enabling it. Where current state loses transitions, add durable event history first. Never call mail services in business requests. Suppress historical replay and record skips.
- Reuse vercel.json queue/v2beta pattern, lib/certificate-dispatch.ts, app/api/certificate/worker/route.ts and claim_certificate_item lease approach. Separate topic, worker and tables. Certificate callback runs bounded workSlice (90s function, 110s visibility), retries and authenticated dashboard resume. No cron in vercel.json. Add authenticated periodic sweep for due jobs, expired leases and missed dispatch. Claim atomically with row locks/skip locked and fence completions by lease. Persist before enqueue, queue only opaque IDs.
- Global OFF, rule OFF, test allowlist, campaign pause/cancel, Asia/Kathmandu scheduling and UTC persistence. Reserve daily/monthly capacity atomically per provider and reset window under lock, count uncertain attempts, reserve service headroom, stop at caps or unknown quota, zero paid overage. Prioritize payment/access/certificates over campaigns. Cap marketing at two per seven days. One recipient per envelope.
- Resend admin for service, Brevo info for promotions. Persist attempt before sending with stable provider idempotency where supported. Bounded jittered backoff on definite transient rejection, honor retry delays, dead-letter permanent errors. Reconcile ambiguous acceptance before retry or approved transactional fallback to verified Brevo admin. Never bypass abuse blocks. Verify [Resend signatures](https://resend.com/docs/dashboard/webhooks/verify-webhooks-requests) on raw body, authenticated Brevo webhook using supported credentials and signatures where available, reject stale/replayed events and correlate before applying. Acceptance differs from delivery. Track bounce/complaint blocks globally and avoid regressing status on late events.
- Secure scoped no-login preferences, safe GET and authenticated-by-token one-click POST. Immediately suppress queued marketing, sync both providers and retry failed sync. Check again before handoff. Validate CSV/Excel/paste in preview, prevent formula injection on authorized export, sanitize HTML and allowlist link origins. No automatic attachments.

## Decisions and outstanding evidence

Before 02 confirm full balance default, session-only access, treatment of zero-paid or rejected orders and incomplete locked details. Before later stages confirm Zoho ownership, Supabase SMTP and SQL access, historical suppression evidence, opt-in wording, actual orientation/deadline, optional installment notices, language, recording package completeness, single secure certificate links versus digest, cooldowns, Registrar senders, test inboxes and spending limit. Keep all new sending disabled. See [gates](GyanHub_Email_Implementation_Checklist.md).
