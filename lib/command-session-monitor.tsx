"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const MIN_CHECK_GAP_MS = 30_000;
const VISIBLE_POLL_INTERVAL_MS = 300_000; // 5 minutes while tab is active; 0 while hidden

export default function CommandSessionMonitor() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === "/gh-command/login") return;

    let disposed = false;
    let running = false;
    let lastCheckedAt = 0;

    const verify = async (force = false) => {
      if (disposed || running) return;
      if (!force && document.visibilityState !== "visible") return;
      const now = Date.now();
      if (!force && now - lastCheckedAt < MIN_CHECK_GAP_MS) return;

      running = true;
      lastCheckedAt = now;

      try {
        const response = await fetch("/api/gh-command/session", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });

        if (!disposed && response.status === 401) {
          window.location.replace("/gh-command/login");
        }
      } catch {
        // Temporary network failure does not establish session expiry.
      } finally {
        running = false;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void verify(false);
      }
    };

    const handlePageShow = () => {
      void verify(false);
    };

    void verify(true);

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void verify(false);
      }
    }, VISIBLE_POLL_INTERVAL_MS);

    const handleStorage = (event: StorageEvent) => {
      if (event.key === "gh_command_logout") {
        void verify(true);
      }
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener("pageshow", handlePageShow);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("pageshow", handlePageShow);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [pathname]);

  return null;
}
