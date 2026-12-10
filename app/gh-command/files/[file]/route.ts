import { NextRequest } from 'next/server';
import { commandAccess } from '@/lib/command-auth';
import { registryDatabase } from '@/lib/certificate-registry';

export async function GET(req:NextRequest,{params}:{params:Promise<{file:string}>}) {
  const access=await commandAccess(req);
  if (!access.ok) return access;
  const {file}=await params;
  if (!/^[a-f0-9-]{36}\.webp$/.test(file)) return new Response(null,{status:404});
  const {data}=await registryDatabase().storage.from('order-proofs').download('vat/'+file);
  return data ? new Response(data,{headers:{'Content-Type':'image/webp','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}}) : new Response(null,{status:404});
}
