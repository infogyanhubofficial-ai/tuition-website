import { redirect } from 'next/navigation';
import { certificatePath, decodeCertificateSegment } from '@/lib/certificate';

export default async function LegacyVerification({ params }: { params: Promise<{ id: string }> }) {
  redirect(certificatePath(decodeCertificateSegment((await params).id)));
}
