import { NextRequest } from 'next/server';
import { registryDatabase } from '@/lib/certificate-registry';
import { certificateFile } from '@/lib/certificate-file';
import { commandAccess } from '@/lib/command-auth';

export async function GET(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  const { data, error } = await registryDatabase().from('certificates').select('certificate_image').eq('certificate_code', req.nextUrl.searchParams.get('code') || '').maybeSingle();
  if (error) return new Response(null, { status: 503 });
  return certificateFile(data?.certificate_image);
}
