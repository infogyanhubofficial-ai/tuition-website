"use client";

import { Briefcase, GraduationCap } from "lucide-react";
import type { ClassCategory } from "@/types/physical-class";

interface CategoryToggleProps {
  active: ClassCategory;
  onChange: (category: ClassCategory) => void;
  counts: Record<ClassCategory, number>;
}

const OPTIONS = [
  { key: "Professional Training" as ClassCategory, icon: Briefcase },
  { key: "University Subjects" as ClassCategory, icon: GraduationCap },
];

export default function CategoryToggle({
  active,
  onChange,
  counts,
}: CategoryToggleProps) {
  return (
    <div
      role="group"
      aria-label="Course category"
      className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-[#DCE3ED] bg-white p-1"
    >
      {OPTIONS.map(({ key, icon: Icon }) => {
        const activeTab = active === key;

        return (
          <button
            key={key}
            type="button"
            aria-pressed={activeTab}
            onClick={() => onChange(key)}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
              activeTab
                ? "bg-[#12326B] text-white"
                : "text-[#111827] hover:bg-[#F7F9FC]"
            }`}
          >
            <Icon size={15} aria-hidden="true" />
            <span>{key}</span>
            <span
              className={`rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${
                activeTab
                  ? "bg-white/15 text-white"
                  : "bg-[#EEF4FD] text-[#12326B]"
              }`}
            >
              {counts[key]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
