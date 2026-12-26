import { NextRequest } from 'next/server';
import { revalidatePath } from 'next/cache';
import { commandAccess } from '@/lib/command-auth';
import { registryDatabase, revalidateCertificateCount } from '@/lib/certificate-registry';

export async function POST(request: NextRequest) {
  const access = await commandAccess(request);
  if (!access.ok) return access;
  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) return new Response(null, { status: 403 });
  const { action, from, emails, ids, changes } = await request.json();
  const db = registryDatabase();
  let result;
  if (action === 'list' && Number.isSafeInteger(from) && from >= 0) {
    result = await db.from('certificates').select('*').order('created_at', { ascending: false })
      .order('id').range(from, from + 999);
  } else if (action === 'profiles' || action === 'holders') {
    if (!Array.isArray(emails) || !emails.every(e => typeof e === 'string')) return new Response(null, { status: 400 });
    result = action === 'profiles'
      ? await db.from('profiles').select('email,avatar_url,full_name').in('email', emails)
      : await db.from('certificates').select('email').eq('deleted', false).in('email', emails);
  } else if (Array.isArray(ids) && ids.length && ids.every(Number.isSafeInteger)) {
    if (action === 'update' && changes && Object.keys(changes).every(k =>
      ['name','email','syllabus_id','syllabus_name','issue_date','status','deleted','updated_at'].includes(k))) {
      result = await db.from('certificates').update(changes).in('id', ids);
      if (!result.error) {
        revalidateCertificateCount();
        try {
          revalidatePath('/certificate');
          revalidatePath('/certificate/[certificate_code]', 'page');
          revalidatePath('/');
        } catch {
          // non-fatal cache invalidation
        }
      }
    }
  }
  if (!result) return new Response(null, { status: 400 });
  return Response.json({ data: result.data, error: result.error && { message: result.error.message } },
    { status: result.error ? 500 : 200, headers: { 'Cache-Control': 'no-store' } });
}
