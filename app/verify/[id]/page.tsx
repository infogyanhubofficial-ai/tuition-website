import { byCode } from '@/lib/certificate-registry';
import { redirect, notFound } from 'next/navigation';
import { certificatePath, decodeCertificateSegment } from '@/lib/certificate';

export default async function LegacyVerification({ params }: { params: Promise<{ id: string }> }) {
  const code = decodeCertificateSegment((await params).id);
  if (!await byCode(code)) notFound();
  redirect(certificatePath(code));
}
