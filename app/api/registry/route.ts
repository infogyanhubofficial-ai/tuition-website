import { searchRegistry } from '@/lib/certificate-registry';
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams.get('search')?.trim();
  try {
    const rows = query && query.length <= 512 ? await searchRegistry(query) : [];
    return Response.json(rows, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return Response.json({ error: 'Certificate lookup failed' }, { status: 503 });
  }
}
