'use client';

import { Download, ExternalLink, MessageCircle, QrCode, ShieldCheck } from 'lucide-react';
import { FONEPAY_QR_DOWNLOAD_URL, FONEPAY_QR_PREVIEW_URL } from '@/lib/email/fonepay-qr';

interface FonepayQrCardProps {
  payableAmount: number;
  bookingReference?: string | null;
  purposeLabel?: string;
  compact?: boolean;
}

/**
 * Single verified GyanHub Fonepay QR & payment instruction component shared across
 * `/pay/[token]`, `/order`, and Activity Record payment entry points.
 * Always renders the exact verified GyanHub Fonepay QR asset (never generates a placeholder QR).
 */
export default function FonepayQrCard({
  payableAmount,
  bookingReference,
  purposeLabel = 'Full Remaining Balance',
  compact = false,
}: FonepayQrCardProps) {
  const formattedAmount = `NPR ${Math.max(0, Number(payableAmount || 0)).toLocaleString()}`;

  return (
    <div className="rounded-2xl border border-[#DCE5F7] bg-[#F4F7FC] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#DCE5F7]">
        <div className="flex items-center gap-2 text-sm font-bold text-[#1B3B8B]">
          <QrCode size={17} className="text-[#F37021] shrink-0" aria-hidden="true" />
          <span>Official GyanHub Fonepay QR</span>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
          <ShieldCheck size={12} aria-hidden="true" /> Verified Merchant QR
        </span>
      </div>

      <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-12' : 'sm:grid-cols-2'} gap-4 items-center`}>
        {/* Official Verified QR Asset + Preview & Download */}
        <div
          className={`${compact ? 'sm:col-span-5' : ''} flex flex-col items-center justify-center bg-white border border-[#DCE5F7] rounded-xl p-3.5 shadow-2xs space-y-2.5`}
        >
          <a
            href={FONEPAY_QR_PREVIEW_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="Open full-size GyanHub Fonepay QR"
            className="block rounded-lg overflow-hidden border border-slate-100 hover:opacity-95 transition-opacity"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={FONEPAY_QR_PREVIEW_URL}
              alt="Official GyanHub Fonepay Payment QR Code"
              className="w-full max-w-[220px] h-auto object-contain mx-auto"
            />
          </a>
          <div className="flex flex-wrap items-center justify-center gap-2 w-full">
            <a
              href={FONEPAY_QR_PREVIEW_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCE5F7] bg-[#F4F7FC] text-[#1B3B8B] text-xs font-semibold hover:bg-blue-50 transition-colors"
            >
              <ExternalLink size={12} aria-hidden="true" /> View Full QR
            </a>
            <a
              href={FONEPAY_QR_DOWNLOAD_URL}
              download="GyanHubQR.jpeg"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1B3B8B] text-white text-xs font-semibold hover:bg-[#142B6F] transition-colors"
            >
              <Download size={12} aria-hidden="true" /> Download QR
            </a>
          </div>
        </div>

        {/* Payable Amount, Booking Ref & 4-Step Instructions */}
        <div className={`${compact ? 'sm:col-span-7' : ''} space-y-3 text-xs text-slate-700`}>
          <div className="rounded-xl bg-white border border-[#DCE5F7] p-3 space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {purposeLabel}
            </div>
            <div className="text-2xl font-extrabold text-[#F37021] tabular-nums">
              {formattedAmount}
            </div>
            {bookingReference && (
              <div className="text-[11px] text-slate-600 pt-0.5">
                Booking Reference:{' '}
                <strong className="font-mono text-[#1B3B8B] bg-[#EEF3FC] px-1.5 py-0.5 rounded">
                  {bookingReference}
                </strong>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="font-bold text-[#1B3B8B] text-xs">How to complete your payment:</div>
            <ol className="list-decimal pl-4 space-y-1 text-slate-700 leading-relaxed">
              <li>Scan the QR using a mobile banking application (or eSewa / Khalti / Fonepay).</li>
              <li>
                Complete the payment of <strong>{formattedAmount}</strong>.
              </li>
              <li>Upload the payment screenshot below.</li>
              <li>Submit for verification (reviewed manually by GyanHub Accounts).</li>
            </ol>
          </div>

          <div className="pt-1">
            <a
              href="https://wa.me/9779763695665"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-semibold text-xs transition-colors"
            >
              <MessageCircle size={13} aria-hidden="true" />
              <span>WhatsApp Support · +977 9763695665</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
