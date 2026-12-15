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

export function createClient() {
  const origin =
    typeof window === "undefined" ? "http://localhost" : window.location.origin;

  const tables = new PostgrestClient(origin + "/api/admissions/data", {
    fetch: async (input, init) => {
      const response = await fetch(input, {
        ...init,
        credentials: "same-origin",
        cache: "no-store",
      });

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
