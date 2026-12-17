"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Lock,
  Shield,
  Book,
  User,
  BarChart,
  CheckCircle2,
  AlertTriangle,
  Mail,
  Phone,
  MapPin,
  Clock,
  Server,
  Key,
  Eye,
  ChevronDown,
  Printer,
} from "lucide-react";

const navItems = [
  { id: "intro", num: "00", label: "Introduction" },
  { id: "information", num: "01", label: "Information We Collect" },
  { id: "usage", num: "02", label: "How We Use Your Data" },
  { id: "sharing", num: "03", label: "Data Sharing" },
  { id: "security", num: "04", label: "Data Security" },
  { id: "rights", num: "05", label: "Your Rights & Control" },
  { id: "faq", num: "06", label: "Privacy FAQ" },
  { id: "contact", num: "07", label: "Contact" },
];

export default function PrivacyPolicy() {
  const [activeSection, setActiveSection] = useState("intro");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileIndexOpen, setMobileIndexOpen] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActiveSection(entry.target.id);
        });
      },
      { rootMargin: "-20% 0px -70% 0px" }
    );

    document.querySelectorAll("section[id]").forEach((section) => {
      observer.observe(section);
    });

    return () => observer.disconnect();
  }, []);

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#111827]">
      {/* Clean Legal Document Header */}
      <header className="border-b border-[#DCE3ED] bg-white">
        <div className="gh-container-public py-8 sm:py-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="gh-eyebrow">Legal &amp; Privacy</p>
              <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#111827] sm:text-4xl">
                Privacy Policy
              </h1>
              <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-[#5B6472] sm:text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-[#12326B]" aria-hidden="true" />
                  Updated Jan 1, 2025 · Version 1.2
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  5 min read
                </span>
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#DCE3ED] bg-white px-4 text-xs font-semibold text-[#12326B] hover:bg-[#EEF4FD]"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                Print policy
              </button>
              <button
                type="button"
                aria-expanded={mobileIndexOpen}
                aria-controls="privacy-mobile-index"
                onClick={() => setMobileIndexOpen((v) => !v)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] px-3.5 text-xs font-semibold text-[#111827] lg:hidden"
              >
                {mobileIndexOpen ? "Hide index" : "Clause index"}
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${mobileIndexOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          {/* Slim Summary Rule */}
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-[#DCE3ED] bg-[#EEF4FD] p-4 text-sm text-[#12326B]">
            <Shield className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong>Your Privacy Matters:</strong> We collect only the information necessary to
              provide our services. We never sell your personal information to third parties.
            </p>
          </div>

          {/* Mobile Clause Index */}
          {mobileIndexOpen && (
            <nav
              id="privacy-mobile-index"
              aria-label="Privacy policy sections"
              className="mt-4 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-3 lg:hidden"
            >
              <ol className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {navItems.map((item) => (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      onClick={() => setMobileIndexOpen(false)}
                      className="flex min-h-[40px] items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-[#111827] hover:bg-white"
                    >
                      <span className="font-mono text-xs font-bold text-[#B44209]">{item.num}</span>
                      <span>{item.label}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          )}
        </div>
      </header>

      {/* Body Grid */}
      <div className="gh-container-public py-10 pb-20">
        <div className="flex flex-col gap-10 lg:flex-row">
          {/* Desktop Sticky Sidebar */}
          <aside className="hidden w-64 shrink-0 lg:block">
            <div className="sticky top-24 rounded-xl border border-[#DCE3ED] bg-white p-5">
              <p className="mb-3 text-xs font-bold uppercase tracking-wider text-[#5B6472]">
                Contents
              </p>
              <nav aria-label="Privacy policy sections" className="flex flex-col gap-1">
                {navItems.map((item) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className={`flex min-h-[38px] items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors ${
                      activeSection === item.id
                        ? "bg-[#EEF4FD] font-semibold text-[#12326B]"
                        : "text-[#5B6472] hover:bg-[#F7F9FC] hover:text-[#111827]"
                    }`}
                  >
                    <span className="font-mono text-xs text-[#B44209]">{item.num}</span>
                    <span>{item.label}</span>
                  </a>
                ))}
              </nav>
            </div>
          </aside>

          {/* Content Area — No nested <main> */}
          <article className="min-w-0 max-w-[68ch] flex-1 space-y-12 text-base leading-relaxed text-[#5B6472]">
            <section id="intro" className="scroll-mt-24">
              <h2 className="text-2xl font-extrabold text-[#111827]">
                Your trust is as important as your education.
              </h2>
              <div className="mt-4 space-y-4">
                <p>
                  At <strong className="text-[#111827]">GyanHub</strong>, education begins with
                  trust. Every learner, educator, and professional deserves complete transparency in
                  how their information is handled.
                </p>
                <p>
                  We collect only what is necessary to provide meaningful educational experiences and
                  protect your privacy with the same care we bring to every course we create. This
                  policy explains what information we collect, why we collect it, and how we protect
                  it under the Privacy Act, 2075 (2018) of Nepal.
                </p>
              </div>
            </section>

            <section id="information" className="scroll-mt-24 border-t border-[#DCE3ED] pt-8">
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#B44209]">
                Section 01
              </p>
              <h2 className="mt-1 text-2xl font-extrabold text-[#111827]">
                Information We Collect
              </h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {[
                  { icon: User, title: "Personal Details", desc: "Name, email, and location to match you with local opportunities." },
                  { icon: Book, title: "Academic Info", desc: "Qualifications and subjects of expertise for tutor profiles." },
                  { icon: BarChart, title: "Usage Data", desc: "Search preferences and course views to personalize content." },
                  { icon: Shield, title: "Security Data", desc: "Login timestamps and device data to prevent fraud." },
                ].map((card) => (
                  <div key={card.title} className="rounded-xl border border-[#DCE3ED] bg-white p-5">
                    <card.icon className="mb-3 h-5 w-5 text-[#12326B]" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-[#111827]">{card.title}</h3>
                    <p className="mt-1 text-sm text-[#5B6472]">{card.desc}</p>
                  </div>
                ))}
              </div>
            </section>

            <section id="usage" className="scroll-mt-24 border-t border-[#DCE3ED] pt-8">
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#B44209]">
                Section 02
              </p>
              <h2 className="mt-1 text-2xl font-extrabold text-[#111827]">How We Use Your Data</h2>
              <p className="mt-3">
                We only use your data to facilitate and improve our educational services. We never
                use it for obscure tracking or invasive profiling. Your information helps us:
              </p>
              <ul className="mt-4 space-y-2.5">
                {[
                  "Connect students with the most relevant and qualified tutors.",
                  "Display professional profiles to users actively seeking specific services.",
                  "Provide personalized recommendations for skill-based training.",
                  "Communicate regarding updates, opportunities, or customer support.",
                ].map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-3 rounded-lg border border-[#DCE3ED] bg-white p-3.5 text-sm text-[#111827]"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#12326B]" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section id="sharing" className="scroll-mt-24 border-t border-[#DCE3ED] pt-8">
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#B44209]">
                Section 03
              </p>
              <h2 className="mt-1 text-2xl font-extrabold text-[#111827]">Data Sharing</h2>
              <div className="mt-4 rounded-xl border border-[#BBF7D0] bg-[#DCFCE7] p-5 text-[#166534]">
                <h3 className="flex items-center gap-2 text-base font-bold">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  We Never Sell Your Data
                </h3>
                <p className="mt-1.5 text-sm">
                  Your information belongs to you — not advertisers and not marketers.
                </p>
              </div>
              <p className="mt-4">
                Your data remains securely within the GyanHub ecosystem to serve your educational
                needs. We only share data when legally required by the laws of Nepal.
              </p>
            </section>

            <section id="security" className="scroll-mt-24 border-t border-[#DCE3ED] pt-8">
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#B44209]">
                Section 04
              </p>
              <h2 className="mt-1 text-2xl font-extrabold text-[#111827]">Data Security</h2>
              <p className="mt-3">
                We implement robust, industry-standard digital security measures to protect your
                personal information against unauthorized access, alteration, or disclosure.
              </p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {[
                  { icon: Key, title: "End-to-End Encryption", desc: "All data transmitted is encrypted using TLS 1.3." },
                  { icon: Server, title: "Secure Servers", desc: "Hosted on enterprise-grade, compliant cloud infrastructure." },
                  { icon: Lock, title: "Strict Access Control", desc: "Only authorized personnel can access sensitive systems." },
                  { icon: Eye, title: "Regular Monitoring", desc: "24/7 security scanning for vulnerabilities and threats." },
                ].map((feature) => (
                  <div
                    key={feature.title}
                    className="flex items-start gap-3 rounded-xl border border-[#DCE3ED] bg-white p-4"
                  >
                    <feature.icon className="mt-0.5 h-5 w-5 shrink-0 text-[#12326B]" aria-hidden="true" />
                    <div>
                      <h3 className="text-sm font-bold text-[#111827]">{feature.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#5B6472]">{feature.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section id="rights" className="scroll-mt-24 border-t border-[#DCE3ED] pt-8">
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#B44209]">
                Section 05
              </p>
              <h2 className="mt-1 text-2xl font-extrabold text-[#111827]">
                Your Rights &amp; Control
              </h2>
              <div className="mt-4 flex items-start gap-3.5 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] p-5 text-[#92400E]">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-bold">Complete Control</h3>
                  <p className="mt-1 text-sm leading-relaxed">
                    You have the right to view, update, correct, or permanently delete your account
                    and personal information from our database at any time. To request account or
                    data deletion, email{" "}
                    <a
                      href="mailto:admin@gyanhub.com.np"
                      className="font-bold underline"
                    >
                      admin@gyanhub.com.np
                    </a>{" "}
                    or visit our{" "}
                    <Link href="/company/contact" className="font-bold underline">
                      contact page
                    </Link>
                    .
                  </p>
                </div>
              </div>
            </section>

            <section id="faq" className="scroll-mt-24 border-t border-[#DCE3ED] pt-8">
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#B44209]">
                Section 06
              </p>
              <h2 className="mt-1 text-2xl font-extrabold text-[#111827]">Privacy FAQ</h2>
              <div className="mt-4 space-y-2.5">
                {[
                  {
                    q: "Can I delete my data permanently?",
                    a: "Yes. You can request account deletion from your profile settings or by contacting support. We will erase your personal data within 30 days.",
                  },
                  {
                    q: "Do you use cookies?",
                    a: "We use essential cookies to keep you logged in and analytics cookies to improve our platform. You can manage these preferences in your browser.",
                  },
                  {
                    q: "Is my payment information stored?",
                    a: "No. All transactions are processed securely through certified third-party payment gateways. GyanHub does not store your credit card or bank details.",
                  },
                ].map((faq, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div
                      key={faq.q}
                      className="overflow-hidden rounded-xl border border-[#DCE3ED] bg-white"
                    >
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                        className="flex min-h-[52px] w-full items-center justify-between gap-4 px-5 py-3.5 text-left text-sm font-bold text-[#111827]"
                      >
                        <span>{faq.q}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-[#5B6472] transition-transform ${
                            isOpen ? "rotate-180" : ""
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                      {isOpen && (
                        <div className="border-t border-[#EEF4FD] px-5 py-3.5 text-sm text-[#5B6472]">
                          {faq.a}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section id="contact" className="scroll-mt-24 border-t border-[#DCE3ED] pt-8">
              <div className="rounded-xl bg-[#12326B] p-6 text-white sm:p-8">
                <h2 className="text-xl font-extrabold">Privacy &amp; data requests</h2>
                <p className="mt-1 text-sm text-white/80">Average response within 24 hours.</p>
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  <a
                    href="mailto:admin@gyanhub.com.np"
                    className="flex flex-col rounded-lg border border-white/15 bg-white/10 p-4 text-sm hover:bg-white/20"
                  >
                    <Mail className="mb-2 h-5 w-5 text-[#F26B1D]" aria-hidden="true" />
                    <span className="text-xs text-white/75">Email</span>
                    <span className="mt-0.5 break-all font-semibold text-white">
                      admin@gyanhub.com.np
                    </span>
                  </a>
                  <a
                    href="tel:+9779763695665"
                    className="flex flex-col rounded-lg border border-white/15 bg-white/10 p-4 text-sm hover:bg-white/20"
                  >
                    <Phone className="mb-2 h-5 w-5 text-[#F26B1D]" aria-hidden="true" />
                    <span className="text-xs text-white/75">Phone</span>
                    <span className="gh-num mt-0.5 font-semibold text-white">+977 9763695665</span>
                  </a>
                  <a
                    href="https://maps.app.goo.gl/GXcMpBFLjnPFyij8A"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col rounded-lg border border-white/15 bg-white/10 p-4 text-sm hover:bg-white/20"
                  >
                    <MapPin className="mb-2 h-5 w-5 text-[#F26B1D]" aria-hidden="true" />
                    <span className="text-xs text-white/75">Registered Office</span>
                    <span className="mt-0.5 font-semibold text-white">Gatthaghar, Bhaktapur</span>
                  </a>
                </div>
              </div>
            </section>
          </article>
        </div>
      </div>
    </div>
  );
}
