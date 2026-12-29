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

  const input = await jsonObject(req, 4096);

  if (
    !input ||
    Object.keys(input).length !== 10 ||
    !uuid(input.target) ||
    typeof input.reviewed_at !== "string" ||
    !Number.isFinite(Date.parse(input.reviewed_at)) ||
    !validMoney(input.fee) ||
    !validMoney(input.received) ||
    input.received > input.fee ||
    typeof input.learner !== "string" ||
    input.learner.trim().length < 1 ||
    input.learner.length > 254 ||
    typeof input.address !== "string" ||
    input.address.length > 254 ||
    typeof input.phone !== "string" ||
    input.phone.trim().length < 1 ||
    input.phone.length > 40 ||
    !(input.online_batch === null || uuid(input.online_batch)) ||
    !(
      input.physical_batch === null ||
      (
        typeof input.physical_batch === "number" &&
        Number.isInteger(input.physical_batch) &&
        input.physical_batch >= 1 &&
        input.physical_batch <= 2147483647
      )
    ) ||
    typeof input.confirm_admission !== "boolean"
  ) {
    return fail(400, "Invalid booking correction");
  }

  try {
    const { data, error } = await registryDatabase().rpc(
      "edit_desk_order_details",
      {
        target: input.target,
        reviewed_at: input.reviewed_at,
        fee: input.fee,
        received: input.received,
        learner: input.learner,
        address: input.address,
        phone: input.phone,
        online_batch: input.online_batch,
        physical_batch: input.physical_batch,
        confirm_admission: input.confirm_admission,
      }
    );

    if (error?.code === "P3201") return fail(409, "Resolve the open request in Moderation first.");
    if (isStaleStateConflict(error)) {
      return fail(
        409,
        "Booking or order changed since you opened it. Refresh and review before saving again."
      );
    }
    if (error || data !== true) {
      return fail(
        409,
        "Booking changed, is unavailable, or requires payment review. Refresh first."
      );
    }

    await emitAdmissionMilestoneEmail(input.target);
    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return fail(503, "Booking correction unavailable");
  }
}