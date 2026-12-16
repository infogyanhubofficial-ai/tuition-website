import { NextRequest, NextResponse } from "next/server";
import { hasAdmissionsSession } from "@/lib/admissions-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import { fail, headers } from "@/lib/admissions-request";

export async function GET(req: NextRequest) {
  if (!hasAdmissionsSession(req))
    return fail(401, "Admissions session required.");
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin)
    return fail(403, "Invalid origin");

  try {
    const { data, error } = await registryDatabase()
      .from("desk_review_events")
      .select("id, invoice, activity, submitted_at, changes, resolution")
      .order("id", { ascending: false })
      .limit(2000);

    if (error) return fail(503, "Review status unavailable. Try refreshing.");
    return NextResponse.json({ events: (data ?? []).reverse() }, { headers });
  } catch {
    return fail(503, "Review status unavailable.");
  }
}
