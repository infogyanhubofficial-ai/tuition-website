'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Copy,
  Download,
  FileText,
  ImageOff,
  Linkedin,
  Loader2,
  Maximize2,
  Printer,
} from 'lucide-react';
import { certificatePath, type PublicCertificate } from '@/lib/certificate';
import {
  displayDate,
  linkedIn,
  Logo,
  Modal,
  StatusBadge,
  Toast,
  useNotice,
} from '@/components/ui/learning-ui';
import './certificate.css';

export default function CertificateTranscriptClient({
  cert,
  certs,
  shareUrl,
  qr,
}: {
  cert: PublicCertificate;
  certs: PublicCertificate[];
  shareUrl: string;
  qr: string;
}) {
  const [enlarged, setEnlarged] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const { notice, notify } = useNotice();
  const panel = useRef<HTMLElement>(null);
  const course = cert.syllabus_name || 'Professional certification';
  const name = cert.name || 'Name not available';
  const active = cert.status?.trim().toLowerCase() === 'active';
  const date = displayDate(cert.issue_date, 'long');
  const alt = 'Certificate of ' + course + ' awarded to ' + name;
  const syllabus = cert.syllabi_v2;

  useEffect(() => {
    const el = panel.current!;
    const resize = () => el.classList.toggle('fits', el.offsetHeight + 48 <= window.innerHeight);
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    window.addEventListener('resize', resize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, []);

  async function copy(value: string, feedbackMessage: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify(feedbackMessage);
    } catch {
      notify('Copy failed. Please try again.', 'error');
    }
  }

  async function download() {
    setDownloading(true);
    try {
      const response = await fetch(cert.certificate_image!);
      if (!response.ok) throw new Error('Download failed');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const extension =
        blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
      a.download = 'Certificate_' + cert.certificate_code + '.' + extension;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      notify('Download failed. Please try again.', 'error');
    } finally {
      setDownloading(false);
    }
  }

  const downloadButton = (
    <button
      type="button"
      className="gh-btn"
      disabled={downloading}
      onClick={download}
      aria-label={`Download certificate image for ${course}`}
    >
      {downloading ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
      <span>{downloading ? 'Downloading…' : 'Download image'}</span>
    </button>
  );

  return (
    <div className="gh-ui gh-record">
      <div className="gh-wrap gh-stack">
        <div className="gh-row gh-no-print">
          <Link href="/certificate" className="gh-btn quiet">
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Back to certificate search</span>
          </Link>
          <button type="button" className="gh-btn" onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" />
            <span>Print record</span>
          </button>
        </div>

        <div className="gh-print">
          <Logo />
          <strong>Certificate verification record</strong>
        </div>

        <StatusBadge certificate status={cert.status} banner />

        {/* COMPACT IDENTITY BLOCK: Course, Recipient, Issue Date + Status Baseline */}
        <header className="space-y-1.5 break-inside-avoid">
          <h1 className="break-words">{course}</h1>
          <p className="text-base text-[#111827] break-words">
            Awarded to <strong>{name}</strong>
          </p>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-[#5B6472]">
            <span>Issued {date}</span>
            {cert.email && <span className="break-all">· {cert.email}</span>}
          </div>
        </header>

        <div className="gh-record-grid">
          {/* DOCUMENT PREVIEW */}
          <section className="gh-card gh-image-card">
            <div className="gh-document">
              {cert.certificate_image ? (
                <img src={cert.certificate_image!} alt={alt} />
              ) : (
                <span>
                  <ImageOff aria-hidden="true" />
                  <span>Certificate image not available yet</span>
                </span>
              )}
            </div>
            {cert.certificate_image && (
              <div className="gh-actions mt-4 gh-no-print">
                {downloadButton}
                <button
                  type="button"
                  className="gh-btn quiet"
                  aria-label={`Enlarge certificate image for ${course}`}
                  onClick={() => setEnlarged(true)}
                >
                  <Maximize2 size={16} aria-hidden="true" />
                  <span>Enlarge</span>
                </button>
              </div>
            )}
          </section>

          {/* EVIDENCE SIDEBAR: Credential Details & Issuer FIRST, Share Controls BELOW */}
          <aside className="gh-record-side gh-stack" ref={panel}>
            {/* 1. CREDENTIAL DETAILS & ISSUER (Authenticity Evidence First) */}
            <section className="gh-card gh-detail break-inside-avoid">
              <h2>Credential details</h2>
              <dl className="gh-pairs mt-4">
                <div>
                  <dt>Issuer</dt>
                  <dd className="font-semibold text-[#12326B]">GyanHub Pvt. Ltd.</dd>
                </div>
                <div>
                  <dt>Certificate code</dt>
                  <dd className="flex flex-wrap items-center gap-2">
                    <code className="font-mono text-sm font-semibold text-[#111827] bg-[#F7F9FC] border border-[#DCE3ED] px-2 py-1 rounded select-all break-all">
                      {cert.certificate_code}
                    </code>
                    <button
                      type="button"
                      className="gh-btn quiet"
                      aria-label={`Copy certificate code ${cert.certificate_code}`}
                      onClick={() => copy(cert.certificate_code, 'Certificate code copied')}
                    >
                      <Copy size={16} aria-hidden="true" />
                      <span>Copy code</span>
                    </button>
                  </dd>
                </div>
                {[
                  ['Learner', name],
                  ['Course', course],
                  ['Issued', date],
                  ['Duration', syllabus?.duration || 'Not specified'],
                ].map(([key, value]) => (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd className="break-words">{value}</dd>
                  </div>
                ))}
                <div>
                  <dt>Status</dt>
                  <dd>
                    <StatusBadge certificate status={cert.status} />
                  </dd>
                </div>
              </dl>
              {active && (
                <p className="gh-small mt-4 pt-3 border-t border-[#EEF2F7]">
                  Verified by GyanHub Pvt. Ltd. — the learner has met the completion requirements for this course.
                </p>
              )}
            </section>

            {/* 2. SHARE & EXPORT CONTROLS */}
            <section className="gh-card gh-share gh-no-print">
              <h2>Share this record</h2>
              <p className="text-xs font-mono text-[#5B6472] mt-1.5 break-all select-all">
                {shareUrl}
              </p>
              <div className="grid gap-2.5 mt-4">
                {active && (
                  <a
                    className="gh-btn primary"
                    href={linkedIn(cert, shareUrl)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Linkedin size={16} aria-hidden="true" />
                    <span>Add to LinkedIn</span>
                  </a>
                )}
                <button
                  type="button"
                  className="gh-btn"
                  onClick={() => copy(shareUrl, 'Verification link copied')}
                >
                  <Copy size={16} aria-hidden="true" />
                  <span>Copy verification link</span>
                </button>
                <button
                  type="button"
                  className="gh-btn quiet"
                  onClick={() => window.print()}
                >
                  <Printer size={16} aria-hidden="true" />
                  <span>Print or save as PDF</span>
                </button>
                <p className="text-xs text-[#5B6472] leading-snug">
                  To save as PDF, choose &ldquo;Save as PDF&rdquo; as the destination in your browser&apos;s print dialog.
                </p>
              </div>
            </section>

            {/* 3. QR VERIFICATION */}
            <figure className="gh-card gh-qr break-inside-avoid">
              <img src={qr} alt={`QR code linking to certificate ${cert.certificate_code}`} width="96" height="96" />
              <figcaption>Scan to open this verification record</figcaption>
              <a href={shareUrl} className="gh-small underline break-all">
                {shareUrl}
              </a>
            </figure>
          </aside>

          {(syllabus?.description || syllabus?.duration || cert.syllabus_pdf) && (
            <section className="gh-card gh-about gh-no-print">
              <h2>About this course</h2>
              {syllabus?.description && <p className="mt-3">{syllabus.description}</p>}
              {syllabus?.duration && (
                <p className="gh-muted mt-2">Duration · {syllabus.duration}</p>
              )}
              {cert.syllabus_pdf && (
                <a
                  className="gh-btn mt-4"
                  href={cert.syllabus_pdf}
                  target="_blank"
                  rel="noreferrer"
                >
                  <FileText size={16} aria-hidden="true" />
                  <span>View curriculum</span>
                </a>
              )}
            </section>
          )}
        </div>

        {certs.length > 1 && (
          <section className="gh-no-print pt-8 border-t border-[#DCE3ED]">
            <h2>More certificates from this learner</h2>
            <div className="gh-more mt-4">
              {certs.map((c) => (
                <Link
                  key={c.certificate_code}
                  className="gh-card"
                  href={certificatePath(c.certificate_code)}
                  aria-current={c.certificate_code === cert.certificate_code ? 'page' : undefined}
                >
                  <h3 className="break-words">{c.syllabus_name || 'Professional certification'}</h3>
                  <p className="text-xs font-mono text-[#5B6472] mt-1 break-all">{c.certificate_code}</p>
                  <p className="gh-small my-2">{displayDate(c.issue_date, 'month')}</p>
                  <StatusBadge certificate status={c.status} />
                </Link>
              ))}
            </div>
          </section>
        )}

        {enlarged && (
          <Modal
            title={`Certificate · ${course}`}
            subtitle={`Awarded to ${name} · ${cert.certificate_code}`}
            lightbox
            onClose={() => setEnlarged(false)}
            actions={downloadButton}
          >
            <img src={cert.certificate_image!} alt={alt} />
            {notice && <Toast notice={notice} />}
          </Modal>
        )}
        {!enlarged && <Toast notice={notice} />}
      </div>
    </div>
  );
}
