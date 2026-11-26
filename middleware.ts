import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/* ---------- Basic Auth for /gh-command ---------- */

function safeEqual(a: string, b: string): boolean {
  // constant-time-ish comparison (Edge runtime has no timingSafeEqual)
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function isGhCommandAuthorized(request: NextRequest): boolean {
  const expectedUser = process.env.GH_COMMAND_USER;
  const expectedPass = process.env.GH_COMMAND_PASS;
  if (!expectedUser || !expectedPass) return false; // fail closed if env missing

  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Basic ")) return false;

  try {
    const decoded = atob(auth.slice(6));
    const i = decoded.indexOf(":");
    if (i === -1) return false;
    const user = decoded.slice(0, i);
    const pass = decoded.slice(i + 1);
    return safeEqual(user, expectedUser) && safeEqual(pass, expectedPass);
  } catch {
    return false;
  }
}

/* ---------- Middleware ---------- */

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1) /gh-command/*  -> HTTP Basic Auth (pages and API routes)
  if (pathname === "/gh-command" || pathname.startsWith("/gh-command/")) {
    if (isGhCommandAuthorized(request)) {
      return NextResponse.next();
    }
    return new NextResponse("Authentication required", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="GH Command"' },
    });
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
  matcher: ["/dashboard/:path*", "/admin/:path*", "/gh-command/:path*"],
};