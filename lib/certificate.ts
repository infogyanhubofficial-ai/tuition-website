import { siteUrl } from './site';

export const certificatePath = (code: string) => '/certificate/' + encodeURIComponent(code);
export function decodeCertificateSegment(segment: string) {
  try { return decodeURIComponent(segment); } catch { return segment; }
}
export const verificationUrl = (code: string) => siteUrl + certificatePath(code);

export function certificateImageUrl(path: string | null) {
  if (!path) return '/brand/placeholder-verify.png';
  if (/^https?:\/\//i.test(path)) return path;
  const key = path.replace(/^\/+/, '').replace(/^certificates\//, '');
  return process.env.NEXT_PUBLIC_SUPABASE_URL + '/storage/v1/object/public/certificates/' + key;
}

export interface PublicCertificate {
  certificate_code: string;
  name: string | null;
  email: string | null;
  status: string | null;
  issue_date: string | null;
  certificate_image: string | null;
  syllabus_name: string | null;
  syllabus_pdf: string | null;
  syllabi_v2: { duration: string | null; description: string | null } | null;
}

export function certificateEmail(value?: string | null) {
  const email = value?.trim();

  if (!email) return null;

  const normalized = email.toLowerCase();

  if (
    normalized === 'unknown@gmail.com' ||
    normalized === 'student@example.com'
  ) {
    return null;
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return null;
  }

  return email;
}
