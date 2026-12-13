"use client";

import { PostgrestClient } from "@supabase/postgrest-js";

export async function saveEntry(method: "POST" | "PATCH", input: object) {
  const response = await fetch("/api/admissions/entry", {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (response.status === 401)
    window.dispatchEvent(new Event("gh-admissions-session-expired"));
  const result = await response.json();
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
