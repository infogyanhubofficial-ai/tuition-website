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
import { isConcurrencyOrDeadlockError } from "@/lib/supabase-resilience";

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

  const input = await jsonObject(req, 8192);

  if (
    !input ||
    Object.keys(input).length !== 16 ||
    !uuid(input.target) ||
    !input.expected_booking || !uuid(input.expected_booking.id) ||
    !validMoney(input.expected_paid) || !validMoney(input.expected_pending) ||
    !["keep", "confirm", "unconfirm"].includes(input.confirmation_action) ||
    !["verify", "retain", "reject", "correct"].includes(input.payment_decision) ||
    typeof input.reviewed_at !== "string" ||
    !Number.isFinite(Date.parse(input.reviewed_at)) ||
    typeof input.approve !== "boolean"
  ) {
    return fail(400, "Invalid change resolution");
  }

  if (input.approve) {
    if (
      !validMoney(input.fee) ||
      (input.payment_decision === "correct"
        ? !validMoney(input.received) || input.received > input.fee
        : input.received !== null) ||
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
      return fail(400, "Check the student, batch and activity record fields. Only a correction accepts a verified total within the fee.");
    }
  } else {
    if (
      input.confirmation_action !== "keep" ||
      input.fee !== null ||
      (input.payment_decision === "correct" ? !validMoney(input.received) : input.received !== null) ||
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

  try {
    const { data, error } = await registryDatabase().rpc(
      "moderate_desk_admission",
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
        expected_booking: input.expected_booking,
        expected_paid: input.expected_paid,
        expected_pending: input.expected_pending,
        payment_decision: input.payment_decision,
        confirmation_action: input.confirmation_action,
      }
    );

    // Only expose controlled validation messages from the moderation function.
    if (error?.code === "23505")
      return fail(409, "Another booking matches this student and batch. Check for duplicates.");
    if (isConcurrencyOrDeadlockError(error))
      return fail(409, "The booking, activity record or request changed. Refresh and review again.");
    if (error?.code === "22023" || error?.code === "P0002")
      return fail(400, error.message);
    if (error || data !== true)
      return fail(503, "Could not save this review. Refresh the queue before retrying.");

    if (input.approve) {
      await emitAdmissionMilestoneEmail(input.target);
    }
    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return fail(503, "Change resolution unavailable");
  }
}
