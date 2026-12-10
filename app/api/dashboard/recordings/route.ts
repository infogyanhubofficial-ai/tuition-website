import { studentSession } from '@/lib/student-session';
import { registryDatabase } from '@/lib/certificate-registry';
import { certificateEmail } from '@/lib/certificate';
import { BUNDLES } from '@/lib/recording-catalog';

export async function GET() {
  const headers = {'Cache-Control':'private, no-store'};
  const user = await studentSession();
  if (!user) return new Response(null,{status:401,headers});
  const db = registryDatabase();
  const email = user.email_confirmed_at && certificateEmail(user.email);
  const owner = 'user_id.eq.' + user.id;
  const {data,error} = await db.from('orders_v2').select('order_name,status,remaining_amount,pending_amount,paid_amount')
    .eq('deleted',false).ilike('order_type','recording').or(email ? owner+',and(user_id.is.null,email.eq.'+JSON.stringify(email)+')' : owner);
  if(error) return new Response(null,{status:503,headers});
  const names = new Set<string>();
  for(const order of data) {
    if (!['verified','confirmed'].includes(String(order.status).toLowerCase()) || Number(order.remaining_amount)>0 || Number(order.pending_amount)>0 || !(Number(order.paid_amount)>0)) continue;
    const key = String(order.order_name).toLowerCase().replace(/ \(featured\)$/, '').trim();
    for(const name of BUNDLES[key] || [order.order_name]) names.add(name);
  }
  if(!names.size) return Response.json([],{headers});
  const records=await db.from('recordings').select('course_name,recording_link').in('course_name',Array.from(names));
  return records.error ? new Response(null,{status:503,headers}) : Response.json(records.data,{headers});
}
