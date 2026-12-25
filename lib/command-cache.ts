'use client';

/**
 * Centralized client-side TTL + in-flight deduplication cache for GyanHub Command Center.
 *
 * Policy:
 * - Static / catalog tables (`syllabi_v2`, `online_courses_v2`, `course_batches_v2`,
 *   `physicalcourses`, `online_tutors`): cached for 5 minutes and reused across all
 *   /gh-command sub-pages without refetching.
 * - Operational tables (`orders_v2`, `enrollments_v2`, `physical_leads`, `gyanhub_accounting`,
 *   `vat_bills`, `outgoing_vat_bills`, `reviews`, `crm_leads`): cached for 45 seconds across
 *   rapid tab switches & component remounts, and strictly deduplicated in-flight so concurrent
 *   hooks never fire duplicate identical GET requests.
 * - Any mutation (`POST`, `PATCH`, `DELETE`) automatically invalidates the affected table's
 *   cache entries.
 * - Manual "Refresh" buttons call `invalidateCommandCache()` to force a fresh network read.
 */

interface CacheEntry {
  bodyText: string;
  status: number;
  headers: Array<[string, string]>;
  expiresAt: number;
  table: string;
}

const STATIC_CATALOG_TABLES = new Set([
  'syllabi_v2',
  'online_courses_v2',
  'course_batches_v2',
  'physicalcourses',
  'online_tutors',
]);

const STATIC_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OPERATIONAL_TTL_MS = 45 * 1000; // 45 seconds

const responseCache = new Map<string, CacheEntry>();
const inFlightGets = new Map<string, Promise<CacheEntry | null>>();

function extractTableName(urlStr: string): string {
  const m = urlStr.match(/\/gh-command\/data\/([^/?#]+)/);
  return m ? decodeURIComponent(m[1]) : 'unknown';
}

export function invalidateCommandCache(table?: string) {
  if (!table) {
    responseCache.clear();
    return;
  }
  for (const [key, entry] of responseCache.entries()) {
    if (entry.table === table) {
      responseCache.delete(key);
    }
  }
}

function buildResponseFromEntry(entry: CacheEntry): Response {
  const headers = new Headers(entry.headers);
  return new Response(entry.bodyText, { status: entry.status, headers });
}

export async function cachedCommandFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const table = extractTableName(urlStr);

  // Mutations bypass cache and immediately invalidate cached GETs for that table
  if (method !== 'GET' && method !== 'HEAD') {
    const res = await fetch(input, init);
    if (res.ok) {
      invalidateCommandCache(table);
    }
    return res;
  }

  // Build deterministic cache key including Range / Accept / Prefer headers
  const hdrs = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
  const rangeHdr = hdrs.get('range') || '';
  const preferHdr = hdrs.get('prefer') || '';
  const acceptHdr = hdrs.get('accept') || '';
  const cacheKey = `${method}:${urlStr}|r=${rangeHdr}|p=${preferHdr}|a=${acceptHdr}`;

  const now = Date.now();
  const hit = responseCache.get(cacheKey);
  if (hit && hit.expiresAt > now) {
    return buildResponseFromEntry(hit);
  }

  // Deduplicate concurrent identical GET requests
  const existingFlight = inFlightGets.get(cacheKey);
  if (existingFlight) {
    const entry = await existingFlight;
    if (entry) return buildResponseFromEntry(entry);
  }

  const flightPromise: Promise<CacheEntry | null> = (async () => {
    try {
      const res = await fetch(input, init);
      const bodyText = await res.text();
      const headersArr: Array<[string, string]> = [];
      res.headers.forEach((v, k) => headersArr.push([k, v]));
      const ttl = STATIC_CATALOG_TABLES.has(table) ? STATIC_TTL_MS : OPERATIONAL_TTL_MS;
      const entry: CacheEntry = {
        bodyText,
        status: res.status,
        headers: headersArr,
        expiresAt: Date.now() + ttl,
        table,
      };
      if (res.ok) {
        responseCache.set(cacheKey, entry);
      }
      return entry;
    } finally {
      inFlightGets.delete(cacheKey);
    }
  })();

  inFlightGets.set(cacheKey, flightPromise);
  const entry = await flightPromise;
  if (!entry) {
    return fetch(input, init);
  }
  return buildResponseFromEntry(entry);
}
