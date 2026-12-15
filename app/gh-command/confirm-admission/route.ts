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
    const { data, error } = await registryDatabase().rpc(
      "confirm_desk_admission",
      {
        target: input.target,
        reviewed_at: input.reviewed_at,
      }
    );

    if (error?.code === "P3201") return fail(409, "Resolve the open request in Moderation first.");
    if (error || data !== true)
      return fail(409, "Refresh and review this admission.");

    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return fail(503, "Admission confirmation unavailable");
  }
}