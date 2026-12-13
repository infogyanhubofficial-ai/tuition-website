import { NextRequest, NextResponse } from "next/server";
import { commandAccess } from "@/lib/command-auth";
import { registryDatabase } from "@/lib/certificate-registry";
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
    typeof input.new_notes !== "string" ||
    input.new_notes.length > 20000 ||
    input.new_notes.includes("\0")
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

  try {
    const { data, error } = await registryDatabase().rpc(
      "save_desk_booking_notes",
      {
        kind: input.kind,
        admission: input.admission,
        target: input.target,
        reviewed_at: input.reviewed_at,
        previous_notes: input.previous_notes,
        new_notes: input.new_notes,
      }
    );

    if (error || data !== true) {
      return fail(409, "Notes changed. Refresh and review first.");
    }

    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return fail(503, "Notes service unavailable");
  }
}