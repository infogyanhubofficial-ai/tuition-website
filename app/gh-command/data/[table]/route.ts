import { NextRequest } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { commandAccess } from '@/lib/command-auth';
import {
  fetchWithDeadline,
  isAbortOrTimeoutError,
  ROUTE_DEADLINES_MS,
} from '@/lib/supabase-resilience';

const PUBLIC_CATALOG_TABLES = new Set([
  'course_batches_v2',
  'online_courses_v2',
  'online_tutors',
  'physicalcourses',
  'recordings',
  'reviews',
  'syllabi_v2',
]);

// Only the public-schema tables used by the command screens. Never forward a
// schema, RPC name, credential, host or arbitrary path supplied by a caller.
const tables = new Set(['course_batches_v2','crm_leads','enrollments_v2','gyanhub_accounting','online_courses_v2','online_tutors','orders_v2','outgoing_vat_bills','physical_leads','physicalcourses','reviews','syllabi_v2','vat_bills']);
async function handle(req:NextRequest,{params}:{params:Promise<{table:string}>}) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  if (!['GET','HEAD'].includes(req.method) && req.headers.get('origin')!==req.nextUrl.origin) return new Response(null,{status:403});
  const {table}=await params;
  if(!tables.has(table)) return new Response(null,{status:404});
  // Add Numbers owns the effective import timestamp. Keep existing duplicate deletion separate.
  if (table === 'crm_leads' && ['POST', 'PATCH'].includes(req.method)) {
    return new Response(null, {status:403});
  }
  const protectedTables = new Set([
    'orders_v2',
    'enrollments_v2',
    'physical_leads',
  ]);

  if (protectedTables.has(table) && !['GET', 'HEAD'].includes(req.method)) {
    return new Response(JSON.stringify({ error: 'Use the dedicated secure operation.' }), {
      status: 403, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
    });
  }
  const url=new URL('/rest/v1/'+table,process.env.NEXT_PUBLIC_SUPABASE_URL);
  const forwardParams = new URLSearchParams(req.nextUrl.search);
  const orClauses = forwardParams.getAll('or');
  if (orClauses.length > 1) {
    forwardParams.delete('or');
    const combinedOr = orClauses.map((o) => `or${o}`).join(',');
    const existingAnd = forwardParams.get('and');
    if (existingAnd && existingAnd.startsWith('(') && existingAnd.endsWith(')')) {
      forwardParams.set('and', `(${existingAnd.slice(1, -1)},${combinedOr})`);
    } else {
      forwardParams.set('and', `(${combinedOr})`);
    }
  }
  url.search = forwardParams.toString().replace(/\+/g, '%20');
  const headers=new Headers({apikey:process.env.SUPABASE_SERVICE_ROLE_KEY!,Authorization:'Bearer '+process.env.SUPABASE_SERVICE_ROLE_KEY!});
  for(const key of ['accept','content-type','prefer','range','range-unit']) {
    const value=req.headers.get(key);
    if(value) headers.set(key,value);
  }
  const isRead = ['GET', 'HEAD'].includes(req.method);
  const deadlineMs = isRead ? ROUTE_DEADLINES_MS.PROXY_READ : ROUTE_DEADLINES_MS.PROXY_WRITE;
  let response: Response;
  try {
    response = await fetchWithDeadline(
      url,
      {
        method: req.method,
        headers,
        body: ['POST', 'PATCH'].includes(req.method) ? await req.text() : undefined,
        cache: 'no-store',
        redirect: 'error',
        signal: req.signal,
      },
      deadlineMs
    );
  } catch (err) {
    if (isAbortOrTimeoutError(err)) {
      return new Response(
        JSON.stringify({
          error: isRead
            ? 'Database request timed out. Please refresh and try again.'
            : 'Request timed out before confirmation. Refresh and verify whether your change was saved before retrying.',
        }),
        {
          status: 504,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'private, no-store',
            'Retry-After': '5',
          },
        }
      );
    }
    return new Response(
      JSON.stringify({ error: 'Database service temporarily unavailable. Refresh before retrying.' }),
      {
        status: 503,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
      }
    );
  }
  const out=new Headers({'Cache-Control':'private, no-store'});
  for(const key of ['content-type','content-range','range-unit','preference-applied']){
    const value=response.headers.get(key);
    if(value) out.set(key,value);
  }
  if (response.ok && !['GET', 'HEAD'].includes(req.method) && PUBLIC_CATALOG_TABLES.has(table)) {
    try {
      revalidateTag('published-home', 'max');
      revalidateTag('public-catalog', 'max');
      revalidatePath('/');
      revalidatePath('/onlinecourse');
      revalidatePath('/onlinecourse/[courseCode]', 'page');
      revalidatePath('/offline-class');
      revalidatePath('/recording');
      revalidatePath('/syllabus/[id]', 'page');
    } catch {
      // non-fatal cache invalidation
    }
  }
  return new Response(response.body,{status:response.status,headers:out});
}
export {handle as GET,handle as HEAD,handle as POST,handle as PATCH,handle as DELETE};
