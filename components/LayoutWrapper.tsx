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
  "/order",
  "/maintenance",
  "/priya-mam",
];

export default function LayoutWrapper({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "";

  const hideLayout = HIDDEN_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );

  return (
    <>
      <a href="#main-content" className="gh-skip-link print:hidden">
        Skip to main content
      </a>

      {!hideLayout && (
        <div className="print:hidden">
          <Navbar />
        </div>
      )}

      <main id="main-content" tabIndex={-1} className="flex-grow w-full outline-none">
        {children}
      </main>

      {!hideLayout && (
        <div className="site-footer print:hidden">
          <Footer />
        </div>
      )}
    </>
  );
}
