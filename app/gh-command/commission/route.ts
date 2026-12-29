import { NextRequest, NextResponse } from "next/server";
import { commandAccess, commandActor } from "@/lib/command-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import { fail, headers, jsonObject, uuid } from "@/lib/admissions-request";
import { isConcurrencyOrDeadlockError } from "@/lib/supabase-resilience";

export async function GET(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  const { data, error } = await registryDatabase().rpc("desk_commission_summary", { registrar: true });
  return error ? fail(503, "Commission unavailable. Try refreshing.") : NextResponse.json(data, { headers });
}

export async function POST(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  if (req.headers.get("origin") !== req.nextUrl.origin) return fail(403, "Invalid origin");
  const input = await jsonObject(req, 1048576);
  if (!input || Object.keys(input).length !== 1 || !Array.isArray(input.selection) ||
      !input.selection.length || !input.selection.every((row: {id: string; version: string}) =>
        row && Object.keys(row).length === 2 && uuid(row.id) && typeof row.version === "string" &&
        Number.isFinite(Date.parse(row.version)))) return fail(400, "Select bookings from a refreshed list.");
  const { data, error } = await registryDatabase().rpc("settle_desk_commissions", { selection: input.selection });
  if (isConcurrencyOrDeadlockError(error))
    return fail(409, "Selection changed or already paid. Refresh before settling.");
  if (error?.code === "22023") return fail(400, error.message);
  if (error || !data) return fail(503, "Check paid history before retrying.");
  return NextResponse.json(data, { headers });
}

/**
 * Edit Priya Mam commission details or notes (works regardless of admission
 * confirmation status). Strictly scoped to public.desk_commissions — NEVER
 * touches enrollments_v2, orders_v2, payments, or accounting entries.
 */
export async function PATCH(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  if (req.headers.get("origin") !== req.nextUrl.origin) return fail(403, "Invalid origin");
  const input = await jsonObject(req, 16384);
  if (!input || !uuid(input.id)) {
    return fail(400, "Valid commission record ID is required.");
  }

  const clearNotes = input.clearNotes === true;
  let amount: number | null = null;
  if (input.amount !== undefined && input.amount !== null && input.amount !== "") {
    const parsed = Number(input.amount);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 1000000) {
      return fail(400, "Commission amount must be a whole number between 0 and 1,000,000.");
    }
    amount = parsed;
  }

  let eligibility: string | null = null;
  if (input.eligibility !== undefined && input.eligibility !== null && input.eligibility !== "") {
    const val = String(input.eligibility).trim().toLowerCase();
    if (!["pending", "approved", "declined"].includes(val)) {
      return fail(400, "Eligibility must be pending, approved, or declined.");
    }
    eligibility = val;
  }

  const paymentAction =
    input.paymentAction !== undefined && input.paymentAction !== null
      ? String(input.paymentAction).trim().toLowerCase()
      : "keep";
  if (!["keep", "mark_paid", "mark_unpaid"].includes(paymentAction)) {
    return fail(400, "Invalid payment status action.");
  }

  let status: string | null = null;
  if (input.status !== undefined && input.status !== null && input.status !== "") {
    const val = String(input.status).trim().toLowerCase();
    if (!["pending", "payable", "paid", "excluded"].includes(val)) {
      return fail(400, "Status must be pending, payable, paid, or excluded.");
    }
    status = val;
  }

  let notes: string | null = null;
  if (!clearNotes && input.notes !== undefined) {
    if (input.notes !== null && typeof input.notes !== "string") {
      return fail(400, "Commission notes must be text.");
    }
    if (typeof input.notes === "string" && input.notes.length > 4000) {
      return fail(400, "Commission notes cannot exceed 4,000 characters.");
    }
    notes = input.notes === null ? "" : input.notes;
  }

  const actor = commandActor(req);

  const { data, error } = await registryDatabase().rpc("admin_update_desk_commission", {
    p_admission: input.id,
    p_amount: amount,
    p_eligibility: eligibility,
    p_payment_action: paymentAction,
    p_notes: notes,
    p_clear_notes: clearNotes,
    p_actor: actor,
    p_status: status,
  });

  if (error?.code === "P0002") return fail(404, error.message);
  if (error?.code === "22023") return fail(400, error.message);
  if (error || !data) return fail(503, "Commission update unavailable. Refresh and try again.");
  return NextResponse.json(data, { headers });
}

/**
 * Soft-delete ONLY Priya Mam's commission record.
 * NEVER modifies or deletes student admissions, orders, payments, or accounting.
 */
export async function DELETE(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  if (req.headers.get("origin") !== req.nextUrl.origin) return fail(403, "Invalid origin");
  const input = await jsonObject(req, 4096);
  if (!input || !uuid(input.id)) {
    return fail(400, "Valid commission record ID is required.");
  }
  const reason = typeof input.reason === "string" ? input.reason.trim().slice(0, 500) : null;

  const { data, error } = await registryDatabase().rpc("admin_delete_desk_commission", {
    p_admission: input.id,
    p_reason: reason,
    p_actor: commandActor(req),
  });

  if (error?.code === "P0002") return fail(404, error.message);
  if (error?.code === "22023") return fail(400, error.message);
  if (error || !data) return fail(503, "Commission deletion unavailable. Refresh and try again.");
  return NextResponse.json(data, { headers });
}
