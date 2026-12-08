import { notFound, redirect } from 'next/navigation';
import { certificatePath } from '@/lib/certificate';
import { certificateCount, legacyCode } from '@/lib/certificate-registry';
import SearchPortal from './SearchPortal';

export const dynamic = 'force-dynamic';
function decodeLegacy(value: string) {
  try { return decodeURIComponent(value).trim(); } catch { return value.trim(); }
}
export default async function CertificatePage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { name, email } = await searchParams;
  if (name !== undefined || email !== undefined) {
    if (typeof name !== 'string' || typeof email !== 'string') notFound();
    let code = await legacyCode(name, email);
    if (!code && (decodeLegacy(name) !== name || decodeLegacy(email) !== email))
      code = await legacyCode(decodeLegacy(name), decodeLegacy(email));
    if (!code) notFound();
    redirect(certificatePath(code));
  }
  return <SearchPortal count={await certificateCount()} />;
}
