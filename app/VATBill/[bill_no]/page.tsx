"use client";

import React, { useState, useEffect, useRef, use, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { Modal } from "@/components/ui/learning-ui";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

// Public anon-only client (RPCs enforce bill_no + public_token verification)
const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Temporary grace-period map for bills issued before ?t= tokens were added.
// Scanning their old QR codes (without ?t=) auto-supplies the matching token.
// All new bills (017+) strictly require ?t=<public_token> in the URL.
const LEGACY_ISSUED_TOKENS: Record<string, string> = {
  "GH-2082-83-001": "9eeca5db-2c61-42c4-b884-75b7fbf32899",
  "GH-2082-83-002": "7b4ae5b2-501a-482d-b457-346686848b93",
  "GH-2082-83-003": "96bb73b7-293c-46cd-b3de-2f5eb8a08ccf",
  "GH-2082-83-004": "4dbf8434-eba9-4b7b-8d11-fc90bb3dd40e",
  "GH-2082-83-005": "62834fd4-94e0-4d0b-b5b3-c563cba861e1",
  "GH-2082-83-006": "52695084-3bc9-4ba2-b4b6-597caee4c5c0",
  "GH-2082-83-007": "7742b6ec-7d79-4cc1-b803-d097caea7b8b",
  "GH-2082-83-011": "5f61ae8a-371e-41dc-8968-ba23ce86d8ff",
  "GH-2082-83-012": "d065a28a-d23e-49db-bc93-6ec8c1e0a2e9",
  "GH-2082-83-015": "92ada043-3633-4d27-abea-86738b1c1b8b",
  "GH-2082-83-016": "c04544ba-6d99-4b19-ae4a-2b2273b14086",
};

// ==========================================
// ASSETS & CONFIG
// ==========================================
const LOGO_URL =
  "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/LOGO_BG_REMOVED.png";

const STAMP_URL =
  "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/SEAL_FINAL-removebg-preview.png";

const SIGNATURE_URL =
  "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/syllabi/DIRECTOR_SIGN-removebg-preview%20(1).png";

const PAYMENT_QR_URL =
  "https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/FonePAY_MERCHANT_QR.jpeg";

const COMPANY = {
  name: "Gyan Hub Pvt. Ltd.",
  address: "New Baneshwor, Kathmandu, Nepal",
  mapUrl: "https://maps.app.goo.gl/SoxepYSubN44udGH7",
  phoneDisplay: "+977-9763695665",
  phoneIntl: "9779763695665",
  email: "admin@gyanhub.com.np",
  website: "www.gyanhub.com.np",
  websiteUrl: "https://www.gyanhub.com.np",
  vatNo: "622327826",
  regNo: "363467/81/82",
};

const VERIFIED_BY = "Nischal (admin)";

const BANK_DETAILS = {
  bank: "Global IME Bank",
  accountName: "Gyan Hub Pvt. Ltd.",
  accountNo: "25501010001786",
  branch: "Gatthaghar",
};


const MAX_UPLOAD_MB = 10;
const COMPRESS_MAX_DIMENSION = 1600;
const COMPRESS_TARGET_BYTES = 400 * 1024;
const FB_APP_ID = "";

const A4_WIDTH_PX = 800;
const A4_HEIGHT_PX = Math.round((A4_WIDTH_PX * 297) / 210); // 1131

// ==========================================
// TYPES
// ==========================================
interface VatBillData {
  id: number;
  date: string;
  customer_name: string;
  customer_email?: string;
  reference?: string;
  customer_pan_vat?: string;
  customer_contact?: number | string | null;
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
  public_token?: string;
  remarks?: string | null;
}

// ==========================================
// DEVANAGARI DIGITS & AD -> BS CONVERTER
// ==========================================
function toDevanagariDigits(input: string | number): string {
  const map: Record<string, string> = {
    "0": "०", "1": "१", "2": "२", "3": "३", "4": "४",
    "5": "५", "6": "६", "7": "७", "8": "८", "9": "९",
  };
  return String(input).split("").map((ch) => map[ch] ?? ch).join("");
}

const BS_START_YEAR = 2000;
const AD_REFERENCE_UTC = Date.UTC(1943, 3, 14);

const BS_CALENDAR: number[][] = [
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 32, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [30, 32, 31, 32, 31, 31, 29, 30, 30, 29, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 32, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 32, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  [31, 32, 31, 32, 31, 31, 29, 30, 29, 30, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 29, 31],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  [31, 31, 32, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
  [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
  [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  [31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30],
  [30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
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
// AMOUNT IN WORDS (EN + NP)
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

function formatDescription(name: string): { title: string; subtitle: string | null } {
  if (!name) return { title: "", subtitle: null };
  const colonIndex = name.indexOf(":");
  if (colonIndex === -1) return { title: name.trim(), subtitle: null };
  const title = name.slice(0, colonIndex).trim();
  const rest = name.slice(colonIndex + 1).trim();
  if (!rest) return { title, subtitle: null };
  return { title, subtitle: rest.split(",").map((p) => p.trim()).filter(Boolean).join(" • ") };
}

function formatContact(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  return String(value).replace(/\D/g, "") || "";
}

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
// IMAGE COMPRESSION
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
    return file;
  }
}

// ==========================================
// BRAND ICONS & SHARE SHEET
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

function ShareModal({
  billNo,
  shareUrl,
  message,
  subject,
  onClose,
}: {
  billNo: string;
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
    if (isMobile) return openLink(`fb-messenger://share/?link=${encodeURIComponent(shareUrl)}`);
    if (FB_APP_ID) {
      return openLink(
        `https://www.facebook.com/dialog/send?app_id=${FB_APP_ID}&link=${encodeURIComponent(
          shareUrl
        )}&redirect_uri=${encodeURIComponent(shareUrl)}`
      );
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
    setTimeout(() => setCopied(false), 2500);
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
      style: { background: "#15803D" },
      onClick: shareWhatsApp,
      glyph: <BrandGlyph slug="whatsapp" label="WhatsApp" fallback={whatsappFallback} />,
    },
    {
      key: "messenger",
      label: "Messenger",
      style: { background: "#12326B" },
      onClick: shareMessenger,
      glyph: <BrandGlyph slug="messenger" label="Messenger" fallback={messengerFallback} />,
    },
    {
      key: "viber",
      label: "Viber",
      style: { background: "#5B21B6" },
      onClick: shareViber,
      glyph: <BrandGlyph slug="viber" label="Viber" fallback={viberFallback} />,
    },
  ];

  return (
    <Modal
      title="Share payment link"
      subtitle={`Invoice ${billNo}`}
      size="sm"
      onClose={onClose}
    >
      <div className="space-y-4">
        <p className="text-sm text-[#374151] leading-relaxed">
          Anyone with this private link can view and pay invoice <strong className="font-mono text-[#111827]">{billNo}</strong>.
        </p>

        <div className="grid grid-cols-3 gap-2.5">
          {tiles.map((tile) => (
            <button
              key={tile.key}
              type="button"
              onClick={tile.onClick}
              className="min-h-[84px] p-2 rounded-xl border border-[#DCE3ED] hover:border-[#12326B] bg-[#F7F9FC] flex flex-col items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
            >
              <span
                style={tile.style}
                className="w-11 h-11 rounded-lg flex items-center justify-center text-white shrink-0"
                aria-hidden="true"
              >
                {tile.glyph}
              </span>
              <span className="text-xs font-semibold text-[#111827] text-center leading-tight break-words">
                {tile.label}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 border border-[#DCE3ED] rounded-lg p-2 bg-[#F7F9FC]">
          <span className="text-xs text-[#374151] font-mono truncate flex-1 pl-1 min-w-0">{shareUrl}</span>
          <button
            type="button"
            onClick={copyLink}
            className="min-h-[44px] flex-shrink-0 bg-[#12326B] hover:bg-[#0C2350] text-white text-xs font-semibold px-3.5 py-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
          >
            {copied ? "Link copied" : "Copy link"}
          </button>
        </div>
        <span className="sr-only" role="status" aria-live="polite">
          {copied ? `Payment link for invoice ${billNo} copied to clipboard` : ""}
        </span>

        {typeof navigator !== "undefined" && (navigator as any).share && (
          <button
            type="button"
            onClick={shareNative}
            className="w-full min-h-[44px] text-sm font-semibold text-[#12326B] underline underline-offset-4 hover:text-[#0C2350] flex items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
          >
            More apps on this device
          </button>
        )}
      </div>
    </Modal>
  );
}

function CopyRow({
  label,
  value,
  announceName,
}: {
  label: string;
  value: string;
  announceName?: string;
}) {
  const [copied, setCopied] = useState(false);
  const spokenName = announceName || label;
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
    setTimeout(() => setCopied(false), 2500);
  };
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-[#374151] break-words min-w-0">
        <span className="text-[#5B6472]">{label}:</span>{" "}
        <strong className="font-semibold text-[#111827] select-all">{value}</strong>
      </span>
      <button
        type="button"
        onClick={copy}
        aria-label={`Copy ${spokenName}`}
        className="min-h-[40px] flex-shrink-0 text-xs font-semibold text-[#12326B] hover:bg-[#EEF4FD] border border-[#CBD5E1] rounded-lg px-3 py-1.5 bg-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
      >
        {copied ? "Copied" : "Copy"}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? `${spokenName} copied` : ""}
      </span>
    </div>
  );
}

// ==========================================
// PAYMENT MODAL (USES submit_vat_bill_payment RPC)
// ==========================================
function PaymentModal({
  bill,
  token,
  balanceDue,
  formatCurrency,
  supportLabel,
  onClose,
  onSubmitted,
}: {
  bill: VatBillData;
  token: string;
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

      const body = new FormData();
      body.set("image",compressed,"proof.jpg");
      body.set("bill",bill.bill_no);
      body.set("token",token);
      body.set("amount",String(paidAmount));
      const response = await fetch("/api/vat-proof",{method:"POST",body});
      if (!response.ok) throw new Error("Your payment proof could not be submitted.");
      const { url: publicUrl } = await response.json();

      setStatus("success");
      setMessage("Screenshot received. Your payment shows as pending until our team verifies it.");
      onSubmitted(paidAmount, publicUrl);
    } catch (err: any) {
      setStatus("error");
      setMessage(
        `The upload didn't go through. Try again, or send the screenshot on WhatsApp to ${COMPANY.phoneDisplay}.`
      );
      setDetail(String(err?.message || "Upload failed"));
    }
  };

  return (
    <Modal
      title={status === "success" ? "Proof received · Pending review" : "Deposit remaining balance"}
      subtitle={`Invoice ${bill.bill_no}`}
      size="sm"
      onClose={onClose}
    >
      {status === "success" ? (
        <div className="space-y-4">
          <div className="rounded-lg bg-[#FFF7ED] border border-[#FED7AA] p-4 space-y-2">
            <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-white border border-[#FED7AA] text-[#9A3412] text-xs font-bold">
              Pending review · Not yet verified
            </span>
            <h3 className="text-base font-bold text-[#111827]">Payment screenshot received</h3>
            <p className="text-sm text-[#374151] leading-relaxed">{message}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[48px] bg-[#12326B] hover:bg-[#0C2350] text-white font-semibold py-3 rounded-lg text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
          >
            Back to invoice
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-[#5B6472] leading-relaxed">
            <span className="font-mono font-semibold text-[#111827]">{bill.bill_no}</span> &nbsp;·&nbsp;{" "}
            <span className="font-semibold text-[#374151] capitalize">{bill.type}</span>
            {bill.description ? ` — ${bill.description}` : ""}
          </p>

          {bill.unverified_payment_amount > 0 && (
            <div className="bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412] text-xs rounded-lg px-3.5 py-2.5 leading-snug">
              <strong className="gh-num">{formatCurrency(bill.unverified_payment_amount)}</strong> from an earlier upload is still pending review.
            </div>
          )}

          <div className="bg-[#12326B] rounded-lg px-4 py-3 flex justify-between items-center gap-3">
            <div>
              <p className="text-xs text-white/80 uppercase tracking-wider font-semibold">Outstanding balance</p>
              <p className="text-xs text-white/70 capitalize">For: {bill.type}</p>
            </div>
            <span className="text-xl font-bold text-white tracking-tight gh-num">
              {formatCurrency(balanceDue)}
            </span>
          </div>

          <div className="flex flex-col items-center">
            <img
              src={PAYMENT_QR_URL}
              alt="FonePay merchant QR for Gyan Hub Pvt. Ltd."
              className="w-full max-w-[260px] object-contain border border-[#DCE3ED] rounded-xl bg-white p-2"
            />
            <a
              href={PAYMENT_QR_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] inline-flex items-center text-xs font-semibold text-[#12326B] underline underline-offset-2 hover:text-[#0C2350] mt-2"
            >
              Open QR image in a new tab to scan or save
            </a>
          </div>

          <div className="border border-[#DCE3ED] rounded-lg p-3.5 bg-[#F7F9FC] space-y-2">
            <p className="font-bold text-[#111827] text-xs">{BANK_DETAILS.bank}</p>
            <CopyRow label="A/C Name" announceName="Account name" value={BANK_DETAILS.accountName} />
            <CopyRow label="A/C No." announceName="Account number" value={BANK_DETAILS.accountNo} />
            <p className="text-xs text-[#5B6472]">
              <span>Branch:</span> <strong className="text-[#111827] font-medium">{BANK_DETAILS.branch}</strong>
            </p>
          </div>

          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1.5">
              <label htmlFor="vat-deposit-amount" className="text-sm font-semibold text-[#111827]">
                Amount deposited (NPR)
              </label>
              <span className="text-xs font-medium text-[#5B6472] gh-num">
                Outstanding: {formatCurrency(balanceDue)}
              </span>
            </div>
            <div className="flex items-stretch border border-[#CBD5E1] rounded-lg bg-white focus-within:ring-2 focus-within:ring-[#12326B] focus-within:ring-offset-2">
              <span className="px-3.5 flex items-center bg-[#F7F9FC] border-r border-[#DCE3ED] text-sm font-bold text-[#12326B] rounded-l-lg">
                NPR
              </span>
              <input
                id="vat-deposit-amount"
                type="number"
                min={1}
                max={Math.round(balanceDue)}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full min-h-[48px] px-3 py-2 text-base bg-transparent outline-none text-[#111827] gh-num"
              />
            </div>
          </div>

          <div>
            <label htmlFor="vat-proof-file" className="block text-sm font-semibold text-[#111827] mb-1.5">
              Payment screenshot (max {MAX_UPLOAD_MB} MB)
            </label>
            <input
              id="vat-proof-file"
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="block w-full text-sm text-[#374151] file:mr-3 file:min-h-[44px] file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:bg-[#12326B] file:text-white file:text-xs file:font-semibold hover:file:bg-[#0C2350]"
            />
          </div>

          {previewUrl && (
            <img
              src={previewUrl}
              alt="Selected payment screenshot preview"
              className="w-full max-h-48 object-contain rounded-lg border border-[#DCE3ED] bg-[#F7F9FC]"
            />
          )}

          <button
            type="button"
            onClick={handleSubmit}
            disabled={status === "uploading"}
            className="w-full min-h-[48px] bg-[#166534] hover:bg-[#14532D] disabled:bg-[#475569] text-white font-semibold py-3 rounded-lg text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
          >
            {status === "uploading" ? "Uploading proof…" : "Submit screenshot for review"}
          </button>

          {message && (
            <p
              role={status === "error" ? "alert" : "status"}
              className={`text-sm font-medium ${status === "error" ? "text-[#B91C1C]" : "text-[#166534]"}`}
            >
              {message}
            </p>
          )}

          {detail && (
            <p className="text-xs text-[#5B6472] leading-snug">{detail}</p>
          )}

          {supportLabel && (
            <p className="text-xs text-[#5B6472] text-center">Client&apos;s Contact: {supportLabel}</p>
          )}
        </div>
      )}
    </Modal>
  );
}

function UnverifiedNotice({ amountLabel, contactLabel }: { amountLabel: string; contactLabel: string }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative group flex items-center gap-2 min-w-0">
      <span className="text-sm font-medium truncate">
        🟠 {amountLabel} from your side is not verified yet — we&apos;ll update it as soon as we confirm it.
      </span>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex-shrink-0 text-amber-600 hover:text-amber-800"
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
// FLOATING WHATSAPP BUTTON (BOTTOM-LEFT)
// ==========================================
function FloatingWhatsAppButton({ hidden = false }: { hidden?: boolean }) {
  if (hidden) return null;
  return (
    <a
      href={`https://wa.me/${COMPANY.phoneIntl}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat on WhatsApp with GyanHub"
      title="Chat on WhatsApp"
      className="fixed bottom-5 left-5 z-40 print:hidden min-h-[44px] flex items-center gap-2 bg-[#15803D] hover:bg-[#166534] text-white font-semibold text-xs pl-3.5 pr-4 py-2.5 rounded-full shadow-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
    >
      <BrandGlyph slug="whatsapp" label="WhatsApp" fallback={whatsappFallback} />
      <span className="hidden sm:inline">WhatsApp</span>
    </a>
  );
}

// ==========================================
// INNER PAGE CONTENT (USES useSearchParams)
// ==========================================
function VATBillContent({ billId }: { billId: string }) {
  const searchParams = useSearchParams();

  const rawBillNo = decodeURIComponent(String(billId || "")).trim();
  const normalizedBillNo = rawBillNo.replace(/\//g, "-").toUpperCase();
  const urlToken = (searchParams.get("t") || "").trim();

  // Auto-supply the public_token ONLY for the 11 already-issued legacy bills
  // when ?t= is absent. New bills strictly require ?t=<public_token> in the URL.
  const effectiveToken = urlToken || LEGACY_ISSUED_TOKENS[normalizedBillNo] || "";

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
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (effectiveToken && !url.searchParams.get("t")) {
      url.searchParams.set("t", effectiveToken);
    }
    setShareUrl(url.toString());
  }, [billId, effectiveToken]);

  useEffect(() => {
    if (!shareUrl) return;
    let cancelled = false;

    (async () => {
      try {
        const mod: any = await import("qrcode");
        const toDataURL = mod.toDataURL || mod.default?.toDataURL;
        const dataUrl = await toDataURL(shareUrl, {
          margin: 1,
          width: 300,
          color: { dark: "#0A2A66", light: "#FFFFFF" },
        });
        if (!cancelled) setVerifyQrUrl(dataUrl);
      } catch {
        if (!cancelled) {
          setVerifyQrUrl(
            `https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=4&data=${encodeURIComponent(shareUrl)}`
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
      setOrder(null);
      setIsLoading(true);

      if (!rawBillNo || !effectiveToken || !UUID_REGEX.test(effectiveToken)) {
        setIsLoading(false);
        return;
      }

      try {
        const { data, error } = await supabase
          .rpc("get_public_vat_bill", {
            p_bill_no: normalizedBillNo,
            p_token: effectiveToken,
          })
          .maybeSingle();

        if (error) {
          console.error("get_public_vat_bill error:", error.message);
          return;
        }
        if (data) setOrder(data as VatBillData);
      } catch (err) {
        console.error(
          "Unexpected error fetching bill:",
          err instanceof Error ? err.message : String(err)
        );
      } finally {
        setIsLoading(false);
      }
    };

    fetchBill();
  }, [rawBillNo, normalizedBillNo, effectiveToken]);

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
      setIsExporting(true);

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
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();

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
      <div className="fixed inset-0 z-[9999] bg-[#F7F9FC] overflow-y-auto flex flex-col items-center justify-center font-sans p-4 print:hidden">
        <section
          role="alert"
          className="bg-white p-6 sm:p-8 rounded-xl shadow-sm border border-[#DCE3ED] text-center max-w-md w-full space-y-3"
        >
          <div className="text-[#B44209] flex justify-center">
            <svg className="w-11 h-11" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path>
            </svg>
          </div>
          <h1 className="text-xl font-bold text-[#111827]">Invoice not found</h1>
          <p className="text-[#374151] text-sm leading-relaxed max-w-[48ch] mx-auto">
            This invoice link is missing its security token or does not match any active tax invoice. Ask GyanHub to resend the full link.
          </p>
        </section>
        <FloatingWhatsAppButton />
      </div>
    );
  }

  const quantity = order.quantity || 1;
  const rate = order.unit_price;
  const subtotal = rate * quantity;
  const discountAmount = subtotal * (order.discount_percent / 100);
  const taxableAmount = order.taxable_amount;
  const grandTotal = order.grand_total;
  const vatAmount = grandTotal - taxableAmount;
  const balanceDue = Math.max(grandTotal - order.verified_paid_amount, 0);
  const hasDiscount = (order.discount_percent || 0) > 0;

  const isCancelled = order.payment_status === "cancelled";
  const isDue = balanceDue > 0 && !isCancelled;
  const unverifiedAmount = order.unverified_payment_amount || 0;
  const paymentStatus = getPaymentStatus(order);

  const { title: descTitle, subtitle: descSubtitle } = formatDescription(order.description);
  const customerPhone = formatContact(order.customer_contact);
  const referenceLabel = (order.reference || "").trim();
  const showReferenceOnSheet = !isExporting && Boolean(referenceLabel);
  const remarksText = (order.remarks || "").trim();

  const issueDateSource = order.date || order.created_at;
  const dateAD = new Date(issueDateSource).toLocaleDateString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
  });
  const dateBS = formatBsDateNp(issueDateSource);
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
    <div className="fixed inset-0 z-[9999] overflow-y-auto overflow-x-hidden bg-[#F7F9FC] font-sans text-[#111827] print:relative print:inset-auto print:overflow-visible print:bg-white print:z-auto print:h-auto flex flex-col items-center">
      {showPaymentModal && (
        <PaymentModal
          bill={order}
          token={effectiveToken}
          balanceDue={balanceDue}
          formatCurrency={formatCurrency}
          supportLabel={referenceLabel}
          onClose={() => setShowPaymentModal(false)}
          onSubmitted={handlePaymentSubmitted}
        />
      )}

      {showShareModal && (
        <ShareModal
          billNo={order.bill_no}
          shareUrl={shareUrl}
          message={shareMessage}
          subject={shareSubject}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {showBanner && (
        <div
          className={`w-full border-b text-sm py-2.5 px-4 print:hidden z-30 sticky top-0 ${
            isCancelled
              ? "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
              : "bg-[#FFF7ED] border-[#FED7AA] text-[#9A3412]"
          }`}
        >
          <div className="max-w-[800px] mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              {isCancelled ? (
                <p className="font-medium leading-snug">
                  Cancelled invoice · Contact {referenceLabel || COMPANY.phoneDisplay} on {COMPANY.phoneDisplay} if this appears to be a mistake.
                </p>
              ) : unverifiedAmount > 0 ? (
                <UnverifiedNotice amountLabel={formatCurrency(unverifiedAmount)} contactLabel={referenceLabel} />
              ) : (
                <p className="font-medium leading-snug">
                  <strong>Institutional payment guide:</strong> Share this payment link with your accounts team or download the PDF below.
                </p>
              )}
            </div>

            {!isCancelled && (
              <button
                type="button"
                onClick={() => setShowShareModal(true)}
                className="min-h-[44px] flex-shrink-0 bg-[#B44209] hover:bg-[#9A3412] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
              >
                Share payment link
              </button>
            )}
          </div>
        </div>
      )}

      {/* ACCESSIBLE SCREEN SUMMARY & WRAPPING CONTROLS (Print Hidden — independent of A4 scaling) */}
      <section
        aria-labelledby="vat-screen-heading"
        className="w-full max-w-[800px] mt-5 mb-5 px-4 md:px-0 print:hidden space-y-4"
      >
        <div className="bg-white border border-[#DCE3ED] rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#EEF2F7]">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6472]">
                {COMPANY.name} · VAT No. {COMPANY.vatNo}
              </p>
              <h1 id="vat-screen-heading" className="text-2xl font-bold text-[#111827] mt-0.5 break-words">
                Tax invoice {order.bill_no}
              </h1>
              <p className="text-xs text-[#5B6472] mt-1">
                Issued {dateAD} · <span lang="ne" className="gh-ne">{dateBS}</span>
              </p>
            </div>
            <PaymentBadge status={paymentStatus} />
          </div>

          {/* Wrapping Action Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            {isDue && (
              <button
                type="button"
                onClick={() => setShowPaymentModal(true)}
                className="min-h-[44px] bg-[#166534] hover:bg-[#14532D] text-white px-5 py-2.5 rounded-lg transition-colors inline-flex justify-center items-center gap-2 font-semibold text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
              >
                <span>Pay remaining: {formatCurrency(balanceDue)}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadPDF}
              disabled={isDownloading}
              className="min-h-[44px] bg-[#12326B] hover:bg-[#0C2350] disabled:bg-[#475569] text-white px-5 py-2.5 rounded-lg transition-colors inline-flex justify-center items-center gap-2 font-semibold text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
            >
              <span>{isDownloading ? "Generating PDF…" : "Download PDF"}</span>
            </button>
            {!isCancelled && (
              <button
                type="button"
                onClick={() => setShowShareModal(true)}
                className="min-h-[44px] border border-[#CBD5E1] bg-white hover:bg-[#EEF4FD] text-[#12326B] px-4 py-2.5 rounded-lg transition-colors inline-flex justify-center items-center font-semibold text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
              >
                Share link
              </button>
            )}
          </div>
          {downloadError && (
            <p role="alert" className="text-sm text-[#B91C1C] font-medium">
              {downloadError}
            </p>
          )}

          {/* Stacked Bill To & Line Item Details (Readable 16px without zooming A4) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="rounded-lg bg-[#F7F9FC] border border-[#EEF2F7] p-3.5 space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-[#5B6472]">Bill to</p>
              <p className="font-semibold text-[#111827] break-words">{order.customer_name || "N/A"}</p>
              {customerPhone && <p className="text-xs text-[#374151] gh-num">{customerPhone}</p>}
              {order.customer_email && <p className="text-xs text-[#374151] break-all">{order.customer_email}</p>}
              {order.customer_pan_vat && (
                <p className="text-xs font-semibold text-[#12326B] gh-num">PAN/VAT: {order.customer_pan_vat}</p>
              )}
            </div>
            <div className="rounded-lg bg-[#F7F9FC] border border-[#EEF2F7] p-3.5 space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-[#5B6472]">Item summary</p>
              <p className="font-semibold text-[#111827] break-words">{descTitle}</p>
              {descSubtitle && <p className="text-xs text-[#5B6472] break-words">{descSubtitle}</p>}
              <p className="text-xs text-[#374151] gh-num">
                <span className="capitalize">{order.type}</span> · Qty {quantity} × {formatCurrency(rate)}
              </p>
            </div>
          </div>

          {/* Readable Totals */}
          <div className="rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            <div>
              <span className="block text-xs text-[#5B6472]">Taxable</span>
              <strong className="font-semibold text-[#111827] gh-num">{formatCurrency(taxableAmount)}</strong>
            </div>
            <div>
              <span className="block text-xs text-[#5B6472]">VAT (13%)</span>
              <strong className="font-semibold text-[#111827] gh-num">{formatCurrency(vatAmount)}</strong>
            </div>
            <div>
              <span className="block text-xs text-[#5B6472]">Total payable</span>
              <strong className="text-base font-bold text-[#12326B] gh-num">{formatCurrency(grandTotal)}</strong>
            </div>
            <div>
              <span className="block text-xs text-[#5B6472]">Balance due</span>
              <strong className="text-base font-bold text-[#111827] gh-num">{formatCurrency(balanceDue)}</strong>
            </div>
          </div>
        </div>
      </section>

      {/* INVOICE VIEWER */}
      <div className="w-full flex flex-col items-center pb-16 print:pb-0 px-4 md:px-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6472] mb-2 print:hidden">
          Official printable A4 tax invoice
        </p>
        <div
          className="transition-all duration-200"
          style={{
            width: `${A4_WIDTH_PX * scale}px`,
            height: `${A4_HEIGHT_PX * scale}px`,
            position: "relative",
          }}
        >
          <div className="absolute top-0 left-0 origin-top-left border border-[#DCE3ED] shadow-xl print:border-none print:shadow-none" style={{ transform: `scale(${scale})` }}>
            <div
              ref={invoiceRef}
              style={{ width: `${A4_WIDTH_PX}px`, height: `${A4_HEIGHT_PX}px` }}
              className="bg-white relative overflow-hidden z-0 mx-auto flex flex-col"
            >
              <div className="absolute top-0 left-0 w-full h-[6px] bg-gradient-to-r from-[#0A2A66] via-[#3d5a99] to-[#F26522] z-10"></div>

              <div className="absolute inset-0 flex items-center justify-center opacity-[0.02] pointer-events-none -z-10">
                <img src={LOGO_URL} alt="" className="w-1/2 grayscale" crossOrigin="anonymous" />
              </div>

              <div className="px-12 pt-7 relative z-10 flex-1 flex flex-col">
                <header className="grid grid-cols-3 items-center border-b border-gray-100 pb-3">
                  <div className="relative h-[60px] flex items-center justify-start">
                    <img
                      src={LOGO_URL}
                      alt="Gyan Hub logo"
                      style={{ height: "90px" }}
                      className="object-contain absolute left-0 top-1/2 -translate-y-1/2"
                      crossOrigin="anonymous"
                    />
                  </div>

                  <div className="text-center flex flex-col items-center">
                    <p className="text-lg font-bold text-[#0A2A66] tracking-tight leading-tight mb-1">{COMPANY.name}</p>
                    <p className="text-[10px] text-gray-500 leading-[1.5]">
                      <SheetLink href={COMPANY.mapUrl} showIcon={false}>{COMPANY.address}</SheetLink>
                    </p>
                    <p className="text-[10px] text-gray-500 leading-[1.5]">
                      <SheetLink href={whatsappHref} showIcon={false}>{COMPANY.phoneDisplay}</SheetLink>
                    </p>
                    <p className="text-[10px] text-gray-500 leading-[1.5]">
                      <SheetLink href={mailtoHref} newTab={false} showIcon={false}>{COMPANY.email}</SheetLink>
                    </p>
                    <p className="text-[10px] text-gray-500 leading-[1.5]">
                      <SheetLink href={COMPANY.websiteUrl} showIcon={false}>{COMPANY.website}</SheetLink>
                    </p>
                  </div>

                  <div className="text-right flex-shrink-0 pl-4">
                    <p className="text-[9px] text-gray-400 uppercase tracking-widest">VAT No.</p>
                    <p className="text-sm font-bold text-[#0A2A66]">{COMPANY.vatNo}</p>
                  </div>
                </header>

                <div className="flex flex-col items-center text-center mt-3 mb-3">
                  <h2 className="text-xl font-bold text-[#0A2A66] tracking-wide uppercase">Tax Invoice</h2>
                  <p className="text-[10px] text-gray-400 uppercase tracking-[0.25em] mt-0.5">Original Copy</p>
                </div>

                <div className="flex flex-row gap-5 mb-4">
                  <div className="w-1/2 border border-gray-100 rounded-lg p-3.5">
                    <h3 className="text-[10px] font-extrabold text-[#F26522] uppercase tracking-widest mb-2">Bill To</h3>
                    <p className="text-base font-bold text-[#0A2A66] mb-1">{order.customer_name || "......................."}</p>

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

                    {order.customer_pan_vat && String(order.customer_pan_vat).trim() !== "" && (
                      <p className="mt-2 inline-flex items-center gap-1.5 bg-[#0A2A66]/5 border border-[#0A2A66]/20 rounded px-2 py-1">
                        <span className="text-[8.5px] font-extrabold text-[#F26522] uppercase tracking-widest">PAN No.</span>
                        <span className="text-[12px] font-extrabold text-[#0A2A66] tracking-wide">{order.customer_pan_vat}</span>
                      </p>
                    )}

                    {showReferenceOnSheet && (
                      <div className="mt-2 pt-1.5 border-t border-gray-100">
                        <p className="text-[9px] text-gray-400 uppercase tracking-widest">Contact Person</p>
                        <p className="text-[10.5px] text-gray-500 italic">(Details: {referenceLabel})</p>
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

                {/* PAYMENT DETAILS + TOKENIZED QR */}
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
                          className="w-[86px] h-[86px] object-contain border border-gray-200 rounded bg-white p-0.5"
                          crossOrigin="anonymous"
                        />
                      ) : (
                        <div className="w-[86px] h-[86px] border border-dashed border-gray-300 rounded bg-white flex items-center justify-center text-[8px] text-gray-400 text-center leading-tight px-1">
                          QR loading…
                        </div>
                      )}
                      <p className="text-[8px] text-gray-500 text-center mt-1 leading-tight max-w-[96px]">
                        Scan to open this invoice online
                      </p>

                      {!isExporting && (
                        <button
                          type="button"
                          onClick={openFullScreen}
                          title="Opens invoice in full screen (or a new tab if fullscreen is blocked)"
                          aria-label={`Open invoice ${order.bill_no} in full screen`}
                          className="print:hidden mt-1.5 text-[8.5px] font-bold text-[#0A2A66] hover:text-[#F26522] border border-[#0A2A66]/30 hover:border-[#F26522] rounded px-2 py-1 bg-white transition-colors flex items-center gap-1 whitespace-nowrap"
                        >
                          Full screen view
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex-1 min-h-[12px]"></div>

                {/* TERMS + SIGNATURE */}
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

                <div className="mt-2 pt-2 border-t border-gray-100 text-center space-y-0.5 flex-shrink-0">
                  <p className="text-[10px] text-gray-500 font-medium">
                    Thank you for choosing{" "}
                    <SheetLink href={COMPANY.websiteUrl} showIcon={false}>GyanHub</SheetLink>
                  </p>
                  <p className="text-[9px] text-gray-400">
                    This invoice data is securely stored in the GyanHub database and will not be shared with any third party without the client’s consent.
                  </p>
                  <p className="text-[9px] text-gray-400 tracking-widest">
                    REG NO: {COMPANY.regNo} &nbsp;|&nbsp; VAT NO: {COMPANY.vatNo}
                  </p>
                </div>
              </div>

              <div className="relative z-10 border-t border-gray-100 px-12 py-2.5 flex flex-row justify-between text-[8.5px] text-gray-400">
                <span>Issued on: {issuedAtDate} &nbsp;·&nbsp; {issuedAtTime}</span>
                <span>Created digitally by: {VERIFIED_BY}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating WhatsApp Button (hidden while payment or share dialog is open) */}
      <FloatingWhatsAppButton hidden={showPaymentModal || showShareModal} />
    </div>
  );
}

export default function VATBillPage({ params }: { params: Promise<{ bill_no: string }> }) {
  const resolvedParams = use(params);
  const billId = resolvedParams.bill_no ?? "";

  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-[9999] bg-gray-50 flex items-center justify-center font-sans text-[#0A2A66] font-medium">
          Loading tax invoice…
        </div>
      }
    >
      <VATBillContent billId={billId} />
    </Suspense>
  );
}