"use client";

import { useEffect } from "react";

export function BottomDockOffset({
  offset = "80px",
  maxWidth = 1024,
}: {
  offset?: string;
  maxWidth?: number;
}) {
  useEffect(() => {
    const syncOffset = () => {
      document.documentElement.style.setProperty(
        "--gh-bottom-dock-offset",
        window.innerWidth < maxWidth ? offset : "0px"
      );
    };
    syncOffset();
    window.addEventListener("resize", syncOffset, { passive: true });
    return () => {
      window.removeEventListener("resize", syncOffset);
      document.documentElement.style.removeProperty("--gh-bottom-dock-offset");
    };
  }, [offset, maxWidth]);

  return null;
}
