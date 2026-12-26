import { certificateCount } from '@/lib/certificate-registry';

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get('syllabi');
  if (raw !== null && !/^[1-9]\d{0,8}(,[1-9]\d{0,8}){0,19}$/.test(raw)) return new Response(null, { status: 400 });
  const ids = raw
    ? Array.from(new Set(raw.split(',').map(Number))).sort((a, b) => a - b)
    : undefined;
  const headers = { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' };
  try { return Response.json(await certificateCount(ids), { headers }); }
  catch { return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}
