"use client";

import React, { useState, useEffect, useRef, use } from "react";
import { useRouter, useSearchParams } from "next/navigation";

// Types matching your PostgreSQL 'orders_v2' table schema
interface OrderData {
  id: string;
  order_type: string;
  order_name: string;
  locked_price: number;
  paid_amount: number;
  pending_amount: number;
  remaining_amount: number;
  status: string;
  created_at: string;
  full_name: string;
  email: string;
  whatsapp_number: string;
  bill_no: number;
}

// Helper to convert numbers to words (Indian/Nepali Numbering System)
function amountToWords(amount: number): string {
  if (amount === 0) return "Zero Rupees Only";
  const a = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const convert = (num: number): string => {
    if (num < 20) return a[num];
    if (num < 100) return b[Math.floor(num / 10)] + (num % 10 !== 0 ? " " + a[num % 10] : "");
    if (num < 1000) return a[Math.floor(num / 100)] + " Hundred" + (num % 100 !== 0 ? " " + convert(num % 100) : "");
    if (num < 10000) return convert(Math.floor(num / 1000)) + " Thousand" + (num % 1000 !== 0 ? " " + convert(num % 1000) : "");
    if (num < 100000) return convert(Math.floor(num / 1000)) + " Thousand" + (num % 1000 !== 0 ? " " + convert(num % 1000) : "");
    if (num < 10000000) return convert(Math.floor(num / 100000)) + " Lakh" + (num % 100000 !== 0 ? " " + convert(num % 100000) : "");
    return convert(Math.floor(num / 10000000)) + " Crore" + (num % 10000000 !== 0 ? " " + convert(num % 10000000) : "");
  };

  const wholePart = Math.floor(amount);
  const fractionPart = Math.round((amount - wholePart) * 100);

  let words = convert(wholePart).trim() + " Rupees";
  if (fractionPart > 0) {
    words += " and " + convert(fractionPart).trim() + " Paisa";
  }
  return words + " Only";
}

// Wrap params in a Promise
export default function SingleInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();

  // Unwrap the params Promise
  const resolvedParams = use(params);
  const orderId = resolvedParams.id;
  const query = useSearchParams();
  const admissions = query.get("source") === "admissions" && (query.has("desk") || query.has("booking"));
  const registrar = !admissions && (query.has("desk") || query.has("booking"));
  const staffView = registrar || admissions;
  const endpoint = staffView
    ? (admissions ? "/api/admissions/invoice?" : "/gh-command/invoice?") +
      new URLSearchParams({
        id: orderId,
        desk: query.get("desk") ?? "",
        booking: query.get("booking") ?? "",
      })
    : "/api/dashboard/order?id=" + encodeURIComponent(orderId);
  const [failure, setFailure] = useState("");

  const [order, setOrder] = useState<OrderData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isCopied, setIsCopied] = useState(false);

  // States for responsive mobile scaling
  const [scale, setScale] = useState(1);
  const [invoiceHeight, setInvoiceHeight] = useState(1131); // Default A4 ratio height for 800px width

  const invoiceRef = useRef<HTMLDivElement>(null);

  // Fetch the specific order based on the URL parameter
  useEffect(() => {
    const controller = new AbortController();
    setOrder(null);
    setFailure("");
    setIsLoading(true);
    async function fetchOrder() {
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        const body = await response.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          router.replace(
            admissions
              ? "/priya-mam"
              : registrar
                ? "/gh-command/login"
                : "/login?next=" + encodeURIComponent("/invoice/" + orderId)
          );
          return;
        }
        if (response.ok && body?.id === orderId.toLowerCase()) setOrder(body);
        else if (response.status === 404 && !staffView)
          setFailure(
            "Check your supplied invoice link and sign in with the booking account, or open it from the original checkout browser."
          );
        else setFailure(body?.error || "Invoice service unavailable. Please check the link and try again.");
      } catch {
        if (!controller.signal.aborted)
          setFailure("Unable to load this invoice right now. Check your connection and try again.");
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }
    void fetchOrder();
    return () => controller.abort();
  }, [admissions, endpoint, orderId, registrar, router, staffView]);

  // Handle responsive scaling for mobile devices
  useEffect(() => {
    const handleResize = () => {
      if (typeof window !== "undefined") {
        const screenWidth = window.innerWidth;
        if (screenWidth < 832) {
          setScale((screenWidth - 32) / 800);
        } else {
          setScale(1);
        }

        if (invoiceRef.current) {
          setInvoiceHeight(invoiceRef.current.offsetHeight);
        }
      }
    };

    handleResize();
    window.addEventListener("resize", handleResize);

    const timeoutId = setTimeout(handleResize, 300);

    return () => {
      window.removeEventListener("resize", handleResize);
      clearTimeout(timeoutId);
    };
  }, [order, isLoading]);

  const handleDownloadPDF = async () => {
    if (!invoiceRef.current || !order) return;

    try {
      setIsDownloading(true);

      const htmlToImage = await import("html-to-image");
      const { jsPDF } = await import("jspdf");

      const element = invoiceRef.current;

      await new Promise((r) => setTimeout(r, 100));

      const dataUrl = await htmlToImage.toJpeg(element, {
        // A failed remote image must not prevent a financial record being saved.
        filter: (node) => !(node instanceof HTMLImageElement && node.complete && !node.naturalWidth),
        imagePlaceholder: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
        quality: 0.9,
        pixelRatio: 2,
        backgroundColor: "#ffffff",
      });

      const pdf = new jsPDF({ format: "a4", orientation: "portrait", unit: "mm" });
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = Math.min(
        pdf.internal.pageSize.getHeight(),
        (element.offsetHeight * pdfWidth) / element.offsetWidth
      );

      pdf.addImage(dataUrl, "JPEG", 0, 0, pdfWidth, pdfHeight, undefined, "FAST");

      const firstName = order.full_name?.trim().split(" ")[0] || "Client";
      const pdfFilename = `${firstName}_Invoice_GyanHub.pdf`;

      pdf.save(pdfFilename);
    } catch (error) {
      console.error("Error generating PDF:", error);
      alert("Failed to generate PDF. Please try again.");
    } finally {
      setIsDownloading(false);
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2500);
  };

  const handlePayRemaining = () => {
    if (!order) return;

    const params = new URLSearchParams({
      order_id: order.id,
      price: order.remaining_amount.toString(),
      name: order.full_name || "",
      email: order.email || "",
      phone: order.whatsapp_number || "",
      course_name: order.order_name || "",
      order_type: order.order_type || "",
    });

    router.push(`/order?${params.toString()}`);
  };

  // Format currency
  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat("en-NP", {
      style: "currency",
      currency: "NPR",
    }).format(amount || 0);

  // ==========================================
  // LOADING / NOT FOUND STATES
  // ==========================================
  if (isLoading) {
    return (
      <div className="fixed inset-0 z-[9999] bg-[#F7F9FC] flex items-center justify-center p-4 font-sans print:hidden">
        <div role="status" aria-live="polite" className="text-[#12326B] font-semibold flex items-center gap-2.5 text-sm">
          <svg
            className="animate-spin h-5 w-5 text-[#F26B1D]"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            ></path>
          </svg>
          <span>Loading invoice record…</span>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="fixed inset-0 z-[9999] bg-[#F7F9FC] overflow-y-auto flex flex-col items-center justify-center font-sans p-4 print:hidden">
        <section
          role="alert"
          className="bg-white p-6 sm:p-8 rounded-xl shadow-sm border border-[#DCE3ED] text-center max-w-md w-full space-y-4"
        >
          <div className="text-[#B44209] flex justify-center">
            <svg className="w-11 h-11" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              ></path>
            </svg>
          </div>
          <h1 className="text-xl font-bold text-[#111827]">Invoice unavailable</h1>
          <p className="text-[#374151] text-sm leading-relaxed max-w-[48ch] mx-auto">
            {failure || "We could not retrieve this GyanHub invoice. Check the supplied link and try again."}
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => (admissions ? router.push("/priya-mam") : registrar ? router.push("/gh-command/bookings") : router.back())}
              className="w-full min-h-[48px] bg-[#12326B] hover:bg-[#0C2350] text-white px-5 py-3 rounded-lg transition-colors font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
            >
              Go back
            </button>
          </div>
        </section>
      </div>
    );
  }

  // ==========================================
  // INVOICE LOGIC
  // ==========================================
  const isDue = order.remaining_amount > 0;
  const canPay = !staffView && isDue && !order.pending_amount;
  const amountToConvert = isDue ? order.remaining_amount : order.locked_price;
  const amountWordsLabel = isDue ? "Due Amount (in words):" : "Total Amount (in words):";
  const isCourseOrRecording = order.order_type === "Online Course" || order.order_type === "recording";

  const paymentStatusLabel =
    order.status === "rejected"
      ? "Rejected"
      : order.pending_amount > 0
        ? "Pending review"
        : !isDue
          ? order.locked_price === 0
            ? "No fee"
            : "Paid in full"
          : order.paid_amount > 0
            ? "Partially paid"
            : "Unpaid";

  const paymentStatusTone =
    order.status === "rejected"
      ? "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]"
      : order.pending_amount > 0
        ? "bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA]"
        : !isDue
          ? "bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]"
          : "bg-[#EEF4FD] text-[#12326B] border-[#BFDBFE]";

  const formattedDate = new Date(order.created_at).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  return (
    <div className="fixed inset-0 z-[9999] overflow-y-auto overflow-x-hidden bg-[#F7F9FC] font-sans text-[#111827] print:relative print:inset-auto print:overflow-visible print:bg-white print:z-auto print:h-auto flex flex-col items-center">
      {/* ==========================================
          PRIVATE LINK ACCESS BANNER (Print Hidden, static readable)
          ========================================== */}
      {canPay && (
        <div className="w-full bg-[#FFF7ED] border-b border-[#FED7AA] text-[#9A3412] text-sm py-2.5 px-4 print:hidden z-50 sticky top-0">
          <div className="max-w-[800px] mx-auto flex flex-wrap items-center justify-between gap-3">
            <p className="font-medium leading-snug">
              Private invoice link · Sign in with the booking account or open from your original checkout session.
            </p>
            <button
              type="button"
              onClick={handleCopyLink}
              className="min-h-[44px] flex-shrink-0 bg-[#B44209] hover:bg-[#9A3412] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
            >
              <span role="status" aria-live="polite">
                {isCopied ? "Invoice link copied" : "Copy link"}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* PRESERVED PRINT GEOMETRY */}
      <style>{`
        @media print {
          @page { size: A4; margin: 0; }
          body * { visibility: hidden; }
          #invoice-paper, #invoice-paper * { visibility: visible; }
          body, body *:has(#invoice-paper) { position: static !important; transform: none !important; margin: 0 !important; padding: 0 !important; height: auto !important; overflow: visible !important; }
          body *:not(:has(#invoice-paper)):not(#invoice-paper):not(#invoice-paper *) { display: none !important; }
          #invoice-paper { position: absolute; top: 0; left: 0; width: 800px; min-height: 1131px; zoom: var(--paper-zoom); print-color-adjust: exact; }
        }
      `}</style>

      {/* SCREEN ACTION TOOLBAR (Print Hidden, 44px+ targets) */}
      <div className="w-full max-w-[800px] mt-5 mb-4 flex flex-wrap justify-between items-center gap-3 print:hidden px-4 md:px-0">
        <button
          type="button"
          onClick={() =>
            admissions
              ? router.push("/priya-mam")
              : registrar
                ? router.push("/gh-command/bookings")
                : router.back()
          }
          className="min-h-[44px] bg-white border border-[#DCE3ED] text-[#12326B] hover:bg-[#EEF4FD] font-semibold inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path>
          </svg>
          <span>Go back</span>
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          {canPay && (
            <button
              type="button"
              onClick={handlePayRemaining}
              className="min-h-[44px] bg-[#166534] hover:bg-[#14532D] text-white px-5 py-2.5 rounded-lg transition-colors inline-flex justify-center items-center gap-2 font-semibold text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
            >
              <span>Pay remaining: {formatCurrency(order.remaining_amount)}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#EEF4FD] px-4 py-2.5 font-semibold text-sm text-[#12326B] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
          >
            Print
          </button>

          <button
            type="button"
            onClick={handleDownloadPDF}
            disabled={isDownloading}
            className="min-h-[44px] bg-[#12326B] hover:bg-[#0C2350] disabled:bg-[#475569] text-white px-5 py-2.5 rounded-lg transition-colors inline-flex justify-center items-center gap-2 font-semibold text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
          >
            <span>{isDownloading ? "Generating PDF…" : "Download PDF"}</span>
          </button>
        </div>
      </div>

      {/* ACCESSIBLE SCREEN SUMMARY CARD (Print Hidden — readable 16px+ type independent of A4 scaling) */}
      <section
        aria-labelledby="invoice-screen-heading"
        className="w-full max-w-[800px] mb-6 px-4 md:px-0 print:hidden"
      >
        <div className="bg-white border border-[#DCE3ED] rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#EEF2F7]">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6472]">
                Gyan Hub Pvt. Ltd. · Official invoice
              </p>
              <h1 id="invoice-screen-heading" className="text-2xl font-bold text-[#111827] mt-0.5 break-words">
                Invoice GH-{order.bill_no}
              </h1>
              <p className="text-xs text-[#5B6472] mt-1 font-mono select-all break-all">
                Ref: {order.id} · Issued {formattedDate}
              </p>
            </div>
            <span className={`inline-flex items-center px-3 py-1 rounded-md border text-xs font-bold shrink-0 ${paymentStatusTone}`}>
              {paymentStatusLabel}
            </span>
          </div>

          {/* Stacked Issuer + Bill To */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="rounded-lg bg-[#F7F9FC] border border-[#EEF2F7] p-3.5 space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-[#5B6472]">Issuer</p>
              <p className="font-semibold text-[#111827]">Gyan Hub Pvt. Ltd.</p>
              <p className="text-xs text-[#5B6472]">PAN: 622327826 · New Baneshwor, Kathmandu</p>
              <p className="text-xs text-[#5B6472]">Email: admin@gyanhub.com.np · Phone: +977-9763695665</p>
            </div>
            <div className="rounded-lg bg-[#F7F9FC] border border-[#EEF2F7] p-3.5 space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-[#5B6472]">Bill to</p>
              <p className="font-semibold text-[#111827] break-words">{order.full_name || "N/A"}</p>
              <p className="text-xs text-[#374151] break-all">{order.email || "N/A"}</p>
              <p className="text-xs text-[#374151] gh-num">{order.whatsapp_number || "N/A"}</p>
            </div>
          </div>

          {/* Item & Totals at readable 16px+ */}
          <div className="rounded-lg border border-[#DCE3ED] divide-y divide-[#EEF2F7]">
            <div className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="min-w-0">
                <p className="text-base font-semibold text-[#111827] break-words">{order.order_name}</p>
                <p className="text-xs text-[#5B6472] capitalize mt-0.5">{order.order_type}</p>
              </div>
              <p className="text-base font-bold text-[#12326B] gh-num shrink-0 sm:text-right">
                {formatCurrency(order.locked_price)}
              </p>
            </div>
            <div className="p-4 bg-[#F7F9FC] grid grid-cols-1 sm:grid-cols-3 gap-3 text-base">
              <div>
                <span className="block text-xs text-[#5B6472]">Total fee</span>
                <strong className="font-bold text-[#111827] gh-num">{formatCurrency(order.locked_price)}</strong>
              </div>
              <div>
                <span className="block text-xs text-[#5B6472]">Verified paid</span>
                <strong className="font-bold text-[#166534] gh-num">{formatCurrency(order.paid_amount)}</strong>
              </div>
              <div>
                <span className="block text-xs text-[#5B6472]">Balance due</span>
                <strong className="font-bold text-[#12326B] gh-num">{formatCurrency(order.remaining_amount)}</strong>
              </div>
            </div>
          </div>

          {order.pending_amount > 0 && (
            <p className="text-sm font-medium text-[#9A3412] bg-[#FFF7ED] border border-[#FED7AA] rounded-lg px-4 py-3">
              Pending review: <strong className="gh-num">{formatCurrency(order.pending_amount)}</strong> is awaiting verification and remains included in the balance above. Additional online payment is disabled until review finishes.
            </p>
          )}
          {staffView && isDue && (
            <p className="text-xs text-[#5B6472]">
              Staff preview mode · Online payment action is only available from the student&apos;s own link.
            </p>
          )}
        </div>
      </section>

      {/* ==========================================
          INVOICE VIEWER WRAPPER (Original A4 Printable Sheet)
          ========================================== */}
      <div className="w-full flex flex-col items-center pb-12 print:pb-0 px-4 md:px-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6472] mb-2 print:hidden">
          Printable A4 document preview
        </p>

        {/* Dynamic exact sizing container */}
        <div
          className="transition-all duration-200"
          style={{
            width: `${800 * scale}px`,
            height: `${invoiceHeight * scale}px`,
            position: "relative",
          }}
        >
          {/* Scaled Layer strictly bounded top-left */}
          <div
            className="absolute top-0 left-0 origin-top-left"
            style={{ transform: `scale(${scale})` }}
          >
            {/* Responsive Document Container (Forced Desktop A4 Dimension) */}
            <div className="border border-[#DCE3ED] shadow-xl print:border-none print:shadow-none">
            <div
              id="invoice-paper"
              style={{ "--paper-zoom": Math.min(0.98, 1110 / invoiceHeight) } as React.CSSProperties}
              ref={invoiceRef}
              className="w-[800px] min-w-[800px] max-w-[800px] min-h-[1131px] bg-white relative overflow-hidden print:w-full print:h-auto print:min-w-0 z-0 mx-auto"
            >
              {/* Subtle Top Accent Bar */}
              <div className="absolute top-0 left-0 w-full h-[6px] bg-gradient-to-r from-[#0A2A66] via-[#3d5a99] to-[#F26522] z-10"></div>

              {/* Faint Center Watermark */}
              <div className="absolute inset-0 flex items-center justify-center opacity-[0.03] pointer-events-none -z-10">
                <img
                  src="https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/LOGO_BG_REMOVED.png"
                  alt=""
                  className="w-2/3 grayscale"
                  crossOrigin="anonymous"
                />
              </div>

              <div className="px-12 py-14 relative z-10">
                {/* HEADER SECTION */}
                <header className="flex flex-row justify-between items-center gap-6 border-b border-gray-100 pb-8">
                  <div className="flex items-center gap-6">
                    <img
                      src="https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/LOGO_BG_REMOVED.png"
                      alt="Gyan Hub Logo"
                      className="h-20 object-contain"
                      crossOrigin="anonymous"
                    />
                    <div className="w-px h-16 bg-gray-200"></div>
                    <div>
                      <p className="text-2xl font-semibold text-[#0A2A66] tracking-tight">
                        Gyan Hub Pvt. Ltd.
                      </p>
                      <p className="text-xs text-gray-500 font-medium uppercase tracking-widest mt-1">
                        Learn Today | Lead Tomorrow
                      </p>
                      <p className="text-[11px] text-[#B44209] font-medium lowercase tracking-wide mt-0.5">
                        www.gyanhub.com.np
                      </p>
                    </div>
                  </div>

                  <div className="text-right w-auto mt-0">
                    <h2 className="text-4xl font-light text-[#0A2A66] mb-3 tracking-widest uppercase">
                      Invoice
                    </h2>
                    <div className="text-sm flex flex-col gap-1">
                      <p className="text-gray-500">
                        <span className="font-semibold text-gray-700 w-20 inline-block text-right mr-2">Bill No:</span>
                        <span className="font-bold text-[#8B0000]">GH - {order.bill_no}</span>
                      </p>
                      <p className="text-gray-500">
                        <span className="font-semibold text-gray-700 w-20 inline-block text-right mr-2">Date:</span>
                        {formattedDate}
                      </p>
                    </div>
                  </div>
                </header>

                {/* PARTIES SECTION */}
                <div className="flex flex-row justify-between gap-8 mt-12 mb-12 relative">
                  {order.status === "verified" && !isDue && isCourseOrRecording && (
                    <div className="absolute top-[35%] left-1/2 transform -translate-x-1/2 -translate-y-1/2 flex justify-center pointer-events-none z-0 opacity-85">
                      <img
                        src="https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/syllabi/STAMP.png"
                        alt="Company Stamp"
                        className="w-[120px] h-[120px] object-contain -rotate-12 mix-blend-multiply"
                        crossOrigin="anonymous"
                      />
                    </div>
                  )}

                  <div className="space-y-1 text-sm text-gray-600 z-10 w-1/2">
                    <h3 className="text-sm font-extrabold text-[#B44209] uppercase tracking-widest mb-3">Company Details</h3>
                    <p className="font-bold text-[#0A2A66] text-base">
                      PAN No: <span className="font-medium text-gray-700">622327826</span>
                    </p>
                    <p className="pt-2 font-medium text-gray-700">New Baneshwor, Kathmandu</p>
                    <p className="font-medium text-gray-700">Bagmati, Nepal</p>
                    <p className="pt-2 text-gray-600 font-medium">
                      Email: admin@gyanhub.com.np | Phone: +977-9763695665
                    </p>
                  </div>

                  <div className="space-y-1 text-right z-10 w-1/2 mt-0 pt-0 border-none">
                    <h3 className="text-sm font-extrabold text-[#B44209] uppercase tracking-widest mb-3">Bill To</h3>
                    <p className="text-xl font-bold text-[#0A2A66] break-words">{order.full_name || "N/A"}</p>
                    <p className="text-sm font-medium text-gray-700 break-all">{order.email || "N/A"}</p>
                    <p className="text-sm font-medium text-gray-700 tabular-nums">{order.whatsapp_number || "N/A"}</p>
                  </div>
                </div>

                {/* ITEMS TABLE */}
                <div className="mt-8 relative z-10 overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b-2 border-black">
                        <th className="py-3 px-2 font-bold text-black uppercase text-[11px] tracking-wider w-7/12">Description</th>
                        <th className="py-3 pl-6 pr-2 font-bold text-black uppercase text-[11px] tracking-wider text-left">Type</th>
                        <th className="py-3 pl-2 pr-6 font-bold text-black uppercase text-[11px] tracking-wider text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-gray-100">
                        <td className="py-5 px-2 text-gray-800 font-medium text-sm">{order.order_name}</td>
                        <td className="py-5 pl-6 pr-2 text-left text-gray-500 text-sm capitalize whitespace-nowrap">{order.order_type}</td>
                        <td className="py-5 pl-2 pr-6 text-right font-medium text-[#0A2A66] text-sm tabular-nums">
                          {formatCurrency(order.locked_price)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* CALCULATION SECTION */}
                <div className="flex flex-row mt-8 gap-4">
                  <div className="w-7/12 text-left flex flex-col justify-start pt-2 pr-6">
                    <div className="mb-5 bg-gray-50 p-4 rounded border border-gray-100">
                      <p className="text-xs text-gray-500 uppercase tracking-wider mb-1 font-semibold">{amountWordsLabel}</p>
                      <p className="text-sm font-bold text-[#0A2A66] capitalize">{amountToWords(amountToConvert)}</p>
                    </div>

                    <p className="text-xs text-gray-500 font-light max-w-sm leading-relaxed m-0 p-0 block">
                      <span className="font-semibold text-gray-700 block mb-1">
                        Thank you for choosing GyanHub as your educational partner.
                      </span>
                      This is a system-generated invoice. If you notice any discrepancies, please inform us within 48 hours of receipt. Claims made after this period may not be considered.
                    </p>
                  </div>

                  <div className="w-5/12">
                    <div className="bg-gray-50/50 p-6 rounded-lg border border-gray-50">
                      <div className="flex justify-between py-2 text-base">
                        <span className="font-bold text-black">Total</span>
                        <span className="font-bold text-black tabular-nums">{formatCurrency(order.locked_price)}</span>
                      </div>
                      <div className="flex justify-between py-2 text-sm border-b border-gray-200">
                        <span className="text-gray-500">Verified paid</span>
                        <span className="font-medium text-green-700 tabular-nums">-{formatCurrency(order.paid_amount)}</span>
                      </div>
                      {order.pending_amount > 0 && (
                        <p className="text-xs text-amber-800 pt-2 tabular-nums">
                          Pending review {formatCurrency(order.pending_amount)} · included in balance
                        </p>
                      )}
                      <div className="flex justify-between items-center pt-3 mt-2">
                        <span className="text-sm font-semibold text-[#0A2A66]">Balance Due</span>
                        <span className="text-lg font-bold text-red-700 tracking-tight tabular-nums">
                          {formatCurrency(order.remaining_amount)}
                        </span>
                      </div>
                    </div>

                    <p className="mt-4 text-sm font-semibold text-[#0A2A66]">
                      Payment status · {paymentStatusLabel}
                    </p>
                  </div>
                </div>

                {/* FOOTER & SIGNATURE SECTION */}
                <div className="mt-14 pt-6 border-t border-gray-200 flex flex-row items-end gap-8 pb-0 break-inside-avoid">
                  <div className="w-8/12 text-left">
                    <h4 className="text-xs font-bold text-[#0A2A66] uppercase tracking-wider mb-3">
                      Terms & Conditions
                    </h4>
                    <ul className="text-[11px] text-gray-600 max-w-lg leading-snug list-disc pl-3.5 space-y-1 m-0">
                      <li>All payments made are non-refundable.</li>
                      <li>The amount stated in this invoice must be paid in full within the specified deadline.</li>
                      <li>Any discrepancies in this invoice must be reported within 48 hours of receipt.</li>
                      <li>Once payment is completed, the amount cannot be modified, transferred, or adjusted.</li>
                      <li>Late payments may be subject to applicable charges or penalties.</li>
                      <li>This is a digitally generated invoice and is valid without a physical signature or stamp.</li>
                      <li>This transaction shall be governed and interpreted in accordance with the laws of Nepal.</li>
                      <li>All transaction details and personal information will be kept strictly confidential.</li>
                    </ul>
                  </div>

                  <div className="w-4/12 text-center flex flex-col items-center">
                    <div className="relative h-20 flex justify-center items-end">
                      {order.status === "verified" && !isDue && isCourseOrRecording && (
                        <img
                          src="https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/syllabi/DIRECTOR_SIGN-removebg-preview%20(1).png"
                          alt="Director Signature"
                          className="h-20 object-contain mix-blend-multiply z-10"
                          crossOrigin="anonymous"
                        />
                      )}
                      {order.status === "verified" && !isDue && !isCourseOrRecording && (
                        <img
                          src="https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/syllabi/STAMP.png"
                          alt="Authorized Seal"
                          className="h-[90px] w-[90px] object-contain mix-blend-multiply z-10 -rotate-12 mb-1"
                          crossOrigin="anonymous"
                        />
                      )}
                    </div>
                    <div className="w-full h-[1px] bg-gray-300 mt-2 mb-1"></div>
                    <p className="text-xs font-semibold text-[#0A2A66]">
                      {isCourseOrRecording ? "Authorized Signatory" : "Authorized Seal"}
                    </p>
                    <p className="text-[10px] text-gray-500">Gyan Hub Pvt. Ltd.</p>
                  </div>
                </div>
              </div>

              {/* BOTTOM NETWORK/WAVE BRANDING PATTERN */}
              <div className="absolute bottom-0 left-0 w-full h-32 -z-10 overflow-hidden opacity-10">
                <svg viewBox="0 0 1000 200" preserveAspectRatio="none" className="w-full h-full text-[#0A2A66] fill-current">
                  <path d="M0,150 C200,100 300,200 500,150 C700,100 800,180 1000,100 L1000,200 L0,200 Z" opacity="0.3"></path>
                  <path d="M0,180 C250,130 400,220 700,160 C850,130 950,190 1000,170 L1000,200 L0,200 Z" opacity="0.5"></path>
                  <circle cx="200" cy="125" r="4" fill="#F26522" opacity="0.8"></circle>
                  <line x1="200" y1="125" x2="350" y2="160" stroke="#0A2A66" strokeWidth="1" opacity="0.5"></line>
                  <circle cx="350" cy="160" r="3"></circle>
                  <line x1="350" y1="160" x2="500" y2="150" stroke="#0A2A66" strokeWidth="1" opacity="0.5"></line>
                  <circle cx="500" cy="150" r="5" fill="#F26522" opacity="0.8"></circle>
                  <line x1="500" y1="150" x2="700" y2="130" stroke="#0A2A66" strokeWidth="1" opacity="0.5"></line>
                  <circle cx="700" cy="130" r="3"></circle>
                </svg>
              </div>

              <div className="absolute bottom-4 w-full text-center text-[9px] text-gray-400 font-medium tracking-widest">
                REG NO: 363467/81/82 &nbsp; | &nbsp; PAN NO: 622327826
              </div>
            </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
