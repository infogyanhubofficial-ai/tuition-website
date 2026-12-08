import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { commandAccess } from "@/lib/command-auth";

/* ---------- Middleware ---------- */

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1) /gh-command/*  -> Basic Auth (2 logins allowed) + session cookie
  if (pathname.startsWith("/gh-command/") || pathname === "/gh-command" || pathname === "/api/certificate" || pathname === "/certificate/bulk-upload") {
    return commandAccess(request);
  }

  // 2) /dashboard/* and /admin/*  -> Supabase session (unchanged)
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          supabaseResponse = NextResponse.next({ request });

          cookiesToSet.forEach(({ name, value, options }) => {
            supabaseResponse.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  return supabaseResponse;
}

export const config = {
  matcher: ["/dashboard/:path*", "/admin/:path*", "/gh-command/:path*", "/api/certificate", "/certificate/bulk-upload"],
};