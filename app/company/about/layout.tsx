import { publicPage } from '@/lib/page-metadata';

export const metadata = publicPage("About GyanHub", "Learn about GyanHub and its engineering training.", "/company/about");

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
