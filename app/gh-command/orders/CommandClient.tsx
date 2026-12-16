"use client";

import { useCommandRefresh } from "@/lib/use-command-refresh";

import { checkCommandSession, unlockCommand, logoutCommand } from "@/lib/command-session";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Archive,
  Award,
  CalendarDays,
  CalendarRange,
  CheckSquare,
  ChevronDown,
  FileText,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Menu,
  MessageCircle,
  PieChart,
  RefreshCw,
  Search,
  ShoppingCart,
  Star,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { createClient } from '@/lib/command-client';

/* ============================================================================
   INTERFACES & HELPERS
============================================================================ */

interface Order {
  id: string;
  full_name: string;
  email: string;
  contact_number: string;
  order_type: string;
  order_name: string;
  paid_amount: number;
  pending_amount: number;
  locked_price: number;
  screenshot_url: string;
  payment_screenshots: string[];
  status: string;
  created_at: string;
  updated_at?: string;
  user_id?: string;
  enrollment_id?: string;
  leads_id?: string | null;
  bill_no?: string | number | null;
  remaining_amount?: number;
  admission_confirmed?: boolean | null;
}

type RangeKey = "today" | "7d" | "30d" | "all" | "custom";

function isoDateOnly(d: Date) {
  return d.toISOString().slice(0, 10);
}

function timeAgo(dateString: string) {
  const now = new Date();
  const past = new Date(dateString);
  const diffMins = Math.floor((now.getTime() - past.getTime()) / 60000);
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHrs = Math.floor(diffMins / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  return `${Math.floor(diffHrs / 24)}d ago`;
}

/* ============================================================================
   CUSTOM HOOKS
============================================================================ */

function useSupabase() {
  return useMemo(() => createClient(), []);
}

function useOrders(supabase: any, enabled: boolean) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    const [ordRes, enrRes, leadRes] = await Promise.all([
      supabase
        .from("orders_v2")
        .select("*")
        .eq("deleted", false)
        .order("created_at", { ascending: false }),
      supabase
        .from("enrollments_v2")
        .select("id, is_confirmed")
        .eq("deleted", false),
      supabase
        .from("physical_leads")
        .select("id, is_confirmed")
        .eq("deleted", false),
    ]);

    const enrConfirmed = new Map<string, boolean>();
    (enrRes.data || []).forEach((e: any) => {
      enrConfirmed.set(String(e.id), Boolean(e.is_confirmed));
    });
    const leadConfirmed = new Map<string, boolean>();
    (leadRes.data || []).forEach((l: any) => {
      leadConfirmed.set(String(l.id), Boolean(l.is_confirmed));
    });

    if (ordRes.error) {
      console.error("Orders Fetch Error:", ordRes.error);
    } else if (ordRes.data) {
      const normalized: Order[] = ordRes.data.map((o: any) => {
        const paid = Number(o.paid_amount ?? 0);
        const pending = Number(o.pending_amount ?? 0);
        const locked = Number(o.locked_price ?? 0);
        const screenshots: string[] = o.payment_screenshots || [];
        const isOnlineLink =
          ["enrollment", "Online Course"].includes(o.order_type) &&
          Boolean(o.enrollment_id) &&
          !o.leads_id;
        const isPhysicalLink =
          o.order_type === "Physical Class" &&
          Boolean(o.leads_id) &&
          !o.enrollment_id;
        const admission_confirmed = isOnlineLink
          ? enrConfirmed.has(String(o.enrollment_id))
            ? enrConfirmed.get(String(o.enrollment_id))!
            : null
          : isPhysicalLink
            ? leadConfirmed.has(String(o.leads_id))
              ? leadConfirmed.get(String(o.leads_id))!
              : null
            : null;
        return {
          ...o,
          full_name: o.full_name || "N/A",
          email: o.email || "N/A",
          contact_number: o.whatsapp_number || o.contact_number || "N/A",
          paid_amount: paid,
          pending_amount: pending,
          locked_price: locked,
          remaining_amount:
            o.remaining_amount !== undefined && o.remaining_amount !== null
              ? Number(o.remaining_amount)
              : Math.max(0, locked - paid),
          leads_id: o.leads_id ?? null,
          bill_no: o.bill_no ?? null,
          order_type: o.order_type || "Online Course",
          order_name: o.order_name || "Course Enrollment",
          payment_screenshots: screenshots,
          screenshot_url:
            screenshots.length > 0
              ? screenshots[screenshots.length - 1]
              : o.screenshot_url || "",
          updated_at: o.updated_at || o.created_at,
          admission_confirmed,
        };
      });
      setOrders(normalized);
    }
    setLoading(false);
  }, [supabase]);

  useCommandRefresh(enabled, fetchOrders);

  return { orders, loading, refresh: fetchOrders };
}

/* ============================================================================
   SHARED PRIMITIVES
============================================================================ */

function SidebarBtn({
  icon,
  label,
  active,
  onClick,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
  color?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-4 px-5 py-3.5 rounded-lg text-sm font-bold transition-all relative ${
        active
          ? "bg-white/[0.06] text-white"
          : `hover:bg-white/[0.04] ${color || "text-[#9C9788]"}`
      }`}
    >
      {active && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-[#B8862E] rounded-r" />
      )}
      {icon} <span>{label}</span>
    </button>
  );
}

function SectionHeader({
  eyebrow,
  title,
  subtitle,
  action,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex justify-between items-end flex-wrap gap-4 pb-5 border-b border-[#E6E0D2]">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-[#B8862E] mb-1">
          {eyebrow}
        </p>
        <h2 className="text-2xl md:text-3xl font-serif font-bold text-[#14161F] tracking-tight">
          {title}
        </h2>
        {subtitle && (
          <p className="text-[#857D6E] font-medium mt-1 text-sm">{subtitle}</p>
        )}
      </div>
      {action}
    </div>
  );
}

function SearchBar({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <div className="relative w-full">
      <Search
        className="absolute left-4 top-1/2 -translate-y-1/2 text-[#B4AF9F]"
        size={17}
      />
      <input
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full pl-11 pr-4 py-3.5 bg-white rounded-xl border border-[#E6E0D2] shadow-sm outline-none focus:border-[#B8862E] focus:ring-2 focus:ring-[#B8862E]/10 transition-all font-medium text-[#14161F] text-sm"
      />
    </div>
  );
}

/* ============================================================================
   REVENUE INSIGHTS BAR
============================================================================ */

function OrderInsights({ data }: { data: Order[] }) {
  const [rangeKey, setRangeKey] = useState<RangeKey>("today");
  const [customFrom, setCustomFrom] = useState(isoDateOnly(new Date()));
  const [customTo, setCustomTo] = useState(isoDateOnly(new Date()));

  const { from, to } = useMemo(() => {
    const now = new Date();
    if (rangeKey === "today") {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      const end = new Date(now);
      end.setHours(23, 59, 59, 999);
      return { from: start, to: end };
    }
    if (rangeKey === "7d") {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      start.setHours(0, 0, 0, 0);
      return { from: start, to: now };
    }
    if (rangeKey === "30d") {
      const start = new Date(now);
      start.setDate(start.getDate() - 29);
      start.setHours(0, 0, 0, 0);
      return { from: start, to: now };
    }
    if (rangeKey === "custom") {
      const start = new Date(customFrom + "T00:00:00");
      const end = new Date(customTo + "T23:59:59");
      return { from: start, to: end };
    }
    return { from: new Date(0), to: now };
  }, [rangeKey, customFrom, customTo]);

  const inRange = useMemo(
    () =>
      data.filter((o) => {
        const d = new Date(o.updated_at || o.created_at);
        return d >= from && d <= to;
      }),
    [data, from, to]
  );

  const verified = inRange.filter((o) => o.status === "verified");
  const totalVerifiedAmount = verified.reduce((s, o) => s + (o.paid_amount || 0), 0);
  const totalPendingAmount = inRange.reduce((s, o) => s + (o.pending_amount || 0), 0);

  const byType: Record<string, { verifiedAmount: number; count: number }> = {};
  verified.forEach((o) => {
    const key = o.order_type || "Other";
    if (!byType[key]) byType[key] = { verifiedAmount: 0, count: 0 };
    byType[key].verifiedAmount += o.paid_amount || 0;
    byType[key].count += 1;
  });

  const rangeOptions: { key: RangeKey; label: string }[] = [
    { key: "today", label: "Today" },
    { key: "7d", label: "7 Days" },
    { key: "30d", label: "30 Days" },
    { key: "all", label: "All Time" },
    { key: "custom", label: "Custom" },
  ];

  return (
    <div className="bg-white rounded-2xl border border-[#E6E0D2] shadow-sm p-4 md:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs font-bold uppercase tracking-widest text-[#857D6E] flex items-center gap-2">
          <TrendingUp size={14} className="text-[#B8862E]" /> Revenue Insights
        </p>
        <div className="flex flex-wrap gap-1 bg-[#FAF8F3] p-1 rounded-lg border border-[#E6E0D2]">
          {rangeOptions.map((r) => (
            <button
              key={r.key}
              onClick={() => setRangeKey(r.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all flex-1 sm:flex-none ${
                rangeKey === r.key
                  ? "bg-[#14161F] text-white"
                  : "text-[#857D6E] hover:text-[#14161F]"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {rangeKey === "custom" && (
        <div className="flex flex-wrap items-center gap-3 w-full">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <CalendarRange size={14} className="text-[#B4AF9F] hidden sm:block" />
            <label className="text-[10px] font-bold uppercase text-[#857D6E] w-8">
              From
            </label>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="flex-1 sm:w-auto bg-[#FAF8F3] border border-[#E6E0D2] rounded-lg px-3 py-2 text-xs font-bold text-[#14161F] outline-none focus:border-[#B8862E]"
            />
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <label className="text-[10px] font-bold uppercase text-[#857D6E] w-8 sm:ml-2">
              To
            </label>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="flex-1 sm:w-auto bg-[#FAF8F3] border border-[#E6E0D2] rounded-lg px-3 py-2 text-xs font-bold text-[#14161F] outline-none focus:border-[#B8862E]"
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-[#DCEEE6] border border-[#C3E3D5] rounded-xl p-4">
          <p className="text-[10px] font-bold uppercase text-[#1E8F6F]/80 mb-1">
            Verified Amount
          </p>
          <p className="text-xl md:text-2xl font-black text-[#1E8F6F] truncate">
            Rs. {totalVerifiedAmount.toLocaleString()}
          </p>
          <p className="text-[10px] font-bold text-[#1E8F6F]/70 mt-1">
            {verified.length} verified order(s)
          </p>
        </div>
        <div className="bg-[#F5E7C8] border border-[#E9D6A2] rounded-xl p-4">
          <p className="text-[10px] font-bold uppercase text-[#8A6416]/80 mb-1">
            Pending Review
          </p>
          <p className="text-xl md:text-2xl font-black text-[#8A6416] truncate">
            Rs. {totalPendingAmount.toLocaleString()}
          </p>
          <p className="text-[10px] font-bold text-[#8A6416]/70 mt-1">
            {inRange.filter((o) => o.pending_amount > 0).length} order(s) awaiting review
          </p>
        </div>
        <div className="bg-[#FAF8F3] border border-[#E6E0D2] rounded-xl p-4">
          <p className="text-[10px] font-bold uppercase text-[#857D6E] mb-1">
            Orders Touched
          </p>
          <p className="text-xl md:text-2xl font-black text-[#14161F]">
            {inRange.length}
          </p>
          <p className="text-[10px] font-bold text-[#857D6E] mt-1">in selected range</p>
        </div>
      </div>

      <div>
        <p className="text-[10px] font-bold uppercase text-[#857D6E] mb-2 flex items-center gap-1.5">
          <PieChart size={12} /> Verified Amount by Order Type
        </p>
        {Object.keys(byType).length === 0 ? (
          <p className="text-xs text-[#B4AF9F] font-bold italic">
            No verified orders in this range.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {Object.entries(byType).map(([type, v]) => (
              <div
                key={type}
                className="bg-[#0E7C7B]/10 border border-[#0E7C7B]/20 rounded-lg px-3 py-2 flex items-center gap-2"
              >
                <span className="text-[10px] font-bold uppercase text-[#0E7C7B]">
                  {type}
                </span>
                <span className="text-sm font-black text-[#0E7C7B]">
                  Rs. {v.verifiedAmount.toLocaleString()}
                </span>
                <span className="text-[10px] font-bold text-[#0E7C7B]/70">
                  ({v.count})
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
   ORDERS MANAGER
============================================================================ */

function OrdersManager({
  supabase,
  data,
  loading,
  refresh,
}: {
  supabase: any;
  data: Order[];
  loading: boolean;
  refresh: () => void;
}) {
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "pending" | "verified" | "rejected"
  >("all");
  const [orderTypeFilter, setOrderTypeFilter] = useState<
    "all" | "recording" | "Online Course" | "physical" | "others"
  >("all");
  const [showAllOrders, setShowAllOrders] = useState(true);

  const filteredData = useMemo(() => {
    return data.filter((o: Order) => {
      if (
        o.paid_amount === 0 &&
        o.pending_amount === 0 &&
        !(
          (["enrollment", "Online Course"].includes(o.order_type) &&
            o.enrollment_id &&
            !o.leads_id) ||
          (o.order_type === "Physical Class" &&
            o.leads_id &&
            !o.enrollment_id)
        )
      ) return false;

      const s = searchQuery.toLowerCase();
      const matchesSearch =
        (o.full_name && o.full_name.toLowerCase().includes(s)) ||
        (o.email && o.email.toLowerCase().includes(s)) ||
        (o.order_name && o.order_name.toLowerCase().includes(s));

      const matchesStatus =
        statusFilter === "all"
          ? true
          : statusFilter === "pending" &&
            (o.status === "pending" || o.pending_amount > 0)
          ? true
          : statusFilter === "verified" &&
            o.status === "verified" &&
            o.pending_amount === 0
          ? true
          : o.status === statusFilter;

      let matchesType = true;
      if (orderTypeFilter !== "all") {
        const lowerType = o.order_type?.toLowerCase() || "";
        if (orderTypeFilter === "recording") {
          matchesType = lowerType.includes("recording");
        } else if (orderTypeFilter === "Online Course") {
          matchesType =
            lowerType.includes("online") ||
            (lowerType.includes("course") && !lowerType.includes("physical"));
        } else if (orderTypeFilter === "physical") {
          matchesType = lowerType.includes("physical");
        } else if (orderTypeFilter === "others") {
          matchesType =
            !lowerType.includes("recording") &&
            !lowerType.includes("course") &&
            !lowerType.includes("physical");
        }
      }

      let matchesDate = true;
      if (!showAllOrders) {
        const threeDaysAgo = new Date();
        threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
        matchesDate = new Date(o.updated_at || o.created_at) >= threeDaysAgo;
      }

      return matchesSearch && matchesStatus && matchesType && matchesDate;
    });
  }, [data, searchQuery, statusFilter, orderTypeFilter, showAllOrders]);

  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(null);

  const handleManualConfirmation = async (order: Order) => {
    if (confirmingOrderId) return;
    if (order.admission_confirmed === true) {
      alert("Admission is already confirmed.");
      return;
    }
    if (order.pending_amount !== 0) {
      alert("Review the pending payment first.");
      return;
    }

    if (!confirm(
      `Confirm admission for ${order.full_name}? Payment amounts and payment status will remain unchanged.`
    )) return;

    setConfirmingOrderId(order.id);
    try {
      const response = await fetch("/gh-command/confirm-admission", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: order.id,
          reviewed_at: order.updated_at || order.created_at,
        }),
      });
      const body = await response.json().catch(() => null);

      if (!response.ok || body?.ok !== true) {
        throw new Error(body?.error || "Confirmation failed. Refresh and review the admission.");
      }

      alert("Admission confirmed. Payment details unchanged.");
    } catch (err: any) {
      alert(err?.message || "Confirmation failed. Refresh and review the admission.");
    } finally {
      setConfirmingOrderId(null);
    }

    refresh();
    setSelectedOrder(null);
  };

  const reviewPayment = async (order: Order, decision: "verify" | "reject") => {
    if (order.pending_amount <= 0) return;
    const action = decision === "verify" ? "Verify" : "Reject";
    if (!confirm(`${action} Rs. ${order.pending_amount} for ${order.full_name}?`)) return;
    try {
      const response = await fetch("/gh-command/verify-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: order.id,
          expected: order.pending_amount,
          reviewed_at: order.updated_at || order.created_at,
          decision,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.ok !== true) throw new Error(body?.error || "Refresh and review this payment again.");
    } catch (error) {
      alert(error instanceof Error ? error.message : "Payment review unavailable.");
    }
    refresh();
    setSelectedOrder(null);
  };

  const handleVerifyPayment = (order: Order) => reviewPayment(order, "verify");
  const handleRejectPayment = (order: Order) => reviewPayment(order, "reject");
  const handleDelete = async (id: string) => {
    const row = data.find((o: Order) => o.id === id);
    if (!row || !row.id || !row.updated_at) {
      alert("Invoice or reviewed version missing. Refresh and review before archiving.");
      return;
    }
    if (!confirm("Archive this record and its linked booking or invoice? Financial history is retained.")) return;
    try {
      const response = await fetch("/gh-command/archive", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "order",
          admission: null,
          target: row.id,
          reviewed_at: row.updated_at || row.created_at,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) {
        alert(result?.error || "Archive blocked or unavailable. Refresh and review before retrying.");
      }
    } catch {
      alert("Archive service unavailable. Refresh and review before retrying.");
    }
    await refresh();
  };

  const statusColors: Record<string, string> = {
    pending: "bg-[#F5E7C8] text-[#8A6416] border-[#E9D6A2]",
    verified: "bg-[#DCEEE6] text-[#1E8F6F] border-[#C3E3D5]",
    rejected: "bg-[#F3DAD6] text-[#B23B3B] border-[#EAC2BC]",
  };

  const getImageUrl = (path: string) => {
    if (!path) return "";
    if (path.startsWith("http")) return path;
    if (path.startsWith("/api/payment-proof/")) return path;
    const { data: storageData } = supabase.storage.from("others").getPublicUrl(path);
    return storageData.publicUrl;
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-6 w-full pb-16"
    >
      <SectionHeader
        eyebrow="Finance"
        title="Orders & Invoices"
        subtitle="Verify payments and reconcile accounts."
        action={
          <button
            onClick={refresh}
            className="inline-flex items-center gap-2 rounded-xl border border-[#E6E0D2] bg-white px-4 py-2.5 text-xs font-bold text-[#4A4638] shadow-sm hover:bg-[#FAF8F3] transition-colors"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            Refresh
          </button>
        }
      />

      <OrderInsights data={data} />

      <div className="flex flex-col sm:flex-row flex-wrap gap-3 items-start sm:items-center w-full">
        <div className="w-full sm:flex-1 sm:min-w-[250px]">
          <SearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search by name, email, or order name..."
          />
        </div>
        <select
          className="w-full sm:w-auto bg-white border border-[#E6E0D2] rounded-xl px-4 py-3 text-sm font-bold text-[#14161F] outline-none shadow-sm cursor-pointer"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
        >
          <option value="all">All Status</option>
          <option value="pending">Needs Review (Pending)</option>
          <option value="verified">Verified Only</option>
          <option value="rejected">Rejected Only</option>
        </select>
        <select
          className="w-full sm:w-auto bg-white border border-[#E6E0D2] rounded-xl px-4 py-3 text-sm font-bold text-[#14161F] outline-none shadow-sm cursor-pointer"
          value={orderTypeFilter}
          onChange={(e) => setOrderTypeFilter(e.target.value as any)}
        >
          <option value="all">All Types</option>
          <option value="recording">Recording</option>
          <option value="Online Course">Online Course</option>
          <option value="physical">Physical Class</option>
          <option value="others">Others</option>
        </select>
        <label className="w-full sm:w-auto flex items-center gap-2 cursor-pointer text-sm font-bold text-[#4A4638] bg-white border border-[#E6E0D2] px-4 py-3 rounded-xl shadow-sm whitespace-nowrap">
          <input
            type="checkbox"
            checked={showAllOrders}
            onChange={(e) => setShowAllOrders(e.target.checked)}
            className="w-4 h-4 rounded accent-[#B8862E] cursor-pointer shrink-0"
          />
          Show All Time
        </label>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-[#E6E0D2] overflow-x-auto w-full">
        <table className="w-full text-left border-collapse min-w-[800px]">
          <thead>
            <tr className="bg-[#FAF8F3] border-b border-[#E6E0D2] text-[10px] font-bold text-[#857D6E] uppercase tracking-widest">
              <th className="p-4 md:p-5">Last Updated</th>
              <th className="p-4 md:p-5">Customer</th>
              <th className="p-4 md:p-5">Order Info</th>
              <th className="p-4 md:p-5">Approval</th>
              <th className="p-4 md:p-5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredData.map((order) => {
              const remainingAmount = Math.max(
                0,
                order.remaining_amount ?? ((order.locked_price ?? 0) - (order.paid_amount ?? 0))
              );
              return (
                <tr
                  key={order.id}
                  className="border-b border-[#EFEBE1] hover:bg-[#FAF8F3] cursor-pointer"
                  onClick={() => setSelectedOrder(order)}
                >
                  <td className="p-4 md:p-5 text-xs md:text-sm text-[#857D6E] font-bold whitespace-nowrap align-top">
                    {new Date(
                      order.updated_at || order.created_at
                    ).toLocaleDateString()}
                    <p className="text-[9px] md:text-[10px] font-bold text-[#B4AF9F] mt-0.5">
                      {timeAgo(order.updated_at || order.created_at)}
                    </p>
                  </td>
                  <td className="p-4 md:p-5 align-top">
                    <p className="font-bold text-sm text-[#14161F] break-words max-w-[150px]">
                      {order.full_name}
                    </p>
                    <p className="text-[10px] md:text-xs font-bold text-[#857D6E] mt-1">
                      {order.contact_number}
                    </p>
                    <p className="text-[10px] md:text-xs font-bold text-[#857D6E] truncate max-w-[150px]">
                      {order.email}
                    </p>
                  </td>
                  <td className="p-4 md:p-5 align-top">
                    <p className="font-bold text-[#4A4638] flex items-center gap-2 flex-wrap mb-2">
                      <span className="uppercase text-[9px] md:text-[10px] font-bold tracking-widest bg-[#EFEBE1] px-2 py-1 rounded text-[#857D6E] whitespace-nowrap">
                        {order.order_type}
                      </span>
                    </p>
                    <div className="mt-2 mb-2">
                      {order.pending_amount > 0 && (
                        <div className="mb-2 bg-[#F5E7C8] text-[#8A6416] px-3 py-1.5 rounded-lg border border-[#E9D6A2] text-[9px] md:text-[10px] font-bold uppercase inline-flex items-center gap-1">
                          <AlertCircle size={13} /> Pending: Rs.{" "}
                          {order.pending_amount}
                        </div>
                      )}
                      <details
                        className="group [&_summary::-webkit-details-marker]:hidden"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <summary className="flex items-center gap-1 cursor-pointer text-[9px] md:text-[10px] font-bold uppercase text-[#0E7C7B] bg-[#0E7C7B]/10 px-3 py-1.5 rounded-lg w-fit hover:bg-[#0E7C7B]/20 transition-colors border border-[#0E7C7B]/20">
                          Financial Details{" "}
                          <ChevronDown
                            size={13}
                            className="group-open:rotate-180 transition-transform"
                          />
                        </summary>
                        <div className="flex flex-col gap-1.5 mt-2 bg-[#FAF8F3] p-3 rounded-xl border border-[#E6E0D2] min-w-[200px]">
                          <div className="flex justify-between items-center text-xs">
                            <span className="font-bold text-[#857D6E]">Paid:</span>
                            <span className="font-bold text-[#1E8F6F]">
                              Rs.{order.paid_amount}{" "}
                              <span className="text-[#B4AF9F] font-bold text-[10px]">
                                / Rs.{order.locked_price}
                              </span>
                            </span>
                          </div>
                          <div className="flex justify-between items-center text-xs">
                            <span className="font-bold text-[#857D6E]">
                              Pending:
                            </span>
                            <span className="font-bold text-[#C08A28]">
                              Rs.{order.pending_amount}{" "}
                              <span className="text-[#D8C58F] font-bold text-[10px]">
                                / Rs.{order.locked_price}
                              </span>
                            </span>
                          </div>
                          <div className="flex justify-between items-center text-xs border-t border-[#E6E0D2] pt-1.5 mt-0.5">
                            <span className="font-bold text-[#857D6E]">
                              Remaining:
                            </span>
                            <span className="font-bold text-[#B23B3B]">
                              Rs.{remainingAmount}{" "}
                              <span className="text-[#D9A9A2] font-bold text-[10px]">
                                / Rs.{order.locked_price}
                              </span>
                            </span>
                          </div>
                        </div>
                      </details>
                    </div>
                    <p
                      className="text-[10px] md:text-xs font-bold text-[#857D6E] truncate max-w-[200px]"
                      title={order.order_name}
                    >
                      Target: {order.order_name}
                    </p>
                  </td>
                  <td
                    className="p-4 md:p-5 align-top"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex flex-col gap-2 md:gap-3 w-[120px]">
                      <div className="relative w-full">
                        <div
  className={`w-full px-3 py-2 rounded-lg text-[10px] md:text-xs font-bold uppercase tracking-wider border ${
    statusColors[order.status] ||
    "bg-[#EFEBE1] text-[#4A4638] border-[#E6E0D2]"
  }`}
>
  {order.status}
</div>

{order.admission_confirmed === true ? (
  <div className="mt-2 w-full rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-center text-[10px] font-bold text-emerald-700">
    Admission Confirmed
  </div>
) : (
  order.admission_confirmed === false &&
  order.pending_amount === 0 &&
  ["pending", "verified"].includes(order.status) &&
  (
    (
      ["enrollment", "Online Course"].includes(order.order_type) &&
      order.enrollment_id &&
      !order.leads_id
    ) ||
    (
      order.order_type === "Physical Class" &&
      order.leads_id &&
      !order.enrollment_id
    )
  ) && (
    <button
      type="button"
      disabled={confirmingOrderId === order.id}
      onClick={() => handleManualConfirmation(order)}
      className="mt-2 w-full rounded-lg border border-teal-600 px-2 py-2 text-[10px] font-bold text-teal-700 hover:bg-teal-50 disabled:opacity-50"
    >
      {confirmingOrderId === order.id ? "Confirming…" : "Confirm Admission"}
    </button>
  )
)}
                      </div>
                      {order.pending_amount > 0 && (
                        <div className="flex flex-col gap-1 mt-1 border-t border-[#E6E0D2] pt-2">
                          <button
                            onClick={() => handleVerifyPayment(order)}
                            className="px-2 py-1.5 bg-[#1E8F6F] text-white text-[9px] md:text-[10px] font-bold rounded shadow-sm hover:opacity-90 flex items-center justify-center gap-1"
                          >
                            <CheckSquare size={12} /> Verify
                          </button>
                          <button
                            onClick={() => handleRejectPayment(order)}
                            className="px-2 py-1.5 bg-[#F3DAD6] text-[#B23B3B] text-[9px] md:text-[10px] font-bold rounded shadow-sm hover:opacity-90"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                  <td
                    className="p-4 md:p-5 text-right align-top"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex flex-col md:flex-row justify-end items-end md:items-center gap-2 mt-1">
                      <span
                        className="text-xs md:text-sm font-bold text-[#0E7C7B] hover:opacity-80 whitespace-nowrap cursor-pointer"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedOrder(order);
                        }}
                      >
                        Details
                      </span>
                      <button
                        onClick={() => handleDelete(order.id)}
                        className="p-1.5 md:p-2 text-[#B23B3B] bg-[#F3DAD6] rounded-lg hover:opacity-80 transition-colors"
                        title="Archive Order"
                      >
                        <Archive size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredData.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="p-6 text-center font-bold text-[#857D6E]"
                >
                  {loading ? "Loading orders..." : "No orders found."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {selectedOrder && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#14161F]/60 p-4 backdrop-blur-sm"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl p-5 md:p-8 max-w-[95vw] md:max-w-2xl w-full relative overflow-y-auto max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setSelectedOrder(null)}
              className="absolute top-4 right-4 md:top-6 md:right-6 text-[#B4AF9F] hover:text-[#14161F]"
            >
              <X />
            </button>
            <h3 className="text-xl md:text-2xl font-serif font-bold mb-4 md:mb-6 flex flex-wrap items-center gap-2">
              Order Details{" "}
              <span
                className={`text-[9px] md:text-[10px] uppercase tracking-widest px-2 py-1 rounded-full border font-sans font-bold ${
                  statusColors[selectedOrder.status] ||
                  "bg-[#EFEBE1] text-[#4A4638]"
                }`}
              >
                {selectedOrder.status}
              </span>
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6 mb-6 text-xs md:text-sm font-medium text-[#4A4638]">
              <div className="bg-[#FAF8F3] p-4 rounded-xl border border-[#E6E0D2] flex flex-col justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase text-[#B4AF9F] mb-2">
                    Customer Info
                  </p>
                  <p className="break-words">
                    <span className="font-bold text-[#14161F]">Name:</span>{" "}
                    <span className="font-bold">{selectedOrder.full_name}</span>
                  </p>
                  <p className="break-all font-bold">
                    <span className="font-bold text-[#14161F]">Email:</span>{" "}
                    {selectedOrder.email}
                  </p>
                  <p className="font-bold">
                    <span className="font-bold text-[#14161F]">Phone:</span>{" "}
                    {selectedOrder.contact_number}
                  </p>
                </div>
                <a
                  href={`https://wa.me/${(
                    selectedOrder.contact_number || ""
                  ).replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 flex items-center justify-center gap-2 bg-[#25D366] hover:opacity-90 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-sm transition-colors w-full"
                >
                  <MessageCircle size={16} /> Contact on WhatsApp
                </a>
              </div>
              <div className="bg-[#FAF8F3] p-4 rounded-xl border border-[#E6E0D2] space-y-2 relative font-bold">
                {selectedOrder.pending_amount > 0 && (
                  <div className="absolute -top-2 -right-2 bg-[#C08A28] text-white rounded-full p-1.5 shadow-lg">
                    <AlertCircle size={14} />
                  </div>
                )}
                <p className="text-[10px] font-bold uppercase text-[#B4AF9F] mb-2">
                  Order Info
                </p>
                <p>
                  <span className="font-bold text-[#14161F]">Type:</span>{" "}
                  <span className="uppercase">{selectedOrder.order_type}</span>
                </p>
                <p className="break-words">
                  <span className="font-bold text-[#14161F]">Order Name:</span>{" "}
                  {selectedOrder.order_name}
                </p>
                <p>
                  <span className="font-bold text-[#14161F]">Verified Paid:</span>{" "}
                  <span className="text-[#1E8F6F]">
                    Rs. {selectedOrder.paid_amount}
                  </span>{" "}
                  / Rs. {selectedOrder.locked_price}
                </p>
                <p>
                  <span className="font-bold text-[#14161F]">
                    Pending Review:
                  </span>{" "}
                  <span className="text-[#C08A28]">
                    Rs. {selectedOrder.pending_amount}
                  </span>{" "}
                  / Rs. {selectedOrder.locked_price}
                </p>
                <p>
                  <span className="font-bold text-[#14161F]">Remaining Due:</span>{" "}
                  <span className="text-[#B23B3B]">
                    Rs.{" "}
                    {Math.max(
                      0,
                      selectedOrder.remaining_amount ?? ((selectedOrder.locked_price ?? 0) - (selectedOrder.paid_amount ?? 0))
                    )}
                  </span>
                </p>
                <p className="pt-2 border-t border-[#E6E0D2] mt-2">
                  <span className="font-bold text-[#14161F]">Created:</span>{" "}
                  {new Date(selectedOrder.created_at).toLocaleString()}
                </p>
                <p>
                  <span className="font-bold text-[#14161F]">Last Updated:</span>{" "}
                  {new Date(
                    selectedOrder.updated_at || selectedOrder.created_at
                  ).toLocaleString()}
                </p>
              </div>
            </div>

            {selectedOrder.pending_amount > 0 && (
              <div className="bg-[#F5E7C8] p-4 rounded-xl border border-[#E9D6A2] flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                <div>
                  <p className="text-[#8A6416] font-bold text-sm">
                    Action Required
                  </p>
                  <p className="text-[#8A6416]/80 text-xs font-bold mt-1 md:mt-0">
                    Verify the screenshot below to approve Rs.{" "}
                    {selectedOrder.pending_amount}.
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button
                    onClick={() => handleVerifyPayment(selectedOrder)}
                    className="flex-1 md:flex-none px-4 py-2 bg-[#1E8F6F] text-white text-xs font-bold rounded-lg shadow hover:opacity-90 flex items-center justify-center gap-1"
                  >
                    <CheckSquare size={14} /> Verify
                  </button>
                  <button
                    onClick={() => handleRejectPayment(selectedOrder)}
                    className="flex-1 md:flex-none px-4 py-2 bg-[#F3DAD6] text-[#B23B3B] text-xs font-bold rounded-lg shadow hover:opacity-90 text-center"
                  >
                    Reject
                  </button>
                </div>
              </div>
            )}

            <div className="bg-[#FAF8F3] p-4 rounded-xl border border-[#E6E0D2] flex flex-col items-center">
              <p className="text-[10px] font-bold uppercase text-[#B4AF9F] mb-4 w-full text-center md:text-left">
                Payment Screenshots (
                {selectedOrder.payment_screenshots?.length ||
                  (selectedOrder.screenshot_url ? 1 : 0)}
                )
              </p>
              {selectedOrder.payment_screenshots &&
              selectedOrder.payment_screenshots.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
                  {selectedOrder.payment_screenshots.map((path, idx) => (
                    <a
                      key={idx}
                      href={getImageUrl(path)}
                      target="_blank"
                      rel="noreferrer"
                      className="block w-full relative group"
                    >
                      <div className="absolute top-2 left-2 bg-[#14161F]/70 text-white text-[10px] font-bold px-2 py-1 rounded-md z-10 backdrop-blur-md">
                        Upload {idx + 1}
                      </div>
                      <img
                        src={getImageUrl(path)}
                        alt={`Payment Receipt ${idx + 1}`}
                        className="rounded-lg shadow-sm border border-[#E6E0D2] w-full h-40 md:h-48 object-cover cursor-zoom-in group-hover:opacity-90 transition-opacity"
                      />
                    </a>
                  ))}
                </div>
              ) : selectedOrder.screenshot_url ? (
                <a
                  href={getImageUrl(selectedOrder.screenshot_url)}
                  target="_blank"
                  rel="noreferrer"
                  className="block max-w-full"
                >
                  <img
                    src={getImageUrl(selectedOrder.screenshot_url)}
                    alt="Payment Receipt"
                    className="rounded-lg shadow-sm border border-[#E6E0D2] max-h-64 md:max-h-96 object-contain cursor-zoom-in w-full"
                  />
                </a>
              ) : (
                <p className="text-[#B4AF9F] font-bold italic py-4">
                  No screenshot provided.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}

/* ============================================================================
   ROOT PAGE (/gh-command/orders)
============================================================================ */

export default function OrdersPage() {
  const supabase = useSupabase();
  const router = useRouter();

  const [isLocked, setIsLocked] = useState(true);
  const [loginUser, setLoginUser] = useState("");
  const [loginPass, setLoginPass] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  useEffect(() => {
    let active = true;

    checkCommandSession()
      .then((authenticated) => {
        if (active) setIsLocked(!authenticated);
      })
      .catch(() => {
        if (active) setIsLocked(true);
      })
      .finally(() => {
        if (active) setLoadingAuth(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const isUnlocked = !isLocked && !loadingAuth;
  const { orders, loading, refresh } = useOrders(supabase, isUnlocked);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (signingIn) return;

    setSigningIn(true);
    setLoginError("");

    try {
      const success = await unlockCommand(loginUser, loginPass);

      if (success) {
        setIsLocked(false);
        setLoginPass("");
      } else {
        setLoginError("Invalid username or password.");
      }
    } catch {
      setLoginError("Unable to sign in. Please try again.");
    } finally {
      setSigningIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      const success = await logoutCommand();

      if (!success) {
        window.alert("Unable to sign out. Please try again.");
        return;
      }

      setIsLocked(true);
      setLoginPass("");
      setLoginUser("");
      setLoginError("");
      setIsSidebarOpen(false);
    } catch {
      window.alert("Unable to sign out. Please try again.");
    }
  };

  if (loadingAuth) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#14161F] text-[#B8862E]">
        <Loader2 className="animate-spin" size={40} />
      </div>
    );
  }

  if (isLocked) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#14161F] px-4 overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.04] pointer-events-none"
          style={{
            backgroundImage:
              "repeating-linear-gradient(0deg, transparent, transparent 27px, #B8862E 28px)",
          }}
        />
        <div className="bg-[#F6F3EC] p-6 sm:p-10 rounded-2xl shadow-2xl max-w-sm w-[95%] sm:w-full relative border border-[#E6E0D2]">
          <div className="absolute -top-9 left-1/2 -translate-x-1/2 h-16 w-16 bg-[#B8862E] rounded-full flex items-center justify-center border-4 border-[#14161F] shadow-xl">
            <Lock className="text-white" size={26} />
          </div>
          <p className="text-center text-[10px] font-bold uppercase tracking-[0.3em] text-[#B8862E] mt-8">
            Registrar Access
          </p>
          <h2 className="text-2xl sm:text-3xl font-serif font-bold text-center text-[#14161F] mt-1 mb-8">
            Ledger Locked
          </h2>
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-[10px] font-bold text-[#857D6E] uppercase tracking-widest mb-2">
                Username
              </label>
              <input
                type="text" required autoComplete="username"
                value={loginUser}
                onChange={(e) => setLoginUser(e.target.value)}
                className="w-full bg-white p-3.5 rounded-lg outline-none border border-[#E6E0D2] focus:border-[#B8862E] font-bold text-[#14161F] transition-colors"
                placeholder="Username"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-[#857D6E] uppercase tracking-widest mb-2">
                Password
              </label>
              <input
                type="password" required autoComplete="current-password"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                className="w-full bg-white p-3.5 rounded-lg outline-none border border-[#E6E0D2] focus:border-[#B8862E] font-bold text-[#14161F] transition-colors"
                placeholder="Password"
              />
            </div>
            {loginError && (
              <p className="text-[#B23B3B] text-xs font-bold text-center mt-2">
                {loginError}
              </p>
            )}
            <button
              type="submit" disabled={signingIn}
              className="w-full bg-[#14161F] hover:bg-[#22242F] text-white font-bold py-3.5 rounded-lg shadow-lg transition-all mt-4 tracking-wide"
            >
              Unlock Dashboard
            </button>
          </form>
        </div>
      </div>
    );
  }

  const navItems: {
    key: string;
    label: string;
    icon: React.ReactNode;
    route?: string;
  }[] = [
    { key: "Accounts", label: "ERP & Accounts", icon: <Wallet size={18} />, route: "/gh-command" },
    { key: "Orders", label: "Orders", icon: <ShoppingCart size={18} /> },
    {
      key: "Batch Management",
      label: "Batch Management",
      icon: <Layers size={18} />,
      route: "/gh-command/batches",
    },
    {
      key: "Bookings",
      label: "Bookings & Leads",
      icon: <CalendarDays size={18} />,
      route: "/gh-command/bookings",
    },
    {
      key: "Certificates",
      label: "Certificates",
      icon: <Award size={18} />,
      route: "/gh-command/certificate",
    },
    { key: "Reviews", label: "Reviews", icon: <Star size={18} />, route: "/gh-command/review" },
    { key: "VAT", label: "VAT", icon: <FileText size={18} />, route: "/gh-command/tax" },
    { key: "CRM", label: "CRM", icon: <Users size={18} />, route: "/gh-command/crm" },
  ];

  const handleNavClick = (route?: string) => {
    setIsSidebarOpen(false);
    if (route) {
      router.push(route);
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col md:flex-row bg-[#F6F3EC] text-[#14161F] font-sans">
      {/* Mobile Top Header */}
      <div className="md:hidden flex items-center justify-between bg-[#14161F] text-white p-4 shrink-0 shadow-md relative z-40">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded bg-[#B8862E] flex items-center justify-center text-[#14161F] font-serif font-bold">
            GH
          </div>
          <span className="font-serif font-bold">The Registrar</span>
        </div>
        <button
          onClick={() => setIsSidebarOpen(true)}
          className="text-[#B4AF9F] p-2 -mr-2"
        >
          <Menu size={24} />
        </button>
      </div>

      {/* Mobile Sidebar Overlay */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 z-40 md:hidden backdrop-blur-sm"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside
        className={`fixed md:relative z-50 transform transition-transform duration-300 w-72 bg-[#14161F] text-[#B4AF9F] flex flex-col h-full overflow-y-auto no-scrollbar border-r border-black/30 shrink-0 ${
          isSidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        }`}
      >
        <div className="p-8 flex items-center justify-between gap-4 md:justify-start">
          <div className="flex items-center gap-4">
            <div className="h-11 w-11 rounded-lg bg-[#B8862E] flex items-center justify-center text-[#14161F] font-serif font-bold text-lg shadow-lg">
              GH
            </div>
            <div>
              <p className="text-lg font-serif font-bold text-white tracking-tight leading-tight">
                The Registrar
              </p>
              <p className="text-[10px] uppercase font-bold tracking-[0.25em] text-[#B8862E]">
                Admin Ledger
              </p>
            </div>
          </div>
          <button
            onClick={() => setIsSidebarOpen(false)}
            className="md:hidden text-[#B4AF9F] hover:text-white"
          >
            <X size={24} />
          </button>
        </div>

        <nav className="flex-1 px-4 space-y-1 mt-4 pb-10">
          {navItems.map((item) => (
            <SidebarBtn
              key={item.key}
              icon={item.icon}
              label={item.label}
              active={item.key === "Orders"}
              onClick={() => handleNavClick(item.route)}
            />
          ))}
        </nav>

        <div className="p-4 border-t border-white/10 shrink-0">
          <SidebarBtn
            icon={<LogOut size={18} />}
            label="Lock Screen"
            color="text-[#C97B6B] hover:bg-[#B23B3B]/10"
            onClick={handleLogout}
          />
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 md:p-6 lg:p-10 h-full relative overflow-y-auto overflow-x-hidden">
        <OrdersManager
          supabase={supabase}
          data={orders}
          loading={loading}
          refresh={refresh}
        />
      </main>
    </div>
  );
}