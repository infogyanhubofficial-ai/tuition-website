import { NextRequest, NextResponse } from "next/server";
import { splitDeskNotes } from "@/lib/desk-notes";
import { commandAccess } from "@/lib/command-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import { isStaleStateConflict } from "@/lib/supabase-resilience";
import {
  fail,
  headers,
  jsonObject,
  uuid,
} from "@/lib/admissions-request";

export async function POST(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;

  if (req.headers.get("origin") !== req.nextUrl.origin) {
    return fail(403, "Invalid origin");
  }

  const input = await jsonObject(req, 262144);

  if (
    !input ||
    Object.keys(input).length !== 6 ||
    !["online", "physical"].includes(String(input.kind)) ||
    !uuid(input.admission) ||
    !(input.target === null || uuid(input.target)) ||
    typeof input.previous_notes !== "string" ||
    input.previous_notes.length > 20000 ||
    input.previous_notes.includes("\0") ||
    typeof input.ordinary_notes !== "string" ||
    input.ordinary_notes.length > 20000 ||
    input.ordinary_notes.includes("\0")
  ) {
    return fail(400, "Invalid booking notes");
  }

  if (
    input.target === null
      ? input.reviewed_at !== null
      : typeof input.reviewed_at !== "string" ||
        !Number.isFinite(Date.parse(input.reviewed_at))
  ) {
    return fail(400, "Invalid notes version");
  }

  // Build the protected portion from the exact snapshot validated under lock by SQL.
  const { history } = splitDeskNotes(input.previous_notes);
  if (splitDeskNotes(input.ordinary_notes).history.length)
    return fail(400, "System activity cannot be added or changed here.");
  const merged = [...history, input.ordinary_notes.trim()].filter(Boolean).join("\n");
  if (merged.length > 20000) return fail(400, "Shorten the notes. History and notes together exceed 20,000 characters.");

  try {
    const { data, error } = await registryDatabase().rpc(
      "save_desk_booking_notes",
      {
        kind: input.kind,
        admission: input.admission,
        target: input.target,
        reviewed_at: input.reviewed_at,
        previous_notes: input.previous_notes,
        new_notes: merged,
      }
    );

    if (error || data !== true) {
      if (isStaleStateConflict(error)) return fail(409, "Booking or activity record changed. Refresh before saving your draft.");
      if (error?.code === "P0002") return fail(409, "Active booking or linked activity record unavailable. Refresh and check the link.");
      if (error?.code === "22023") return fail(400, "Keep system activity unchanged and edit only ordinary notes.");
      return fail(503, "Notes service unavailable. Your draft has not been saved.");
    }

    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return fail(503, "Notes service unavailable");
  }
}
