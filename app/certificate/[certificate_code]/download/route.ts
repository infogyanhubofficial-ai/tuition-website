import { byCode } from '@/lib/certificate-registry';
import { certificateFile } from '@/lib/certificate-file';
import { decodeCertificateSegment } from '@/lib/certificate';

export const dynamic = 'force-dynamic';

/**
 * Authenticated server-side proxy for downloading a published GyanHub certificate
 * from the private `certificates` Supabase Storage bucket.
 *
 * Prevents 404 NoSuchBucket errors caused by linking directly to private storage
 * URLs in certificate emails or student dashboards.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ certificate_code: string }> }
) {
  const code = decodeCertificateSegment((await params).certificate_code).trim();
  if (!code || code.length > 120) {
    return new Response('Certificate not found', {
      status: 404,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  }

  const cert = await byCode(code);
  const status = String(cert?.status || '').trim().toLowerCase();
  if (!cert || !cert.certificate_image || status === 'suspended' || status === 'revoked') {
    return new Response('Certificate file unavailable', {
      status: 404,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  }

  return certificateFile(cert.certificate_image, { downloadCode: cert.certificate_code });
}
