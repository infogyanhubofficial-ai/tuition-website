
import { NextRequest, NextResponse } from "next/server";
import { commandAccess } from "@/lib/command-auth";
import { checkoutRateLimit } from "@/lib/checkout-rate-limit";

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

  const limited = await checkoutRateLimit(
    request,
    "registrar_login"
  );

  if (limited) return limited;

  const credentials = request.headers.get("authorization");

  if (!credentials?.startsWith("Basic ")) {
    return NextResponse.json(
      { error: "Username and password required" },
      { status: 401, headers }
    );
  }

  const access = await commandAccess(
    new NextRequest(request.url, {
      headers: { authorization: credentials },
    }),
    true
  );

  if (!access.ok) {
    return NextResponse.json(
      { error: "Authentication failed" },
      { status: access.status, headers }
    );
  }

  const response = NextResponse.json(
    { ok: true },
    { headers }
  );

  access.cookies.getAll().forEach((cookie) => {
    response.cookies.set(cookie);
  });

  return response;
}
