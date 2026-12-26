# GyanHub — Vercel Image Optimization Audit & Selective Optimization Report

**Date:** December 26, 2026  
**Dedicated Branch:** `perf/vercel-image-optimization` (branched cleanly from `413f220`, preserving all DB migrations `051`–`053` and performance stabilization work)  
**Production Status:** **UNTOUCHED** (`origin/main` = `413f220`, Vercel `dpl_CZSo4gY5wWyJT1wB3TgcSAjVFBZn` — awaiting explicit owner approval to deploy)  
**Additional Infrastructure Cost:** **Rs. 0** (Vercel Hobby + Supabase Free; zero DB migrations; zero production image overwrites/deletions)

---

## 1. Live Vercel Usage & Observability Findings (Measured Dec 26, 2026)

> [!WARNING]
> Live Vercel usage has already escalated beyond the 75% warning to **`4,789 / 5,000` (95.8%)** of the monthly free Image Transformations quota — only **211 transformations** remain before monthly quota exhaustion.

### Team Hobby Usage (`infogyanhubofficial-ais-projects`, Last 30 Days: Nov 26 – Dec 26, 2026)
- **Image Optimization – Transformations:** **`4,789 / 5,000` (95.8%)** — 100% attributable to `tuition-website-live`
- **Image Optimization – Cache Reads:** `30,255 / 300,000` (10.1%)
- **Image Optimization – Cache Writes:** `41,390 / 100,000` (41.4%)
- **Source Images (Legacy):** `0 / 1,000`

### `tuition-website-live` Observability Breakdown (Last 12 Hours, Production)
- **Transformations (12h):** **`84`** (`~168/day` → `~5,040/month`, matching the 30-day `4,789` consumption!)
- **Image Cache Usage (12h):** `624` Write Units · `577` Read Units (`/_next/image`: `170` requests, `88.1%` cached, `7 MB` outgoing, `42.3 kB` avg response)
- **Format Split (12h):** `avif`: **`54`** (`64.3%`), `webp`: **`28`** (`33.3%`), `Source`: `2`
- **Top Widths (12h):** `1080px`: `17`, `640px`: `13`, **`1920px`: `11`**, **`3840px`: `11`**
- **Quality:** `75` (`84/84`)
- **Signed URLs or Cache-Busting Query Params:** **None** detected in `/_next/image` (0 signed Supabase URLs, 0 `?v=` / `?t=` cache-busters)

### Exact 16 Source Images Consuming All 84 Transformations (Last 12h)

| # | Category | Source Image | 12h Transforms | Source Size | Transformed Size | Bandwidth Saved |
|---|---|---|---:|---:|---:|---:|
| 1 | Course Cover (Online + Physical) | `course-images/Ebiddingcover.webp` | `11` | `143 kB` | `84 kB` | `-41.4%` |
| 2 | Course Cover (Online) | `course-images/ARPOSTER.webp` | `10` | `63 kB` | `43 kB` | `-32.0%` |
| 3 | Course Cover (Online) | `course-images/GIS Final COver.webp` | `9` | `103 kB` | — | — |
| 4 | Course Cover (Online) | `course-images/Diwali Construction Course Promotion.webp` | `9` | `89 kB` | — | — |
| 5 | Recording Cover | `course-images/Structure_REC.webp` | `8` | `145 kB` | `26–86 kB` | `-64.2%` |
| 6 | Recording Cover | `course-images/PropertyValuation_REC.webp` | `8` | `124 kB` | `38–69 kB` | `-58.9%` |
| 7 | Recording Cover | `course-images/Revit_REC.webp` | `7` | `161 kB` | `44 kB` | `-72.8%` |
| 8 | Recording Cover | `course-images/SW_REC.webp` | `6` | `156 kB` | `46 kB` | `-70.5%` |
| 9 | Recording Cover | `course-images/AV_REC.webp` | `3` | `163 kB` | `46 kB` | `-71.9%` |
| 10 | Recording Cover | `course-images/ArcGis_REC.webp` | `3` | `185 kB` | `51 kB` | `-72.3%` |
| 11 | Instructor Photo | `others/Sahil_Sir_Pic.webp` | `2` | `115 kB` | `115 kB` | `0.0%` |
| 12 | Recording Cover | `course-images/QGIS_REC.webp` | `2` | `141 kB` | `41 kB` | `-71.0%` |
| 13 | Recording Cover | `course-images/Estimation_REC.webp` | `2` | `176 kB` | `9–47 kB` | `-84.0%` |
| 14 | Recording Cover | `course-images/AutoCAD_REC.webp` | `2` | `159 kB` | `8–44 kB` | `-83.6%` |
| 15 | Site Logo | `/logo.png` (deployment-keyed `dpl_.../logo.png`) | `1` | `105 kB` | `9 kB` | `-91.7%` |
| 16 | User Google Avatar | `lh3.googleusercontent.com/...=s96-c` | `1` | `6 kB` | `722 B` | `-87.0%` |

---

## 2. Root Cause Analysis — Why 16 Images Burned 4,789 Transformations

1. **Daily Cache Expiration (`minimumCacheTTL: 86400` = 1 day):** Live `GET` probing confirmed Supabase Storage returns `Cache-Control: public, max-age=3600` (1h), so Vercel cached transformed outputs for only `86,400s` (24 hours). Every single day, all 16 images expired and re-transformed — up to **30×/month**.
2. **Dual Formats (`formats: ["image/avif", "image/webp"]`):** Generated separate AVIF (`54`) and WebP (`28`) variants for every source × width (~2× multiplier).
3. **Unrestricted 16-Width Default Ladder + `100vw` / `25vw` `sizes`:** No `deviceSizes`/`imageSizes` were configured (defaulting to 16 widths up to `3840px`). Course cards (~300–370px CSS) used `100vw` / `50vw` / `25vw`, causing 2x/3x Retina and 4K screens to trigger **`1920px` (`11`) and `3840px` (`11`)** transformations (26% of all transforms!).
4. **Unnecessary Optimization of Pre-Compressed Static Logo & Per-User Google Avatars:** `Navbar.tsx` routed `/logo.png` (`105 kB`, re-transforming on every deployment) instead of existing `public/logo.webp` (`16.2 kB`), and routed unique per-user `lh3.googleusercontent.com` avatars (`6 kB`, already served by Google CDN) through `/_next/image`.

---

## 3. Category-by-Category Trade-Off Evaluation (Why Selective > Global `unoptimized`)

| Category | Strategy Chosen | Why (Bandwidth, Supabase Egress & Core Web Vitals) |
|---|---|---|
| **Course & Recording Thumbnails (14 Supabase WebPs)** | **Keep selectively optimized** (`31d TTL`, `webp` only, capped `384w`/`640w`, `quality={75}`) | Vercel shrinks 124–185 kB source WebPs by **32%–84%** (down to 26–51 kB). Globally disabling optimization would inflate `/recording` page transfer from `~400 kB` to `~1.55 MB` (+3.5× mobile payload, worse LCP) and increase **Supabase Free Storage Egress (5 GB/mo cap)** because Supabase serves `max-age=3600`. |
| **Physical Course Hero Banner** | **Keep selectively optimized** (`31d TTL`, `webp` only, `640w`/`1080w`, `priority`) | Protects LCP on `/offline-class/[courseCode]` while blocking `1920px`/`3840px` waste. |
| **Instructor Photos (`Sahil_Sir_Pic.webp`)** | **Keep selectively optimized** with unified `sizes="96px"` (`128w` variant) | Both 36px `ClassCard` and 96px detail page share **1 single `128w` cached variant** (~5–10 kB instead of downloading 115 kB raw on mobile) at cost of ~1 transformation/month. |
| **Navbar Brand Logo** | **Pre-compressed `/logo.webp` (`16.2 kB`) + `unoptimized`** | Zero transformations even across redeployments; `public/logo.webp` already cached with `s-maxage=604800`; `public/logo.png` preserved untouched for emails, PDFs, OG images & receipts. |
| **Signed-In User Google Avatars (`lh3.googleusercontent.com`)** | **`unoptimized` + removed from `remotePatterns`** | Already tiny 6 kB thumbnails on Google CDN. Zero Vercel transformations, zero Vercel bandwidth, zero Supabase egress, and blocks unbounded per-user quota scaling + external `/_next/image` abuse. |
| **Certificates (`SearchPortal.tsx`, `/certificate/[code]/image`, `/download`)** | **Preserved untouched (`unoptimized` + private proxy)** | Zero transformations; preserves private Storage security, URLs, verification & SEO. |
| **Campus Gallery, About, Stories, VAT Bills (`<img>`)** | **Preserved untouched** | Already direct static/WebP `<img>` tags — zero Vercel transformations. |

---

## 4. Implemented Changes (`perf/vercel-image-optimization`)

| File | Exact Reversible Change |
|---|---|
| `next.config.ts` | Set `minimumCacheTTL: 2678400` (31 days), `formats: ["image/webp"]`, `deviceSizes: [640, 1080]`, `imageSizes: [128, 384]`, `qualities: [75]`; restricted `remotePatterns` strictly to `zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/**` (removed unused `placehold.co` and `lh3.googleusercontent.com`); added `stamp.webp` to long-lived static `Cache-Control`. |
| `components/Navbar.tsx` | Switched `LOGO_URL` from `"/logo.png"` → `"/logo.webp"` with `unoptimized`; added `unoptimized` on signed-in user avatar `<Image>`. |
| `app/HomeClient.tsx` | Standardized all 3 course card grids (Physical, Live Online, Recorded) to `quality={75}` and `sizes="(max-width: 639px) 384px, 320px"`. |
| `app/onlinecourse/OnlineCourseClient.tsx` | Updated card `<Image>` to `quality={75}` and `sizes="(max-width: 639px) 384px, 320px"`. |
| `app/recording/RecordingClient.tsx` | Updated card `<Image>` to `quality={75}` and `sizes="(max-width: 639px) 384px, 320px"` (kept `priority={idx === 0}`). |
| `components/offline-classes/ClassCard.tsx` | Updated card `<Image>` to `quality={75}` + `sizes="(max-width: 639px) 384px, 320px"`, and instructor avatar to `quality={75}` + `sizes="96px"` (shares single `128w` variant with detail page). |
| `app/offline-class/[courseCode]/page.tsx` | Updated hero `<Image>` to `quality={75}` + `sizes="(max-width: 1024px) 640px, 768px"` (kept `priority`) and instructor photo to `quality={75}` + `sizes="96px"`. |
| `app/order/page.tsx` | Removed unused `import Image from "next/image"`. |
| `tests/vercel-image-optimization.test.mjs` | Added 4 regression tests guarding every `next.config.ts`, `Navbar`, card `sizes`, and certificate invariant. |

---

## 5. Before / After Projected Monthly Quota Consumption

| Metric | BEFORE (Measured Live) | AFTER (Projected) | Reduction |
|---|---:|---:|---:|
| Cache TTL (`minimumCacheTTL`) | `86,400s` (1 day → ~30×/mo re-transforms) | **`2,678,400s` (31 days → 1×/mo)** | **~30× fewer expirations** |
| Formats per source × width | `2` (`avif` + `webp`) | **`1` (`webp` only)** | **-50% format multiplier** |
| Allowed responsive widths | `16` (`16px`–`3840px`; `1920`/`3840` active) | **`4` (`128, 384, 640, 1080`; cards use `384`/`640` only)** | **-75% width ladder** |
| Logo & per-user Google avatars | Transformed on every deploy / unique user | **`0` transformations (`unoptimized`)** | **-100%** |
| **Projected Monthly Transformations** | **`~4,789 – 5,040 / 5,000` (95.8%–100%+)** | **`~40 – 120 / 5,000` (`0.8% – 2.4%`)** *(including minor regional cache fills & new course launches)* | **`~97.5% – 99%` reduction** |
| Mobile Card Payload & Core Web Vitals | `42.3 kB` avg `/_next/image` response | **Maintained (`~30–55 kB` WebP cards; `/logo.webp` `16 kB` instant static hit; faster LCP)** | Preserved / improved |
| Supabase Storage Egress | Cached by Vercel for 1 day (30 origin fetches/mo/variant) | **Cached by Vercel for 31 days (1 origin fetch/mo/variant)** | **~95% lower Storage egress for thumbnails** |

---

## 6. Local Verification Results

- **TypeScript (`npx tsc --noEmit`):** **PASS (`0` errors)**
- **Unit & Regression Suite (`node --test tests/*.test.mjs`):** **PASS (`75 / 75` passed, `0` failures)** — includes all 4 new image optimization regression tests + all 71 prior stabilization/Round 3/security tests
- **Production Build (`npm run build`):** **PASS (`exit 0`, all 86 routes compiled & statically generated cleanly)**
- **Database Migrations Required:** **None (`0`)**

---

## 7. Deployment Safety Checklist & Rollback Plan

1. **Pre-deploy:** Confirm `origin/main` is still `413f220` (no newer commits overwritten).
2. **Deploy:** Fast-forward merge `perf/vercel-image-optimization` into `main` and deploy to Vercel Production.
3. **Post-deploy live checks:**
   - Verify `/` Navbar renders `/logo.webp` directly (not `/_next/image`) and signed-in Google avatar renders directly from `lh3.googleusercontent.com`.
   - Verify `/`, `/onlinecourse`, `/recording`, `/offline-class`, and `/offline-class/[courseCode]` load crisp thumbnails with `/_next/image?...&w=384|640|1080&q=75` (zero `w=1920`, zero `w=3840`, zero `400`/`500` errors).
   - Verify `/certificate` and `/certificate/[code]/image` remain 100% unchanged.
   - Monitor Vercel Observability → Image Optimization at **T+12h** and **T+24h** to confirm 12h transformations drop sharply from `84` toward `< 15` (and near `0` once the 31-day cache warms).
4. **Instant Rollback:** Re-alias Vercel Production to `dpl_CZSo4gY5wWyJT1wB3TgcSAjVFBZn` (`413f220`) — zero DB rollback needed.

---

## 8. Final GO / NO-GO Recommendation

**RECOMMENDATION: GO (URGENT — RECOMMENDED FOR IMMEDIATE OWNER APPROVAL)**

Live Vercel Image Transformations are already at **`4,789 / 5,000` (95.8%)** with only `211` transformations remaining before hitting the Hobby monthly limit (at the current `~168/day` burn rate, the free quota will be exhausted in **~30 hours**). This purely front-end/config optimization is 100% reversible, requires **zero** database migrations, costs **Rs. 0**, preserves all image compression/LCP/security/certificate guarantees, passes `tsc` + `75/75` tests + full production build, and is projected to cut recurring monthly transformations by **>97%** (from `~4,800+/mo` to `< 120/mo`).
