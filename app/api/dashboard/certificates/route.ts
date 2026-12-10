import { studentSession } from '@/lib/student-session';
import { certificateEmail } from '@/lib/certificate';
import { studentCertificates } from '@/lib/certificate-registry';

export async function GET() {
  const user = await studentSession();
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!user) return new Response(null, { status: 401, headers });
  const email = user.email_confirmed_at && certificateEmail(user.email);
  try { return Response.json(email ? await studentCertificates(email) : [], { headers }); }
  catch { return new Response(null, { status: 503, headers }); }
}
