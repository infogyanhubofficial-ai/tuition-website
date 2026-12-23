import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { commandAccess } from '@/lib/command-auth';
import { processEmailQueueSlice } from '@/lib/email/engine';

export const runtime = 'nodejs';
export const maxDuration = 60;

function hasSweepBearer(req: NextRequest): boolean {
  const expected = process.env.EMAIL_SWEEP_SECRET;
  if (!expected) return false;
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  const token = auth.slice(7).trim();
  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!hasSweepBearer(req)) {
    const access = await commandAccess(req);
    if (!access.ok) return access;
  }

  try {
    const result = await processEmailQueueSlice(20);
    return NextResponse.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[email/sweep] error:', err);
    return NextResponse.json({ error: 'Queue sweep failed' }, { status: 500 });
  }
}
