"use client";

import { PostgrestClient } from "@supabase/postgrest-js";

export async function saveEntry(method: "POST" | "PATCH", input: object) {
  const send = () => fetch("/api/admissions/entry", {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  // Retry an ambiguous payment response once with the identical key and snapshot.
  const payment = "operation" in input && input.operation === "payment";
  const read = async () => {
    const response = await send();
    return { response, result: await response.json() };
  };
  const first = payment ? await read().catch(() => null) : await read();
  const { response, result } = !first || (payment && first.response.status >= 500)
    ? await read() : first;
  if (response.status === 401)
    window.dispatchEvent(new Event("gh-admissions-session-expired"));
  if (!response.ok) throw new Error(result.error || "Could not save.");
  return result;
}

export async function appendAdmissionNote(input: {
  kind: "online" | "physical";
  admission: string;
  target: string | null;
  note: string;
  request_id: string;
}): Promise<{ ok: true; notes: string }> {
  const response = await fetch("/api/admissions/notes", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const result = await response.json().catch(() => null);
  if (response.status === 401) {
    window.dispatchEvent(new Event("gh-admissions-session-expired"));
  }
  if (!response.ok || !result?.ok) {
    throw new Error(result?.error || "Could not save note.");
  }
  return result;
}

let crmShowAll = false;
let lastCrmFullCount: number | null = null;
export function setCrmShowAll(enabled: boolean) {
  crmShowAll = enabled;
}
export function getLastCrmFullCount(): number | null {
  return lastCrmFullCount;
}

export function createClient() {
  const origin =
    typeof window === "undefined" ? "http://localhost" : window.location.origin;

  const tables = new PostgrestClient(origin + "/api/admissions/data", {
    fetch: async (input, init) => {
      const reqHeaders = new Headers(init?.headers);
      if (!reqHeaders.has("accept")) reqHeaders.set("accept", "application/json");
      if (crmShowAll) reqHeaders.set("x-crm-show-all", "1");
      const response = await fetch(input, {
        ...init,
        headers: reqHeaders,
        credentials: "same-origin",
        cache: "no-store",
      });

      const fullCountHeader = response.headers.get("x-crm-full-count");
      if (fullCountHeader !== null) {
        const parsed = Number(fullCountHeader);
        if (Number.isFinite(parsed) && parsed >= 0) {
          lastCrmFullCount = parsed;
        }
      }

      if (response.status === 401 && typeof window !== "undefined") {
        window.dispatchEvent(new Event("gh-admissions-session-expired"));
      }

      return response;
    },
  });

  return {
    from: tables.from.bind(tables),
  };
}
