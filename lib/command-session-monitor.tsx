"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { checkCommandSession, clearCommandSessionCache } from "./command-session";

const MIN_CHECK_GAP_MS = 300_000; // 5 minutes across route navigations
const VISIBLE_POLL_INTERVAL_MS = 300_000; // 5 minutes while tab is active; 0 while hidden

// Persist last verification across client-side navigations between /gh-command/* pages
let lastGlobalCheckedAt = 0;

export default function CommandSessionMonitor() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === "/gh-command/login") return;

    let disposed = false;
    let running = false;

    const verify = async (force = false) => {
      if (disposed || running) return;
      if (!force && document.visibilityState !== "visible") return;
      const now = Date.now();
      if (!force && now - lastGlobalCheckedAt < MIN_CHECK_GAP_MS) return;

      running = true;
      lastGlobalCheckedAt = now;

      try {
        const ok = await checkCommandSession(force);
        if (!disposed && !ok) {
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

    // Only verify if 5+ minutes have passed since last check (server middleware + requireCommandPage already verified entry)
    void verify(false);

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void verify(false);
      }
    }, VISIBLE_POLL_INTERVAL_MS);

    const handleStorage = (event: StorageEvent) => {
      if (event.key === "gh_command_logout") {
        clearCommandSessionCache();
        void verify(true);
      }
    };

    window.addEventListener("storage", handleStorage);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener("storage", handleStorage);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [pathname]);

  return null;
}
