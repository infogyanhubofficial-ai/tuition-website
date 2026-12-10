import { NextRequest } from 'next/server';
import { registryDatabase } from '@/lib/certificate-registry';
import { studentSession } from '@/lib/student-session';

export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) return new Response(null,{status:403});
  const body = await request.json().catch(() => null);
  if (!body || !['online','physical'].includes(body.kind) || !/^[a-f\d-]{36}$/i.test(body.item || '') ||
    ![body.learner,body.phone,body.address].every(v => typeof v === 'string' && v.trim().length && v.length <= 254) ||
    (body.note != null && (typeof body.note !== 'string' || body.note.length > 2000))) return new Response(null,{status:400});
  const user = await studentSession();
  const address = user?.email_confirmed_at ? user.email : body.address;
  const result = await registryDatabase().rpc('reserve_learning_order',{kind:body.kind,item:body.item,learner:body.learner,phone:body.phone,address,subject:user?.id ?? null,note:body.note ?? null});
  if (result.error) {console.error('Reservation failed',result.error.code);return Response.json({error:'The reservation could not be completed.'},{status:503});}
  return Response.json({orderId:result.data},{headers:{'Cache-Control':'private, no-store'}});
}
