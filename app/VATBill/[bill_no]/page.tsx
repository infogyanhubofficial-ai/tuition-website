"use client";

import React, { useState, useEffect, useRef, use } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@supabase/supabase-js";

// Initialize Supabase client
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

// This page is a public, no-login invoice link. Every Supabase client in
// this app shares one localStorage session key by default, so without this,
// a staff/admin session logged in elsewhere in the same browser silently
// makes this page's requests run as `authenticated` instead of `anon` —
// and since RLS here only grants `anon`, that reads back as "0 rows" with
// no error explaining why. Disabling session persistence keeps this client
// on the anon key no matter what else is logged in on the same site.
const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

// ==========================================
// ASSETS
// ==========================================
const LOGO_URL =
  "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/LOGO_BG_REMOVED.png";

const STAMP_URL =
  "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/SEAL_FINAL-removebg-preview.png";

const SIGNATURE_URL =
  "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/syllabi/DIRECTOR_SIGN-removebg-preview%20(1).png";

// FonePay merchant QR — used inside the payment modal only (FIX 1)
const PAYMENT_QR_URL =
  "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/FonePAY_MERCHANT_QR.jpeg";

// FIX 8 — clickable office address
const COMPANY = {
  name: "Gyan Hub Pvt. Ltd.",
  address: "New Baneshwor, Kathmandu, Nepal",
  mapUrl: "https://maps.app.goo.gl/SoxepYSubN44udGH7",
  phoneDisplay: "+977-9763695665",
  phoneIntl: "9779763695665", // used for the wa.me deep link
  email: "admin@gyanhub.com.np",
  website: "www.gyanhub.com.np",
  websiteUrl: "https://www.gyanhub.com.np",
  vatNo: "622327826",
  regNo: "363467/81/82",
};

// FIX 5 — shown in the issued-at strip at the very bottom of the sheet
const VERIFIED_BY = "Nischal (admin)";

const BANK_DETAILS = {
  bank: "Global IME Bank",
  accountName: "Gyan Hub Pvt. Ltd.",
  accountNo: "25501010001786",
  branch: "Gatthaghar",
};

// FIX 6 — "vat_bill_receipts" is a FOLDER inside the `others` bucket, not a
// bucket of its own, which is why every upload came back "Bucket not found".
// The bucket is `others`; the folder is prefixed onto the object path.
const RECEIPT_BUCKET = "others";
const RECEIPT_FOLDER = "vat_bill_receipts";

const MAX_UPLOAD_MB = 10; // accepted from the user, before compression
const COMPRESS_MAX_DIMENSION = 1600;
const COMPRESS_TARGET_BYTES = 400 * 1024;

// Optional: a Facebook App ID opens a true Messenger send-dialog on desktop.
const FB_APP_ID = "";

// ==========================================
// FIX 11 — A4 GEOMETRY
// A4 is 210 × 297 mm. At 800px wide the matching height is
// 800 × (297 / 210) = 1131.43px, so the sheet is locked to that ratio
// and the PDF fills exactly one page with no letterboxing.
// ==========================================
const A4_WIDTH_PX = 800;
const A4_HEIGHT_PX = Math.round((A4_WIDTH_PX * 297) / 210); // 1131

// ==========================================
// TYPES — vat_bills (matches the table definition)
// ==========================================
interface VatBillData {
  id: number;
  date: string;
  customer_name: string;
  customer_email?: string;
  reference?: string; // FIX 5 — this is the contact/reference person
  customer_pan_vat?: string;
  customer_contact?: number | string | null; // FIX 5 — customer's phone
  description: string;
  type: string;
  unit_price: number;
  discount_percent: number;
  payment_screenshot_url?: string;
  payment_status: "paid" | "unpaid" | "cancelled";
  created_at: string;
  updated_at: string;
  cancelled_at?: string;
  quantity: number;
  taxable_amount: number;
  grand_total: number;
  unverified_payment_amount: number;
  verified_paid_amount: number;
  bill_no: string;
  // FIX 14 — free-text note kept on the bill. Nullable in the table, so it is
  // only rendered when it actually carries something.
  remarks?: string | null;
}

// ==========================================
// DEVANAGARI DIGITS
// ==========================================
function toDevanagariDigits(input: string | number): string {
  const map: Record<string, string> = {
    "0": "०", "1": "१", "2": "२", "3": "३", "4": "४",
    "5": "५", "6": "६", "7": "७", "8": "८", "9": "९",
  };
  return String(input).split("").map((ch) => map[ch] ?? ch).join("");
}

// ==========================================
// AD → BS CONVERTER (self-contained, no npm package)
// Reference: 1943-04-14 AD = 2000-01-01 BS. Covers BS 2000–2090.
// ==========================================
const BS_START_YEAR = 2000;
const AD_REFERENCE_UTC = Date.UTC(1943, 3, 14);

const BS_CALENDAR: number[][] = [
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], // 2000
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2005
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30], // 2010
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], // 2015
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], // 2020
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2025
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 32, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], // 2030
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [30, 32, 31, 32, 31, 31, 29, 30, 30, 29, 29, 31], // 2035
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2040
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30], // 2045
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], // 2050
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2055
  [31, 31, 32, 31, 32, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 32, 30, 30, 29, 30, 29, 30, 30], // 2060
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  [31, 32, 31, 32, 31, 31, 29, 30, 29, 30, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31], // 2065
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30], // 2070
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2075
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], // 2080
  [31, 31, 32, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
  [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
  [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30], // 2085
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30],
  [30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 2090
];

const BS_MONTHS_NP = [
  "बैशाख", "जेठ", "असार", "साउन", "भदौ", "असोज",
  "कार्तिक", "मंसिर", "पुष", "माघ", "फागुन", "चैत",
];

function adToBs(date: Date): { year: number; month: number; day: number } | null {
  if (!date || isNaN(date.getTime())) return null;

  const target = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  let dayDiff = Math.floor((target - AD_REFERENCE_UTC) / 86400000);
  if (dayDiff < 0) return null;

  for (let i = 0; i < BS_CALENDAR.length; i++) {
    for (let m = 0; m < 12; m++) {
      const daysInMonth = BS_CALENDAR[i][m];
      if (dayDiff < daysInMonth) {
        return { year: BS_START_YEAR + i, month: m + 1, day: dayDiff + 1 };
      }
      dayDiff -= daysInMonth;
    }
  }
  return null;
}

function formatBsDateNp(isoDate: string): string {
  const bs = adToBs(new Date(isoDate));
  if (!bs) return "—";
  return `${toDevanagariDigits(bs.day)} ${BS_MONTHS_NP[bs.month - 1]} ${toDevanagariDigits(bs.year)}`;
}

// ==========================================
// AMOUNT IN WORDS — ENGLISH
// ==========================================
function amountToWordsEn(amount: number): string {
  if (!amount) return "Zero Rupees Only";
  const a = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const convert = (num: number): string => {
    if (num < 20) return a[num];
    if (num < 100) return b[Math.floor(num / 10)] + (num % 10 !== 0 ? "-" + a[num % 10] : "");
    if (num < 1000) return a[Math.floor(num / 100)] + " Hundred" + (num % 100 !== 0 ? " " + convert(num % 100) : "");
    if (num < 100000) return convert(Math.floor(num / 1000)) + " Thousand" + (num % 1000 !== 0 ? " " + convert(num % 1000) : "");
    if (num < 10000000) return convert(Math.floor(num / 100000)) + " Lakh" + (num % 100000 !== 0 ? " " + convert(num % 100000) : "");
    return convert(Math.floor(num / 10000000)) + " Crore" + (num % 10000000 !== 0 ? " " + convert(num % 10000000) : "");
  };

  const wholePart = Math.floor(amount);
  const fractionPart = Math.round((amount - wholePart) * 100);

  let words = convert(wholePart).trim() + " Rupees";
  if (fractionPart > 0) words += " and " + convert(fractionPart).trim() + " Paisa";
  return words + " Only";
}

// ==========================================
// AMOUNT IN WORDS — NEPALI
// ==========================================
function amountToWordsNp(amount: number): string {
  const ones = [
    "", "एक", "दुई", "तीन", "चार", "पाँच", "छ", "सात", "आठ", "नौ", "दश",
    "एघार", "बाह्र", "तेह्र", "चौध", "पन्ध्र", "सोह्र", "सत्र", "अठार", "उन्नाइस",
  ];
  const tens = ["", "", "बीस", "तीस", "चालीस", "पचास", "साठी", "सत्तरी", "असी", "नब्बे"];

  const convert = (num: number): string => {
    if (num === 0) return "";
    if (num < 20) return ones[num];
    if (num < 100) return (tens[Math.floor(num / 10)] + (num % 10 !== 0 ? " " + ones[num % 10] : "")).trim();
    if (num < 1000) return (ones[Math.floor(num / 100)] + " सय" + (num % 100 !== 0 ? " " + convert(num % 100) : "")).trim();
    if (num < 100000) return (convert(Math.floor(num / 1000)) + " हजार" + (num % 1000 !== 0 ? " " + convert(num % 1000) : "")).trim();
    if (num < 10000000) return (convert(Math.floor(num / 100000)) + " लाख" + (num % 100000 !== 0 ? " " + convert(num % 100000) : "")).trim();
    return (convert(Math.floor(num / 10000000)) + " करोड" + (num % 10000000 !== 0 ? " " + convert(num % 10000000) : "")).trim();
  };

  if (!amount) return "शून्य रुपैयाँ मात्र";

  const wholePart = Math.floor(amount);
  const fractionPart = Math.round((amount - wholePart) * 100);

  let words = convert(wholePart).trim() + " रुपैयाँ";
  if (fractionPart > 0) words += " " + convert(fractionPart).trim() + " पैसा";
  return words + " मात्र";
}

// ==========================================
// DESCRIPTION FORMATTING
// ==========================================
function formatDescription(name: string): { title: string; subtitle: string | null } {
  if (!name) return { title: "", subtitle: null };
  const colonIndex = name.indexOf(":");
  if (colonIndex === -1) return { title: name.trim(), subtitle: null };

  const title = name.slice(0, colonIndex).trim();
  const rest = name.slice(colonIndex + 1).trim();
  if (!rest) return { title, subtitle: null };

  const parts = rest.split(",").map((p) => p.trim()).filter(Boolean);
  return { title, subtitle: parts.join(" • ") };
}

// ==========================================
// FIX 5 — CUSTOMER CONTACT HELPERS
// customer_contact is a numeric column, so it arrives as a number or a
// numeric string. Render it as plain digits, and build a tel: link from it.
// ==========================================
function formatContact(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const digits = String(value).replace(/\D/g, "");
  return digits || "";
}

// ==========================================
// PAYMENT STATUS
// ==========================================
type PaymentStatus = "PAID" | "PARTIALLY PAID" | "DUE" | "CANCELLED";

function getPaymentStatus(bill: VatBillData): PaymentStatus {
  if (bill.payment_status === "cancelled") return "CANCELLED";
  const paid = bill.verified_paid_amount || 0;
  if (bill.grand_total > 0 && paid >= bill.grand_total) return "PAID";
  if (paid > 0) return "PARTIALLY PAID";
  return "DUE";
}

function PaymentBadge({ status }: { status: PaymentStatus }) {
  const styles: Record<PaymentStatus, string> = {
    PAID: "bg-emerald-50 text-emerald-700 border-emerald-200",
    "PARTIALLY PAID": "bg-amber-50 text-amber-700 border-amber-200",
    DUE: "bg-red-50 text-red-700 border-red-200",
    CANCELLED: "bg-gray-100 text-gray-600 border-gray-300",
  };
  const dot: Record<PaymentStatus, string> = {
    PAID: "🟢",
    "PARTIALLY PAID": "🟠",
    DUE: "🔴",
    CANCELLED: "⚫",
  };
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${styles[status]}`}>
      <span className="text-[8px]">{dot[status]}</span>
      {status}
    </span>
  );
}

// ==========================================
// FIX 3 — LINK STYLING INSIDE THE SHEET
// Links now read as links: brand colour, dotted underline, a small
// external-link caret, and a hover state. `data-pdf-link` is what the PDF
// exporter reads to place real clickable annotations (FIX 9).
// ==========================================
function SheetLink({
  href,
  children,
  className = "",
  newTab = true,
  showIcon = true,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
  newTab?: boolean;
  showIcon?: boolean;
}) {
  return (
    <a
      href={href}
      data-pdf-link={href}
      {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={`text-blue-600 italic font-semibold underline decoration-blue-600/60 underline-offset-2 hover:text-blue-800 hover:decoration-blue-800 transition-colors cursor-pointer ${className}`}
    >
      {children}
      {showIcon && (
        <svg
          className="inline-block w-[9px] h-[9px] ml-0.5 -translate-y-px opacity-70"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M13 5h6v6M19 5L9 15M5 9v10h10" />
        </svg>
      )}
    </a>
  );
}

// ==========================================
// CLIENT-SIDE IMAGE COMPRESSION
// ==========================================
function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality));
}

async function compressImage(file: File): Promise<Blob> {
  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error("read failed"));
      reader.readAsDataURL(file);
    });

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("decode failed"));
      image.src = dataUrl;
    });

    const ratio = Math.min(1, COMPRESS_MAX_DIMENSION / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let quality = 0.72;
    let blob = await canvasToBlob(canvas, quality);
    while (blob && blob.size > COMPRESS_TARGET_BYTES && quality > 0.4) {
      quality -= 0.1;
      blob = await canvasToBlob(canvas, quality);
    }
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file; // compression is an optimisation, never a blocker
  }
}

// ==========================================
// BRAND ICONS
// ==========================================
function BrandGlyph({
  slug,
  label,
  fallback,
}: {
  slug: string;
  label: string;
  fallback: React.ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{fallback}</>;
  return (
    <img
      src={`https://cdn.simpleicons.org/${slug}/ffffff`}
      alt={label}
      width={26}
      height={26}
      className="w-[26px] h-[26px]"
      onError={() => setFailed(true)}
    />
  );
}

const whatsappFallback = (
  <svg className="w-[26px] h-[26px]" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2a10 10 0 00-8.6 15.05L2 22l5.1-1.34A10 10 0 1012 2zm0 2a8 8 0 016.4 12.8 8 8 0 01-9.9 2.2l-.36-.2-2.6.68.7-2.53-.23-.38A8 8 0 0112 4zm-3.3 4.2c-.17 0-.44.06-.67.31-.23.25-.88.86-.88 2.1s.9 2.43 1.03 2.6c.13.17 1.75 2.8 4.32 3.8 2.13.84 2.57.67 3.03.63.46-.04 1.48-.6 1.7-1.2.2-.58.2-1.08.14-1.19-.06-.1-.23-.17-.48-.29-.25-.13-1.48-.73-1.71-.81-.23-.09-.4-.13-.56.12s-.64.8-.79.97c-.14.17-.29.19-.54.06-.25-.12-1.05-.38-2-1.23a7.5 7.5 0 01-1.39-1.72c-.14-.25-.01-.38.11-.5.11-.11.25-.29.37-.44.12-.14.16-.25.25-.41.08-.17.04-.31-.02-.44-.06-.12-.55-1.36-.76-1.86-.2-.48-.4-.42-.55-.42h-.6z" />
  </svg>
);

const messengerFallback = (
  <svg className="w-[26px] h-[26px]" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2C6.3 2 2 6.2 2 11.7c0 3.1 1.4 5.9 3.7 7.7v3.1l3.4-1.9c.9.25 1.9.4 2.9.4 5.7 0 10-4.2 10-9.3S17.7 2 12 2zm.6 12.2l-2.5-2.7-4.8 2.7 5.3-5.6 2.6 2.7 4.7-2.7-5.3 5.6z" />
  </svg>
);

const viberFallback = (
  <svg className="w-[26px] h-[26px]" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 1.5C7.3 1.5 3.5 4.9 3.5 9.2c0 2.5 1.2 4.7 3.1 6.1v4l3.2-2.2c.7.1 1.4.2 2.2.2 4.7 0 8.5-3.4 8.5-7.7S16.7 1.5 12 1.5zm-2.7 4c.2-.03.4.04.53.2.3.36.75 1 .93 1.3.14.24.06.5-.1.68l-.4.46c-.14.16-.16.4-.05.58.4.68 1.2 1.5 1.95 1.9.2.1.43.06.57-.1l.42-.47c.17-.2.44-.25.67-.13.36.2.98.6 1.32.86.2.15.27.42.16.64-.3.6-.94 1.06-1.62 1.02-1.3-.08-3-1.02-4.2-2.2-1.2-1.2-2-2.8-2.05-4-.03-.63.4-1.2.96-1.5.1-.05.2-.08.3-.1z" />
  </svg>
);

// ==========================================
// SHARE SHEET — FIX 10: email tile removed
// ==========================================
function ShareModal({
  shareUrl,
  message,
  subject,
  onClose,
}: {
  shareUrl: string;
  message: string;
  subject: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const fullText = `${message}\n${shareUrl}`;

  const openLink = (href: string) => window.open(href, "_blank", "noopener,noreferrer");

  const isMobile =
    typeof navigator !== "undefined" &&
    /Android|iPhone|iPad|iPod|Opera Mini|IEMobile|Mobile/i.test(navigator.userAgent);

  const shareWhatsApp = () => openLink(`https://wa.me/?text=${encodeURIComponent(fullText)}`);

  const shareMessenger = () => {
    if (isMobile) {
      openLink(`fb-messenger://share/?link=${encodeURIComponent(shareUrl)}`);
      return;
    }
    if (FB_APP_ID) {
      openLink(
        `https://www.facebook.com/dialog/send?app_id=${FB_APP_ID}&link=${encodeURIComponent(
          shareUrl
        )}&redirect_uri=${encodeURIComponent(shareUrl)}`
      );
      return;
    }
    openLink(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`);
  };

  const shareViber = () => openLink(`viber://forward?text=${encodeURIComponent(fullText)}`);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const el = document.createElement("textarea");
      el.value = shareUrl;
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareNative = async () => {
    try {
      await (navigator as any).share({ title: subject, text: message, url: shareUrl });
    } catch {
      /* dismissed */
    }
  };

  const tiles = [
    {
      key: "whatsapp",
      label: "WhatsApp",
      style: { background: "#25D366" },
      ring: "focus-visible:ring-[#25D366]",
      onClick: shareWhatsApp,
      glyph: <BrandGlyph slug="whatsapp" label="WhatsApp" fallback={whatsappFallback} />,
    },
    {
      key: "messenger",
      label: "Messenger",
      style: { background: "linear-gradient(45deg, #0099FF 0%, #A033FF 45%, #FF5280 75%, #FF7061 100%)" },
      ring: "focus-visible:ring-[#A033FF]",
      onClick: shareMessenger,
      glyph: <BrandGlyph slug="messenger" label="Messenger" fallback={messengerFallback} />,
    },
    {
      key: "viber",
      label: "Viber",
      style: { background: "#7360F2" },
      ring: "focus-visible:ring-[#7360F2]",
      onClick: shareViber,
      glyph: <BrandGlyph slug="viber" label="Viber" fallback={viberFallback} />,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[10000] bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 print:hidden"
      onClick={onClose}
    >
      <div
        className="bg-white w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-3.5 right-3.5 text-gray-400 hover:text-gray-700 transition-colors"
          aria-label="Close share options"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        <div className="p-6">
          <h3 className="text-base font-bold text-[#0A2A66] mb-1">Share payment link</h3>
          <p className="text-xs text-gray-500 mb-5 leading-relaxed">
            Anyone with this link can open the invoice and pay the remaining amount on your behalf.
          </p>

          <div className="grid grid-cols-3 gap-3 mb-5">
            {tiles.map((tile) => (
              <button
                key={tile.key}
                onClick={tile.onClick}
                className="flex flex-col items-center gap-2 group focus:outline-none"
              >
                <span
                  style={tile.style}
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center text-white shadow-md transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:shadow-lg group-active:scale-95 focus-visible:ring-2 ${tile.ring}`}
                >
                  {tile.glyph}
                </span>
                <span className="text-[10.5px] font-semibold text-gray-600 group-hover:text-[#0A2A66]">
                  {tile.label}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 border border-gray-200 rounded-xl p-2 bg-gray-50/70">
            <span className="text-[11px] text-gray-500 truncate flex-1 pl-1">{shareUrl}</span>
            <button
              onClick={copyLink}
              className="flex-shrink-0 bg-[#0A2A66] hover:bg-blue-800 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5"
            >
              {copied ? (
                <>
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                  </svg>
                  Copied
                </>
              ) : (
                <>
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                  Copy link
                </>
              )}
            </button>
          </div>

          {typeof navigator !== "undefined" && (navigator as any).share && (
            <button
              onClick={shareNative}
              className="w-full text-xs font-semibold text-[#0A2A66] hover:underline pt-4 flex items-center justify-center gap-1.5"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8.684 13.342A3 3 0 108.684 10.658m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
              </svg>
              More apps on this device
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ==========================================
// COPYABLE FIELD
// ==========================================
function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const el = document.createElement("textarea");
      el.value = value;
      el.style.position = "fixed";
      el.style.opacity = "0";
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] text-gray-600 truncate">
        <span className="text-gray-400">{label}:</span> {value}
      </span>
      <button
        onClick={copy}
        className="flex-shrink-0 text-[10px] font-bold text-[#0A2A66] hover:text-blue-800 border border-gray-200 hover:border-[#0A2A66] rounded px-2 py-0.5 transition-colors flex items-center gap-1 bg-white"
      >
        {copied ? (
          <>
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
            </svg>
            Copied
          </>
        ) : (
          "Copy"
        )}
      </button>
    </div>
  );
}

// ==========================================
// PAYMENT MODAL — FonePay QR + compressed screenshot upload
// ==========================================
function PaymentModal({
  bill,
  balanceDue,
  formatCurrency,
  supportLabel,
  onClose,
  onSubmitted,
}: {
  bill: VatBillData;
  balanceDue: number;
  formatCurrency: (n: number) => string;
  supportLabel: string;
  onClose: () => void;
  onSubmitted: (amount: number, screenshotUrl: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [amount, setAmount] = useState<string>(String(Math.round(balanceDue)));
  const [status, setStatus] = useState<"idle" | "uploading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");
  const [detail, setDetail] = useState("");

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    setStatus("idle");
    setMessage("");
    setDetail("");

    if (!f) {
      setFile(null);
      return;
    }
    if (!f.type.startsWith("image/")) {
      setFile(null);
      setStatus("error");
      setMessage("Choose an image — PNG or JPG screenshot.");
      return;
    }
    if (f.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setFile(null);
      setStatus("error");
      setMessage(`That image is over ${MAX_UPLOAD_MB} MB. Pick a smaller screenshot.`);
      return;
    }

    setFile(f);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(f));
  };

  // FIX 6 — the generic "upload didn't go through" message hid the real cause.
  // Storage rejections are almost always one of: the bucket name doesn't exist,
  // no INSERT policy for `anon` on storage.objects for that bucket, or a
  // MIME/size restriction on the bucket. Each now reports what actually failed
  // and, on a duplicate path, retries once with a fresh name instead of dying.
  const describeStorageError = (err: any): string => {
    const raw = `${err?.message || ""} ${err?.error || ""} ${err?.statusCode || ""}`.toLowerCase();
    if (raw.includes("bucket not found") || raw.includes("not_found")) {
      return `Storage bucket "${RECEIPT_BUCKET}" was not found. Create it in Supabase → Storage, or set RECEIPT_BUCKET to the bucket that holds the receipts folder.`;
    }
    if (raw.includes("row-level security") || raw.includes("unauthorized") || raw.includes("403")) {
      return `Uploads to "${RECEIPT_BUCKET}" are blocked by storage policies. Add an INSERT policy on storage.objects for the anon role limited to bucket_id = '${RECEIPT_BUCKET}'.`;
    }
    if (raw.includes("mime") || raw.includes("payload too large") || raw.includes("413")) {
      return "The bucket rejected this file's type or size. Allow image/jpeg and raise the file-size limit on the bucket.";
    }
    return err?.message ? String(err.message) : "Unknown storage error.";
  };

  const uploadOnce = async (blob: Blob, attempt: number) => {
    const folder = RECEIPT_FOLDER ? `${RECEIPT_FOLDER}/` : "";
    const filePath = `${folder}${bill.id}/${Date.now()}${attempt ? `-${attempt}` : ""}.jpg`;
    const { error } = await supabase.storage
      .from(RECEIPT_BUCKET)
      .upload(filePath, blob, { contentType: "image/jpeg", cacheControl: "3600", upsert: true });
    return { error, filePath };
  };

  const handleSubmit = async () => {
    const paidAmount = Number(amount);

    if (!file) {
      setStatus("error");
      setMessage("Attach the payment screenshot first.");
      return;
    }
    if (!Number.isFinite(paidAmount) || paidAmount <= 0) {
      setStatus("error");
      setMessage("Enter the amount you deposited.");
      return;
    }
    if (paidAmount > balanceDue + 1) {
      setStatus("error");
      setMessage(`The remaining amount on this invoice is ${formatCurrency(balanceDue)}.`);
      return;
    }

    try {
      setStatus("uploading");
      setMessage("");
      setDetail("");

      const compressed = await compressImage(file);

      let { error: uploadError, filePath } = await uploadOnce(compressed, 0);
      if (uploadError) {
        // One retry with a different path covers the "resource already exists" race.
        const retry = await uploadOnce(compressed, 1);
        uploadError = retry.error;
        filePath = retry.filePath;
      }

      if (uploadError) {
        console.error("Receipt upload failed:", uploadError);
        setStatus("error");
        setMessage(
          `The screenshot couldn't be saved. Send it on WhatsApp to ${COMPANY.phoneDisplay} and we'll record it manually.`
        );
        setDetail(describeStorageError(uploadError));
        return;
      }

      const { data: publicUrlData } = supabase.storage.from(RECEIPT_BUCKET).getPublicUrl(filePath);
      const publicUrl = publicUrlData?.publicUrl || "";

      // Record the receipt + the unverified amount on the bill.
      // Amounts accumulate so a second deposit adds to the pending total.
      const nextUnverified = (bill.unverified_payment_amount || 0) + paidAmount;
      const { error: updateError } = await supabase
        .from("vat_bills")
        .update({
          payment_screenshot_url: publicUrl,
          unverified_payment_amount: nextUnverified,
        })
        .eq("id", bill.id);

      if (updateError) {
        // Needs an RLS policy allowing anon updates of these two columns.
        console.error("vat_bills update failed:", updateError);
        setStatus("success");
        setMessage("Screenshot uploaded. Our team will confirm the amount manually.");
        onSubmitted(0, publicUrl);
        return;
      }

      setStatus("success");
      setMessage("Screenshot received. Your payment shows as pending until our team verifies it.");
      onSubmitted(paidAmount, publicUrl);
    } catch (err: any) {
      console.error("Payment screenshot upload failed:", err);
      setStatus("error");
      setMessage(
        `The upload didn't go through. Try again, or send the screenshot on WhatsApp to ${COMPANY.phoneDisplay}.`
      );
      setDetail(describeStorageError(err));
    }
  };

  return (
    <div className="fixed inset-0 z-[10000] bg-black/50 flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto print:hidden">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md relative my-auto">
        <button
          onClick={onClose}
          className="absolute top-3.5 right-3.5 text-gray-400 hover:text-gray-700 transition-colors z-10"
          aria-label="Close payment window"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        <div className="p-6">
          {status === "success" ? (
            <div className="text-center py-6">
              <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4">
                <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-[#0A2A66] mb-2">Screenshot uploaded</h3>
              <p className="text-xs text-gray-500 leading-relaxed mb-6">{message}</p>
              <button
                onClick={onClose}
                className="w-full bg-[#0A2A66] hover:bg-blue-800 text-white font-bold py-2.5 rounded-lg transition-colors text-sm"
              >
                Back to invoice
              </button>
            </div>
          ) : (
            <>
              <h3 className="text-lg font-bold text-[#0A2A66] mb-1 pr-8">Deposit the remaining amount</h3>
              <p className="text-xs text-gray-500 mb-4 leading-relaxed">
                {bill.bill_no} &nbsp;·&nbsp;{" "}
                <span className="font-semibold text-gray-700 capitalize">{bill.type}</span>
                {bill.description ? ` — ${bill.description}` : ""}
              </p>

              {bill.unverified_payment_amount > 0 && (
                <div className="bg-amber-50 border border-amber-200 text-amber-800 text-[11px] rounded-lg px-3 py-2 mb-4 leading-snug">
                  {formatCurrency(bill.unverified_payment_amount)} from an earlier upload is still awaiting verification.
                </div>
              )}

              <div className="bg-[#0A2A66] rounded-lg px-4 py-3 mb-4 flex justify-between items-center">
                <div>
                  <p className="text-[10px] text-white/70 uppercase tracking-wider font-semibold">Remaining amount</p>
                  <p className="text-[10px] text-white/60 capitalize">For: {bill.type}</p>
                </div>
                <span className="text-xl font-extrabold text-white tracking-tight">{formatCurrency(balanceDue)}</span>
              </div>

              {/* FonePay QR — large */}
              <div className="flex flex-col items-center mb-4">
                <img
                  src={PAYMENT_QR_URL}
                  alt="FonePay merchant QR"
                  className="w-full max-w-[300px] object-contain border border-gray-200 rounded-xl bg-white p-2"
                />
                <a
                  href={PAYMENT_QR_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-semibold text-[#0A2A66] hover:underline mt-2 flex items-center gap-1"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  Open QR full size to scan or save
                </a>
              </div>

              {/* Copyable bank details */}
              <div className="border border-gray-100 rounded-lg p-3 mb-4 bg-gray-50/60 space-y-1.5">
                <p className="font-bold text-gray-700 text-[12px]">{BANK_DETAILS.bank}</p>
                <CopyRow label="A/C Name" value={BANK_DETAILS.accountName} />
                <CopyRow label="A/C No." value={BANK_DETAILS.accountNo} />
                <p className="text-[11px] text-gray-600">
                  <span className="text-gray-400">Branch:</span> {BANK_DETAILS.branch}
                </p>
              </div>

              <ol className="text-[11px] text-gray-500 leading-relaxed mb-4 space-y-1 list-decimal pl-4">
                <li>Scan the QR with any FonePay-enabled bank or wallet app, or use the account details above.</li>
                <li>Deposit the amount for your {bill.type?.toLowerCase()}.</li>
                <li>Enter what you deposited and upload the screenshot below.</li>
              </ol>

              <label className="block text-xs font-semibold text-gray-700 mb-1.5">Amount deposited (NPR)</label>
              <input
                type="number"
                min={1}
                max={Math.round(balanceDue)}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full border border-gray-200 rounded-md px-3 py-2 text-sm mb-3 focus:outline-none focus:border-[#0A2A66]"
              />

              <label className="block text-xs font-semibold text-gray-700 mb-1.5">Payment screenshot</label>
              <input
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="block w-full text-xs text-gray-600 file:mr-3 file:py-2 file:px-3 file:rounded-md file:border-0 file:bg-[#0A2A66] file:text-white file:text-xs file:font-medium hover:file:bg-blue-800 mb-3"
              />

              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Screenshot preview"
                  className="w-full max-h-48 object-contain rounded border border-gray-100 mb-3"
                />
              )}

              <button
                onClick={handleSubmit}
                disabled={status === "uploading"}
                className="w-full bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white font-bold py-2.5 rounded-lg transition-colors text-sm"
              >
                {status === "uploading" ? "Uploading…" : "Submit screenshot"}
              </button>

              {message && (
                <p className={`text-xs mt-3 text-center font-medium ${status === "error" ? "text-red-500" : "text-emerald-600"}`}>
                  {message}
                </p>
              )}

              {detail && (
                <p className="text-[10px] mt-1.5 text-center text-gray-400 leading-snug">{detail}</p>
              )}

              {status === "error" && (
                <a
                  href={`https://wa.me/${COMPANY.phoneIntl}?text=${encodeURIComponent(
                    `Hello Gyan Hub, I'm sending the payment screenshot for invoice ${bill.bill_no}.`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block w-full text-center text-xs font-bold text-[#0A2A66] hover:underline mt-3"
                >
                  Send it on WhatsApp instead →
                </a>
              )}

              {supportLabel && (
                <p className="text-[10px] text-gray-400 text-center mt-3">Reference: {supportLabel}</p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ==========================================
// UNVERIFIED PAYMENT NOTICE
// ==========================================
function UnverifiedNotice({ amountLabel, contactLabel }: { amountLabel: string; contactLabel: string }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative group flex items-center gap-2 min-w-0">
      <span className="text-sm font-medium truncate">
        🟠 {amountLabel} from your side is not verified yet — we'll update it as soon as we confirm it.
      </span>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex-shrink-0 text-amber-600 hover:text-amber-800 transition-colors"
        aria-label="About payment verification"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </button>

      <div
        className={`absolute left-0 top-full mt-2 w-[290px] bg-white border border-gray-200 rounded-lg shadow-xl p-3 text-[11px] text-gray-600 leading-relaxed z-50 transition-opacity duration-150 ${
          open ? "opacity-100 visible" : "opacity-0 invisible"
        } group-hover:opacity-100 group-hover:visible`}
      >
        <p className="font-bold text-[#0A2A66] mb-1 text-[11.5px]">Payment pending verification</p>
        <p>
          We received your payment screenshot of {amountLabel}. Our team checks deposits against the bank statement
          during office hours, and the paid amount and balance on this invoice update automatically once it clears.
        </p>
        <p className="mt-1.5">
          Need it confirmed sooner? Message {contactLabel || COMPANY.phoneDisplay} on {COMPANY.phoneDisplay}.
        </p>
      </div>
    </div>
  );
}

// ==========================================
// PAGE
// ==========================================
// This page lives ONLY at app/VATBill/[bill_no]/page.tsx. Do not also keep an
// app/VATBill/[id]/page.tsx folder — Next.js requires every dynamic segment at
// the same route level to use the same slug name, and having two different
// names there (e.g. [id] and [bill_no]) throws
// "You cannot use different slug names for the same dynamic path" and makes
// every request to this route 404, which is what caused the 404s.
export default function VATBillPage({ params }: { params: Promise<{ bill_no: string }> }) {
  const router = useRouter();
  const resolvedParams = use(params);
  const billId = resolvedParams.bill_no ?? "";

  const [order, setOrder] = useState<VatBillData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [verifyQrUrl, setVerifyQrUrl] = useState("");

  const [scale, setScale] = useState(1);

  const invoiceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window !== "undefined") setShareUrl(window.location.href);
  }, []);

  // FIX 1 — the QR on the sheet is always the "open this invoice" QR, both on
  // screen and in the PDF. Needs `npm install qrcode`
  // (types: `npm i -D @types/qrcode`); falls back to a hosted generator.
  useEffect(() => {
    if (!shareUrl) return;
    let cancelled = false;

    (async () => {
      try {
        const mod: any = await import("qrcode");
        const toDataURL = mod.toDataURL || mod.default?.toDataURL;
        const dataUrl = await toDataURL(shareUrl, {
          margin: 1,
          width: 260,
          color: { dark: "#0A2A66", light: "#FFFFFF" },
        });
        if (!cancelled) setVerifyQrUrl(dataUrl);
      } catch {
        if (!cancelled) {
          setVerifyQrUrl(
            `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=4&data=${encodeURIComponent(shareUrl)}`
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [shareUrl]);

  useEffect(() => {
    const fetchBill = async () => {
      if (!billId) return;

      setOrder(null);
      setIsLoading(true);

      // The URL segment is the bill_no ("GH-2082-83-001"), which is UNIQUE and
      // safe to expose: it doesn't leak how many bills exist and it matches
      // what the customer sees printed on the sheet.
      const raw = decodeURIComponent(String(billId)).trim();

      // bill_no is stored uppercase with hyphens. Accept a slash form
      // ("GH-2082/83-001") and lowercase typing, so a hand-typed link resolves.
      const billNo = raw.replace(/\//g, "-").toUpperCase();

      if (!raw) {
        setIsLoading(false);
        return;
      }

      try {
        const { data, error, status, statusText } = await supabase
          .from("vat_bills")
          .select("*")
          .eq("bill_no", billNo)
          .maybeSingle();

        if (error) {
          const keys = Object.getOwnPropertyNames(error);
          console.error("Error fetching bill:", {
            httpStatus: status,
            httpStatusText: statusText,
            errorKeys: keys,
            errorJson: keys.length ? JSON.stringify(error, keys) : null,
            errorString: String(error),
          });
          return;
        }
        if (data) setOrder(data as VatBillData);
      } catch (err) {
        console.error("Unexpected error fetching bill:", err instanceof Error ? err.message : String(err));
      } finally {
        setIsLoading(false);
      }
    };

    fetchBill();
  }, [billId]);

  // FIX 11 — the sheet is a fixed A4 canvas, so scaling is a pure
  // width ratio; the height always follows from the A4 aspect.
  useEffect(() => {
    const handleResize = () => {
      if (typeof window === "undefined") return;
      const screenWidth = window.innerWidth;
      setScale(screenWidth < A4_WIDTH_PX + 32 ? (screenWidth - 32) / A4_WIDTH_PX : 1);
    };

    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [order, isLoading]);

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat("en-NP", { style: "currency", currency: "NPR" }).format(amount || 0);

  // FIX 1 — open the sheet itself in the browser's full-screen view.
  const openFullScreen = () => {
    const el = invoiceRef.current as any;
    if (!el) return;
    const request =
      el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
    if (request) {
      request.call(el).catch(() => window.open(shareUrl, "_blank", "noopener,noreferrer"));
    } else {
      window.open(shareUrl, "_blank", "noopener,noreferrer");
    }
  };

  // FIX 9 — html-to-image flattens the sheet to a bitmap, so anchors stop
  // being anchors. After the image is placed, every [data-pdf-link] element
  // is measured against the sheet and re-added as a real PDF link annotation
  // at the same spot, so the downloaded PDF stays clickable.
  const addPdfLinks = (pdf: any, element: HTMLElement, offsetX: number, imgWidth: number) => {
    const sheet = element.getBoundingClientRect();
    if (!sheet.width) return;
    const mmPerRenderedPx = imgWidth / sheet.width;

    const nodes = element.querySelectorAll<HTMLElement>("[data-pdf-link]");
    nodes.forEach((node) => {
      const url = node.getAttribute("data-pdf-link");
      if (!url) return;
      const r = node.getBoundingClientRect();
      if (!r.width || !r.height) return;

      pdf.link(
        offsetX + (r.left - sheet.left) * mmPerRenderedPx,
        (r.top - sheet.top) * mmPerRenderedPx,
        r.width * mmPerRenderedPx,
        r.height * mmPerRenderedPx,
        { url }
      );
    });
  };

  const handleDownloadPDF = async () => {
    if (!invoiceRef.current || !order) return;
    try {
      setIsDownloading(true);
      setDownloadError("");
      setIsExporting(true); // hides the badge, the reference block and the on-screen-only controls

      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => setTimeout(() => resolve(), 200))
      );

      const htmlToImage = await import("html-to-image");
      const { jsPDF } = await import("jspdf");

      const element = invoiceRef.current;
      const dataUrl = await htmlToImage.toJpeg(element, {
        quality: 0.95,
        pixelRatio: 2,
        backgroundColor: "#ffffff",
      });

      const pdf = new jsPDF({ format: "a4", orientation: "portrait", unit: "mm" });
      const pageWidth = pdf.internal.pageSize.getWidth();   // 210
      const pageHeight = pdf.internal.pageSize.getHeight(); // 297

      // FIX 11 — the sheet is already 210:297, so it fills the page edge to edge.
      const ratio = element.offsetHeight / element.offsetWidth;
      let imgWidth = pageWidth;
      let imgHeight = pageWidth * ratio;
      if (imgHeight > pageHeight) {
        imgHeight = pageHeight;
        imgWidth = pageHeight / ratio;
      }
      const offsetX = (pageWidth - imgWidth) / 2;

      pdf.addImage(dataUrl, "JPEG", offsetX, 0, imgWidth, imgHeight, undefined, "FAST");
      addPdfLinks(pdf, element, offsetX, imgWidth);

      const firstName = order.customer_name?.trim().split(" ")[0] || "Client";
      pdf.save(`${firstName}_TaxInvoice_GyanHub.pdf`);
    } catch (error) {
      console.error("Error generating PDF:", error);
      setDownloadError("The PDF didn't generate. Try again.");
    } finally {
      setIsExporting(false);
      setIsDownloading(false);
    }
  };

  const handlePaymentSubmitted = (amount: number, screenshotUrl: string) => {
    setOrder((prev) =>
      prev
        ? {
            ...prev,
            unverified_payment_amount: (prev.unverified_payment_amount || 0) + amount,
            payment_screenshot_url: screenshotUrl || prev.payment_screenshot_url,
          }
        : prev
    );
  };

  // ==========================================
  // LOADING / NOT FOUND
  // ==========================================
  if (isLoading) {
    return (
      <div className="fixed inset-0 z-[9999] bg-gray-50 flex items-center justify-center font-sans print:hidden">
        <div className="animate-pulse text-[#0A2A66] font-medium flex items-center gap-2">
          <svg className="animate-spin h-5 w-5 text-[#F26522]" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
          Loading tax invoice…
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="fixed inset-0 z-[9999] bg-gray-50 flex flex-col items-center justify-center font-sans p-4 print:hidden">
        <div className="bg-white p-8 rounded-xl shadow-sm border border-gray-100 text-center max-w-md w-full">
          <div className="text-red-500 mb-4 flex justify-center">
            <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path>
            </svg>
          </div>
          <h2 className="text-xl font-bold text-gray-800 mb-2">Invoice not found</h2>
          <p className="text-gray-500 text-sm mb-6">No bill matches this invoice number. Check the link, or ask us to resend it.</p>
          <button
            onClick={() => router.back()}
            className="w-full bg-[#0A2A66] hover:bg-blue-800 text-white px-4 py-2 rounded shadow transition-all font-medium"
          >
            Go back
          </button>
        </div>
      </div>
    );
  }

  // ==========================================
  // TOTALS COME FROM THE TABLE (generated columns)
  // ==========================================
  const quantity = order.quantity || 1;
  const rate = order.unit_price;
  const subtotal = rate * quantity;
  const discountAmount = subtotal * (order.discount_percent / 100);
  const taxableAmount = order.taxable_amount;
  const grandTotal = order.grand_total;
  const vatAmount = grandTotal - taxableAmount;
  const balanceDue = Math.max(grandTotal - order.verified_paid_amount, 0);

  // FIX 12 — only show the discount line on the invoice when a discount was
  // actually applied. A 0% discount added noise to every invoice that had none.
  const hasDiscount = (order.discount_percent || 0) > 0;

  const isCancelled = order.payment_status === "cancelled";
  const isDue = balanceDue > 0 && !isCancelled;
  const unverifiedAmount = order.unverified_payment_amount || 0;
  const paymentStatus = getPaymentStatus(order);

  const { title: descTitle, subtitle: descSubtitle } = formatDescription(order.description);

  // FIX 5 — customer_contact is the customer's own number (shown beside the
  // call icon); `reference` is the contact/reference person and replaces the
  // old hardcoded "Nischal Subedi | 9763695665".
  const customerPhone = formatContact(order.customer_contact);
  const referenceLabel = (order.reference || "").trim();

  // FIX 13 — the reference is an internal, on-screen-only detail. It stays in
  // the browser view and in the banners/modal copy, but it must not appear on
  // the downloaded PDF, so its block is gated on !isExporting the same way the
  // payment badge and the full-screen button already are.
  const showReferenceOnSheet = !isExporting && Boolean(referenceLabel);

  // FIX 14 — `remarks` is nullable free text on vat_bills. When it carries
  // something it often holds billing-relevant context, so it is printed on the
  // sheet AND kept in the PDF; when it's null/blank the whole block is skipped
  // so no empty box is left behind.
  const remarksText = (order.remarks || "").trim();

  const issueDateSource = order.date || order.created_at;
  const dateAD = new Date(issueDateSource).toLocaleDateString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
  });
  const dateBS = formatBsDateNp(issueDateSource);
  // FIX 5 — issued-at comes from created_at, split into date and clock time.
  const issuedAtDate = new Date(order.created_at).toLocaleDateString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
  });
  const issuedAtTime = new Date(order.created_at).toLocaleTimeString("en-GB", {
    hour: "2-digit", minute: "2-digit", hour12: true,
  });

  const waMessage = `Hello Gyan Hub, this is ${order.customer_name}. I'm writing about invoice ${order.bill_no} (${order.type} — ${descTitle}). Total ${formatCurrency(grandTotal)}${
    balanceDue > 0 ? `, remaining ${formatCurrency(balanceDue)}` : ""
  }.`;
  const whatsappHref = `https://wa.me/${COMPANY.phoneIntl}?text=${encodeURIComponent(waMessage)}`;
  const mailtoHref = `mailto:${COMPANY.email}?subject=${encodeURIComponent(
    `Invoice ${order.bill_no} — ${order.customer_name}`
  )}&body=${encodeURIComponent(waMessage)}`;

  const shareMessage = isDue
    ? `Invoice ${order.bill_no} from ${COMPANY.name} for ${order.type} — ${order.customer_name}. Remaining amount: ${formatCurrency(balanceDue)}. Pay or view the invoice here:`
    : `Tax invoice ${order.bill_no} from ${COMPANY.name} for ${order.type} — ${order.customer_name}:`;
  const shareSubject = `Gyan Hub Tax Invoice ${order.bill_no}`;

  const showBanner = isCancelled || unverifiedAmount > 0 || isDue;

  return (
    <div className="fixed inset-0 z-[9999] overflow-y-auto overflow-x-hidden bg-gray-100 font-sans text-gray-800 print:relative print:inset-auto print:overflow-visible print:bg-white print:z-auto print:h-auto flex flex-col items-center">

      {showPaymentModal && (
        <PaymentModal
          bill={order}
          balanceDue={balanceDue}
          formatCurrency={formatCurrency}
          supportLabel={referenceLabel}
          onClose={() => setShowPaymentModal(false)}
          onSubmitted={handlePaymentSubmitted}
        />
      )}

      {showShareModal && (
        <ShareModal
          shareUrl={shareUrl}
          message={shareMessage}
          subject={shareSubject}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {/* TOP BANNER — cancelled / unverified payment / sponsorship tip */}
      {showBanner && (
        <div
          className={`w-full border-b text-sm py-2.5 px-4 flex items-center justify-between print:hidden z-50 sticky top-0 shadow-sm ${
            isCancelled
              ? "bg-red-50 border-red-200 text-red-700"
              : "bg-amber-50 border-amber-200 text-amber-800"
          }`}
        >
          <div className="flex-1 overflow-hidden flex items-center mr-4 min-w-0">
            {/* FIX 4 — the old marquee translated by the TEXT's own width, so a
                short line stopped around the middle of the strip. The track is
                now at least as wide as the frame, so -100% always carries it
                from the right edge clean off the left edge. */}
            <style>{`
              @keyframes scrollText {
                0%   { transform: translateX(100%); }
                100% { transform: translateX(-100%); }
              }
              .marquee-frame {
                width: 100%;
                overflow: hidden;
              }
              .marquee-track {
                display: inline-block;
                min-width: 100%;
                white-space: nowrap;
                will-change: transform;
                animation: scrollText 18s linear infinite;
              }
              .marquee-frame:hover .marquee-track {
                animation-play-state: paused;
              }
              @media (prefers-reduced-motion: reduce) {
                .marquee-track { animation: none; }
              }
            `}</style>

            {isCancelled ? (
              <span className="font-medium">
                ⚫ This invoice has been cancelled. Contact {referenceLabel || COMPANY.phoneDisplay} on {COMPANY.phoneDisplay} if you think this is a mistake.
              </span>
            ) : unverifiedAmount > 0 ? (
              <UnverifiedNotice amountLabel={formatCurrency(unverifiedAmount)} contactLabel={referenceLabel} />
            ) : (
              <div className="marquee-frame">
                <div className="marquee-track font-medium tracking-wide">
                  💡 <strong>Institutional Payment Guide:</strong> Please send this link to the Accounts Section to initiate the payment process, or download the PDF for your records.
                </div>
              </div>
            )}
          </div>

          {!isCancelled && (
            <button
              onClick={() => setShowShareModal(true)}
              className="flex-shrink-0 bg-amber-500 hover:bg-amber-600 text-white px-4 py-1.5 rounded-md text-xs font-bold shadow-sm transition-colors flex items-center gap-1.5"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8.684 13.342A3 3 0 108.684 10.658m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
              </svg>
              Share payment link
            </button>
          )}
        </div>
      )}

      {/* CONTROLS */}
      <div className="w-full max-w-[800px] mt-6 mb-4 flex flex-col sm:flex-row justify-between items-center gap-4 print:hidden px-4 md:px-0">
        <button
          onClick={() => router.back()}
          className="w-full sm:w-auto bg-white sm:bg-transparent border border-gray-200 sm:border-none text-gray-600 sm:text-gray-500 hover:text-[#0A2A66] font-medium flex items-center justify-center sm:justify-start gap-1.5 transition-colors py-2.5 sm:py-0 rounded shadow-sm sm:shadow-none"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"></path>
          </svg>
          Go back
        </button>

        <div className="flex flex-col sm:flex-row w-full sm:w-auto gap-3 items-stretch sm:items-center">
          {isDue && (
            <button
              onClick={() => setShowPaymentModal(true)}
              className="bg-emerald-500 hover:bg-emerald-600 text-white px-6 py-2.5 rounded shadow-md transition-all flex justify-center items-center gap-2 font-bold border border-emerald-500"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"></path>
              </svg>
              Pay remaining: {formatCurrency(balanceDue)}
            </button>
          )}

          <div className="flex flex-col items-stretch sm:items-end gap-1">
            <button
              onClick={handleDownloadPDF}
              disabled={isDownloading}
              className="w-full sm:w-auto bg-[#0A2A66] hover:bg-blue-800 text-white px-6 py-2.5 rounded shadow-md transition-all flex justify-center items-center gap-2 font-medium disabled:opacity-70 text-sm sm:text-base"
            >
              {isDownloading ? (
                <span className="animate-pulse">Generating…</span>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"></path>
                  </svg>
                  Download PDF
                </>
              )}
            </button>
            {downloadError && <p className="text-xs text-red-500 font-medium">{downloadError}</p>}
          </div>
        </div>
      </div>

      {/* INVOICE VIEWER */}
      <div className="w-full flex justify-center pb-10 print:pb-0 px-4 md:px-0">
        <div
          className="transition-all duration-200"
          style={{
            width: `${A4_WIDTH_PX * scale}px`,
            height: `${A4_HEIGHT_PX * scale}px`,
            position: "relative",
          }}
        >
          <div className="absolute top-0 left-0 origin-top-left" style={{ transform: `scale(${scale})` }}>
            {/* FIX 11 — fixed A4 canvas: 800 × 1131 px === 210 × 297 mm */}
            <div
              ref={invoiceRef}
              style={{ width: `${A4_WIDTH_PX}px`, height: `${A4_HEIGHT_PX}px` }}
              className="bg-white shadow-2xl relative overflow-hidden print:shadow-none z-0 mx-auto flex flex-col"
            >
              {/* Top gradient strip */}
              <div className="absolute top-0 left-0 w-full h-[6px] bg-gradient-to-r from-[#0A2A66] via-[#3d5a99] to-[#F26522] z-10"></div>

              {/* Faint watermark */}
              <div className="absolute inset-0 flex items-center justify-center opacity-[0.02] pointer-events-none -z-10">
                <img src={LOGO_URL} alt="" className="w-1/2 grayscale" crossOrigin="anonymous" />
              </div>

              <div className="px-12 pt-7 relative z-10 flex-1 flex flex-col">

                {/* HEADER — FIX 2: logo is 25% larger (48px → 60px) */}
                <header className="grid grid-cols-3 items-center border-b border-gray-100 pb-3">
                  {/* FIX 2 — logo is 50% larger (60px → 90px). The slot keeps its
                      old 60px height and the mark is absolutely centred inside it,
                      so the header row does not grow. */}
                  <div className="relative h-[60px] flex items-center justify-start">
                    <img
                      src={LOGO_URL}
                      alt="Gyan Hub logo"
                      style={{ height: "90px" }}
                      className="object-contain absolute left-0 top-1/2 -translate-y-1/2"
                      crossOrigin="anonymous"
                    />
                  </div>

                  {/* Company identity block — one detail per line, centered under the name */}
                  <div className="text-center flex flex-col items-center">
                    <h1 className="text-lg font-bold text-[#0A2A66] tracking-tight leading-tight mb-1">{COMPANY.name}</h1>
                    <p className="text-[10px] text-gray-500 leading-[1.5]">
                      <SheetLink href={COMPANY.mapUrl} showIcon={false}>
                        {COMPANY.address}
                      </SheetLink>
                    </p>
                    <p className="text-[10px] text-gray-500 leading-[1.5]">
                      <SheetLink href={whatsappHref} showIcon={false}>
                        {COMPANY.phoneDisplay}
                      </SheetLink>
                    </p>
                    <p className="text-[10px] text-gray-500 leading-[1.5]">
                      <SheetLink href={mailtoHref} newTab={false} showIcon={false}>
                        {COMPANY.email}
                      </SheetLink>
                    </p>
                    <p className="text-[10px] text-gray-500 leading-[1.5]">
                      <SheetLink href={COMPANY.websiteUrl} showIcon={false}>
                        {COMPANY.website}
                      </SheetLink>
                    </p>
                  </div>

                  {/* FIX 1 — VAT only */}
                  <div className="text-right flex-shrink-0 pl-4">
                    <p className="text-[9px] text-gray-400 uppercase tracking-widest">VAT No.</p>
                    <p className="text-sm font-bold text-[#0A2A66]">{COMPANY.vatNo}</p>
                  </div>
                </header>

                {/* TITLE */}
                <div className="flex flex-col items-center text-center mt-3 mb-3">
                  <h2 className="text-xl font-bold text-[#0A2A66] tracking-wide uppercase">Tax Invoice</h2>
                  <p className="text-[10px] text-gray-400 uppercase tracking-[0.25em] mt-0.5">Original Copy</p>
                </div>

                {/* BILL TO + INVOICE DETAILS */}
                <div className="flex flex-row gap-5 mb-4">
                  <div className="w-1/2 border border-gray-100 rounded-lg p-3.5">
                    <h3 className="text-[10px] font-extrabold text-[#F26522] uppercase tracking-widest mb-2">Bill To</h3>
                    <p className="text-base font-bold text-[#0A2A66] mb-1">{order.customer_name || "......................."}</p>

                    {/* FIX 5 — customer's own number from customer_contact */}
                    <p className="text-[11px] text-gray-600 flex items-center gap-1.5">
                      <span>📞</span>
                      {customerPhone ? (
                        <SheetLink href={`tel:+977${customerPhone.replace(/^977/, "")}`} newTab={false} showIcon={false}>
                          {customerPhone}
                        </SheetLink>
                      ) : (
                        "......................."
                      )}
                    </p>

                    <p className="text-[11px] text-gray-600 flex items-center gap-1.5 break-all">
                      <span>✉</span>
                      {order.customer_email ? (
                        <SheetLink href={`mailto:${order.customer_email}`} newTab={false} showIcon={false}>
                          {order.customer_email}
                        </SheetLink>
                      ) : (
                        "......................."
                      )}
                    </p>

                    {/* FIX 1 — VAT only, and the whole badge disappears when the
                        customer has no VAT number (no label, no placeholder). */}
                    {order.customer_pan_vat && String(order.customer_pan_vat).trim() !== "" && (
                      <p className="mt-2 inline-flex items-center gap-1.5 bg-[#0A2A66]/5 border border-[#0A2A66]/20 rounded px-2 py-1">
                        <span className="text-[8.5px] font-extrabold text-[#F26522] uppercase tracking-widest">PAN No.</span>
                        <span className="text-[12px] font-extrabold text-[#0A2A66] tracking-wide">{order.customer_pan_vat}</span>
                      </p>
                    )}

                    {/* FIX 13 — Reference/contact-person line: on-screen only.
                        Skipped entirely when there's no reference on the bill,
                        and hidden during the PDF export so it never prints. */}
                    {showReferenceOnSheet && (
                      <div className="mt-2 pt-1.5 border-t border-gray-100">
                        <p className="text-[9px] text-gray-400 uppercase tracking-widest">Contact Person</p>
                        <p className="text-[10.5px] text-gray-500 italic">
                          (Reference: {referenceLabel})
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="w-1/2 border border-gray-100 rounded-lg p-3.5 bg-gray-50/40">
                    <h3 className="text-[10px] font-extrabold text-[#0A2A66] uppercase tracking-widest mb-2">Invoice Details</h3>
                    <div className="text-[11px] space-y-1.5">
                      <div className="flex justify-between">
                        <span className="text-gray-500">Invoice No.</span>
                        <span className="font-bold text-[#F26522]">{order.bill_no}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500">Issue Date</span>
                        <span className="font-medium text-gray-700">{dateAD}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-500">जारी मिति</span>
                        <span className="font-medium text-gray-700">{dateBS}</span>
                      </div>
                      {/* Hidden in the PDF export */}
                      {!isExporting && (
                        <div className="flex justify-between items-center">
                          <span className="text-gray-500">Payment</span>
                          <PaymentBadge status={paymentStatus} />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* ITEMS TABLE */}
                <div className="relative z-10 overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b-2 border-[#0A2A66]">
                        <th className="py-2.5 px-2 font-bold text-[#0A2A66] uppercase text-[10px] tracking-wider w-8">#</th>
                        <th className="py-2.5 px-2 font-bold text-[#0A2A66] uppercase text-[10px] tracking-wider w-4/12">Description</th>
                        <th className="py-2.5 px-2 font-bold text-[#0A2A66] uppercase text-[10px] tracking-wider text-left">Type</th>
                        <th className="py-2.5 px-2 font-bold text-[#0A2A66] uppercase text-[10px] tracking-wider text-center">Qty</th>
                        <th className="py-2.5 px-2 font-bold text-[#0A2A66] uppercase text-[10px] tracking-wider text-right">Rate</th>
                        <th className="py-2.5 pl-2 pr-6 font-bold text-[#0A2A66] uppercase text-[10px] tracking-wider text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-gray-100">
                        <td className="py-2.5 px-2 text-gray-500 text-sm align-top">1</td>
                        <td className="py-2.5 px-2 align-top">
                          <p className="text-gray-800 font-semibold text-sm leading-snug">{descTitle}</p>
                          {descSubtitle && (
                            <p className="text-gray-400 text-[10px] mt-0.5 leading-snug">{descSubtitle}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-left text-gray-500 text-[11px] capitalize whitespace-nowrap align-top">{order.type}</td>
                        <td className="py-2.5 px-2 text-center text-gray-500 text-sm align-top">{quantity}</td>
                        <td className="py-2.5 px-2 text-right text-gray-500 text-[11px] align-top">{formatCurrency(rate)}</td>
                        <td className="py-2.5 pl-2 pr-6 text-right font-medium text-[#0A2A66] text-sm align-top">{formatCurrency(subtotal)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* AMOUNT IN WORDS + TOTALS */}
                <div className="flex flex-row mt-3 gap-6">
                  <div className="w-7/12 space-y-2 pr-2">
                    <div>
                      <p className="text-[9px] text-gray-400 uppercase tracking-wider mb-0.5 font-semibold">Amount in Words</p>
                      <p className="text-[11.5px] font-semibold text-gray-700 leading-snug">{amountToWordsEn(grandTotal)}</p>
                    </div>
                    <div>
                      <p className="text-[9px] text-gray-400 mb-0.5 font-semibold">रकम अक्षरमा</p>
                      <p className="text-[11.5px] font-semibold text-gray-700 leading-snug">{amountToWordsNp(grandTotal)}</p>
                    </div>

                    {/* FIX 14 — REMARKS. Sits under the amount-in-words block so it
                        shares the left column's width instead of stealing a full
                        row of the fixed A4 canvas. Rendered on screen and in the
                        PDF; the height is capped so an unusually long note can
                        never push the footer off the sheet. */}
                    {remarksText && (
                      <div className="border border-amber-200 bg-amber-50/50 rounded-md px-2.5 py-1.5">
                        <p className="text-[9px] font-extrabold text-[#F26522] uppercase tracking-widest mb-0.5">
                          Remarks
                        </p>
                        <p className="text-[10.5px] text-gray-600 leading-snug whitespace-pre-line max-h-[46px] overflow-hidden">
                          {remarksText}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="w-5/12">
                    <div className="border border-gray-100 rounded-lg p-3 space-y-0.5">
                      <div className="flex justify-between py-0.5 text-[11px]">
                        <span className="text-gray-500">Subtotal</span>
                        <span className="font-medium text-gray-700">{formatCurrency(subtotal)}</span>
                      </div>

                      {/* FIX 12 — discount row only renders when a discount
                          was actually applied (discount_percent > 0). */}
                      {hasDiscount && (
                        <div className="flex justify-between py-0.5 text-[11px]">
                          <span className="text-gray-500">Discount ({order.discount_percent}%)</span>
                          <span className="font-medium text-red-500">-{formatCurrency(discountAmount)}</span>
                        </div>
                      )}

                      <div className="flex justify-between py-0.5 text-[11px] border-t border-gray-100 pt-1">
                        <span className="text-gray-500">Taxable Amount</span>
                        <span className="font-medium text-gray-700">{formatCurrency(taxableAmount)}</span>
                      </div>
                      <div className="flex justify-between py-0.5 text-[11px]">
                        <span className="text-gray-500">VAT (13%)</span>
                        <span className="font-medium text-gray-700">{formatCurrency(vatAmount)}</span>
                      </div>
                    </div>

                    <div className="mt-2 bg-[#0A2A66] rounded-lg px-3.5 py-2.5 flex justify-between items-center">
                      <span className="text-[11px] font-bold text-white/90 uppercase tracking-wider">Total Payable</span>
                      <span className="text-lg font-extrabold text-white tracking-tight">{formatCurrency(grandTotal)}</span>
                    </div>

                    {order.verified_paid_amount > 0 && (
                      <div className="mt-2 px-1 space-y-0.5">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-gray-500">Paid</span>
                          <span className="font-medium text-emerald-600">{formatCurrency(order.verified_paid_amount)}</span>
                        </div>
                        <div className="flex justify-between text-[11px]">
                          <span className="text-gray-500">Balance Due</span>
                          <span className="font-bold text-[#0A2A66]">{formatCurrency(balanceDue)}</span>
                        </div>
                      </div>
                    )}

                    {isCancelled && (
                      <div className="mt-3 border-[3px] border-red-600 border-dashed text-red-600 font-bold text-[10px] leading-snug uppercase tracking-wide p-2.5 transform -rotate-2 text-center bg-white mix-blend-multiply opacity-90">
                        <span className="block text-base font-black mb-0.5">CANCELLED</span>
                        This invoice is no longer valid
                        {order.cancelled_at
                          ? ` (${new Date(order.cancelled_at).toLocaleDateString("en-GB", {
                              day: "2-digit", month: "short", year: "numeric",
                            })})`
                          : ""}
                        .
                      </div>
                    )}
                  </div>
                </div>

                {/* PAYMENT DETAILS — FIX 1: the pay QR is gone; the sheet always
                    carries the "open this invoice" QR, on screen and in the PDF,
                    with a full-screen button underneath it. */}
                <div className="mt-3 border border-gray-100 rounded-lg p-3 bg-gray-50/40">
                  <h4 className="text-[10px] font-extrabold text-[#0A2A66] uppercase tracking-wider mb-2">Payment Details</h4>
                  <div className="flex flex-row justify-between items-center gap-4">
                    <div className="text-[11px] text-gray-600 space-y-1 leading-snug">
                      <p className="font-bold text-gray-700 text-[12px]">{BANK_DETAILS.bank}</p>
                      <p><span className="text-gray-400">A/C Name:</span> {BANK_DETAILS.accountName}</p>
                      <p><span className="text-gray-400">A/C No.:</span> {BANK_DETAILS.accountNo}</p>
                      <p><span className="text-gray-400">Branch:</span> {BANK_DETAILS.branch}</p>
                    </div>

                    <div className="flex flex-col items-center flex-shrink-0">
                      {verifyQrUrl ? (
                        <img
                          src={verifyQrUrl}
                          alt="Scan to open this invoice online"
                          className="w-[78px] h-[78px] object-contain border border-gray-200 rounded bg-white p-0.5"
                          crossOrigin="anonymous"
                        />
                      ) : (
                        <div className="w-[78px] h-[78px] border border-dashed border-gray-300 rounded bg-white flex items-center justify-center text-[8px] text-gray-400 text-center leading-tight px-1">
                          QR loading…
                        </div>
                      )}
                      <p className="text-[8px] text-gray-500 text-center mt-1 leading-tight max-w-[92px]">
                        Scan to open this invoice online
                      </p>

                      {!isExporting && (
                        <button
                          onClick={openFullScreen}
                          className="print:hidden mt-1.5 text-[8.5px] font-bold text-[#0A2A66] hover:text-[#F26522] border border-[#0A2A66]/30 hover:border-[#F26522] rounded px-2 py-1 bg-white transition-colors flex items-center gap-1 whitespace-nowrap"
                        >
                          <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M4 8V4h4M20 8V4h-4M4 16v4h4m12-4v4h-4" />
                          </svg>
                          Full screen
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Spacer keeps the footer pinned to the bottom */}
                <div className="flex-1 min-h-[12px]"></div>

                {/* TERMS + SIGNATURE — seal always shown, overlaid, takes no space */}
                <div className="mt-3 flex flex-row gap-8">
                  <div className="w-7/12 text-left">
                    <h4 className="text-[10px] font-bold text-[#0A2A66] uppercase tracking-wider mb-2">Terms &amp; Conditions</h4>
                    <ul className="text-[9.5px] text-gray-500 leading-tight list-disc pl-3 space-y-1 m-0">
                      <li>This is a system-generated digital invoice and is valid with an authorized digital signature or stamp.</li>
                      <li>All payments are non-refundable and must be settled within the specified deadline.</li>
                      <li>Any billing discrepancy must be reported within 48 hours of receipt.</li>
                      <li>Paid amounts cannot be modified, transferred, or adjusted.</li>
                      <li>Late payments may incur applicable charges.</li>
                      <li>Customer and transaction information will be kept confidential.</li>
                      <li>This transaction is governed by the applicable laws of Nepal.</li>
                    </ul>
                  </div>

                  <div className="w-5/12 text-center flex flex-col items-center justify-end relative">
                    <img
                      src={STAMP_URL}
                      alt="Authorized seal"
                      className="absolute -top-8 left-0 h-[104px] w-[104px] object-contain mix-blend-multiply -rotate-12 opacity-75 pointer-events-none select-none z-20"
                      crossOrigin="anonymous"
                    />

                    <div className="relative h-14 flex justify-center items-end">
                      <img
                        src={SIGNATURE_URL}
                        alt="Director signature"
                        className="h-14 object-contain mix-blend-multiply relative z-30"
                        crossOrigin="anonymous"
                      />
                    </div>
                    <div className="w-full h-[1px] bg-gray-300 mt-2 mb-1"></div>
                    <p className="text-xs font-semibold text-[#0A2A66]">Authorized Signature</p>
                    <p className="text-[10px] text-gray-500">For {COMPANY.name}</p>
                  </div>
                </div>

                {/* FOOTER — always given a real slot at the bottom of the sheet
                    rather than relying on leftover flex space, so it never gets
                    clipped by the fixed-height A4 canvas above it. */}
                <div className="mt-2 pt-2 border-t border-gray-100 text-center space-y-0.5 flex-shrink-0">
                  <p className="text-[10px] text-gray-500 font-medium">
                    Thank you for choosing{" "}
                    <SheetLink href={COMPANY.websiteUrl} showIcon={false}>GyanHub</SheetLink>{" "}
                  </p>
                  <p className="text-[9px] text-gray-400">
                    This invoice data is securely stored in the GyanHub database and will not be shared with any third party without the client’s consent.
                  </p>
                  <p className="text-[9px] text-gray-400 tracking-widest">
                    REG NO: {COMPANY.regNo} &nbsp;|&nbsp; VAT NO: {COMPANY.vatNo}
                  </p>
                </div>
              </div>

              {/* FIX 5 — issued-at strip: created_at date + time on the left,
                  the verifying admin on the right. */}
              <div className="relative z-10 border-t border-gray-100 px-12 py-2.5 flex flex-row justify-between text-[8.5px] text-gray-400">
                <span>Issued on: {issuedAtDate} &nbsp;·&nbsp; {issuedAtTime}</span>
                <span>Created digitally by: {VERIFIED_BY}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}