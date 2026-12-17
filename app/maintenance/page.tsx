import React from "react";
import { Metadata } from "next";
import { Wrench, Phone, Mail } from "lucide-react";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  alternates: { canonical: "/maintenance" },
  title: "Scheduled Maintenance | GyanHub",
  description: "GyanHub is currently undergoing scheduled maintenance.",
};

export default function MaintenancePage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F9FC] px-4 py-12 text-[#111827]">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#DCE3ED] bg-white shadow-[0_8px_32px_rgba(18,50,107,0.08)]">
        <div className="h-1.5 w-full bg-[#12326B]" aria-hidden="true" />

        <div className="p-7 text-center sm:p-10">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-xl border border-[#DCE3ED] bg-[#EEF4FD] text-[#12326B]">
            <Wrench className="h-7 w-7" aria-hidden="true" />
          </div>

          <p className="gh-eyebrow justify-center">GyanHub System Status</p>

          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
            Scheduled maintenance in progress
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-[#5B6472] sm:text-base">
            We are updating GyanHub to keep classes, billing, and certificate verification running
            reliably. Please check back shortly.
          </p>

          <p lang="ne" className="gh-ne mt-3 text-sm text-[#5B6472]">
            हाम्रो प्रणालीमा मर्मत कार्य भइरहेको छ। कृपया केही समयपछि पुनः प्रयास गर्नुहोस्।
          </p>

          <div className="mt-6 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-4 text-left">
            <p className="text-xs font-bold uppercase tracking-wider text-[#12326B]">
              Status: Scheduled maintenance
            </p>
            <p className="mt-1 text-xs text-[#5B6472]">
              Need urgent assistance with a class link or payment? Reach support directly:
            </p>
            <div className="mt-3 space-y-2 text-sm">
              <a
                href="tel:+9779763695665"
                className="flex min-h-[40px] items-center gap-2 font-semibold text-[#12326B] hover:underline"
              >
                <Phone className="h-4 w-4 shrink-0 text-[#B44209]" aria-hidden="true" />
                <span className="gh-num">+977 9763695665</span>
              </a>
              <a
                href="mailto:admin@gyanhub.com.np"
                className="flex min-h-[40px] items-center gap-2 font-semibold text-[#12326B] hover:underline"
              >
                <Mail className="h-4 w-4 shrink-0 text-[#B44209]" aria-hidden="true" />
                <span>admin@gyanhub.com.np</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
