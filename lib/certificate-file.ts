import 'server-only';
import { registryDatabase } from './certificate-registry';

const STORAGE_PREFIXES = [
  '/storage/v1/object/public/certificates/',
  '/storage/v1/object/authenticated/certificates/',
  '/storage/v1/object/sign/certificates/',
];

export function extractCertificateStorageKey(
  value: string | null | undefined,
  supabaseOrigin?: string | null
): string | null {
  if (!value) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;

  let key = trimmed.replace(/^\/+/, '').replace(/^certificates\//, '');
  if (/^https?:/i.test(trimmed)) {
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      return null;
    }
    const expectedOrigin = supabaseOrigin
      ? new URL(supabaseOrigin).origin
      : process.env.NEXT_PUBLIC_SUPABASE_URL
      ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin
      : null;
    if (!expectedOrigin || url.origin !== expectedOrigin) return null;
    const matchedPrefix = STORAGE_PREFIXES.find((p) => url.pathname.startsWith(p));
    if (!matchedPrefix) return null;
    try {
      key = decodeURIComponent(url.pathname.slice(matchedPrefix.length));
    } catch {
      return null;
    }
  }

  if (!key || key.split('/').some((part) => !part || part === '.' || part === '..')) {
    return null;
  }
  return key;
}

export async function certificateFile(
  value: string | null | undefined,
  options?: { downloadCode?: string | null }
) {
  const headers: Record<string, string> = {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  const missing = () => new Response(null, { status: 404, headers });
  const key = extractCertificateStorageKey(value);
  if (!key) return missing();

  const { data, error } = await registryDatabase().storage.from('certificates').download(key);
  if (error || !data) {
    const status = /not found|404|nosuchkey/i.test(String(error?.message || '')) ? 404 : 502;
    return new Response(null, { status, headers });
  }

  const contentType = String(data.type || '').toLowerCase();
  const isImage = /^image\/(png|jpeg|webp)$/i.test(contentType);
  const isPdf = contentType === 'application/pdf';
  if (!isImage && !isPdf) return new Response(null, { status: 415, headers });

  if (options?.downloadCode) {
    const ext = isPdf
      ? 'pdf'
      : contentType === 'image/png'
      ? 'png'
      : contentType === 'image/webp'
      ? 'webp'
      : 'jpg';
    const safeCode = options.downloadCode.replace(/[^A-Za-z0-9._-]+/g, '_') || 'certificate';
    headers['Content-Disposition'] = `attachment; filename="GyanHub_Certificate_${safeCode}.${ext}"`;
  }

  return new Response(data, { headers: { ...headers, 'Content-Type': contentType } });
}
