import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { commandAccess } from '@/lib/command-auth';
import { processEmailQueueSlice } from '@/lib/email/engine';
import { sweepEligibleFullyPaidAdmissions } from '@/lib/email/automations';

export const runtime = 'nodejs';
export const maxDuration = 60;

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function hasSweepBearer(req: NextRequest): boolean {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  const token = auth.slice(7).trim();
  if (!token) return false;
  const sweepSecret = process.env.EMAIL_SWEEP_SECRET;
  const cronSecret = process.env.CRON_SECRET;
  if (sweepSecret && timingSafeEqualStr(token, sweepSecret)) return true;
  if (cronSecret && timingSafeEqualStr(token, cronSecret)) return true;
  return false;
}

async function handleSweep(req: NextRequest) {
  if (!hasSweepBearer(req)) {
    const access = await commandAccess(req);
    if (!access.ok) return access;
  }

  try {
    const a2Sweep = await sweepEligibleFullyPaidAdmissions(25);
    const result = await processEmailQueueSlice(20);
    return NextResponse.json({ ok: true, a2Sweep, ...result }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[email/sweep] error:', err);
    return NextResponse.json({ error: 'Queue sweep failed' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return handleSweep(req);
}

export async function POST(req: NextRequest) {
  return handleSweep(req);
}
