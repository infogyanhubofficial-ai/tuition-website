
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { commandAccess } from "@/lib/command-auth";

/* ---------- Middleware ---------- */

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const maintenanceMode =
    process.env.MAINTENANCE_MODE === "true";

  /* ---------- Maintenance Mode ---------- */

  if (maintenanceMode) {
    if (
      pathname === "/maintenance" &&
      ["GET", "HEAD"].includes(request.method)
    ) {
      return NextResponse.next();
    }

    const headers = {
      "Cache-Control": "no-store",
      "Retry-After": "300",
      "X-Robots-Tag": "noindex, nofollow",
    };

    // Block API requests and data modifications
    if (
      pathname === "/api" ||
      pathname.startsWith("/api/") ||
      !["GET", "HEAD"].includes(request.method)
    ) {
      return NextResponse.json(
        {
          error: "System is temporarily under maintenance.",
        },
        {
          status: 503,
          headers,
        }
      );
    }

    // Display maintenance page
    return NextResponse.rewrite(
      new URL("/maintenance", request.url),
      {
        status: 503,
        headers,
      }
    );
  }

  /* ---------- Admin Authentication ---------- */

  if (pathname === "/gh-command/login") {
    const access = await commandAccess(request);

    if (access.ok) {
      const response = NextResponse.redirect(
        new URL("/gh-command", request.url)
      );
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    }

    const response = NextResponse.next();
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  const commandPagePaths = new Set([
    "/gh-command",
    "/gh-command/batches",
    "/gh-command/bookings",
    "/gh-command/certificate",
    "/gh-command/certificate/bulk-upload",
    "/gh-command/crm",
    "/gh-command/orders",
    "/gh-command/review",
    "/gh-command/tax",
    "/priya-mam",
  ]);

  if (
    pathname.startsWith("/gh-command/") ||
    pathname === "/gh-command" ||
    pathname === "/priya-mam" ||
    pathname === "/api/certificate"
  ) {
    const access = await commandAccess(request);

    if (
      access.status === 401 &&
      commandPagePaths.has(pathname) &&
      ["GET", "HEAD"].includes(request.method)
    ) {
      const response = NextResponse.redirect(
        new URL("/gh-command/login", request.url)
      );

      response.headers.set(
        "Cache-Control",
        "private, no-store"
      );

      return response;
    }

    access.headers.set("Cache-Control", "private, no-store");
    return access;
  }


  /* ---------- Protected Student Pages ---------- */

  const isProtectedPage =
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/");

  // Public pages do not require authentication
  if (!isProtectedPage) {
    return NextResponse.next();
  }

  /* ---------- Supabase Session ---------- */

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

          supabaseResponse = NextResponse.next({
            request,
          });

          cookiesToSet.forEach(
            ({ name, value, options }) => {
              supabaseResponse.cookies.set(
                name,
                value,
                options
              );
            }
          );
        },
      },
    }
  );

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  /* ---------- Unauthenticated Users ---------- */

  if (error || !user) {
    const loginUrl = new URL("/login", request.url);

    loginUrl.searchParams.set(
      "next",
      pathname + search
    );

    const redirectResponse =
      NextResponse.redirect(loginUrl);

    // Preserve Supabase session cookie changes
    supabaseResponse.cookies.getAll().forEach(
      (cookie) => {
        redirectResponse.cookies.set(cookie);
      }
    );

    return redirectResponse;
  }

  return supabaseResponse;
}

/* ---------- Middleware Configuration ---------- */

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png).*)",
  ],
};
