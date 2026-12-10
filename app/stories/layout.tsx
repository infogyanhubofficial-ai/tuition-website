import { publicPage } from '@/lib/page-metadata';

export const metadata = publicPage("GyanHub stories", "Read published articles from GyanHub contributors.", "/stories");

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
