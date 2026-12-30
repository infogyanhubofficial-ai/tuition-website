#!/usr/bin/env node
/**
 * GyanHub Daily Production Health & Quota Monitor (Phase 3)
 * Low-overhead read-only check for GitHub Actions daily schedule.
 * - Exits 0 when healthy or warnings-only (zero daily success email spam)
 * - Exits 1 on any Critical threshold breach (triggers GitHub Actions failure notification)
 */

const BASE = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.gyanhub.com.np").replace(/\/+$/, "");
const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const NETLIFY_TOKEN = process.env.NETLIFY_AUTH_TOKEN || "";
const NETLIFY_SITE_ID = process.env.NETLIFY_SITE_ID || "0b4c0524-5d48-40a9-91e9-58eecb04b91f";
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || "";
const GITHUB_REPO = process.env.GITHUB_REPOSITORY || "infogyanhubofficial-ai/tuition-website";

const PUBLIC_PATHS = [
  "/",
  "/onlinecourse",
  "/onlinecourse/ESTI",
  "/offline-class",
  "/stories",
  "/syllabus/1",
  "/api/online_courses",
];

const STORAGE_BUCKETS = [
  "certificates",
  "others",
  "syllabi",
  "course-images",
  "order-proofs",
  "email-inbox-attachments",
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

async function listBucketBytes(bucket, prefix = "") {
  let bytes = 0;
  let files = 0;
  let offset = 0;
  const limit = 1000;
  while (true) {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/list/${bucket}`, {
      method: "POST",
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prefix, limit, offset, sortBy: { column: "name", order: "asc" } }),
    });
    if (!res.ok) break;
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    for (const item of batch) {
      if (item.id === null && item.name) {
        const sub = await listBucketBytes(bucket, prefix ? `${prefix}/${item.name}` : item.name);
        bytes += sub.bytes;
        files += sub.files;
      } else {
        bytes += Number(item.metadata?.size || 0);
        files += 1;
      }
    }
    if (batch.length < limit) break;
    offset += limit;
  }
  return { bytes, files };
}

async function run() {
  const warnings = [];
  const criticals = [];
  const report = {
    timestamp: new Date().toISOString(),
    base: BASE,
    uptime: [],
    securityGuards: {},
    supabase: {},
    emailQuota: {},
    backupStatus: {},
    netlify: {},
    warnings,
    criticals,
  };

  // 1. Website Availability (retry once to distinguish single failure vs repeated failure)
  for (const p of PUBLIC_PATHS) {
    let r = await timedGet(`${BASE}${p}`);
    let retried = false;
    if (r.status !== 200) {
      retried = true;
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const r2 = await timedGet(`${BASE}${p}`);
      if (r2.status !== 200) {
        criticals.push(`Website availability repeated failure on ${p}: HTTP ${r.status} -> ${r2.status}`);
      } else {
        warnings.push(`Website availability transient failure on ${p}: HTTP ${r.status} -> recovered 200`);
      }
      r = r2;
    }
    report.uptime.push({ ...r, retried });
  }

  // 2. Security Guards (fail-closed)
  const [unauthOrders, unauthDash, legacyEmail] = await Promise.all([
    timedGet(`${BASE}/gh-command/data/orders_v2?limit=1`),
    timedGet(`${BASE}/dashboard`),
    timedGet(`${BASE}/api/send-email`, { method: "POST" }),
  ]);
  report.securityGuards = {
    unauthOrdersStatus: unauthOrders.status,
    unauthDashboardStatus: unauthDash.status,
    legacyEmailStatus: legacyEmail.status,
  };
  if (unauthOrders.status !== 401) criticals.push(`Security: /gh-command/data/orders_v2 returned ${unauthOrders.status}`);
  if (unauthDash.status !== 307 && unauthDash.status !== 302) criticals.push(`Security: /dashboard returned ${unauthDash.status}`);
  if (legacyEmail.status !== 410) criticals.push(`Security: /api/send-email returned ${legacyEmail.status}`);

  // 3. Supabase Object Storage (>90% warn, >95% crit) + Email Quotas (>75% warn, >90% crit)
  if (SUPABASE_URL && SERVICE_KEY) {
    let totalBytes = 0;
    const bucketMB = {};
    for (const b of STORAGE_BUCKETS) {
      const stats = await listBucketBytes(b);
      totalBytes += stats.bytes;
      bucketMB[b] = +(stats.bytes / 1048576).toFixed(2);
    }
    const totalMB = +(totalBytes / 1048576).toFixed(2);
    const pct = +((totalMB / 1000) * 100).toFixed(1);
    report.supabase.objectStorage = { totalMB, limitMB: 1000, pct, bucketsMB: bucketMB };
    if (pct > 95) criticals.push(`Supabase Object Storage CRITICAL: ${pct}% (${totalMB} / 1000 MB)`);
    else if (pct > 90) warnings.push(`Supabase Object Storage WARNING: ${pct}% (${totalMB} / 1000 MB)`);

    // Email queue & daily provider quota (Resend 100/day, Brevo 300/day)
    const todayIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const [qRes, sentRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/email_jobs?select=status,scheduled_at&status=in.(queued,failed,dead_letter)`, {
        headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
      }),
      fetch(`${SUPABASE_URL}/rest/v1/email_jobs?select=provider,status,created_at&created_at=gte.${encodeURIComponent(todayIso)}`, {
        headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
      }),
    ]);

    if (qRes.ok) {
      const jobs = await qRes.json();
      const now = Date.now();
      const stuckQueued = jobs.filter(
        (j) => j.status === "queued" && j.scheduled_at && now - new Date(j.scheduled_at).getTime() > 15 * 60 * 1000
      ).length;
      const deadLetter = jobs.filter((j) => j.status === "dead_letter").length;
      report.supabase.emailQueue = { stuckQueued, deadLetter };
      if (stuckQueued > 5) criticals.push(`Email queue has ${stuckQueued} jobs stuck >15m`);
    }

    if (sentRes.ok) {
      const recent = await sentRes.json();
      const resend24h = recent.filter((j) => j.provider === "resend" && ["sent", "delivered"].includes(j.status)).length;
      const brevo24h = recent.filter((j) => j.provider === "brevo" && ["sent", "delivered"].includes(j.status)).length;
      const resendPct = +(resend24h).toFixed(1); // out of 100/day
      const brevoPct = +((brevo24h / 300) * 100).toFixed(1);
      report.emailQuota = { resend24h, resendLimit: 100, resendPct, brevo24h, brevoLimit: 300, brevoPct };
      if (resendPct > 90) criticals.push(`Resend daily quota CRITICAL: ${resendPct}% (${resend24h}/100)`);
      else if (resendPct > 75) warnings.push(`Resend daily quota WARNING: ${resendPct}% (${resend24h}/100)`);
      if (brevoPct > 90) criticals.push(`Brevo daily quota CRITICAL: ${brevoPct}% (${brevo24h}/300)`);
      else if (brevoPct > 75) warnings.push(`Brevo daily quota WARNING: ${brevoPct}% (${brevo24h}/300)`);
    }
  }

  // 4. Backup Status via GitHub Actions API (delayed >36h = warn, failed/missing = crit)
  if (GITHUB_TOKEN) {
    const bRes = await fetch(
      `https://api.github.com/repos/${GITHUB_REPO}/actions/workflows/daily-backup.yml/runs?per_page=3`,
      {
        headers: {
          Authorization: `Bearer ${GITHUB_TOKEN}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "gyanhub-health-monitor",
        },
      }
    );
    if (bRes.ok) {
      const bJson = await bRes.json();
      const latest = (bJson.workflow_runs || [])[0];
      if (!latest) {
        warnings.push("Backup workflow has no recorded runs yet");
      } else {
        const ageHours = +((Date.now() - Date.parse(latest.created_at)) / 3600000).toFixed(1);
        report.backupStatus = {
          latestRunId: latest.id,
          status: latest.status,
          conclusion: latest.conclusion,
          ageHours,
        };
        if (latest.status === "completed" && latest.conclusion !== "success") {
          criticals.push(`Backup workflow FAILED (run ${latest.id}, conclusion=${latest.conclusion})`);
        } else if (ageHours > 36) {
          warnings.push(`Backup workflow delayed (${ageHours}h since last run)`);
        }
      }
    }
  }

  // 5. Netlify Site & Deploy Freeze Status
  if (NETLIFY_TOKEN) {
    const sRes = await fetch(`https://api.netlify.com/api/v1/sites/${NETLIFY_SITE_ID}`, {
      headers: { Authorization: `Bearer ${NETLIFY_TOKEN}` },
    });
    if (sRes.ok) {
      const site = await sRes.json();
      report.netlify = {
        state: site.state,
        stop_builds: site.build_settings?.stop_builds,
        skip_prs: site.build_settings?.skip_prs,
        published_deploy: site.published_deploy?.id,
        published_sha: site.published_deploy?.commit_ref?.slice(0, 7),
      };
      if (site.state !== "current") {
        criticals.push(`Netlify site state is ${site.state}`);
      }
    }
  }

  console.log(JSON.stringify(report, null, 2));
  if (warnings.length > 0) console.warn("WARNINGS:", warnings);
  if (criticals.length > 0) {
    console.error("CRITICAL ALERTS:", criticals);
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("Monitor failed:", err.message || err);
  process.exit(1);
});
