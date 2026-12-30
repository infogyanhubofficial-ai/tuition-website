import { NextRequest, NextResponse } from "next/server";
import { hasAdmissionsSession } from "@/lib/admissions-auth";
import {
  DEFAULT_CRM_LEAD_LIMIT,
  getCrmDefaultCutoff,
} from "@/lib/admissions-crm-cutoff";
import { fail, headers } from "@/lib/admissions-request";
import { registryDatabase } from "@/lib/certificate-registry";
import { fetchWithDeadline, ROUTE_DEADLINES_MS } from "@/lib/supabase-resilience";

const ALLOWED_STATUSES = new Set([
  "new",
  "old",
  "contacted",
  "follow_up",
  "interested",
  "not_interested",
  "enrolled",
]);
const ALLOWED_PRIORITIES = new Set(["high", "normal", "low"]);
const ALLOWED_MODES = new Set(["online", "physical"]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function parseIntList(raw: string | null): number[] {
  if (!raw) return [];
  if (!/^\d{1,10}(,\d{1,10}){0,99}$/.test(raw)) return [];
  return Array.from(new Set(raw.split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0)));
}

async function headCount(
  supabaseUrl: string,
  key: string,
  baseParams: URLSearchParams,
  extra: Record<string, string>,
): Promise<number> {
  const params = new URLSearchParams(baseParams);
  for (const [k, v] of Object.entries(extra)) {
    params.append(k, v);
  }
  const orClauses = params.getAll("or");
  if (orClauses.length > 1) {
    params.delete("or");
    params.set("and", `(${orClauses.map((o) => `or${o}`).join(",")})`);
  }
  const url = new URL("/rest/v1/crm_leads", supabaseUrl);
  url.search = params.toString().replace(/\+/g, "%20");
  const res = await fetchWithDeadline(
    url,
    {
      method: "HEAD",
      cache: "no-store",
      redirect: "error",
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        Accept: "application/json",
        Prefer: "count=exact",
      },
    },
    ROUTE_DEADLINES_MS.PROXY_READ,
  );
  if (!res.ok) throw new Error("Stats fallback failed");
  const range = res.headers.get("content-range") ?? "";
  const totalStr = range.split("/")[1];
  return totalStr && /^\d+$/.test(totalStr) ? Number(totalStr) : 0;
}

export async function GET(req: NextRequest) {
  if (!hasAdmissionsSession(req)) {
    return fail(401, "Admissions session required");
  }
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) {
    return fail(403, "Invalid origin");
  }

  const sp = req.nextUrl.searchParams;
  const startToday = sp.get("startToday") ?? "";
  const todayStr = sp.get("todayStr") ?? "";
  if (!ISO_RE.test(startToday) || !DATE_RE.test(todayStr)) {
    return fail(400, "Invalid date bounds");
  }

  const courseIds = parseIntList(sp.get("courseIds"));
  const searchCourseIds = parseIntList(sp.get("searchCourseIds"));
  const priority = sp.get("priority") ?? "all";
  const mode = sp.get("mode") ?? "all";
  const status = sp.get("status") ?? "all";
  const showPaid = sp.get("showPaid") === "1";
  const showAll = sp.get("showAll") === "1";
  const rawSearch = (sp.get("search") ?? "").replace(/[(),*\\\x00-\x1f]/g, " ").trim().slice(0, 100);

  if (priority !== "all" && !ALLOWED_PRIORITIES.has(priority)) return fail(400, "Invalid priority");
  if (mode !== "all" && !ALLOWED_MODES.has(mode)) return fail(400, "Invalid mode");
  if (status !== "all" && !ALLOWED_STATUSES.has(status)) return fail(400, "Invalid status");

  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !supabaseUrl) return fail(503, "Unavailable");

  try {
    // Primary path: single-pass PostgreSQL RPC (Migration 052) — replaces 12 exact-count queries with 1.
    const db = registryDatabase();
    const { data, error } = await db.rpc("crm_desk_stats_052", {
      p_start_today: startToday,
      p_today: todayStr,
      p_course_ids: courseIds.length ? courseIds : null,
      p_priority: priority === "all" ? null : priority,
      p_mode: mode === "all" ? null : mode,
      p_status: status === "all" ? null : status,
      p_show_paid: showPaid,
      p_search: rawSearch || null,
      p_search_course_ids: searchCourseIds.length ? searchCourseIds : null,
      p_limit_window: !showAll && !rawSearch ? DEFAULT_CRM_LEAD_LIMIT : null,
    });

    if (!error && data && typeof data === "object") {
      return NextResponse.json(data, { headers });
    }

    // Safe zero-downtime fallback before Migration 052 is applied:
    // Reuses ONE cached cutoff query across all 6 counts in a single serverless invocation.
    const base = new URLSearchParams();
    base.set("select", "id");
    base.set("deleted_at", "is.null");
    if (courseIds.length > 0) {
      const idList = courseIds.join(",");
      base.append("or", `(course_id.in.(${idList}),interested_course_ids.ov.{${idList}})`);
    }
    if (priority !== "all") base.set("priority", `eq.${priority}`);
    if (mode !== "all") base.set("learning_mode", `eq.${mode}`);
    if (status !== "all") base.set("lead_status", `eq.${status}`);
    if (!showPaid) base.append("or", "(payment_status.neq.paid,payment_status.is.null)");
    if (rawSearch) {
      const courseClause = searchCourseIds.length > 0 ? `,course_id.in.(${searchCourseIds.join(",")})` : "";
      base.append("or", `(name.ilike.*${rawSearch}*,phone_number.ilike.*${rawSearch}*${courseClause})`);
    } else if (!showAll) {
      const cutoff = await getCrmDefaultCutoff(supabaseUrl, key, !showPaid);
      if (cutoff) {
        base.append(
          "or",
          `(effective_import_at.gt.${cutoff.effective_import_at},and(effective_import_at.eq.${cutoff.effective_import_at},id.gte.${cutoff.id}))`,
        );
      }
    }

    const [newLeads, contactedToday, followupsToday, overdue, enrolledToday, highPriority] =
      await Promise.all([
        headCount(supabaseUrl, key, base, { lead_status: "eq.new" }),
        headCount(supabaseUrl, key, base, { last_contacted_at: `gte.${startToday}` }),
        headCount(supabaseUrl, key, base, { follow_up_date: `eq.${todayStr}` }),
        headCount(supabaseUrl, key, base, { follow_up_date: `lt.${todayStr}` }),
        headCount(supabaseUrl, key, base, { lead_status: "eq.enrolled", updated_at: `gte.${startToday}` }),
        headCount(supabaseUrl, key, base, { priority: "eq.high" }),
      ]);

    return NextResponse.json(
      { newLeads, contactedToday, followupsToday, overdue, enrolledToday, highPriority },
      { headers },
    );
  } catch {
    return fail(503, "CRM stats unavailable");
  }
}
