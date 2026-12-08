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
import { certificatePath, certificateImageUrl, type PublicCertificate } from '@/lib/certificate';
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
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify('Copied to clipboard');
    } catch {
      notify('Copy failed. Please try again.', 'error');
    }
  }
  async function download() {
    setDownloading(true);
    try {
      const response = await fetch(certificateImageUrl(cert.certificate_image));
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
    <button className="gh-btn" disabled={downloading} onClick={download}>
      {downloading ? <Loader2 className="animate-spin" /> : <Download />}Download
    </button>
  );
  return (
    <div className="gh-ui gh-record">
      <div className="gh-wrap gh-stack">
        <div className="gh-row gh-no-print">
          <Link href="/certificate" className="gh-btn quiet">
            <ArrowLeft />
            Back to certificate search
          </Link>
          <button className="gh-btn" onClick={() => window.print()}>
            <Printer />
            Print
          </button>
        </div>
        <div className="gh-print">
          <Logo />
          <strong>Certificate verification record</strong>
        </div>
        <StatusBadge certificate status={cert.status} banner />
        <header>
          <h1>{course}</h1>
          <p className="mt-2">
            Awarded to <strong>{name}</strong>
          </p>
          <p className="gh-small">
            {date} · {cert.maskedEmail}
          </p>
        </header>
        <div className="gh-record-grid">
          <section className="gh-card gh-image-card">
            <div className="gh-document">
              {cert.certificate_image ? (
                <img src={certificateImageUrl(cert.certificate_image)} alt={alt} />
              ) : (
                <span>
                  <ImageOff />
                  Certificate image not available yet
                </span>
              )}
            </div>
            {cert.certificate_image && (
              <div className="gh-actions mt-4 gh-no-print">
                {downloadButton}
                <button className="gh-btn quiet" onClick={() => setEnlarged(true)}>
                  <Maximize2 />
                  Enlarge
                </button>
              </div>
            )}
          </section>
          <aside className="gh-record-side gh-stack" ref={panel}>
            <section className="gh-card gh-share gh-no-print">
              <h2>Share this record</h2>
              <div className="grid gap-2 mt-4">
                {active && (
                  <a
                    className="gh-btn primary"
                    href={linkedIn(cert, shareUrl)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Linkedin />
                    Add to LinkedIn
                  </a>
                )}
                <button className="gh-btn" onClick={() => copy(shareUrl)}>
                  <Copy />
                  Copy verification link
                </button>
                <button className="gh-btn quiet" onClick={() => window.print()}>
                  <Printer />
                  Save as PDF
                </button>
              </div>
            </section>
            <section className="gh-card gh-detail">
              <h2>Credential details</h2>
              <dl className="gh-pairs mt-4">
                {[
                  ['Learner', name],
                  ['Course', course],
                  ['Issued', date],
                  ['Duration', syllabus?.duration || 'Not specified'],
                ].map(([key, value]) => (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
                <div>
                  <dt>Status</dt>
                  <dd>
                    <StatusBadge certificate status={cert.status} />
                  </dd>
                </div>
                <div>
                  <dt>Certificate code</dt>
                  <dd>
                    <code>{cert.certificate_code}</code>
                    <button
                      className="gh-btn quiet"
                      aria-label="Copy certificate code"
                      onClick={() => copy(cert.certificate_code)}
                    >
                      <Copy />
                    </button>
                  </dd>
                </div>
              </dl>
            </section>
            <figure className="gh-card gh-qr">
              <img src={qr} alt="QR code for this certificate" width="96" height="96" />
              <figcaption>Scan to open this record</figcaption>
              <a href={shareUrl} className="gh-small underline">
                {shareUrl}
              </a>
            </figure>
            <section className="gh-card gh-issuer">
              <Logo />
              <h2>Issuer</h2>
              <p>GyanHub Pvt. Ltd</p>
              {active && (
                <p className="gh-small mt-2">
                  The learner has met the requirements for this course.
                </p>
              )}
            </section>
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
                  <FileText />
                  View curriculum
                </a>
              )}
            </section>
          )}
        </div>
        {certs.length > 1 && (
          <section className="gh-no-print">
            <h2>More certificates from this learner</h2>
            <div className="gh-more mt-4">
              {certs.map((c) => (
                <Link
                  key={c.certificate_code}
                  className="gh-card"
                  href={certificatePath(c.certificate_code)}
                  aria-current={c.certificate_code === cert.certificate_code ? 'page' : undefined}
                >
                  <h3>{c.syllabus_name || 'Professional certification'}</h3>
                  <p className="gh-small my-2">{displayDate(c.issue_date, 'month')}</p>
                  <StatusBadge certificate status={c.status} />
                </Link>
              ))}
            </div>
          </section>
        )}
        {enlarged && (
          <Modal
            title="Certificate image"
            lightbox
            onClose={() => setEnlarged(false)}
            actions={downloadButton}
          >
            <img src={certificateImageUrl(cert.certificate_image)} alt={alt} />
            {notice && <Toast notice={notice} />}
          </Modal>
        )}
        {!enlarged && <Toast notice={notice} />}
      </div>
    </div>
  );
}
