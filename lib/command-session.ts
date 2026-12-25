"use client";

const SESSION_CACHE_MS = 60_000;
let cachedSessionOk: { ok: boolean; expiresAt: number } | null = null;
let inFlightSessionCheck: Promise<boolean> | null = null;

export function clearCommandSessionCache() {
  cachedSessionOk = null;
}

/**
 * Deduplicated, short-cached Command Center session check.
 * Prevents multiple mounted components or rapid route changes from firing
 * duplicate `GET /api/gh-command/session` requests in the same 60-second window.
 */
export async function checkCommandSession(force = false): Promise<boolean> {
  const now = Date.now();
  if (!force && cachedSessionOk && cachedSessionOk.expiresAt > now) {
    return cachedSessionOk.ok;
  }
  if (!force && inFlightSessionCheck) {
    return inFlightSessionCheck;
  }

  const run = (async () => {
    try {
      const response = await fetch("/api/gh-command/session", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) {
        cachedSessionOk = null;
        return false;
      }
      const data = await response.json();
      const ok = data.authenticated === true;
      cachedSessionOk = ok ? { ok: true, expiresAt: Date.now() + SESSION_CACHE_MS } : null;
      return ok;
    } finally {
      inFlightSessionCheck = null;
    }
  })();

  inFlightSessionCheck = run;
  return run;
}

export async function unlockCommand(
  username: string,
  password: string
): Promise<boolean> {
  const credentials = btoa(
    String.fromCharCode(
      ...new TextEncoder().encode(
        username.trim() + ":" + password
      )
    )
  );

  const response = await fetch("/api/gh-command/unlock", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      Authorization: "Basic " + credentials,
    },
  });

  if (response.status === 429) {
    throw new Error("REGISTRAR_RATE_LIMIT");
  }

  if (response.status >= 500) {
    throw new Error("REGISTRAR_UNAVAILABLE");
  }

  if (!response.ok) return false;

  const data = await response.json();
  const ok = data.ok === true;
  if (ok) {
    cachedSessionOk = { ok: true, expiresAt: Date.now() + SESSION_CACHE_MS };
  }
  return ok;
}

export async function logoutCommand(): Promise<boolean> {
  clearCommandSessionCache();
  const response = await fetch("/api/gh-command/logout", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
  });

  if (!response.ok) return false;

  try {
    localStorage.removeItem("admin_unlocked");
    localStorage.setItem("gh_command_logout", String(Date.now()));
  } catch {
    // Session cookie has already been cleared.
  }

  window.location.replace("/gh-command/login");

  return true;
}
