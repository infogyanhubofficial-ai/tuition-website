import 'server-only';
import { registryDatabase } from './certificate-registry';

export async function certificateFile(value: string | null | undefined) {
  const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
  const missing = () => new Response(null, { status: 404, headers });
  if (!value) return missing();
  let key = value.replace(/^\/+/, '').replace(/^certificates\//, '');
  if (/^https?:/i.test(value)) {
    const url = new URL(value);
    const prefix = '/storage/v1/object/public/certificates/';
    if (url.origin !== new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin || !url.pathname.startsWith(prefix)) return missing();
    key = decodeURIComponent(url.pathname.slice(prefix.length));
  }
  if (key.split('/').some(part => !part || part === '.' || part === '..')) return missing();
  const { data, error } = await registryDatabase().storage.from('certificates').download(key);
  if (error || !data) return new Response(null, { status: 502, headers });
  if (!/^image\/(png|jpeg|webp)$/i.test(data.type)) return new Response(null, { status: 415, headers });
  return new Response(data, { headers: { ...headers, 'Content-Type': data.type } });
}
