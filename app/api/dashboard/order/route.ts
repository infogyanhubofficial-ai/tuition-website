import { studentSession } from '@/lib/student-session';
import { studentOrder } from '@/lib/student-order';

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const user = await studentSession();
  if (!user) return new Response(null, { status: 401, headers });
  const query = new URL(request.url).searchParams;
  const field = query.has('id') ? 'id' : query.has('enrollment_id') ? 'enrollment_id' : 'leads_id';
  const order = await studentOrder(user, query.get(field) || '', field);
  return order ? Response.json(order, { headers }) : new Response(null, { status: 404, headers });
}
