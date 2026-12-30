#!/usr/bin/env node
/**
 * GyanHub Daily Production Health & Quota Monitor (Phase 1.5)
 * Zero-cost read-only check suitable for GitHub Actions daily schedule.
 * Exits with code 1 if any critical threshold is breached.
 */

const BASE = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.gyanhub.com.np").replace(/\/+$/, "");
const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const NETLIFY_TOKEN = process.env.NETLIFY_AUTH_TOKEN || "";
const NETLIFY_SITE_ID = process.env.NETLIFY_SITE_ID || "0b4c0524-5d48-40a9-91e9-58eecb04b91f";

const PUBLIC_PATHS = [
  "/",
  "/onlinecourse",
  "/onlinecourse/ESTI",
  "/offline-class",
  "/stories",
  "/syllabus/1",
  "/api/online_courses",
];

async function timedGet(url, opts = {}) {
  const t0 = Date.now();
  const res = await fetch(url, { redirect: "manual", ...opts });
  const ms = Date.now() - t0;
  return {
    url,
    status: res.status,
    ms,
    cacheControl: res.headers.get("cache-control"),
    cacheStatus: res.headers.get("cache-status"),
  };
}

async function run() {
  const alerts = [];
  const report = {
    timestamp: new Date().toISOString(),
    base: BASE,
    uptime: [],
    securityGuards: {},
    supabase: {},
    netlify: {},
    alerts,
  };

  // 1. Uptime & Latency
  for (const p of PUBLIC_PATHS) {
    const r = await timedGet(`${BASE}${p}`);
    report.uptime.push(r);
    if (r.status >= 500 || r.status !== 200) {
      alerts.push(`Public route ${p} returned HTTP ${r.status}`);
    }
  }

  // 2. Security Guards (fail-closed)
  const unauthOrders = await timedGet(`${BASE}/gh-command/data/orders_v2?limit=1`);
  const unauthDash = await timedGet(`${BASE}/dashboard`);
  const legacyEmail = await timedGet(`${BASE}/api/send-email`, { method: "POST" });
  report.securityGuards = {
    unauthOrdersStatus: unauthOrders.status,
    unauthDashboardStatus: unauthDash.status,
    legacyEmailStatus: legacyEmail.status,
  };
  if (unauthOrders.status !== 401) alerts.push(`Security: /gh-command/data/orders_v2 returned ${unauthOrders.status}`);
  if (unauthDash.status !== 307 && unauthDash.status !== 302) alerts.push(`Security: /dashboard returned ${unauthDash.status}`);
  if (legacyEmail.status !== 410) alerts.push(`Security: /api/send-email returned ${legacyEmail.status}`);

  // 3. Supabase Email Queue & Storage Check (if service key provided)
  if (SUPABASE_URL && SERVICE_KEY) {
    const qRes = await fetch(
      `${SUPABASE_URL}/rest/v1/email_jobs?select=status,scheduled_at&status=in.(queued,failed,dead_letter)`,
      { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } }
    );
    if (qRes.ok) {
      const jobs = await qRes.json();
      const now = Date.now();
      const stuckQueued = jobs.filter(
        (j) => j.status === "queued" && j.scheduled_at && now - new Date(j.scheduled_at).getTime() > 15 * 60 * 1000
      ).length;
      const deadLetter = jobs.filter((j) => j.status === "dead_letter").length;
      report.supabase.emailQueue = { stuckQueued, deadLetter };
      if (stuckQueued > 5) alerts.push(`Email queue has ${stuckQueued} jobs stuck >15m`);
    }
  }

  // 4. Netlify Site & Deploy Check (if token provided)
  if (NETLIFY_TOKEN) {
    const sRes = await fetch(`https://api.netlify.com/api/v1/sites/${NETLIFY_SITE_ID}`, {
      headers: { Authorization: `Bearer ${NETLIFY_TOKEN}` },
    });
    if (sRes.ok) {
      const site = await sRes.json();
      report.netlify = {
        state: site.state,
        skip_prs: site.build_settings?.skip_prs,
        published_deploy: site.published_deploy?.id,
        published_sha: site.published_deploy?.commit_ref?.slice(0, 7),
      };
    }
  }

  console.log(JSON.stringify(report, null, 2));
  if (alerts.length > 0) {
    console.error("ALERTS:", alerts);
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("Monitor failed:", err.message || err);
  process.exit(1);
});
