import { NextRequest, NextResponse } from "next/server";
import { commandAccess } from "@/lib/command-auth";
import { fail, headers, jsonObject, uuid } from "@/lib/admissions-request";
import { registryDatabase } from "@/lib/certificate-registry";
import { emitAdmissionMilestoneEmail } from "@/lib/email/automations";

export async function POST(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  if (req.headers.get("origin") !== req.nextUrl.origin) return fail(403, "Invalid origin");
  const input = await jsonObject(req);
  if (!input) return fail(400, "Invalid request");
  const { id, state, version } = input;
  if (!uuid(id) || !["pending", "confirmed"].includes(state) ||
      !Number.isSafeInteger(version) || version < 0) return fail(400, "Invalid order change");
  const { data, error } = await registryDatabase().rpc("change_order_operation_040", {
    p_id: id, p_state: state, p_version: version,
  });
  if (error) return fail(503, "Could not confirm the order change. Reload before retrying.");
  if (data == null) return fail(409, "Order changed or unavailable. Reload to see its latest status.");
  if (state === "confirmed") {
    await emitAdmissionMilestoneEmail(id);
  }
  return NextResponse.json({ state, version: data }, { headers });
}
