# GyanHub Email Implementation Checklist (Canonical)

Last updated: 23 Dec 2026 23:55 NPT (Antigravity continuation session).
Status legend: `Not Started` | `In Progress` | `Blocked` | `Implemented Locally` | `Tested` | `Deployed` | `Activated`.

## Release & Infrastructure Checkpoint (23 Dec 2026)

- **Production baseline verified:** `origin/main` = `1ca8bea`, Vercel live alias `gyanhub.com.np` / `www.gyanhub.com.np` = `dpl_4f89kfvmYzMo4ByFodUJa8Kf5KFA` (READY). Releases 039, 040, Customer Activity Record (`f401abd`), and 041 are live.
- **Branch worktree:** `gyanhub_email_handoff_milestones` (commit `b71f61c` + M05–M10 commit pending build finish).
- **Migrations prepared & verified on local PostgreSQL 19:**
  - `202612230042_remaining_payment_guard.sql` — SHA256 `07EDD45B79F5BAF7BF5B906B5A6C94FBC5279ED8614AAAED001DAD1A27EF1949` (+ rollback)
  - `202612230043_email_management_foundation.sql` — SHA256 `7D1A4337B7CC45175750B1B00BA2EEBB66C6FA4A142D9B51887FC7DD757494F2` (+ rollback)
- **Live DB blocker (Owner action needed):** Local `.env.local` `DATABASE_URL` failed authentication (`FATAL: password authentication failed for user "postgres"`). Live production backup + applying Migrations 042 & 043 requires the current Supabase Postgres password (or direct execution in Supabase SQL Editor) before promoting the Vercel release.
- **Global sending state:** `email_settings.global_enabled = false`, `test_mode = true`, `test_allowlist = ['infogyanhubofficial@gmail.com']`, all 5 automation rules (`A1`–`A5`) = `false`. Zero student emails sent.

---

## Phase 1 · Legacy Email API Security Hardening — **Tested** (ready to deploy)
- [x] Audited all `app/**/route.ts` endpoints; `app/api/send-email/route.ts` was the sole email endpoint and had zero callers.
- [x] Replaced `app/api/send-email/route.ts` with explicit HTTP `410 Gone` (`Cache-Control: no-store`) on `GET/POST/PUT/PATCH/DELETE`, removing Nodemailer and legacy SMTP credential references.
- [x] Added security regression test `tests/send-email-security.test.mjs` — **PASS (exit 0)**.

## Milestone 01 · Discovery (M0) — **Tested**
- [x] Reconciled Git, worktrees, Vercel production deployment, DNS, and existing schema (`docs/GyanHub_Email_M01_Discovery_Report.md`).
- [ ] Live `supabase_migrations.schema_migrations` ledger check awaiting valid live Postgres password.

## Milestone 02 · Remaining Payment Restoration (M1) — **Tested** (awaiting live Migration 042)
- [x] Owner finalized Decision B: full current outstanding balance only (no customer-selected partial installments).
- [x] Recovered all 10 modified files + Migration 042 + browser/SQL test suites from `codex/email-m02-payment` into `gyanhub_email_handoff_milestones` (commit `b71f61c`). Added `supabase/rollback/202612230042_remaining_payment_guard.sql`.
- [x] Verified on local PostgreSQL 19 (`C:\Program Files\PostgreSQL\19\bin`): `node tests/remaining-payment.mjs` — **PASS (exit 0)**.
- [x] `npx tsc --noEmit` — **PASS (exit 0)**; `npx eslint` on changed files — **PASS (exit 0)**; `npx next build --webpack` — **PASS (exit 0)**.
- [ ] Apply Migration 042 to live Supabase after fresh encrypted backup, then promote Vercel release.

## Milestone 03 · Inbound Forwarding & Manual Mailbox (M2a) — **In Progress** (awaiting Gmail UI step)
- [x] ImprovMX Free forwarding for `admin@gyanhub.com.np` & `info@gyanhub.com.np` → `infogyanhubofficial@gmail.com` preserved intact.
- [x] Owner finalized Decision A (DMARC): updated `_dmarc.gyanhub.com.np` TXT to `v=DMARC1; p=none; rua=mailto:admin@gyanhub.com.np;` (`rec_ad5774d5209a3d450fa61c1f`), removed old record (`rec_93e3bdf676a76adac6569184`), saved rollback snapshot to `~/.codex/gyanhub-dmarc-rollback-20261223.json`. Confirmed single DMARC record on `8.8.8.8` and `1.1.1.1`.
- [ ] **Owner manual step:** Configure Gmail "Send mail as" for `admin@gyanhub.com.np` via `smtp.resend.com` (port 465 SSL, username `resend`, password = `GyanHub-Gmail-SMTP` key) inside the logged-in Gmail account, then verify manual reply headers.

## Milestone 04 · Outbound Providers (M2b) — **Tested** (keys ready for Vercel after Phase 1 deploy)
- [x] Brevo sender `info@gyanhub.com.np` verified by owner.
- [x] Controlled outbound smoke tests to `infogyanhubofficial@gmail.com` via `scripts/email-provider-smoke.mjs`:
  - **Resend (`admin@gyanhub.com.np`)**: HTTP `200`, Message ID `01a2a3f7-131b-7c23-963b-94773d60b0ed` (`GH-M04-RESEND-20261223173328`).
  - **Brevo (`info@gyanhub.com.np`)**: HTTP `201`, Message ID `<202612231733.22942974398@smtp-relay.mailin.fr>` (`GH-M04-BREVO-20261223173331`).
- [ ] Owner to verify `Authentication-Results` (SPF/DKIM/DMARC) in Gmail "Show original" for both test messages and test replying once to each.
- [ ] Install `RESEND_API_KEY` & `BREVO_API_KEY` in Vercel production env **after** Phase 1 (`410 Gone` on `/api/send-email`) is deployed. (Also recommended: rotate keys that were pasted in chat once setup is verified.)

## Milestone 05 · Centralized Contact Management (M3) — **Tested** (awaiting live Migration 043)
- [x] Added `email_contacts`, `email_contact_sources`, `email_consents` in Migration 043 (private RLS, `service_role` only).
- [x] Built `lib/email/normalize.ts` (preserves dots/+tags, placeholder detection, formula-safe CSV) and `lib/email/contacts.ts` (multi-source sync, preview + import, never reverses unsubscribe).
- [x] Wired homepage `components/Footer.tsx` to hardened server `POST /api/email/subscribe` (rate limit, honeypot, explicit consent).

## Milestone 06 · Subscription & Unsubscribe (M3b) — **Tested**
- [x] Built signed no-login preference/unsubscribe tokens (`lib/email/tokens.ts`), `app/api/email/unsubscribe/route.ts` (RFC 8058 One-Click POST + safe GET), `app/api/email/preferences/route.ts`, and `app/email-preferences/page.tsx`.
- [x] Built atomic `suppress_contact_and_cancel_marketing` RPC + best-effort Brevo unsubscribe sync (`syncUnsubscribeToBrevo`).

## Milestone 07 · Reliable Delivery Engine (M4) — **Tested**
- [x] Added `email_settings`, `email_templates`, `email_automation_rules`, `email_campaigns`, `email_jobs`, `email_deliveries`, `email_quota_usage`, `claim_email_jobs`, and `reserve_email_quota` in Migration 043.
- [x] Built `lib/email/providers.ts` (Resend + Brevo adapters, uncertain-timeout handling, Svix webhook HMAC verification), `lib/email/engine.ts`, `app/api/email/webhooks/{resend,brevo}/route.ts`, and `app/api/email/sweep/route.ts`.
- [x] Verified on local PostgreSQL 19 (`node tests/email-db.mjs` — **PASS exit 0**) and unit tests (`node --test` — **29/29 PASS exit 0**).

## Milestone 08 · ERP Email Management Interface (M5) — **Tested**
- [x] Added **Email Management** navigation item immediately below **CRM** in `app/gh-command/CommandClient.tsx` (`/gh-command/email-management`).
- [x] Built `app/gh-command/email-management/{page.tsx,EmailManagementClient.tsx,api/route.ts}` with Registrar auth (`requireCommandPage` + `commandAccess` + origin check) and all 9 tabs: Overview, Contacts, Templates, Automations, Campaigns, Scheduled, Delivery History, Suppressed, Settings, plus Official Gmail link.

## Milestone 09 · Automated Templates & Triggers (M6) — **Tested** (ALL OFF by default)
- [x] Seeded versioned templates and disabled rules `A1`–`A5` in Migration 043.
- [x] Wired non-blocking emitters (`lib/email/automations.ts`) into `verify-payment`, `confirm-admission`, `set-confirmation`, `auth/callback`, and `lib/certificate-worker.ts` (new `issue` only, excludes `regenerate`).

## Milestone 10 · Manual Templates & Campaigns (M7) — **Tested**
- [x] Seeded `M1`–`M7` templates, recipient preview + exclusion summary, `Asia/Kathmandu` scheduling, pause/resume/cancel, 7-day marketing cap, and 72-hour payment reminder cooldown.
- [x] Added individual **Send Payment Reminder** action in Bookings & Leads (`app/gh-command/bookings/CommandClient.tsx`).

## Milestone 11 · Integrated Verification & Controlled Deployment (M8–M9) — **In Progress**
- [x] `npx tsc --noEmit` (exit 0), `node --test` (29/29 pass, exit 0), `tests/remaining-payment.mjs` (PG19, exit 0), `tests/email-db.mjs` (PG19, exit 0), `npx next build --webpack` (78/78 routes, exit 0).
- [x] Staged unpromoted Vercel production candidate `dpl_BukcyDZgsaRX1XiYmtvLL42AaYpR` (`1b71040`): verified `POST /api/send-email` = `410 Gone`, unauth `/gh-command/email-management/api` = `401`, `/email-preferences` = `200`, forged `/api/email/worker` = `404`, unsigned Resend/Brevo webhooks = `401`.
- [x] Installed `RESEND_API_KEY`, `BREVO_API_KEY`, and `EMAIL_SWEEP_SECRET` as Vercel Production Hidden Secrets (`--sensitive`) per owner's decision to retain existing keys for now. **Security recommendation logged:** rotate the previously shared keys after pilot sign-off.
- [ ] **Owner action (hidden input):** run `.\scripts\apply-email-migrations-prod.ps1` to back up live Supabase and apply Migrations `042` & `043` (local `.env.local` password fails auth). Once done, promote `dpl_BukcyDZgsaRX1XiYmtvLL42AaYpR` and sync `main` / `origin/main`.

## Milestone 12 · Pilot Activation (M10) — **In Progress** (7/9 delivered, Brevo transient 522 on M3/M4)
- [x] Sent synthetic pilot samples to `infogyanhubofficial@gmail.com` only (zero DB mutations):
  - **A1 (Confirmed Booking Due)** — Resend HTTP 200, ID `01a2a61c-34e3-7e27-acb8-b8dad439ffbb`
  - **A2 (Fully Enrolled)** — Resend HTTP 200, ID `01a2a61c-3894-7a08-b473-04b2c7238dc6`
  - **A3 (Recording Purchase)** — Resend HTTP 200, ID `01a2a61c-3c21-7ab5-ad6e-995fa24a2780`
  - **A4 (Account Welcome)** — Resend HTTP 200, ID `01a2a61c-3fc3-7b98-afc1-5b304527b664`
  - **A5 (Certificate Ready)** — Resend HTTP 200, ID `01a2a61c-4367-70b4-9e87-6d04e44111cb`
  - **M1 (Orientation Reminder)** — Resend HTTP 200, ID `01a2a61c-4703-7a53-bb85-b1e23077f5cf`
  - **M2 (Payment Reminder)** — Resend HTTP 200, ID `01a2a61c-4aa0-79e4-b730-2172ed5f8b5c`
  - **M3 & M4 (Online/Physical Marketing)** — Brevo `api.brevo.com` returned transient Cloudflare `HTTP 522` (prior smoke test `GH-M04-BREVO-20261223173331` passed with HTTP 201); retry via `--only=M3,M4` or from deployed ERP UI once Brevo edge recovers.
- [ ] Owner reviews all 9 pilot emails + activates rules individually only after explicit approval.
