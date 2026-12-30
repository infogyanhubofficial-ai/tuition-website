"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, X } from "lucide-react";

export function StoriesPreviewModal() {
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => {
    const check = () => {
      const params = new URLSearchParams(window.location.search);
      setIsTesting(params.get("status") === "testing");
    };
    check();
    window.addEventListener("popstate", check);
    return () => window.removeEventListener("popstate", check);
  }, []);

  if (!isTesting) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="stories-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D2350]/55 p-4"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#DCE3ED] bg-white shadow-[0_24px_64px_rgba(18,50,107,0.24)]">
        <div className="flex items-center justify-between border-b border-[#DCE3ED] px-5 py-4">
          <div className="flex items-center gap-2 text-[#12326B]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            <h2 id="stories-preview-title" className="text-base font-bold">
              Editor feature preview
            </h2>
          </div>
          <Link
            href="/stories"
            onClick={() => setIsTesting(false)}
            aria-label="Close preview notice"
            className="inline-flex h-11 items-center gap-1 rounded-lg border border-[#DCE3ED] px-3 text-sm font-semibold text-[#111827] hover:bg-[#F7F9FC]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            Close
          </Link>
        </div>
        <div className="space-y-4 p-6">
          <p className="text-sm leading-relaxed text-[#5B6472]">
            Public contributor article submissions for GyanHub Stories are currently in
            development and not yet open for live publishing.
          </p>
          <Link
            href="/stories"
            onClick={() => setIsTesting(false)}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#12326B] px-4 text-sm font-semibold text-white hover:bg-[#0C2350]"
          >
            Return to GyanHub Stories
          </Link>
        </div>
      </div>
    </div>
  );
}
