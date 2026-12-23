# GyanHub · Free mail infrastructure · 03 and 04

23 December 2026. The owner confirmed the official Gmail destination, approved controlled delivery tests there and confirmed no Zoho mailboxes or historical messages need preservation. This is an owner declaration. No independent Zoho mailbox export was inspected. The private destination stays out of repository files.

```mermaid
flowchart LR
  A[admin and info inbound] --> I[ImprovMX Free] --> G[Official Gmail]
  G -->|Manual Send mail as| S[Resend SMTP]
  N[Next.js on Vercel] --> Q[Supabase contacts, consent and job queue]
  Q -->|Service mail| R[Resend API from admin]
  Q -->|Opted-in campaigns| B[Brevo from info]
  S --> D[Recipient]
  R --> D
  B --> D
  D -->|Reply-To admin| A
```

The diagram shows the target. Future application paths are disabled. No contact import, application deployment or production campaign is part of this cutover.

## Live checkpoint

The confirmed destination is the official GyanHub Gmail. ImprovMX displays its dotted Gmail spelling, which [Google treats as the same account](https://support.google.com/mail/answer/7436150?hl=en). Both exact aliases persisted after reload. The default catch-all was replaced with admin. Each ImprovMX Send Test generated one delivered log entry and one matching Gmail Inbox result at 22:38 Nepal time. No duplicate or loop observed. No test went to a student.

Google Public DNS and Cloudflare both returned the new MX, one combined root SPF, existing DMARC, both Brevo CNAMEs, Brevo ownership TXT and all three Resend records. The website returned HTTP 200 after the change. Only mail records were modified. The private pre-cutover MX/SPF snapshot is stored outside the repository at ~/.codex/gyanhub-mail-20261223.json.

Resend verified the Tokyo sending domain and all three records. [Domain verification authorizes the admin sender](https://resend.com/docs/knowledge-base/how-do-I-create-an-email-address-or-sender-in-resend). Application sends remain disabled. Brevo validated the code and both DKIM entries. Its DMARC reporting check is open. No evidence yet for outbound headers, Gmail SMTP replies or production readiness.

The GyanHub sender info@gyanhub.com.np was submitted to Brevo. The provider requested a verification code at that address. The owner must enter it in Brevo. The Gmail-based signup identity already in Brevo is excluded from the planned From identities. No Brevo contact upload. No Resend or Brevo application keys were found by name in Vercel.

### Recheck 23 Dec 2026 23:55 NPT (Antigravity — M03/M04 Execution)

- **DMARC updated (Decision A approved):** Replaced `_dmarc.gyanhub.com.np` (`rec_93e3bdf676a76adac6569184`) with single TXT record `v=DMARC1; p=none; rua=mailto:admin@gyanhub.com.np;` (`rec_ad5774d5209a3d450fa61c1f`). Rollback snapshot saved outside Git at `~/.codex/gyanhub-dmarc-rollback-20261223.json`. Confirmed single record on `8.8.8.8` and `1.1.1.1`. All MX, SPF, DKIM, and website DNS records preserved intact.
- **Controlled outbound smoke tests to `infogyanhubofficial@gmail.com` PASSED:**
  - Resend (`admin@gyanhub.com.np`): HTTP `200`, Provider Message ID `01a2a3f7-131b-7c23-963b-94773d60b0ed` (`GH-M04-RESEND-20261223173328`).
  - Brevo (`info@gyanhub.com.np`): HTTP `201`, Provider Message ID `<202612231733.22942974398@smtp-relay.mailin.fr>` (`GH-M04-BREVO-20261223173331`).
- **Remaining manual Gmail steps:** Configure Gmail "Send mail as" for `admin@gyanhub.com.np` (`smtp.resend.com`, port `465` SSL, username `resend`, password = `GyanHub-Gmail-SMTP` key), inspect Gmail "Show original" `Authentication-Results` on both test emails, and verify manual reply routing.
- **Vercel credentials gate:** Install `RESEND_API_KEY` and `BREVO_API_KEY` into Vercel Production only after deploying the Phase 1 security fix (`app/api/send-email` → `410 Gone`). Keep `global_enabled = false` until Milestone 12 pilot sign-off.

### Remaining account steps

1. In the Brevo verification tab, complete the email challenge directly. Recheck Domains after the DMARC reporting decision. Keep p=none. Brevo suggests rua=mailto:rua@dmarc.brevo.com. A private alternative is rua=mailto:admin@gyanhub.com.np if accepted. Use one policy and consider the extra incoming volume. Do not send aggregate metadata to another organization without approval.
2. Create separate Resend Sending access keys scoped to gyanhub.com.np for the application and Gmail SMTP. The manual credential belongs only in Gmail. Create an independent Brevo API key for the app. Keep keys in a secret store, enter them directly into the intended server environment, and rotate any exposed key. Configure Vercel sensitive variables without triggering a deployment. Do not place test keys in production, Git, client components or NEXT_PUBLIC settings.
3. Test only the approved official Gmail destination with synthetic content. From admin via Resend and info via Brevo, Reply-To admin for both. Check Gmail Show original for authentication, record one receipt per test, then verify manual replies from both configured identities. No campaign list or historical replay. The Gmail sender login can be visible in some clients, so verify headers before operational use.

## Baseline and rollback

Vercel zone and public resolver matched before changes. TTL 60 seconds in Vercel. Root means gyanhub.com.np.

|Host and type|Before|Published configuration|
|---|---|---|
|Root MX|10 mx.zoho.com., 20 mx2.zoho.com., 50 mx3.zoho.com.|10 mx1.improvmx.com., 20 mx2.improvmx.com.|
|Root TXT SPF|v=spf1 include:zohomail.com ~all|v=spf1 include:zohomail.com include:spf.improvmx.com ~all|
|_dmarc TXT|v=DMARC1; p=none;|Unchanged pending reporting choice|
|zmail._domainkey and default._domainkey TXT|Existing RSA public keys|Preserve both|
|Root verification TXT, mail A|Zoho and Google verification, mail A 45.115.219.189|Unchanged|
|resend._domainkey TXT|Absent|Account-generated public DKIM key, verified|
|rsend CNAME|Absent|rsend-apne1.forge.rmta.net.|
|send CNAME|Absent|send.forge.rmta.net.|
|Root Brevo TXT|Absent|Account-generated brevo-code value, verified|
|brevo1._domainkey CNAME|Absent|b1.gyanhub-com-np.dkim.brevo.com.|
|brevo2._domainkey CNAME|Absent|b2.gyanhub-com-np.dkim.brevo.com.|

The current Resend dashboard supplied CNAME records for return-path authentication. Both resolvers followed send to the Forge SPF and feedback MX, and rsend to the Amazon SES SPF and Tokyo feedback MX. Both Brevo selectors resolved to RSA keys. These are DNS checks only. Do not add alternative send MX or SPF TXT records alongside a CNAME. Reassess the legacy Zoho SPF include after confirming no remaining outbound dependency. Existing DKIM selectors were preserved.

1. Before writes reread the zone and stop on drift. Keep exact record IDs and values in private local storage. Never store credential material in Git. Never replace root MX with Resend's return-path MX.
2. Keep two explicit ImprovMX aliases and no catch-all. Check membership, then change only the mail records above. Compare Vercel and independent DNS resolvers. Allow old caches to expire.
3. On failure stop sends, compare current DNS with the change log and reverse only this cutover's records. Restore the three root MX preferences and SPF shown above, TTL 60. Remove only confirmed new provider records if their integration is rolled back. Preserve all other TXT, A, CNAME, NS, TLS and routing settings. Confirm public answers again. Restoring DNS alone cannot recreate a retired mailbox. If Zoho cannot receive, retain working ImprovMX routing and resolve delivery with the owner.
4. Verify one message per alias from an independent source using [ImprovMX tests](https://www.improvmx.com/guides/testing-your-aliases/). Check timestamps, Gmail spam, duplicates, forwarding logs and no reverse forwarding. Verify separate transactional and campaign samples in the approved test inbox only. Inspect Gmail Show original for SPF, DKIM, DMARC and the visible Reply-To. Check actual replies and ensure Gmail identity is not exposed unexpectedly.

## Account and sending configuration

- [ImprovMX DNS](https://improvmx.com/guides/configure-your-dns) and [Free limits](https://improvmx.com/pricing) cover 1 domain, 25 aliases, 500 forwards/day, 7 days of email logs and zero SMTP sends. Monitor forwarding independently of the outbound queue.
- [Resend](https://resend.com/features/email-api) Free allows 100/day and 3,000/month. Add the root sending domain, enable sending only, leave inbound reception off. Copy the [domain-specific records](https://resend.com/docs/dashboard/domains/introduction) manually. Use admin@gyanhub.com.np for service mail. Create a [Sending access key restricted to the domain](https://resend.com/docs/dashboard/api-keys/permissions) for the server. Keep the Gmail credential separate.
- [Gmail](https://support.google.com/mail/answer/22370?hl=en) Settings → See all settings → Accounts and Import → Send mail as → Add another email address. Use GyanHub and the official address, treat as alias, [Resend SMTP](https://resend.com/docs/send-with-smtp) smtp.resend.com, port 465 SSL or 587 STARTTLS, username resend, password a separate restricted key entered privately. Confirm each address via its forwarded link. Select admin as default From and set admin as Reply-To on both. Test manual replies externally before relying on the setup. If SMTP is rejected, pause manual custom-address sending and review provider restrictions. Do not purchase a mailbox or use unauthenticated From spoofing.
- [Brevo](https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans) Free allows 300 daily sends, no rollover, up to 100,000 stored contacts. Use Settings → Senders, Domains, IPs → Domains → [manual authentication](https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC). Check the Brevo code and one DKIM TXT or two CNAMEs. Avoid duplicate DMARC or apex SPF. [Create the sender](https://help.brevo.com/hc/en-us/articles/208836149-Create-a-new-sender-From-name-and-From-email) GyanHub using info@gyanhub.com.np with admin as campaign Reply-To. Use a dedicated [API credential](https://help.brevo.com/hc/en-us/articles/40159485019794-Create-and-manage-your-API-keys) with minimal available permissions and rotation. Do not sync production contacts.

## Future controls

Server-only configuration names proposed for the application are RESEND_API_KEY, RESEND_WEBHOOK_SECRET, BREVO_API_KEY, BREVO_WEBHOOK_SECRET, EMAIL_FROM_ADMIN, EMAIL_FROM_INFO, EMAIL_REPLY_TO, EMAIL_ENABLED, EMAIL_TEST_MODE, EMAIL_TEST_ALLOWLIST, RESEND_DAILY_CAP, RESEND_MONTHLY_CAP, BREVO_DAILY_CAP and BREVO_MONTHLY_CAP. Do not expose values in public environment variables, logs, reports or old SMTP endpoints. No ImprovMX API credential is necessary for forwarding.

Keep global and per-rule sending OFF. Reserve per-recipient daily and monthly capacity atomically, accounting for SMTP, test traffic and manual sends outside the app. Reconcile provider balances and pause if unknown. Brevo monthly cap is an internal budget. Prioritize service mail, use durable jobs with business idempotency, leases, bounded retries and webhook reconciliation. Never fail over on ambiguous acceptance, suppression, abuse or quota blocks. Only permit approved service fallback after definitive rejection and independently verified sender. Supabase owns consent. Apply [Brevo marketing events](https://developers.brevo.com/docs/marketing-webhooks), unsubscribes, complaints and bounce blocks before queueing and immediately before dispatch. Cancel suppressed queued jobs. No paid overages.
