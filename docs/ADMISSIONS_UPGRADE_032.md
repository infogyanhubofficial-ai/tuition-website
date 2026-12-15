# GyanHub admissions upgrade · 15 December 2026

## Review findings

The Registrar editor put the whole invoice note in one textarea. The protected marker includes the entire line, including migration 030 JSON. Appending text on that line changed the audit marker. A synthetic reproduction returned SQLSTATE 22023 with “Approval history cannot be edited”. Adding a separate line succeeded. The API converted every RPC error to 409 and the UI discarded the body, so that same message also masked stale versions and missing records. This diagnosis is based on local reproduction. Production logs and student data were not accessed.

The editor now displays a read-only activity timeline and a separate ordinary note field. The server combines the submitted ordinary text with protected entries from the original snapshot. The existing database function compares that snapshot with the locked record and checks protected markers. Booking remarks remain the fallback for a missing invoice. Ordinary text is trimmed and grouped below the protected entries on save. Legacy newline and double-pipe delimiters are recognized. Editing or deleting ordinary text is intentional. Protected entries retain their order.

### Invoice failure and access boundaries

Before the fix, an authenticated Registrar clicked Invoice in Online Bookings. The link correctly used `orders_v2.id`. The command cookie reached the server. The page called `/api/dashboard/order?id=…`, whose ownership check accepts an authenticated student or an exact authorized guest checkout session. The Registrar session alone returned 404 and the page rendered “Invoice Not Found”. Neither a missing invoice nor a bill-number mismatch caused this reproduction.

Both booking lists now pass the order UUID, desk and parent UUID. The command-only GET route checks the existing Registrar session and invokes `desk_invoice`. The database checks the active enrollment or physical lead, invoice type, exact relationship and uniqueness. The response contains printable fields only and is private and uncached. The bill number is display data. A missing invoice opens the existing review editor with its normal save and recovery checks. Opening it creates no order. An archived, mismatched or ambiguous link cannot produce a printable Registrar invoice. Student and guest URLs keep the previous authorization path. The Registrar link cannot grant access to a recipient.

Unreachable remote images caused the first offline PDF generation to fail. Export skips broken images and can use a transparent fallback. Check branding, seal and signature availability in staging before issuing formal copies. Financial status, paid and due amounts remain printable. An unverified report appears separately.

### Data integrity findings

- Orders deducted pending claims from the verified amount due. The student dashboard could omit a zero-paid invoice or present a lead deposit as verified. Linked invoice amounts now drive balances. The due amount is locked fee less verified paid. The reception reporting limit additionally subtracts pending money.
- An extra report changed only the invoice. Migration 031 now synchronizes the linked physical fee and booking amount on financial updates. The booking amount is verified plus pending, consistent with 030. The trigger rejects ambiguous active links. Existing discrepancies require evidence review. No historical balance is rewritten on installation.
- The legacy payment function could confirm a booking or reject an unpaid invoice during a payment decision. Open requests now require Moderation. For retained desk payments, later verification preserves confirmation and records the payment decision. Rejecting the claim keeps an unpaid invoice open. Legacy edit and confirmation entry points lock and check for open reviews. The old resolver and direct free-form request RPC no longer have service-role access. Existing ordinary pending-payment safeguards remain.
- A committed receipt followed by a lost response previously failed the stale check. The locked operation now recognizes the original invoice, parent, amount, invoice version and request UUID. An exact retry succeeds without an additional event. The client retries once on a transport failure, unreadable response or server error. A changed payload, conflicting ID or stale new submission fails.
- A full notes field used to stop further activity. On overflow the database stores the complete stream in private `desk_history_pages` before removing older closed entries from the working copy. Ordinary text, attribution, settlement markers, latest decision and unresolved requests remain. Review events, receipts and ledger entries remain separate. If the result still cannot fit, the operation rolls back. The Registrar must resolve open work or preserve and shorten ordinary text. An authorized database operator can retrieve complete snapshots by invoice ordered by page ID. The UI shows the working copy. Include the private tables in backups.
- The synthetic base schema lacked the triggers assumed by the archive handlers in 028. Archival failed atomically. Migration 031 attaches either missing handler and preserves installed hooks. Verify enabled triggers in the destination report.

## Workflow

- Reception can create an admission, propose details, or report a receipt. Admission notes and verified totals are read-only. The separate CRM call log is unchanged. The server rejects manual admission note submissions and payment values in a details request. Online email remains required, physical email optional.
- Available to report equals locked fee less verified and pending amounts. Claims accumulate in pending, and only the Registrar can verify them. A unique request UUID and the invoice timestamp protect retries and competing submissions. Two intentionally separate installments of the same amount are valid with fresh versions and different IDs. No external receipt reference is available to deduplicate independently re-entered cash.
- Open structured events carry the original attribution and proposed field changes. The UI combines unresolved field changes in order, taking the latest proposed value per field. It keeps payment totals separate. An approval resolves the open set for that invoice. For multiple receipts, verify and reject apply to the combined pending balance, and correction sets the final cumulative paid total. Retain leaves the balance for later payment review. The existing payment review screen remains available.
- Declining details keeps the existing booking and confirmation. The selected payment action still runs. On approval the Registrar can keep, confirm or unconfirm independently. The database validates the reviewed booking, invoice version, balances, batch, duplicate links and identity before committing. An activity resolution records decision, time, previous snapshot and resulting values. The UI renders short summaries in Nepal time. The original audit markers and JSON remain available in the database.
- Pending commission requires a Priya Mam online intake. A payable commission requires an accepted intake and a currently confirmed active enrollment with a valid, non-rejected, unambiguous invoice. Course payment verification is independent. A first intake decline excludes the commission. Later detail declines on an approved intake do not revoke its attribution. An unconfirmed approved admission stays pending until confirmed. An already settled booking cannot earn again.
- Commission is Rs. 100 per unique admission. The Registrar total eligible count includes paid history. Reception sees only pending and payable rows, with payable earnings and pending amounts separate. Reception refreshes on focus, manually and every 30 seconds while visible. Select all acts on currently filtered payable rows. A settlement records a payment already made outside GyanHub. It never sends money. The database locks invoices in ID order, then enrollments and commission rows, checks all versions and payable statuses, writes a batch UUID and timestamp, and appends the protected settlement note. An invalid row aborts the entire selection. The signed command session identifies the Registrar role but does not distinguish individual credential pairs, so actor attribution is role-level.
- New tables use RLS and deny client access. The command proxy can read structured events using the server role. The ledger and private review table are inaccessible through the generic table endpoints. Only dedicated service-role functions expose summaries and settlement. Session checks and same-origin mutation checks remain in place.

## Migration and historical review

031 preserves the existing admission function's validation, trigger checks and retry logic. It extends protected markers, adds receipts, structured review events and the commission ledger, and introduces the report and details RPCs. 032 replaces the moderation implementation with the same 030 signature, resolves event rows atomically, and adds reconciliation, eligibility, summaries and settlement. No historical migration changed.

032 scans only linked online invoice candidates. Automatic attribution requires one invoice, an exact initial Priya Mam marker with an optional legacy em-dash remark, a single origin and booking and invoice timestamps within five minutes. This five-minute window is a conservative review rule for inferred historical attribution. Update-only rows earn nothing. The first recognized admission resolution controls historical eligibility. Exact prior commission-paid lines count as settled, with synthetic settlement references and unknown actual dates. Check those records against payment evidence before using the paid total for accounting. Unclear timestamps, multiple origins or invoices, possible prior settlements, inactive unpaid invoices and confirmed admissions without a decision go to the private review table for an authorized operator. No ambiguous case creates an automatic liability.

The old candidate search missed broken separators and could overlook corrupted prior-payment text. A broader normalized search checks invoice notes and enrollment remarks. Nonbreaking spaces, encoding damage, conflicting origins, malformed decisions and possible settlements are held for review. A mere mention never authorizes automatic credit. A completely missing or unrecognizable attribution cannot be inferred. Compare the review list against independent intake records. The read-only report also flags possible missing invoices and pre-existing physical discrepancies.

Run `supabase/verify/202612150032_commission_review.sql` as an authorized operator and protect its results. The three integrity checks must be empty. Investigate unresolved rows with the Registrar. The operator-only `public.reconcile_desk_commission(target, version_at, outcome, reviewer, proof)` takes the report's invoice UUID and timestamp, a decision, the approving Registrar's identity and an evidence reference. Record explicit approval outside the app before the operator executes a decision in a separately reviewed transaction. Use `approve` for documented unpaid eligible intake, `paid` for an evidenced prior payout with unknown actual date, or `exclude` for an evidenced exclusion. Leave inconclusive cases unresolved. A stale decision or replay fails. The service role cannot invoke this function. Resolve inconsistent links and conflicting payment evidence separately. Run the report again and retain the signed review. Changes to ordinary notes cannot create a commission.

## Validation

Final local passes are grouped by scenario or suite, with repeated runs counted once.

| Group | Passed | Failed |
| --- | ---: | ---: |
| Upgrade SQL including grants, replay, physical synchronization, capacity, lifecycle and archive | 15 | 0 |
| Adapted 030 moderation matrix across both desks | 12 | 0 |
| Rate limit, payment policy, account linking, learning links and adapted 011 admissions scripts | 5 | 0 |
| Concurrent intake, same-key payment retry, competing reports, approvals and settlements | 8 | 0 |
| Historical classifications and reconciliation | 11 | 0 |
| HTTP and browser workflow groups | 9 | 0 |
| Actual Registrar Invoice clicks | 6 | 0 |
| Missing online and physical, archived and duplicate links | 4 | 0 |
| Owner and cross-account API, guest API, reception browser denial, student browser success and denial | 5 | 0 |
| Print and PDF download | 2 | 0 |
| TypeScript, production build and Git whitespace checks | 3 | 0 |
| **Total** | **80** | **0** |

The nine workflow groups covered role and origin enforcement with note and request validation, merged CRM review, filtered settlement and paid history, Booking notes after JSON and settlement, a lost HTTP response after commit, read-only verified paid with Add Payment, fully paid search, individual selection with duplicate rejection, and bulk settlement with reception privacy. The My Commission dashboard was opened through the reception session. Chromium checked that the reception row displayed the saved note without a textarea or editable region and that Nepali text was present. The modal instructions were also checked in source.

Six actual Invoice clicks covered existing online and physical records, new unconfirmed online pending and physical zero-payment bookings, a partially paid physical booking and a fully paid online booking. The test compared the order UUID, printed bill number, name, status and API balances. Review missing invoice opened the appropriate editor without creating an order. The Print control invoked printing, Chromium rendered one page, and Download PDF saved a 273,469-byte file with a PDF header. A real printer and remote branding assets were outside the local test. Student checks used a synthetic Auth user response with actual order ownership queries. Exact guest session hashes were checked in PostgreSQL. No live accounts, hosted database or deployed integrations were used. Student dashboard rendering was not tested end to end.

The clean synthetic migration run held 15 candidate records and flagged nine pre-existing physical discrepancies. These figures are fixture-specific. Eleven seeded cases included canonical approved, paid, declined and pending admissions plus duplicate, update-only, corrupt, nonbreaking-space, malformed payment, conflicting decision and reception-only records. Held cases were tested with explicit reconciliation, rejection of repeat decisions and prior-payment protection in a rollback transaction.

The fixture used PostgreSQL 19, local PostgREST, the Next production build and headless Chromium. Temporary copies substituted isolated database names. For the legacy 030 test only, a rollback-scoped grant let the fixture seed old requests and its guard assertion accepted the new moderation error. The 011 copy used the current plain-note function, allowed the extra activity line, and routed first decisions through moderation. The historical files are unchanged. Browser and historical seed harnesses were temporary. The included SQL suite rolls back. Concurrency tests commit synthetic records. The build reported the existing middleware deprecation warning.

For an already prepared synthetic fixture with the original GyanHub test schema, seed roles, batch, course and migrations through 032, run from PowerShell in the repository root.

```powershell
& 'C:/Program Files/PostgreSQL/19/bin/psql.exe' -X -w -h 127.0.0.1 -p 55481 -U postgres -d gyanhub_upgrade_32 -v ON_ERROR_STOP=1 -f supabase/verify/202612150032_desk_upgrade_test.sql
node supabase/verify/202612150032_settlement_race.mjs
$env:NEXT_PUBLIC_SUPABASE_URL='http://127.0.0.1:55482'
$env:SUPABASE_SERVICE_ROLE_KEY='local-test-only'
$env:NEXT_PUBLIC_SUPABASE_ANON_KEY='local-test-only'
node node_modules/typescript/bin/tsc --noEmit
npm run build
git diff --check
```

## Release gates

No unresolved local regression is known. Before promotion, rehearse against a separate staging project with synthetic data. Verify PostgreSQL 15 or newer for `regexp_count`, migrations through 030, enabled archive hooks, the physical order creation trigger, the service-role boundary and the 20,000-character notes allowance. Pause if the destination differs, an integrity query returns rows, invoice ownership checks fail, or any required linked record is inconsistent. Review old balances before accepting them. Hold commission settlement until Registrar reconciliation. Verify invoice printing and document images with the destination asset configuration.

## Git and deployment

Only the following paths belong to this upgrade. These commands assume the reviewed checkout at commit de4c5ef and no unrelated staged changes. Run manually. A push may trigger a linked Vercel build, so check branch integration settings before pushing.

```powershell
git status --short
git switch -c codex/admissions-upgrade-032
git --literal-pathspecs add -- app/dashboard/page.tsx `
  'app/invoice/[id]/page.tsx' `
  app/gh-command/invoice/route.ts `
  app/gh-command/orders/CommandClient.tsx `
  app/gh-command/confirm-admission/route.ts `
  app/gh-command/set-confirmation/route.ts `
  app/gh-command/edit-order/route.ts `
  app/gh-command/edit-booking/route.ts `
  app/gh-command/verify-payment/route.ts `
  lib/admissions-client.ts `
  app/gh-command/bookings/CommandClient.tsx `
  app/gh-command/crm/CommandClient.tsx `
  app/gh-command/resolve-change/route.ts `
  app/gh-command/save-notes/route.ts `
  app/priya-mam/AdmissionsClient.tsx `
  lib/admissions-entry.ts `
  lib/admissions-fields.ts `
  app/api/admissions/commission/route.ts `
  app/gh-command/commission/route.ts `
  components/CommissionDashboard.tsx `
  lib/desk-notes.ts `
  supabase/migrations/202612150031_desk_activity.sql `
  supabase/migrations/202612150032_commission.sql `
  supabase/verify/202612150032_commission_review.sql `
  supabase/verify/202612150032_desk_upgrade_test.sql `
  supabase/verify/202612150032_settlement_race.mjs `
  docs/ADMISSIONS_UPGRADE_032.md
git diff --cached --check
git diff --cached --stat
git diff --cached
git commit -m "Protect booking notes and add reception receipts and Registrar commission settlement"
git push -u origin codex/admissions-upgrade-032
```

1. Rehearse in a non-production environment. Back up the target database, check recovery, and verify application and database versions through 030. If 030 is missing, review and apply the final confirmation_action version first. Check the active project and migration history before execution.
2. Pause admission, checkout payment and Registrar writes for the release. In the authorized Supabase SQL editor, run the complete 202612150031_desk_activity.sql transaction once, then the complete 202612150032_commission.sql transaction once. Verify each commit and schema reload. Do not run synthetic scripts on the target. If migration history is managed by a CLI, follow that project's normal migration tracking procedure instead of applying the same files twice.
3. Run the read-only reconciliation report, review totals and ensure RPC permissions are restricted. Hold settlement until the historical review is accepted. Do not restore old app writes between migrations.
4. Deploy the reviewed commit with destination environment variables using the project's Vercel promotion workflow. Rebuild for the destination. Never publish the local test build. Verify the release with approved smoke-test accounts. Check both invoice types, both staff sessions, ordinary note editing, a receipt, pending moderation, dashboard totals and unauthorized access in staging. Resume writes after verification. Do not record a real settlement as a smoke test.
5. If an issue occurs, pause writes and settlement, retain all ledger and audit records and prepare a forward correction. A frontend rollback alone does not reverse settlements. Avoid rerunning the historical import or deleting ledger rows.
