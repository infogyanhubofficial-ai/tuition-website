/**
 * Shared Supabase conflict classification and targeted request-deadline helpers.
 *
 * Design principles:
 * - Optimistic concurrency conflicts raised by our PL/pgSQL RPCs use SQLSTATE 'PT409'
 *   (PostgREST native HTTP 409 Conflict with zero automatic retry). We also match legacy
 *   '40001' during rolling deployments so app code works identically before and after
 *   Migration 054 is applied.
 * - Stale-state HTTP 409 conflicts MUST NEVER be automatically retried with unchanged data.
 *   Callers must surface a clear conflict message so staff can refresh and review.
 * - Targeted fetch deadlines prevent 300-second serverless hangs without globally lowering
 *   service_role timeouts for long-running background/batch jobs.
 */

export const CONFLICT_SQLSTATES = new Set(['PT409', '40001']);
export const DEADLOCK_SQLSTATE = '40P01';

export interface SupabaseErrorLike {
  code?: string | null;
  message?: string | null;
  status?: number | null;
}

/** True when a PostgREST/Postgres RPC error is an optimistic-concurrency / stale-state conflict. */
export function isStaleStateConflict(error: SupabaseErrorLike | null | undefined): boolean {
  if (!error) return false;
  if (typeof error.code === 'string' && CONFLICT_SQLSTATES.has(error.code)) {
    return true;
  }
  return false;
}

/** True when a database error is either a stale-state conflict or a transient deadlock. */
export function isConcurrencyOrDeadlockError(error: SupabaseErrorLike | null | undefined): boolean {
  if (!error) return false;
  return isStaleStateConflict(error) || error.code === DEADLOCK_SQLSTATE;
}

/** True when an error originated from an AbortController / AbortSignal.timeout deadline. */
export function isAbortOrTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = 'name' in error ? String((error as { name?: unknown }).name) : '';
  return name === 'TimeoutError' || name === 'AbortError';
}

/**
 * Targeted fetch wrapper with a hard upper deadline.
 * Never retries mutations automatically; combines caller abort signal (e.g. req.signal)
 * with the route deadline when supported by the runtime.
 */
export async function fetchWithDeadline(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  timeoutMs: number
): Promise<Response> {
  const safeTimeout = Math.max(1000, Math.min(timeoutMs, 60_000));
  const timeoutSignal = AbortSignal.timeout(safeTimeout);
  const callerSignal = init?.signal ?? undefined;
  const combinedSignal =
    callerSignal && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([callerSignal, timeoutSignal])
      : timeoutSignal;

  const rejectRedirects = init?.redirect === 'error';
  const normalizedInit: RequestInit = {
    ...init,
    signal: combinedSignal,
    ...(rejectRedirects ? { redirect: 'manual' } : {}),
  };

  if (process.env.CLOUDFLARE_WORKERS === '1' && 'cache' in normalizedInit) {
    delete normalizedInit.cache;
  }

  const res = await fetch(input, normalizedInit);
  if (rejectRedirects && res.status >= 300 && res.status < 400) {
    throw new TypeError(`Unexpected redirect response (${res.status})`);
  }
  return res;
}

/** Targeted deadline presets (ms) tuned per endpoint class. */
export const ROUTE_DEADLINES_MS = {
  PROXY_READ: 15_000,
  PROXY_WRITE: 20_000,
  FAST_AUTH_RPC: 10_000,
} as const;
