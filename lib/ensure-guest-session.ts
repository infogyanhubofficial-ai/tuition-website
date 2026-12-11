
'use client';

let pendingSession: Promise<void> | null = null;

export function ensureGuestSession(): Promise<void> {
  if (pendingSession) {
    return pendingSession;
  }

  pendingSession = (async () => {
    const response = await fetch('/api/guest-session', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
    });

    if (!response.ok) {
      throw new Error(
        'Unable to initialize checkout. Please try again.'
      );
    }

    const data = await response.json();

    if (data.ready !== true) {
      throw new Error('Checkout session unavailable.');
    }
  })().finally(() => {
    pendingSession = null;
  });

  return pendingSession;
}
