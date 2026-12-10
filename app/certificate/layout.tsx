import { publicPage } from '@/lib/page-metadata';

export const metadata = publicPage("Verify a certificate", "Search GyanHub certificate records by name, code or email.", "/certificate");

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
