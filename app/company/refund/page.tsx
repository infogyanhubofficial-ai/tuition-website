import React from "react";
import Link from "next/link";
import { AlertTriangle, Phone, Mail, Clock } from "lucide-react";

export default function RefundAndReturnPolicy() {
  return (
    <div className="min-h-screen bg-[#F7F9FC] pb-16 text-[#111827]">
      {/* Header */}
      <header className="border-b border-[#DCE3ED] bg-[#12326B] text-white">
        <div className="gh-container-public py-10 sm:py-12">
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/80">
            <span className="h-2 w-2 rounded-sm bg-[#F26B1D]" aria-hidden="true" />
            Policies &amp; Billing
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Refund &amp; Payment Policy
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/85 sm:text-base">
            We believe every learner deserves clear, transparent, and fair payment policies. This
            page explains how course bookings, payments, cancellations, refunds, and transfers are
            handled at GyanHub.
          </p>
        </div>
      </header>

      <div className="gh-container-public py-8 sm:py-12">
        {/* Compact Policy Summary — plain labelled rows, not button-like emoji cards; includes transfer conditions & recorded exception */}
        <section
          aria-label="Policy summary"
          className="mb-10 rounded-xl border border-[#DCE3ED] bg-white p-5 sm:p-6"
        >
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#5B6472]">
            Policy summary at a glance
          </h2>
          <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="border-l-2 border-[#12326B] pl-3">
              <dt className="text-xs font-semibold text-[#5B6472]">Booking amount</dt>
              <dd className="mt-0.5 text-sm font-bold text-[#111827]">
                Generally non-refundable (adjusted toward course fee; refunded if batch is
                cancelled)
              </dd>
            </div>
            <div className="border-l-2 border-[#12326B] pl-3">
              <dt className="text-xs font-semibold text-[#5B6472]">Batch transfer</dt>
              <dd className="mt-0.5 text-sm font-bold text-[#111827]">
                One-time transfer available during active batch, subject to seat availability
              </dd>
            </div>
            <div className="border-l-2 border-[#B44209] pl-3">
              <dt className="text-xs font-semibold text-[#5B6472]">Recorded courses</dt>
              <dd className="mt-0.5 text-sm font-bold text-[#111827]">
                Generally non-refundable once digital access is granted
              </dd>
            </div>
            <div className="border-l-2 border-[#166534] pl-3">
              <dt className="text-xs font-semibold text-[#5B6472]">Payment methods</dt>
              <dd className="mt-0.5 text-sm font-bold text-[#111827]">
                eSewa, Khalti, Fonepay &amp; verified bank transfer
              </dd>
            </div>
          </dl>
        </section>

        {/* Payment & Enrollment Flow — crisp vertical numbered list on mobile, 5-step row on desktop */}
        <section className="mb-10 rounded-xl border border-[#DCE3ED] bg-white p-6">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#5B6472]">
            Standard enrollment &amp; payment sequence
          </h2>
          <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-5">
            {[
              { step: "1", title: "Reserve seat", sub: "Pay booking deposit" },
              { step: "2", title: "Attend orientation", sub: "Review schedule & syllabus" },
              { step: "3", title: "Complete payment", sub: "Settle remaining balance" },
              { step: "4", title: "Start learning", sub: "Access classes & recordings" },
              { step: "5", title: "Need a change?", sub: "Request active-batch transfer" },
            ].map((item) => (
              <li
                key={item.step}
                className="flex items-start gap-3 rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] p-3.5 sm:flex-col sm:items-start"
              >
                <span className="gh-num flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#12326B] text-xs font-bold text-white">
                  {item.step}
                </span>
                <div>
                  <p className="text-sm font-bold text-[#111827]">{item.title}</p>
                  <p className="text-xs text-[#5B6472]">{item.sub}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Full Clauses */}
        <article className="mx-auto max-w-4xl space-y-10 rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-10">
          <section className="space-y-2">
            <p className="font-mono text-xs font-bold text-[#B44209]">01</p>
            <h2 className="text-xl font-extrabold text-[#111827]">Course Enrollment</h2>
            <p className="text-sm leading-relaxed text-[#5B6472] sm:text-base">
              Enrolling in a GyanHub course requires a seat reservation to guarantee your spot. Due
              to our commitment to maintaining a low student-to-teacher ratio, we offer limited
              seats per batch. Your enrollment confirmation is finalized once the initial booking
              amount is received.
            </p>
          </section>

          <section className="space-y-2 border-t border-[#DCE3ED] pt-8">
            <p className="font-mono text-xs font-bold text-[#B44209]">02</p>
            <h2 className="text-xl font-extrabold text-[#111827]">Booking Amount &amp; Discounts</h2>
            <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[#5B6472] sm:text-base">
              <li>The booking amount securely reserves your seat in the chosen batch.</li>
              <li>
                <strong className="text-[#111827]">Exclusive Discounts:</strong> Booking your seat
                generally guarantees you a special discount on the total course fee. You can check
                course-specific discount details directly on our website or by speaking with our
                academic counselors.
              </li>
              <li>
                Because this booking is specifically made to lock in your discounted seat and
                prevents others from taking that spot, it is usually{" "}
                <strong className="text-[#111827]">non-refundable</strong>.
              </li>
              <li>The booking amount is directly adjusted toward your total course fees.</li>
              <li>
                Exceptions for refunds on booking amounts are only made if GyanHub completely
                cancels the batch.
              </li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-[#DCE3ED] pt-8">
            <p className="font-mono text-xs font-bold text-[#B44209]">03</p>
            <h2 className="text-xl font-extrabold text-[#111827]">Course Fees</h2>
            <p className="text-sm leading-relaxed text-[#5B6472] sm:text-base">
              We collect the remaining balance of your course fee according to the provided payment
              schedule. Typically, full confirmation and final payments occur after you attend our
              orientation session. This ensures you fully understand the course curriculum and
              expectations before committing the remaining balance. Once paid, the remaining course
              fee is generally non-refundable.
            </p>
          </section>

          <section className="space-y-3 border-t border-[#DCE3ED] pt-8">
            <p className="font-mono text-xs font-bold text-[#B44209]">04</p>
            <h2 className="text-xl font-extrabold text-[#111827]">Batch Transfer</h2>
            <p className="text-sm leading-relaxed text-[#5B6472] sm:text-base">
              If you cannot continue due to genuine personal, academic, or professional reasons, you
              may request a one-time transfer to the next available batch, subject to availability.
            </p>
            <div className="rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] p-4">
              <h3 className="text-sm font-bold text-[#111827]">Transfer conditions</h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-[#5B6472]">
                <li>Requests must be made during the active course period.</li>
                <li>Subject to seat availability in the upcoming batch.</li>
                <li>Limited to one transfer per enrollment.</li>
              </ul>
            </div>
          </section>

          <div className="flex items-start gap-3.5 rounded-xl border border-[#FDE68A] bg-[#FEF3C7] p-5 text-[#92400E]">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-bold">Important Notice on Eligibility</h3>
              <p className="mt-1 text-sm leading-relaxed">
                Refund and transfer requests are evaluated strictly on a case-by-case basis. To
                qualify for consideration, all requests must be submitted formally through our
                official support channels while your current batch is still active. Post-course
                requests will not be entertained.
              </p>
            </div>
          </div>

          <section className="space-y-2 border-t border-[#DCE3ED] pt-8">
            <p className="font-mono text-xs font-bold text-[#B44209]">05</p>
            <h2 className="text-xl font-extrabold text-[#111827]">Course Cancellation</h2>
            <p className="text-sm leading-relaxed text-[#5B6472] sm:text-base">
              In rare circumstances, GyanHub may need to cancel or postpone a scheduled batch. If
              GyanHub cancels a batch, the student has full autonomy to choose one of the following:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-sm font-medium text-[#111827] sm:text-base">
              <li>A full refund of all payments made, or</li>
              <li>A seamless transfer to another available batch.</li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-[#DCE3ED] pt-8">
            <p className="font-mono text-xs font-bold text-[#B44209]">06</p>
            <h2 className="text-xl font-extrabold text-[#111827]">Recorded Courses</h2>
            <p className="text-sm leading-relaxed text-[#5B6472] sm:text-base">
              Because recorded content becomes immediately accessible after purchase, payments for
              recorded courses are generally non-refundable unless required by applicable law or in
              cases of technical issues that permanently prevent access.
            </p>
          </section>

          <section className="space-y-3 border-t border-[#DCE3ED] pt-8">
            <p className="font-mono text-xs font-bold text-[#B44209]">07</p>
            <h2 className="text-xl font-extrabold text-[#111827]">Payment Methods</h2>
            <p className="text-sm leading-relaxed text-[#5B6472] sm:text-base">
              We support secure transactions through Nepal&apos;s verified payment channels:
            </p>
            <div className="flex flex-wrap gap-2">
              {["eSewa", "Khalti", "Fonepay", "Bank Transfer"].map((m) => (
                <span
                  key={m}
                  className="rounded-md border border-[#DCE3ED] bg-[#F7F9FC] px-3 py-1.5 text-xs font-semibold text-[#111827]"
                >
                  {m}
                </span>
              ))}
            </div>
          </section>

          <section className="space-y-2 border-t border-[#DCE3ED] pt-8">
            <p className="font-mono text-xs font-bold text-[#B44209]">08</p>
            <h2 className="text-xl font-extrabold text-[#111827]">Failed Transactions</h2>
            <p className="text-sm leading-relaxed text-[#5B6472] sm:text-base">
              If payment is deducted from your bank or wallet but enrollment is not confirmed on our
              platform, please contact our support team immediately with your transaction details.
              After verification, we will coordinate with the respective payment provider to resolve
              the issue as quickly as possible.
            </p>
          </section>

          <section className="space-y-2 border-t border-[#DCE3ED] pt-8">
            <p className="font-mono text-xs font-bold text-[#B44209]">09</p>
            <h2 className="text-xl font-extrabold text-[#111827]">Refund Processing</h2>
            <p className="text-sm leading-relaxed text-[#5B6472] sm:text-base">
              Approved refunds, where applicable, will be processed using the original payment
              method whenever possible. Processing time strictly depends on the specific payment
              provider or banking institution, generally taking a few business days once initiated
              by GyanHub.
            </p>
          </section>

          <section className="space-y-4 border-t border-[#DCE3ED] pt-8">
            <h2 className="text-xl font-extrabold text-[#111827]">Payment FAQs</h2>
            <div className="space-y-3">
              {[
                {
                  q: "Why are some payments non-refundable?",
                  a: "Some fees secure limited seats, administrative processing, or immediate access to digital learning resources. These costs are incurred as soon as your enrollment is confirmed, which is why certain payments cannot be refunded.",
                },
                {
                  q: "What if I cannot attend due to an emergency?",
                  a: "We understand that unexpected situations can arise. Depending on the circumstances and the course, you may request a transfer to another batch or discuss available options with our student support team.",
                },
                {
                  q: "Can someone else use my enrollment?",
                  a: "Course enrollments are generally non-transferable to another person unless explicitly approved by GyanHub before the course begins.",
                },
              ].map((item) => (
                <div key={item.q} className="rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] p-4">
                  <h3 className="text-sm font-bold text-[#111827]">{item.q}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-[#5B6472]">{item.a}</p>
                </div>
              ))}
            </div>
          </section>

          <p className="border-t border-[#DCE3ED] pt-6 text-xs text-[#5B6472]">
            <strong className="text-[#111827]">Policy Updates:</strong> This policy may be updated
            periodically to reflect changes in our services or legal obligations. The latest version
            will always be available on our website.
          </p>
        </article>

        {/* Support Footer Band */}
        <section className="mx-auto mt-8 max-w-4xl rounded-xl bg-[#12326B] p-6 text-white sm:p-8">
          <h2 className="text-xl font-extrabold">Questions about payments?</h2>
          <p className="mt-1 text-sm text-white/80">
            Contact our billing and admissions desk for clarification on fees, transfers, or
            receipts.
          </p>
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <a
              href="tel:+9779763695665"
              className="flex items-center gap-3 rounded-lg border border-white/15 bg-white/10 p-4 text-sm hover:bg-white/20"
            >
              <Phone className="h-5 w-5 shrink-0 text-[#F26B1D]" aria-hidden="true" />
              <div>
                <span className="block text-xs text-white/75">Phone</span>
                <span className="gh-num font-semibold text-white">9763695665</span>
              </div>
            </a>
            <a
              href="mailto:admin@gyanhub.com.np"
              className="flex items-center gap-3 rounded-lg border border-white/15 bg-white/10 p-4 text-sm hover:bg-white/20"
            >
              <Mail className="h-5 w-5 shrink-0 text-[#F26B1D]" aria-hidden="true" />
              <div className="min-w-0">
                <span className="block text-xs text-white/75">Email</span>
                <span className="block truncate font-semibold text-white">admin@gyanhub.com.np</span>
              </div>
            </a>
            <Link
              href="/company/contact"
              className="flex items-center gap-3 rounded-lg border border-white/15 bg-white/10 p-4 text-sm hover:bg-white/20"
            >
              <Clock className="h-5 w-5 shrink-0 text-[#F26B1D]" aria-hidden="true" />
              <div>
                <span className="block text-xs text-white/75">Office Hours</span>
                <span className="font-semibold text-white">Sun – Fri, 9 AM – 6 PM</span>
              </div>
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
