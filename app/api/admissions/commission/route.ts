import { NextRequest, NextResponse } from "next/server";
import { hasAdmissionsSession } from "@/lib/admissions-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import { fail, headers } from "@/lib/admissions-request";

export async function GET(req: NextRequest) {
  if (!hasAdmissionsSession(req)) return fail(401, "Admissions session required.");
  const { data, error } = await registryDatabase().rpc("desk_commission_summary", { registrar: false });
  return error ? fail(503, "Commission unavailable. Try refreshing.") : NextResponse.json(data, { headers });
}
