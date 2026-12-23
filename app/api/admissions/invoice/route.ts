import { activityRecord } from "@/lib/activity-record-server";
import { NextRequest, NextResponse } from "next/server";
import { hasAdmissionsSession } from "@/lib/admissions-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import { fail, headers, uuid } from "@/lib/admissions-request";

// Reception-authorized read-only activity record lookup. Never grants Registrar permissions.
export async function GET(req: NextRequest) {
  if (!hasAdmissionsSession(req))
    return fail(401, "Admissions session required.");
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin)
    return fail(403, "Invalid origin");

  const q = req.nextUrl.searchParams;
  const target = q.get("id");
  const admission = q.get("booking");
  const kind = q.get("desk");

  if (
    q.size !== 3 ||
    !uuid(target) ||
    !uuid(admission) ||
    (kind !== "online" && kind !== "physical")
  ) {
    return fail(400, "Open the activity record from its admission record.");
  }

  try {
    const { data, error } = await registryDatabase().rpc("desk_invoice", {
      target,
      admission,
      kind,
    });
    if (error?.code === "22023") {
      return fail(
        409,
        "Conflicting activity record links. Contact Registrar to reconcile this booking."
      );
    }
    if (error) return fail(503, "Activity Record lookup failed. Refresh and try again.");
    if (!data) {
      return fail(
        404,
        "No active activity record matches this admission record."
      );
    }
    return NextResponse.json(await activityRecord(data, kind, admission), { headers });
  } catch {
    return fail(503, "Activity Record service unavailable. Try again later.");
  }
}
