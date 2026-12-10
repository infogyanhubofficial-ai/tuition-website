import { NextRequest } from 'next/server';
import sharp from 'sharp';
import { registryDatabase } from '@/lib/certificate-registry';
import { commandAccess } from '@/lib/command-auth';

export async function POST(req:NextRequest) {
  if(req.headers.get('origin')!==req.nextUrl.origin) return new Response(null,{status:403});
  const length=Number(req.headers.get('content-length'));
  if(!(length>0 && length<=10_000_000)) return new Response(null,{status:413});
  const fileId=crypto.randomUUID()+'.webp';
  const url='/gh-command/files/'+fileId;
  const admin=req.nextUrl.searchParams.has('admin');
  const db=registryDatabase();
  if(admin) {const access=await commandAccess(req);if(!access.ok) return access;}
  const body=await req.formData();
  const image=body.get('image');
  if(!(image instanceof File) || !['image/png','image/webp','image/jpeg'].includes(image.type)) return new Response(null,{status:415});
  const amount=Number(body.get('amount'));
  const token=String(body.get('token') || '');
  const billNo=String(body.get('bill') || '');
  let bill;
  if(!admin) {
    if(!/^[a-f0-9-]{36}$/i.test(token) || !billNo || billNo.length>100 || !(amount>0 && Number.isFinite(amount))) return new Response(null,{status:400});
    const lookup=await db.rpc('get_public_vat_bill',{p_bill_no:billNo,p_token:token}).maybeSingle<{
      id:string; grand_total:number; verified_paid_amount:number; unverified_payment_amount:number|null; payment_status:string;
    }>();
    if(!lookup.data) return new Response(null,{status:404});
    bill=lookup.data;
    if(bill.payment_status==='cancelled' || amount>bill.grand_total-bill.verified_paid_amount-Number(bill.unverified_payment_amount)) return new Response(null,{status:409});
  }
  const bytes=await sharp(Buffer.from(await image.arrayBuffer()),{limitInputPixels:20_000_000}).rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).webp().toBuffer().catch(()=>null);
  if(!bytes) return new Response(null,{status:415});
  const storage=db.storage.from('order-proofs');
  const key='vat/'+fileId;
  if((await storage.upload(key,bytes,{contentType:'image/webp'})).error) return new Response(null,{status:503});
  if(bill) {
    let update=db.from('vat_bills').update({payment_screenshot_url:url,unverified_payment_amount:Number(bill.unverified_payment_amount)+amount,updated_at:new Date().toISOString()})
      .eq('id',bill.id).eq('public_token',token).eq('payment_status',bill.payment_status).eq('grand_total',bill.grand_total).eq('verified_paid_amount',bill.verified_paid_amount);
    update=bill.unverified_payment_amount===null?update.is('unverified_payment_amount',null):update.eq('unverified_payment_amount',bill.unverified_payment_amount);
    const result=await update.select('id').maybeSingle();
    if(result.error || !result.data) {if(!result.error) await storage.remove([key]);return new Response(null,{status:result.error?503:409});}
  }
  return Response.json({url},{headers:{'Cache-Control':'private, no-store'}});
}
