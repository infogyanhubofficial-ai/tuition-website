"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function CommandSessionMonitor() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === "/gh-command/login") return;

    let disposed = false;
    let running = false;

    const verify = async () => {
      if (disposed || running) return;

      running = true;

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
        void verify();
      }
    };

    const handleFocus = () => {
      void verify();
    };

    const handlePageShow = () => {
      void verify();
    };

    void verify();

    const timer = window.setInterval(() => {
      void verify();
    }, 60_000);

    const handleStorage = (event: StorageEvent) => {
      if (event.key === "gh_command_logout") {
        void verify();
      }
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("pageshow", handlePageShow);
    document.addEventListener(
      "visibilitychange",
      handleVisibility
    );

    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("pageshow", handlePageShow);
      document.removeEventListener(
        "visibilitychange",
        handleVisibility
      );
    };
  }, [pathname]);

  return null;
}