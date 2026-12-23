import { activityRecord } from "@/lib/activity-record-server";
import { NextRequest, NextResponse } from "next/server";
import { commandAccess } from "@/lib/command-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import { fail, headers, uuid } from "@/lib/admissions-request";

// This read-only endpoint is intentionally separate from student/guest checkout.
export async function GET(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  const q = req.nextUrl.searchParams;
  const target = q.get("id"), admission = q.get("booking"), kind = q.get("desk");
  if (q.size !== 3 || !uuid(target) || !uuid(admission) || (kind !== "online" && kind !== "physical"))
    return fail(400, "Open the activity record from its booking.");
  try {
    const { data, error } = await registryDatabase().rpc("desk_invoice", { target, admission, kind });
    if (error?.code === "22023") return fail(409, "Conflicting activity record links. Reconcile this booking before printing.");
    if (error) return fail(503, "Activity Record lookup failed. Refresh and try again.");
    if (!data) return fail(404, "No active activity record matches this booking. Check archived records before using activity record recovery.");
    return NextResponse.json(await activityRecord(data, kind, admission), { headers });
  } catch {
    return fail(503, "Activity Record service unavailable. Try again later.");
  }
}
