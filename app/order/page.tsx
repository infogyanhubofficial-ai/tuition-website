"use client";

import React, { useState, useEffect, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { ensureGuestSession } from "@/lib/ensure-guest-session";
import { createClient } from "@/lib/supabase/client";
import { Modal, Logo } from "@/components/ui/learning-ui";
import {
  ArrowLeft,
  Lock,
  ShieldCheck,
  CheckCircle2,
  Info,
  User,
  Mail,
  Phone,
  Loader2,
  UploadCloud,
  FileCheck,
  Receipt,
  GraduationCap,
  FileText,
  Sparkles,
  PlayCircle,
  MessageCircle,
  Tag,
  Users,
  AlertCircle,
  Clock,
} from "lucide-react";

// --- TYPES ---
type OrderMode = "cv_phone" | "badge" | "course" | "physical_course" | "recording" | "unknown";

// --- HELPERS ---
function convertOrderType(orderType: string): OrderMode {
  if (!orderType) return "unknown";
  const lowerCaseType = orderType.toLowerCase();

  if (lowerCaseType === "online course" || lowerCaseType === "enrollment") return "course";
  if (lowerCaseType === "offline course" || lowerCaseType === "physical class") return "physical_course";
  if (lowerCaseType === "recording") return "recording";
  if (lowerCaseType.includes("verification") || lowerCaseType.includes("badge") || lowerCaseType.includes("batch")) return "badge";
  if (lowerCaseType.includes("tutoring") || lowerCaseType.includes("cv") || lowerCaseType.includes("phone")) return "cv_phone";

  return "unknown";
}

function getModeFromUrl(urlType: string, requestType: string, orderTypeParam: string): OrderMode {
  if (urlType === "recording") return "recording";
  if (
    orderTypeParam === "offline course" ||
    orderTypeParam === "physical class"
  )
    return "physical_course";

  if (
    orderTypeParam.includes("course") ||
    requestType === "course" ||
    orderTypeParam === "online course"
  )
    return "course";

  if (
    orderTypeParam.includes("verif") ||
    orderTypeParam.includes("batch") ||
    orderTypeParam.includes("badge")
  )
    return "badge";

  if (
    requestType === "cv" ||
    requestType === "phone" ||
    orderTypeParam === "tutoring"
  )
    return "cv_phone";

  return "unknown";
}

// --- IMAGE COMPRESSION UTILITY ---
const compressImage = (file: File): Promise<File> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new window.Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Failed to get canvas context'));

        const MAX_WIDTH = 1200;
        const MAX_HEIGHT = 1200;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }

        canvas.width = width;
        canvas.height = height;
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (!blob || blob.type !== "image/webp" || blob.size > 4_000_000) {
              reject(new Error("Unable to prepare a valid payment screenshot."));
              return;
            }

            const newFileName = file.name.replace(/\.[^/.]+$/, ".webp");
            resolve(
              new File([blob], newFileName, {
                type: "image/webp",
                lastModified: Date.now(),
              })
            );
          },
          'image/webp',
          0.8
        );
      };
      img.onerror = (error) => reject(error);
    };
    reader.onerror = (error) => reject(error);
  });
};

const normalizeOrderType = (orderType: string) => {
  switch (orderType) {
    case "Offline Course":
      return "Physical Class";
    default:
      return orderType;
  }
};

function PreparingCheckoutSkeleton() {
  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#111827]">
      <header className="bg-white border-b border-[#DCE3ED] px-4 md:px-8 h-16 flex items-center justify-between">
        <Logo compact />
        <div className="flex items-center gap-2 text-sm font-semibold text-[#12326B]">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          <span role="status" aria-live="polite">Preparing secure checkout…</span>
        </div>
      </header>
      <div className="max-w-6xl mx-auto px-4 md:px-8 py-8">
        <div className="mb-6">
          <h1 className="text-xl font-bold text-[#111827]">Preparing secure checkout</h1>
          <p className="text-sm text-[#5B6472] mt-1">
            Verifying your order reference and authorized payment amount…
          </p>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8" aria-hidden="true">
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white border border-[#DCE3ED] rounded-xl p-6 space-y-4">
              <div className="h-5 w-44 rounded bg-[#E2E8F0] animate-pulse" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="h-12 rounded-lg bg-[#EEF2F7] animate-pulse" />
                <div className="h-12 rounded-lg bg-[#EEF2F7] animate-pulse" />
              </div>
              <div className="h-12 rounded-lg bg-[#EEF2F7] animate-pulse" />
            </div>
            <div className="bg-white border border-[#DCE3ED] rounded-xl p-6 space-y-4">
              <div className="h-5 w-40 rounded bg-[#E2E8F0] animate-pulse" />
              <div className="h-52 rounded-lg bg-[#EEF2F7] animate-pulse" />
            </div>
          </div>
          <div className="lg:col-span-5">
            <div className="bg-white border border-[#DCE3ED] rounded-xl p-6 space-y-4">
              <div className="h-5 w-36 rounded bg-[#E2E8F0] animate-pulse" />
              <div className="h-24 rounded-lg bg-[#EEF2F7] animate-pulse" />
              <div className="h-16 rounded-lg bg-[#EEF2F7] animate-pulse" />
              <div className="h-12 rounded-lg bg-[#E2E8F0] animate-pulse" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function CheckoutContent() {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const searchParams = useSearchParams();
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const submitting = useRef(false);
  const recoveryQuery = useRef<string | null>(null);
  const checkoutGeneration = useRef(0);
  const mounted = useRef(false);
  const currentQuery = searchParams.toString();
  const [readyQuery, setReadyQuery] = useState<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      checkoutGeneration.current += 1;
    };
  }, []);

  // 1. SAFELY PARSE URL PARAMS
  const urlType = searchParams.get("type")?.toLowerCase() || "";
  const requestType = searchParams.get("request_type")?.toLowerCase() || "";
  const orderTypeParam = searchParams.get("order_type")?.toLowerCase() || "";
  const tutorId = searchParams.get("tutor_id") || "";

  const urlName = searchParams.get("name") || "";
  const urlEmail = searchParams.get("email") || "";
  const urlPhone = searchParams.get("phone") || "";
  const urlTutorName = searchParams.get("tutor_name") || searchParams.get("tutorName") || "";
  const urlCourseName = searchParams.get("courseName") || searchParams.get("course_name") || "";
  const urlPrice = searchParams.get("price") || "0";
  const paymentMode = searchParams.get("payment_mode");

  const urlEnrollmentId = searchParams.get("enrollment_id") || searchParams.get("enrollmentId") || null;
  const urlOrderId = searchParams.get("order_id") || searchParams.get("orderId") || null;
  const urlLeadId = searchParams.get("leads_id");
  const orderSelector = urlOrderId
    ? "id=" + encodeURIComponent(urlOrderId)
    : urlEnrollmentId
      ? "enrollment_id=" + encodeURIComponent(urlEnrollmentId)
      : urlLeadId
        ? "leads_id=" + encodeURIComponent(urlLeadId)
        : "";
  const selectorCount = ["order_id", "orderId", "enrollment_id", "enrollmentId", "leads_id"]
    .reduce((count, key) => count + searchParams.getAll(key).length, 0);
  const invalidSelector = selectorCount > 1 || (selectorCount === 1 && !orderSelector) ||
    searchParams.getAll("payment_mode").length > 1 || (paymentMode === "remaining" && !urlOrderId);
  const [remainingVersion, setRemainingVersion] = useState<string | null>(null);
  const [resolvedId, setResolvedId] = useState<string | null>(null);
  const checkoutQuery = new URLSearchParams({
    name: urlCourseName,
    mode: getModeFromUrl(urlType, requestType, orderTypeParam),
  }).toString();
  const [existingAmount, setExistingAmount] = useState<number | null>(null);
  const [paymentPurpose, setPaymentPurpose] = useState<string>("Amount due now");
  const [orderSummaryMeta, setOrderSummaryMeta] = useState<{
    lockedPrice: number | null;
    paidAmount: number;
  }>({ lockedPrice: null, paidAmount: 0 });
  const [orderIssue, setOrderIssue] = useState("");
  const [formError, setFormError] = useState<{ field?: string; message: string } | null>(null);
  const [fileError, setFileError] = useState<string>("");

  // FIELD LOCKING STATE
  const [isNameLocked, setIsNameLocked] = useState<boolean>(false);
  const [isEmailLocked, setIsEmailLocked] = useState<boolean>(false);
  const [isPhoneLocked, setIsPhoneLocked] = useState<boolean>(false);

  // 2. DETERMINE ORDER MODE
  const [currentMode, setCurrentMode] = useState<OrderMode>("unknown");

  // 3. FORM STATE
  const [fullName, setFullName] = useState<string>(urlName || "");
  const [email, setEmail] = useState<string>(urlEmail || "");
  const [contactNumber, setContactNumber] = useState<string>(urlPhone || "");

  // 4. UPLOAD & POLICY STATE
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [agreeRefund, setAgreeRefund] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [showRecordingSuccess, setShowRecordingSuccess] = useState(false);

  // 5. DYNAMIC DATA STATE
  const [fetchedTutorName, setFetchedTutorName] = useState(urlTutorName);
  const [isFetchingData, setIsFetchingData] = useState(true);
  const [serverOrderName, setServerOrderName] = useState("");
  const [signedIn, setSignedIn] = useState(false);

  // 6. INITIALIZATION & DATA FETCHING
  useEffect(() => {
    if (recoveryQuery.current === currentQuery) {
      recoveryQuery.current = null;
      return;
    }

    recoveryQuery.current = null;
    checkoutGeneration.current += 1;
    submitting.current = false;
    setIsUploading(false);
    setReadyQuery(null);

    const controller = new AbortController();
    let cancelled = false;

    const initializeCheckout = async () => {
      setIsFetchingData(true);

      setOrderIssue("");
      setFormError(null);
      setFileError("");
      setExistingAmount(null);
      setPaymentPurpose("Amount due now");
      setOrderSummaryMeta({ lockedPrice: null, paidAmount: 0 });
      setResolvedId(null);
      setRemainingVersion(null);
      setServerOrderName("");
      setCurrentMode("unknown");
      setSignedIn(false);

      setFullName(urlName || "");
      setEmail(urlEmail || "");
      setContactNumber(urlPhone || "");

      setIsNameLocked(false);
      setIsEmailLocked(false);
      setIsPhoneLocked(false);

      setScreenshot(null);
      setAgreeRefund(false);
      setAgreePrivacy(false);
      setShowRecordingSuccess(false);
      setFetchedTutorName(urlTutorName);

      try {
        if (invalidSelector) {
          setOrderIssue("Invalid order reference. Open your original booking link.");
          return;
        }
        if (!orderSelector) await ensureGuestSession();

        if (cancelled) return;

        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (cancelled) return;

        const verified = Boolean(user?.email_confirmed_at && user.email);

        setSignedIn(verified);

        if (verified && user?.email) {
          setEmail(user.email);
          setIsEmailLocked(true);

          if (user.user_metadata?.full_name) {
            setFullName(user.user_metadata.full_name);
          }

          if (user.phone) {
            setContactNumber(user.phone.replace(/^\+977/, ""));
          }
        }

        let determinedMode: OrderMode | null = null;

        const res = await fetch(
          orderSelector
            ? "/api/dashboard/order?" + orderSelector
            : "/api/dashboard/checkout?" + checkoutQuery,
          {
            cache: "no-store",
            signal: controller.signal,
          }
        );

        if (cancelled) return;

        if (!res.ok) {
          setOrderIssue(
            res.status === 429
              ? "Too many requests. Please try again later."
              : "This order could not be opened. Please use the original booking browser or contact support."
          );
          return;
        }

        let order = await res.json();

        if (cancelled) return;

        if (!orderSelector && order?.id) {
          const detail = await fetch(
            "/api/dashboard/order?id=" + encodeURIComponent(order.id),
            {
              cache: "no-store",
              signal: controller.signal,
            }
          );

          if (cancelled) return;

          if (!detail.ok) {
            setOrderIssue("Unable to load existing order details.");
            return;
          }

          order = await detail.json();

          if (cancelled) return;
        }

        if (!order || typeof order !== "object" || Array.isArray(order)) {
          setOrderIssue("Invalid order information received. Please refresh.");
          return;
        }

        if (orderSelector && (!order.id || (urlOrderId && order.id !== urlOrderId.toLowerCase()))) {
          setOrderIssue("Unable to confirm this order. Please reopen the Activity Record.");
          return;
        }
        setResolvedId(order.id ?? null);
        setServerOrderName(order.order_name || "");
        setOrderSummaryMeta({
          lockedPrice: Number.isFinite(Number(order.locked_price)) ? Number(order.locked_price) : null,
          paidAmount: Number.isFinite(Number(order.paid_amount)) ? Number(order.paid_amount) : 0,
        });

        determinedMode = convertOrderType(order.order_type);

        if (order.id) {
          setFullName(order.full_name || "");
          setEmail(order.email || "");
          setContactNumber((order.whatsapp_number || "").replace(/^\+977/, ""));

          setIsNameLocked(true);
          setIsEmailLocked(true);
          setIsPhoneLocked(true);
        }

        if (order.id) {
          const policy = order.payment_policy;

          if (!policy) {
            setOrderIssue("Unable to confirm payment details. Please refresh.");
            return;
          }

          if (policy.payment_pending) {
            setOrderIssue("Your payment proof is already under review. Please do not pay again.");
            return;
          }

          if (policy.fully_paid) {
            setOrderIssue("This order has already been fully paid.");
            return;
          }

          if (policy.contact_required) {
            setOrderIssue("Please contact GyanHub Administration to correct your booking details before paying.");
            return;
          }
          if (paymentMode === "remaining" && !policy.remaining_version) {
            setOrderIssue("This balance is no longer available. Please check your Activity Record.");
            return;
          }
          setRemainingVersion(policy.remaining_version ?? null);

          if (!policy.can_pay || !Array.isArray(policy.allowed_amounts)) {
            setOrderIssue("Payment is currently unavailable.");
            return;
          }

          const wantsDeposit =
            paymentMode === "deposit" ||
            (!paymentMode &&
              policy.deposit_amount !== null &&
              Number(urlPrice) === policy.deposit_amount);

          if (wantsDeposit && !policy.deposit_allowed) {
            setOrderIssue(
              "The booking deposit is no longer available for this order. If you have already made a payment, please do not pay again. Contact support to confirm your remaining payment."
            );
            return;
          }

          const amount =
            wantsDeposit && policy.deposit_allowed
              ? Number(policy.deposit_amount)
              : Number(policy.full_amount);

          if (
            !Number.isFinite(amount) ||
            amount <= 0 ||
            !policy.allowed_amounts.includes(amount)
          ) {
            setOrderIssue("Unable to confirm a valid payment amount.");
            return;
          }

          setExistingAmount(amount);
          if (wantsDeposit && policy.deposit_allowed) {
            setPaymentPurpose("Booking deposit (Due now)");
          } else if (Number(order.paid_amount) > 0) {
            setPaymentPurpose("Remaining balance (Due now)");
          } else {
            setPaymentPurpose("Full payment (Due now)");
          }
        } else {
          const amount = Number(order.remaining_amount);

          if (
            determinedMode !== "recording" ||
            !Number.isFinite(amount) ||
            amount <= 0
          ) {
            setOrderIssue("Unable to confirm the course price.");
            return;
          }

          setExistingAmount(amount);
          setPaymentPurpose("Recording access fee (Full payment)");
        }

        if (!determinedMode || determinedMode === "unknown") {
          determinedMode = getModeFromUrl(urlType, requestType, orderTypeParam);
        }

        setCurrentMode(determinedMode);

        if (tutorId && !urlTutorName && determinedMode === "cv_phone") {
          const { data } = await supabase
            .from("tutors")
            .select("name, full_name")
            .eq("id", tutorId)
            .abortSignal(controller.signal)
            .single();

          if (cancelled) return;

          if (data) {
            setFetchedTutorName(data.full_name || data.name || `Tutor #${tutorId}`);
          } else {
            setFetchedTutorName(`Tutor #${tutorId}`);
          }
        }
      } catch (error) {
        if (cancelled || controller.signal.aborted) {
          return;
        }

        console.error("Error initializing checkout:", error);

        setOrderIssue(
          "Unable to load your order details. If you have already made a payment, please do not pay again. Refresh your order status or contact support."
        );
      } finally {
        if (!cancelled) {
          setReadyQuery(currentQuery);
          setIsFetchingData(false);
        }
      }
    };

    void initializeCheckout();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    currentQuery,
    invalidSelector,
    tutorId,
    urlTutorName,
    urlName,
    urlEmail,
    urlPhone,
    urlCourseName,
    urlOrderId,
    urlEnrollmentId,
    urlType,
    requestType,
    orderTypeParam,
    supabase,
    orderSelector,
    checkoutQuery,
    urlPrice,
    paymentMode,
    router,
  ]);

  // Keep the selected screenshot when the student returns from a banking app.
  useEffect(() => {
    if (!remainingVersion || !resolvedId || showRecordingSuccess || orderIssue) return;
    const controller = new AbortController();
    const refresh = async () => {
      if (document.hidden || submitting.current) return;
      try {
        const response = await fetch("/api/dashboard/order?id=" + encodeURIComponent(resolvedId), {
          cache: "no-store", signal: controller.signal,
        });
        const latest = response.ok ? await response.json() : null;
        if (latest?.id === resolvedId && latest.payment_policy?.remaining_version === remainingVersion &&
            latest.payment_policy.full_amount === existingAmount) return;
      } catch {
        // Fail closed if the session or the quote cannot be refreshed.
      }
      if (!controller.signal.aborted && !submitting.current) {
        setOrderIssue("Please refresh your order status before paying. If you already paid, do not pay again.");
      }
    };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) void refresh(); };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", restore);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", restore);
    };
  }, [remainingVersion, resolvedId, existingAmount, showRecordingSuccess, orderIssue]);

  // 7. CONFIGURE UI AND DATA BASED ON MODE
  const getOrderConfig = () => {
    const customPrice = existingAmount ?? 0;

    switch (currentMode) {
      case "recording":
        return {
          title: "Recording video access",
          orderName: serverOrderName || urlCourseName || "Selected course",
          price: customPrice,
          dbOrderType: "recording",
          icon: <PlayCircle className="w-5 h-5 text-[#12326B] shrink-0" aria-hidden="true" />,
          notice: "After staff verify your payment proof, access details are shared to your email and dashboard.",
        };
      case "course":
        return {
          title: remainingVersion ? "Online course balance" : "Live online course enrollment",
          orderName: serverOrderName || urlCourseName || "Selected course",
          price: customPrice,
          dbOrderType: "Online Course",
          icon: <GraduationCap className="w-5 h-5 text-[#12326B] shrink-0" aria-hidden="true" />,
          notice: "Your enrollment is pending payment proof. Upload your transfer screenshot below to submit for verification.",
        };
      case "physical_course":
        return {
          title: remainingVersion ? "Physical class balance" : "Physical class seat reservation",
          orderName: serverOrderName || urlCourseName || "Selected physical class",
          price: customPrice,
          dbOrderType: "Offline Course",
          icon: <Users className="w-5 h-5 text-[#12326B] shrink-0" aria-hidden="true" />,
          notice: "Your seat reservation is pending payment proof. Upload your screenshot below to submit for review.",
        };
      case "badge":
        return {
          title: "Verification badge (1-year)",
          orderName: fullName || urlName || "Profile verification",
          dbOrderType: "Verification",
          price: customPrice,
          icon: <Sparkles className="w-5 h-5 text-[#B44209] shrink-0" aria-hidden="true" />,
          notice: "Upload payment proof below so our team can review and activate your verification badge.",
        };
      case "cv_phone":
        return {
          title: "CV & contact detail unlock",
          orderName: fetchedTutorName || urlCourseName || `Tutor #${tutorId || 'Unknown'}`,
          dbOrderType: "Tutoring",
          price: customPrice,
          icon: <FileText className="w-5 h-5 text-[#12326B] shrink-0" aria-hidden="true" />,
          notice: "Upload payment proof below to unlock this profile's complete CV and contact details after verification.",
        };
      default:
        return {
          title: "Secure checkout",
          orderName: serverOrderName || urlCourseName || "Selected service",
          dbOrderType: "Unknown",
          price: customPrice,
          icon: <Receipt className="w-5 h-5 text-[#12326B] shrink-0" aria-hidden="true" />,
          notice: "Review the payment amount and upload your payment proof below.",
        };
    }
  };

  const config = getOrderConfig();
  void normalizeOrderType(config.dbOrderType);
  const amountInWords =
    config.price === 1000
      ? "One Thousand Rupees"
      : config.price === 500
        ? "Five Hundred Rupees"
        : `NPR ${config.price.toLocaleString()}`;

  // 8. VALIDATION CHECKS
  const safePhone = contactNumber || '';
  const safeEmail = email || '';
  const safeName = fullName || '';

  const isPhoneValid = safePhone.replace(/\D/g, '').length >= 10;
  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeEmail);
  const isNameValid = safeName.trim().length > 2;

  const isSubmitDisabled =
    isUploading ||
    showRecordingSuccess ||
    !existingAmount ||
    isFetchingData ||
    !isNameValid ||
    !isEmailValid ||
    !isPhoneValid ||
    !agreeRefund ||
    !agreePrivacy ||
    !screenshot;

  // 9. SUBMIT HANDLER
  const handleSubmit = async () => {
    if (submitting.current || showRecordingSuccess || readyQuery !== currentQuery) return;
    if (new URL(window.location.href).searchParams.toString() !== currentQuery) return;
    setFormError(null);

    if (orderIssue || !existingAmount || isFetchingData) {
      setFormError({ message: orderIssue || "Please wait for the order details to load." });
      return;
    }
    if (!isNameValid) {
      setFormError({ field: "fullName", message: "Please enter your full name (at least 3 characters)." });
      document.getElementById("fullName")?.focus();
      return;
    }
    if (!isEmailValid) {
      setFormError({ field: "email", message: "Please enter a valid email address." });
      document.getElementById("email")?.focus();
      return;
    }
    if (!isPhoneValid) {
      setFormError({ field: "contactNumber", message: "Please enter a valid contact number (at least 10 digits)." });
      document.getElementById("contactNumber")?.focus();
      return;
    }
    if (!screenshot) {
      setFormError({ field: "dropzone-file", message: "Please upload your payment screenshot before completing the order." });
      document.getElementById("dropzone-file")?.focus();
      return;
    }
    if (!agreeRefund) {
      setFormError({ field: "agreeRefund", message: "Please agree to the Refund & Return Policy." });
      document.getElementById("agreeRefund")?.focus();
      return;
    }
    if (!agreePrivacy) {
      setFormError({ field: "agreePrivacy", message: "Please agree to the User Data & Privacy Policy." });
      document.getElementById("agreePrivacy")?.focus();
      return;
    }
    if (currentMode === "unknown" && !urlOrderId) {
      setFormError({ message: "Invalid order type. Please restart the checkout process from the course page." });
      return;
    }

    const generation = checkoutGeneration.current;
    let expectedHref = window.location.href;
    const isCurrent = () =>
      mounted.current &&
      checkoutGeneration.current === generation &&
      window.location.href === expectedHref;

    submitting.current = true;
    setIsUploading(true);

    try {
      const compressedScreenshot = await compressImage(screenshot);
      if (!isCurrent()) return;

      let id = resolvedId;
      if (orderSelector && !id) {
        setOrderIssue("Reopen your original order to continue.");
        return;
      }
      if (!id) {
        const reserved = await fetch("/api/dashboard/checkout?" + checkoutQuery, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: safeName.trim(),
            email: safeEmail.trim(),
            phone: safePhone.trim(),
          }),
        });
        if (!isCurrent()) return;
        if (!reserved.ok) throw new Error("Could not reserve this order.");
        const reservation = await reserved.json();
        if (!isCurrent()) return;
        id = reservation?.id;
        if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
          throw new Error("Missing or invalid order reference.");
        }

        const recoveryUrl = new URL(expectedHref);
        recoveryUrl.searchParams.set("order_id", id);
        for (const key of ["orderId", "name", "email", "phone", "price"]) {
          recoveryUrl.searchParams.delete(key);
        }
        recoveryQuery.current = recoveryUrl.searchParams.toString();
        window.history.replaceState(null, "", recoveryUrl.pathname + recoveryUrl.search + recoveryUrl.hash);
        expectedHref = window.location.href;
        setResolvedId(id);
        setReadyQuery(recoveryQuery.current);
      }

      if (!isCurrent()) return;
      // Do not abort an already dispatched proof request on navigation.
      const res = await fetch(
        "/api/dashboard/order/proof?id=" + encodeURIComponent(id) + "&quoted=" + encodeURIComponent(String(existingAmount)),
        { method: "POST", headers: { "Content-Type": "image/webp", ...(remainingVersion ? { "X-Remaining-Version": remainingVersion } : {}) }, body: compressedScreenshot }
      );
      if (!isCurrent()) return;
      if (!res.ok) {
        setOrderIssue(
          res.status === 409
            ? "Your payment amount or order status has changed. Please check your order status. If you have already paid, do not pay again."
            : "We could not confirm your payment proof submission. Please check your order status or contact support before retrying."
        );
        return;
      }
      setShowRecordingSuccess(true);
    } catch (error) {
      if (!isCurrent()) return;
      console.error("Error processing order:", error);
      setOrderIssue(
        "We could not confirm your order submission. If you have already paid, please do not pay again. Check your order status or contact support."
      );
    } finally {
      if (mounted.current && checkoutGeneration.current === generation) {
        submitting.current = false;
        setIsUploading(false);
      }
    }
  };

  if (isFetchingData || readyQuery !== currentQuery) {
    return <PreparingCheckoutSkeleton />;
  }

  const displayOrderRef = resolvedId || urlOrderId;

  if (orderIssue) {
    return (
      <div className="min-h-screen bg-[#F7F9FC] flex items-center justify-center p-4 sm:p-6">
        <section
          role="alert"
          className="bg-white border border-[#DCE3ED] rounded-xl shadow-sm p-6 sm:p-8 max-w-md w-full space-y-5"
        >
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#EEF2F7]">
            <Logo compact />
            {displayOrderRef && (
              <span className="text-xs font-mono text-[#5B6472] bg-[#F7F9FC] border border-[#DCE3ED] px-2.5 py-1 rounded select-all break-all">
                Ref: {displayOrderRef.slice(0, 12)}…
              </span>
            )}
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#12326B] bg-[#EEF4FD] border border-[#BFDBFE] px-3 py-1 rounded-md">
              <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Order status update</span>
            </div>
            <h1 className="text-xl font-bold text-[#111827]">Order status</h1>
            {displayOrderRef && (
              <p className="text-xs font-mono text-[#5B6472] select-all break-all">
                Order ID: {displayOrderRef}
              </p>
            )}
          </div>

          <p className="text-sm text-[#374151] leading-relaxed">{orderIssue}</p>
          {resolvedId ? (
            <Link className="block underline" href={"/customer-record/" + encodeURIComponent(resolvedId)}>
              View Customer Activity Record
            </Link>
          ) : !signedIn && urlOrderId && !invalidSelector && (
            <Link className="block underline" href={"/login?next=" + encodeURIComponent(
              "/order?order_id=" + encodeURIComponent(urlOrderId) + (paymentMode === "remaining" ? "&payment_mode=remaining" : "")
            )}>Sign in with the booking account</Link>
          )}

          <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-lg p-4 text-sm text-[#9A3412] leading-relaxed">
            If you have already transferred payment, please do not pay again. Share your screenshot with our support team to verify your record.
          </div>

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[48px] bg-[#12326B] hover:bg-[#0C2350] text-white font-semibold py-3 px-4 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
            >
              Refresh order status
            </button>

            <a
              href="https://wa.me/9763695665"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[48px] bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#A7F3D0] text-[#065F46] font-semibold py-3 px-4 rounded-lg flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              <span>Contact support on WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={() => router.replace("/")}
              className="w-full min-h-[44px] text-[#12326B] underline underline-offset-4 hover:text-[#0C2350] font-medium py-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
            >
              Return to Home
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#111827] pb-16">
      {/* FOCUSED CHECKOUT HEADER */}
      <header
        id="local-checkout-header"
        className="bg-white border-b border-[#DCE3ED] px-4 md:px-8 h-16 flex items-center justify-between sticky top-0 z-40"
      >
        <button
          type="button"
          disabled={isUploading}
          onClick={() => {
            if (!submitting.current) {
              router.back();
            }
          }}
          className="inline-flex items-center gap-2 min-h-[44px] pr-3 text-[#12326B] hover:text-[#0C2350] font-semibold text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 rounded-md"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-2 text-[#111827]">
          <Lock className="w-4 h-4 text-[#166534]" aria-hidden="true" />
          <span className="font-semibold text-sm">GyanHub Secure Checkout</span>
        </div>

        <div className="w-14 hidden sm:block" aria-hidden="true" />
      </header>

      <div className="max-w-6xl mx-auto px-4 md:px-8 pt-6 md:pt-8">
        {/* PAGE TITLE & MOBILE AMOUNT SUMMARY STRIP */}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
          <div>
            <p className="gh-eyebrow mb-1">{config.title}</p>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#111827] tracking-tight">
              Submit payment proof
            </h1>
          </div>
          {displayOrderRef && (
            <p className="text-xs font-mono text-[#5B6472] select-all break-all">
              Order ref: {displayOrderRef}
            </p>
          )}
        </div>

        {/* MOBILE TOP SUMMARY CARD (Shows course & exact purpose/amount BEFORE contacts on phones) */}
        <div className="lg:hidden mb-6 bg-[#12326B] text-white rounded-xl p-5 space-y-3 border border-[#0C2350]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#FDBA74]">
                {paymentPurpose}
              </p>
              <p className="text-base font-bold text-white break-words mt-0.5">{config.orderName}</p>
            </div>
            <span className="text-xl font-bold text-white gh-num shrink-0">
              NPR {config.price.toLocaleString()}
            </span>
          </div>
          {orderSummaryMeta.lockedPrice && orderSummaryMeta.lockedPrice > config.price && (
            <p className="text-xs text-[#CBD5E1] pt-2 border-t border-white/15 gh-num">
              Full fee: NPR {orderSummaryMeta.lockedPrice.toLocaleString()}
              {orderSummaryMeta.paidAmount > 0
                ? ` · Verified paid: NPR ${orderSummaryMeta.paidAmount.toLocaleString()}`
                : ""}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* LEFT COLUMN: CONTACTS + PAYMENT QR & UPLOAD */}
          <div className="lg:col-span-7 space-y-6">
            {/* CONTACT INFORMATION */}
            <section
              aria-labelledby="checkout-contact-heading"
              className="bg-white p-5 sm:p-6 md:p-7 rounded-xl border border-[#DCE3ED]"
            >
              <div className="flex flex-wrap justify-between items-center gap-2 mb-5 pb-4 border-b border-[#EEF2F7]">
                <h2 id="checkout-contact-heading" className="text-lg font-bold text-[#111827] flex items-center gap-2">
                  <User className="w-5 h-5 text-[#12326B]" aria-hidden="true" />
                  <span>Contact information</span>
                </h2>
                {(isNameLocked || isEmailLocked || isPhoneLocked) && (
                  <span className="text-xs font-semibold text-[#12326B] bg-[#EEF4FD] border border-[#DCE3ED] px-2.5 py-1 rounded-md inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Read-only · from booking</span>
                  </span>
                )}
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="fullName" className="block text-sm font-semibold text-[#111827] mb-1.5">
                      Full name <span className="text-[#B44209]" aria-hidden="true">*</span>
                    </label>
                    <div
                      className={`flex items-center border rounded-lg transition-colors focus-within:ring-2 focus-within:ring-[#12326B] focus-within:ring-offset-2 ${
                        isNameLocked
                          ? "bg-[#F7F9FC] border-[#DCE3ED]"
                          : "bg-white border-[#CBD5E1] hover:border-[#94A3B8]"
                      }`}
                    >
                      <span className="pl-3.5 text-[#5B6472]" aria-hidden="true">
                        <User className="w-4 h-4" />
                      </span>
                      <input
                        id="fullName"
                        type="text"
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => !isNameLocked && setFullName(e.target.value)}
                        placeholder="e.g. Aarav Shrestha"
                        readOnly={isNameLocked || isUploading || showRecordingSuccess}
                        aria-readonly={isNameLocked || undefined}
                        className="w-full min-h-[48px] px-3 pr-4 py-2.5 text-base outline-none bg-transparent font-medium text-[#111827] placeholder:text-[#9CA3AF]"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="email" className="block text-sm font-semibold text-[#111827] mb-1.5">
                      Email address <span className="text-[#B44209]" aria-hidden="true">*</span>
                    </label>
                    <div
                      className={`flex items-center border rounded-lg transition-colors focus-within:ring-2 focus-within:ring-[#12326B] focus-within:ring-offset-2 ${
                        isEmailLocked
                          ? "bg-[#F7F9FC] border-[#DCE3ED]"
                          : "bg-white border-[#CBD5E1] hover:border-[#94A3B8]"
                      }`}
                    >
                      <span className="pl-3.5 text-[#5B6472]" aria-hidden="true">
                        <Mail className="w-4 h-4" />
                      </span>
                      <input
                        id="email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => !isEmailLocked && setEmail(e.target.value)}
                        placeholder="you@example.com"
                        readOnly={isEmailLocked || isUploading || showRecordingSuccess}
                        aria-readonly={isEmailLocked || undefined}
                        className="w-full min-h-[48px] px-3 pr-6 py-2.5 text-base outline-none bg-transparent font-medium text-[#111827] placeholder:text-[#9CA3AF]"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="contactNumber" className="block text-sm font-semibold text-[#111827] mb-1.5">
                    Contact / WhatsApp number <span className="text-[#B44209]" aria-hidden="true">*</span>
                  </label>
                  <div
                    className={`flex items-stretch border rounded-lg transition-colors focus-within:ring-2 focus-within:ring-[#12326B] focus-within:ring-offset-2 ${
                      isPhoneLocked
                        ? "bg-[#F7F9FC] border-[#DCE3ED]"
                        : "bg-white border-[#CBD5E1] hover:border-[#94A3B8]"
                    }`}
                  >
                    <span className="flex items-center gap-1.5 px-3.5 border-r border-[#DCE3ED] font-semibold text-sm text-[#111827] bg-[#F7F9FC] rounded-l-lg gh-num shrink-0">
                      <Phone className="w-4 h-4 text-[#12326B]" aria-hidden="true" />
                      +977
                    </span>
                    <input
                      id="contactNumber"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      value={contactNumber}
                      onChange={(e) => !isPhoneLocked && setContactNumber(e.target.value)}
                      placeholder="98XXXXXXXX"
                      readOnly={isPhoneLocked || isUploading || showRecordingSuccess}
                      aria-readonly={isPhoneLocked || undefined}
                      className="w-full min-h-[48px] px-3 pr-4 py-2.5 text-base outline-none bg-transparent font-medium text-[#111827] placeholder:text-[#9CA3AF] gh-num"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* PAYMENT METHOD & PROOF UPLOAD */}
            <section
              aria-labelledby="checkout-payment-heading"
              className="bg-white p-5 sm:p-6 md:p-7 rounded-xl border border-[#DCE3ED]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-5 pb-4 border-b border-[#EEF2F7]">
                <h2 id="checkout-payment-heading" className="text-lg font-bold text-[#111827] flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#166534]" aria-hidden="true" />
                  <span>Payment method & proof</span>
                </h2>
                <span className="text-xs font-semibold text-[#166534] bg-[#DCFCE7] border border-[#BBF7D0] px-2.5 py-1 rounded-md">
                  Fonepay QR transfer
                </span>
              </div>

              {/* QR + ADJACENT RECIPIENT / DEPOSIT DETAILS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center border border-[#DCE3ED] bg-[#F7F9FC] rounded-xl p-5">
                <div className="flex flex-col items-center justify-center bg-white border border-[#DCE3ED] rounded-lg p-3">
                  <Image
                    src="https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/Bank%20QR.jpg"
                    alt="GyanHub Fonepay QR code"
                    width={220}
                    height={220}
                    className="w-full max-w-[200px] h-auto object-contain"
                  />
                </div>
                <div className="space-y-3 text-sm">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6472]">
                      {paymentPurpose}
                    </p>
                    <p className="text-2xl font-bold text-[#12326B] gh-num mt-0.5">
                      NPR {config.price.toLocaleString()}
                    </p>
                  </div>
                  <p className="text-[#374151] leading-relaxed">
                    Scan this Fonepay QR to transfer <strong className="text-[#111827]">{amountInWords}</strong>, then upload your payment screenshot below. Verification completes within 24 hours.
                  </p>
                  <div className="pt-2 border-t border-[#DCE3ED]">
                    <p className="text-xs text-[#5B6472] mb-2">Need help with this transfer?</p>
                    <a
                      href="https://wa.me/9763695665"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-lg bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#A7F3D0] text-[#065F46] font-semibold text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>WhatsApp support · 9763695665</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* KEYBOARD-ACCESSIBLE PROOF UPLOAD */}
              <div className="mt-6 space-y-2">
                <span className="block text-sm font-semibold text-[#111827]">
                  Upload payment screenshot <span className="text-[#B44209]" aria-hidden="true">*</span>
                </span>
                <p id="proof-upload-rules" className="text-xs text-[#5B6472]">
                  Accepted formats: JPG, PNG, or WebP · Maximum file size: 15 MB (automatically compressed to WebP before sending).
                </p>

                <label
                  htmlFor="dropzone-file"
                  className={`relative flex flex-col items-center justify-center w-full min-h-[140px] px-4 py-6 border-2 border-dashed rounded-xl cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-[#12326B] focus-within:ring-offset-2 ${
                    fileError
                      ? "border-[#B91C1C] bg-[#FEF2F2]"
                      : screenshot
                        ? "border-[#166534] bg-[#ECFDF5]"
                        : "border-[#94A3B8] bg-[#F7F9FC] hover:bg-[#EEF4FD] hover:border-[#12326B]"
                  }`}
                >
                  <input
                    id="dropzone-file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    aria-describedby={fileError ? "proof-upload-error proof-upload-rules" : "proof-upload-rules"}
                    aria-invalid={Boolean(fileError)}
                    className="sr-only"
                    disabled={isUploading || showRecordingSuccess}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      setFileError("");
                      if (!file) return;

                      if (
                        !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
                        file.size <= 0 ||
                        file.size > 15_000_000
                      ) {
                        setFileError("Please select a valid JPG, PNG, or WebP image under 15 MB.");
                        e.target.value = "";
                        setScreenshot(null);
                        return;
                      }

                      setScreenshot(file);
                      if (formError?.field === "dropzone-file") setFormError(null);
                    }}
                  />
                  {screenshot ? (
                    <div className="text-center space-y-1">
                      <FileCheck className="w-8 h-8 text-[#166534] mx-auto" aria-hidden="true" />
                      <p className="text-sm font-semibold text-[#14532D] break-all">{screenshot.name}</p>
                      <p className="text-xs text-[#166534] font-medium">
                        File ready · Activate again to choose a different image
                      </p>
                    </div>
                  ) : (
                    <div className="text-center space-y-1.5">
                      <UploadCloud className="w-8 h-8 text-[#12326B] mx-auto" aria-hidden="true" />
                      <p className="text-sm text-[#111827] font-semibold">
                        Choose payment screenshot
                      </p>
                      <p className="text-xs text-[#5B6472]">
                        JPG, PNG, or WebP · up to 15 MB
                      </p>
                    </div>
                  )}
                </label>

                {fileError && (
                  <p id="proof-upload-error" role="alert" className="flex items-center gap-1.5 text-sm font-medium text-[#B91C1C]">
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{fileError}</span>
                  </p>
                )}
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN: ORDER SUMMARY, POLICIES & SUBMIT */}
          <aside className="lg:col-span-5 lg:sticky lg:top-20">
            <section
              aria-labelledby="checkout-summary-heading"
              className="bg-white p-5 sm:p-6 md:p-7 rounded-xl border border-[#DCE3ED] space-y-5"
            >
              <h2
                id="checkout-summary-heading"
                className="text-lg font-bold pb-3.5 border-b border-[#EEF2F7] text-[#111827] flex items-center gap-2"
              >
                <Receipt className="w-5 h-5 text-[#12326B]" aria-hidden="true" />
                <span>Order summary</span>
              </h2>

              <dl className="bg-[#F7F9FC] border border-[#DCE3ED] rounded-lg p-4 space-y-3.5 text-sm">
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-[#5B6472] flex items-center gap-1.5 mb-1">
                    <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                    Order type
                  </dt>
                  <dd className="flex items-center gap-2 font-bold text-[#111827]">
                    {config.icon}
                    <span>{config.title}</span>
                  </dd>
                </div>

                <div className="border-t border-[#DCE3ED] pt-3">
                  <dt className="text-xs font-semibold uppercase tracking-wider text-[#5B6472] flex items-center gap-1.5 mb-1">
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    Reference item
                  </dt>
                  <dd className="font-semibold text-[#111827] break-words leading-snug">
                    {config.orderName}
                  </dd>
                </div>
              </dl>

              {currentMode === 'recording' && !urlOrderId ? (
                <div className="bg-[#EEF4FD] border border-[#DCE3ED] p-4 rounded-lg flex gap-3 text-sm text-[#1E3A5F]">
                  <GraduationCap className="w-5 h-5 text-[#12326B] shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="leading-snug">
                    You will be added to Google Classroom with all class recordings and materials after payment verification.
                  </p>
                </div>
              ) : (
                <div className="bg-[#EEF4FD] border border-[#DCE3ED] p-4 rounded-lg flex gap-3 text-sm text-[#1E3A5F]">
                  <Info className="w-5 h-5 text-[#12326B] shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="leading-snug">{remainingVersion
                    ? "Upload proof for the outstanding balance only. Your record will update after staff verification."
                    : config.notice}</p>
                </div>
              )}

              {/* PAYMENT PURPOSE & AMOUNT */}
              <div className="rounded-lg bg-[#12326B] text-white p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-[#FDBA74]">
                  <span>{paymentPurpose}</span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm text-[#E2E8F0]">Authorized amount</span>
                  <span className="text-2xl font-bold text-white gh-num">
                    NPR {config.price.toLocaleString()}
                  </span>
                </div>
                {orderSummaryMeta.lockedPrice && orderSummaryMeta.lockedPrice > config.price && (
                  <p className="text-xs text-[#CBD5E1] pt-1.5 border-t border-white/15 gh-num">
                    Full fee: NPR {orderSummaryMeta.lockedPrice.toLocaleString()}
                    {orderSummaryMeta.paidAmount > 0
                      ? ` · Verified paid: NPR ${orderSummaryMeta.paidAmount.toLocaleString()}`
                      : ""}
                  </p>
                )}
              </div>

              {/* POLICIES */}
              <div className="space-y-3">
                <label htmlFor="agreeRefund" className="flex items-start gap-3 cursor-pointer min-h-[44px] py-1">
                  <input
                    id="agreeRefund"
                    type="checkbox"
                    checked={agreeRefund}
                    disabled={isUploading || showRecordingSuccess}
                    onChange={(e) => {
                      setAgreeRefund(e.target.checked);
                      if (formError?.field === "agreeRefund") setFormError(null);
                    }}
                    className="mt-0.5 w-5 h-5 rounded border-[#94A3B8] text-[#12326B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 shrink-0 cursor-pointer"
                  />
                  <span className="text-sm text-[#374151] leading-snug">
                    I have read and agree to the{" "}
                    <Link
                      href="/company/refund"
                      className="text-[#12326B] underline underline-offset-2 hover:text-[#0C2350] font-semibold"
                      target="_blank"
                    >
                      Refund & Return Policy
                    </Link>
                    .
                  </span>
                </label>

                <label htmlFor="agreePrivacy" className="flex items-start gap-3 cursor-pointer min-h-[44px] py-1">
                  <input
                    id="agreePrivacy"
                    type="checkbox"
                    checked={agreePrivacy}
                    disabled={isUploading || showRecordingSuccess}
                    onChange={(e) => {
                      setAgreePrivacy(e.target.checked);
                      if (formError?.field === "agreePrivacy") setFormError(null);
                    }}
                    className="mt-0.5 w-5 h-5 rounded border-[#94A3B8] text-[#12326B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 shrink-0 cursor-pointer"
                  />
                  <span className="text-sm text-[#374151] leading-snug">
                    I have read and agree to the{" "}
                    <Link
                      href="/company/privacy-policy"
                      className="text-[#12326B] underline underline-offset-2 hover:text-[#0C2350] font-semibold"
                      target="_blank"
                    >
                      User Data & Privacy Policy
                    </Link>
                    .
                  </span>
                </label>
              </div>

              {formError && (
                <div role="alert" className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm font-medium flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{formError.message}</span>
                </div>
              )}

              <button
                type="button"
                disabled={isSubmitDisabled}
                onClick={handleSubmit}
                className={`w-full min-h-[48px] py-3.5 px-5 rounded-lg font-semibold text-base transition-colors flex justify-center items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 ${
                  isSubmitDisabled
                    ? "bg-[#E2E8F0] text-[#475569] cursor-not-allowed border border-[#CBD5E1]"
                    : "bg-[#12326B] text-white hover:bg-[#0C2350]"
                }`}
              >
                {isUploading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                    <span>Submitting payment proof…</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" aria-hidden="true" />
                    <span>Submit payment proof</span>
                  </>
                )}
              </button>

              {!screenshot && !isUploading && (
                <p className="text-xs text-[#5B6472] text-center">
                  Upload your payment screenshot and accept both policies above to submit.
                </p>
              )}
            </section>
          </aside>
        </div>
      </div>

      {/* SUBMISSION CONFIRMATION MODAL (Leads with Proof received · pending review) */}
      <Modal
        open={showRecordingSuccess}
        onClose={() => router.replace("/")}
        title="Proof received · Pending review"
        subtitle={config.orderName}
        size="sm"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 p-4 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412]">
            <Clock className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-sm space-y-1">
              <p className="font-bold text-[#111827]">
                Proof received · Pending staff verification
              </p>
              <p className="text-[#374151] leading-relaxed">
                Thank you. Your payment screenshot for <strong>{config.orderName}</strong> (NPR {config.price.toLocaleString()}) has been received.{" "}
                {remainingVersion
                  ? "Your balance will update after staff verification. Please do not pay again."
                  : "Course access or seat confirmation is granted only after staff verify your payment."}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#F7F9FC] border border-[#DCE3ED] text-xs text-[#374151]">
            <CheckCircle2 className="w-4 h-4 text-[#166534] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Questions about verification? Message us on WhatsApp at{" "}
              <a
                href="https://wa.me/9763695665"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#12326B] underline underline-offset-2"
              >
                9763695665
              </a>
              .
            </span>
          </div>

          {remainingVersion && resolvedId && (
            <Link className="block underline" href={"/customer-record/" + encodeURIComponent(resolvedId)}>
              View Customer Activity Record
            </Link>
          )}
          {!signedIn && (
            <p className="text-sm text-[#374151] leading-relaxed">
              Optional: Sign in with Google using the same email (<strong className="break-all">{email}</strong>) to track your order and course links in your dashboard.
            </p>
          )}

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => router.push(signedIn ? "/dashboard" : "/login?next=%2Fdashboard")}
              className="w-full min-h-[48px] bg-[#12326B] hover:bg-[#0C2350] text-white font-semibold py-3 px-4 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
            >
              {signedIn ? "Go to Dashboard" : "Continue with Google"}
            </button>
            <button
              type="button"
              onClick={() => router.replace("/")}
              className="w-full min-h-[44px] py-2.5 px-4 text-[#12326B] underline underline-offset-4 hover:text-[#0C2350] font-medium rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
            >
              {signedIn ? "Return to Home" : "Skip & Return to Home"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default function OrderPage() {
  return (
    <Suspense fallback={<PreparingCheckoutSkeleton />}>
      <CheckoutContent />
    </Suspense>
  );
}
