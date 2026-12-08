'use client';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { Logo } from '@/components/ui/learning-ui';
export default function RegistryError({ reset }: { reset: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="gh-ui grid place-items-center p-4">
      <div role="alert" className="gh-card gh-empty">
        <Logo />
        <h1>We could not load this record</h1>
        <p>Try loading the record again.</p>
        <div className="gh-actions">
          <button
            className="gh-btn primary"
            disabled={pending}
            onClick={() =>
              startTransition(() => {
                router.refresh();
                reset();
              })
            }
          >
            {pending && <Loader2 className="animate-spin" />}Retry
          </button>
          <Link className="gh-btn quiet" href="/certificate">
            Search certificates
          </Link>
        </div>
      </div>
    </div>
  );
}
