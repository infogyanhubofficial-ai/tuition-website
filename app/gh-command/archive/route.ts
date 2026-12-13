import { NextRequest, NextResponse } from "next/server";
import { commandAccess } from "@/lib/command-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import { fail, headers, jsonObject, uuid } from "@/lib/admissions-request";

export async function POST(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  if (req.headers.get("origin") !== req.nextUrl.origin) return fail(403, "Invalid origin");
  const input = await jsonObject(req, 1024);
  if (!input || Object.keys(input).length !== 4) return fail(400, "Invalid archive request");
  const { kind, admission, target, reviewed_at } = input;
  if (!["online", "physical", "order"].includes(kind) ||
      (kind === "order" ? admission !== null : !uuid(admission)) || !uuid(target) ||
      typeof reviewed_at !== "string" || !Number.isFinite(Date.parse(reviewed_at)))
    return fail(400, "Invalid archive details");
  try {
    const { data, error } = await registryDatabase().rpc("archive_desk_record", { kind, admission, target, reviewed_at });
    if (error || data !== true) return fail(409, "Archive blocked. Refresh and review linked records and pending requests.");
    return NextResponse.json({ ok: true }, { headers });
  } catch { return fail(503, "Archive service unavailable"); }
}