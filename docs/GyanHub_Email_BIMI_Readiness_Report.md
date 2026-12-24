# GyanHub BIMI Readiness Audit & Sender Logo Plan

Date: 24 December 2026 · Scope: `gyanhub.com.np` (`admin@gyanhub.com.np` via Resend, `info@gyanhub.com.np` via Brevo)

## 1. Current Authentication Baseline (Verified)

| Check | Current State | BIMI Requirement |
|---|---|---|
| **SPF** | `v=spf1 include:zohomail.com include:spf.improvmx.com ~all` (Resend return-path via `send`/`rsend` CNAMEs; Brevo via envelope) | Pass & aligned or DKIM-aligned |
| **DKIM (Resend)** | `resend._domainkey.gyanhub.com.np` verified & aligned with `gyanhub.com.np` | Required (aligned) |
| **DKIM (Brevo)** | `brevo1._domainkey` & `brevo2._domainkey` verified & aligned with `gyanhub.com.np` | Required (aligned) |
| **DMARC** | `v=DMARC1; p=none; rua=mailto:admin@gyanhub.com.np;` | **Must be `p=quarantine` (pct=100) or `p=reject`** |
| **SVG Tiny PS Logo** | Created at `https://www.gyanhub.com.np/bimi-logo.svg` (square `512x512`, `baseProfile="tiny-ps"`, solid white background, zero scripts/external refs) | Required (HTTPS) |
| **BIMI DNS TXT** | Not published yet (`default._bimi.gyanhub.com.np`) | Publish only after DMARC enforcement |

## 2. Mailbox Provider Support Matrix

| Mailbox Provider | Displays Logo Without Paid Cert? | Requires VMC or CMC? | Notes |
|---|---|---|---|
| **Gmail (Web & Mobile)** | **No** | **Yes** (VMC gives blue verified checkmark; CMC displays logo without checkmark) | Strictly requires DMARC `p=quarantine` (100%) or `p=reject` + VMC/CMC PEM certificate |
| **Apple Mail (iOS 16+ / macOS Ventura+)** | **No** | **Yes** (VMC/CMC) | Requires DMARC enforcement + certified mark |
| **Yahoo Mail / AOL** | **Yes (self-asserted)** | No (optional) | Displays `bimi-logo.svg` once DMARC is `p=quarantine` or `p=reject` with good sender reputation |
| **Fastmail / La Poste / Zoho Mail** | **Yes (self-asserted)** | No | Supports self-asserted BIMI SVG Tiny PS with enforced DMARC |
| **Outlook / Microsoft 365** | N/A | Does not support BIMI | Uses Brand Indicators / Microsoft Partner / Gravatar-style org profiles |

## 3. VMC vs CMC Eligibility & Realistic Costs

- **VMC (Verified Mark Certificate):**
  - **Eligibility:** Requires an **active registered trademark** for the GyanHub logo in a recognized IP office (e.g., USPTO, EUIPO, WIPO, UKIPO, India, etc. — Nepal DoI trademarks are generally not on the current BIMI Authority list unless registered via Madrid/WIPO or a recognized jurisdiction).
  - **Providers & Cost:** DigiCert or Entrust — typically **\$1,200 to \$1,700 USD / year**.
  - **Benefit:** Displays the GyanHub logo AND the blue verified checkmark in Gmail.
- **CMC (Common Mark Certificate — introduced by Gmail in 2024):**
  - **Eligibility:** Does **not** require a registered trademark; requires proving **prior commercial use** of the logo on the organization's website (`gyanhub.com.np`) for at least 12 months plus organization identity validation.
  - **Providers & Cost:** DigiCert or Entrust — typically **\$1,000 to \$1,200 USD / year**.
  - **Benefit:** Displays the GyanHub logo in Gmail (without the blue verified checkmark).
- **Free Alternative (Implemented Now):**
  - **In-email branding:** Official GyanHub logo (`https://www.gyanhub.com.np/logo.png`) displayed prominently at the top of every email.
  - **Google Account Avatar:** Setting the GyanHub logo on the Google account / workspace profile can help in some contacts-based views.
  - **Self-asserted BIMI (free, \$0/yr):** Once DMARC reaches `p=quarantine` or `p=reject`, publishing `default._bimi.gyanhub.com.np TXT "v=BIMI1; l=https://www.gyanhub.com.np/bimi-logo.svg;"` enables the logo in Yahoo Mail and Fastmail at zero cost.

## 4. Safe DMARC Enforcement Transition Plan (Do Not Execute Without Owner Approval)

1. **Weeks 1–2 (Current State):** Keep `v=DMARC1; p=none; rua=mailto:admin@gyanhub.com.np;`. Monitor incoming XML aggregate reports for Resend, Brevo, and ImprovMX to confirm 100% DKIM/SPF alignment and zero unauthorized legitimate senders.
2. **Week 3 (Optional Quarantine Rollout):** If 0 legitimate failures appear, transition to `v=DMARC1; p=quarantine; pct=10; rua=mailto:admin@gyanhub.com.np;`, then `pct=50`, then `pct=100`.
3. **Week 5+ (Full Enforcement):** Move to `v=DMARC1; p=reject; rua=mailto:admin@gyanhub.com.np;` once all senders pass cleanly.
4. **BIMI Publish:** Publish `default._bimi.gyanhub.com.np` with `l=https://www.gyanhub.com.np/bimi-logo.svg;` (and `a=https://.../cert.pem;` only if the owner later purchases a CMC or VMC).
