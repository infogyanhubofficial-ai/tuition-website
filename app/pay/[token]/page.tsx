'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { CheckCircle2, Clock, AlertTriangle, Upload, ShieldCheck } from 'lucide-react';

interface PayRemainingState {
  state: 'payable' | 'pending_verification' | 'fully_paid' | 'unavailable' | 'invalid';
  studentName?: string;
  courseName?: string;
  mode?: string;
  batchLabel?: string;
  agreedAmount?: number;
  paidAmount?: number;
  remainingAmount?: number;
  pendingAmount?: number;
  remainingVersion?: string;
  message?: string;
}

async function compressToWebp(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b && b.type === 'image/webp' ? resolve(b) : reject(new Error('WebP conversion failed'))),
      'image/webp',
      0.82
    );
  });
}

export default function ShareablePayRemainingPage() {
  const params = useParams<{ token: string }>();
  const token = decodeURIComponent(params?.token || '');

  const [data, setData] = useState<PayRemainingState | null>(null);
  const [loading, setLoading] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedOk, setSubmittedOk] = useState(false);

  const loadState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/pay-remaining?token=${encodeURIComponent(token)}`, { cache: 'no-store' });
      const json = await res.json();
      setData(json);
    } catch {
      setData({ state: 'invalid', message: 'Unable to load payment details right now.' });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (token) loadState();
  }, [token, loadState]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || data.state !== 'payable' || !data.remainingVersion || !data.remainingAmount) return;
    if (!file) {
      setError('Please upload your payment receipt screenshot first.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const webp = await compressToWebp(file);
      const res = await fetch(`/api/pay-remaining?quoted=${encodeURIComponent(String(data.remainingAmount))}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'image/webp',
          'x-payment-token': token,
          'x-remaining-version': data.remainingVersion,
        },
        body: webp,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Submission failed. Please refresh and try again.');
      setSubmittedOk(true);
      await loadState();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to submit payment proof.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#F7F9FC] py-8 px-4 flex items-center justify-center">
      <div className="w-full max-w-lg bg-white rounded-2xl border border-[#DCE3ED] shadow-sm overflow-hidden">
        {/* Brand Header */}
        <div className="h-1.5 bg-gradient-to-r from-[#12326B] via-[#12326B] to-[#F26B1D]" />
        <div className="px-6 py-5 border-b border-[#E8EDF4] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="GyanHub" className="w-10 h-10 rounded-lg object-contain" />
            <div>
              <div className="text-base font-extrabold text-[#12326B] leading-tight">
                Gyan<span className="text-[#F26B1D]">Hub</span>
              </div>
              <div className="text-[11px] text-[#5B6472]">Secure Remaining Balance Payment</div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
            <ShieldCheck size={13} /> No Login Needed
          </span>
        </div>

        <div className="p-6 space-y-5">
          {loading && <div className="text-sm text-[#5B6472] py-6 text-center">Verifying live balance...</div>}

          {!loading && data?.state === 'invalid' && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5">
              <AlertTriangle size={18} className="shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Payment Link Unavailable</div>
                <p className="mt-1 text-xs">{data.message || 'This link is invalid or has expired.'}</p>
              </div>
            </div>
          )}

          {!loading && data && data.state !== 'invalid' && (
            <>
              {/* Locked Order Summary */}
              <div className="p-4 rounded-xl bg-[#F7F9FC] border border-[#DCE3ED] space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#5B6472]">Student</span>
                  <strong className="text-[#111827]">{data.studentName}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5B6472]">Course</span>
                  <strong className="text-[#111827] text-right">{data.courseName}</strong>
                </div>
                {data.batchLabel && (
                  <div className="flex justify-between">
                    <span className="text-[#5B6472]">Batch</span>
                    <strong className="text-[#111827]">{data.batchLabel}</strong>
                  </div>
                )}
                <div className="pt-2 border-t border-[#DCE3ED] flex justify-between text-xs text-[#5B6472]">
                  <span>Agreed Fee / Verified Paid</span>
                  <span>
                    NPR {(data.agreedAmount ?? 0).toLocaleString()} / NPR {(data.paidAmount ?? 0).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between items-baseline pt-1">
                  <span className="font-bold text-[#111827]">Full Outstanding Balance</span>
                  <span className="text-xl font-extrabold text-[#F26B1D]">
                    NPR {(data.remainingAmount ?? 0).toLocaleString()}
                  </span>
                </div>
              </div>

              {data.state === 'fully_paid' && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-start gap-2.5">
                  <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">Already Fully Paid</div>
                    <p className="mt-1 text-xs">No remaining balance is due for this admission. Thank you!</p>
                  </div>
                </div>
              )}

              {(data.state === 'pending_verification' || submittedOk) && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-start gap-2.5">
                  <Clock size={18} className="shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">Payment Submitted &mdash; Awaiting Verification</div>
                    <p className="mt-1 text-xs">
                      A payment proof of <strong>NPR {(data.pendingAmount || data.remainingAmount || 0).toLocaleString()}</strong> is currently under review by GyanHub Administration. Please do not submit a duplicate payment.
                    </p>
                  </div>
                </div>
              )}

              {data.state === 'unavailable' && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 text-xs">
                  {data.message}
                </div>
              )}

              {data.state === 'payable' && !submittedOk && (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="p-4 rounded-xl bg-[#EEF4FD] border border-[#C2CEE0] text-xs text-[#12326B] space-y-1.5">
                    <div className="font-bold text-sm">How to Pay (Full Remaining Balance Only)</div>
                    <p>
                      Transfer exactly <strong>NPR {(data.remainingAmount ?? 0).toLocaleString()}</strong> via eSewa, Khalti, Fonepay, or Bank Transfer to GyanHub Pvt. Ltd., then upload your payment screenshot below.
                    </p>
                    <p className="text-[11px] text-[#5B6472]">
                      Need QR or bank details? WhatsApp us at{' '}
                      <a href="https://wa.me/9779763695665" target="_blank" rel="noopener noreferrer" className="underline font-semibold text-[#12326B]">
                        +977 9763695665
                      </a>
                      .
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#111827] mb-1.5">
                      Upload Payment Screenshot (PNG, JPG, or WebP)
                    </label>
                    <label className="flex flex-col items-center justify-center border-2 border-dashed border-[#C2CEE0] rounded-xl p-5 cursor-pointer hover:bg-[#F7F9FC] transition-colors">
                      <Upload size={20} className="text-[#12326B] mb-1.5" />
                      <span className="text-xs font-medium text-[#12326B]">
                        {file ? file.name : 'Click to select payment receipt image'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => setFile(e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>

                  {error && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || !file}
                    className="w-full py-3 rounded-xl bg-[#F26B1D] hover:bg-[#d95a12] text-white text-sm font-bold transition-colors disabled:opacity-50"
                  >
                    {submitting
                      ? 'Submitting Securely...'
                      : `Submit Payment Proof (NPR ${(data.remainingAmount ?? 0).toLocaleString()})`}
                  </button>
                </form>
              )}
            </>
          )}

          <div className="pt-4 border-t border-[#E8EDF4] text-[11px] text-[#5B6472] text-center space-y-1">
            <p>
              This link authorizes payment only for this specific admission and does not grant access to student records.
            </p>
            <p>
              For official VAT bills, please contact GyanHub Administration &middot;{' '}
              <Link href="/" className="text-[#12326B] hover:underline font-medium">
                www.gyanhub.com.np
              </Link>
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
