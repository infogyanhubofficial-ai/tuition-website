
"use client";

export async function checkCommandSession(): Promise<boolean> {
  const response = await fetch("/api/gh-command/session", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });

  if (!response.ok) return false;

  const data = await response.json();
  return data.authenticated === true;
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
  return data.ok === true;
}

export async function logoutCommand(): Promise<boolean> {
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
