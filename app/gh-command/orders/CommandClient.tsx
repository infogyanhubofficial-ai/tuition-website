"use client";

import { recordPath } from "@/lib/activity-record";
import {
  countPendingDepositVerifications,
  isPendingDepositVerification,
} from "@/lib/orders-verification-filter";
import { useCommandRefresh } from "@/lib/use-command-refresh";
import { invalidateCommandCache } from "@/lib/command-cache";

import { checkCommandSession, unlockCommand, logoutCommand } from "@/lib/command-session";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { CommandBrandChip } from "@/components/registrar/CommandUI";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Archive,
  Award,
  CalendarDays,
  CalendarRange,
  CheckSquare,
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
import { Modal } from "@/components/ui/learning-ui";

/* ============================================================================
   INTERFACES & HELPERS
============================================================================ */

function RecordLink({ order }: { order: Order }) {
  const online = ["enrollment", "Online Course"].includes(order.order_type) && order.enrollment_id && !order.leads_id;
  const physical = order.order_type === "Physical Class" && order.leads_id && !order.enrollment_id;
  if (!online && !physical) return null;
  return <a className="inline-flex items-center gap-1 text-blue-800 font-semibold underline" target="_blank" rel="noopener noreferrer"
    href={recordPath(order.id, online ? "online" : "physical", online ? order.enrollment_id : order.leads_id)}>
    <FileText size={14} /> View Activity Record
  </a>;
}

interface Order {
  order_operations: { state: "pending" | "confirmed"; version: number } | null;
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

const INITIAL_ORDERS_PAGE_SIZE = 200;
const ORDER_SELECT_FIELDS =
  "id,full_name,email,whatsapp_number,order_type,order_name,paid_amount,pending_amount,locked_price,remaining_amount,payment_screenshots,status,created_at,updated_at,user_id,enrollment_id,leads_id,bill_no,order_operations(state,version)";

function useOrders(supabase: any, enabled: boolean, loadAll: boolean) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);

  const fetchOrders = useCallback(async (forceFresh = false) => {
    if (forceFresh) {
      invalidateCommandCache("orders_v2");
      invalidateCommandCache("enrollments_v2");
      invalidateCommandCache("physical_leads");
    }
    setLoading(true);
    setError(null);

    async function fetchOrderRows() {
      if (!loadAll) {
        const result = await supabase
          .from("orders_v2")
          .select(ORDER_SELECT_FIELDS)
          .eq("deleted", false)
          .order("created_at", { ascending: false })
          .order("id")
          .range(0, INITIAL_ORDERS_PAGE_SIZE);
        if (result.error) return { data: null, error: result.error, more: false };
        const rows = result.data || [];
        const more = rows.length > INITIAL_ORDERS_PAGE_SIZE;
        return {
          data: more ? rows.slice(0, INITIAL_ORDERS_PAGE_SIZE) : rows,
          error: null,
          more,
        };
      }
      const data: any[] = [];
      for (let start = 0; ; start += 1000) {
        const result = await supabase
          .from("orders_v2")
          .select(ORDER_SELECT_FIELDS)
          .eq("deleted", false)
          .order("created_at", { ascending: false })
          .order("id")
          .range(start, start + 999);
        if (result.error) return { data: null, error: result.error, more: false };
        data.push(...(result.data || []));
        if ((result.data || []).length < 1000) return { data, error: null, more: false };
      }
    }

    async function fetchConfirmationsByIds(table: string, ids: string[]) {
      if (ids.length === 0) return { data: [], error: null };
      const out: any[] = [];
      const chunkSize = 200;
      for (let i = 0; i < ids.length; i += chunkSize) {
        const chunk = ids.slice(i, i + chunkSize);
        const res = await supabase
          .from(table)
          .select("id,is_confirmed")
          .eq("deleted", false)
          .in("id", chunk);
        if (res.error) return { data: out, error: res.error };
        out.push(...(res.data || []));
      }
      return { data: out, error: null };
    }

    const ordRes = await fetchOrderRows();

    if (ordRes.error) {
      console.error("Orders Fetch Error:", ordRes.error);
      setError(ordRes.error.message || "Unable to load orders. Please retry.");
      setLoading(false);
      return;
    }

    const rawOrders = ordRes.data || [];
    setHasMore(Boolean(ordRes.more));

    const enrIds = Array.from(
      new Set(
        rawOrders
          .filter((o: any) => ["enrollment", "Online Course"].includes(o.order_type) && Boolean(o.enrollment_id) && !o.leads_id)
          .map((o: any) => String(o.enrollment_id))
      )
    ) as string[];
    const leadIds = Array.from(
      new Set(
        rawOrders
          .filter((o: any) => o.order_type === "Physical Class" && Boolean(o.leads_id) && !o.enrollment_id)
          .map((o: any) => String(o.leads_id))
      )
    ) as string[];

    const [enrRes, leadRes] = await Promise.all([
      fetchConfirmationsByIds("enrollments_v2", enrIds),
      fetchConfirmationsByIds("physical_leads", leadIds),
    ]);

    if (enrRes.error || leadRes.error) {
      setError("Orders loaded, but admission confirmation statuses could not be fully fetched. Refresh to retry.");
    }

    const enrConfirmed = new Map<string, boolean>();
    (enrRes.data || []).forEach((e: any) => {
      enrConfirmed.set(String(e.id), Boolean(e.is_confirmed));
    });
    const leadConfirmed = new Map<string, boolean>();
    (leadRes.data || []).forEach((l: any) => {
      leadConfirmed.set(String(l.id), Boolean(l.is_confirmed));
    });

    const normalized: Order[] = rawOrders.map((o: any) => {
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
      setLastUpdatedAt(new Date());
    setLoading(false);
  }, [supabase, loadAll]);

  const manualRefresh = useCallback(() => fetchOrders(true), [fetchOrders]);

  useCommandRefresh(enabled, fetchOrders);

  return { orders, loading, error, hasMore, lastUpdatedAt, refresh: manualRefresh };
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
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`w-full min-h-[44px] flex items-center gap-3.5 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
        active
          ? "bg-white/12 text-white"
          : `hover:bg-white/8 ${color || "text-[#CBD5E1] hover:text-white"}`
      }`}
    >
      {active && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-[#F26B1D] rounded-r" aria-hidden="true" />
      )}
      <span aria-hidden="true">{icon}</span>
      <span>{label}</span>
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
    <div className="flex justify-between items-end flex-wrap gap-4 pb-5 border-b border-[#DCE5F7]">
      <div className="space-y-1">
        <CommandBrandChip eyebrow={eyebrow} />
        <h1 className="text-2xl md:text-3xl font-extrabold text-[#1B3B8B] tracking-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="text-[#5A6A85] font-medium mt-1 text-sm">{subtitle}</p>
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
      <label htmlFor="orders-search-input" className="sr-only">
        Search orders by customer name, email, or course name
      </label>
      <Search
        aria-hidden="true"
        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5B6472]"
        size={17}
      />
      <input
        id="orders-search-input"
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-h-[44px] pl-10 pr-4 py-2.5 bg-white rounded-lg border border-[#CBD5E1] outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2 font-medium text-[#111827] placeholder:text-[#9CA3AF] text-sm"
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
    <section
      aria-labelledby="order-insights-heading"
      className="bg-white rounded-xl border border-[#DCE3ED] p-4 md:p-5 space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 id="order-insights-heading" className="text-xs font-bold uppercase tracking-wider text-[#5B6472] flex items-center gap-2">
            <TrendingUp size={15} className="text-[#12326B]" aria-hidden="true" />
            <span>Order summary (NPR)</span>
          </h2>
        </div>
        <div className="flex flex-wrap gap-1 bg-[#F7F9FC] p-1 rounded-lg border border-[#DCE3ED]" role="group" aria-label="Order date scope">
          {rangeOptions.map((r) => (
            <button
              key={r.key}
              type="button"
              aria-pressed={rangeKey === r.key}
              onClick={() => setRangeKey(r.key)}
              className={`min-h-[40px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors flex-1 sm:flex-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] ${
                rangeKey === r.key
                  ? "bg-[#12326B] text-white"
                  : "text-[#374151] hover:bg-white"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {rangeKey === "custom" && (
        <fieldset className="border border-[#DCE3ED] bg-[#F7F9FC] rounded-lg p-3.5">
          <legend className="text-xs font-bold uppercase tracking-wider text-[#5B6472] px-1">
            Order date range (AD calendar)
          </legend>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 mt-1">
            <div className="flex items-center gap-2 flex-1 sm:flex-none">
              <CalendarRange size={15} className="text-[#12326B] shrink-0 hidden sm:block" aria-hidden="true" />
              <label htmlFor="order-date-from" className="text-xs font-semibold text-[#374151] shrink-0">
                From
              </label>
              <input
                id="order-date-from"
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="flex-1 sm:w-auto min-h-[44px] bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-sm font-medium text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B]"
              />
            </div>
            <div className="flex items-center gap-2 flex-1 sm:flex-none">
              <label htmlFor="order-date-to" className="text-xs font-semibold text-[#374151] shrink-0">
                To
              </label>
              <input
                id="order-date-to"
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="flex-1 sm:w-auto min-h-[44px] bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-sm font-medium text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B]"
              />
            </div>
          </div>
        </fieldset>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-[#DCFCE7]/50 border border-[#BBF7D0] rounded-xl p-4">
          <p className="text-xs font-semibold text-[#166534] mb-1">Verified paid (NPR)</p>
          <p className="text-xl md:text-2xl font-bold text-[#14532D] gh-num break-words">
            NPR {totalVerifiedAmount.toLocaleString()}
          </p>
          <p className="text-xs text-[#166534] mt-1 gh-num">
            {verified.length} verified order(s)
          </p>
        </div>
        <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl p-4">
          <p className="text-xs font-semibold text-[#9A3412] mb-1">Pending review (NPR)</p>
          <p className="text-xl md:text-2xl font-bold text-[#9A3412] gh-num break-words">
            NPR {totalPendingAmount.toLocaleString()}
          </p>
          <p className="text-xs text-[#9A3412] mt-1 gh-num">
            {inRange.filter((o) => o.pending_amount > 0).length} awaiting review
          </p>
        </div>
        <div className="bg-[#F7F9FC] border border-[#DCE3ED] rounded-xl p-4">
          <p className="text-xs font-semibold text-[#5B6472] mb-1">Orders in range</p>
          <p className="text-xl md:text-2xl font-bold text-[#111827] gh-num">
            {inRange.length}
          </p>
          <p className="text-xs text-[#5B6472] mt-1">matching selected period</p>
        </div>
      </div>

      <div>
        <p className="text-xs font-semibold text-[#5B6472] mb-2 flex items-center gap-1.5">
          <PieChart size={13} aria-hidden="true" /> Verified NPR by order type
        </p>
        {Object.keys(byType).length === 0 ? (
          <p className="text-xs text-[#5B6472]">No verified orders in this range.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {Object.entries(byType).map(([type, v]) => (
              <div
                key={type}
                className="bg-[#EEF4FD] border border-[#BFDBFE] rounded-lg px-3 py-1.5 flex items-center gap-2 text-xs"
              >
                <span className="font-semibold text-[#12326B]">{type}</span>
                <span className="font-bold text-[#111827] gh-num">
                  NPR {v.verifiedAmount.toLocaleString()}
                </span>
                <span className="text-[#5B6472] gh-num">({v.count})</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/* ============================================================================
   ORDERS MANAGER
============================================================================ */

function OrdersManager({
  supabase,
  data,
  loading,
  error,
  hasMore,
  loadAll,
  onLoadAll,
  lastUpdatedAt,
  refresh,
}: {
  supabase: any;
  data: Order[];
  loading: boolean;
  error: string | null;
  hasMore: boolean;
  loadAll: boolean;
  onLoadAll: () => void;
  lastUpdatedAt: Date | null;
  refresh: () => void;
}) {
  const [saving, setSaving] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ id: string; error?: boolean; text: string } | null>(null);
  const operation = (order: Order) => {
    const current = order.order_operations;
    return <label className="block text-xs font-semibold text-[#12326B]">
      Order status
      <select aria-label={"Order status for " + order.full_name}
        className="mt-1 block w-full rounded-lg border border-[#DCE3ED] bg-white p-2.5"
        value={current?.state ?? "pending"} disabled={!!saving}
        onChange={async e => {
          const state = e.currentTarget.value;
          setSaving(order.id);
          setNotice(null);
          try {
            const response = await fetch("/gh-command/orders/operation", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id: order.id, state, version: current?.version ?? 0 }),
            });
            const body = await response.json();
            if (!response.ok) throw Error(body.error || "Change failed. Refresh this order.");
            setNotice({ id: order.id, text: "Order " + state + ". Payment and admission unchanged." });
            await refresh();
          } catch (error) {
            setNotice({ id: order.id, error: true, text: error instanceof Error ? error.message : "Refresh and retry." });
          } finally { setSaving(null); }
        }}>
        <option value="pending">Pending</option>
        <option value="confirmed">Confirmed</option>
      </select>
      {notice?.id === order.id && <span role={notice.error ? "alert" : "status"}
        className={notice.error ? "text-red-700" : "text-emerald-700"}>{notice.text}</span>}
    </label>;
  };
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  useEffect(() => {
    if (searchQuery.trim().length > 0 && hasMore && !loadAll) {
      onLoadAll();
    }
  }, [searchQuery, hasMore, loadAll, onLoadAll]);
  const [statusFilter, setStatusFilter] = useState<
    "all" | "pending_deposit" | "pending" | "verified" | "rejected"
  >("all");
  const [orderTypeFilter, setOrderTypeFilter] = useState<
    "all" | "recording" | "Online Course" | "physical" | "others"
  >("all");
  const [showAllOrders, setShowAllOrders] = useState(true);
  const [reviewingOrderId, setReviewingOrderId] = useState<string | null>(null);
  const [archiveError, setArchiveError] = useState<{ orderId: string; message: string } | null>(null);

  const pendingDepositCount = useMemo(
    () => countPendingDepositVerifications(data),
    [data]
  );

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
          : statusFilter === "pending_deposit"
          ? isPendingDepositVerification(o)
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
    setReviewingOrderId(order.id);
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
    } finally {
      setReviewingOrderId(null);
    }
    await refresh();
    setSelectedOrder(null);
  };

  const handleVerifyPayment = (order: Order) => reviewPayment(order, "verify");
  const handleRejectPayment = (order: Order) => reviewPayment(order, "reject");
  const handleDelete = async (id: string) => {
    const row = data.find((o: Order) => o.id === id);
    if (!row || !row.id || !row.updated_at) {
      const msg = "Activity Record or reviewed version missing. Refresh and review before archiving.";
      setArchiveError({ orderId: id, message: msg });
      alert(msg);
      return;
    }
    if (!confirm("Archive this record and its linked booking or activity record? Financial history is retained.")) return;
    setArchiveError(null);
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
        const msg = result?.error || "Archive blocked or unavailable. Refresh and review before retrying.";
        setArchiveError({ orderId: row.id, message: msg });
        alert(msg);
      }
    } catch {
      const msg = "Archive service unavailable. Refresh and review before retrying.";
      setArchiveError({ orderId: row.id, message: msg });
      alert(msg);
    }
    await refresh();
  };

  const statusColors: Record<string, string> = {
    pending: "bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA]",
    verified: "bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]",
    rejected: "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]",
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
        eyebrow="Finance & Verification"
        title="Orders & Activity Records"
        subtitle="Verify payment proofs, confirm admissions, and review NPR balances."
        action={
          <div className="flex flex-wrap items-center gap-3">
            {lastUpdatedAt && (
              <span className="text-xs font-medium text-[#5B6472] gh-num" role="status" aria-live="polite">
                Last refreshed {lastUpdatedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </span>
            )}
            {hasMore && !loadAll && (
              <button
                type="button"
                onClick={onLoadAll}
                disabled={loading}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-[#BFDBFE] bg-[#EEF4FD] px-3.5 py-2 text-xs font-semibold text-[#12326B] hover:bg-[#DBEAFE] transition-colors"
              >
                <span>Showing latest {data.length} · Load All Historical Orders</span>
              </button>
            )}
            <button
              type="button"
              onClick={refresh}
              disabled={loading}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#12326B] hover:bg-[#EEF4FD] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B]"
            >
              <RefreshCw size={15} aria-hidden="true" className={loading ? "animate-spin" : ""} />
              <span>{loading ? "Refreshing…" : "Refresh"}</span>
            </button>
          </div>
        }
      />

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
        >
          <span className="flex items-center gap-2 font-medium">
            <AlertCircle size={16} aria-hidden="true" /> {error}
          </span>
          <button
            type="button"
            onClick={refresh}
            className="min-h-[36px] rounded-lg border border-[#FCA5A5] bg-white px-3 py-1.5 text-xs font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
          >
            Retry
          </button>
        </div>
      )}

      <OrderInsights data={data} />

      {/* Dedicated Deposit Verification Quick Filter Bar */}
      <div
        role="group"
        aria-label="Quick order verification filters"
        className="flex flex-wrap items-center gap-2"
      >
        <button
          type="button"
          onClick={() =>
            setStatusFilter((prev) =>
              prev === "pending_deposit" ? "all" : "pending_deposit"
            )
          }
          aria-pressed={statusFilter === "pending_deposit"}
          className={`min-h-[44px] inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] ${
            statusFilter === "pending_deposit"
              ? "bg-[#F37021] text-white border-[#D95D14] shadow-xs"
              : pendingDepositCount > 0
              ? "bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA] hover:bg-[#FFEDD5]"
              : "bg-white text-[#5B6472] border-[#DCE3ED] hover:bg-[#F7F9FC]"
          }`}
        >
          <AlertCircle size={15} aria-hidden="true" />
          <span>Pending Deposit Verification</span>
          <span
            className={`inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-extrabold tabular-nums ${
              statusFilter === "pending_deposit"
                ? "bg-white/20 text-white"
                : pendingDepositCount > 0
                ? "bg-[#F37021] text-white"
                : "bg-[#EEF2F7] text-[#5B6472]"
            }`}
          >
            {loading && data.length === 0 ? "…" : pendingDepositCount}
          </span>
        </button>

        {statusFilter === "pending_deposit" && (
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3ED] bg-white px-3 py-2 text-xs font-semibold text-[#12326B] hover:bg-[#EEF4FD]"
          >
            <X size={14} aria-hidden="true" />
            <span>Show all orders</span>
          </button>
        )}

        {statusFilter === "pending_deposit" && (
          <span className="text-xs font-medium text-[#5B6472]">
            Showing only orders with submitted deposit/payment proof awaiting Accept or Reject.
          </span>
        )}
      </div>

      <div className="flex flex-col sm:flex-row flex-wrap gap-3 items-stretch sm:items-center w-full">
        <div className="w-full sm:flex-1 sm:min-w-[240px]">
          <SearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search by customer name, email, or course..."
          />
        </div>
        <select
          aria-label="Filter by payment status"
          className="w-full sm:w-auto min-h-[44px] bg-white border border-[#CBD5E1] rounded-lg px-3.5 py-2 text-sm font-medium text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B]"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
        >
          <option value="all">All payment statuses</option>
          <option value="pending_deposit">
            Pending Deposit Verification ({pendingDepositCount})
          </option>
          <option value="pending">Needs Review (All Pending)</option>
          <option value="verified">Verified Only</option>
          <option value="rejected">Rejected Only</option>
        </select>
        <select
          aria-label="Filter by order type"
          className="w-full sm:w-auto min-h-[44px] bg-white border border-[#CBD5E1] rounded-lg px-3.5 py-2 text-sm font-medium text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B]"
          value={orderTypeFilter}
          onChange={(e) => setOrderTypeFilter(e.target.value as any)}
        >
          <option value="all">All Types</option>
          <option value="recording">Recording</option>
          <option value="Online Course">Online Course</option>
          <option value="physical">Physical Class</option>
          <option value="others">Others</option>
        </select>
        <label className="w-full sm:w-auto min-h-[44px] flex items-center gap-2 cursor-pointer text-sm font-medium text-[#111827] bg-white border border-[#CBD5E1] px-3.5 py-2 rounded-lg whitespace-nowrap">
          <input
            type="checkbox"
            checked={showAllOrders}
            onChange={(e) => setShowAllOrders(e.target.checked)}
            className="w-4 h-4 rounded accent-[#12326B] cursor-pointer shrink-0"
          />
          <span>Show all time</span>
        </label>
      </div>

      {/* MOBILE STACKED ORDER CARDS (< 768px) */}
      <div className="md:hidden space-y-3">
        {filteredData.length === 0 ? (
          <div className="bg-white rounded-xl border border-[#DCE3ED] p-6 text-center text-sm text-[#5B6472]">
            {loading
              ? "Loading orders…"
              : `No orders match current filters (${statusFilter}, ${orderTypeFilter}, ${showAllOrders ? "all time" : "last 3 days"}).`}
          </div>
        ) : (
          filteredData.map((order) => {
            const remainingAmount = Math.max(
              0,
              order.remaining_amount ?? ((order.locked_price ?? 0) - (order.paid_amount ?? 0))
            );
            const isBusy = reviewingOrderId === order.id;
            const hasArchiveErr = archiveError?.orderId === order.id;

            return (
              <article key={order.id} className="bg-white rounded-xl border border-[#DCE3ED] p-4 space-y-3">
                {operation(order)}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold border capitalize ${statusColors[order.status] || "bg-[#F7F9FC] text-[#374151] border-[#DCE3ED]"}`}>
                      {order.status === "verified" ? <CheckSquare size={12} aria-hidden="true" /> : <AlertCircle size={12} aria-hidden="true" />}
                      <span>Payment · {order.status}</span>
                    </span>
                    <h3 className="text-base font-bold text-[#111827] break-words mt-1.5">{order.full_name}</h3>
                    <p className="text-xs text-[#5B6472] break-all">{order.email} · {order.contact_number}</p>
                  </div>
                  <span className="text-xs text-[#5B6472] shrink-0">
                    {timeAgo(order.updated_at || order.created_at)}
                  </span>
                </div>

                <div className="rounded-lg bg-[#F7F9FC] border border-[#EEF2F7] p-3 text-xs space-y-1.5">
                  <p className="font-semibold text-[#111827] break-words">
                    <span className="text-[#5B6472] uppercase mr-1.5">{order.order_type}:</span>
                    {order.order_name}
                  </p>
                    <RecordLink order={order} />
                  <div className="grid grid-cols-3 gap-2 pt-1 gh-num">
                    <div>
                      <span className="text-[#5B6472] block">Verified</span>
                      <strong className="text-[#166534]">NPR {order.paid_amount.toLocaleString()}</strong>
                    </div>
                    <div>
                      <span className="text-[#5B6472] block">Pending</span>
                      <strong className="text-[#9A3412]">NPR {order.pending_amount.toLocaleString()}</strong>
                    </div>
                    <div>
                      <span className="text-[#5B6472] block">Remaining</span>
                      <strong className="text-[#111827]">NPR {remainingAmount.toLocaleString()}</strong>
                    </div>
                  </div>
                </div>

                {order.admission_confirmed === true ? (
                  <p className="w-full rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] px-2.5 py-1.5 text-center text-xs font-semibold text-[#166534]">
                    Admission confirmed
                  </p>
                ) : (
                  order.admission_confirmed === false &&
                  order.pending_amount === 0 &&
                  ["pending", "verified"].includes(order.status) &&
                  ((["enrollment", "Online Course"].includes(order.order_type) &&
                    order.enrollment_id &&
                    !order.leads_id) ||
                    (order.order_type === "Physical Class" &&
                      order.leads_id &&
                      !order.enrollment_id)) && (
                    <button
                      type="button"
                      disabled={confirmingOrderId === order.id}
                      onClick={() => handleManualConfirmation(order)}
                      className="min-h-[44px] w-full rounded-lg border border-[#12326B] bg-white px-3 py-2 text-xs font-semibold text-[#12326B] hover:bg-[#EEF4FD] disabled:opacity-50"
                    >
                      {confirmingOrderId === order.id ? "Confirming…" : "Confirm admission"}
                    </button>
                  )
                )}

                {hasArchiveErr && (
                  <p role="alert" className="text-xs font-semibold text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-2.5">
                    {archiveError.message}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  {order.pending_amount > 0 && (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleVerifyPayment(order)}
                        className="min-h-[44px] flex-1 px-3 py-2 bg-[#166534] text-white text-xs font-semibold rounded-lg disabled:opacity-60"
                      >
                        {isBusy ? "Processing…" : `Verify NPR ${order.pending_amount.toLocaleString()}`}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRejectPayment(order)}
                        className="min-h-[44px] flex-1 px-3 py-2 bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs font-semibold rounded-lg disabled:opacity-60"
                      >
                        {isBusy ? "Processing…" : "Reject"}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(order)}
                    className="min-h-[44px] flex-1 px-3 py-2 bg-[#EEF4FD] border border-[#BFDBFE] text-[#12326B] text-xs font-semibold rounded-lg"
                  >
                    Details
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(order.id)}
                    aria-label={`Archive order for ${order.full_name}`}
                    className="min-h-[44px] min-w-[44px] px-3 py-2 text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg inline-flex items-center justify-center"
                  >
                    <Archive size={16} aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* DESKTOP TABLE IN KEYBOARD-SCROLLABLE REGION */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Order review queue"
        className="hidden md:block gh-table-region bg-white rounded-xl border border-[#DCE3ED] overflow-x-auto w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#12326B]"
      >
        <table className="w-full text-left border-collapse min-w-[860px]">
          <thead>
            <tr className="bg-[#F7F9FC] border-b border-[#DCE3ED] text-xs font-bold text-[#5B6472] uppercase tracking-wider">
              <th scope="col" className="p-4">Last updated</th>
              <th scope="col" className="p-4">Customer</th>
              <th scope="col" className="p-4">Order &amp; Financial details (NPR)</th>
              <th scope="col" className="p-4">Status &amp; Review</th>
              <th scope="col" className="p-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2F7]">
            {filteredData.map((order) => {
              const remainingAmount = Math.max(
                0,
                order.remaining_amount ?? ((order.locked_price ?? 0) - (order.paid_amount ?? 0))
              );
              const isBusy = reviewingOrderId === order.id;
              const hasArchiveErr = archiveError?.orderId === order.id;
              return (
                <tr
                  key={order.id}
                  className="hover:bg-[#F7F9FC]"
                >
                  <td className="p-4 text-xs text-[#374151] font-medium whitespace-nowrap align-top">
                    {new Date(order.updated_at || order.created_at).toLocaleDateString()}
                    <p className="text-xs text-[#5B6472] mt-0.5">
                      {timeAgo(order.updated_at || order.created_at)}
                    </p>
                    <p className="text-[11px] font-mono text-[#5B6472] mt-1">
                      Ref: {String(order.id ?? "").slice(0, 8)}
                    </p>
                  </td>
                  <td className="p-4 align-top">
                    <p className="font-semibold text-sm text-[#111827] break-words max-w-[180px]">
                      {order.full_name}
                    </p>
                    <p className="text-xs text-[#5B6472] mt-1 gh-num">{order.contact_number}</p>
                    <p className="text-xs text-[#5B6472] break-all max-w-[180px]">{order.email}</p>
                  </td>
                  <td className="p-4 align-top">
                    <p className="text-xs font-semibold text-[#111827] mb-2">
                      <span className="uppercase text-[11px] font-bold tracking-wider bg-[#EEF4FD] text-[#12326B] border border-[#DCE3ED] px-2 py-0.5 rounded mr-2">
                        {order.order_type}
                      </span>
                      <span className="break-words">{order.order_name}</span>
                    </p>
                    <RecordLink order={order} />
                    <div className="flex flex-col gap-1 bg-[#F7F9FC] p-2.5 rounded-lg border border-[#DCE3ED] text-xs gh-num max-w-[260px]">
                      <div className="flex justify-between">
                        <span className="text-[#5B6472]">Verified paid:</span>
                        <strong className="text-[#166534]">
                          NPR {order.paid_amount.toLocaleString()} / {order.locked_price.toLocaleString()}
                        </strong>
                      </div>
                      {order.pending_amount > 0 && (
                        <div className="flex justify-between">
                          <span className="text-[#9A3412] font-semibold">Pending review:</span>
                          <strong className="text-[#9A3412]">NPR {order.pending_amount.toLocaleString()}</strong>
                        </div>
                      )}
                      <div className="flex justify-between border-t border-[#DCE3ED] pt-1">
                        <span className="text-[#5B6472]">Remaining:</span>
                        <strong className="text-[#111827]">NPR {remainingAmount.toLocaleString()}</strong>
                      </div>
                    </div>
                    {order.admission_confirmed === true ? (
                  <p className="w-full rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] px-2.5 py-1.5 text-center text-xs font-semibold text-[#166534]">
                    Admission confirmed
                  </p>
                ) : (
                  order.admission_confirmed === false &&
                  order.pending_amount === 0 &&
                  ["pending", "verified"].includes(order.status) &&
                  ((["enrollment", "Online Course"].includes(order.order_type) &&
                    order.enrollment_id &&
                    !order.leads_id) ||
                    (order.order_type === "Physical Class" &&
                      order.leads_id &&
                      !order.enrollment_id)) && (
                    <button
                      type="button"
                      disabled={confirmingOrderId === order.id}
                      onClick={() => handleManualConfirmation(order)}
                      className="min-h-[44px] w-full rounded-lg border border-[#12326B] bg-white px-3 py-2 text-xs font-semibold text-[#12326B] hover:bg-[#EEF4FD] disabled:opacity-50"
                    >
                      {confirmingOrderId === order.id ? "Confirming…" : "Confirm admission"}
                    </button>
                  )
                )}

                {hasArchiveErr && (
                      <p role="alert" className="mt-2 text-xs font-semibold text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-2.5 py-1.5">
                        {archiveError.message}
                      </p>
                    )}
                  </td>
                  <td className="p-4 align-top">
                    <div className="flex flex-col gap-2 w-[156px]">
                      {operation(order)}
                      <span
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold capitalize border ${
                          statusColors[order.status] ||
                          "bg-[#F7F9FC] text-[#374151] border-[#DCE3ED]"
                        }`}
                      >
                        {order.status === "verified" ? (
                          <CheckSquare size={13} aria-hidden="true" />
                        ) : (
                          <AlertCircle size={13} aria-hidden="true" />
                        )}
                        <span>Payment · {order.status}</span>
                      </span>

                      {order.admission_confirmed === true ? (
                        <span className="w-full rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] px-2.5 py-1.5 text-center text-xs font-semibold text-[#166534]">
                          Admission confirmed
                        </span>
                      ) : (
                        order.admission_confirmed === false &&
                        order.pending_amount === 0 &&
                        ["pending", "verified"].includes(order.status) &&
                        ((["enrollment", "Online Course"].includes(order.order_type) &&
                          order.enrollment_id &&
                          !order.leads_id) ||
                          (order.order_type === "Physical Class" &&
                            order.leads_id &&
                            !order.enrollment_id)) && (
                          <button
                            type="button"
                            disabled={confirmingOrderId === order.id}
                            onClick={() => handleManualConfirmation(order)}
                            className="min-h-[44px] w-full rounded-lg border border-[#12326B] px-2.5 py-2 text-xs font-semibold text-[#12326B] hover:bg-[#EEF4FD] disabled:opacity-50"
                          >
                            {confirmingOrderId === order.id ? "Confirming…" : "Confirm admission"}
                          </button>
                        )
                      )}

                      {order.pending_amount > 0 && (
                        <div className="flex flex-col gap-1.5 border-t border-[#DCE3ED] pt-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleVerifyPayment(order)}
                            className="min-h-[44px] px-3 py-2 bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 disabled:opacity-60"
                          >
                            <CheckSquare size={14} aria-hidden="true" />
                            <span>{isBusy ? "Processing…" : "Verify"}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRejectPayment(order)}
                            className="min-h-[44px] px-3 py-2 bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B] text-xs font-semibold rounded-lg disabled:opacity-60"
                          >
                            {isBusy ? "Processing…" : "Reject"}
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="p-4 text-right align-top">
                    <div className="flex justify-end items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedOrder(order)}
                        aria-label={`Open details for order ${String(order.id ?? "").slice(0, 8)} (${order.full_name})`}
                        className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#EEF4FD] text-xs font-semibold text-[#12326B] whitespace-nowrap"
                      >
                        Details
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(order.id)}
                        aria-label={`Archive order ${String(order.id ?? "").slice(0, 8)} (${order.full_name})`}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg hover:bg-[#FEE2E2] transition-colors"
                        title="Archive order"
                      >
                        <Archive size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {filteredData.length === 0 && (
              <tr>
                <td colSpan={5} className="p-8 text-center text-sm font-medium text-[#5B6472]">
                  {loading
                    ? "Loading orders…"
                    : `No orders match current filters (${statusFilter}, ${orderTypeFilter}, ${showAllOrders ? "all time" : "last 3 days"}).`}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {selectedOrder && (
        <Modal
          title={`Order details · Ref ${selectedOrder.id.slice(0, 8)}`}
          subtitle={`${selectedOrder.full_name} · ${selectedOrder.order_type}`}
          size="lg"
          onClose={() => setSelectedOrder(null)}
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EEF2F7]">
              <span
                className={`inline-flex items-center gap-1.5 text-xs capitalize px-3 py-1 rounded-md border font-semibold ${
                  statusColors[selectedOrder.status] || "bg-[#F7F9FC] text-[#374151]"
                }`}
              >
                {selectedOrder.status}
              </span>
              <span className="text-xs font-mono text-[#5B6472] select-all break-all">
                Full ref: {selectedOrder.id}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div className="bg-[#F7F9FC] p-4 rounded-xl border border-[#DCE3ED] flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B6472]">Customer details</h3>
                  <p className="break-words"><strong className="text-[#111827]">Name:</strong> {selectedOrder.full_name}</p>
                  <p className="break-all"><strong className="text-[#111827]">Email:</strong> {selectedOrder.email}</p>
                  <p className="gh-num"><strong className="text-[#111827]">Phone:</strong> {selectedOrder.contact_number}</p>
                </div>
                <a
                  href={`https://wa.me/${(selectedOrder.contact_number || "").replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] flex items-center justify-center gap-2 bg-[#15803D] hover:bg-[#166534] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors w-full"
                >
                  <MessageCircle size={15} aria-hidden="true" />
                  <span>Contact on WhatsApp</span>
                </a>
              </div>

              <div className="bg-[#F7F9FC] p-4 rounded-xl border border-[#DCE3ED] space-y-1.5 gh-num">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B6472]">Financial details (NPR)</h3>
                <p className="break-words"><strong className="text-[#111827]">Order:</strong> {selectedOrder.order_name}</p>
                <p>
                  <strong className="text-[#111827]">Verified paid:</strong>{" "}
                  <span className="font-bold text-[#166534]">NPR {selectedOrder.paid_amount.toLocaleString()}</span>{" "}
                  / NPR {selectedOrder.locked_price.toLocaleString()}
                </p>
                <p>
                  <strong className="text-[#111827]">Pending review:</strong>{" "}
                  <span className="font-bold text-[#9A3412]">NPR {selectedOrder.pending_amount.toLocaleString()}</span>
                </p>
                <p>
                  <strong className="text-[#111827]">Remaining balance:</strong>{" "}
                  <span className="font-bold text-[#991B1B]">
                    NPR{" "}
                    {Math.max(
                      0,
                      selectedOrder.remaining_amount ?? ((selectedOrder.locked_price ?? 0) - (selectedOrder.paid_amount ?? 0))
                    ).toLocaleString()}
                  </span>
                </p>
                <p className="pt-2 border-t border-[#DCE3ED] text-xs text-[#5B6472]">
                  Created: {new Date(selectedOrder.created_at).toLocaleString()}
                </p>
                <p className="text-xs text-[#5B6472]">
                  Updated: {new Date(selectedOrder.updated_at || selectedOrder.created_at).toLocaleString()}
                </p>
              </div>
            </div>

            {selectedOrder.pending_amount > 0 && (
              <div className="bg-[#FFF7ED] p-4 rounded-xl border border-[#FED7AA] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-[#9A3412] font-bold text-sm">Payment proof awaiting review</p>
                  <p className="text-[#374151] text-xs mt-1">
                    Review the screenshot below before verifying or rejecting{" "}
                    <strong className="gh-num">NPR {selectedOrder.pending_amount.toLocaleString()}</strong>.
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={reviewingOrderId === selectedOrder.id}
                    onClick={() => handleVerifyPayment(selectedOrder)}
                    className="min-h-[44px] px-4 py-2 bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 disabled:opacity-60"
                  >
                    <CheckSquare size={14} aria-hidden="true" />
                    <span>{reviewingOrderId === selectedOrder.id ? "Processing…" : "Verify"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={reviewingOrderId === selectedOrder.id}
                    onClick={() => handleRejectPayment(selectedOrder)}
                    className="min-h-[44px] px-4 py-2 bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B] text-xs font-semibold rounded-lg disabled:opacity-60"
                  >
                    {reviewingOrderId === selectedOrder.id ? "Processing…" : "Reject"}
                  </button>
                </div>
              </div>
            )}

            <div className="bg-[#F7F9FC] p-4 rounded-xl border border-[#DCE3ED]">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B6472] mb-3">
                Payment screenshots ({selectedOrder.payment_screenshots?.length || (selectedOrder.screenshot_url ? 1 : 0)})
              </h3>
              {selectedOrder.payment_screenshots && selectedOrder.payment_screenshots.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {selectedOrder.payment_screenshots.map((path, idx) => (
                    <a
                      key={idx}
                      href={getImageUrl(path)}
                      target="_blank"
                      rel="noreferrer"
                      className="block relative group"
                    >
                      <span className="absolute top-2 left-2 bg-[#111827]/80 text-white text-xs font-semibold px-2 py-0.5 rounded z-10">
                        Upload {idx + 1}
                      </span>
                      <img
                        src={getImageUrl(path)}
                        alt={`Payment receipt ${idx + 1}`}
                        className="rounded-lg border border-[#DCE3ED] w-full h-44 object-cover"
                      />
                    </a>
                  ))}
                </div>
              ) : selectedOrder.screenshot_url ? (
                <a href={getImageUrl(selectedOrder.screenshot_url)} target="_blank" rel="noreferrer" className="block">
                  <img
                    src={getImageUrl(selectedOrder.screenshot_url)}
                    alt="Payment receipt"
                    className="rounded-lg border border-[#DCE3ED] max-h-80 object-contain w-full bg-white"
                  />
                </a>
              ) : (
                <p className="text-sm text-[#5B6472] py-3">No screenshot provided.</p>
              )}
            </div>
          </div>
        </Modal>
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

  const [loadAllOrders, setLoadAllOrders] = useState(false);
  const isUnlocked = !isLocked && !loadingAuth;
  const { orders, loading, error, hasMore, lastUpdatedAt, refresh } = useOrders(
    supabase,
    isUnlocked,
    loadAllOrders
  );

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
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#0D2350] text-white">
        <Loader2 className="animate-spin" size={36} aria-hidden="true" />
      </div>
    );
  }

  if (isLocked) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-start sm:items-center justify-center overflow-y-auto bg-[#EFF4FA] px-4 py-10">
        <section
          aria-labelledby="orders-lock-heading"
          className="bg-white p-6 sm:p-8 rounded-2xl shadow-sm max-w-md w-full border border-[#DCE3ED] space-y-5"
        >
          <div className="space-y-2 pb-4 border-b border-[#EEF2F7]">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#EEF4FD] border border-[#DCE3ED] px-2.5 py-1 text-xs font-semibold text-[#12326B]">
              <Lock size={13} aria-hidden="true" />
              <span>Workspace access · Staff sign-in</span>
            </span>
            <h1 id="orders-lock-heading" className="text-2xl font-bold text-[#111827] tracking-tight">
              Orders workspace locked
            </h1>
            <p className="text-sm text-[#5B6472]">
              Sign in with authorized registrar credentials to access order verification.
            </p>
          </div>
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label htmlFor="orders-lock-user" className="block text-sm font-semibold text-[#111827] mb-1.5">
                Username
              </label>
              <input
                id="orders-lock-user"
                type="text"
                required
                autoComplete="username"
                value={loginUser}
                onChange={(e) => setLoginUser(e.target.value)}
                className="w-full min-h-[48px] bg-white px-4 py-3 rounded-lg border border-[#CBD5E1] text-base text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
                placeholder="Staff username"
              />
            </div>
            <div>
              <label htmlFor="orders-lock-pass" className="block text-sm font-semibold text-[#111827] mb-1.5">
                Password
              </label>
              <input
                id="orders-lock-pass"
                type="password"
                required
                autoComplete="current-password"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                className="w-full min-h-[48px] bg-white px-4 py-3 rounded-lg border border-[#CBD5E1] text-base text-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
                placeholder="Password"
              />
            </div>
            {loginError && (
              <p role="alert" className="text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg p-3 text-sm font-medium">
                {loginError}
              </p>
            )}
            <button
              type="submit"
              disabled={signingIn}
              className="w-full min-h-[48px] bg-[#12326B] hover:bg-[#0C2350] disabled:bg-[#475569] text-white font-semibold py-3 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
            >
              {signingIn ? "Unlocking workspace…" : "Unlock orders workspace"}
            </button>
          </form>
        </section>
      </div>
    );
  }

  return (
    <OrdersManager
      supabase={supabase}
      data={orders}
      loading={loading}
      error={error}
      hasMore={hasMore}
      loadAll={loadAllOrders}
      onLoadAll={() => setLoadAllOrders(true)}
      lastUpdatedAt={lastUpdatedAt}
      refresh={refresh}
    />
  );
}