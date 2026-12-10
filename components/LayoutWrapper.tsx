"use client";

import { usePathname } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

const HIDDEN_ROUTES = [
  "/gh-command",
  "/company",
  "/admin",
  "/e-GP-Sample",
  "/review",
  "/dashboard",
];

export default function LayoutWrapper({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  // Matches the route itself (/gh-command) and any nested page (/gh-command/anypage)
  const hideLayout = HIDDEN_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );

  return (
    <>
      {!hideLayout && <div className="print:hidden"><Navbar /></div>}

      <main className="flex-grow w-full">{children}</main>

      {!hideLayout && <div className="site-footer print:hidden"><Footer /></div>}
    </>
  );
}