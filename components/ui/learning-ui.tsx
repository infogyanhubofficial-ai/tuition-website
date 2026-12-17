'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Clock, Info, X, type LucideIcon } from 'lucide-react';
import type { PublicCertificate } from '@/lib/certificate';
import './learning-ui.css';

export const logo =
  'https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/LOGO_BG_REMOVED.png';

export function Logo({ compact = false }: { compact?: boolean }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span className="inline-flex items-center gap-2 font-bold tracking-tight text-[#12326B] select-none">
        <span
          aria-hidden="true"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#12326B] text-white text-sm font-bold"
        >
          G
        </span>
        {!compact && (
          <span className="text-[18px] leading-none">
            Gyan<span className="text-[#B44209]">Hub</span>
          </span>
        )}
      </span>
    );
  }

  return (
    <img
      className="gh-logo"
      src={logo}
      alt="GyanHub"
      width={128}
      height={40}
      onError={() => setFailed(true)}
    />
  );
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
      <Icon size={16} aria-hidden="true" />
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
      <span className="gh-icon" aria-hidden="true">
        <Icon aria-hidden="true" />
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
    const id = setTimeout(() => setNotice(null), 4000);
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
      aria-live="polite"
      className={'gh-toast gh-' + (notice.type === 'error' ? 'danger' : 'success')}
    >
      <Icon size={18} aria-hidden="true" />
      <span>{notice.message}</span>
    </div>
  ) : null;
}

export function Modal({
  open = true,
  ...props
}: {
  open?: boolean;
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  lightbox?: boolean;
  size?: 'sm' | 'md' | 'lg';
  actions?: ReactNode;
  leadingAction?: ReactNode;
}) {
  if (!open) return null;
  return <ModalInner {...props} />;
}

function ModalInner({
  title,
  subtitle,
  children,
  onClose,
  lightbox = false,
  size = 'md',
  actions,
  leadingAction,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  lightbox?: boolean;
  size?: 'sm' | 'md' | 'lg';
  actions?: ReactNode;
  leadingAction?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousRef = useRef<HTMLElement | null>(null);
  const unmountingRef = useRef(false);
  const backdropDownRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const id = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    unmountingRef.current = false;
    if (!previousRef.current && document.activeElement instanceof HTMLElement) {
      previousRef.current = document.activeElement;
    }
    if (!node.open) {
      node.showModal();
    }
    closeBtnRef.current?.focus({ preventScroll: true });
    return () => {
      unmountingRef.current = true;
      if (node.open) node.close();
      const prev = previousRef.current;
      if (prev && prev.isConnected && typeof prev.focus === 'function') {
        prev.focus({ preventScroll: true });
      }
    };
  }, []);

  const sizeClass = lightbox
    ? ' gh-lightbox'
    : size === 'sm'
      ? ' gh-modal-sm'
      : size === 'lg'
        ? ' gh-modal-lg'
        : '';

  return (
    <dialog
      ref={ref}
      aria-modal="true"
      aria-labelledby={id}
      className={'gh-modal print:hidden' + sizeClass}
      onCancel={(e) => {
        e.preventDefault();
        onCloseRef.current();
      }}
      onClose={() => {
        if (!unmountingRef.current) onCloseRef.current();
      }}
      onPointerDown={(e) => {
        backdropDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropDownRef.current && e.target === e.currentTarget) {
          onCloseRef.current();
        }
        backdropDownRef.current = false;
      }}
    >
      <div className="gh-modal-head">
        <div className="flex items-center gap-2 min-w-0">
          {leadingAction}
          <div className="min-w-0">
            <h2 id={id}>{title}</h2>
            {subtitle && <p className="text-xs text-[#5B6472] mt-0.5">{subtitle}</p>}
          </div>
        </div>
        <div className="gh-actions shrink-0">
          {actions}
          <button
            ref={closeBtnRef}
            type="button"
            className="gh-btn"
            onClick={onClose}
            aria-label={'Close ' + title}
          >
            <X size={16} aria-hidden="true" />
            <span>Close</span>
          </button>
        </div>
      </div>
      <div className="gh-modal-body">{children}</div>
    </dialog>
  );
}
