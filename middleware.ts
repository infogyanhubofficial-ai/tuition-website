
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

    // A rewrite to a static page can replace the 503 and no-store headers.
    // Serve a standalone response so no application scripts run during cutover.
    return new NextResponse(
      request.method === "HEAD" ? null : `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>GyanHub | Under Maintenance</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f9fafb;color:#111827;font:1rem/1.6 system-ui,sans-serif}
main{margin:1rem;max-width:28rem;padding:2rem;text-align:center;background:white;border-radius:1rem;border-top:4px solid #2563eb;box-shadow:0 12px 32px #0f172a12}
h1{line-height:1.2;letter-spacing:-.03em}p{color:#475569}a,strong{color:#1d4ed8}
</style></head><body><main><strong>GyanHub</strong><h1>We're upgrading things.</h1>
<p>Scheduled maintenance is in progress. Please try again in a few minutes.</p>
<p>Need assistance? Call 9763695665 or email
<a href="mailto:admin@gyanhub.com.np">admin@gyanhub.com.np</a>.</p>
</main></body></html>`,
      {
        status: 503,
        headers: {
          ...headers,
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        },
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
    "/gh-command/email",
    "/gh-command/email-management",
    "/gh-command/orders",
    "/gh-command/review",
    "/gh-command/tax",
  ]);

  if (
    pathname.startsWith("/gh-command/") ||
    pathname === "/gh-command" ||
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

    redirectResponse.headers.set("Cache-Control", "private, no-store");

    // Preserve Supabase session cookie changes
    supabaseResponse.cookies.getAll().forEach(
      (cookie) => {
        redirectResponse.cookies.set(cookie);
      }
    );

    return redirectResponse;
  }

  supabaseResponse.headers.set("Cache-Control", "private, no-store");
  return supabaseResponse;
}

/* ---------- Middleware Configuration ---------- */

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.png|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|txt|xml|woff2?)$).*)",
  ],
};
