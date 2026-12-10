import { publicPage } from '@/lib/page-metadata';

export const metadata = publicPage("Frequently asked questions", "Find answers about courses and learning at GyanHub.", "/company/faqs");

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
