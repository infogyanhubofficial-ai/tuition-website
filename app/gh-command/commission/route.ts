import { NextRequest, NextResponse } from "next/server";
import { commandAccess } from "@/lib/command-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import { fail, headers, jsonObject, uuid } from "@/lib/admissions-request";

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
  if (error?.code === "40001" || error?.code === "40P01")
    return fail(409, "Selection changed or already paid. Refresh before settling.");
  if (error?.code === "22023") return fail(400, error.message);
  if (error || !data) return fail(503, "Check paid history before retrying.");
  return NextResponse.json(data, { headers });
}
