import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { verificationUrl, decodeCertificateSegment } from '@/lib/certificate';
import { transcript } from '@/lib/certificate-registry';
import CertificateTranscriptClient from '../CertificateTranscriptClient';

export const dynamic = 'force-dynamic';
export default async function CertificatePage({ params }: { params: Promise<{ certificate_code: string }> }) {
  const certificate_code = decodeCertificateSegment((await params).certificate_code);
  const record = await transcript(certificate_code);
  if (!record) notFound();
  const shareUrl = verificationUrl(certificate_code);
  const qr = await QRCode.toDataURL(shareUrl);
  return <CertificateTranscriptClient {...record} shareUrl={shareUrl} qr={qr} />;
}
