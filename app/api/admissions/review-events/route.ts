import { NextRequest, NextResponse } from "next/server";
import { hasAdmissionsSession } from "@/lib/admissions-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import { fail, headers } from "@/lib/admissions-request";

export async function GET(req: NextRequest) {
  if (!hasAdmissionsSession(req))
    return fail(401, "Admissions session required.");

  try {
    const { data, error } = await registryDatabase()
      .from("desk_review_events")
      .select("id, invoice, activity, submitted_at, changes, resolution")
      .order("id", { ascending: true })
      .limit(2000);

    if (error) return fail(503, "Review status unavailable. Try refreshing.");
    return NextResponse.json({ events: data ?? [] }, { headers });
  } catch {
    return fail(503, "Review status unavailable.");
  }
}
