"use client";

import React from "react";
import Link from "next/link";
import {
  Mail,
  Phone,
  MapPin,
  ArrowRight,
  Target,
  Compass,
  Award,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users2,
  Building2,
  ExternalLink,
} from "lucide-react";

type SocialLink = {
  label: string;
  href: string;
  icon: React.ReactNode;
};

const brandIcon = {
  facebook: (
    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
      <path d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12z" />
    </svg>
  ),
  instagram: (
    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z" />
    </svg>
  ),
  linkedin: (
    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
    </svg>
  ),
  youtube: (
    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.5 12 3.5 12 3.5s-7.505 0-9.377.55a3.015 3.015 0 0 0-2.122 2.136C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.55 9.376.55 9.376.55s7.505 0 9.377-.55a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  ),
  tiktok: (
    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
      <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93v7.2c0 1.96-.5 3.96-1.74 5.46-1.34 1.62-3.4 2.58-5.5 2.55-2.52-.03-4.9-1.55-5.9-3.87-.9-2.09-.76-4.63.45-6.58 1.25-2.02 3.65-3.3 6-3.26.11 0 .22 0 .33.01v4.09c-1.43-.1-2.91.47-3.82 1.56-.84 1-1.1 2.45-.63 3.68.42 1.1 1.48 1.88 2.67 2.01 1.16.12 2.37-.2 3.18-1.02.81-.82 1.25-1.97 1.25-3.13V.02z" />
    </svg>
  ),
  whatsapp: (
    <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51a12.8 12.8 0 00-.57-.01c-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  ),
};

type Founder = {
  name: string;
  title: string;
  discipline: string;
  photo: string;
  since: string;
  bio: string;
  quote: string;
  phone: string;
  socials: SocialLink[];
};

const founders: Founder[] = [
  {
    name: "Er. Nischal Subedi",
    title: "Founder & Chief Executive Officer",
    discipline: "Geomatics Engineer",
    photo:
      "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/Founder1.webp",
    since: "Leading GyanHub since 2024",
    bio: "Nischal conceived GyanHub in November 2024, then built it from a single online training batch into a platform that has trained thousands of Nepali engineers — leading strategy, growth, and the organization's day-to-day direction ever since.",
    quote:
      "अवसर तपाईंलाई खोज्दै आउँदैन, त्यसलाई सिर्जना गर्ने सीप आफैं निर्माण गर्नुपर्छ। सिक्न कहिल्यै नडराउनुहोस्, आफूमाथि विश्वास राख्नुहोस्—किनकि सिक्ने साहस गर्नेहरूको लागि यो संसार नै सम्भावनाको विशाल मञ्च हो।",
    phone: "9763695665",
    socials: [
      { label: "Facebook", href: "https://www.facebook.com/nischal.subedi.758/", icon: brandIcon.facebook },
      { label: "Instagram", href: "https://www.instagram.com/_nischal_subedi_/", icon: brandIcon.instagram },
      { label: "LinkedIn", href: "https://www.linkedin.com/in/nischal-subedi-14927b1a7/", icon: brandIcon.linkedin },
    ],
  },
  {
    name: "Er. Dipesh Shah",
    title: "Co-Founder & Managing Director",
    discipline: "Civil Engineer",
    photo:
      "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/Founder2.webp",
    since: "Leading GyanHub since 2026",
    bio: "Dipesh joined GyanHub in July 2026, bringing shared conviction that education should be accessible, interactive, and career-focused — strengthening operations and learning experience as the platform opened its first physical training center.",
    quote:
      "हामीले निर्माण गर्ने प्रत्येक पुल, प्रत्येक भवन र प्रत्येक नवप्रवर्तनले हाम्रो राष्ट्रको भविष्य निर्माण गर्छ। नेपाललाई डिजाइन गर्ने, निर्माण गर्ने र प्रेरणा दिने सम्पूर्ण पेशेवरहरूको यात्रामा साथ दिनु नै हाम्रो सबैभन्दा ठूलो जिम्मेवारी हो।",
    phone: "9714568857",
    socials: [
      { label: "Facebook", href: "https://www.facebook.com/dipesh.shah.163922", icon: brandIcon.facebook },
      { label: "Instagram", href: "https://www.instagram.com/_dipesh_b_shah/", icon: brandIcon.instagram },
    ],
  },
];

const timeline = [
  { date: "Nov 2024", title: "Founded", description: "Er. Nischal Subedi conceives GyanHub — a platform to bridge classroom theory and job-ready engineering skill." },
  { date: "Jan 2025", title: "Online training launches", description: "GyanHub's first professional training programs go live for engineering students across Nepal." },
  { date: "Mar 2025", title: "First 500 students", description: "Within three months of launch, the learning community crosses 500 students." },
  { date: "Apr 2025", title: "Company registered", description: "GyanHub Pvt. Ltd. is formally registered, with a remote branch established at Gatthaghar, Bhaktapur." },
  { date: "Early 2026", title: "2,000 students milestone", description: "Within its first year of operation, GyanHub serves more than 2,000 students." },
  { date: "Jul 2026", title: "Physical center opens", description: "GyanHub establishes its first physical training center near Eyeplex Mall, New Baneshwor, Kathmandu." },
];

const objectives = [
  {
    title: "Transform knowledge into real-world skills through practical, career-focused education.",
    description: "We believe education creates true value only when learning can be applied with confidence in the real world.",
  },
  {
    title: "Connect learners with educators, industry experts, and opportunities that inspire lifelong growth.",
    description: "Learning is strengthened through mentorship, collaboration, and meaningful professional connections.",
  },
  {
    title: "Build an innovative learning community that empowers individuals, strengthens professions, and creates a better future.",
    description: "Together, we cultivate knowledge, skills, leadership, and opportunities that positively impact both individuals and society.",
  },
];

const values = [
  { icon: <Users2 className="h-5 w-5" aria-hidden="true" />, title: "Student First", description: "Every learner's success is at the heart of everything we do." },
  { icon: <ShieldCheck className="h-5 w-5" aria-hidden="true" />, title: "Integrity", description: "We lead with honesty, transparency, and ethical guidance in every interaction." },
  { icon: <Award className="h-5 w-5" aria-hidden="true" />, title: "Excellence", description: "We pursue excellence by continuously improving our learning experiences, services, and outcomes." },
  { icon: <Sparkles className="h-5 w-5" aria-hidden="true" />, title: "Innovation", description: "We embrace innovation to make learning more practical, engaging, and future-ready." },
  { icon: <TrendingUp className="h-5 w-5" aria-hidden="true" />, title: "Growth", description: "We foster a culture of continuous learning, empowering our students, educators, and team to grow together." },
  { icon: <Target className="h-5 w-5" aria-hidden="true" />, title: "Impact", description: "We measure our success by the positive impact we create in the lives, careers, and communities we serve." },
];

const connectLinks: SocialLink[] = [
  { label: "Facebook", href: "https://www.facebook.com/dashboard.php?id=61569757534336", icon: brandIcon.facebook },
  { label: "Instagram", href: "https://www.instagram.com/gyanhubonline/?next=%2F", icon: brandIcon.instagram },
  { label: "LinkedIn", href: "https://www.linkedin.com/company/gyanhub/", icon: brandIcon.linkedin },
  { label: "YouTube", href: "https://www.youtube.com/@GyanHubOnline", icon: brandIcon.youtube },
  { label: "TikTok", href: "https://www.tiktok.com/@gyanhubofficial", icon: brandIcon.tiktok },
  { label: "WhatsApp", href: "https://wa.me/9779763695665", icon: brandIcon.whatsapp },
];

const MAP_URL =
  "https://www.google.com/maps/place/Gyan+Hub+Pvt.+Ltd/@27.6920528,85.3336796,17z/data=!3m1!4b1!4m6!3m5!1s0x39eb1990925a6f83:0xaec6838aa0bdb23d!8m2!3d27.6920528!4d85.3362545!16s%2Fg%2F11nqx_l7r9?entry=ttu&g_ep=EgoyMDI2MDYyOS4wIKXMDSoASAFQAw%3D%3D";

// Static verifiable facts — zero counter flash
const stats = [
  { value: "2,400+", label: "Students trained" },
  { value: "Nov 2024", label: "Founded" },
  { value: "Apr 2025", label: "Registered Pvt. Ltd." },
  { value: "Kathmandu", label: "New Baneshwor Center" },
];

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#111827]">
      {/* Hero */}
      <header className="border-b border-[#DCE3ED] bg-[#12326B] text-white">
        <div className="gh-container-public py-12 sm:py-16">
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/80">
            <span className="h-2 w-2 rounded-sm bg-[#F26B1D]" aria-hidden="true" />
            GyanHub Pvt. Ltd. · Kathmandu, Nepal
          </p>
          <h1 className="mt-3 max-w-3xl text-3xl font-extrabold tracking-tight text-white sm:text-5xl sm:leading-[1.08]">
            Engineering education built for real practice.
          </h1>
          <p className="mt-4 max-w-[65ch] text-base leading-relaxed text-white/85 sm:text-lg">
            Founded in Kathmandu in November 2024 and registered as GyanHub Pvt. Ltd. in April
            2025, GyanHub bridges classroom theory and job-ready engineering skills across live
            online classes, self-paced recordings, and physical training in New Baneshwor.
          </p>

          {/* Static Institutional Facts */}
          <dl className="mt-8 grid grid-cols-2 gap-4 border-t border-white/15 pt-6 sm:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label}>
                <dd className="gh-num text-xl font-extrabold text-white sm:text-2xl">{s.value}</dd>
                <dt className="mt-0.5 text-xs font-medium text-white/75">{s.label}</dt>
              </div>
            ))}
          </dl>
        </div>
      </header>

      <div className="gh-container-public space-y-14 py-12 sm:py-16">
        {/* Institutional Details + Contact FIRST for credibility */}
        <section aria-label="Company details and contact" className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-8">
            <div className="flex items-center gap-2 text-[#12326B]">
              <Building2 className="h-5 w-5" aria-hidden="true" />
              <h2 className="text-lg font-extrabold">Company details</h2>
            </div>
            <dl className="mt-5 divide-y divide-[#DCE3ED] text-sm">
              <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:justify-between">
                <dt className="text-[#5B6472]">Legal entity</dt>
                <dd className="font-semibold text-[#111827]">GyanHub Pvt. Ltd.</dd>
              </div>
              <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:justify-between">
                <dt className="text-[#5B6472]">Registration No.</dt>
                <dd className="gh-num font-mono font-semibold text-[#111827]">363467/81/82</dd>
              </div>
              <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:justify-between">
                <dt className="text-[#5B6472]">PAN</dt>
                <dd className="gh-num font-mono font-semibold text-[#111827]">622327826</dd>
              </div>
              <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:justify-between">
                <dt className="text-[#5B6472]">Category</dt>
                <dd className="font-semibold text-[#111827]">Education &amp; Technical Training</dd>
              </div>
              <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-[#5B6472]">Training center</dt>
                <dd className="font-semibold text-[#111827] sm:text-right">
                  <a
                    href={MAP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#2563C9] hover:underline"
                  >
                    Near Eyeplex Mall, New Baneshwor, Kathmandu
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </a>
                </dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-[#12326B] bg-[#12326B] p-6 text-white sm:p-8">
            <div>
              <h2 className="text-lg font-extrabold">Get in touch</h2>
              <p className="mt-1 text-sm text-white/80">
                Learn Today | Lead Tomorrow — reach our academic and support desk directly.
              </p>
              <div className="mt-5 space-y-3 text-sm">
                <a
                  href="mailto:admin@gyanhub.com.np"
                  className="flex min-h-[40px] items-center gap-3 text-white/90 hover:text-white hover:underline"
                >
                  <Mail className="h-4 w-4 shrink-0 text-[#F26B1D]" aria-hidden="true" />
                  admin@gyanhub.com.np
                </a>
                <a
                  href="tel:+9779763695665"
                  className="flex min-h-[40px] items-center gap-3 text-white/90 hover:text-white hover:underline"
                >
                  <Phone className="h-4 w-4 shrink-0 text-[#F26B1D]" aria-hidden="true" />
                  +977 9763695665
                </a>
                <div className="flex items-center gap-3 text-white/90">
                  <MapPin className="h-4 w-4 shrink-0 text-[#F26B1D]" aria-hidden="true" />
                  New Baneshwor, Kathmandu (Sun – Fri, 9 AM – 6 PM)
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              {connectLinks.map((s) => (
                <a
                  key={s.label}
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`GyanHub on ${s.label}`}
                  className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20"
                >
                  {s.icon}
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* Vision & Mission */}
        <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-8">
            <Compass className="h-6 w-6 text-[#12326B]" aria-hidden="true" />
            <h2 className="mt-3 text-xl font-extrabold text-[#111827]">Our vision</h2>
            <p className="mt-2 max-w-[68ch] text-sm leading-relaxed text-[#5B6472] sm:text-base">
              To be Nepal&apos;s premier central hub for engineering education — empowering
              learners, educators, and institutions alike.
            </p>
          </div>
          <div className="rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-8">
            <Target className="h-6 w-6 text-[#B44209]" aria-hidden="true" />
            <h2 className="mt-3 text-xl font-extrabold text-[#111827]">Our mission</h2>
            <p className="mt-2 max-w-[68ch] text-sm leading-relaxed text-[#5B6472] sm:text-base">
              To bridge the gap between learners, tutors, and employers — creating a seamless,
              practical, and career-focused learning ecosystem.
            </p>
          </div>
        </section>

        {/* Timeline — single clean aligned vertical rail */}
        <section className="rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-8">
          <p className="gh-eyebrow">Our History</p>
          <h2 className="mt-2 text-2xl font-extrabold text-[#111827]">The GyanHub timeline</h2>

          <ol className="mt-6 space-y-6 border-l-2 border-[#DCE3ED] pl-6">
            {timeline.map((item) => (
              <li key={item.date} className="relative">
                <span
                  aria-hidden="true"
                  className="absolute -left-[31px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-[#12326B]"
                />
                <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#B44209]">
                  {item.date}
                </p>
                <h3 className="mt-0.5 text-base font-bold text-[#111827]">{item.title}</h3>
                <p className="mt-1 max-w-[68ch] text-sm leading-relaxed text-[#5B6472]">
                  {item.description}
                </p>
              </li>
            ))}
          </ol>
        </section>

        {/* Founders */}
        <section>
          <p className="gh-eyebrow">Leadership</p>
          <h2 className="mt-2 text-2xl font-extrabold text-[#111827] sm:text-3xl">
            Meet the founders
          </h2>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
            {founders.map((founder) => (
              <article
                key={founder.name}
                className="flex flex-col overflow-hidden rounded-xl border border-[#DCE3ED] bg-white"
              >
                <div className="flex flex-col gap-5 p-6 sm:flex-row sm:items-start">
                  <div className="h-28 w-28 shrink-0 overflow-hidden rounded-xl border border-[#DCE3ED] bg-[#F7F9FC]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={founder.photo}
                      alt={founder.name}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#B44209]">
                      {founder.title}
                    </p>
                    <h3 className="mt-1 text-xl font-extrabold text-[#111827]">{founder.name}</h3>
                    <p className="mt-1 text-xs font-semibold text-[#12326B]">
                      {founder.discipline} · <span className="font-normal text-[#5B6472]">{founder.since}</span>
                    </p>
                    <p className="mt-3 text-sm leading-relaxed text-[#5B6472]">{founder.bio}</p>
                  </div>
                </div>

                <div className="mt-auto border-t border-[#DCE3ED] bg-[#F7F9FC] p-6">
                  <blockquote
                    lang="ne"
                    className="gh-ne border-l-2 border-[#F26B1D] pl-4 text-sm text-[#111827]"
                  >
                    &ldquo;{founder.quote}&rdquo;
                  </blockquote>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <a
                      href={`tel:${founder.phone}`}
                      aria-label={`Call ${founder.name}`}
                      className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[#DCE3ED] bg-white px-3 text-xs font-semibold text-[#12326B] hover:bg-[#EEF4FD]"
                    >
                      <Phone className="h-4 w-4" aria-hidden="true" />
                      {founder.phone}
                    </a>
                    {founder.socials.map((s) => (
                      <a
                        key={s.label}
                        href={s.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${founder.name} on ${s.label}`}
                        className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#DCE3ED] bg-white text-[#12326B] hover:bg-[#12326B] hover:text-white"
                      >
                        {s.icon}
                      </a>
                    ))}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Objectives & Core Values */}
        <section className="space-y-8">
          <div>
            <p className="gh-eyebrow">Objectives &amp; Values</p>
            <h2 className="mt-2 text-2xl font-extrabold text-[#111827]">
              What guides every program
            </h2>
          </div>

          <div className="space-y-3">
            {objectives.map((obj, idx) => (
              <div
                key={idx}
                className="flex flex-col gap-3 rounded-xl border border-[#DCE3ED] bg-white p-5 sm:flex-row sm:items-start sm:gap-5"
              >
                <span className="gh-num inline-flex w-fit shrink-0 rounded-md bg-[#EEF4FD] px-2.5 py-1 font-mono text-xs font-bold text-[#12326B]">
                  0{idx + 1}
                </span>
                <div>
                  <h3 className="text-base font-bold text-[#111827]">{obj.title}</h3>
                  <p className="mt-1 max-w-[68ch] text-sm leading-relaxed text-[#5B6472]">
                    {obj.description}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {values.map((v) => (
              <div key={v.title} className="rounded-xl border border-[#DCE3ED] bg-white p-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#12326B] text-white">
                  {v.icon}
                </div>
                <h3 className="mt-3 text-base font-bold text-[#111827]">{v.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-[#5B6472]">{v.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Closing CTA */}
        <section className="rounded-2xl bg-[#12326B] px-6 py-10 text-center text-white sm:px-10 sm:py-12">
          <h2 className="text-2xl font-extrabold sm:text-3xl">
            Ready to learn with GyanHub?
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-white/80 sm:text-base">
            Explore upcoming online batches, Baneshwor physical classes, or self-paced recordings.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/onlinecourse"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-white px-5 text-sm font-bold text-[#12326B] hover:bg-[#EEF4FD]"
            >
              Live online courses <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/offline-class"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-5 text-sm font-semibold text-white hover:bg-white/20"
            >
              Physical classes
            </Link>
            <Link
              href="/company/contact"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/25 px-5 text-sm font-semibold text-white hover:bg-white/10"
            >
              Contact us
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
