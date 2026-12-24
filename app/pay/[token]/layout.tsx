import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Pay Remaining Balance | GyanHub',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function PayTokenLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
