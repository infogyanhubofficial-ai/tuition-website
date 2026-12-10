import { NextRequest } from 'next/server';
import { studentSession } from '@/lib/student-session';
import { studentOrder } from '@/lib/student-order';
import { registryDatabase } from '@/lib/certificate-registry';

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (origin !== req.nextUrl.origin) return new Response(null,{status:403});
  const user = await studentSession();
  if (!user) return new Response(null,{status:401});
  const query = req.nextUrl.searchParams;
  const field = query.has('id') ? 'id' : query.has('enrollment_id') ? 'enrollment_id' : 'leads_id';
  const order = await studentOrder(user,query.get(field) || '',field);
  if (!order) return new Response(null,{status:404});
  const due = Number(order.remaining_amount);
  const deposit = Math.min(due, Math.round(Number(order.locked_price) * 0.1));
  const quoted = Number(query.get('quoted'));
  const amount = quoted === due ? due : order.order_type?.toLowerCase() !== "recording" && quoted === deposit ? deposit : 0;
  if (!(amount > 0) || !Number.isFinite(amount) || Number(order.pending_amount) > 0) return new Response(null,{status:409});
  const length = Number(req.headers.get('content-length'));
  if (!(length > 0 && length <= 4_000_000) || req.headers.get('content-type') !== 'image/webp') return new Response(null,{status:415});
  const bytes = Buffer.from(await req.arrayBuffer());
  if (bytes.length !== length || bytes.toString('ascii',0,4) !== 'RIFF' || bytes.toString('ascii',8,12) !== 'WEBP') return new Response(null,{status:415});
  const file = crypto.randomUUID();
  const key = order.id+'/'+file+'.webp';
  const db = registryDatabase();
  const storage = db.storage.from('order-proofs');
  const uploaded = await storage.upload(key,bytes,{contentType:'image/webp',upsert:false});
  if (uploaded.error) return new Response(null,{status:503});
  const proof = '/api/payment-proof/'+order.id+'/'+file;
  let update = db.from('orders_v2').update({pending_amount:amount,payment_screenshots:[...(order.payment_screenshots || []),proof],status:'pending',updated_at:new Date().toISOString()})
    .eq('id',order.id).eq('deleted',false).eq('remaining_amount',due);
  update = order.user_id ? update.eq('user_id',user.id) : update.is('user_id',null).eq('email',order.email);
  update = order.pending_amount === null ? update.is('pending_amount',null) : update.eq('pending_amount',order.pending_amount);
  const result = await update.select('id').maybeSingle();
  if (result.error || !result.data) {
    // Only discard on a confirmed conflict. A transport error can follow a committed update.
    if (!result.error) await storage.remove([key]);
    return new Response(null,{status:result.error ? 503 : 409});
  }
  return Response.json({amount},{headers:{'Cache-Control':'private, no-store'}});
}
