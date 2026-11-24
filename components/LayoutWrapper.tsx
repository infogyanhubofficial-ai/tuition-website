"use client";

import { usePathname } from "next/navigation";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

const HIDDEN_ROUTES = [
  "/gh-command",
  "/company",
  "/admin",
  "/certificate",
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
      {!hideLayout && <Navbar />}

      <main className="flex-grow w-full">{children}</main>

      {!hideLayout && <Footer />}
    </>
  );
}