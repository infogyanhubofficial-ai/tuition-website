import { NextRequest, NextResponse } from "next/server";
import { clearAdmissionsSession } from "@/lib/admissions-auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin) {
    return NextResponse.json(
      { error: "Invalid origin" },
      {
        status: 403,
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  }

  return clearAdmissionsSession();
}