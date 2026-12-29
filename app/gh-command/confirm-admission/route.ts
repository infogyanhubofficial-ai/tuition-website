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

  const input = await jsonObject(req, 512);

  if (
    !input ||
    Object.keys(input).length !== 2 ||
    !uuid(input.target) ||
    typeof input.reviewed_at !== "string" ||
    !Number.isFinite(Date.parse(input.reviewed_at))
  ) {
    return fail(400, "Invalid admission confirmation");
  }

  try {
    const db = registryDatabase();

    // Authoritative linked admission check before confirming
    const { data: orderRow, error: orderErr } = await db
      .from("orders_v2")
      .select("id, order_type, enrollment_id, leads_id, deleted")
      .eq("id", input.target)
      .maybeSingle();

    if (orderErr) return fail(503, "Admission confirmation unavailable");
    if (!orderRow || orderRow.deleted)
      return fail(404, "Active order not found.");

    const isOnline =
      ["enrollment", "Online Course"].includes(orderRow.order_type) &&
      Boolean(orderRow.enrollment_id) &&
      !orderRow.leads_id;
    const isPhysical =
      orderRow.order_type === "Physical Class" &&
      Boolean(orderRow.leads_id) &&
      !orderRow.enrollment_id;

    if (!isOnline && !isPhysical) {
      return fail(400, "Order is not linked to a single confirmable admission.");
    }

    const kind = isOnline ? "online" : "physical";
    const admission = isOnline ? orderRow.enrollment_id : orderRow.leads_id;

    const { data: parentRow, error: parentErr } = await db
      .from(isOnline ? "enrollments_v2" : "physical_leads")
      .select("id, is_confirmed, deleted")
      .eq("id", admission)
      .maybeSingle();

    if (parentErr) return fail(503, "Admission confirmation unavailable");
    if (!parentRow || parentRow.deleted)
      return fail(404, "Linked admission is unavailable.");
    if (parentRow.is_confirmed === true)
      return fail(409, "Admission is already confirmed.");

    // Atomic locked confirmation transition: expected_confirmed=false -> desired_confirmed=true
    // Also enforces require_closed_review (P3201) and optimistic concurrency (PT409 / legacy 40001).
    const { data, error } = await db.rpc("set_desk_confirmation", {
      kind,
      admission,
      target: input.target,
      reviewed_at: input.reviewed_at,
      expected_confirmed: false,
      desired_confirmed: true,
    });

    if (error?.code === "P3201")
      return fail(409, "Resolve the open request in Moderation first.");
    if (isStaleStateConflict(error))
      return fail(409, "Admission or order changed. Refresh and review again.");
    if (error || data !== true)
      return fail(409, "Refresh and review this admission.");

    await emitAdmissionMilestoneEmail(input.target);
    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return fail(503, "Admission confirmation unavailable");
  }
}
