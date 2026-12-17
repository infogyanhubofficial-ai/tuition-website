'use client';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import Link from 'next/link';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Logo } from '@/components/ui/learning-ui';

export default function RegistryError({ reset }: { reset: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="gh-ui min-h-[calc(100dvh-5rem)] bg-[#F7F9FC] flex items-center justify-center p-4 sm:p-6">
      <section role="alert" className="w-full max-w-md bg-white border border-[#DCE3ED] rounded-xl p-6 sm:p-8 space-y-4">
        <div className="pb-4 border-b border-[#EEF2F7]">
          <Logo compact />
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs font-semibold">
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Registry temporarily unavailable</span>
        </div>
        <h1 className="text-2xl font-bold text-[#111827] leading-snug">
          We could not load this certificate record
        </h1>
        <p className="text-sm text-[#374151] leading-relaxed max-w-[48ch]">
          The verification service encountered a temporary error. This does not mean the certificate is invalid. Try loading the record again.
        </p>
        <div className="pt-2 flex flex-col gap-3">
          <button
            type="button"
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#12326B] hover:bg-[#0C2350] disabled:bg-[#475569] text-white text-sm font-semibold px-5 py-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
            disabled={pending}
            onClick={() =>
              startTransition(() => {
                router.refresh();
                reset();
              })
            }
          >
            {pending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>{pending ? 'Retrying…' : 'Retry verification'}</span>
          </button>
          <Link
            className="w-full min-h-[44px] inline-flex items-center justify-center rounded-lg text-sm font-medium text-[#12326B] underline underline-offset-4 hover:text-[#0C2350] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 focus-visible:ring-offset-white"
            href="/certificate"
          >
            Search certificates
          </Link>
        </div>
      </section>
    </div>
  );
}
