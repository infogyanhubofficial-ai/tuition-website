import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, Search } from 'lucide-react';
import { Logo } from '@/components/ui/learning-ui';

export const metadata: Metadata = {
  title: 'Certificate not found | GyanHub Verification',
};

export default function VerifyNotFound() {
  return (
    <div className="gh-ui min-h-[calc(100dvh-5rem)] bg-[#F7F9FC] flex items-center justify-center p-4 sm:p-6">
      <section className="w-full max-w-md bg-white border border-[#DCE3ED] rounded-xl p-6 sm:p-8 space-y-4">
        <div className="pb-4 border-b border-[#EEF2F7]">
          <Logo compact />
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412] text-xs font-semibold">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Verification record not located</span>
        </div>
        <h1 className="text-2xl font-bold text-[#111827] leading-snug">
          Certificate could not be located
        </h1>
        <p className="text-sm text-[#374151] leading-relaxed max-w-[48ch]">
          Check that you entered the complete certificate code printed on the document. If a link was cut off, search the GyanHub certificate registry directly.
        </p>
        <div className="pt-2">
          <Link
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#12326B] hover:bg-[#0C2350] text-white text-sm font-semibold px-5 py-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
            href="/certificate"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>Search certificates</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
