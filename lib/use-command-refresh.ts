"use client";

import { useEffect } from "react";

const REFRESH_INTERVAL = 60_000;

export function useCommandRefresh(
  enabled: boolean,
  refresh: () => unknown | Promise<unknown>
) {
  useEffect(() => {
    if (!enabled) return;

    let disposed = false;
    let running = false;
    let lastStarted = 0;

    const run = async (force = false) => {
      if (
        disposed ||
        running ||
        document.visibilityState !== "visible"
      ) {
        return;
      }

      const now = Date.now();

      if (!force && now - lastStarted < REFRESH_INTERVAL) {
        return;
      }

      running = true;
      lastStarted = now;

      try {
        await refresh();
      } catch {
        console.warn("Registrar refresh failed.");
      } finally {
        running = false;
      }
    };

    const handleFocus = () => {
      void run(true);
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void run(true);
      }
    };

    void run(true);

    const timer = window.setInterval(() => {
      void run();
    }, REFRESH_INTERVAL);

    window.addEventListener("focus", handleFocus);
    document.addEventListener(
      "visibilitychange",
      handleVisibility
    );

    return () => {
      disposed = true;
      window.clearInterval(timer);

      window.removeEventListener("focus", handleFocus);
      document.removeEventListener(
        "visibilitychange",
        handleVisibility
      );
    };
  }, [enabled, refresh]);
}