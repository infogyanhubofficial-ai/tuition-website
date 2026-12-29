import { NextRequest, NextResponse } from "next/server";
import "server-only";
import { registryDatabase } from "@/lib/certificate-registry";
import { upsertContactWithSource } from "@/lib/email/contacts";
import { emitAdmissionMilestoneEmail } from "@/lib/email/automations";
import { isStaleStateConflict } from "@/lib/supabase-resilience";
import {
  fail,
  headers,
  isText,
  jsonObject,
  uuid,
} from "@/lib/admissions-request";

const money = (v: unknown) =>
  typeof v === "number" &&
  Number.isFinite(v) &&
  v >= 0 &&
  v <= 99999999.99 &&
  Number(v.toFixed(2)) === v;

export async function saveDeskEntry(req: NextRequest, registrar: boolean) {
  if (req.headers.get("origin") !== req.nextUrl.origin)
    return fail(403, "Invalid origin");
  const input = await jsonObject(req);
  if (
    !input ||
    !["online", "physical"].includes(input.kind) ||
    req.nextUrl.search
  )
    return fail(400, "Invalid admission");
  const append = req.method === "PATCH";

  if (append && !registrar && input.operation === "payment") {
    const { kind, admission, target, reviewed_at, request_id, amount } = input;
    if (Object.keys(input).length !== 7 || !uuid(admission) || !uuid(target) || !uuid(request_id) ||
        typeof reviewed_at !== "string" || !Number.isFinite(Date.parse(reviewed_at)) || !money(amount) || amount <= 0)
      return fail(400, "Enter a positive payment with up to two decimals.");
    try {
      const { data, error } = await registryDatabase().rpc("report_desk_payment", {
        kind, admission, target, reviewed_at, request_id, amount,
      });
      if (error?.code === "22023") return fail(400, error.message);
      if (error && (isStaleStateConflict(error) || ["23505", "P0002"].includes(error.code)))
        return fail(409, "Already reported or booking changed. Refresh and check pending payments.");
      if (!error && data === true) return NextResponse.json({ ok: true }, { headers });
    } catch { /* Never expose database internals. */ }
    return fail(503, "Report unavailable. Check pending payments before retrying.");
  }

  if (append && input.operation === "request") {
    const {
      kind, admission, target, reviewed_at,
      learner, address, phone, fee,
    } = input;

    if (
      registrar ||
      Object.keys(input).length !== 9 ||
      !uuid(admission) ||
      !uuid(target) ||
      typeof reviewed_at !== "string" ||
      !Number.isFinite(Date.parse(reviewed_at)) ||
      !isText(learner, 254) ||
      !learner.trim() ||
      !isText(address, 254) ||
      !isText(phone, 40) ||
      !phone.trim() ||
      !/^\+?[\d ().-]+$/.test(phone.trim()) ||
      !/^\d{7,15}$/.test(phone.replace(/\D/g, "")) ||
      (address.trim() !== "" &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address.trim())) ||
      !money(fee)
    ) {
      return fail(400, "Invalid update request.");
    }

    try {
      const { data, error } = await registryDatabase().rpc(
        "submit_desk_details",
        {
          kind, admission, target, reviewed_at,
          learner, address, phone, fee,
        }
      );

      if (error || data !== true) {
        if (isStaleStateConflict(error))
          return fail(409, "Order changed. Refresh and reopen the booking.");
        if (error?.code === "P0002")
          return fail(409, "Active booking or activity record unavailable. Contact Registrar.");
        if (error?.code === "22023") {
          if (error.message.startsWith("Notes full.")) return fail(400, error.message);
          const messages: Record<string, string> = {
            "Invalid audit text": "Use one line without quotes, pipes, arrows or long dashes.",
            "No requested changes": "Change at least one field before submitting.",
            "Duplicate order history requires review": "Multiple activity records found. Contact Registrar.",
            "Note history exceeds limit": "Note history is full. Contact Registrar.",
          };
          return fail(400, messages[error.message] ?? "Check the contact details and locked fee.");
        }
        return fail(503, "Update request could not be saved. Refresh before retrying.");
      }

      return NextResponse.json({ ok: true }, { headers });
    } catch {
      return fail(503, "Update request service unavailable.");
    }
  }
  if (append && !registrar) return fail(403, "Admission notes are read-only.");
  if (append) {
    if (
      Object.keys(input).length !== 4 ||
      !uuid(input.admission) ||
      !(input.target === null || uuid(input.target)) ||
      !isText(input.addition, 4000) ||
      !input.addition.trim()
    )
      return fail(400, "Invalid note");
  } else {
    const {
      request_id,
      kind,
      course,
      batch_id,
      batch_no,
      learner,
      phone,
      address,
      fee,
      reported,
      note,
    } = input;
    const online = kind === "online";
    if (
      Object.keys(input).length !== 11 ||
      !uuid(request_id) ||
      !isText(course, 36) ||
      !(online
        ? /^[1-9]\d{0,9}$/.test(course) && uuid(batch_id)
        : uuid(course) && batch_id === null) ||
      !Number.isSafeInteger(batch_no) ||
      batch_no < 1 ||
      batch_no > 2147483647 ||
      !isText(learner, 254) ||
      !learner.trim() ||
      !isText(phone, 40) ||
      !/^\+?[\d ().-]+$/.test(phone) ||
      !/^\d{7,15}$/.test(phone.replace(/\D/g, "")) ||
      (!registrar && note !== "") ||
      !isText(note, 2000)
    )
      return fail(400, "Check course, batch, name, phone and notes.");
    if (
      !isText(address, 254) ||
      (address.trim() !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address.trim()))
    )
      return fail(400, "Enter a valid email address.");
    if (!money(fee) || !money(reported) || reported > fee)
      return fail(
        400,
        "Check the fee and reported payment. Use up to two decimal places.",
      );
  }
  try {
    const { data, error } = await registryDatabase().rpc(
      append ? "append_desk_plain_note" : "create_desk_admission",
      append ? input : { ...input, registrar },
    );
    if (isStaleStateConflict(error))
      return fail(409, "Admission changed. Refresh and try again.");

    if (error?.code === "23505")
      return fail(
        409,
        "Admission already exists or submission changed. Refresh and review.",
      );
    if (error && ["22023", "22P02", "22003", "P0002"].includes(error.code))
      return fail(
        400,
        "Check the course, batch and admission details, then refresh.",
      );
    if (!error && (append ? typeof data === "string" : data === true)) {
      if (!append && typeof input.address === "string" && input.address.trim()) {
        try {
          await upsertContactWithSource({
            email: input.address,
            displayName: typeof input.learner === "string" ? input.learner : null,
            studentName: typeof input.learner === "string" ? input.learner : null,
            sourceType: input.kind === "physical" ? "physical_lead" : "enrollment",
            sourceRecordId: `desk:${Date.now()}:${input.address.trim().toLowerCase()}`,
            explicitMarketingConsent: false,
          });
          if (registrar) {
            const { data: recentOrder } = await registryDatabase()
              .from("orders_v2")
              .select("id")
              .ilike("email", input.address.trim())
              .eq("deleted", false)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            if (recentOrder?.id) {
              await emitAdmissionMilestoneEmail(recentOrder.id);
            }
          }
        } catch {
          // Never block admission creation
        }
      }
      return NextResponse.json(append ? { notes: data } : { ok: true }, {
        headers,
      });
    }
  } catch {
    // Never return database details.
  }
  return fail(503, "Admissions service unavailable");
}
