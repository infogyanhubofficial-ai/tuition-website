'use client';

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  Facebook,
  Youtube,
  Instagram,
  Linkedin,
  Mail,
  ChevronUp,
  MessageCircle,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Lock,
  MapPin,
  BookOpen,
  PlayCircle,
  BadgeCheck,
  Package,
  AlertCircle,
  Phone,
} from "lucide-react";

const MAPS_URL = "https://maps.app.goo.gl/5ejsLX3YUsPtJjgQ9";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SOCIAL_LINKS = [
  { icon: Facebook, href: "https://www.facebook.com/dashboard.php?id=61569757534336", label: "Facebook" },
  { icon: Youtube, href: "https://www.youtube.com/@GyanHubOnline", label: "YouTube" },
  { icon: Instagram, href: "https://www.instagram.com/gyanhubonline/?next=%2F", label: "Instagram" },
  { icon: Linkedin, href: "https://www.linkedin.com/company/gyanhub/", label: "LinkedIn" },
  { icon: MessageCircle, href: "https://wa.me/9763695665", label: "WhatsApp" },
];

const COMPANY_LINKS = [
  { label: "About GyanHub", href: "/company/about" },
  { label: "GyanHub Stories", href: "/stories", isLocked: true },
  { label: "User's Data Policy", href: "/company/privacy-policy" },
  { label: "Terms & Conditions", href: "/company/terms" },
];

const OUR_PROGRAMS = [
  { label: "Live Online Courses", href: "/onlinecourse", icon: BookOpen },
  { label: "Physical Classes", href: "/offline-class", icon: MapPin },
  { label: "Recorded Courses", href: "/recording", icon: PlayCircle },
  { label: "Career-Ready Bundles", href: "/#bundles-section", icon: Package },
  { label: "Verify a Certificate", href: "/certificate", icon: BadgeCheck },
];

const STUDENT_HELP_LINKS = [
  { label: "Contact Us", href: "/company/contact" },
  { label: "FAQs", href: "/company/faqs" },
  { label: "Refund & Return Policy", href: "/company/refund" },
];

const ORG_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "GyanHub Pvt. Ltd.",
  url: "https://www.gyanhub.com.np",
  email: "admin@gyanhub.com.np",
  address: {
    "@type": "PostalAddress",
    streetAddress: "Near Eyeplex Mall, New Baneshwor",
    addressLocality: "Kathmandu",
    addressCountry: "NP",
  },
  sameAs: [
    "https://www.facebook.com/dashboard.php?id=61569757534336",
    "https://www.youtube.com/@GyanHubOnline",
    "https://www.instagram.com/gyanhubonline/",
    "https://www.linkedin.com/company/gyanhub/",
    "https://www.tiktok.com/@gyanhubofficial",
  ],
};

export default function Footer() {
  const [email, setEmail] = useState("");
  const [subscribeStatus, setSubscribeStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [subscribeError, setSubscribeError] = useState<string | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 560);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setSubscribeError("Enter your email address to subscribe.");
      setSubscribeStatus("error");
      return;
    }

    if (!EMAIL_REGEX.test(cleanEmail)) {
      setSubscribeError("Enter a valid email address.");
      setSubscribeStatus("error");
      return;
    }

    setSubscribeStatus("submitting");
    setSubscribeError(null);

    try {
      const res = await fetch("/api/email/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail, source: "homepage_footer" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not subscribe right now. Please try again.");
      }
      setSubscribeStatus("success");
      setEmail("");
    } catch (err: any) {
      console.error("Newsletter Error:", err?.message);
      setSubscribeError(err?.message || "Could not subscribe right now. Please try again.");
      setSubscribeStatus("error");
    }
  };

  const scrollToTop = () => {
    const prefersReduced =
      typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: prefersReduced ? "auto" : "smooth" });
  };

  return (
    <footer className="relative border-t border-[#1D3E7A] bg-[#0D2350] text-[#CBD5E1] pt-12 md:pt-16 pb-[calc(32px+var(--gh-bottom-dock-offset,0px)+env(safe-area-inset-bottom))] font-sans">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(ORG_JSON_LD) }}
      />

      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        {/* 4 / 3 / 2 / 3 structured grid — DOM order matches visual reading & keyboard Tab order */}
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-12 pb-12 border-b border-white/12">
          {/* Brand, Location & Socials (4 cols) */}
          <div className="sm:col-span-2 lg:col-span-4 space-y-5 lg:pr-6">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-2xl font-bold tracking-tight text-white rounded-lg focus-visible:outline-white"
            >
              <span className="h-2.5 w-2.5 rounded-[2px] bg-[#F26B1D]" aria-hidden="true" />
              <span>
                Gyan<span className="text-[#F8985B]">Hub</span>
              </span>
            </Link>

            <p className="text-[14px] leading-relaxed text-[#CBD5E1] max-w-sm">
              Professional engineering training in Kathmandu — live online cohorts, in-person classroom batches, and self-paced recordings.
            </p>

            <div className="space-y-1.5 text-[14px]">
              <p className="font-semibold text-white flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#F8985B] shrink-0" aria-hidden="true" />
                <span>Kathmandu Training Centre</span>
              </p>
              <a
                href={MAPS_URL}
                target="_blank"
                rel="noreferrer"
                className="block text-[#CBD5E1] underline decoration-white/30 underline-offset-4 hover:text-white hover:decoration-white transition-colors"
              >
                Near Eyeplex Mall, New Baneshwor, Kathmandu
              </a>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {SOCIAL_LINKS.map((social) => {
                const Icon = social.icon;
                return (
                  <a
                    key={social.label}
                    href={social.href}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Follow GyanHub on ${social.label}`}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-white/15 bg-white/5 text-[#E2E8F0] transition-colors hover:border-white/40 hover:bg-white/15 hover:text-white"
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </a>
                );
              })}

              <a
                href="https://www.tiktok.com/@gyanhubofficial"
                target="_blank"
                rel="noreferrer"
                aria-label="Follow GyanHub on TikTok"
                className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-white/15 bg-white/5 text-[#E2E8F0] transition-colors hover:border-white/40 hover:bg-white/15 hover:text-white"
              >
                <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
                </svg>
              </a>
            </div>
          </div>

          {/* Programs (3 cols) */}
          <div className="lg:col-span-3">
            <h3 className="mb-4 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-white">
              Programs
            </h3>
            <ul className="space-y-1.5 text-[14px]">
              {OUR_PROGRAMS.map((link) => {
                const Icon = link.icon;
                return (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="inline-flex items-center gap-2 py-1 text-[#CBD5E1] hover:text-white hover:underline underline-offset-4 transition-colors"
                    >
                      <Icon className="h-4 w-4 text-[#93C5FD] shrink-0" aria-hidden="true" />
                      <span>{link.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Company (2 cols) */}
          <div className="lg:col-span-2">
            <h3 className="mb-4 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-white">
              Company
            </h3>
            <ul className="space-y-1.5 text-[14px]">
              {COMPANY_LINKS.map((link) => (
                <li key={link.label}>
                  {link.isLocked ? (
                    <span
                      className="inline-flex items-center gap-2 py-1 text-[#94A3B8] cursor-default"
                      title="Coming soon"
                    >
                      <span>{link.label}</span>
                      <span className="inline-flex items-center gap-1 rounded-[6px] border border-white/15 bg-white/5 px-1.5 py-0.5 text-[11px] font-semibold text-[#CBD5E1]">
                        <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                        Soon
                      </span>
                    </span>
                  ) : (
                    <Link
                      href={link.href}
                      className="inline-flex items-center py-1 text-[#CBD5E1] hover:text-white hover:underline underline-offset-4 transition-colors"
                    >
                      {link.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {/* Student Help (3 cols) */}
          <div className="lg:col-span-3">
            <h3 className="mb-4 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-white">
              Student help
            </h3>
            <ul className="space-y-1.5 text-[14px]">
              {STUDENT_HELP_LINKS.map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    className="inline-flex items-center py-1 text-[#CBD5E1] hover:text-white hover:underline underline-offset-4 transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
              <li className="pt-2">
                <a
                  href="tel:+9779763695665"
                  className="inline-flex items-center gap-2 py-1 text-[#E2E8F0] hover:text-white hover:underline underline-offset-4"
                >
                  <Phone className="h-4 w-4 text-[#F8985B] shrink-0" aria-hidden="true" />
                  <span className="gh-num">+977 9763695665</span>
                </a>
              </li>
              <li>
                <a
                  href="mailto:admin@gyanhub.com"
                  className="inline-flex items-center gap-2 py-1 text-[#93C5FD] hover:text-white hover:underline underline-offset-4"
                >
                  <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>admin@gyanhub.com</span>
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Newsletter Row — visible label, 48px field & button, reserved live status */}
        <div className="py-8 border-b border-white/12 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-md">
            <h3 className="text-base font-bold text-white">Course updates by email</h3>
            <p className="mt-1 text-sm text-[#CBD5E1]">
              Receive upcoming batch dates, syllabus announcements, and Kathmandu workshop schedules.
            </p>
          </div>

          <div className="w-full lg:max-w-lg">
            <form onSubmit={handleSubscribe} noValidate className="flex flex-col sm:flex-row sm:items-end gap-2.5">
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="footer-newsletter-email"
                  className="mb-1.5 block text-xs font-semibold text-[#E2E8F0]"
                >
                  Email address
                </label>
                <input
                  id="footer-newsletter-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (subscribeStatus !== "idle") {
                      setSubscribeStatus("idle");
                      setSubscribeError(null);
                    }
                  }}
                  disabled={subscribeStatus === "submitting"}
                  required
                  aria-invalid={subscribeStatus === "error"}
                  aria-describedby="footer-newsletter-status"
                  className={`min-h-[48px] w-full rounded-[10px] border bg-[#091A3D] px-4 text-[16px] text-white placeholder:text-[#94A3B8] transition-colors focus-visible:outline-3 focus-visible:outline-[#93C5FD] focus-visible:outline-offset-2 disabled:opacity-60 ${
                    subscribeStatus === "error" ? "border-[#FDA4AF]" : "border-white/50 focus:border-[#93C5FD]"
                  }`}
                />
              </div>
              <button
                type="submit"
                disabled={subscribeStatus === "submitting"}
                className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-[10px] bg-white px-5 text-sm font-semibold text-[#12326B] transition-colors hover:bg-[#EEF4FD] focus-visible:outline-3 focus-visible:outline-[#93C5FD] focus-visible:outline-offset-2 disabled:opacity-70"
              >
                {subscribeStatus === "submitting" ? (
                  <span>Subscribing…</span>
                ) : (
                  <>
                    <span>Subscribe</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </form>

            <p id="footer-newsletter-status" aria-live="polite" className="mt-2 min-h-[20px] text-xs">
              {subscribeStatus === "error" && subscribeError ? (
                <span className="inline-flex items-center gap-1.5 text-[#FECDD3] font-medium">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{subscribeError}</span>
                </span>
              ) : subscribeStatus === "success" ? (
                <span className="inline-flex items-center gap-1.5 text-[#BBF7D0] font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Subscribed. We will email you upcoming batch updates.</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[#94A3B8]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>We respect your privacy. Unsubscribe anytime.</span>
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Bottom Utility & Trust Row */}
        <div className="pt-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-[13px] text-[#CBD5E1]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p>
              &copy; {new Date().getFullYear()} GyanHub Pvt. Ltd.{" "}
              <a
                href="https://www.gyanhub.com.np"
                target="_blank"
                rel="noreferrer"
                className="text-white underline decoration-white/30 underline-offset-4 hover:decoration-white"
              >
                gyanhub.com.np
              </a>
            </p>
            <button
              type="button"
              onClick={scrollToTop}
              className="inline-flex items-center gap-1 text-[#93C5FD] hover:text-white hover:underline underline-offset-4 font-medium"
            >
              <span>Back to top</span>
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/certificate"
              className="inline-flex items-center gap-2 rounded-[8px] border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white hover:bg-white/10 transition-colors"
            >
              <BadgeCheck className="h-4 w-4 text-[#86EFAC]" aria-hidden="true" />
              <span>Verified credentials</span>
            </Link>

            <div className="inline-flex items-center gap-2.5 rounded-[8px] border border-white/15 bg-white/5 px-3 py-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#CBD5E1]">
                Payments
              </span>
              <span className="h-3 w-px bg-white/20" aria-hidden="true" />
              <img
                src="https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/fonepay_payments_fatafat.png"
                alt="Fonepay"
                width={92}
                height={16}
                className="h-4 w-auto object-contain brightness-125"
                loading="lazy"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Coordinated Floating Back-to-Top Control — respects --gh-bottom-dock-offset so it never collides with sticky bars or mobile shortcut */}
      {showScrollTop && (
        <button
          type="button"
          onClick={scrollToTop}
          style={{
            bottom: "calc(20px + var(--gh-bottom-dock-offset, 0px) + env(safe-area-inset-bottom))",
          }}
          className="fixed right-4 md:right-6 z-40 inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-[#DCE3ED] bg-[#12326B] text-white shadow-[0_6px_18px_rgba(12,35,80,0.28)] transition-colors hover:bg-[#0C2350]"
          aria-label="Back to top"
        >
          <ChevronUp className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        </button>
      )}
    </footer>
  );
}
