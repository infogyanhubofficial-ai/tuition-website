import { searchRegistry } from '@/lib/certificate-registry';
let windowStart = 0;
let lookups = 0;

// Per-process budget, independent of client-controlled forwarding headers.
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get('search')?.trim();
  if (!query || query.length < 3 || query.length > 254) return Response.json([], { headers: { "Cache-Control": "no-store" } });
  const now = Date.now();
  if (now - windowStart >= 60_000) { windowStart = now; lookups = 0; }
  if (++lookups > 120) return Response.json({ error: "Too many searches" }, { status: 429, headers: { "Retry-After": String(Math.ceil((60_000 - now + windowStart) / 1000)), "Cache-Control": "no-store" } });
  try {
    const rows = await searchRegistry(query);
    return Response.json(rows, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return Response.json({ error: 'Certificate lookup failed' }, { status: 503 });
  }
}
