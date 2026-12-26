import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { revalidateTag, unstable_cache } from 'next/cache';
import { cache } from 'react';
import { certificatePath, certificateEmail, type PublicCertificate } from './certificate';

export const CERTIFICATE_COUNT_CACHE_TAG = 'certificate-count';

export function revalidateCertificateCount() {
  try {
    revalidateTag(CERTIFICATE_COUNT_CACHE_TAG, 'max');
  } catch {
    // Non-fatal outside Next.js request context (e.g. unit tests)
  }
}

export function registryDatabase() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const fields = 'id,certificate_code,name,email,status,issue_date,certificate_image,syllabus_name,syllabus_pdf,syllabi_v2:syllabus_id(duration,description)';
type Row = PublicCertificate & { id: number };

function publicRecord({ id: _id, email, ...record }: Row): PublicCertificate {
  return { ...record, certificate_image: record.certificate_image ? certificatePath(record.certificate_code) + "/image" : null, email: certificateEmail(email) };
}

export const byCode = cache(async (code: string) => {
  const { data, error } = await registryDatabase().from('certificates').select(fields)
    .eq('certificate_code', code).eq('deleted', false).maybeSingle<Row>();
  if (error) lookupFailed('certificate detail', error);
  return data;
});

// PostgREST's imatch operator uses PostgreSQL regular expressions. Quote every
// metacharacter before adding our own anchors for whole-field comparisons.
function literalPattern(value: string) {
  return Array.from(value, char => '\\.^$|?*+()[]{}'.includes(char) ? '\\' + char : char).join('');
}

function exactText(value: string) {
  return '^[[:space:]]*' + literalPattern(value.trim()) + '[[:space:]]*$';
}

function visibleRecords() {
  return registryDatabase().from('certificates').select(fields).eq('deleted', false)
    .order('issue_date', { ascending: false, nullsFirst: false }).order('id', { ascending: false });
}

function holder(email: string, name?: string) {
  const rows = visibleRecords().filter('email', 'imatch', exactText(email));
  return name === undefined ? rows : rows.filter('name', 'imatch', exactText(name));
}

function lookupFailed(operation: string, error: { code: string; message: string }): never {
  console.error('[certificate registry]', operation, error.code, error.message);
  throw new Error('Certificate lookup failed');
}

async function holderRecords(email: string, name?: string) {
  const { data, error } = await holder(email, name).limit(30).returns<Row[]>();
  if (error) lookupFailed('holder lookup', error);
  return data.map(publicRecord);
}

export async function legacyCode(name: string, email: string) {
  if (!name.trim() || !certificateEmail(email)) return null;
  const { data, error } = await holder(email, name).limit(1).maybeSingle<Row>();
  if (error) lookupFailed('legacy lookup', error);
  return data?.certificate_code;
}

export async function searchRegistry(query: string) {
  if (query.trim().length < 3 || query.length > 254 || /[%*]/.test(query)) return [];
  if (query.includes('@')) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(query)) return [];
    return certificateEmail(query) ? holderRecords(query) : [];
  }
  const code = await visibleRecords().filter('certificate_code', 'imatch', exactText(query)).limit(1).returns<Row[]>();
  if (code.error) lookupFailed('code search', code.error);
  if (code.data.length) return code.data.map(publicRecord);

  const names = await visibleRecords().filter('name', 'imatch', literalPattern(query)).limit(30).returns<Row[]>();
  if (names.error) lookupFailed('name search', names.error);
  return names.data.map(publicRecord);
}

export async function transcript(code: string) {
  const record = await byCode(code);
  if (!record) return null;
  // Imports use shared placeholders for unknown students. Never group on those addresses.
  const email = record.email?.trim().toLowerCase();
  const certs = email && record.name?.trim() && !['unknown@gmail.com','student@example.com'].includes(email)
    ? await holderRecords(email, record.name) : [];
  return { cert: publicRecord(record), certs: certs.some(c => c.certificate_code === code) ? certs : [publicRecord(record)] };
}

const cachedCertificateCount = unstable_cache(
  async (normalizedIdsKey: string): Promise<number> => {
    let query = registryDatabase()
      .from('certificates')
      .select('id', { count: 'exact', head: true })
      .eq('deleted', false);
    if (normalizedIdsKey) {
      const ids = normalizedIdsKey.split(',').map(Number).filter(Number.isFinite);
      if (ids.length > 0) {
        query = query.in('syllabus_id', ids).eq('status', 'active');
      }
    }
    const { count, error } = await query;
    if (error) lookupFailed('certificate count', error);
    return count ?? 0;
  },
  ['public-certificate-count'],
  { revalidate: 300, tags: [CERTIFICATE_COUNT_CACHE_TAG] }
);

export async function certificateCount(syllabusIds?: number[]) {
  const normalizedIdsKey = syllabusIds?.length
    ? Array.from(new Set(syllabusIds.filter((n) => Number.isInteger(n) && n > 0)))
        .sort((a, b) => a - b)
        .join(',')
    : '';
  return cachedCertificateCount(normalizedIdsKey);
}

export async function studentCertificates(email: string) {
  if (!certificateEmail(email)) return [];
  const { data, error } = await registryDatabase().from('certificates')
    .select('id,name,certificate_code,issue_date,syllabus_name,status').eq('deleted', false)
    .filter('email', 'imatch', exactText(email)).order('issue_date', { ascending: false, nullsFirst: false }).order('id', { ascending: false });
  if (error) lookupFailed('student certificates', error);
  return data;
}
