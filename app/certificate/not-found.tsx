import Link from 'next/link';
import { Logo } from '@/components/ui/learning-ui';
export default function CertificateNotFound() {
  return (
    <div className="gh-ui grid place-items-center p-4">
      <div className="gh-card gh-empty">
        <Logo />
        <h1>Certificate not found</h1>
        <p>Check the code and try again.</p>
        <Link className="gh-btn primary" href="/certificate">
          Search certificates
        </Link>
      </div>
    </div>
  );
}
