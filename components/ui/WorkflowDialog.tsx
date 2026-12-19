"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export default function WorkflowDialog({ title, children, close, wide = false, compact = false }: {
  title: string;
  children: ReactNode;
  close?: () => void;
  wide?: boolean;
  compact?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const label = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={label}
      onCancel={event => { event.preventDefault(); close?.(); }}
      className={`m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] overflow-y-auto overscroll-contain rounded-2xl border border-[#DCE3ED] bg-white p-0 text-[#111827] shadow-xl backdrop:bg-[#081B38]/60 ${wide ? "max-w-6xl" : compact ? "max-w-md" : "max-w-2xl"}`}>
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[#DCE3ED] bg-white px-5 py-4">
        <h2 id={label} className="text-lg font-bold text-[#12326B]">{title}</h2>
        {close && <button type="button" aria-label="Close" onClick={close} className="rounded-lg p-2 text-[#12326B] hover:bg-[#EEF4FD]"><X size={20} /></button>}
      </header>
      <div className="space-y-4 p-5 text-sm leading-relaxed [&_button]:focus-visible:ring-2 [&_button]:focus-visible:ring-blue-500 [&_button]:focus-visible:ring-offset-2">{children}</div>
    </dialog>
  );
}
