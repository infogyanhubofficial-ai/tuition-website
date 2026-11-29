import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/* ---------- Helpers ---------- */

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

type Credential = { user: string; pass: string };

function getGhCredentials(): Credential[] {
  const list: Credential[] = [];
  const pairs: [string | undefined, string | undefined][] = [
    [process.env.GH_COMMAND_USER, process.env.GH_COMMAND_PASS],
    [process.env.GH_COMMAND_USER_2, process.env.GH_COMMAND_PASS_2],
  ];
  for (const [u, p] of pairs) {
    const user = u?.trim();
    const pass = p?.trim();
    if (user && pass) list.push({ user, pass });
  }
  return list;
}

/* ---------- Basic Auth + signed session cookie for /gh-command ---------- */

const COOKIE = "gh_cmd_session";
const MAX_AGE = 60 * 60 * 8; // 8 hours

async function sign(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(value)
  );
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function hasValidCookie(
  request: NextRequest,
  secret: string
): Promise<boolean> {
  const raw = request.cookies.get(COOKIE)?.value;
  if (!raw) return false;
  const [exp, sig] = raw.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await sign(exp, secret));
}

function isBasicAuthOk(request: NextRequest, creds: Credential[]): boolean {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Basic ")) return false;
  try {
    const bytes = Uint8Array.from(atob(auth.slice(6)), (c) => c.charCodeAt(0));
    const decoded = new TextDecoder().decode(bytes);
    const i = decoded.indexOf(":");
    if (i === -1) return false;
    const user = decoded.slice(0, i);
    const pass = decoded.slice(i + 1);

    // Check every credential (no early exit) so timing stays similar
    let ok = false;
    for (const c of creds) {
      const userMatch = safeEqual(user, c.user);
      const passMatch = safeEqual(pass, c.pass);
      if (userMatch && passMatch) ok = true;
    }
    return ok;
  } catch {
    return false;
  }
}

/* ---------- Middleware ---------- */

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1) /gh-command/*  -> Basic Auth (2 logins allowed) + session cookie
  if (pathname === "/gh-command" || pathname.startsWith("/gh-command/")) {
    const creds = getGhCredentials();

    if (creds.length === 0) {
      // Env missing: show a clear error instead of an endless login pop-up
      return new NextResponse(
        "Server not configured: set GH_COMMAND_USER / GH_COMMAND_PASS",
        { status: 500 }
      );
    }

    // Cookie is signed with all credentials together,
    // so changing any password invalidates old sessions.
    const secret = creds.map((c) => `${c.user}:${c.pass}`).join("|");

    if (await hasValidCookie(request, secret)) {
      return NextResponse.next();
    }

    if (isBasicAuthOk(request, creds)) {
      const exp = String(Date.now() + MAX_AGE * 1000);
      const res = NextResponse.next();
      res.cookies.set(COOKIE, `${exp}.${await sign(exp, secret)}`, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/gh-command",
        maxAge: MAX_AGE,
      });
      return res;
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