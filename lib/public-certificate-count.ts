const inFlightCounts = new Map<string, Promise<{ data: number | null }>>();
const resolvedCounts = new Map<string, { data: number; expiresAt: number }>();
const CLIENT_TTL_MS = 300_000;

export async function publicCertificateCount(ids?: number[]): Promise<{ data: number | null }> {
  const normalized = ids?.length
    ? Array.from(new Set(ids.filter((n) => Number.isInteger(n) && n > 0)))
        .sort((a, b) => a - b)
        .join(',')
    : '';
  const now = Date.now();
  const cached = resolvedCounts.get(normalized);
  if (cached && cached.expiresAt > now) {
    return { data: cached.data };
  }
  const existing = inFlightCounts.get(normalized);
  if (existing) return existing;

  const url = '/api/registry/count' + (normalized ? '?syllabi=' + normalized : '');
  const pending = (async (): Promise<{ data: number | null }> => {
    try {
      const response = await fetch(url);
      if (!response.ok) return { data: null };
      const value = await response.json();
      if (typeof value === 'number' && Number.isFinite(value)) {
        resolvedCounts.set(normalized, { data: value, expiresAt: Date.now() + CLIENT_TTL_MS });
        return { data: value };
      }
      return { data: null };
    } catch {
      return { data: null };
    } finally {
      inFlightCounts.delete(normalized);
    }
  })();

  inFlightCounts.set(normalized, pending);
  return pending;
}
