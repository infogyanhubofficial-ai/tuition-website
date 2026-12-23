# GyanHub — Centralized Email Management
Master requirements, milestones and acceptance criteria
Version 1.1 · 23 December 2026 · Revised free infrastructure plan

[Execution checklist](GyanHub_Email_Implementation_Checklist.md) · [Infrastructure and rollback](GyanHub_Email_M03_M04_Infrastructure.md)

The original M0–M11 labels below are reference IDs. Current delivery numbers split mail setup into 03 (forwarding and Gmail) and 04 (outbound providers). The contact database follows as 05. No production automation or campaign is authorized.

## 1. Purpose and final outcome

Create one central Email Management module in the existing Registrar portal, immediately below CRM in the navigation, at /gh-command/email-management. All sending, recipients, templates, automation, consent, delivery records and provider settings are managed here. Relevant operational screens (Bookings & Leads, Orders, Certificate Manager) may initiate a specific email action, but must use this same backend and audit log.

Restore a secure payment action for outstanding amounts in the existing Customer Activity Record, including the customer-record route and compatible legacy invoice links. This is a payment convenience, not an official invoice. Continue to use the existing payment verification workflow. Official VAT bills remain a separate Administration function; manual ERP accounting is not connected to automatic course financial calculations.

No SMS service, new customer-facing account system, new financial ledger, or production sending is included until explicitly approved. Inspect the real repository, schema, deployment, and unfinished release work before coding. This document describes the intended design, not a verified description of the current live code.

## 2. Email identity and providers

|Service or identity|Purpose|
|---|---|
|ImprovMX Free|Forward only admin and info to the same confirmed official GyanHub Gmail. No wildcard or extra mailbox.|
|Official GyanHub Gmail|Central inbox and manual correspondence via authenticated Send mail as. Keep the destination outside tracked files.|
|admin@gyanhub.com.np|Admissions, payments, Customer Activity Records, recording access, welcome and certificates. Default Reply-To for both identities.|
|info@gyanhub.com.np|Newsletters, marketing and promotional campaigns.|
|Resend Free|Transactional transport and separate restricted SMTP credential for manual correspondence, subject to successful Gmail testing.|
|Brevo Free|Permission-based marketing and eligible transactional backup only after explicit configuration.|
|Supabase|Authoritative contacts, consent, templates, jobs and delivery records.|
|Next.js / Vercel|Registrar interface and automation. Server-only credentials.|

Budget is zero additional monthly subscription cost. No paid hosting, add-ons or automatic overages. Confirm Gmail destination and historical mail disposition before replacing Zoho MX. Verify both aliases, regional provider records, one SPF policy per hostname, distinct DKIM selectors, DMARC alignment, Reply-To, manual sending and controlled delivery. Preserve rollback and unrelated DNS. Configure quotas from account limits. Pause safely when exhausted. Use Gmail directly for inbox work.

## 3. One central data system

Supabase is the authoritative source of contacts, consent and sending state; provider contact lists are not the master. Prefer a minimal normalized schema, reuse existing newsletter and service data, and do not duplicate financial data.
|Proposed table or equivalent|Purpose|
|---|---|
|email_contacts|Unique normalized email, optional name, suppression state, timestamps|
|email_contact_sources|Source type and source record reference, relevant course/batch interests; multiple sources per address|
|email_consents|Purpose-specific consent, action, timestamp, source and evidence; unsubscribe and resubscribe history|
|email_templates|Editable, versioned subject/body/variables, purpose and language|
|email_automation_rules|Trigger, enabled flag, template, eligibility, scheduling and sender|
|email_jobs|Durable outbox/queue, immutable event ID, recipient, template version, priority, status, attempts and next retry|
|email_deliveries|Provider message ID, delivery/bounce/complaint events, outcome and audit history|
|email_campaigns / recipients|Draft, filter snapshot, recipient preview, confirmation, schedule and individual results|
Final table names and fields must be based on existing schema and coding conventions. Normalize email by trimming and case-insensitive matching without stripping plus aliases or Gmail dots across arbitrary domains. Keep source lineage. Missing, invalid, placeholder, or unverified ownership emails must not be treated as verified contacts. Shared addresses may link several students; never merge their service records.

Backfill valid available emails from homepage subscription box, account profiles, orders, online enrollments, physical admissions, certificate records, relevant CRM records and manual CSV/Excel/paste imports. Backfill creates contacts only, never welcome emails or marketing enrollment. Existing documented consent may be migrated with evidence; buying a course, appearing in a certificate or logging in is not automatically marketing consent. Homepage subscription and explicit marketing opt-in have clear purpose wording. Imported records need permission evidence before promotional sending. Show counts of inserted, merged, invalid, unsubscribed and consent-unknown records. Imports must be previewable and repeat-safe.

Unsubscribing updates the central database immediately, prevents new and already queued marketing from being sent, and synchronizes suppression with both providers. Support secure no-login preference links and provider-compatible one-click unsubscribe. A later import, login or purchase never silently resubscribes a user. Explicit resubscription is recorded. Essential service notices are separate from optional marketing; suppress invalid/hard-bounced addresses and respect complaints and provider-wide blocks. Do not route around a provider's abuse block.

## 4. Automatic email specification

All triggers operate on committed authoritative events, not UI rendering, refresh, webhook replay or an unverified payment screenshot. Send once per qualifying business event; no blanket historical replay. A missing usable email is skipped and recorded. Use local Nepal time for schedules; actual sending and provider events stored consistently.

### A1 — Confirmed booking with outstanding payment

Trigger: Online or physical booking/admission becomes Confirmed, verified balance remains greater than zero, and a usable email belongs to the customer. Same admission confirmation should not be mailed twice if edited or reconfirmed without a genuinely new event.
From: admin@gyanhub.com.np
Subject: Your {course_name} booking is confirmed | GyanHub

Dear {student_name},

Your seat for the upcoming {course_name} course has been confirmed.

Batch: {batch_name}
Learning mode: {mode}
Start date: {start_date}
Orientation: {orientation_date_time}, if separately available
Agreed service amount: NPR {agreed_amount}
Verified amount received: NPR {received_amount}
Outstanding amount: NPR {outstanding_amount}

Please complete your remaining payment after the orientation session, if this payment policy applies to your batch.

[View Customer Activity Record]  [Pay Remaining Amount]

For assistance, contact GyanHub on WhatsApp: 9763695665.

If orientation is the same as the start date by verified schedule, display that date; if it is different or absent, show the known date only. Do not invent an orientation date, fees or payment deadline. Omit unsupported batch fields. Payment under verification is shown separately and never counted as received.

### A2 — Fully enrolled / full payment

Trigger: Confirmed admission is already fully paid at initial confirmation, OR a subsequent verified payment changes its outstanding amount from positive to zero. Each full enrollment milestone sends once; do not send A1 and A2 together for an initially fully paid admission. Pending/rejected payment cannot trigger this.
Subject: You are fully enrolled in {course_name} | GyanHub

Dear {student_name},

Your payment is complete and your enrollment in {course_name} is confirmed.
Batch: {batch_name}
Mode: {mode}
Start date: {start_date}
Total amount received: NPR {received_amount}

[View Customer Activity Record]

If you have not been added to the official WhatsApp group within 24 hours of the course start date, please WhatsApp us at 9763695665.

Use the start date actually recorded. If no reliable date exists, omit the deadline and provide contact assistance instead. For a course already started or completed, use appropriate neutral wording and avoid promising an upcoming session.

Optional A2b, decision required: a separate receipt-status update after each verified partial installment, without re-sending the initial booking confirmation.

### A3 — Recording purchase

Trigger: Recording/course package order has been verified and authorized access is actually granted. Do not send on unverified checkout or purchase failure.
Subject: Your {recording_or_package_name} access is ready | GyanHub

Show customer name, purchased product/package, verified payment status, authorized Student Dashboard / recording access link, Customer Activity Record link where supported, and actual access terms. No direct exposure of private storage/media, no invented lifetime access terms, no email for failed access grants. For partially paid orders, follow the actual configured access policy, not a new rule.

### A4 — First account welcome and optional marketing subscription

Trigger: First successful account creation / verified first login only, not every login.
Subject: Welcome to GyanHub!
Include welcome, website/dashboard link and useful next steps. If the user explicitly chose offers/newsletter updates, say: “You are subscribed to upcoming exciting offers from GyanHub” and provide preferences and unsubscribe. Otherwise invite them to opt in; do not falsely claim subscription. Keep welcome a service message, distinct from promotional campaigns. No old accounts receive bulk welcome messages on deployment.

### A5 — Certificate issued

Trigger: Certificate issuance succeeds, including any asynchronous bulk job, after the original record is valid and image upload/readback has been verified. Use the known certificate recipient email. No email for failed or unpublished jobs, regeneration of existing images, replays or revocations unless separately approved.
Subject: Your {course_name} certificate is ready | GyanHub

Dear {student_name},
Congratulations on your achievement!
Course: {course_name}
Certificate number: {certificate_number}
Issue date: {issue_date}
[View / Download Certificate] [Verify Certificate]

Use existing ownership and verification permissions; no open private image URLs. For multiple certificates issued to one person in close succession, optionally consolidate into a digest after confirming the desired timing. Default: one email per newly issued certificate. Collect the address into central contacts as a service source, not marketing opt-in.

## 5. Manual templates and operational actions

All manual sends open the common compose/preview workflow, with appropriate preset filters. Admin can edit template wording, but locked financial and customer variables are always resolved server-side.
|Template|Initiation and eligible recipients|Content and controls|
|---|---|---|
|M1 Orientation Day Reminder|Email Management; choose online/physical course, batch, confirmation status, date|Actual orientation date/time, meeting or venue link, arrival guidance; confirm recipient count before sending|
|M2 Payment Reminder|Bookings & Leads, row-level and selected eligible rows; also common Email Management|Outstanding amount, verified received amount, Activity Record and Pay Remaining Amount; exclude settled/archived/cancelled and hold if payment under verification needs review|
|M3 Online course marketing|Email Management; filter opted-in interests, course, alumni/subscriber, language|Upcoming batch, actual fee/offer and course landing page, unsubscribe|
|M4 Physical course marketing|Email Management; opted-in course/mode interests|Actual venue, date, time, fee and booking CTA, unsubscribe|
Consider optional manual templates for cancellation/reschedule, class link, course review and general announcement. These are not automatically enabled. Show inclusion/exclusion reasons, distinct recipient count, rendered sample, provider quota, earliest completion estimate, and a confirmation before real sending. Pause/cancel unsent recipients and recalculate eligibility at send time. For service reminders, do not collapse separate admissions merely because they share an email; combine safely where appropriate. Never expose other recipients through CC/BCC.

## 6. Restore Pay Remaining Amount on Customer Activity Record

Inspect old invoice payment CTA, current /customer-record/[id], legacy /invoice/[id], /order and existing order/payment verification APIs. Reuse existing checkout, payment configuration and access controls. A payment action should appear in the web record when an eligible outstanding balance exists, and optionally be represented by a secure link in the PDF after approval.
- Customer clicks Pay Remaining Amount from the web record or email.
- Authenticate existing account or use an approved short-lived, scoped, revocable guest link when supported; do not expose records to arbitrary recipients. When a session is required, preserve safe return navigation.
- Server verifies ownership/authorization, active order, service association and current amount.
- Route to existing /order with the correct locked order context. Display customer/service details in read-only form and the actual verified outstanding balance. Never create a second order, trust a client-supplied fee, or alter the original agreed price.
- Recheck balance and payment state immediately before submission. If a payment is already under review, prevent accidental duplicate collection and display its status; if already paid, show the updated record instead of requesting funds.
- Reuse accepted payment submission/verification flow; no automatic approval merely because a link was opened or screenshot uploaded.
- Preserve identity, financial records, audit and commission protections. A successful verified final payment triggers A2 once.
- The record remains informational, retains its disclaimer and directs official VAT requests to Administration. No new official invoice numbering or financial ledger.
Decision: whether partial installment amounts can be chosen by student or only the entire current outstanding balance may be submitted. Recommended initial default: entire verified outstanding balance, unless existing policy explicitly permits installments.

## 7. Central module UI

Navigation: CRM → Email Management → existing following item, preserving authorization and mobile layout. Route: /gh-command/email-management. Do not maintain a separate divergent /gh-command/email dashboard; use a redirect if needed.

Tabs:

1. Overview: contacts, eligible subscribers, suppression, automation status, queues, daily/monthly provider quota and actual delivery metrics.


2. Contacts: search/filter, details/source history, import, consent and unsubscribe, export (authorized).


3. Templates: automated and manual categories, editable text, variable validation, bilingual option, test/preview.


4. Automations: per-rule on/off, event/eligibility explanation, last run, upcoming scheduled items where applicable.


5. Send / Campaigns: recipient filters, preview, send-now or schedule in Asia/Kathmandu, queued/sent/failed progress and cancellation of unsent jobs.


6. Delivery History: recipient, related business record, template version, timestamp, provider, retry and failure reason; no exposure of private tokens.


7. Settings: two authorized sender identities, provider status, quota caps, test email, suppression sync, admin-only access. Secrets are set server-side, never displayed or logged.


8. Optional Inbox: link to the official Gmail inbox initially; full inbound reading/reply integration is a separate milestone only if selected.


## 8. Reliability, security and anti-spam

Use durable transactional outbox/event capture and bounded background worker adapted to existing infrastructure. Do not send email synchronously during admission, payment or certificate API requests. Recover after deployment/restart; respect quotas and priority (financial/access/certificate service messages before campaigns). Use unique business-event/recipient keys, atomic worker claim, lease recovery, bounded retries with backoff, provider idempotency where supported, verified webhook signatures, replay protection and delivery correlation. A timeout with uncertain provider acceptance must be reconciled before fallback or retry to avoid duplicate email. Do not count accepted-by-provider as delivered; opens are approximate. Do not treat quotas as proof of deliverability. Keep costs capped and stop safely on errors.

Authenticate Registrar actions; use server-only API credentials, minimal data, RLS/private delivery logs, rate limiting, sanitized template rendering, safe URL allowlist, CSV validation and spreadsheet-formula safety on export. Avoid attaching financial/certificate documents to mail by default; use secure links. Marketing preferences checked at preview and actual send; unsubscribe applies to already queued messages. Consent and suppression history preserved. Provide test mode, global kill switch, per-rule pause and campaign stop. Configure sender reputation and gradual rollout; avoid sending old contact lists in bulk. Recommended promotional cap: two promotional emails per recipient in seven days; essential service notifications treated separately. Prevent repeated manual payment reminders with duplicate confirmation/cooldown, proposed 72 hours unless explicitly overridden by authorized admin.

## 9. Milestone plan and gates

|Milestone|Work and deliverables|Completion / gate|
|---|---|---|
|M0 — Discovery and decisions|Inspect live commit, pending releases, mail DNS, schema, auth, enrollment/recording/certificate flows and payment CTA|Actual data map, consent inventory and unanswered decisions recorded; no production mutation|
|M1 — Payment restoration|Restore record and email-compatible payment links; server-side ownership and balance checks|Clone E2E: full/partial/pending/settled, online/physical, stale and unauthorized links; no duplicate orders or amount changes|
|M2 — Mail identities (03–04)|ImprovMX Free, official Gmail, authenticated manual replies, Resend and Brevo Free|Both aliases deliver once, sender authentication and reply tests pass, no unrelated DNS disruption|
|M3 — Contact foundation|Migrations, source lineage, consent, backfill preview, import/export and preference center|Isolated clone proves unique emails, no new marketing consent, unsubscribe survives reimport and queued suppression|
|M4 — Email engine|Durable queue/outbox, provider adapters, authenticated webhooks, retries, quota controls and audit|Synthetic tests prove restart recovery, no duplicate sends, provider failure isolation, safe fallback, valid suppression|
|M5 — ERP module|Navigation, route, all tabs, templates and preview workflow|Role tests; mobile/desktop E2E; no client secrets; no direct provider bypass|
|M6 — Automated rules|A1–A5 wired to actual business events, bilingual/versioned templates if approved|Synthetic confirmation, final payment, recording access, login, certificate 1/20/100 batch issuance, replays and regeneration tested; no automated live send|
|M7 — Manual sending|M1–M4 templates, filters, Booking & Leads payment action, scheduling and send preview|Recipient eligibility, duplicate contact/service rules, cancel, cooldown, unsubscribe race and preview verified|
|M8 — Integrated acceptance|Build, type/lint, migration/rollback simulation, clone browser and delivery tests including private links|All critical checks pass; review actual redacted templates and test inbox; verify financial/VAT/certificate/CRM preservation|
|M9 — Controlled deployment|Fresh backup if migration, staged candidate, migrations verified, main/Vercel sync, smoke tests|Production healthy; automations/campaigns OFF by default; no historic sends; backup and deployment report|
|M10 — Pilot activation|Send only approved test recipients, enable rules individually, review bounce/delivery/quotas|Staff approves actual samples; gradually enable A1/A2 then A3/A5 then welcome; marketing only after consent audit|
|M11 — Operations|Monitor failures, suppression, DNS, quotas, costs and template changes|Regular reporting; clear rollback/disable process; no repeat sends after recovery|
Dependencies: discovery precedes everything; payment restoration and mail identity setup can progress independently; data foundation precedes worker and UI; events and manual workflows integrate into the shared engine. Before production promotion, preserve all pending/previous release work. Use compatible migrations, verified backups and a controlled release window if necessary. Do not deploy a failed build or restore stale databases over newer live activity. Separate deployment approval from enabling real email sending.

## 10. Decisions to finalize before implementation


1. Mail hosting decided. ImprovMX Free forwards both addresses to the official Gmail account. Use Gmail for manual replies. No paid hosting.


2. Welcome and marketing: add an explicit opt-in to signup/home subscription, or existing consent evidence where valid. First-login welcome once; newsletter enrollment only by affirmative action. No retroactive campaign by default.


3. Orientation: use actual orientation date/time when present; is orientation always on the batch start date? If not, ensure Batch Management stores or staff enter the real orientation schedule. Clarify partial-payment deadline if different from after orientation.


4. Payment policy chosen for Milestone 02. Collect only the full verified outstanding balance on eligible partial admissions. Require the existing account or authorized original guest session. No transferable guest links. Pending proof blocks repeat collection.


5. Partial payment updates: send after each newly verified installment, or only at initial booking and final full payment.


6. Language: recommended English + short Nepali context where useful, or choose English, Nepali, bilingual by template.


7. Certificate delivery: secure download/view link (recommended) vs optional JPEG attachment; one per new certificate vs digest.


8. Recording access: confirm eligibility rules and actual dashboard links for recorded orders/packages.


9. Manual reminders: proposed 72-hour same-service cooldown and max two marketing emails/7 days; approve or adjust.


10. Send permissions and testing: which Registrar roles can send campaigns, which admin/test inboxes receive trial emails, and monthly spend cap. Default zero paid overage until approved.


## 11. Final deliverables

- Updated code, reviewed migrations and guarded rollback where applicable.
- All templates and representative synthetic email previews for both senders.
- Payment-flow test evidence and Activity Record disclaimer preservation.
- Source/backfill/consent audit, no sensitive recipient lists in public reports.
- Test exit codes, delivery/queue results, provider and DNS verification.
- Production commit, Vercel deployment, backup metadata and rollback/disable runbook.
- Step-by-step admin guide: import, filters, manual reminder, template editing, unsubscribe, failures, sender settings.
- Explicit status of which automations are deployed versus enabled.
Acceptance: One centralized module, two official sender addresses and one inbox, a unified consent-aware contact directory, reliable event-driven and manual email delivery, and secure outstanding payment access — with no modification to official VAT bills, manual accounting, existing financial records or certificate identities simply to enable communication.