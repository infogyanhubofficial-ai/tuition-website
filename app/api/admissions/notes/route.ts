import { NextRequest, NextResponse } from "next/server";
import { hasAdmissionsSession } from "@/lib/admissions-auth";
import { fail, headers, isText, jsonObject, uuid } from "@/lib/admissions-request";
import { registryDatabase } from "@/lib/certificate-registry";
import { isStaleStateConflict } from "@/lib/supabase-resilience";

/**
 * Scoped, append-only admission notes endpoint for Priya Mam's portal.
 *
 * Security & data separation:
 * - Authorized strictly via Priya Mam's admissions session (never grants admin rights).
 * - Appends notes with explicit attribution ("Notes added by Priya Mam").
 * - Idempotent via request_id so retries/double-clicks never create duplicate notes.
 * - NEVER alters admission status, order/payment status, commissions, or accounting.
 */
export async function POST(req: NextRequest) {
  if (!hasAdmissionsSession(req)) return fail(401, "Admissions session required");
  if (req.headers.get("origin") !== req.nextUrl.origin) return fail(403, "Invalid origin");
  if (req.nextUrl.search) return fail(400, "Invalid request");

  const input = await jsonObject(req, 8192);
  if (
    !input ||
    !["online", "physical"].includes(input.kind) ||
    !uuid(input.admission) ||
    !(input.target === null || input.target === undefined || uuid(input.target)) ||
    !uuid(input.request_id) ||
    !isText(input.note, 1500) ||
    !input.note.trim()
  ) {
    return fail(400, "Enter a valid note (1 to 1,500 characters).");
  }

  try {
    const { data, error } = await registryDatabase().rpc("append_priya_admission_note", {
      p_kind: input.kind,
      p_admission: input.admission,
      p_target: input.target ?? null,
      p_note: input.note,
      p_request_id: input.request_id,
    });

    if (isStaleStateConflict(error)) {
      return fail(409, "Admission changed. Refresh and try again.");
    }
    if (error?.code === "23505") {
      return fail(409, "Duplicate note submission detected. Refresh to verify.");
    }
    if (error?.code === "P0002") {
      return fail(404, error.message || "Admission unavailable.");
    }
    if (error?.code === "22023") {
      return fail(400, error.message || "Invalid note content.");
    }
    if (error || typeof data !== "string") {
      return fail(503, "Unable to save note right now. Please try again.");
    }

    return NextResponse.json({ ok: true, notes: data }, { headers });
  } catch {
    return fail(503, "Admission notes service unavailable.");
  }
}
