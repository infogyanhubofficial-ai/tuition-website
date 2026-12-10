import { publicPage } from '@/lib/page-metadata';

export async function generateMetadata({ params }: { params: Promise<{ courseCode: string }> }) {
  const { courseCode } = await params;
  return publicPage('Classroom course ' + decodeURIComponent(courseCode), 'View classroom course details and batch availability.', '/offline-class/' + courseCode);
}

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
