"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendar, X } from "lucide-react";
import type { PhysicalClass } from "@/types/physical-class";

interface CountdownBannerProps {
  nextClass: PhysicalClass | null;
}

function useCountdown(targetDate: string | undefined) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!targetDate) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const id = setInterval(() => setNow(Date.now()), reduced ? 60000 : 1000);
    return () => clearInterval(id);
  }, [targetDate]);

  return useMemo(() => {
    if (!targetDate) return null;
    const diff = new Date(targetDate).getTime() - now;
    if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, started: true };
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
    const minutes = Math.floor((diff / (1000 * 60)) % 60);
    const seconds = Math.floor((diff / 1000) % 60);
    return { days, hours, minutes, seconds, started: false };
  }, [targetDate, now]);
}

function formatKathmanduDate(iso: string | undefined) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("en-NP", {
      timeZone: "Asia/Kathmandu",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function CountdownBanner({ nextClass }: CountdownBannerProps) {
  const [dismissed, setDismissed] = useState(false);
  const countdown = useCountdown(nextClass?.start_date);

  if (!nextClass || dismissed || !countdown || countdown.started) return null;
  // Only surface the banner when a batch is genuinely imminent.
  if (countdown.days > 7) return null;

  const formattedStart = formatKathmanduDate(nextClass.start_date);
  const units: Array<[string, number]> = [
    ["d", countdown.days],
    ["h", countdown.hours],
    ["m", countdown.minutes],
  ];

  return (
    <div
      role="region"
      aria-label="Upcoming classroom batch"
      className="relative z-30 border-b border-white/10 bg-[#12326B] text-white"
    >
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 px-4 py-2 text-sm sm:px-6">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-semibold text-white">
            <Calendar size={15} className="shrink-0 text-[#F26B1D]" aria-hidden="true" />
            <span className="truncate">{nextClass.title}</span>
          </span>
          <span className="text-white/80">
            Starts {formattedStart}
            {nextClass.timing ? ` · ${nextClass.timing} (NPT)` : " (NPT)"}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <span
            aria-label={`Starts in ${countdown.days} days ${countdown.hours} hours ${countdown.minutes} minutes`}
            className="hidden items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-white sm:inline-flex"
          >
            {units.map(([unit, value]) => (
              <span key={unit}>
                {String(value).padStart(2, "0")}
                {unit}
              </span>
            ))}
          </span>

          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss upcoming batch notice"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
