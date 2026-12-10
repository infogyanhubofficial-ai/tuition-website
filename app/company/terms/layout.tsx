import { publicPage } from '@/lib/page-metadata';

export const metadata = publicPage("Terms of service", "Read the terms for using GyanHub services.", "/company/terms");

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
