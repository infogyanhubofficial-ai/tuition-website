import { publicPage } from '@/lib/page-metadata';

export const metadata = publicPage("Student reviews", "Read feedback on GyanHub courses.", "/review");

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
