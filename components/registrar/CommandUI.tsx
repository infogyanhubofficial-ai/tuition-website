'use client';

import React from 'react';
import { Loader2, X } from 'lucide-react';

/**
 * Canonical GyanHub Command Center Design System Tokens
 * Shared across all /gh-command pages (ERP & Accounts, Orders, Batches,
 * Bookings & Leads, Certificates, Reviews, VAT, CRM, Email Management).
 */
export const COMMAND_THEME = {
  blue: '#1B3B8B',
  blueHover: '#142B6F',
  blueSoft: '#EEF3FC',
  orange: '#F37021',
  orangeHover: '#D95A12',
  orangeSoft: '#FFF4EB',
  orangeBorder: '#FFD8BA',
  bg: '#F4F7FC',
  border: '#DCE5F7',
  divider: '#EBF0FA',
  textPrimary: '#111827',
  textMuted: '#5A6A85',
} as const;

export function CommandBrandChip({ eyebrow }: { eyebrow?: string }) {
  return (
    <div className="inline-flex items-center gap-2 flex-wrap">
      <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#EEF3FC] border border-[#DCE5F7] px-2.5 py-1 text-[11px] font-extrabold tracking-tight text-[#1B3B8B]">
        <img
          src="/logo.png"
          alt="GyanHub"
          className="h-4 w-4 rounded object-contain shrink-0"
        />
        <span>GyanHub</span>
      </span>
      {eyebrow && (
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#B44209] bg-[#FFF4EB] border border-[#FFD8BA] px-2.5 py-0.5 rounded-md">
          {eyebrow}
        </span>
      )}
    </div>
  );
}

export function CommandPageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start sm:items-end justify-between gap-3 pb-4 border-b border-[#DCE5F7]">
      <div className="space-y-1 min-w-0">
        <CommandBrandChip eyebrow={eyebrow} />
        <h1 className="text-lg sm:text-2xl font-extrabold text-[#1B3B8B] tracking-tight truncate">
          {title}
        </h1>
        {subtitle && <p className="text-xs sm:text-sm text-[#5A6A85]">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function CommandCard({
  children,
  className = '',
  accentTop = false,
}: {
  children: React.ReactNode;
  className?: string;
  accentTop?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border border-[#DCE5F7] bg-white shadow-2xs ${
        accentTop ? 'border-t-4 border-t-[#F37021]' : ''
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function CommandTableCard({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-[#DCE5F7] bg-white overflow-x-auto shadow-2xs ${className}`}
    >
      {children}
    </div>
  );
}

export function CommandBadge({
  children,
  tone = 'blue',
  className = '',
}: {
  children: React.ReactNode;
  tone?: 'blue' | 'orange' | 'green' | 'amber' | 'red' | 'slate';
  className?: string;
}) {
  const styles: Record<string, string> = {
    blue: 'bg-[#EEF3FC] text-[#1B3B8B] border-[#DCE5F7]',
    orange: 'bg-[#FFF4EB] text-[#B44209] border-[#FFD8BA]',
    green: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    amber: 'bg-amber-50 text-amber-900 border-amber-200',
    red: 'bg-red-50 text-red-800 border-red-200',
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${styles[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function CommandButton({
  children,
  variant = 'primary',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'accent' | 'secondary' | 'ghost';
}) {
  const styles: Record<string, string> = {
    primary: 'bg-[#1B3B8B] hover:bg-[#142B6F] text-white border border-transparent',
    accent: 'bg-[#F37021] hover:bg-[#D95A12] text-white border border-transparent',
    secondary: 'bg-white hover:bg-[#F4F7FC] text-[#1B3B8B] border border-[#DCE5F7]',
    ghost: 'bg-transparent hover:bg-[#EEF3FC] text-[#1B3B8B] border border-transparent',
  };
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors disabled:opacity-50 ${styles[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function CommandInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full rounded-xl border border-[#DCE5F7] bg-white px-3 py-2 text-xs text-[#111827] placeholder:text-[#5A6A85]/70 focus:outline-none focus:ring-2 focus:ring-[#1B3B8B]/20 focus:border-[#1B3B8B] ${
        props.className || ''
      }`}
    />
  );
}

export function CommandTabs<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: Array<{ key: T; label: string; icon?: React.ReactNode }>;
  active: T;
  onChange: (key: T) => void;
}) {
  return (
    <div className="bg-white rounded-2xl border border-[#DCE5F7] p-2 flex items-center gap-1 overflow-x-auto shadow-2xs">
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          onClick={() => onChange(t.key)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
            active === t.key
              ? 'bg-[#1B3B8B] text-white shadow-2xs'
              : 'text-[#5A6A85] hover:bg-[#F4F7FC] hover:text-[#1B3B8B]'
          }`}
        >
          {t.icon}
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  );
}

export function CommandLoadingState({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center py-12 text-xs sm:text-sm font-bold text-[#1B3B8B]">
      <Loader2 className="animate-spin mr-2 text-[#F37021]" size={20} />
      <span>{label}</span>
    </div>
  );
}

export function CommandEmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-[#DCE5F7] bg-white p-8 text-center space-y-2">
      <div className="text-sm font-bold text-[#1B3B8B]">{title}</div>
      {description && <p className="text-xs text-[#5A6A85] max-w-md mx-auto">{description}</p>}
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

export function CommandModal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'max-w-2xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[10060] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div
        className={`bg-white rounded-2xl border border-[#DCE5F7] shadow-2xl w-full ${maxWidthClass} max-h-[92vh] flex flex-col overflow-hidden`}
      >
        <div className="px-5 py-3.5 bg-[#1B3B8B] text-white flex items-center justify-between shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold truncate">{title}</h2>
            {subtitle && <p className="text-xs text-blue-100 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg hover:bg-white/10 text-white"
          >
            <X size={17} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-[#F4F7FC]/40">{children}</div>
      </div>
    </div>
  );
}
