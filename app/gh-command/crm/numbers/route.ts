import { NextRequest, NextResponse } from "next/server";
import { commandAccess } from "@/lib/command-auth";
import { fail, headers, jsonObject, isText } from "@/lib/admissions-request";
import { registryDatabase } from "@/lib/certificate-registry";
import { classify, createdWindow, normalizePhone, statuses } from "@/lib/crm-numbers";

const validId = (id: unknown) => typeof id === "number" && Number.isSafeInteger(id) && id > 0 && id <= 2147483647;
const ok = (value: object) => NextResponse.json(value, { headers });

export async function POST(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  if (req.headers.get("origin") !== req.nextUrl.origin) return fail(403, "Invalid origin");
  const input = await jsonObject(req);
  if (!input) return fail(400, "Invalid request");
  const db = registryDatabase();
  const { action, course, phones } = input;
  if (action === "count" || action === "export") {
    const { courses, states, period, start, end, after } = input;
    if (!Array.isArray(courses) || courses.length > 500 || !courses.every(validId) ||
      !Array.isArray(states) || !states.length || states.length > 7 ||
      !states.every(s => typeof s === "string" && Object.hasOwn(statuses, s)) ||
      typeof period !== "string" || !Number.isSafeInteger(after) || after < 0)
      return fail(400, "Check your filters.");
    let window;
    try { window = createdWindow(period, start, end); }
    catch { return fail(400, "Choose a valid date range."); }
    const countOnly = action === "count";
    let query = db.from("crm_leads").select("id,phone_number",
      countOnly ? { head: true, count: "exact" } : {})
      .is("deleted_at", null).in("lead_status", states);
    if (courses.length) {
      const ids = courses.join(",");
      query = query.or(`course_id.in.(${ids}),interested_course_ids.ov.{${ids}}`);
    }
    if (window) query = query.gte("created_at", window.from).lt("created_at", window.until);
    if (!countOnly) query = query.gt("id", after).order("id").limit(500);
    const { data, error, count } = await query;
    if (error) return fail(503, "Export query failed. Please retry.");
    if (countOnly) return ok({ count });
    return ok({ phones: data?.map(row => row.phone_number), after: data?.at(-1)?.id ?? null });
  }

  if (!["preview", "insert"].includes(action) || !validId(course) ||
      !Array.isArray(phones) || !phones.length || phones.length > 80 || !phones.every(n => isText(n, 64)))
    return fail(400, "Check the course and numbers.");
  const syllabus = await db.from("syllabi_v2").select("id").eq("id", course).maybeSingle();
  if (syllabus.error || !syllabus.data) return fail(400, "Course unavailable.");
  const rows = classify(phones);
  const ready = rows.filter(r => r.status === "ready");
  if (!ready.length) return ok({ rows });
  const variants = ready.flatMap(({phone}) => [phone, "+977" + phone, "977" + phone, "00977" + phone]);
  const existing = await db.from("crm_leads").select("phone_number,deleted_at")
    .eq("course_id", course).in("phone_number", variants);
  if (existing.error) return fail(503, "Unable to check existing numbers.");
  for (const row of ready) {
    const match = existing.data.find(e => normalizePhone(e.phone_number) === row.phone);
    if (match) {
      row.status = "existing";
      row.reason = match.deleted_at ? "Archived record left unchanged" : "Already in this course";
    }
  }
  const fresh = ready.filter(r => r.status === "ready");
  if (action === "insert" && fresh.length) {
    // INSERT ... ON CONFLICT DO NOTHING. No update privilege or reactivation path here.
    const inserted = await db.from("crm_leads")
      .upsert(fresh.map(row => ({ phone_number: row.phone, course_id: course })),
        { onConflict: "phone_number,course_id", ignoreDuplicates: true, defaultToNull: false })
      .select("phone_number");
    const added = new Set(inserted.data?.map(r => r.phone_number));
    for (const row of fresh) {
      if (inserted.error) {
        row.status = "failed";
        row.reason = "Database did not confirm the batch. Preview again before retrying.";
      } else if (added.has(row.phone)) row.status = "added";
      else {
        row.status = "existing";
        row.reason = "Conflict at insertion";
      }
    }
  }
  return ok({ rows });
}
