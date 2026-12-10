import { NextRequest } from 'next/server';
import { registryDatabase } from '@/lib/certificate-registry';
import { studentSession } from '@/lib/student-session';
import { certificateEmail } from '@/lib/certificate';

const bundleFees = new Map([['Architectural Design Bundle',5555],['Civil Engineering Bundle',5555],['Complete Engineering Package Bundle',9999]]);
async function lookup(req: NextRequest, create: boolean) {
  const headers = {'Cache-Control':'private, no-store'};
  const user = await studentSession();
  if (!user?.email_confirmed_at || !certificateEmail(user.email)) return new Response(null,{status:401,headers});
  const query=req.nextUrl.searchParams;
  const name=query.get('name')?.trim() || '';
  if (!name || name.length>254) return new Response(null,{status:400,headers});
  const db=registryDatabase();
  // The RPC matches an unclaimed guest order against the verified session email.
  const { data: orders,error }=await db.rpc('my_checkout_orders',{item_name:name,owner:user.id,address:user.email});
  if(error) return new Response(null,{status:503,headers});
  if(orders?.length>1) return Response.json({error:'Open the specific invoice in Billing.'},{status:409,headers});
  if(orders?.length) return Response.json(orders[0],{headers});
  if(query.get('mode')!=='recording') return Response.json({error:'Open the course booking or its invoice in Billing.'},{status:404,headers});
  let fee=bundleFees.get(name);
  if(fee===undefined) {
    const {data,error}=await db.from('recordings').select('course_name,standard_fee,discount').eq('is_active',true).eq('course_name',name).maybeSingle();
    if(error || !data) return new Response(null,{status:error?503:404,headers});
    fee=Math.round(Number(data.standard_fee)*(100-Number(data.discount || 0)))/100;
  }
  if(!Number.isFinite(fee) || fee<=0) return new Response(null,{status:409,headers});
  if(!create) return Response.json({id:null,remaining_amount:fee,locked_price:fee,order_type:'recording'},{headers});
  const contact=await req.json().catch(()=>null);
  if(!contact || ![contact.name,contact.phone].every(v=>typeof v==='string' && v.trim() && v.length<=254)) return new Response(null,{status:400,headers});
  const result=await db.rpc('reserve_recording_order',{owner:user.id,address:user.email,item_name:name,fee,learner:contact.name,phone:contact.phone});
  if(result.error) return new Response(null,{status:503,headers});
  return Response.json({id:result.data},{headers});
}
export async function GET(req:NextRequest){return lookup(req,false);}
export async function POST(req:NextRequest){
  if(req.headers.get('origin')!==req.nextUrl.origin) return new Response(null,{status:403});
  return lookup(req,true);
}
