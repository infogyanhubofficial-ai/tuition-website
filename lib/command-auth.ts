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
const ACTOR_COOKIE = "gh_cmd_actor";
const MAX_AGE = 60 * 60 * 8; // 8 hours

function findBasicAuthUser(request: NextRequest, creds: Credential[]): string | null {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Basic ")) return null;
  try {
    const bytes = Uint8Array.from(atob(auth.slice(6)), (c) => c.charCodeAt(0));
    const decoded = new TextDecoder().decode(bytes);
    const i = decoded.indexOf(":");
    if (i === -1) return null;
    const user = decoded.slice(0, i);
    const pass = decoded.slice(i + 1);
    let matched: string | null = null;
    for (const c of creds) {
      if (safeEqual(user, c.user) && safeEqual(pass, c.pass)) matched = c.user;
    }
    return matched;
  } catch {
    return null;
  }
}

export function commandActor(request: NextRequest): string {
  const fromCookie = request.cookies.get(ACTOR_COOKIE)?.value?.trim();
  if (fromCookie && /^[a-zA-Z0-9._@ -]{1,80}$/.test(fromCookie)) return fromCookie;
  const creds = getGhCredentials();
  const basic = findBasicAuthUser(request, creds);
  if (basic) return basic;
  return "Registrar";
}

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
  const parts = raw.split(".");
  if (parts.length !== 2) return false;

  const [exp, sig] = parts;
  const expiresAt = Number(exp);

  if (
    !/^\d{13}$/.test(exp) ||
    !/^[a-f0-9]{64}$/.test(sig) ||
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= Date.now() ||
    expiresAt > Date.now() + MAX_AGE * 1000
  ) {
    return false;
  }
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

export async function commandAccess(
  request: NextRequest,
  allowCredentials = false
) {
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

    if (allowCredentials && isBasicAuthOk(request, creds)) {
      const exp = String(Date.now() + MAX_AGE * 1000);
      const actor = findBasicAuthUser(request, creds) || "Registrar";
      const res = NextResponse.next();
      res.cookies.set(COOKIE, `${exp}.${await sign(exp, secret)}`, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: MAX_AGE,
      });
      res.cookies.set(ACTOR_COOKIE, actor, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: MAX_AGE,
      });
      return res;
    }

    return new NextResponse("Authentication required", {
      status: 401,
      headers: { "Cache-Control": "private, no-store" },
    });
}
