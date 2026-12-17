"use client";

import { CalendarX, RotateCw } from "lucide-react";

interface EmptyStateProps {
  onRefresh: () => void;
  location?: string;
  query?: string;
}

export default function EmptyState({
  onRefresh,
  location = "New Baneshwor, Kathmandu",
  query,
}: EmptyStateProps) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center rounded-xl border border-[#DCE3ED] bg-white px-6 py-12 text-center shadow-[0_1px_2px_rgba(18,50,107,0.05)]">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] text-[#12326B]">
        <CalendarX size={22} aria-hidden="true" />
      </div>
      <h3 className="mb-2 text-lg font-bold tracking-tight text-[#111827]">
        {query ? `No batches matching "${query}"` : "No classroom batches currently listed"}
      </h3>
      <p className="mb-6 max-w-md text-sm leading-relaxed text-[#5B6472]">
        {query
          ? `Try a different course name or clear your filter to inspect upcoming batches at ${location}.`
          : `There are currently no open classroom batches scheduled at ${location}. Refresh to check for newly opened intakes.`}
      </p>
      <button
        type="button"
        onClick={onRefresh}
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#12326B] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0C2350]"
      >
        <RotateCw size={15} aria-hidden="true" />
        Refresh schedule
      </button>
    </div>
  );
}
