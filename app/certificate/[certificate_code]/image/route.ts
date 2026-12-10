import { byCode } from '@/lib/certificate-registry';
import { certificateFile } from '@/lib/certificate-file';
import { decodeCertificateSegment } from '@/lib/certificate';

export async function GET(_: Request, { params }: { params: Promise<{ certificate_code: string }> }) {
  const cert = await byCode(decodeCertificateSegment((await params).certificate_code));
  return certificateFile(cert?.certificate_image);
}
