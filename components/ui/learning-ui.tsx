'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Clock, Info, X, type LucideIcon } from 'lucide-react';
import type { PublicCertificate } from '@/lib/certificate';
import './learning-ui.css';

export const logo =
  'https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/LOGO_BG_REMOVED.png';
export function Logo() {
  return <img className="gh-logo" src={logo} alt="GyanHub" width="128" height="44" />;
}
export function displayDate(
  value?: string | Date | null,
  style: 'long' | 'short' | 'month' = 'short',
) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime())
    ? date.toLocaleDateString('en-US', {
        month: style === 'short' ? 'short' : 'long',
        year: 'numeric',
        day: style === 'month' ? undefined : 'numeric',
      })
    : 'Date not available';
}
export function linkedIn(cert: PublicCertificate, url: string) {
  const params = new URLSearchParams({
    startTask: 'CERTIFICATION_NAME',
    organizationName: 'GyanHub',
    name: cert.syllabus_name || 'Professional certification',
    certId: cert.certificate_code,
    certUrl: url,
  });
  const date = new Date(cert.issue_date || '');
  if (Number.isFinite(date.getTime())) {
    params.set('issueYear', String(date.getUTCFullYear()));
    params.set('issueMonth', String(date.getUTCMonth() + 1));
  }
  return 'https://www.linkedin.com/dashboard/add?' + params;
}
export function StatusBadge({
  status,
  banner = false,
  certificate = false,
}: {
  status?: string | null;
  banner?: boolean;
  certificate?: boolean;
}) {
  const value = (status || '').trim();
  const key = value.toLowerCase();
  let tone = 'neutral',
    Icon = Info;
  let label = value ? value[0].toUpperCase() + value.slice(1) : 'Status unspecified';
  if (key === 'active' || (!banner && !certificate && ['confirmed', 'verified'].includes(key))) {
    tone = 'success';
    Icon = CheckCircle2;
    if (banner) label = 'Verified in GyanHub records';
  } else if (key === 'suspended' || (!banner && key === 'rejected')) {
    tone = 'danger';
    Icon = AlertCircle;
    if (banner) label = 'This certificate is suspended';
  } else if (!banner && ['processing', 'pending'].includes(key)) {
    tone = 'pending';
    Icon = Clock;
  }
  return (
    <span className={'gh-status gh-' + tone + (banner ? ' gh-banner' : '')}>
      <Icon size={16} aria-hidden />
      {label}
    </span>
  );
}
export function EmptyState({
  icon: Icon = Info,
  title,
  children,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="gh-card gh-empty">
      <span className="gh-icon">
        <Icon aria-hidden />
      </span>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}
export type Notice = { message: string; type: 'success' | 'error' };
export function useNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(id);
  }, [notice]);
  return {
    notice,
    notify: (message: string, type: Notice['type'] = 'success') => setNotice({ message, type }),
  };
}
export function Toast({ notice }: { notice: Notice | null }) {
  const Icon = notice?.type === 'error' ? AlertCircle : CheckCircle2;
  return notice ? (
    <div
      role="status"
      className={'gh-toast gh-' + (notice.type === 'error' ? 'danger' : 'success')}
    >
      <Icon size={18} />
      {notice.message}
    </div>
  ) : null;
}
export function Modal({
  title,
  children,
  onClose,
  lightbox = false,
  actions,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  lightbox?: boolean;
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const node = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    node.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      node.close();
      document.body.style.overflow = overflow;
      previous?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby={id}
      className={'gh-modal' + (lightbox ? ' gh-lightbox' : '')}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="gh-modal-inner">
        <div className="gh-row">
          <h2 id={id}>{title}</h2>
          <div className="gh-actions">
            {actions}
            <button autoFocus className="gh-btn" onClick={onClose} aria-label={'Close ' + title}>
              <X size={16} />
              Close
            </button>
          </div>
        </div>
        {children}
      </div>
    </dialog>
  );
}
