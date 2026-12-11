
import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  const headers = {
    "Cache-Control": "private, no-store",
  };

  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json(
      { error: "Invalid request origin" },
      { status: 403, headers }
    );
  }

  const response = NextResponse.json(
    { ok: true },
    { headers }
  );

  response.cookies.set("gh_cmd_session", "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });

  return response;
}
