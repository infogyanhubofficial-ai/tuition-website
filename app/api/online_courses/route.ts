import { publicCourses } from '@/lib/public-courses';

export async function GET() {
  try { return Response.json(await publicCourses()); }
  catch (error) {
    console.error('Online courses lookup failed', error);
    return Response.json({ error: 'Course lookup failed' }, { status: 503 });
  }
}
