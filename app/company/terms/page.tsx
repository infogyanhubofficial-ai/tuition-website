"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";

const sections = [
  {
    id: "acceptance",
    n: "01",
    title: "Acceptance of Terms",
    body: (
      <>
        <p>
          By creating an account, enrolling in a course, making a payment, joining a live class,
          accessing a recording, receiving a certificate, or subscribing to our newsletters, you
          confirm that you have read, understood, and agree to be bound by these Terms &amp;
          Conditions and any policies referenced within them.
        </p>
        <p>
          If you do not agree with any part of these Terms, please discontinue use of the GyanHub
          platform.
        </p>
      </>
    ),
  },
  {
    id: "definitions",
    n: "02",
    title: "Definitions",
    body: (
      <dl className="space-y-4">
        {[
          ["Platform", "The GyanHub website, dashboard, services, and applications."],
          ["Online Course", "Live, instructor-led virtual classes conducted in scheduled batches."],
          ["Physical Training", "Classes conducted at the GyanHub training centre in New Baneshwor, Kathmandu."],
          ["Recording", "Pre-recorded, self-paced learning content."],
          ["Bundle", "A combination of two or more courses sold together at a discounted price."],
          ["Student", "Any registered learner using the platform."],
          ["Certificate", "A digital certificate issued upon satisfying course eligibility criteria."],
          [
            "Content",
            "Videos, PDFs, quizzes, assignments, logos, graphics, and software demonstrations, among other materials owned or licensed by GyanHub.",
          ],
        ].map(([term, def]) => (
          <div key={term} className="grid grid-cols-1 gap-1 sm:grid-cols-[11rem_1fr] sm:gap-4">
            <dt className="font-semibold text-[#111827]">{term}</dt>
            <dd className="text-[#5B6472]">{def}</dd>
          </div>
        ))}
      </dl>
    ),
  },
  {
    id: "eligibility",
    n: "03",
    title: "Eligibility",
    body: (
      <ul className="list-disc space-y-2 pl-5">
        <li>You must be at least 13 years old to create an account.</li>
        <li>Users under 18 require permission from a parent or legal guardian.</li>
        <li>You must provide accurate, current information at all times.</li>
        <li>Creating an account under a false identity is not permitted.</li>
      </ul>
    ),
  },
  {
    id: "accounts",
    n: "04",
    title: "User Accounts",
    body: (
      <>
        <p>You are responsible for:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>Keeping your password, email, and phone number secure.</li>
          <li>All activity performed under your account.</li>
          <li>Reporting unauthorized access to your account immediately.</li>
        </ul>
        <p>GyanHub may suspend accounts that show signs of compromise or misuse.</p>
      </>
    ),
  },
  {
    id: "courses",
    n: "05",
    title: "Courses & Enrollment",
    body: (
      <div className="space-y-6">
        <div>
          <h3 className="mb-2 text-base font-bold text-[#111827]">A. Online Live Courses</h3>
          <ul className="list-disc space-y-2 pl-5">
            <li>Enrollment is tied to a specific batch and schedule.</li>
            <li>Schedules may change; students will be notified in advance where possible.</li>
            <li>Meeting links are private and must not be shared outside the enrolled batch.</li>
            <li>Attendance is expected; recordings are provided only where included in the course.</li>
          </ul>
        </div>
        <div>
          <h3 className="mb-2 text-base font-bold text-[#111827]">B. Physical Training</h3>
          <ul className="list-disc space-y-2 pl-5">
            <li>Conducted at our training centre near Eyeplex Mall, New Baneshwor, Kathmandu.</li>
            <li>Seats are limited and allocated on enrollment and payment confirmation.</li>
            <li>Late arrivals, absences, rescheduling, and cancellations follow the centre&apos;s attendance policy.</li>
          </ul>
        </div>
        <div>
          <h3 className="mb-2 text-base font-bold text-[#111827]">C. Recorded Courses</h3>
          <ul className="list-disc space-y-2 pl-5">
            <li>Purchased recordings include lifetime access, unless removed for legal, copyright, or security reasons.</li>
            <li>Access is personal and may not be shared.</li>
          </ul>
        </div>
        <div>
          <h3 className="mb-2 text-base font-bold text-[#111827]">D. Bundles</h3>
          <ul className="list-disc space-y-2 pl-5">
            <li>Bundle pricing applies only when courses are purchased together.</li>
            <li>Refund calculations for individual courses within a bundle may differ from the bundle price.</li>
          </ul>
        </div>
      </div>
    ),
  },
  {
    id: "payments",
    n: "06",
    title: "Payments & Pricing",
    body: (
      <ul className="list-disc space-y-2 pl-5">
        <li>Accepted payment methods include Fonepay, bank transfer, and other methods shown at checkout.</li>
        <li>All prices are displayed in Nepalese Rupees (NPR).</li>
        <li>Prices may change without prior notice; previously purchased courses are unaffected by later price changes.</li>
        <li>Payment confirmation may take time to process.</li>
        <li>Activity Records are available on request through your student dashboard.</li>
      </ul>
    ),
  },
  {
    id: "refunds",
    n: "07",
    title: "Refund Policy",
    body: (
      <p>
        Refunds, cancellations, transfers, and related matters are governed separately by our{" "}
        <Link href="/company/refund" className="font-semibold text-[#2563C9] underline underline-offset-2">
          Refund Policy
        </Link>
        , which forms part of these Terms by reference.
      </p>
    ),
  },
  {
    id: "training-centre",
    n: "08",
    title: "Physical Training Centre Rules",
    body: (
      <ul className="list-disc space-y-2 pl-5">
        <li>Students must respect instructors, staff, and fellow students at all times.</li>
        <li>Equipment and facilities must be handled safely and kept in good condition.</li>
        <li>Safety instructions issued by staff must be followed.</li>
        <li>Abusive language, discrimination, and damage to property are not tolerated.</li>
        <li>Unauthorized recording of classes is prohibited.</li>
        <li>Repeated misconduct may result in removal from the programme without refund.</li>
      </ul>
    ),
  },
  {
    id: "online-rules",
    n: "09",
    title: "Online Learning Rules",
    body: (
      <ul className="list-disc space-y-2 pl-5">
        <li>Meeting links, chat, and screen-sharing tools must be used respectfully.</li>
        <li>Harassment, spam, disruption, and impersonation of instructors or students are not allowed.</li>
        <li>Meeting links must never be shared publicly.</li>
        <li>Misuse of AI tools to disrupt or misrepresent participation is prohibited.</li>
      </ul>
    ),
  },
  {
    id: "recordings",
    n: "10",
    title: "Recorded Courses",
    body: (
      <>
        <p>&ldquo;Lifetime access&rdquo; means personal, non-transferable access for the purchasing student only.</p>
        <p>
          Recordings may not be uploaded, sold, rehosted, shared publicly, downloaded via
          unauthorized tools, redistributed, mirrored, or screen-recorded for resale.
        </p>
      </>
    ),
  },
  {
    id: "certificates",
    n: "11",
    title: "Certificates & Verification",
    body: (
      <>
        <p>Certificates are issued only after a student satisfies the applicable course completion requirements.</p>
        <p>
          GyanHub reserves the right to reject, revoke, or invalidate any certificate obtained
          through fraud, impersonation, payment fraud, or academic dishonesty.
        </p>
        <p>
          Certificates can be verified publicly at{" "}
          <Link href="/certificate" className="font-semibold text-[#2563C9] underline underline-offset-2">
            gyanhub.com.np/certificate
          </Link>
          .
        </p>
      </>
    ),
  },
  {
    id: "ip",
    n: "12",
    title: "Intellectual Property",
    body: (
      <p>
        All course videos, recordings, assignments, notes, PDFs, presentations, software
        demonstrations, course structure, logos, branding, graphics, and the GyanHub website
        (including its source code) are owned by GyanHub. Unauthorized copying, reproduction, or
        redistribution of this content is prohibited.
      </p>
    ),
  },
  {
    id: "acceptable-use",
    n: "13",
    title: "Acceptable Use",
    body: (
      <ul className="grid list-disc gap-2 pl-5 sm:grid-cols-2">
        <li>Share accounts</li>
        <li>Use bots or automated scraping</li>
        <li>Hack or reverse engineer the platform</li>
        <li>Upload malware</li>
        <li>Disrupt classes</li>
        <li>Circumvent payment systems</li>
        <li>Copy or resell materials</li>
        <li>Misuse certificates</li>
        <li>Use fake identities</li>
        <li>Attempt unauthorized access</li>
      </ul>
    ),
  },
  {
    id: "community",
    n: "14",
    title: "Community Guidelines",
    body: (
      <>
        <p>These guidelines apply across WhatsApp groups, comment sections, live classes, and email correspondence.</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>Respect other members of the community.</li>
          <li>No hate speech, harassment, or unsolicited promotion.</li>
          <li>No political or religious abuse.</li>
          <li>Professional behaviour is expected at all times.</li>
        </ul>
      </>
    ),
  },
  {
    id: "third-party",
    n: "15",
    title: "Third-Party Services",
    body: (
      <p>
        GyanHub integrates services including Fonepay, Google Meet, WhatsApp, YouTube, Google
        Maps, Facebook, Instagram, and LinkedIn. Each operates under its own independent terms.
        GyanHub is not responsible for outages, policy changes, or actions of these third-party
        providers.
      </p>
    ),
  },
  {
    id: "privacy",
    n: "16",
    title: "Privacy & Data Protection",
    body: (
      <p>
        Personal information — including name, email, phone number, payment details, course
        activity, and certificate information — is collected and handled in accordance with our{" "}
        <Link href="/company/privacy-policy" className="font-semibold text-[#2563C9] underline underline-offset-2">
          Privacy Policy
        </Link>
        .
      </p>
    ),
  },
  {
    id: "disclaimer",
    n: "17",
    title: "Disclaimer",
    body: (
      <p>
        GyanHub courses are educational in nature. Completion of a course does not guarantee
        employment, promotion, professional licensure, government recognition, income, or
        third-party software certification. Outcomes depend on individual learner effort.
      </p>
    ),
  },
  {
    id: "liability",
    n: "18",
    title: "Limitation of Liability",
    body: (
      <p>
        Except where required by the laws of Nepal, GyanHub is not liable for internet or power
        failures, device issues, third-party service outages, lost profits, indirect damages, or
        disruptions to course schedules arising from circumstances beyond our reasonable control.
      </p>
    ),
  },
  {
    id: "indemnification",
    n: "19",
    title: "Indemnification",
    body: (
      <p>
        If a user&apos;s misuse of the platform results in legal claims or losses, that user agrees
        to indemnify and hold GyanHub harmless from any resulting claims, damages, or expenses.
      </p>
    ),
  },
  {
    id: "termination",
    n: "20",
    title: "Suspension & Termination",
    body: (
      <>
        <p>Accounts may be suspended or terminated for fraud, chargebacks, copyright infringement, harassment, payment abuse, fake certificates, or security threats.</p>
        <p>No refunds will be issued where termination results from a violation of these Terms.</p>
      </>
    ),
  },
  {
    id: "changes",
    n: "21",
    title: "Changes to Terms",
    body: (
      <p>
        These Terms may be updated from time to time. The revised version will be posted on this
        page with an updated &ldquo;Last Updated&rdquo; date. Continued use of the platform after
        changes take effect constitutes acceptance of the revised Terms.
      </p>
    ),
  },
  {
    id: "governing-law",
    n: "22",
    title: "Governing Law",
    body: (
      <p>
        These Terms are governed by the laws of Nepal. Any disputes arising from or related to
        these Terms are subject to the exclusive jurisdiction of the competent courts of
        Kathmandu, Nepal.
      </p>
    ),
  },
  {
    id: "academic-integrity",
    n: "23",
    title: "Academic Integrity",
    body: (
      <p>
        Plagiarism, cheating, impersonation during assessments, and certificate fraud are strictly
        prohibited and may result in suspension of access and revocation of certificates.
      </p>
    ),
  },
  {
    id: "force-majeure",
    n: "24",
    title: "Force Majeure",
    body: (
      <p>
        GyanHub is not responsible for interruptions caused by earthquakes, floods, government
        restrictions, internet outages, pandemics, civil unrest, power failures, or other events
        beyond our reasonable control.
      </p>
    ),
  },
  {
    id: "entire-agreement",
    n: "25",
    title: "Entire Agreement",
    body: (
      <p>
        These Terms, together with our Refund Policy and Privacy Policy, constitute the entire
        agreement between you and GyanHub regarding your use of the platform.
      </p>
    ),
  },
  {
    id: "contact",
    n: "26",
    title: "Contact Us",
    body: (
      <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-[#5B6472]">Company</dt>
          <dd className="mt-0.5 font-medium text-[#111827]">Gyan Hub Pvt. Ltd.</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-[#5B6472]">Office</dt>
          <dd className="mt-0.5 font-medium text-[#111827]">
            Near Eyeplex Mall, New Baneshwor, Kathmandu, Nepal
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-[#5B6472]">Email</dt>
          <dd className="mt-0.5 font-medium text-[#111827]">admin@gyanhub.com.np</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-[#5B6472]">Phone</dt>
          <dd className="gh-num mt-0.5 font-medium text-[#111827]">01-4533246</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-[#5B6472]">WhatsApp</dt>
          <dd className="gh-num mt-0.5 font-medium text-[#111827]">9763695665</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-[#5B6472]">Website</dt>
          <dd className="mt-0.5 font-medium text-[#111827]">gyanhub.com.np</dd>
        </div>
      </dl>
    ),
  },
];

export default function TermsAndConditionsPage() {
  const [navOpen, setNavOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#111827]">
      {/* Cohesive White Legal Header */}
      <header className="border-b border-[#DCE3ED] bg-white">
        <div className="gh-container-public py-8 sm:py-10">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <p className="gh-eyebrow">Legal Document</p>
              <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#111827] sm:text-4xl">
                Terms &amp; Conditions
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[#5B6472] sm:text-base">
                Welcome to GyanHub. These Terms govern your access to and use of the GyanHub
                website, mobile services, online courses, physical training programs, recorded
                courses, certificates, and related services. By accessing or using our platform, you
                agree to comply with these Terms.
              </p>
              <p className="mt-3 text-xs font-semibold text-[#5B6472]">Last Updated: July 2026</p>
            </div>

            <button
              type="button"
              onClick={() => setNavOpen((v) => !v)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] px-4 text-xs font-semibold text-[#12326B] lg:hidden"
              aria-expanded={navOpen}
              aria-controls="clause-index"
            >
              {navOpen ? "Hide index" : "Show index"}
              <ChevronDown
                className={`h-4 w-4 transition-transform ${navOpen ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </header>

      <div className="gh-container-public flex flex-col gap-10 py-10 pb-20 lg:flex-row">
        {/* Clause Index Rail */}
        <nav
          id="clause-index"
          aria-label="Clause index"
          className={`${navOpen ? "block" : "hidden"} shrink-0 lg:sticky lg:top-24 lg:block lg:h-fit lg:w-[272px]`}
        >
          <div className="max-h-[75vh] overflow-y-auto rounded-xl border border-[#DCE3ED] bg-white p-5">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-[#5B6472]">
              Clause index (01–26)
            </p>
            <ol className="space-y-1 text-sm">
              {sections.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    onClick={() => setNavOpen(false)}
                    className="flex min-h-[36px] items-baseline gap-2.5 rounded-lg px-2 py-1 text-[#5B6472] transition-colors hover:bg-[#EEF4FD] hover:text-[#12326B]"
                  >
                    <span className="gh-num shrink-0 font-mono text-xs font-bold text-[#B44209]">
                      {s.n}
                    </span>
                    <span className="truncate">{s.title}</span>
                  </a>
                </li>
              ))}
            </ol>
          </div>
        </nav>

        {/* Clauses — No nested <main> */}
        <article className="min-w-0 max-w-full lg:max-w-[68ch] flex-1 space-y-10 overflow-wrap-anywhere break-words rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-10">
          {sections.map((s) => (
            <section
              key={s.id}
              id={s.id}
              className="scroll-mt-24 border-b border-[#DCE3ED] pb-8 last:border-b-0 last:pb-0"
            >
              <div className="mb-3 flex items-baseline gap-3">
                <span className="gh-num font-mono text-sm font-bold text-[#B44209]">{s.n}</span>
                <h2 className="text-xl font-extrabold text-[#111827]">{s.title}</h2>
              </div>
              <div className="space-y-3 text-sm leading-relaxed text-[#5B6472] sm:text-base">
                {s.body}
              </div>
            </section>
          ))}
        </article>
      </div>
    </div>
  );
}
