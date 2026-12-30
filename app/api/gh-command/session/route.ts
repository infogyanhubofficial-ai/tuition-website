
import { NextRequest, NextResponse } from "next/server";
import { commandAccess } from "@/lib/command-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const headers = {
    "Cache-Control": "private, no-store",
  };

  const access = await commandAccess(
    new NextRequest(request.url, {
      headers: {
        cookie: request.headers.get("cookie") ?? "",
      },
    }),
    false,
    { bypassRevocationCache: true }
  );

  return NextResponse.json(
    { authenticated: access.ok },
    {
      status: access.ok ? 200 : access.status,
      headers,
    }
  );
}
