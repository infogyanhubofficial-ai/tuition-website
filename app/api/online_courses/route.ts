import { publicCourses } from '@/lib/public-courses';

export async function GET() {
  try {
    return Response.json(await publicCourses(), {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
        'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=300, stale-while-revalidate=600',
      },
    });
  }
  catch (error) {
    console.error('Online courses lookup failed', error);
    return Response.json({ error: 'Course lookup failed' }, { status: 503 });
  }
}
