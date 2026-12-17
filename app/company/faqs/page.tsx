"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Search,
  MapPin,
  MonitorPlay,
  Award,
  ChevronDown,
  ThumbsUp,
  ThumbsDown,
  MessageCircle,
  PhoneCall,
  Building,
  BookOpen,
  CreditCard,
  ShieldCheck,
  ArrowRight,
  ChevronRight,
} from "lucide-react";

interface FAQItem {
  id: string;
  isPopular?: boolean;
  question: string;
  answer: string | React.ReactNode;
}

interface FAQCategory {
  id: string;
  category: string;
  icon: React.ReactNode;
  items: FAQItem[];
}

const faqData: FAQCategory[] = [
  {
    id: "about",
    category: "About GyanHub",
    icon: <Building className="h-4 w-4" aria-hidden="true" />,
    items: [
      {
        id: "what-is-gyanhub",
        isPopular: true,
        question: "What is GyanHub?",
        answer: (
          <span>
            GyanHub is Nepal&apos;s education and professional engineering training center. We
            provide physical classroom training,{" "}
            <Link href="/onlinecourse" className="font-semibold text-[#2563C9] hover:underline">
              live online classes
            </Link>
            , and{" "}
            <Link href="/recording" className="font-semibold text-[#2563C9] hover:underline">
              recorded courses
            </Link>{" "}
            to help learners achieve their academic and career goals.
          </span>
        ),
      },
      {
        id: "why-choose-gyanhub",
        isPopular: true,
        question: "Why should I choose GyanHub?",
        answer:
          "Choosing the right learning partner is an important decision. At GyanHub, we combine practical education, experienced instructors, flexible learning options, and dedicated student support to create meaningful learning experiences. Our goal is not only to teach but to help learners develop the confidence, skills, and knowledge needed to achieve their academic and professional aspirations.",
      },
      {
        id: "gyanhub-difference",
        question: "What makes GyanHub different from other training institutes?",
        answer:
          "At GyanHub, we believe education should create real opportunities, not just certificates. Our programs are designed to bridge the gap between academic knowledge and practical skills through industry-relevant training, experienced instructors, interactive learning, and continuous student support. Whether you choose classroom, live online, or recorded learning, our focus remains the same—helping you build confidence for your career.",
      },
      {
        id: "location",
        question: "Where is GyanHub located?",
        answer: (
          <div className="space-y-3">
            <p>
              Our learning center is conveniently located near{" "}
              <strong>Eyeplex Mall, New Baneshwor, Kathmandu</strong>. Students are welcome to
              visit during office hours for counseling, course inquiries, enrollment assistance,
              and academic support.
            </p>
            <a
              href="https://maps.app.goo.gl/gSEdcZVAKDxB6hqu7"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#DCE3ED] bg-[#EEF4FD] px-3.5 text-xs font-semibold text-[#12326B] hover:bg-[#DCEAFE]"
            >
              <MapPin className="h-4 w-4" aria-hidden="true" /> View on Google Maps
            </a>
          </div>
        ),
      },
      {
        id: "visit-before-enrolling",
        question: "Can I visit GyanHub before enrolling?",
        answer:
          "Yes. You're welcome to visit our learning center near Eyeplex Mall, New Baneshwor, Kathmandu, during office hours. Our team will be happy to explain available programs, answer your questions, and guide you through the enrollment process.",
      },
    ],
  },
  {
    id: "courses",
    category: "Courses & Learning",
    icon: <BookOpen className="h-4 w-4" aria-hidden="true" />,
    items: [
      {
        id: "learning-formats",
        isPopular: true,
        question: "What learning formats does GyanHub offer?",
        answer: (
          <ul className="list-inside list-disc space-y-2">
            <li>
              <strong>Classroom Training:</strong> In-person learning via our{" "}
              <Link href="/offline-class" className="font-semibold text-[#2563C9] hover:underline">
                offline classes
              </Link>{" "}
              at our Kathmandu center.
            </li>
            <li>
              <strong>Live Online Classes:</strong> Interactive, real-time virtual sessions
              available through our{" "}
              <Link href="/onlinecourse" className="font-semibold text-[#2563C9] hover:underline">
                online courses
              </Link>
              .
            </li>
            <li>
              <strong>Recorded Courses:</strong> Self-paced learning materials available in our{" "}
              <Link href="/recording" className="font-semibold text-[#2563C9] hover:underline">
                recordings library
              </Link>
              .
            </li>
            <li>
              <strong>Hybrid Learning:</strong> A mix of physical and digital formats (where
              applicable).
            </li>
          </ul>
        ),
      },
      {
        id: "right-course",
        question: "How do I know which course is right for me?",
        answer:
          "Our counselors are available to understand your academic background, career goals, and interests before recommending a suitable course. We believe the right guidance is the first step toward meaningful learning.",
      },
      {
        id: "prior-experience",
        question: "Do I need prior experience to join a course?",
        answer:
          "Not necessarily. Many of our courses are designed for beginners, while some advanced programs may recommend basic prior knowledge. Course prerequisites are clearly mentioned before enrollment, and our team can help you choose the right learning path based on your current experience.",
      },
      {
        id: "practical-or-theory",
        question: "Are the classes practical or theory-based?",
        answer:
          "Our teaching philosophy emphasizes practical learning. While theoretical concepts are important, every program is designed to help learners apply their knowledge through real-world examples, projects, demonstrations, and hands-on practice whenever applicable.",
      },
      {
        id: "study-while-working",
        question: "Can I study while working or attending college?",
        answer: (
          <span>
            Yes. Many of our learners are students and working professionals. Depending on the
            program, we offer flexible schedules,{" "}
            <Link href="/onlinecourse" className="font-semibold text-[#2563C9] hover:underline">
              online learning
            </Link>
            , and{" "}
            <Link href="/recording" className="font-semibold text-[#2563C9] hover:underline">
              recorded content
            </Link>{" "}
            to help you balance your education with your other commitments.
          </span>
        ),
      },
      {
        id: "missed-class",
        question: "What if I miss a class?",
        answer: (
          <span>
            Depending on the course, you may have access to{" "}
            <Link href="/recording" className="font-semibold text-[#2563C9] hover:underline">
              recorded sessions
            </Link>{" "}
            or alternative learning resources. If you&apos;re enrolled in a classroom program, our
            team will guide you on the best way to catch up with missed content whenever possible.
          </span>
        ),
      },
      {
        id: "after-enrollment",
        question: "What happens after I enroll?",
        answer:
          "After enrollment, you'll receive all the necessary information, including your class schedule, learning platform (if applicable), course materials, and support contacts. Our team remains available throughout your learning journey to assist whenever needed.",
      },
    ],
  },
  {
    id: "enrollment",
    category: "Enrollment & Payments",
    icon: <CreditCard className="h-4 w-4" aria-hidden="true" />,
    items: [
      {
        id: "how-to-enroll",
        question: "How do I enroll in a course?",
        answer:
          "You can enroll by visiting our learning center in New Baneshwor, contacting us via phone/WhatsApp, or directly signing up through our website. Our academic counselors will guide you through the process.",
      },
      {
        id: "booking-amount",
        isPopular: true,
        question: "Why do some courses require a booking amount?",
        answer:
          "A booking amount helps reserve your seat in limited-capacity batches and allows us to plan course delivery effectively. This seat booking amount is generally non-refundable unless otherwise specified. Remaining fee structures and refund conditions are clearly communicated before enrollment.",
      },
      {
        id: "batch-transfer",
        question: "Can I transfer to another batch?",
        answer:
          "Yes. If you're unable to continue your current batch due to genuine circumstances, you may request a transfer to the next available batch, subject to course availability and our transfer policy.",
      },
    ],
  },
  {
    id: "certificates",
    category: "Certificates",
    icon: <Award className="h-4 w-4" aria-hidden="true" />,
    items: [
      {
        id: "get-certificate",
        isPopular: true,
        question: "Will I receive a certificate?",
        answer: (
          <span>
            Yes. Eligible courses include a{" "}
            <Link href="/certificate" className="font-semibold text-[#2563C9] hover:underline">
              certificate of completion
            </Link>{" "}
            after you successfully meet the course requirements, attendance, and assessments.
            Certificate availability and eligibility are specified for each program.
          </span>
        ),
      },
      {
        id: "recognized-certificates",
        question: "Are your certificates recognized?",
        answer:
          "Our certificates demonstrate successful completion of a training program and the skills gained during the course. While recognition depends on employers, institutions, or regulatory bodies, our focus is on delivering practical knowledge that supports academic and professional growth.",
      },
    ],
  },
  {
    id: "privacy",
    category: "Privacy & Support",
    icon: <ShieldCheck className="h-4 w-4" aria-hidden="true" />,
    items: [
      {
        id: "course-support",
        question: "Will I receive support if I face difficulties during the course?",
        answer:
          "Absolutely. Learning doesn't end when a class finishes. Our instructors and support team are committed to helping students overcome challenges, clarify concepts, and make the most of their learning experience.",
      },
      {
        id: "contact-before-enrolling",
        question: "Can I contact GyanHub before enrolling?",
        answer:
          "Of course. Whether you have questions about courses, fees, or career paths, our team is always happy to assist you before you make any decision.",
      },
      {
        id: "data-safety",
        question: "Is my personal information secure?",
        answer:
          "Yes. We value your privacy and collect only the information necessary to provide our educational services. Your personal information is handled responsibly and is never sold or shared with third-party marketing organizations. For complete details, please refer to our Privacy Policy.",
      },
    ],
  },
];

function extractNodeText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join(" ");
  if (React.isValidElement(node)) {
    const props = node.props as { children?: React.ReactNode };
    return extractNodeText(props.children);
  }
  return "";
}

export default function FAQPage() {
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [openItems, setOpenItems] = useState<Set<string>>(() => new Set(["what-is-gyanhub"]));
  const [activeCategory, setActiveCategory] = useState<string>(faqData[0].id);
  const [helpfulStatus, setHelpfulStatus] = useState<Record<string, "yes" | "no">>({});
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (e.key === "/" && !inInput && document.activeElement !== searchInputRef.current) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    const hash = window.location.hash.replace("#", "");
    if (hash) {
      setOpenItems(new Set([hash]));
      const element = document.getElementById(hash);
      if (element) {
        setTimeout(() => element.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
      }
    }
  }, []);

  const toggleItem = (id: string) => {
    setOpenItems((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleFeedback = (id: string, type: "yes" | "no") => {
    setHelpfulStatus((prev) => ({ ...prev, [id]: type }));
  };

  const q = searchQuery.trim().toLowerCase();
  const filteredData = faqData
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => {
        if (!q) return true;
        return (
          item.question.toLowerCase().includes(q) ||
          extractNodeText(item.answer).toLowerCase().includes(q)
        );
      }),
    }))
    .filter((section) => section.items.length > 0);

  const hasSearchResults = filteredData.length > 0;
  const isSearching = q.length > 0;

  return (
    <div className="min-h-screen bg-[#F7F9FC] pb-16 text-[#111827]">
      {/* Compact Header with Labelled Search — puts first answer right inside first mobile viewport */}
      <header className="border-b border-[#DCE3ED] bg-white">
        <div className="gh-container-public py-6 sm:py-8">
          <nav
            aria-label="Breadcrumb"
            className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-[#5B6472]"
          >
            <Link href="/" className="hover:text-[#12326B] hover:underline">
              Home
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span aria-current="page" className="text-[#111827]">
              FAQs
            </span>
          </nav>

          <p className="gh-eyebrow">Student Help Center</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#111827] sm:text-4xl">
            Frequently asked questions
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#5B6472] sm:text-base">
            Clear answers on classroom batches, live online courses, recorded access, payments, and
            verifiable certificates.
          </p>

          {/* Labelled Search Input */}
          <div className="mt-5 max-w-xl">
            <label
              htmlFor="faq-search"
              className="mb-1 block text-xs font-semibold text-[#5B6472]"
            >
              Search help
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5B6472]"
                aria-hidden="true"
              />
              <input
                id="faq-search"
                ref={searchInputRef}
                type="search"
                aria-describedby="faq-search-hint"
                className="min-h-[48px] w-full rounded-lg border border-[#DCE3ED] bg-white pl-10 pr-12 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9]"
                placeholder="Search certificates, booking fees, batch transfers..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <kbd
                aria-hidden="true"
                className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-[#DCE3ED] bg-[#F7F9FC] px-2 py-0.5 font-mono text-xs text-[#5B6472] sm:inline-flex"
              >
                /
              </kbd>
            </div>
            <p id="faq-search-hint" className="sr-only">
              Press the slash key anywhere outside text fields to focus help search.
            </p>
          </div>

          {/* Mobile wrapping category jumps */}
          <nav
            aria-label="FAQ categories"
            className="mt-4 flex flex-wrap gap-2 lg:hidden"
          >
            {faqData.map((cat) => (
              <a
                key={cat.id}
                href={`#${cat.id}`}
                onClick={() => {
                  setActiveCategory(cat.id);
                  setSearchQuery("");
                }}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  activeCategory === cat.id && !isSearching
                    ? "border-[#12326B] bg-[#12326B] text-white"
                    : "border-[#DCE3ED] bg-[#F7F9FC] text-[#111827] hover:bg-[#EEF4FD]"
                }`}
              >
                {cat.category}
              </a>
            ))}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <div className="gh-container-public py-8 sm:py-10">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Desktop Sticky Category Rail */}
          <aside className="hidden lg:sticky lg:top-24 lg:col-span-3 lg:block">
            <p className="mb-3 px-2 text-xs font-bold uppercase tracking-wider text-[#5B6472]">
              Categories
            </p>
            <nav aria-label="FAQ sections" className="space-y-1">
              {faqData.map((cat) => (
                <a
                  key={cat.id}
                  href={`#${cat.id}`}
                  onClick={() => {
                    setActiveCategory(cat.id);
                    setSearchQuery("");
                  }}
                  className={`flex min-h-[44px] items-center gap-2.5 rounded-lg px-3 text-sm font-semibold transition-colors ${
                    activeCategory === cat.id && !isSearching
                      ? "bg-[#EEF4FD] text-[#12326B]"
                      : "text-[#5B6472] hover:bg-white hover:text-[#111827]"
                  }`}
                >
                  {cat.icon}
                  <span>{cat.category}</span>
                </a>
              ))}
            </nav>
          </aside>

          {/* Questions List */}
          <div className="space-y-10 lg:col-span-9">
            {hasSearchResults ? (
              filteredData.map((section) => (
                <section key={section.id} id={section.id} className="scroll-mt-24">
                  <div className="mb-4 flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EEF4FD] text-[#12326B]">
                      {section.icon}
                    </span>
                    <h2 className="text-xl font-extrabold text-[#111827]">{section.category}</h2>
                  </div>

                  <div className="space-y-3">
                    {section.items.map((item) => {
                      const isOpen = openItems.has(item.id);
                      const panelId = `faq-answer-${item.id}`;
                      const feedback = helpfulStatus[item.id];
                      return (
                        <div
                          key={item.id}
                          id={item.id}
                          className={`rounded-xl border bg-white transition-colors ${
                            isOpen ? "border-[#2563C9]" : "border-[#DCE3ED]"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleItem(item.id)}
                            aria-expanded={isOpen}
                            aria-controls={panelId}
                            className="flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-4 text-left"
                          >
                            <span
                              className={`text-sm font-bold sm:text-base ${
                                isOpen ? "text-[#12326B]" : "text-[#111827]"
                              }`}
                            >
                              {item.question}
                            </span>
                            <ChevronDown
                              className={`h-5 w-5 shrink-0 text-[#5B6472] transition-transform ${
                                isOpen ? "rotate-180 text-[#12326B]" : ""
                              }`}
                              aria-hidden="true"
                            />
                          </button>

                          {isOpen && (
                            <div
                              id={panelId}
                              className="border-t border-[#EEF4FD] px-5 pb-5 pt-4"
                            >
                              <div className="max-w-[68ch] text-sm leading-relaxed text-[#5B6472] sm:text-base">
                                {item.answer}
                              </div>

                              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#EEF4FD] pt-3.5">
                                <span className="text-xs font-medium text-[#5B6472]">
                                  Was this helpful?
                                </span>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    aria-pressed={feedback === "yes"}
                                    aria-label={`Mark "${item.question}" as helpful`}
                                    onClick={() => handleFeedback(item.id, "yes")}
                                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                                      feedback === "yes"
                                        ? "border-[#BBF7D0] bg-[#DCFCE7] text-[#166534]"
                                        : "border-[#DCE3ED] bg-[#F7F9FC] text-[#111827] hover:bg-white"
                                    }`}
                                  >
                                    <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                                    Yes
                                  </button>
                                  <button
                                    type="button"
                                    aria-pressed={feedback === "no"}
                                    aria-label={`Mark "${item.question}" as not helpful`}
                                    onClick={() => handleFeedback(item.id, "no")}
                                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                                      feedback === "no"
                                        ? "border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]"
                                        : "border-[#DCE3ED] bg-[#F7F9FC] text-[#111827] hover:bg-white"
                                    }`}
                                  >
                                    <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                                    No
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))
            ) : (
              <div className="rounded-xl border border-dashed border-[#DCE3ED] bg-white px-6 py-12 text-center">
                <Search className="mx-auto mb-3 h-8 w-8 text-[#5B6472]" aria-hidden="true" />
                <h2 className="text-lg font-bold text-[#111827]">No matching answers</h2>
                <p className="mt-1 text-sm text-[#5B6472]">
                  Nothing matched &ldquo;{searchQuery}&rdquo;. Clear search or contact our team
                  directly.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-[#DCE3ED] px-4 text-sm font-semibold text-[#111827] hover:bg-[#F7F9FC]"
                  >
                    Clear search
                  </button>
                  <Link
                    href="/company/contact"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#12326B] px-5 text-sm font-semibold text-white hover:bg-[#0C2350]"
                  >
                    Contact support <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            )}

            {/* Quick Facts Summary — placed BELOW answers so answers come first on mobile */}
            <section aria-label="Quick overview" className="grid grid-cols-2 gap-3 pt-4 sm:grid-cols-4">
              <div className="rounded-xl border border-[#DCE3ED] bg-white p-4">
                <MapPin className="mb-2 h-5 w-5 text-[#12326B]" aria-hidden="true" />
                <p className="text-xs font-bold text-[#111827]">Learning center</p>
                <p className="mt-0.5 text-xs text-[#5B6472]">Near Eyeplex Mall, New Baneshwor</p>
              </div>
              <div className="rounded-xl border border-[#DCE3ED] bg-white p-4">
                <MonitorPlay className="mb-2 h-5 w-5 text-[#12326B]" aria-hidden="true" />
                <p className="text-xs font-bold text-[#111827]">Learning modes</p>
                <p className="mt-0.5 text-xs text-[#5B6472]">Classroom · Live Online · Recorded</p>
              </div>
              <div className="rounded-xl border border-[#DCE3ED] bg-white p-4">
                <Award className="mb-2 h-5 w-5 text-[#12326B]" aria-hidden="true" />
                <p className="text-xs font-bold text-[#111827]">Certificates</p>
                <p className="mt-0.5 text-xs text-[#5B6472]">Verifiable online credentials</p>
              </div>
              <div className="rounded-xl border border-[#DCE3ED] bg-white p-4">
                <MessageCircle className="mb-2 h-5 w-5 text-[#12326B]" aria-hidden="true" />
                <p className="text-xs font-bold text-[#111827]">Student support</p>
                <p className="mt-0.5 text-xs text-[#5B6472]">Online &amp; in person (Sun–Fri)</p>
              </div>
            </section>
          </div>
        </div>

        {/* Contact CTA */}
        <section id="contact" className="mt-14 rounded-2xl bg-[#12326B] p-6 text-white sm:p-10">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <h2 className="text-2xl font-extrabold">Still have questions?</h2>
              <p className="mt-1.5 text-sm text-white/85">
                Reach our team directly via WhatsApp, phone, or our contact page.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <a
                href="https://wa.me/9779763695665"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-white px-4 text-sm font-bold text-[#12326B] hover:bg-[#EEF4FD]"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                WhatsApp
              </a>
              <a
                href="tel:+9779763695665"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 text-sm font-semibold text-white hover:bg-white/20"
              >
                <PhoneCall className="h-4 w-4" aria-hidden="true" />
                9763695665
              </a>
              <Link
                href="/company/contact"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/25 px-4 text-sm font-semibold text-white hover:bg-white/10"
              >
                Contact form
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
