'use client';
import { useState, useEffect, useRef } from 'react';
import {
  certificatePath,
  verificationUrl,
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
    if (urlSearchQuery.trim().length < 3) {
      setIsLoading(false);
      return;
    }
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
      notify(`Verification link copied for ${cert.certificate_code}`);
    } catch {
      notify('Copy failed. Please try again.', 'error');
    }
  }

  const trimmedLen = searchQuery.trim().length;
  const searchDisabled = trimmedLen < 3;

  return (
    <div className="gh-ui">
      <header className="gh-reg-hero">
        <div className="gh-wrap">
          <span className="gh-label">
            <BookOpen size={16} aria-hidden="true" />
            <span>GyanHub certificate registry</span>
          </span>
          <h1 className="mt-3">Verify a certificate</h1>
          <p className="gh-muted mx-auto mt-2 max-w-[48ch]">
            Find a learner&apos;s credential and check its current verification status in official GyanHub records.
          </p>

          <form onSubmit={handleSearchSubmit} className="mt-5 space-y-2">
            <label
              htmlFor="registry-search"
              className="block text-sm font-semibold text-[#111827]"
            >
              Certificate search
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5 items-stretch">
              <div className="relative flex-1 flex items-center">
                <Search className="gh-search-icon" size={20} aria-hidden="true" />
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
                    if (
                      e.currentTarget.value.trim().length >= 3 &&
                      e.key === ' ' &&
                      !e.repeat &&
                      !e.nativeEvent.isComposing
                    )
                      submitQuery(e.currentTarget.value, false);
                  }}
                  placeholder="Part of a name, full certificate code, or full email"
                  className="w-full min-h-[48px] text-base"
                />
              </div>
              <button
                className={`min-h-[48px] sm:min-w-[132px] px-5 rounded-lg font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 ${
                  searchDisabled
                    ? 'bg-[#E2E8F0] text-[#334155] border border-[#CBD5E1] cursor-not-allowed'
                    : 'bg-[#12326B] hover:bg-[#0C2350] text-white'
                }`}
                type="submit"
                disabled={searchDisabled}
              >
                <span className="w-4 h-4 inline-flex items-center justify-center shrink-0" aria-hidden="true">
                  {isLoading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
                </span>
                <span>{isLoading ? 'Searching' : 'Search'}</span>
              </button>
            </div>
            <p className="text-xs text-[#475569] leading-relaxed max-w-[60ch]" id="registry-hint">
              Enter at least 3 characters. You can search by part of a learner&apos;s name, an exact{' '}
              <strong className="text-[#111827]">full certificate code</strong>, or an exact{' '}
              <strong className="text-[#111827]">full email address</strong>.
              {trimmedLen > 0 && trimmedLen < 3 && (
                <span className="ml-1 font-semibold text-[#12326B]">
                  ({3 - trimmedLen} more {3 - trimmedLen === 1 ? 'character' : 'characters'} needed to enable Search.)
                </span>
              )}
            </p>
          </form>

          {count > 0 ? (
            <div className="gh-count">
              <Award size={18} aria-hidden="true" />
              <span className="gh-num">{count.toLocaleString()} certificates issued</span>
            </div>
          ) : (
            <p className="text-xs text-[#5B6472] mt-4">
              Registry summary count is temporarily unavailable. Individual certificate verification remains active above.
            </p>
          )}
        </div>
      </header>

      <div className="gh-wrap">
        {!hasSearched ? (
          <section>
            <h2>How it works</h2>
            <div className="gh-steps mt-4">
              {[
                {
                  title: 'Search by name, full code, or full email',
                  detail: 'Enter at least 3 characters of a learner name, or paste a complete certificate code or email.',
                  Icon: Search,
                },
                {
                  title: 'Check official credential status',
                  detail: 'Confirm active status, recipient name, course title, and issue date directly from GyanHub records.',
                  Icon: FileCheck2,
                },
                {
                  title: 'Share the canonical verification link',
                  detail: 'Copy the unique verification URL or add an active credential directly to LinkedIn.',
                  Icon: Share2,
                },
              ].map(({ title, detail, Icon }, i) => (
                <div className="gh-card flex items-start gap-3.5" key={title}>
                  <span className="gh-icon shrink-0 mt-0.5" aria-hidden="true">
                    <Icon size={18} />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-[#111827] leading-snug">
                      {i + 1}. {title}
                    </h3>
                    <p className="text-sm text-[#5B6472] mt-1 leading-relaxed">{detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <section ref={resultsRef} className="gh-stack" aria-label="Search results">
            <h2 aria-live="polite">
              {isLoading
                ? 'Searching registry…'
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
                <div className="gh-card gh-result" key={n} aria-hidden="true">
                  <div className="gh-thumb gh-skeleton" />
                  <div className="grid gap-4">
                    <div className="gh-skeleton w-2/3" />
                    <div className="gh-skeleton w-1/2" />
                  </div>
                </div>
              ))
            ) : error ? (
              <div role="alert" className="gh-card p-6 border border-[#FECACA] bg-[#FEF2F2]/60 space-y-3">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1 max-w-[48ch]">
                    <h3 className="text-base font-bold text-[#111827]">
                      Certificate registry search is temporarily unavailable
                    </h3>
                    <p className="text-sm text-[#374151] leading-relaxed">
                      We could not reach the registry to check your query. This does not mean a certificate is invalid.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className="gh-btn primary"
                  onClick={() => setRetry((value) => value + 1)}
                >
                  Retry search
                </button>
              </div>
            ) : !results.length ? (
              <EmptyState icon={Search} title="No matching certificate found">
                <span className="block max-w-[48ch] mx-auto">
                  Check the spelling of the learner&apos;s name, or enter the complete certificate code or complete email address above.
                </span>
              </EmptyState>
            ) : (
              results.map((cert) => {
                const courseTitle = cert.syllabus_name || 'Professional certification';
                return (
                  <article className="gh-card gh-result" key={cert.certificate_code}>
                    {/* Media column: second on phones when missing/compact, first on desktop */}
                    <div
                      className={
                        cert.certificate_image
                          ? 'gh-thumb order-2 sm:order-1'
                          : 'order-2 sm:order-1 flex items-center sm:justify-center gap-2 px-3 py-2 sm:py-4 rounded-lg bg-[#F7F9FC] border border-[#DCE3ED] text-xs text-[#5B6472]'
                      }
                    >
                      {cert.certificate_image ? (
                        <Image
                          src={cert.certificate_image!}
                          unoptimized
                          alt={'Certificate preview for ' + (cert.name || 'learner') + ' — ' + courseTitle}
                          fill
                          className="object-contain p-2"
                          sizes="(max-width: 639px) 90vw, 200px"
                        />
                      ) : (
                        <>
                          <ImageOff size={16} aria-hidden="true" className="shrink-0" />
                          <span>Preview image unavailable</span>
                        </>
                      )}
                    </div>

                    {/* Identity details: FIRST on phones */}
                    <div className="order-1 sm:order-2 min-w-0">
                      <div className="gh-row">
                        <h3 className="break-words">{courseTitle}</h3>
                        <StatusBadge certificate status={cert.status} />
                      </div>
                      <p className="mt-2 font-semibold text-[#111827] break-words">{cert.name}</p>
                      <p className="mt-1 text-xs font-mono text-[#12326B] select-all break-all">
                        {cert.certificate_code}
                      </p>
                      <p className="gh-small mt-1 break-words">
                        {[displayDate(cert.issue_date), cert.syllabi_v2?.duration, cert.email]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      <div className="gh-actions mt-4">
                        <Link
                          className="gh-btn"
                          href={certificatePath(cert.certificate_code)}
                          aria-label={`View certificate ${cert.certificate_code} for ${courseTitle}`}
                        >
                          View certificate
                        </Link>
                        <button
                          type="button"
                          className="gh-btn quiet"
                          aria-label={`Copy verification link for certificate ${cert.certificate_code}`}
                          onClick={() => copyLink(cert)}
                        >
                          <Copy size={16} aria-hidden="true" />
                          <span>Copy link</span>
                        </button>
                        {cert.status?.trim().toLowerCase() === 'active' && (
                          <a
                            className="gh-btn quiet"
                            aria-label={`Add certificate ${cert.certificate_code} to LinkedIn`}
                            href={linkedIn(cert, verificationUrl(cert.certificate_code))}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <Linkedin size={16} aria-hidden="true" />
                            <span>LinkedIn</span>
                          </a>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </section>
        )}
      </div>
      <Toast notice={notice} />
    </div>
  );
}
