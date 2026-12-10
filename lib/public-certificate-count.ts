export async function publicCertificateCount(ids?: number[]): Promise<{ data: number | null }> {
  try {
    const response = await fetch('/api/registry/count' + (ids ? '?syllabi=' + ids.join(',') : ''), { cache: 'no-store' });
    return { data: response.ok ? await response.json() : null };
  } catch { return { data: null }; }
}
