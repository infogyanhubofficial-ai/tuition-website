'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';

function PreferencesInner() {
  const params = useSearchParams();
  const token = params.get('token') || '';
  const initialAction = params.get('action');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [emailMasked, setEmailMasked] = useState<string>('');
  const [marketingStatus, setMarketingStatus] = useState<string>('unknown');
  const [globalSuppressed, setGlobalSuppressed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError('This email preference link is invalid or expired.');
      setLoading(false);
      return;
    }
    fetch(`/api/email/preferences?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Unable to load preferences');
        setEmailMasked(data.emailMasked);
        setMarketingStatus(data.marketingStatus);
        setGlobalSuppressed(Boolean(data.globalSuppressed));
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [token]);

  async function updatePreference(action: 'unsubscribe' | 'resubscribe') {
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/email/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update preference');
      setMarketingStatus(data.marketingStatus);
      setNotice(
        action === 'unsubscribe'
          ? 'You have been unsubscribed from GyanHub promotional and course-announcement emails.'
          : 'You are now subscribed to GyanHub course updates and offers.'
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Update failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600">GyanHub Pvt. Ltd.</p>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">Email Preferences</h1>
        </div>

        {loading && <p className="text-slate-600">Loading your preferences...</p>}

        {!loading && error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm mb-4">{error}</div>
        )}

        {!loading && notice && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm mb-4">
            {notice}
          </div>
        )}

        {!loading && emailMasked && (
          <div className="space-y-5">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm">
              <div className="text-slate-500">Email address</div>
              <div className="font-semibold text-slate-900 mt-0.5">{emailMasked}</div>
              <div className="text-slate-500 mt-3">Promotional &amp; Course Announcements</div>
              <div className="font-semibold text-slate-900 mt-0.5 capitalize">
                {globalSuppressed ? 'Globally Blocked (Bounce/Complaint)' : marketingStatus}
              </div>
            </div>

            {initialAction === 'unsubscribe' && marketingStatus !== 'unsubscribed' && !notice && (
              <p className="text-sm text-slate-700">
                Click the button below to immediately unsubscribe from GyanHub marketing and announcement emails.
              </p>
            )}

            <div className="flex flex-wrap gap-3">
              {marketingStatus !== 'unsubscribed' && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => updatePreference('unsubscribe')}
                  className="px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
                >
                  {saving ? 'Updating...' : 'Unsubscribe from Marketing Emails'}
                </button>
              )}

              {marketingStatus !== 'subscribed' && !globalSuppressed && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => updatePreference('resubscribe')}
                  className="px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving ? 'Updating...' : 'Subscribe to Course Updates'}
                </button>
              )}
            </div>

            <p className="text-xs text-slate-500 leading-relaxed pt-2 border-t border-slate-100">
              Note: Essential service notifications (confirmed bookings, verified payment records, recording access,
              and issued certificates) are separate from optional promotional emails.
            </p>
          </div>
        )}

        <div className="mt-6 pt-4 border-t border-slate-100">
          <Link href="/" className="text-sm font-medium text-blue-600 hover:underline">
            &larr; Return to GyanHub
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function EmailPreferencesPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-slate-500">Loading...</div>}>
      <PreferencesInner />
    </Suspense>
  );
}
