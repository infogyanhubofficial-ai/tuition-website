import { NextRequest, NextResponse } from "next/server";
import { commandAccess } from "@/lib/command-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import {
  fail,
  headers,
  jsonObject,
  uuid,
} from "@/lib/admissions-request";

function validMoney(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 99999999.99 &&
    Number(value.toFixed(2)) === value
  );
}

function validText(
  value: unknown,
  max: number,
  required = true
): value is string {
  return (
    typeof value === "string" &&
    !value.includes("\0") &&
    value.length <= max &&
    (!required || value.trim().length > 0)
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
    Object.keys(input).length !== 11 ||
    !uuid(input.target) ||
    typeof input.reviewed_at !== "string" ||
    !Number.isFinite(Date.parse(input.reviewed_at)) ||
    typeof input.approve !== "boolean"
  ) {
    return fail(400, "Invalid change resolution");
  }

  if (input.approve) {
    if (
      !validMoney(input.fee) ||
      !validMoney(input.received) ||
      input.received > input.fee ||
      !validText(input.learner, 254) ||
      !validText(input.address, 254, false) ||
      !validText(input.phone, 40) ||
      !validText(input.new_order_name, 254) ||
      !(input.online_batch === null || uuid(input.online_batch)) ||
      !(
        input.physical_batch === null ||
        (
          typeof input.physical_batch === "number" &&
          Number.isInteger(input.physical_batch) &&
          input.physical_batch >= 1 &&
          input.physical_batch <= 2147483647
        )
      )
    ) {
      return fail(400, "Invalid approval details");
    }
  } else {
    if (
      input.fee !== null ||
      input.received !== null ||
      input.learner !== null ||
      input.address !== null ||
      input.phone !== null ||
      input.online_batch !== null ||
      input.physical_batch !== null ||
      input.new_order_name !== null
    ) {
      return fail(400, "Decline cannot modify order details");
    }
  }

  const stamp = new Date().toLocaleString("en-GB", {
    timeZone: "Asia/Kathmandu",
    hour12: false,
  });

  const resolution =
    `[${input.approve ? "Approved" : "Declined"} by Admin · ${stamp}]`;

  try {
    const { data, error } = await registryDatabase().rpc(
      "resolve_desk_change",
      {
        target: input.target,
        reviewed_at: input.reviewed_at,
        approve: input.approve,
        fee: input.fee,
        received: input.received,
        learner: input.learner,
        address: input.address,
        phone: input.phone,
        online_batch: input.online_batch,
        physical_batch: input.physical_batch,
        new_order_name: input.new_order_name,
        resolution,
      }
    );

    if (error || data !== true) {
      return fail(
        409,
        "Request changed or requires payment review. Refresh first."
      );
    }

    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return fail(503, "Change resolution unavailable");
  }
}