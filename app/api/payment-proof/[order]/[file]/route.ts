import { NextRequest } from 'next/server';
import { registryDatabase } from '@/lib/certificate-registry';
import { commandAccess } from '@/lib/command-auth';
import { studentSession } from '@/lib/student-session';
import { studentOrder } from '@/lib/student-order';

export async function GET(req: NextRequest, { params }: { params: Promise<{order:string;file:string}> }) {
  const {order,file} = await params;
  const headers = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
  if (![order,file].every(value => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value))) return new Response(null,{status:404,headers});
  const db = registryDatabase();
  const admin = (await commandAccess(req)).ok;
  const user = admin ? null : await studentSession();
  const record = admin ? (await db.from('orders_v2').select('payment_screenshots').eq('id',order).maybeSingle()).data : user && await studentOrder(user,order);
  if (!record?.payment_screenshots?.includes('/api/payment-proof/'+order+'/'+file)) return new Response(null,{status:404,headers});
  const {data,error} = await db.storage.from('order-proofs').download(order+'/'+file+'.webp');
  return data && !error ? new Response(data,{headers:{...headers,'Content-Type':'image/webp'}}) : new Response(null,{status:404,headers});
}
