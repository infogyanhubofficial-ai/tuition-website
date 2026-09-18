'use client';

import React, {
  useState,
  useMemo,
  useEffect,
  useCallback,
  useRef,
} from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import {
  Search,
  Plus,
  AlertCircle,
  CheckCircle2,
  XCircle,
  Clock,
  Eye,
  Edit2,
  X,
  Check,
  RefreshCw,
  Ban,
  Pencil,
  TrendingUp,
  TrendingDown,
  Minus,
  Wallet,
  Receipt,
  BellRing,
  ExternalLink,
  StickyNote,
  Link2,
  FileText,
  Info,
  ChevronDown,
  Lock,
} from 'lucide-react';

// Initialize Supabase client
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

const VAT_RATE = 0.13;

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

type BillType =
  | 'Online Course'
  | 'Physical Course'
  | 'Services'
  | 'Engineering Services';

type PaymentStatus = 'paid' | 'unpaid' | 'cancelled';

interface Bill {
  id: number;
  bill_no: string;
  date: string;
  customer_name: string;
  customer_email?: string;
  customer_pan_vat?: string;
  customer_contact?: string;
  description: string;
  type: BillType;
  unit_price: number;
  quantity: number;
  discount_percent: number;
  taxable_amount: number;
  grand_total: number;
  payment_status: PaymentStatus;
  unverified_payment_amount: number;
  verified_paid_amount: number;
  payment_screenshot_url?: string;
  reference?: string;
  remarks?: string;
  created_at: string;
  updated_at: string;
  cancelled_at?: string;
}

interface BillFormData {
  customer_name: string;
  customer_email?: string;
  customer_pan_vat?: string;
  customer_contact?: string;
  description: string;
  type: BillType;
  unit_price: number;
  quantity: number;
  discount_percent?: number;
  reference_name?: string;
  reference_contact?: string;
  remarks?: string;
}

interface SyllabusOption {
  id: number;
  name: string;
}

interface Toast {
  id: number;
  tone: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
}

const emptyFormData: BillFormData = {
  customer_name: '',
  customer_email: '',
  customer_pan_vat: '',
  customer_contact: '',
  description: '',
  type: 'Services',
  unit_price: 0,
  quantity: 1,
  discount_percent: 0,
  reference_name: '',
  reference_contact: '',
  remarks: '',
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function parseReference(reference?: string): { name: string; contact: string } {
  if (!reference) return { name: '', contact: '' };
  const parts = reference.split('||').map((p) => p.trim());
  return { name: parts[0] || '', contact: parts[1] || '' };
}

function buildReference(name?: string, contact?: string): string | null {
  const n = (name || '').trim();
  const c = (contact || '').trim();
  if (!n && !c) return null;
  return `${n} || ${c}`;
}

// payment_screenshot_url holds either a link or, when there is no screenshot,
// a free-text record of the payment. This tells the two apart.
function isLink(value?: string): boolean {
  return /^https?:\/\//i.test((value || '').trim());
}

function proofOf(bill: Bill): { link: string; note: string; has: boolean } {
  const raw = (bill.payment_screenshot_url || '').trim();
  const link = isLink(raw) ? raw : '';
  return { link, note: link ? '' : raw, has: !!raw };
}

// Manual payment corrections are logged in this browser so the person making
// them can see what was changed and why. It is a working record, not a
// server-side audit trail.
interface AdjustmentRecord {
  bill_no: string;
  previous_amount: number;
  new_amount: number;
  reason: string;
  note: string;
  updated_by: string;
  at: string;
}

const ADJUST_LOG_KEY = 'gh_payment_adjustments';

function readAdjustments(billNo?: string): AdjustmentRecord[] {
  try {
    const all: AdjustmentRecord[] = JSON.parse(
      window.localStorage.getItem(ADJUST_LOG_KEY) || '[]'
    );
    return billNo ? all.filter((a) => a.bill_no === billNo) : all;
  } catch {
    return [];
  }
}

function recordAdjustment(entry: AdjustmentRecord) {
  try {
    const all = readAdjustments();
    all.unshift(entry);
    window.localStorage.setItem(
      ADJUST_LOG_KEY,
      JSON.stringify(all.slice(0, 200))
    );
  } catch {
    /* storage unavailable — the correction itself is already saved */
  }
}

function toISODateInput(d: Date): string {
  const tzOffset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tzOffset).toISOString().split('T')[0];
}

function rangeFromDays(days: number) {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - (days - 1));
  return { start: toISODateInput(start), end: toISODateInput(end) };
}

function startOfDay(iso: string) {
  const d = new Date(iso);
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfDay(iso: string) {
  const d = new Date(iso);
  d.setHours(23, 59, 59, 999);
  return d;
}

function npr(n: number): string {
  return `NPR ${Math.round(n).toLocaleString('en-IN')}`;
}

function compactNpr(n: number): string {
  if (Math.abs(n) >= 10000000) return `${(n / 10000000).toFixed(1)}Cr`;
  if (Math.abs(n) >= 100000) return `${(n / 100000).toFixed(1)}L`;
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(0)}k`;
  return `${Math.round(n)}`;
}

function outstandingOf(bill: Bill): number {
  if (bill.payment_status === 'cancelled') return 0;
  return Math.max(0, bill.grand_total - bill.verified_paid_amount);
}

function ageInDays(iso?: string): number {
  if (!iso) return 0;
  const diff = Date.now() - new Date(iso).getTime();
  return Math.max(0, Math.floor(diff / 86400000));
}

function ageLabel(iso?: string): string {
  const d = ageInDays(iso);
  if (d === 0) return 'today';
  if (d === 1) return '1 day old';
  return `${d} days old`;
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });
}

// Mirrors the totals the database computes, so the form can preview them live.
function computeTotals(unitPrice: number, quantity: number, discountPct: number) {
  const gross = (Number(unitPrice) || 0) * (Number(quantity) || 0);
  const discount = gross * ((Number(discountPct) || 0) / 100);
  const taxable = gross - discount;
  const vat = taxable * VAT_RATE;
  return { gross, discount, taxable, vat, grandTotal: taxable + vat };
}

/* ------------------------------------------------------------------ */
/* Primitives                                                          */
/* ------------------------------------------------------------------ */

const StatusBadge = ({ status }: { status: PaymentStatus }) => {
  const styles: Record<PaymentStatus, string> = {
    paid: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    unpaid: 'bg-amber-50 text-amber-700 ring-amber-200',
    cancelled: 'bg-slate-100 text-slate-500 ring-slate-200',
  };
  const icons: Record<PaymentStatus, React.ReactNode> = {
    paid: <CheckCircle2 className="w-3.5 h-3.5" />,
    unpaid: <Clock className="w-3.5 h-3.5" />,
    cancelled: <XCircle className="w-3.5 h-3.5" />,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ring-1 ${styles[status]}`}
    >
      {icons[status]}
      <span className="capitalize">{status}</span>
    </span>
  );
};

const TypeBadge = ({ type }: { type: string }) => {
  const colors: Record<string, string> = {
    'Online Course': 'bg-sky-50 text-sky-700 ring-sky-200',
    'Physical Course': 'bg-violet-50 text-violet-700 ring-violet-200',
    Services: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
    'Engineering Services': 'bg-teal-50 text-teal-700 ring-teal-200',
  };
  return (
    <span
      className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-medium ring-1 whitespace-nowrap ${
        colors[type] || 'bg-slate-50 text-slate-600 ring-slate-200'
      }`}
    >
      {type}
    </span>
  );
};

const Modal = ({
  open,
  onClose,
  children,
  width = 'max-w-2xl',
  labelledBy,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  width?: string;
  labelledBy?: string;
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px] gh-fade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={`bg-white rounded-2xl shadow-xl shadow-slate-900/10 w-full ${width} max-h-[92vh] overflow-hidden flex flex-col gh-pop`}
      >
        {children}
      </div>
    </div>
  );
};

const ToastStack = ({
  toasts,
  onDismiss,
}: {
  toasts: Toast[];
  onDismiss: (id: number) => void;
}) => (
  <div className="fixed bottom-6 right-6 z-[60] flex flex-col gap-2 w-[min(22rem,calc(100vw-3rem))]">
    {toasts.map((t) => {
      const tone = {
        success: 'border-emerald-200 bg-white text-emerald-700',
        error: 'border-red-200 bg-white text-red-700',
        info: 'border-sky-200 bg-white text-sky-700',
      }[t.tone];
      const Icon = {
        success: CheckCircle2,
        error: XCircle,
        info: Info,
      }[t.tone];
      return (
        <div
          key={t.id}
          role="status"
          className={`gh-slide flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg shadow-slate-900/5 ${tone}`}
        >
          <Icon className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">{t.title}</p>
            {t.detail && (
              <p className="text-xs text-slate-500 mt-0.5">{t.detail}</p>
            )}
          </div>
          <button
            onClick={() => onDismiss(t.id)}
            className="p-1 -m-1 text-slate-400 hover:text-slate-600 rounded"
            aria-label="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    })}
  </div>
);

/* ------------------------------------------------------------------ */
/* KPI cards                                                           */
/* ------------------------------------------------------------------ */

const Trend = ({ change }: { change: number | null }) => {
  if (change === null) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-400">
        <Minus className="w-3 h-3" />
        no prior data
      </span>
    );
  }
  const up = change >= 0;
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium ${
        up ? 'text-emerald-600' : 'text-red-600'
      }`}
    >
      {up ? (
        <TrendingUp className="w-3 h-3" />
      ) : (
        <TrendingDown className="w-3 h-3" />
      )}
      {up ? '+' : ''}
      {change.toFixed(1)}%
    </span>
  );
};

const KpiCard = ({
  icon: Icon,
  label,
  value,
  footnote,
  change,
  accent,
  emphasis = false,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  footnote?: string;
  change?: number | null;
  accent: string;
  emphasis?: boolean;
}) => (
  <div
    className={`rounded-2xl border p-5 transition-shadow hover:shadow-md hover:shadow-slate-900/5 ${
      emphasis
        ? 'border-amber-200 bg-amber-50/60'
        : 'border-slate-200 bg-white'
    }`}
  >
    <div className="flex items-center gap-2.5 mb-3">
      <span className={`grid place-items-center w-8 h-8 rounded-lg ${accent}`}>
        <Icon className="w-4 h-4" />
      </span>
      <p className="text-sm font-medium text-slate-600">{label}</p>
    </div>
    <p className="text-[26px] leading-none font-semibold tracking-tight text-slate-900 tabular-nums">
      {value}
    </p>
    <div className="flex items-center gap-2 mt-3 min-h-[18px]">
      {change !== undefined && <Trend change={change} />}
      {footnote && (
        <span className="text-xs text-slate-500 truncate">{footnote}</span>
      )}
    </div>
  </div>
);

/* ------------------------------------------------------------------ */
/* Revenue chart (dependency-free SVG)                                 */
/* ------------------------------------------------------------------ */

interface Bucket {
  label: string;
  billed: number;
  collected: number;
}

const RevenueChart = ({ buckets }: { buckets: Bucket[] }) => {
  const [hover, setHover] = useState<number | null>(null);

  const W = 760;
  const H = 240;
  const pad = { t: 16, r: 16, b: 28, l: 52 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;

  const max = Math.max(
    1,
    ...buckets.map((b) => Math.max(b.billed, b.collected))
  );
  const niceMax = Math.ceil(max / 1000) * 1000 || 1000;

  const x = (i: number) =>
    pad.l + (buckets.length === 1 ? innerW / 2 : (i * innerW) / (buckets.length - 1));
  const y = (v: number) => pad.t + innerH - (v / niceMax) * innerH;

  const line = (key: 'billed' | 'collected') =>
    buckets.map((b, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(b[key])}`).join(' ');

  const area = (key: 'billed' | 'collected') =>
    `${line(key)} L${x(buckets.length - 1)},${pad.t + innerH} L${x(0)},${
      pad.t + innerH
    } Z`;

  const gridVals = [0, 0.25, 0.5, 0.75, 1].map((f) => f * niceMax);
  const labelEvery = Math.ceil(buckets.length / 8);

  if (buckets.length === 0) {
    return (
      <div className="h-[240px] grid place-items-center text-sm text-slate-500">
        No bills in this period yet.
      </div>
    );
  }

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-[240px]"
        role="img"
        aria-label="Billed and collected amounts over the selected period"
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id="gh-billed" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="gh-collected" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#059669" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#059669" stopOpacity="0" />
          </linearGradient>
        </defs>

        {gridVals.map((v, i) => (
          <g key={i}>
            <line
              x1={pad.l}
              x2={W - pad.r}
              y1={y(v)}
              y2={y(v)}
              stroke="#e2e8f0"
              strokeWidth="1"
            />
            <text
              x={pad.l - 8}
              y={y(v) + 4}
              textAnchor="end"
              className="fill-slate-400"
              fontSize="10"
            >
              {compactNpr(v)}
            </text>
          </g>
        ))}

        <path d={area('billed')} fill="url(#gh-billed)" />
        <path d={area('collected')} fill="url(#gh-collected)" />
        <path
          d={line('billed')}
          fill="none"
          stroke="#2563eb"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path
          d={line('collected')}
          fill="none"
          stroke="#059669"
          strokeWidth="2"
          strokeDasharray="5 4"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {buckets.map((b, i) => (
          <g key={i}>
            {i % labelEvery === 0 && (
              <text
                x={x(i)}
                y={H - 8}
                textAnchor="middle"
                className="fill-slate-400"
                fontSize="10"
              >
                {b.label}
              </text>
            )}
            <rect
              x={x(i) - innerW / (buckets.length * 2 || 1) - 2}
              y={pad.t}
              width={innerW / (buckets.length || 1) + 4}
              height={innerH}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
            />
            {hover === i && (
              <>
                <line
                  x1={x(i)}
                  x2={x(i)}
                  y1={pad.t}
                  y2={pad.t + innerH}
                  stroke="#94a3b8"
                  strokeWidth="1"
                />
                <circle cx={x(i)} cy={y(b.billed)} r="4" fill="#2563eb" />
                <circle cx={x(i)} cy={y(b.collected)} r="4" fill="#059669" />
              </>
            )}
          </g>
        ))}
      </svg>

      {hover !== null && (
        <div
          className="pointer-events-none absolute top-2 rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-md text-xs"
          style={{
            left: `clamp(0px, ${(x(hover) / W) * 100}% - 70px, calc(100% - 150px))`,
          }}
        >
          <p className="font-semibold text-slate-900 mb-1">
            {buckets[hover].label}
          </p>
          <p className="text-slate-600">
            <span className="inline-block w-2 h-2 rounded-full bg-blue-600 mr-1.5" />
            Billed {npr(buckets[hover].billed)}
          </p>
          <p className="text-slate-600">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-600 mr-1.5" />
            Collected {npr(buckets[hover].collected)}
          </p>
        </div>
      )}
    </div>
  );
};

const StatusBreakdown = ({
  paid,
  unpaid,
  cancelled,
  paidAmt,
  unpaidAmt,
}: {
  paid: number;
  unpaid: number;
  cancelled: number;
  paidAmt: number;
  unpaidAmt: number;
}) => {
  const total = paid + unpaid + cancelled || 1;
  const rows = [
    { label: 'Paid', count: paid, amount: paidAmt, color: 'bg-emerald-500' },
    { label: 'Unpaid', count: unpaid, amount: unpaidAmt, color: 'bg-amber-500' },
    { label: 'Cancelled', count: cancelled, amount: null, color: 'bg-slate-300' },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
        {rows.map(
          (r) =>
            r.count > 0 && (
              <div
                key={r.label}
                className={r.color}
                style={{ width: `${(r.count / total) * 100}%` }}
              />
            )
        )}
      </div>
      <div className="flex flex-col gap-3">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center gap-3 text-sm">
            <span className={`w-2.5 h-2.5 rounded-full ${r.color}`} />
            <span className="text-slate-600">{r.label}</span>
            <span className="ml-auto tabular-nums font-medium text-slate-900">
              {r.count}
            </span>
            <span className="w-28 text-right tabular-nums text-xs text-slate-500">
              {r.amount !== null ? npr(r.amount) : '—'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Action centre                                                       */
/* ------------------------------------------------------------------ */

const ActionCenter = ({
  bills,
  processing,
  onVerify,
  onReject,
  onViewProof,
}: {
  bills: Bill[];
  processing: string | null;
  onVerify: (bill: Bill) => void;
  onReject: (bill: Bill) => void;
  onViewProof: (bill: Bill) => void;
}) => {
  const pending = bills
    .filter((b) => b.unverified_payment_amount > 0)
    .sort((a, b) => +new Date(a.updated_at) - +new Date(b.updated_at));

  if (pending.length === 0) return null;

  const total = pending.reduce((s, b) => s + b.unverified_payment_amount, 0);
  const oldest = Math.max(...pending.map((b) => ageInDays(b.updated_at)));

  return (
    <section className="rounded-2xl border border-amber-300 bg-white overflow-hidden shadow-sm shadow-amber-900/5 mb-6">
      <header className="flex flex-wrap items-center gap-3 px-5 py-4 bg-amber-50 border-b border-amber-200">
        <span className="grid place-items-center w-9 h-9 rounded-lg bg-amber-500 text-white">
          <BellRing className="w-4 h-4" />
        </span>
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {pending.length} payment{pending.length > 1 ? 's' : ''} need
            verification
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {npr(total)} submitted · oldest waiting {oldest} day
            {oldest === 1 ? '' : 's'}
          </p>
        </div>
      </header>

      <ul className="divide-y divide-slate-100">
        {pending.map((bill) => {
          const busy = processing === `verify-${bill.id}`;
          const hasProof = proofOf(bill).has;
          return (
            <li
              key={bill.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-3 hover:bg-amber-50/40"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900 text-sm">
                    {bill.bill_no}
                  </span>
                  <TypeBadge type={bill.type} />
                  {ageInDays(bill.updated_at) >= 3 && (
                    <span className="text-[11px] font-medium text-red-600 bg-red-50 ring-1 ring-red-200 px-1.5 py-0.5 rounded">
                      {ageLabel(bill.updated_at)}
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-600 truncate mt-0.5">
                  {bill.customer_name} · submitted {ageLabel(bill.updated_at)}
                </p>
              </div>

              <div className="text-right">
                <p className="text-base font-semibold text-slate-900 tabular-nums">
                  {npr(bill.unverified_payment_amount)}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">
                  of {npr(bill.grand_total)}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => onViewProof(bill)}
                  disabled={!hasProof}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
                  title={hasProof ? 'View payment proof' : 'No proof recorded'}
                >
                  <FileText className="w-4 h-4" />
                  Proof
                </button>
                <button
                  onClick={() => onVerify(bill)}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60"
                >
                  {busy ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  Verify
                </button>
                <button
                  onClick={() => onReject(bill)}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60"
                >
                  <X className="w-4 h-4" />
                  Reject
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

/* ------------------------------------------------------------------ */
/* Filter toolbar                                                      */
/* ------------------------------------------------------------------ */

const DATE_PRESETS = [
  { id: '7', label: 'Last 7 days' },
  { id: '30', label: 'Last 30 days' },
  { id: '90', label: 'Last 90 days' },
  { id: 'month', label: 'This month' },
  { id: 'all', label: 'All time' },
  { id: 'custom', label: 'Custom range' },
];

const FilterToolbar = ({
  search,
  onSearch,
  status,
  onStatus,
  type,
  onType,
  preset,
  onPreset,
  range,
  onRange,
  counts,
  onClear,
  dirty,
}: {
  search: string;
  onSearch: (v: string) => void;
  status: string;
  onStatus: (v: string) => void;
  type: string;
  onType: (v: string) => void;
  preset: string;
  onPreset: (v: string) => void;
  range: { start: string; end: string };
  onRange: (r: { start: string; end: string }) => void;
  counts: Record<string, number>;
  onClear: () => void;
  dirty: boolean;
}) => {
  const chips = [
    { id: 'all', label: 'All' },
    { id: 'unpaid', label: 'Unpaid' },
    { id: 'pending', label: 'Awaiting verification' },
    { id: 'paid', label: 'Paid' },
    { id: 'cancelled', label: 'Cancelled' },
  ];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 mb-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="search"
            placeholder="Search bill number, customer, description or PAN"
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none"
          />
        </div>

        <div className="relative">
          <select
            value={preset}
            onChange={(e) => onPreset(e.target.value)}
            className="appearance-none pl-3 pr-8 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
          >
            {DATE_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        </div>

        <div className="relative">
          <select
            value={type}
            onChange={(e) => onType(e.target.value)}
            className="appearance-none pl-3 pr-8 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
          >
            <option value="all">All types</option>
            <option value="Online Course">Online Course</option>
            <option value="Physical Course">Physical Course</option>
            <option value="Services">Services</option>
            <option value="Engineering Services">Engineering Services</option>
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        </div>

        {dirty && (
          <button
            onClick={onClear}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
            Clear filters
          </button>
        )}
      </div>

      {preset === 'custom' && (
        <div className="flex items-center gap-2 mt-3">
          <input
            type="date"
            value={range.start}
            onChange={(e) => onRange({ ...range, start: e.target.value })}
            className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
          />
          <span className="text-sm text-slate-400">to</span>
          <input
            type="date"
            value={range.end}
            onChange={(e) => onRange({ ...range, end: e.target.value })}
            className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-slate-100">
        {chips.map((c) => {
          const active = status === c.id;
          return (
            <button
              key={c.id}
              onClick={() => onStatus(c.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {c.label}
              <span
                className={`tabular-nums text-xs ${
                  active ? 'text-blue-100' : 'text-slate-400'
                }`}
              >
                {counts[c.id] ?? 0}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Bills table                                                         */
/* ------------------------------------------------------------------ */

const SkeletonRows = ({ rows = 6 }: { rows?: number }) => (
  <>
    {Array.from({ length: rows }).map((_, i) => (
      <tr key={i} className="animate-pulse">
        {Array.from({ length: 8 }).map((__, j) => (
          <td key={j} className="px-4 py-3">
            <div
              className="h-3 rounded bg-slate-100"
              style={{ width: j === 1 ? '70%' : j === 7 ? '60%' : '55%' }}
            />
          </td>
        ))}
      </tr>
    ))}
  </>
);

const BillsTable = ({
  bills,
  isLoading,
  onViewBill,
  onEditBill,
  onCancelBill,
  onAdjustPaid,
}: {
  bills: Bill[];
  isLoading: boolean;
  onViewBill: (billNo: string) => void;
  onEditBill: (bill: Bill) => void;
  onCancelBill: (bill: Bill) => void;
  onAdjustPaid: (bill: Bill) => void;
}) => (
  <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
            <th className="px-4 py-2.5 text-left text-xs font-semibold">Bill</th>
            <th className="px-4 py-2.5 text-left text-xs font-semibold">
              Customer
            </th>
            <th className="px-4 py-2.5 text-left text-xs font-semibold">Type</th>
            <th className="px-4 py-2.5 text-left text-xs font-semibold">Date</th>
            <th className="px-4 py-2.5 text-right text-xs font-semibold">
              Total
            </th>
            <th className="px-4 py-2.5 text-right text-xs font-semibold">Paid</th>
            <th className="px-4 py-2.5 text-right text-xs font-semibold">
              Outstanding
            </th>
            <th className="px-4 py-2.5 text-left text-xs font-semibold">
              Status
            </th>
            <th className="px-4 py-2.5 text-right text-xs font-semibold">
              Actions
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {isLoading ? (
            <SkeletonRows />
          ) : bills.length > 0 ? (
            bills.map((bill) => {
              const outstanding = outstandingOf(bill);
              const cancelled = bill.payment_status === 'cancelled';
              return (
                <tr
                  key={bill.id}
                  className={`group hover:bg-slate-50 transition-colors ${
                    cancelled ? 'text-slate-400' : ''
                  }`}
                >
                  <td className="px-4 py-2.5">
                    <button
                      onClick={() => onViewBill(bill.bill_no)}
                      className="font-semibold text-slate-900 hover:text-blue-600 hover:underline underline-offset-2"
                    >
                      {bill.bill_no}
                    </button>
                    {bill.unverified_payment_amount > 0 && (
                      <span className="ml-2 align-middle inline-block w-1.5 h-1.5 rounded-full bg-amber-500" title="Payment awaiting verification" />
                    )}
                  </td>
                  <td className="px-4 py-2.5 max-w-[220px]">
                    <p className="font-medium text-slate-800 truncate">
                      {bill.customer_name}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {bill.customer_email || bill.description}
                    </p>
                  </td>
                  <td className="px-4 py-2.5">
                    <TypeBadge type={bill.type} />
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                    {shortDate(bill.date)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-slate-900">
                    {npr(bill.grand_total)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    <div className="flex items-center justify-end gap-1.5">
                      <span className="text-emerald-700 font-medium">
                        {npr(bill.verified_paid_amount)}
                      </span>
                      <button
                        onClick={() => onAdjustPaid(bill)}
                        className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                        title="Adjust payment"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right tabular-nums font-semibold ${
                      cancelled
                        ? 'text-slate-400'
                        : outstanding === 0
                        ? 'text-slate-400'
                        : outstanding >= bill.grand_total
                        ? 'text-red-600'
                        : 'text-amber-600'
                    }`}
                  >
                    {outstanding === 0 ? '—' : npr(outstanding)}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={bill.payment_status} />
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        onClick={() => onViewBill(bill.bill_no)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-700"
                        title="View bill"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => onEditBill(bill)}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-blue-50 hover:text-blue-600"
                        title="Edit bill"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => onCancelBill(bill)}
                        disabled={cancelled}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                        title={cancelled ? 'Already cancelled' : 'Cancel bill'}
                      >
                        <Ban className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })
          ) : (
            <tr>
              <td colSpan={9} className="px-4 py-16 text-center">
                <Receipt className="w-8 h-8 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-700 font-medium">
                  No bills match these filters
                </p>
                <p className="text-sm text-slate-500 mt-1">
                  Widen the date range or clear the filters to see more.
                </p>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  </div>
);

/* ------------------------------------------------------------------ */
/* Confirm dialog                                                      */
/* ------------------------------------------------------------------ */

interface ConfirmConfig {
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  tone: 'danger' | 'neutral';
  onConfirm: () => Promise<void> | void;
}

const ConfirmDialog = ({
  config,
  onClose,
}: {
  config: ConfirmConfig | null;
  onClose: () => void;
}) => {
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (!config) return;
    setBusy(true);
    try {
      await config.onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={!!config} onClose={onClose} width="max-w-md" labelledBy="confirm-title">
      {config && (
        <div className="p-6">
          <div className="flex items-start gap-3 mb-4">
            <span
              className={`grid place-items-center w-10 h-10 rounded-full shrink-0 ${
                config.tone === 'danger'
                  ? 'bg-red-50 text-red-600'
                  : 'bg-amber-50 text-amber-600'
              }`}
            >
              <AlertCircle className="w-5 h-5" />
            </span>
            <div>
              <h2
                id="confirm-title"
                className="text-lg font-semibold text-slate-900"
              >
                {config.title}
              </h2>
              <div className="text-sm text-slate-600 mt-1.5 space-y-2">
                {config.body}
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60"
            >
              Keep as is
            </button>
            <button
              onClick={run}
              disabled={busy}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-60 ${
                config.tone === 'danger'
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {busy && <RefreshCw className="w-4 h-4 animate-spin" />}
              {config.confirmLabel}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};

/* ------------------------------------------------------------------ */
/* Payment proof modal                                                 */
/* ------------------------------------------------------------------ */

const ProofBody = ({ bill }: { bill: Bill }) => {
  const { link, note, has } = proofOf(bill);
  return (
    <div className="p-6 space-y-4 overflow-y-auto">
      {link && (
        <div className="space-y-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={link}
            alt={`Payment screenshot for ${bill.bill_no}`}
            className="w-full rounded-xl border border-slate-200 object-contain max-h-[50vh] bg-slate-50"
          />
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline"
          >
            <ExternalLink className="w-4 h-4" />
            Open original
          </a>
        </div>
      )}

      {note && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mb-1.5">
            <StickyNote className="w-3.5 h-3.5" />
            Recorded instead of a screenshot
          </p>
          <p className="text-sm text-slate-700 whitespace-pre-wrap">{note}</p>
        </div>
      )}

      {!has && (
        <p className="text-sm text-slate-500">
          Nothing was recorded for this payment yet. Edit the bill to add a
          screenshot link or write down what you know.
        </p>
      )}
    </div>
  );
};

const ProofModal = ({
  bill,
  onClose,
}: {
  bill: Bill | null;
  onClose: () => void;
}) => (
  <Modal open={!!bill} onClose={onClose} width="max-w-lg" labelledBy="proof-title">
    {bill && (
      <>
        <header className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="proof-title" className="text-lg font-semibold text-slate-900">
              Payment proof
            </h2>
            <p className="text-sm text-slate-500">
              {bill.bill_no} · {bill.customer_name}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </header>
        <ProofBody bill={bill} />
      </>
    )}
  </Modal>
);

/* ------------------------------------------------------------------ */
/* Adjust payment modal (audit trail)                                  */
/* ------------------------------------------------------------------ */

const ADJUST_REASONS = [
  'Bank transfer received',
  'Cash received',
  'Partial refund issued',
  'Correcting a data entry error',
  'Reconciled against bank statement',
  'Other',
];

const AdjustPaymentModal = ({
  bill,
  onClose,
  onSave,
}: {
  bill: Bill | null;
  onClose: () => void;
  onSave: (args: {
    bill: Bill;
    newAmount: number;
    reason: string;
    note: string;
    updatedBy: string;
  }) => Promise<void>;
}) => {
  const [amount, setAmount] = useState('0');
  const [reason, setReason] = useState(ADJUST_REASONS[0]);
  const [note, setNote] = useState('');
  const [updatedBy, setUpdatedBy] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<AdjustmentRecord[]>([]);

  useEffect(() => {
    if (!bill) return;
    setHistory(readAdjustments(bill.bill_no).slice(0, 3));
    setAmount(String(bill.verified_paid_amount));
    setReason(ADJUST_REASONS[0]);
    setNote('');
    setError('');
    try {
      setUpdatedBy(window.localStorage.getItem('gh_admin_name') || '');
    } catch {
      setUpdatedBy('');
    }
  }, [bill]);

  if (!bill) return null;

  const parsed = parseFloat(amount);
  const valid = !isNaN(parsed) && parsed >= 0;
  const delta = valid ? parsed - bill.verified_paid_amount : 0;
  const newOutstanding = valid ? Math.max(0, bill.grand_total - parsed) : 0;

  const submit = async () => {
    if (!valid) {
      setError('Enter a payment amount of zero or more.');
      return;
    }
    if (!updatedBy.trim()) {
      setError('Add your name so the adjustment can be traced.');
      return;
    }
    if (parsed > bill.grand_total) {
      setError('Paid amount cannot exceed the grand total.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      try {
        window.localStorage.setItem('gh_admin_name', updatedBy.trim());
      } catch {
        /* storage unavailable — not critical */
      }
      await onSave({
        bill,
        newAmount: parsed,
        reason,
        note: note.trim(),
        updatedBy: updatedBy.trim(),
      });
      onClose();
    } catch {
      setError('The adjustment did not save. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} width="max-w-lg" labelledBy="adjust-title">
      <header className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
        <div>
          <h2 id="adjust-title" className="text-lg font-semibold text-slate-900">
            Adjust payment
          </h2>
          <p className="text-sm text-slate-500">
            {bill.bill_no} · {bill.customer_name}
          </p>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      <div className="p-6 space-y-4 overflow-y-auto">
        {error && (
          <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <div className="grid grid-cols-3 gap-3 text-sm">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs text-slate-500">Grand total</p>
            <p className="font-semibold text-slate-900 tabular-nums mt-1">
              {npr(bill.grand_total)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs text-slate-500">Currently paid</p>
            <p className="font-semibold text-slate-900 tabular-nums mt-1">
              {npr(bill.verified_paid_amount)}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs text-slate-500">New outstanding</p>
            <p className="font-semibold text-slate-900 tabular-nums mt-1">
              {npr(newOutstanding)}
            </p>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            New paid amount
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 tabular-nums focus:ring-2 focus:ring-blue-500 outline-none"
          />
          {valid && delta !== 0 && (
            <p
              className={`text-xs mt-1.5 ${
                delta > 0 ? 'text-emerald-600' : 'text-amber-600'
              }`}
            >
              {delta > 0 ? 'Increases' : 'Reduces'} the recorded payment by{' '}
              {npr(Math.abs(delta))}
            </p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Reason
          </label>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none"
          >
            {ADJUST_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Note <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Bank reference, cheque number, who handed over the cash…"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-2 focus:ring-blue-500 outline-none resize-none"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Adjusted by
          </label>
          <input
            type="text"
            value={updatedBy}
            onChange={(e) => setUpdatedBy(e.target.value)}
            placeholder="Your name"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:ring-2 focus:ring-blue-500 outline-none"
          />
          <p className="text-xs text-slate-400 mt-1.5">
            Kept with a timestamp in this browser&apos;s adjustment log.
          </p>
        </div>

        {history.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-600 mb-2">
              Earlier adjustments on this device
            </p>
            <ul className="space-y-2 text-xs text-slate-600">
              {history.map((h, i) => (
                <li key={i} className="flex flex-wrap gap-x-2">
                  <span className="tabular-nums text-slate-500">
                    {new Date(h.at).toLocaleDateString('en-GB', {
                      day: '2-digit',
                      month: 'short',
                      year: '2-digit',
                    })}
                  </span>
                  <span className="tabular-nums">
                    {npr(h.previous_amount)} → {npr(h.new_amount)}
                  </span>
                  <span className="text-slate-500">
                    {h.reason} · {h.updated_by}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <footer className="flex justify-end gap-2 px-6 py-4 border-t border-slate-200 bg-slate-50">
        <button
          onClick={onClose}
          disabled={busy}
          className="px-4 py-2 rounded-lg text-sm font-medium text-slate-700 bg-white ring-1 ring-slate-200 hover:bg-slate-100 disabled:opacity-60"
        >
          Cancel
        </button>
        <button
          onClick={submit}
          disabled={busy}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60"
        >
          {busy && <RefreshCw className="w-4 h-4 animate-spin" />}
          Confirm adjustment
        </button>
      </footer>
    </Modal>
  );
};

/* ------------------------------------------------------------------ */
/* Create / edit bill modal                                            */
/* ------------------------------------------------------------------ */

const Section = ({
  step,
  title,
  hint,
  children,
}: {
  step: number;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) => (
  <section className="border-b border-slate-100 pb-5 last:border-0 last:pb-0">
    <div className="flex items-baseline gap-2 mb-3">
      <span className="grid place-items-center w-5 h-5 rounded-full bg-slate-900 text-white text-[11px] font-semibold shrink-0">
        {step}
      </span>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      {hint && <span className="text-xs text-slate-400">{hint}</span>}
    </div>
    {children}
  </section>
);

const fieldClass =
  'w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none';

const BillFormModal = ({
  isOpen,
  onClose,
  onSaved,
  syllabi,
  editingBill,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
  syllabi: SyllabusOption[];
  editingBill: Bill | null;
}) => {
  const isEditMode = !!editingBill;
  const [formData, setFormData] = useState<BillFormData>(emptyFormData);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [proofMode, setProofMode] = useState<'url' | 'note'>('url');
  const [proofLink, setProofLink] = useState('');
  const [proofNote, setProofNote] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (editingBill) {
      const { name, contact } = parseReference(editingBill.reference);
      setFormData({
        customer_name: editingBill.customer_name,
        customer_email: editingBill.customer_email || '',
        customer_pan_vat: editingBill.customer_pan_vat || '',
        customer_contact: editingBill.customer_contact || '',
        description: editingBill.description,
        type: editingBill.type,
        unit_price: editingBill.unit_price,
        quantity: editingBill.quantity,
        discount_percent: editingBill.discount_percent,
        reference_name: name,
        reference_contact: contact,
        remarks: editingBill.remarks || '',
      });
      const proof = proofOf(editingBill);
      setProofLink(proof.link);
      setProofNote(proof.note);
      setProofMode(proof.note ? 'note' : 'url');
    } else {
      setFormData(emptyFormData);
      setProofLink('');
      setProofNote('');
      setProofMode('url');
    }
    setError('');
  }, [isOpen, editingBill]);

  const totals = useMemo(
    () =>
      computeTotals(
        formData.unit_price,
        formData.quantity,
        formData.discount_percent || 0
      ),
    [formData.unit_price, formData.quantity, formData.discount_percent]
  );

  const set = <K extends keyof BillFormData>(key: K, value: BillFormData[K]) =>
    setFormData((f) => ({ ...f, [key]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!formData.customer_name.trim()) {
      setError('Add the customer name before saving.');
      return;
    }
    if (!formData.description.trim()) {
      setError('Describe what is being billed.');
      return;
    }
    if (!formData.unit_price || formData.unit_price <= 0) {
      setError('Unit price must be greater than zero.');
      return;
    }
    if (proofMode === 'url' && proofLink.trim() && !isLink(proofLink)) {
      setError('The screenshot link must start with http:// or https://');
      return;
    }

    setIsLoading(true);
    try {
      const payload = {
        customer_name: formData.customer_name.trim(),
        customer_email: formData.customer_email?.trim() || null,
        customer_pan_vat: formData.customer_pan_vat?.trim() || null,
        customer_contact: formData.customer_contact?.trim() || null,
        description: formData.description.trim(),
        type: formData.type,
        unit_price: Number(formData.unit_price),
        quantity: Number(formData.quantity),
        discount_percent: Number(formData.discount_percent || 0),
        reference: buildReference(
          formData.reference_name,
          formData.reference_contact
        ),
        // One existing column carries either the link or the written record.
        payment_screenshot_url:
          (proofMode === 'url' ? proofLink.trim() : proofNote.trim()) || null,
        remarks: formData.remarks?.trim() || null,
      };

      if (isEditMode && editingBill) {
        const { error: updateError } = await supabase
          .from('vat_bills')
          .update({ ...payload, updated_at: new Date().toISOString() })
          .eq('id', editingBill.id);
        if (updateError) throw updateError;
        onSaved(`Bill ${editingBill.bill_no} updated`);
      } else {
        const { error: insertError } = await supabase.from('vat_bills').insert([
          {
            ...payload,
            payment_status: 'unpaid',
            verified_paid_amount: 0,
            unverified_payment_amount: 0,
          },
        ]);
        if (insertError) throw insertError;
        onSaved('Bill created');
      }
      onClose();
    } catch (err) {
      console.error('Error saving bill:', err);
      setError(
        err instanceof Error ? err.message : 'The bill did not save. Try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal open={isOpen} onClose={onClose} width="max-w-5xl" labelledBy="bill-form-title">
      <header className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
        <div>
          <h2
            id="bill-form-title"
            className="text-lg font-semibold text-slate-900"
          >
            {isEditMode ? `Edit bill ${editingBill?.bill_no}` : 'Create a bill'}
          </h2>
          <p className="text-sm text-slate-500">
            VAT is applied at {Math.round(VAT_RATE * 100)}% on the taxable
            amount.
          </p>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      <form
        onSubmit={handleSubmit}
        className="flex-1 overflow-y-auto grid lg:grid-cols-[1fr_320px]"
      >
        <div className="p-6 space-y-5">
          {error && (
            <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <Section step={1} title="Customer">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.customer_name}
                  onChange={(e) => set('customer_name', e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={formData.customer_email}
                  onChange={(e) => set('customer_email', e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  PAN / VAT number
                </label>
                <input
                  type="text"
                  value={formData.customer_pan_vat}
                  onChange={(e) => set('customer_pan_vat', e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Phone
                </label>
                <input
                  type="tel"
                  value={formData.customer_contact}
                  onChange={(e) => set('customer_contact', e.target.value)}
                  className={fieldClass}
                />
              </div>
            </div>
          </Section>

          <Section step={2} title="Bill details">
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Description <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  list="course-suggestions"
                  placeholder="Pick a course or type your own"
                  value={formData.description}
                  onChange={(e) => set('description', e.target.value)}
                  className={fieldClass}
                />
                <datalist id="course-suggestions">
                  {syllabi.map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Type <span className="text-red-500">*</span>
                </label>
                <select
                  value={formData.type}
                  onChange={(e) => set('type', e.target.value as BillType)}
                  className={fieldClass}
                >
                  <option value="Online Course">Online Course</option>
                  <option value="Physical Course">Physical Course</option>
                  <option value="Services">Services</option>
                  <option value="Engineering Services">
                    Engineering Services
                  </option>
                </select>
              </div>
            </div>
          </Section>

          <Section step={3} title="Pricing">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Unit price <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={formData.unit_price}
                  onChange={(e) =>
                    set(
                      'unit_price',
                      e.target.value ? parseFloat(e.target.value) : 0
                    )
                  }
                  className={`${fieldClass} tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Quantity <span className="text-red-500">*</span>
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={formData.quantity}
                  onChange={(e) =>
                    set(
                      'quantity',
                      e.target.value ? parseFloat(e.target.value) : 1
                    )
                  }
                  className={`${fieldClass} tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Discount %
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={formData.discount_percent}
                  onChange={(e) =>
                    set(
                      'discount_percent',
                      e.target.value ? parseFloat(e.target.value) : 0
                    )
                  }
                  className={`${fieldClass} tabular-nums`}
                />
              </div>
            </div>
          </Section>

          <Section step={4} title="Payment proof" hint="optional">
            <div className="inline-flex rounded-lg bg-slate-100 p-1 mb-3">
              <button
                type="button"
                onClick={() => setProofMode('url')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  proofMode === 'url'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                Screenshot link
              </button>
              <button
                type="button"
                onClick={() => setProofMode('note')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  proofMode === 'note'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                <StickyNote className="w-3.5 h-3.5" />
                Write it down
              </button>
            </div>

            {proofMode === 'url' ? (
              <div>
                <input
                  type="url"
                  placeholder="https://…  link to the payment screenshot"
                  value={proofLink}
                  onChange={(e) => setProofLink(e.target.value)}
                  className={fieldClass}
                />
                {isLink(proofLink) && (
                  <a
                    href={proofLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 mt-2 text-xs font-medium text-blue-600 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Preview the link
                  </a>
                )}
              </div>
            ) : (
              <textarea
                rows={3}
                placeholder="No screenshot? Record what you know — eSewa transaction ID, bank, cheque number, who paid and when."
                value={proofNote}
                onChange={(e) => setProofNote(e.target.value)}
                className={`${fieldClass} resize-none`}
              />
            )}
            <p className="text-xs text-slate-400 mt-2">
              Whichever you fill in is saved to the bill&apos;s payment proof
              field. Switching back to a link later replaces the written record.
            </p>
          </Section>

          <Section step={5} title="Reference" hint="optional">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Referred by
                </label>
                <input
                  type="text"
                  value={formData.reference_name}
                  onChange={(e) => set('reference_name', e.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Referrer phone or email
                </label>
                <input
                  type="text"
                  value={formData.reference_contact}
                  onChange={(e) => set('reference_contact', e.target.value)}
                  className={fieldClass}
                />
              </div>
            </div>
          </Section>

          <Section step={6} title="Remarks" hint="optional">
            <textarea
              rows={2}
              placeholder="Anything worth noting on this bill — internal context, special terms, follow-up needed…"
              value={formData.remarks}
              onChange={(e) => set('remarks', e.target.value)}
              className={`${fieldClass} resize-none`}
            />
          </Section>
        </div>

        {/* Live invoice summary */}
        <aside className="bg-slate-50 border-t lg:border-t-0 lg:border-l border-slate-200 p-6 flex flex-col">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">Summary</h3>
          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-600">Subtotal</dt>
              <dd className="tabular-nums text-slate-900">
                {npr(totals.gross)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-600">
                Discount
                {formData.discount_percent ? ` (${formData.discount_percent}%)` : ''}
              </dt>
              <dd className="tabular-nums text-amber-600">
                −{npr(totals.discount)}
              </dd>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2.5">
              <dt className="text-slate-600">Taxable amount</dt>
              <dd className="tabular-nums text-slate-900">
                {npr(totals.taxable)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-600">
                VAT {Math.round(VAT_RATE * 100)}%
              </dt>
              <dd className="tabular-nums text-slate-900">{npr(totals.vat)}</dd>
            </div>
            <div className="flex justify-between border-t border-slate-300 pt-3 mt-1">
              <dt className="font-semibold text-slate-900">Grand total</dt>
              <dd className="tabular-nums text-lg font-semibold text-slate-900">
                {npr(totals.grandTotal)}
              </dd>
            </div>
          </dl>

          <p className="flex items-start gap-1.5 text-xs text-slate-400 mt-4">
            <Info className="w-3.5 h-3.5 mt-px shrink-0" />
            Totals are recalculated by the database on save; this is a preview.
          </p>

          <div className="mt-auto pt-6 flex flex-col gap-2">
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60"
            >
              {isLoading && <RefreshCw className="w-4 h-4 animate-spin" />}
              {isEditMode ? 'Save changes' : 'Create bill'}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="w-full px-4 py-2.5 rounded-lg text-sm font-medium text-slate-700 bg-white ring-1 ring-slate-200 hover:bg-slate-100 disabled:opacity-60"
            >
              Discard
            </button>
          </div>
        </aside>
      </form>
    </Modal>
  );
};

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Lock screen                                                         */
/* ------------------------------------------------------------------ */

const LOCK_PASSWORD = 'Nischal';
const LOCK_SESSION_KEY = 'gh_vat_unlocked';

const LockScreen = ({ onUnlock }: { onUnlock: () => void }) => {
  const [value, setValue] = useState('');
  const [error, setError] = useState(false);
  const [shake, setShake] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (value === LOCK_PASSWORD) {
      try {
        window.sessionStorage.setItem(LOCK_SESSION_KEY, '1');
      } catch {
        /* session storage unavailable — unlock still proceeds for this render */
      }
      onUnlock();
      return;
    }
    setError(true);
    setShake(true);
    setValue('');
    setTimeout(() => setShake(false), 400);
  };

  return (
    <div className="min-h-screen bg-slate-50 grid place-items-center px-4">
      <style>{`
        @keyframes gh-shake { 10%,90%{transform:translateX(-1px)} 20%,80%{transform:translateX(2px)} 30%,50%,70%{transform:translateX(-4px)} 40%,60%{transform:translateX(4px)} }
        .gh-shake { animation: gh-shake .4s linear }
        @media (prefers-reduced-motion: reduce) { .gh-shake { animation: none } }
      `}</style>
      <form
        onSubmit={submit}
        className={`w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-sm p-8 ${
          shake ? 'gh-shake' : ''
        }`}
      >
        <div className="grid place-items-center w-11 h-11 rounded-xl bg-slate-900 text-white mb-5">
          <Lock className="w-5 h-5" />
        </div>
        <h1 className="text-lg font-semibold text-slate-900">VAT billing is locked</h1>
        <p className="text-sm text-slate-500 mt-1 mb-5">
          Enter the password to open the dashboard.
        </p>
        <input
          type="password"
          autoFocus
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(false);
          }}
          placeholder="Password"
          className={`w-full px-3 py-2.5 rounded-lg border text-sm outline-none focus:ring-2 ${
            error
              ? 'border-red-300 focus:ring-red-500'
              : 'border-slate-200 focus:ring-blue-500'
          }`}
        />
        {error && (
          <p className="text-sm text-red-600 mt-2">
            That password isn&apos;t right. Try again.
          </p>
        )}
        <button
          type="submit"
          className="w-full mt-4 px-4 py-2.5 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700"
        >
          Unlock
        </button>
      </form>
    </div>
  );
};

export default function VATBillDashboard() {
  const router = useRouter();

  const [unlocked, setUnlocked] = useState(false);
  const [checkingLock, setCheckingLock] = useState(true);

  useEffect(() => {
    try {
      setUnlocked(window.sessionStorage.getItem(LOCK_SESSION_KEY) === '1');
    } catch {
      setUnlocked(false);
    } finally {
      setCheckingLock(false);
    }
  }, []);

  const [bills, setBills] = useState<Bill[]>([]);
  const [syllabi, setSyllabi] = useState<SyllabusOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [type, setType] = useState('all');
  const [preset, setPreset] = useState('30');
  const [range, setRange] = useState(rangeFromDays(30));

  const [processing, setProcessing] = useState<string | null>(null);
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [adjustBill, setAdjustBill] = useState<Bill | null>(null);
  const [proofBill, setProofBill] = useState<Bill | null>(null);
  const [confirm, setConfirm] = useState<ConfirmConfig | null>(null);

  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const pushToast = useCallback(
    (tone: Toast['tone'], title: string, detail?: string) => {
      const id = ++toastId.current;
      setToasts((t) => [...t, { id, tone, title, detail }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
    },
    []
  );

  const dismissToast = useCallback(
    (id: number) => setToasts((t) => t.filter((x) => x.id !== id)),
    []
  );

  /* ---------------- data ---------------- */

  const fetchBills = useCallback(async () => {
    try {
      setIsLoading(true);
      const { data, error } = await supabase
        .from('vat_bills')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setBills(data || []);
    } catch (error) {
      console.error('Error fetching bills:', error);
      pushToast('error', 'Bills could not be loaded', 'Check your connection and refresh.');
    } finally {
      setIsLoading(false);
    }
  }, [pushToast]);

  const fetchSyllabi = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('syllabi_v2')
        .select('id, name')
        .order('name', { ascending: true });
      if (error) throw error;
      setSyllabi(data || []);
    } catch (error) {
      console.error('Error fetching syllabi:', error);
    }
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    fetchBills();
    fetchSyllabi();
  }, [unlocked, fetchBills, fetchSyllabi]);

  /* ---------------- date range ---------------- */

  useEffect(() => {
    if (preset === '7') setRange(rangeFromDays(7));
    else if (preset === '30') setRange(rangeFromDays(30));
    else if (preset === '90') setRange(rangeFromDays(90));
    else if (preset === 'month') {
      const now = new Date();
      setRange({
        start: toISODateInput(new Date(now.getFullYear(), now.getMonth(), 1)),
        end: toISODateInput(now),
      });
    }
  }, [preset]);

  const activeRange = useMemo(() => {
    if (preset === 'all') return null;
    if (!range.start || !range.end) return null;
    return { start: startOfDay(range.start), end: endOfDay(range.end) };
  }, [preset, range]);

  const inRange = useCallback(
    (bill: Bill) => {
      if (!activeRange) return true;
      const d = new Date(bill.date);
      return d >= activeRange.start && d <= activeRange.end;
    },
    [activeRange]
  );

  const periodBills = useMemo(() => bills.filter(inRange), [bills, inRange]);

  const previousBills = useMemo(() => {
    if (!activeRange) return [];
    const span = activeRange.end.getTime() - activeRange.start.getTime();
    const prevEnd = new Date(activeRange.start.getTime() - 1);
    const prevStart = new Date(prevEnd.getTime() - span);
    return bills.filter((b) => {
      const d = new Date(b.date);
      return d >= prevStart && d <= prevEnd;
    });
  }, [bills, activeRange]);

  /* ---------------- stats ---------------- */

  const sum = (list: Bill[], pick: (b: Bill) => number) =>
    list.reduce((s, b) => s + pick(b), 0);

  const live = (list: Bill[]) =>
    list.filter((b) => b.payment_status !== 'cancelled');

  const stats = useMemo(() => {
    const current = live(periodBills);
    const prev = live(previousBills);

    const change = (now: number, before: number): number | null => {
      if (!previousBills.length || before === 0) return null;
      return ((now - before) / before) * 100;
    };

    const revenue = sum(current, (b) => b.grand_total);
    const collected = sum(current, (b) => b.verified_paid_amount);
    const outstanding = sum(current, outstandingOf);
    const pending = sum(current, (b) => b.unverified_payment_amount);

    const prevRevenue = sum(prev, (b) => b.grand_total);
    const prevCollected = sum(prev, (b) => b.verified_paid_amount);
    const prevOutstanding = sum(prev, outstandingOf);

    return {
      revenue,
      collected,
      outstanding,
      pending,
      pendingCount: current.filter((b) => b.unverified_payment_amount > 0).length,
      billCount: periodBills.length,
      paidCount: periodBills.filter((b) => b.payment_status === 'paid').length,
      unpaidCount: periodBills.filter((b) => b.payment_status === 'unpaid').length,
      cancelledCount: periodBills.filter((b) => b.payment_status === 'cancelled')
        .length,
      collectionRate: revenue > 0 ? Math.round((collected / revenue) * 100) : 0,
      revenueChange: change(revenue, prevRevenue),
      collectedChange: change(collected, prevCollected),
      outstandingChange: change(outstanding, prevOutstanding),
    };
  }, [periodBills, previousBills]);

  /* ---------------- chart buckets ---------------- */

  const buckets = useMemo<Bucket[]>(() => {
    const source = live(periodBills);
    if (source.length === 0) return [];

    const dates = source.map((b) => new Date(b.date).getTime());
    const first = activeRange ? activeRange.start.getTime() : Math.min(...dates);
    const last = activeRange ? activeRange.end.getTime() : Math.max(...dates);
    const days = Math.max(1, Math.ceil((last - first) / 86400000) + 1);

    const mode = days <= 31 ? 'day' : days <= 130 ? 'week' : 'month';
    const map = new Map<string, Bucket>();

    const keyFor = (d: Date) => {
      if (mode === 'day') return toISODateInput(d);
      if (mode === 'week') {
        const w = new Date(d);
        w.setDate(w.getDate() - w.getDay());
        return toISODateInput(w);
      }
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    };

    const labelFor = (key: string) => {
      if (mode === 'month') {
        const [y, m] = key.split('-');
        return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-GB', {
          month: 'short',
          year: '2-digit',
        });
      }
      return new Date(key).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
      });
    };

    // Seed every bucket in the window so gaps read as zero, not as missing data.
    const cursor = new Date(first);
    while (cursor.getTime() <= last) {
      const key = keyFor(cursor);
      if (!map.has(key))
        map.set(key, { label: labelFor(key), billed: 0, collected: 0 });
      cursor.setDate(cursor.getDate() + (mode === 'month' ? 28 : 1));
    }

    source.forEach((b) => {
      const key = keyFor(new Date(b.date));
      const bucket = map.get(key) || {
        label: labelFor(key),
        billed: 0,
        collected: 0,
      };
      bucket.billed += b.grand_total;
      bucket.collected += b.verified_paid_amount;
      map.set(key, bucket);
    });

    return Array.from(map.entries())
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([, v]) => v);
  }, [periodBills, activeRange]);

  /* ---------------- table filtering ---------------- */

  const chipCounts = useMemo(
    () => ({
      all: periodBills.length,
      unpaid: periodBills.filter((b) => b.payment_status === 'unpaid').length,
      pending: periodBills.filter((b) => b.unverified_payment_amount > 0).length,
      paid: periodBills.filter((b) => b.payment_status === 'paid').length,
      cancelled: periodBills.filter((b) => b.payment_status === 'cancelled')
        .length,
    }),
    [periodBills]
  );

  const visibleBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodBills.filter((bill) => {
      const matchesSearch =
        !q ||
        bill.bill_no.toLowerCase().includes(q) ||
        bill.customer_name.toLowerCase().includes(q) ||
        bill.description.toLowerCase().includes(q) ||
        (bill.customer_pan_vat || '').toLowerCase().includes(q) ||
        (bill.customer_email || '').toLowerCase().includes(q);

      const matchesStatus =
        status === 'all'
          ? true
          : status === 'pending'
          ? bill.unverified_payment_amount > 0
          : bill.payment_status === status;

      const matchesType = type === 'all' || bill.type === type;

      return matchesSearch && matchesStatus && matchesType;
    });
  }, [periodBills, search, status, type]);

  const filtersDirty =
    !!search || status !== 'all' || type !== 'all' || preset !== '30';

  const clearFilters = () => {
    setSearch('');
    setStatus('all');
    setType('all');
    setPreset('30');
  };

  /* ---------------- mutations ---------------- */

  const replaceBill = (updated: Bill) =>
    setBills((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));

  const handleVerify = useCallback(
    async (bill: Bill) => {
      setProcessing(`verify-${bill.id}`);
      try {
        const newVerified =
          bill.verified_paid_amount + bill.unverified_payment_amount;
        const nextStatus: PaymentStatus =
          bill.payment_status === 'cancelled'
            ? 'cancelled'
            : newVerified >= bill.grand_total
            ? 'paid'
            : 'unpaid';

        const { data, error } = await supabase
          .from('vat_bills')
          .update({
            verified_paid_amount: newVerified,
            unverified_payment_amount: 0,
            payment_status: nextStatus,
            updated_at: new Date().toISOString(),
          })
          .eq('id', bill.id)
          .select()
          .single();
        if (error) throw error;

        replaceBill(data);
        pushToast(
          'success',
          'Payment verified',
          `${npr(bill.unverified_payment_amount)} recorded against ${bill.bill_no}`
        );
      } catch (error) {
        console.error('Error verifying payment:', error);
        pushToast('error', 'Verification failed', 'The payment was not recorded. Try again.');
      } finally {
        setProcessing(null);
      }
    },
    [pushToast]
  );

  const handleReject = useCallback(
    async (bill: Bill) => {
      setProcessing(`verify-${bill.id}`);
      try {
        const { data, error } = await supabase
          .from('vat_bills')
          .update({
            unverified_payment_amount: 0,
            updated_at: new Date().toISOString(),
          })
          .eq('id', bill.id)
          .select()
          .single();
        if (error) throw error;

        replaceBill(data);
        pushToast(
          'info',
          'Payment rejected',
          `${bill.bill_no} stays unpaid until a new proof is submitted.`
        );
      } catch (error) {
        console.error('Error rejecting payment:', error);
        pushToast('error', 'Rejection failed', 'Nothing was changed. Try again.');
      } finally {
        setProcessing(null);
      }
    },
    [pushToast]
  );

  const confirmReject = (bill: Bill) =>
    setConfirm({
      title: 'Reject this payment?',
      tone: 'neutral',
      confirmLabel: 'Reject payment',
      onConfirm: () => handleReject(bill),
      body: (
        <>
          <p>
            {npr(bill.unverified_payment_amount)} submitted against{' '}
            {bill.bill_no} will be cleared. The bill stays unpaid and the
            customer can submit proof again.
          </p>
          <p>Nothing is added to the verified paid amount.</p>
        </>
      ),
    });

  const handleCancelBill = useCallback(
    async (bill: Bill) => {
      try {
        const { data, error } = await supabase
          .from('vat_bills')
          .update({
            cancelled_at: new Date().toISOString(),
            payment_status: 'cancelled',
            updated_at: new Date().toISOString(),
          })
          .eq('id', bill.id)
          .select()
          .single();
        if (error) throw error;

        replaceBill(data);
        pushToast('success', 'Bill cancelled', `${bill.bill_no} is kept on record.`);
      } catch (error) {
        console.error('Error cancelling bill:', error);
        pushToast('error', 'Cancellation failed', 'The bill is unchanged. Try again.');
      }
    },
    [pushToast]
  );

  const confirmCancel = (bill: Bill) =>
    setConfirm({
      title: `Cancel bill ${bill.bill_no}?`,
      tone: 'danger',
      confirmLabel: 'Cancel bill',
      onConfirm: () => handleCancelBill(bill),
      body: (
        <>
          <p>
            The bill stays on record with a cancellation timestamp, as VAT rules
            require. It is not deleted.
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>Status becomes cancelled and its {npr(outstandingOf(bill))} outstanding drops out of your totals.</li>
            <li>Recorded payments of {npr(bill.verified_paid_amount)} stay attached for reconciliation.</li>
            <li>Reversing this needs a database change.</li>
          </ul>
        </>
      ),
    });

  const handleAdjustPayment = useCallback(
    async ({
      bill,
      newAmount,
      reason,
      note,
      updatedBy,
    }: {
      bill: Bill;
      newAmount: number;
      reason: string;
      note: string;
      updatedBy: string;
    }) => {
      const nextStatus: PaymentStatus =
        bill.payment_status === 'cancelled'
          ? 'cancelled'
          : newAmount >= bill.grand_total
          ? 'paid'
          : 'unpaid';

      const { data, error } = await supabase
        .from('vat_bills')
        .update({
          verified_paid_amount: newAmount,
          payment_status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq('id', bill.id)
        .select()
        .single();
      if (error) throw error;

      // Local record of the correction, kept on this browser only.
      recordAdjustment({
        bill_no: bill.bill_no,
        previous_amount: bill.verified_paid_amount,
        new_amount: newAmount,
        reason,
        note,
        updated_by: updatedBy,
        at: new Date().toISOString(),
      });

      replaceBill(data);
      pushToast(
        'success',
        'Payment adjusted',
        `${bill.bill_no} now shows ${npr(newAmount)} paid.`
      );
    },
    [pushToast]
  );

  const handleViewBill = (billNo: string) =>
    router.push(`/VATBill/${encodeURIComponent(billNo)}`);

  /* ---------------- render ---------------- */

  if (checkingLock) {
    return <div className="min-h-screen bg-slate-50" />;
  }

  if (!unlocked) {
    return <LockScreen onUnlock={() => setUnlocked(true)} />;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <style>{`
        @keyframes gh-fade-in { from { opacity: 0 } to { opacity: 1 } }
        @keyframes gh-pop-in { from { opacity: 0; transform: translateY(8px) scale(.985) } to { opacity: 1; transform: none } }
        @keyframes gh-slide-in { from { opacity: 0; transform: translateX(12px) } to { opacity: 1; transform: none } }
        .gh-fade { animation: gh-fade-in .15s ease-out }
        .gh-pop { animation: gh-pop-in .18s cubic-bezier(.2,.8,.3,1) }
        .gh-slide { animation: gh-slide-in .2s cubic-bezier(.2,.8,.3,1) }
        @media (prefers-reduced-motion: reduce) {
          .gh-fade, .gh-pop, .gh-slide { animation: none }
        }
      `}</style>

      <div className="max-w-[1400px] mx-auto px-6 py-8">
        <header className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-slate-900">
              VAT billing
            </h1>
            <p className="text-slate-600 mt-1">
              Financial overview and invoice management
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={fetchBills}
              disabled={isLoading}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-slate-700 bg-white ring-1 ring-slate-200 hover:bg-slate-100 disabled:opacity-60"
            >
              <RefreshCw
                className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
            <button
              onClick={() => {
                setEditingBill(null);
                setShowFormModal(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 shadow-sm shadow-blue-600/20"
            >
              <Plus className="w-4 h-4" />
              Create bill
            </button>
          </div>
        </header>

        {/* KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
          <KpiCard
            icon={Receipt}
            label="Billed"
            value={npr(stats.revenue)}
            accent="bg-blue-50 text-blue-600"
            change={stats.revenueChange}
            footnote={`${stats.billCount} bills`}
          />
          <KpiCard
            icon={Wallet}
            label="Collected"
            value={npr(stats.collected)}
            accent="bg-emerald-50 text-emerald-600"
            change={stats.collectedChange}
            footnote={`${stats.collectionRate}% of billed`}
          />
          <KpiCard
            icon={Clock}
            label="Outstanding"
            value={npr(stats.outstanding)}
            accent="bg-red-50 text-red-600"
            change={stats.outstandingChange}
            footnote={`${stats.unpaidCount} unpaid bills`}
          />
          <KpiCard
            icon={BellRing}
            label="Awaiting verification"
            value={npr(stats.pending)}
            accent="bg-amber-100 text-amber-700"
            emphasis={stats.pendingCount > 0}
            footnote={
              stats.pendingCount > 0
                ? `${stats.pendingCount} to review`
                : 'nothing waiting'
            }
          />
        </div>

        {/* Analytics */}
        <div className="grid grid-cols-1 xl:grid-cols-[2fr_1fr] gap-4 mb-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center gap-4 mb-2">
              <h2 className="text-base font-semibold text-slate-900">
                Billed against collected
              </h2>
              <div className="flex items-center gap-4 ml-auto text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-0.5 bg-blue-600 rounded" />
                  Billed
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 border-t-2 border-dashed border-emerald-600" />
                  Collected
                </span>
              </div>
            </div>
            {isLoading ? (
              <div className="h-[240px] animate-pulse rounded-xl bg-slate-100" />
            ) : (
              <RevenueChart buckets={buckets} />
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-semibold text-slate-900 mb-4">
              Payment status
            </h2>
            {isLoading ? (
              <div className="h-[200px] animate-pulse rounded-xl bg-slate-100" />
            ) : (
              <StatusBreakdown
                paid={stats.paidCount}
                unpaid={stats.unpaidCount}
                cancelled={stats.cancelledCount}
                paidAmt={stats.collected}
                unpaidAmt={stats.outstanding}
              />
            )}
          </section>
        </div>

        <ActionCenter
          bills={periodBills}
          processing={processing}
          onVerify={handleVerify}
          onReject={confirmReject}
          onViewProof={setProofBill}
        />

        <FilterToolbar
          search={search}
          onSearch={setSearch}
          status={status}
          onStatus={setStatus}
          type={type}
          onType={setType}
          preset={preset}
          onPreset={setPreset}
          range={range}
          onRange={setRange}
          counts={chipCounts}
          onClear={clearFilters}
          dirty={filtersDirty}
        />

        <div className="flex items-baseline justify-between mb-3">
          <h2 className="text-base font-semibold text-slate-900">Bills</h2>
          <p className="text-sm text-slate-500 tabular-nums">
            {visibleBills.length} of {periodBills.length} shown
          </p>
        </div>

        <BillsTable
          bills={visibleBills}
          isLoading={isLoading}
          onViewBill={handleViewBill}
          onEditBill={(bill) => {
            setEditingBill(bill);
            setShowFormModal(true);
          }}
          onCancelBill={confirmCancel}
          onAdjustPaid={setAdjustBill}
        />
      </div>

      <BillFormModal
        isOpen={showFormModal}
        onClose={() => {
          setShowFormModal(false);
          setEditingBill(null);
        }}
        onSaved={(message) => {
          pushToast('success', message);
          fetchBills();
        }}
        syllabi={syllabi}
        editingBill={editingBill}
      />

      <AdjustPaymentModal
        bill={adjustBill}
        onClose={() => setAdjustBill(null)}
        onSave={handleAdjustPayment}
      />

      <ProofModal bill={proofBill} onClose={() => setProofBill(null)} />

      <ConfirmDialog config={confirm} onClose={() => setConfirm(null)} />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}