"use client";

import { useEffect, useRef } from "react";

/**
 * Centralized Command Center initial-load hook.
 *
 * Policy (Part 3 & Part 5.1):
 * - Fetches ONCE when the screen enters and `enabled` is true.
 * - Does NOT run background `setInterval` polling.
 * - Does NOT automatically refetch on `window.focus` or `visibilitychange` tab switches.
 * - Keeps loaded data stable across ordinary React re-renders (even if callers pass a new
 *   callback reference) until the administrator explicitly clicks Refresh or completes a mutation.
 */
export function useCommandRefresh(
  enabled: boolean,
  refresh: () => unknown | Promise<unknown>
) {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  const hasLoadedRef = useRef(false);

  useEffect(() => {
    if (!enabled) {
      hasLoadedRef.current = false;
      return;
    }
    if (hasLoadedRef.current) return;
    hasLoadedRef.current = true;

    let disposed = false;

    const runOnce = async () => {
      try {
        await refreshRef.current();
      } catch {
        if (!disposed) {
          console.warn("Registrar initial load failed.");
        }
      }
    };

    void runOnce();

    return () => {
      disposed = true;
    };
  }, [enabled]);
}
