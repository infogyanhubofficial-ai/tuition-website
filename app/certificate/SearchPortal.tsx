'use client';
import { useState, useEffect, useRef } from 'react';
import {
  certificatePath,
  verificationUrl,
  certificateImageUrl,
  type PublicCertificate,
} from '@/lib/certificate';
import { useSearchParams, usePathname } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import {
  Award,
  BookOpen,
  Copy,
  FileCheck2,
  ImageOff,
  Linkedin,
  Loader2,
  Search,
  Share2,
  AlertCircle,
} from 'lucide-react';
import {
  displayDate,
  EmptyState,
  linkedIn,
  Logo,
  StatusBadge,
  Toast,
  useNotice,
} from '@/components/ui/learning-ui';
import './certificate.css';

export default function SearchPortal({ count }: { count: number }) {
  const { notice, notify } = useNotice();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlSearchQuery = searchParams.get('search') || '';

  const [searchQuery, setSearchQuery] = useState(urlSearchQuery);
  const [isLoading, setIsLoading] = useState(false);
  const hasSearched = Boolean(urlSearchQuery);
  const displayTerm = urlSearchQuery.includes('@') ? '•••@' + urlSearchQuery.split('@').pop() : urlSearchQuery;
  const [results, setResults] = useState<PublicCertificate[]>([]);

  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const resultsRef = useRef<HTMLElement>(null);
  const scrollOnSubmit = useRef(false);

  function submitQuery(value: string, scroll: boolean) {
    const query = value.trim();
    scrollOnSubmit.current = Boolean(query && scroll);
    if (query === urlSearchQuery) {
      if (query) setRetry((previous) => previous + 1);
    } else {
      const url = query ? pathname + '?search=' + encodeURIComponent(query) : pathname;
      window.history.replaceState(null, '', url);
    }
  }

  useEffect(() => {
    function restoreInput() {
      scrollOnSubmit.current = false;
      setSearchQuery(new URLSearchParams(location.search).get('search') || '');
    }
    window.addEventListener('popstate', restoreInput);
    return () => window.removeEventListener('popstate', restoreInput);
  }, []);

  useEffect(() => {
    if (scrollOnSubmit.current) {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      scrollOnSubmit.current = false;
    }
    setResults([]);
    setError(false);
    setIsLoading(Boolean(urlSearchQuery));
    if (!urlSearchQuery) return;
    const controller = new AbortController();
    async function search() {
      try {
        const response = await fetch('/api/registry?search=' + encodeURIComponent(urlSearchQuery), {
          signal: controller.signal,
          cache: 'no-store',
        });
        if (!response.ok) throw new Error('Search failed');
        const rows: PublicCertificate[] = await response.json();
        if (controller.signal.aborted) return;
        setResults(rows);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }
    void search();
    return () => controller.abort();
  }, [urlSearchQuery, retry]);

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    submitQuery(searchQuery, true);
  };

  async function copyLink(cert: PublicCertificate) {
    try {
      await navigator.clipboard.writeText(verificationUrl(cert.certificate_code));
      notify('Verification link copied');
    } catch {
      notify('Copy failed. Please try again.', 'error');
    }
  }
  return (
    <div className="gh-ui">
      <div className="bg-white">
        <div className="gh-wrap !py-2">
          <Link className="inline-flex" href="/">
            <Logo />
          </Link>
        </div>
      </div>
      <header className="gh-reg-hero">
        <div className="gh-wrap">
          <span className="gh-label">
            <BookOpen size={16} />
            GyanHub certificate registry
          </span>
          <h1 className="mt-4">Verify a certificate</h1>
          <p className="gh-muted mt-2">
            Find a learner’s certificate and check its current status in GyanHub records.
          </p>
          <form onSubmit={handleSearchSubmit}>
            <label className="sr-only" htmlFor="registry-search">
              Search by name, certificate code or full email
            </label>
            <Search className="gh-search-icon" size={20} />
            <input
              id="registry-search"
              aria-describedby="registry-hint"
              type="text"
              value={searchQuery}
              onChange={(e) => {
                const value = e.target.value;
                setSearchQuery(value);
                if (!value.trim()) submitQuery('', false);
              }}
              onKeyDown={(e) => {
                if (e.key === ' ' && !e.repeat && !e.nativeEvent.isComposing)
                  submitQuery(e.currentTarget.value, false);
              }}
              placeholder="Name, certificate code or email"
            />
            <button className="gh-btn primary" type="submit" disabled={!searchQuery.trim()}>
              {isLoading && <Loader2 className="animate-spin" />}Search
            </button>
          </form>
          <p className="gh-small" id="registry-hint">
            Part of a name, full code or full email
          </p>
          <div className="gh-count">
            <Award size={18} />
            {count.toLocaleString()} certificates issued
          </div>
        </div>
      </header>
      <div className="gh-wrap">
        {!hasSearched ? (
          <section>
            <h2>How it works</h2>
            <div className="gh-steps mt-4">
              {[
                { title: 'Search by name, code or email', Icon: Search },
                { title: 'Check the certificate status', Icon: FileCheck2 },
                { title: 'Share the verification link', Icon: Share2 },
              ].map(({ title, Icon }, i) => (
                <div className="gh-card" key={title}>
                  <span className="gh-icon">
                    <Icon />
                  </span>
                  <h3 className="mt-4">
                    {i + 1}. {title}
                  </h3>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <section ref={resultsRef} className="gh-stack" aria-label="Search results">
            <h2 aria-live="polite">
              {isLoading
                ? 'Searching…'
                : error
                  ? 'Search results'
                  : results.length +
                    (results.length === 1 ? ' certificate found' : ' certificates found') +
                    ' for “' +
                    displayTerm +
                    '”'}
            </h2>
            {isLoading ? (
              [0, 1].map((n) => (
                <div className="gh-card gh-result" key={n} aria-hidden>
                  <div className="gh-thumb gh-skeleton" />
                  <div className="grid gap-4">
                    <div className="gh-skeleton w-2/3" />
                    <div className="gh-skeleton w-1/2" />
                  </div>
                </div>
              ))
            ) : error ? (
              <div role="alert">
                <EmptyState
                  icon={AlertCircle}
                  title="Search is not working right now"
                  action={
                    <button className="gh-btn" onClick={() => setRetry((value) => value + 1)}>
                      Retry
                    </button>
                  }
                >
                  Try loading these results again.
                </EmptyState>
              </div>
            ) : !results.length ? (
              <EmptyState icon={Search} title="No certificate found">
                Check the spelling, or try the full certificate code.
              </EmptyState>
            ) : (
              results.map((cert) => (
                <article className="gh-card gh-result" key={cert.certificate_code}>
                  <div className="gh-thumb">
                    {cert.certificate_image ? (
                      <Image
                        src={certificateImageUrl(cert.certificate_image)}
                        alt={'Certificate for ' + (cert.name || 'learner')}
                        fill
                        className="object-contain p-2"
                        sizes="(max-width: 639px) 90vw, 200px"
                      />
                    ) : (
                      <div className="grid justify-items-center gap-2 gh-small">
                        <ImageOff size={24} />
                        Image not available
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="gh-row">
                      <h3>{cert.syllabus_name || 'Professional certification'}</h3>
                      <StatusBadge certificate status={cert.status} />
                    </div>
                    <p className="mt-2">{cert.name}</p>
                    <p className="gh-small">
                      {[cert.maskedEmail, displayDate(cert.issue_date), cert.syllabi_v2?.duration]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <div className="gh-actions mt-4">
                      <Link className="gh-btn" href={certificatePath(cert.certificate_code)}>
                        View certificate
                      </Link>
                      <button className="gh-btn quiet" onClick={() => copyLink(cert)}>
                        <Copy />
                        Copy link
                      </button>
                      {cert.status?.trim().toLowerCase() === 'active' && (
                        <a
                          className="gh-btn quiet"
                          href={linkedIn(cert, verificationUrl(cert.certificate_code))}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Linkedin />
                          LinkedIn
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              ))
            )}
          </section>
        )}
      </div>
      <Toast notice={notice} />
    </div>
  );
}
