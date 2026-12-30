
import { NextRequest, NextResponse } from "next/server";
import { revokeCommandSession } from "@/lib/command-auth";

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

  // Server-side revocation prevents replay of logged-out cookies before TTL expiry (M-01)
  await revokeCommandSession(request);

  const response = NextResponse.json(
    { ok: true },
    { headers }
  );

  for (const cookieName of ["gh_cmd_session", "gh_cmd_actor"]) {
    response.cookies.set(cookieName, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      expires: new Date(0),
    });
  }

  return response;
}
