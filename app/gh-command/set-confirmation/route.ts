import { NextRequest, NextResponse } from "next/server";
import { commandAccess } from "@/lib/command-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import {
  fail,
  headers,
  jsonObject,
  uuid,
} from "@/lib/admissions-request";
import { emitAdmissionMilestoneEmail } from "@/lib/email/automations";
import { isStaleStateConflict } from "@/lib/supabase-resilience";

export async function POST(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;

  if (req.headers.get("origin") !== req.nextUrl.origin)
    return fail(403, "Invalid origin");

  const input = await jsonObject(req, 1024);

  if (!input || Object.keys(input).length !== 6)
    return fail(400, "Invalid confirmation request");

  const {
    kind,
    admission,
    target,
    reviewed_at,
    expected_confirmed,
    desired_confirmed,
  } = input;

  if (
    !["online", "physical"].includes(kind) ||
    !uuid(admission) ||
    !uuid(target) ||
    typeof reviewed_at !== "string" ||
    !Number.isFinite(Date.parse(reviewed_at)) ||
    typeof expected_confirmed !== "boolean" ||
    typeof desired_confirmed !== "boolean" ||
    expected_confirmed === desired_confirmed
  )
    return fail(400, "Invalid confirmation details");

  try {
    const { data, error } = await registryDatabase().rpc(
      "set_desk_confirmation",
      {
        kind,
        admission,
        target,
        reviewed_at,
        expected_confirmed,
        desired_confirmed,
      }
    );

    if (error?.code === "P3201") return fail(409, "Resolve the open request in Moderation first.");
    if (isStaleStateConflict(error))
      return fail(
        409,
        "Confirmation or order changed since you loaded this view. Refresh and review before trying again."
      );
    if (error || data !== true)
      return fail(
        409,
        "Confirmation blocked. Refresh and review the booking."
      );

    if (desired_confirmed === true) {
      await emitAdmissionMilestoneEmail(target);
    }

    return NextResponse.json(
      { ok: true },
      { headers }
    );
  } catch {
    return fail(503, "Confirmation service unavailable");
  }
}