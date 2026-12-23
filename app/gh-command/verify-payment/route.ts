import { NextRequest, NextResponse } from "next/server";
import { commandAccess } from "@/lib/command-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import { fail, headers, jsonObject, uuid } from "@/lib/admissions-request";
import { emitAdmissionMilestoneEmail } from "@/lib/email/automations";

export async function POST(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  if (req.headers.get("origin") !== req.nextUrl.origin)
    return fail(403, "Invalid origin");
  const input = await jsonObject(req, 512);
  if (
    !input ||
    Object.keys(input).length !== 4 ||
    !["verify", "reject"].includes(input.decision) ||
    typeof input.reviewed_at !== "string" ||
    !Number.isFinite(Date.parse(input.reviewed_at)) ||
    !uuid(input.target) ||
    !Number.isFinite(input.expected) ||
    input.expected <= 0
  )
    return fail(400, "Invalid payment");
  try {
    const { data, error } = await registryDatabase().rpc(
      "verify_desk_payment",
      input,
    );
    if (error?.code === "P3201") return fail(409, "Resolve open activities in CRM Moderation first.");
    if (error || data !== true)
      return fail(409, "Refresh and review this payment.");
    if (input.decision === "verify") {
      await emitAdmissionMilestoneEmail(input.target);
    }
    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return fail(503, "Verification unavailable");
  }
}
