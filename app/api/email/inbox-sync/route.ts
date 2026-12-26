import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { commandAccess } from '@/lib/command-auth';
import { syncGmailInbox } from '@/lib/email/inbox-sync';

export const maxDuration = 30;

function timingSafeMatch(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function isAuthorizedCron(req: NextRequest): boolean {
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!bearer) return false;
  const secrets = [process.env.EMAIL_SWEEP_SECRET, process.env.CRON_SECRET]
    .map((s) => (s || '').trim())
    .filter((s) => s.length >= 16);
  return secrets.some((s) => timingSafeMatch(bearer, s));
}

let activeInboxSyncPromise: Promise<Awaited<ReturnType<typeof syncGmailInbox>>> | null = null;

async function handleSync(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    const access = await commandAccess(req);
    if (!access.ok) return access;
  }

  try {
    if (!activeInboxSyncPromise) {
      activeInboxSyncPromise = syncGmailInbox({ maxPerFolder: 20 }).finally(() => {
        activeInboxSyncPromise = null;
      });
    }
    const result = await activeInboxSyncPromise;
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err: unknown) {
    console.error('[email/inbox-sync] error:', err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Inbox sync failed' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function GET(req: NextRequest) {
  return handleSync(req);
}

export async function POST(req: NextRequest) {
  return handleSync(req);
}
