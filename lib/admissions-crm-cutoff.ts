import "server-only";
import { fetchWithDeadline, ROUTE_DEADLINES_MS } from "@/lib/supabase-resilience";

export const DEFAULT_CRM_LEAD_LIMIT = 2000;

export type CrmDefaultCutoff = {
  effective_import_at: string;
  id: number;
  fullCount: number;
};

const CUTOFF_TTL_MS = 15_000;

type CacheEntry = {
  value: CrmDefaultCutoff | null;
  expiresAt: number;
};

const cutoffCache = new Map<string, CacheEntry>();
const inFlightCutoffs = new Map<string, Promise<CrmDefaultCutoff | null>>();

export function invalidateCrmDefaultCutoff() {
  cutoffCache.clear();
}

async function queryCrmDefaultCutoff(
  supabaseUrl: string,
  key: string,
  excludePaid: boolean,
): Promise<CrmDefaultCutoff | null> {
  const cutoffUrl = new URL("/rest/v1/crm_leads", supabaseUrl);
  cutoffUrl.searchParams.set("select", "id,effective_import_at");
  cutoffUrl.searchParams.set("deleted_at", "is.null");
  cutoffUrl.searchParams.set("order", "effective_import_at.desc,id.desc");
  cutoffUrl.searchParams.set("offset", String(DEFAULT_CRM_LEAD_LIMIT - 1));
  cutoffUrl.searchParams.set("limit", "1");
  if (excludePaid) {
    cutoffUrl.searchParams.set(
      "or",
      "(payment_status.neq.paid,payment_status.is.null)",
    );
  }
  const res = await fetchWithDeadline(
    cutoffUrl,
    {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: {
        apikey: key,
        Authorization: "Bearer " + key,
        Accept: "application/json",
        Prefer: "count=exact",
      },
    },
    ROUTE_DEADLINES_MS.PROXY_READ,
  );
  // PostgREST returns 416 for a valid offset past the last eligible row.
  if (
    res.status === 416 &&
    Number(res.headers.get("content-range")?.split("/")[1]) <
      DEFAULT_CRM_LEAD_LIMIT
  ) {
    return null;
  }
  if (!res.ok) throw new Error("CRM window unavailable");
  const range = res.headers.get("content-range") ?? "";
  const totalStr = range.split("/")[1];
  const fullCount = totalStr && /^\d+$/.test(totalStr) ? Number(totalStr) : 0;
  const rows = (await res.json()) as { id: number; effective_import_at: string }[];
  if (!Array.isArray(rows) || rows.length === 0) {
    return null;
  }
  return {
    effective_import_at: rows[0].effective_import_at,
    id: rows[0].id,
    fullCount,
  };
}

/**
 * Fetches the 2,000-lead default browsing cutoff with a short 15s TTL cache
 * and in-flight request coalescing so concurrent CRM list/count requests
 * share one DB lookup instead of repeating exact-count scans.
 */
export async function getCrmDefaultCutoff(
  supabaseUrl: string,
  key: string,
  excludePaid: boolean,
): Promise<CrmDefaultCutoff | null> {
  const cacheKey = excludePaid ? "exclude_paid" : "include_paid";
  const now = Date.now();
  const cached = cutoffCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const inflight = inFlightCutoffs.get(cacheKey);
  if (inflight) {
    return inflight;
  }

  const promise = queryCrmDefaultCutoff(supabaseUrl, key, excludePaid)
    .then((value) => {
      cutoffCache.set(cacheKey, {
        value,
        expiresAt: Date.now() + CUTOFF_TTL_MS,
      });
      return value;
    })
    .finally(() => {
      inFlightCutoffs.delete(cacheKey);
    });

  inFlightCutoffs.set(cacheKey, promise);
  return promise;
}
