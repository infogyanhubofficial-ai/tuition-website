# GyanHub local release review

The prepared build lives outside Git in the current Windows user profile. Open [the preview panel](http://localhost:3218/__preview) with the password in `Preview-access.txt`. Use the hostname localhost. A 401 with a password form is expected before unlocking. Use a fresh private window and synthetic information only. No hosted preview exists.

## Start or stop the installed preview

Run in PowerShell under the same Windows account. Startup checks the isolated cluster, starts missing services and checks the gate. Cold startup can take several minutes.

```powershell
$preview = Join-Path $HOME '.gemini\antigravity\brain\7f07b5f2-95c4-4a04-b623-6144efe471a4\scratch\codex-rc'
& "$preview\Start-Preview.ps1"
Get-Content -LiteralPath "$preview\Preview-access.txt"
```

To shut down the installed preview and its dedicated database, use the following command in the same shell. Sample records persist across restarts.

```powershell
& "$preview\Stop-Preview.ps1"
```

Keep the entire directory private. It contains local keys, signed test sessions, tools and logs. The scripts expect the existing Windows installation, Node, PostgreSQL 19, the installed native binaries and the production build in `stage`. They are not a portable installer. Do not serve this folder or copy the worktree environment into it. Avoid running a plain Next server from the source checkout for this review.

## What to inspect

1. Check home, Course Help, the live and recorded catalogues and the enrollment flow. Use Guest to create a separate test reservation. Do not pay or send messages.
2. Choose QA student for `student@example.invalid`. Open dashboard, order, invoice PDF, the credential and the story workspace. Create a draft, wait for the saved status, then reopen it. Choose Second author (`other@example.invalid`) to check isolation.
3. Story admin (`admin@example.invalid`) has a local profile role. The stories admin screen is a design preview. Its controls do not publish real content. Profile administration, registrar and admissions use different credentials.
4. Open the panel again for the command login and PIN. Inspect ERP reports, order proof review, batch schedules, bookings, CRM moderation, paid commission history, VAT and certificate management. Open the separate admissions desk with its PIN. Check narrow-window navigation, tables and modal actions.
5. Use Lock preview and close the private window when finished. Account changes clear local staff cookies. Avoid sharing panel contents or tokenized invoice links.

## Isolation and fidelity

All listeners bind to IPv4 loopback. The app checks Host, origins on writes and a private cookie, emits noindex headers and blocks outbound mail. The wrapper supplies the loopback proxy address required by the existing production rate limiter. It uses a private password login panel with real local Auth sessions. The shipping application has no preview login endpoint. No Docker daemon, paid service, remote database or hosted deployment is needed.

The local stack uses PostgreSQL 19 on 56317, PostgREST 16.8 on 56318, a local routing proxy on 56319, [Supabase Auth](https://github.com/supabase/auth) v2.199.0 on 56321, [Supabase Storage](https://github.com/supabase/storage) v1.112.4 on 56322 and a local S3-compatible test backend on 56324. Windows builds omit the Unix socket reuse option and the unused file backend's extended-attribute binding. Both buckets are private with no direct client policies. These are local settings. They do not attest to production bucket policies, Auth triggers, roles or schema.

The public schema came from the December 16 schema-only export with synthetic admin identity, the 033 structural changes and 035–037. Reconciliation tied to historical rows was excluded. Auth, storage objects, courses, leads, transactions, credentials and testimonials were created locally. No copied production rows or proofs are required. The preview restricts browser resources and server fetches to local services. Sample graphics replace issuer assets for server-side certificate tests. External images, video, Google OAuth and live notifications may be unavailable. Refresh for changes. This is a review build with sparse records. Do not use it to judge production latency.

## SQL regression decisions

| Suite | Original intent and conflict | Current expectation |
| --- | --- | --- |
| 011 notes | Exercise staff-only note persistence. The earlier test expected execute on append_desk_note. Changes 024 and 026 retired that path. | Reject grants to anon, authenticated and service_role on the legacy function. Require the current guarded booking-note save and verify persisted text. |
| 011 intake | Verify payments and preserve retry, ownership and financial invariants. The old setup tried to verify during an open intake. | Require P3201 while open. Confirm using the current moderation snapshot with retain. Check zero verified and unchanged pending money before verification. |
| 011 email | Reject invalid contact details. Release 035 explicitly permits an absent address. | Accept blank as null and reject a malformed nonempty address. |
| 030 moderation | Protect pending review and prevent proposed payment edits from reaching balances. The older test expected a generic parameter error and used the combined update request. | Require the specific P3201 moderation denial. Use submit_desk_details per 031/032, verify an unresolved review event, unchanged financial fields and the separate receipt flow. Retain online and physical scenarios. |
| 035 on 036 | Require refusal of a change while moderation is open. The generic 035 message conflated an open request and pending money. | Match the precise 036 open-request error. Keep the separate pending-payment, archive, stale-write and financial checks. |

The tests-only change is in 98de8e4. No business RPC or financial formula changed. On the installed cluster, 011, 030, 032 and 035 run against a separate synthetic database with only the expected loopback port and database names retargeted in scratch copies. The 032 parallel test uses the local psql path and password. 037 includes its own fixture guard and rollback. Registry and order inspection scripts ran read-only against the database with local Storage. The 033/034 historical cleanup tests require specific source records and were not replayed. See [the story plan](STORY_SECURITY_037.md) before any production decision.
