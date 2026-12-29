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

function validMoney(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 99999999.99 &&
    Math.abs(value * 100 - Math.round(value * 100)) < 0.00001
  );
}

export async function POST(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;

  if (req.headers.get("origin") !== req.nextUrl.origin) {
    return fail(403, "Invalid origin");
  }

  const input = await jsonObject(req, 512);

  if (
    !input ||
    Object.keys(input).length !== 4 ||
    !uuid(input.target) ||
    typeof input.reviewed_at !== "string" ||
    !Number.isFinite(Date.parse(input.reviewed_at)) ||
    !validMoney(input.fee) ||
    !validMoney(input.received) ||
    input.received > input.fee
  ) {
    return fail(400, "Invalid financial correction");
  }

  try {
    const { data, error } = await registryDatabase().rpc(
      "edit_desk_order",
      {
        target: input.target,
        reviewed_at: input.reviewed_at,
        fee: input.fee,
        received: input.received,
      }
    );

    if (error?.code === "P3201") return fail(409, "Resolve the open request in Moderation first.");
    if (isStaleStateConflict(error)) {
      return fail(
        409,
        "Order changed since you opened it. Refresh and review before saving again."
      );
    }
    if (error || data !== true) {
      return fail(
        409,
        "Order changed or requires payment review. Refresh first."
      );
    }

    await emitAdmissionMilestoneEmail(input.target);
    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return fail(503, "Financial correction unavailable");
  }
}