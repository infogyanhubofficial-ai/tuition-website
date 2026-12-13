import { NextRequest, NextResponse } from "next/server";
import {
  verifyAdmissionsPin,
  createAdmissionsSession,
} from "@/lib/admissions-auth";
import { checkoutRateLimit } from "@/lib/checkout-rate-limit";
import { jsonObject } from "@/lib/admissions-request";

export const runtime = "nodejs";

const headers = {
  "Cache-Control": "private, no-store",
};

export async function POST(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin) {
    return NextResponse.json(
      { error: "Invalid origin" },
      { status: 403, headers }
    );
  }

  const limited = await checkoutRateLimit(req, "admissions_login");
  if (limited) return limited;

  try {
    const body = await jsonObject(req, 256);

    if (typeof body?.pin !== "string" || Object.keys(body).length !== 1 ||
        !verifyAdmissionsPin(body.pin)) {
      return NextResponse.json(
        { error: "Incorrect PIN" },
        { status: 401, headers }
      );
    }

    return createAdmissionsSession();
  } catch {
    return NextResponse.json(
      { error: "Authentication unavailable" },
      { status: 503, headers }
    );
  }
}
