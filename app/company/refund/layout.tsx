import { publicPage } from '@/lib/page-metadata';

export const metadata = publicPage("Refund policy", "Read the terms for course cancellations and refunds.", "/company/refund");

export default function Layout({ children }: { children: React.ReactNode }) { return children; }
