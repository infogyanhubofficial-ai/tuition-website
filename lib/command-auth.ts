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
const REVOCATION_CACHE_TTL_MS = 10_000;

// In-memory revocation cache (token SHA-256 hex -> expiry ms) to avoid per-request DB overhead
const localRevokedTokens = new Map<string, number>();
let remoteCacheLoadedAt = 0;

export async function hashSessionToken(rawToken: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(rawToken)
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function getSupabaseRestConfig(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return { url, key };
}

async function isTokenRevoked(
  rawToken: string,
  bypassCache = false
): Promise<boolean> {
  const tokenHash = await hashSessionToken(rawToken);
  const now = Date.now();

  // Prune expired local entries opportunistically
  const localExp = localRevokedTokens.get(tokenHash);
  if (localExp && localExp > now) return true;

  const cfg = getSupabaseRestConfig();
  if (!cfg) return false;

  if (!bypassCache && now - remoteCacheLoadedAt < REVOCATION_CACHE_TTL_MS) {
    return false;
  }

  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/command_revoked_sessions?select=token_hash,expires_at&expires_at=gt.${encodeURIComponent(
        new Date(now).toISOString()
      )}&limit=100`,
      {
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
        cache: "no-store",
      }
    );
    if (res.ok) {
      const rows = (await res.json()) as Array<{
        token_hash: string;
        expires_at: string;
      }>;
      remoteCacheLoadedAt = now;
      for (const row of rows) {
        const expMs = Date.parse(row.expires_at);
        if (row.token_hash && Number.isFinite(expMs) && expMs > now) {
          localRevokedTokens.set(row.token_hash, expMs);
        }
      }
      const refreshedExp = localRevokedTokens.get(tokenHash);
      return Boolean(refreshedExp && refreshedExp > now);
    }
  } catch {
    // Non-fatal: fall back to local cache so transient DB issues don't lock out valid admins
  }

  return false;
}

export async function revokeCommandSession(
  request: NextRequest
): Promise<void> {
  const raw = request.cookies.get(COOKIE)?.value;
  if (!raw) return;

  const parts = raw.split(".");
  const parsedExp = parts.length === 2 ? Number(parts[0]) : NaN;
  const expiresAtMs =
    Number.isSafeInteger(parsedExp) && parsedExp > Date.now()
      ? Math.min(parsedExp, Date.now() + MAX_AGE * 1000)
      : Date.now() + MAX_AGE * 1000;

  const tokenHash = await hashSessionToken(raw);
  localRevokedTokens.set(tokenHash, expiresAtMs);
  remoteCacheLoadedAt = 0;

  const cfg = getSupabaseRestConfig();
  if (!cfg) return;

  try {
    await fetch(`${cfg.url}/rest/v1/command_revoked_sessions`, {
      method: "POST",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      },
      body: JSON.stringify({
        token_hash: tokenHash,
        expires_at: new Date(expiresAtMs).toISOString(),
      }),
      cache: "no-store",
    });

    // Opportunistically prune expired revocation entries so table stays tiny
    void fetch(
      `${cfg.url}/rest/v1/command_revoked_sessions?expires_at=lt.${encodeURIComponent(
        new Date().toISOString()
      )}`,
      {
        method: "DELETE",
        headers: {
          apikey: cfg.key,
          Authorization: `Bearer ${cfg.key}`,
        },
        cache: "no-store",
      }
    ).catch(() => {});
  } catch {
    // Local cache still protects current isolate
  }
}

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
  secret: string,
  bypassRevocationCache = false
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
  if (!safeEqual(sig, await sign(exp, secret))) return false;
  if (await isTokenRevoked(raw, bypassRevocationCache)) return false;
  return true;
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
  allowCredentials = false,
  options?: { bypassRevocationCache?: boolean }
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

    if (await hasValidCookie(request, secret, Boolean(options?.bypassRevocationCache))) {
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
