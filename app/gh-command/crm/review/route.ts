import { NextRequest, NextResponse } from "next/server";
import { commandAccess } from "@/lib/command-auth";
import { fail, headers, jsonObject } from "@/lib/admissions-request";
import { registryDatabase } from "@/lib/certificate-registry";

export async function POST(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  if (req.headers.get("origin") !== req.nextUrl.origin) return fail(403, "Invalid origin");
  const input = await jsonObject(req);
  if (!input) return fail(400, "Invalid request");
  const { tab, page, status, priority, course } = input;
  const db = registryDatabase();
  if (tab === "duplicates_count") {
    const { data, error } = await db.rpc("crm_duplicates_040", { p_page: 0 });
    if (error) return fail(503, "Duplicate review count unavailable");
    const count = Array.isArray((data as { ids?: unknown[] } | null)?.ids)
      ? (data as { ids: unknown[] }).ids.length
      : 0;
    return NextResponse.json({ count }, { headers });
  }
  if (!Number.isInteger(page) || page < 0 || page > 100000) return fail(400, "Invalid page");
  if (tab === "duplicates") {
    const { data, error } = await db.rpc("crm_duplicates_040", { p_page: page });
    if (error) return fail(503, "Duplicate review unavailable");
    return NextResponse.json(data, { headers });
  }
  if (tab !== "moderation" || typeof status !== "string" || status.length > 32 ||
    typeof priority !== "string" || priority.length > 16 ||
    (course !== null && (!Number.isInteger(course) || course < 1 || course > 2147483647)))
    return fail(400, "Invalid moderation filters");
  const { data, error } = await db.rpc("crm_moderation_040", {
    p_page: page, p_status: status, p_priority: priority, p_course: course,
  });
  if (error) return fail(503, "Moderation unavailable");
  return NextResponse.json(data, { headers });
}
