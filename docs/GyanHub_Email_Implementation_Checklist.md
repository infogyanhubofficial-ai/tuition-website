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

## Milestone 11 · Integrated Verification & Controlled Deployment (M8–M9) — **Deployed**
- [x] `npx tsc --noEmit` (exit 0), `node --test` (29/29 pass, exit 0), `tests/remaining-payment.mjs` (PG19, exit 0), `tests/email-db.mjs` (PG19, exit 0), `npx next build --webpack` (78/78 routes, exit 0).
- [x] Verified production backup `pre-email-042-043-20261224-092322.dump` (Dump SHA256 `CAA5ED1EB81A100173E960807B09F58D40871F6F1AD9EF74FDC81E5F3C8D16BE`, DPAPI SHA256 `5F6D4FD5068184D65513C643C146C9F4CCD2CE4E5B54A6B1E18B4158B87A807E`).
- [x] Applied Migrations `042` & `043` to production Supabase: PRE/POST baseline 100% identical (`1451|5995491.00|4937051.00|1058440.00|2499|19|325|5|144`), EMAIL VERIFY `f|t|0|12|f|f|t`.
- [x] Installed `RESEND_API_KEY`, `BREVO_API_KEY`, and `EMAIL_SWEEP_SECRET` as Vercel Production Hidden Secrets (`--sensitive`). **Security follow-up:** rotate previously shared Resend/Brevo keys after pilot sign-off.
- [x] Promoted production release `dpl_5h69SLYRbBRw6t7Uptuzgy8AyAR6` (`READY`, aliased to `https://www.gyanhub.com.np` & `https://gyanhub.com.np`) and synchronized `main` / `origin/main` at `b8f65ec`.
- [x] Live smoke checks on `https://www.gyanhub.com.np`: `GET /` = 200, `POST /api/send-email` = 410, unauth `/gh-command/email-management/api` = 401, `/email-preferences` = 200, unsigned Resend/Brevo webhooks = 401, unauth `/api/email/sweep` = 401, forged `/api/email/worker` = 404; authenticated `run_sweep` confirmed `skippedGlobalOff: true`.
- [x] Completed safe centralized contact backfill (zero emails sent): **2,820** unique contacts (`48` marketing subscribed, `2,772` no marketing consent, `0` unsubscribed, `0` suppressed), **6,219** source links across 8 sources (`125` placeholders & `56` invalids excluded).

## Milestone 12 · Pilot Activation (M10) — **In Progress** (at final owner activation checkpoint)
- [x] Sent synthetic pilot samples to `infogyanhubofficial@gmail.com` only (zero DB mutations):
  - **A1** — Resend HTTP 200 (`01a2a61c-34e3-7e27-acb8-b8dad439ffbb`)
  - **A2** — Resend HTTP 200 (`01a2a61c-3894-7a08-b473-04b2c7238dc6`)
  - **A3** — Resend HTTP 200 (`01a2a61c-3c21-7ab5-ad6e-995fa24a2780`)
  - **A4** — Resend HTTP 200 (`01a2a61c-3fc3-7b98-afc1-5b304527b664`)
  - **A5** — Resend HTTP 200 (`01a2a61c-4367-70b4-9e87-6d04e44111cb`)
  - **M1** — Resend HTTP 200 (`01a2a61c-4703-7a53-bb85-b1e23077f5cf`)
  - **M2** — Resend HTTP 200 (`01a2a61c-4aa0-79e4-b730-2172ed5f8b5c`)
  - **M3 & M4 (Brevo)** — `api.brevo.com` experiencing temporary upstream timeout (Cloudflare 522 / 15s abort; earlier smoke test `GH-M04-BREVO-20261223173331` passed HTTP 201). Retry M3/M4 from `/gh-command/email-management` → Templates → "Send Test Email" once Brevo API recovers.
- [ ] **STOPPED AT ACTIVATION CHECKPOINT:** `global_enabled = false`, `test_mode = true`, all 5 automation rules = `false`. Awaiting owner review of pilot emails & explicit approval to activate rules individually.
