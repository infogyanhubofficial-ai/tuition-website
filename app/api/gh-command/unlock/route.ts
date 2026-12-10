import { NextRequest, NextResponse } from 'next/server';
import { commandAccess } from '@/lib/command-auth';

export async function POST(request: NextRequest) {
  const credentials = request.headers.get('authorization');
  if (!credentials) return new Response(null, { status: 401 });
  const access = await commandAccess(new NextRequest(request.url, { headers: { authorization: credentials } }));
  if (!access.ok) return access;
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
