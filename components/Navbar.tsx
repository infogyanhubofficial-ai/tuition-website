'use client';

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  Menu,
  X,
  House,
  MonitorPlay,
  GraduationCap,
  Settings,
  BookOpen,
  Search,
  ChevronRight,
  Video,
  BookMarked,
  Bell,
  LayoutDashboard,
  AlertCircle,
  CheckCircle,
  ShieldAlert,
  ShoppingBag,
  MessageCircle,
  Package,
} from "lucide-react";

const LOGO_URL = "/logo.webp";

// Data for the universal Go-to-Page Command Palette
const searchData = [
  { label: "Home", description: "Platform overview and course finder", href: "/", icon: House },
  { label: "Physical Classes", description: "In-person training in New Baneshwor", href: "/offline-class", icon: BookMarked },
  { label: "Online Class", description: "Live instructor-led cohorts", href: "/onlinecourse", icon: MonitorPlay },
  { label: "Recordings", description: "Self-paced recorded courses", href: "/recording", icon: Video },
  { label: "Career-Ready Bundles", description: "Multi-course engineering packages", href: "/#bundles-section", icon: Package },
  { label: "Certificates", description: "Verify an issued GyanHub credential", href: "/certificate", icon: GraduationCap },
  { label: "Dashboard", description: "Your courses, billing, and certificates", href: "/dashboard", icon: Settings },
];

const NAV_LINKS = [
  { label: "Home", href: "/", icon: House },
  { label: "Physical Classes", href: "/offline-class", icon: BookMarked },
  { label: "Live Online", href: "/onlinecourse", icon: MonitorPlay },
  { label: "Recordings", href: "/recording", icon: Video },
  { label: "Certificates", href: "/certificate", icon: GraduationCap },
];

interface AppNotification {
  id: string;
  text: string;
  time: string;
  type: "urgent" | "warning" | "info" | "success";
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  actionUrl: string;
}

export default function Navbar() {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  const [user, setUser] = useState<any>(null);
  const [loadingUser, setLoadingUser] = useState(true);

  // Notification State
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [hasUnread, setHasUnread] = useState(false);
  const notifDropdownRef = useRef<HTMLDivElement>(null);
  const notifTriggerRef = useRef<HTMLButtonElement>(null);

  // Go-to-Page Search Palette State
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeSearchIdx, setActiveSearchIdx] = useState(0);
  const searchDialogRef = useRef<HTMLDialogElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchOpenerRef = useRef<HTMLElement | null>(null);
  const searchBackdropDownRef = useRef(false);
  const searchUnmountingRef = useRef(false);
  const navigatingRef = useRef(false);

  // Mobile Menu Native Dialog Refs
  const mobileDialogRef = useRef<HTMLDialogElement>(null);
  const mobileCloseRef = useRef<HTMLButtonElement>(null);
  const mobileOpenerRef = useRef<HTMLButtonElement>(null);
  const mobileBackdropDownRef = useRef(false);
  const mobileUnmountingRef = useRef(false);

  const [logoError, setLogoError] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const progressBarRef = useRef<HTMLDivElement>(null);

  const [supabase] = useState(() => createClient());

  const fetchUserActivity = useCallback(
    async (currentUser: any) => {
      const uid = currentUser.id;
      const email = currentUser.email;

      try {
        // Release 035 safeguard: always exclude soft-deleted enrollments and orders.
        // Select only fields needed for navbar notifications (avoid select('*') and avoid scanning course_batches_v2 when unenrolled).
        const ownerOr = email
          ? "user_id.eq." + uid + ",and(user_id.is.null,email.eq." + JSON.stringify(email) + ")"
          : "user_id.eq." + uid;
        const [enrollRes, orderRes, messagesRes] = await Promise.all([
          supabase
            .from("enrollments_v2")
            .select("id,batch_id,is_confirmed")
            .eq("deleted", false)
            .or(ownerOr),
          supabase
            .from("orders_v2")
            .select("id,order_name,status,remaining_amount,created_at,updated_at")
            .eq("deleted", false)
            .or(ownerOr),
          supabase
            .from("messages")
            .select("id,sender_role,content,created_at")
            .eq("user_id", uid)
            .order("created_at", { ascending: false })
            .limit(10),
        ]);

        const enrollments = enrollRes.data || [];
        const orders = orderRes.data || [];
        const messages = messagesRes.data || [];

        let batches: Array<{
          id: string;
          syllabus_id: number | null;
          batch_no: number | null;
          course_name: string | null;
          start_datetime: string | null;
          timing: string | null;
        }> = [];
        const batchIds = Array.from(
          new Set(
            (enrollments as Array<{ batch_id?: string | null }>)
              .map((e) => e.batch_id)
              .filter((id): id is string => Boolean(id))
          )
        );
        if (batchIds.length > 0) {
          const batchesRes = await supabase
            .from("course_batches_v2")
            .select("id,syllabus_id,batch_no,course_name,start_datetime,timing")
            .in("id", batchIds);
          batches = batchesRes.data || [];
        }

        const notifs: AppNotification[] = [];
        const now = new Date();

        orders.forEach((o: any) => {
          const title = o.order_name || o.service || "Service";

          if (now.getTime() - new Date(o.created_at).getTime() < 86400000) {
            notifs.push({
              id: `chk-${o.id}`,
              text: `Order received for ${title}.`,
              time: o.created_at,
              type: "success",
              icon: ShoppingBag,
              actionUrl: "/dashboard?tab=payments",
            });
          }

          if (o.status === "verified") {
            notifs.push({
              id: `ver-${o.id}`,
              text: `Payment verified for ${title}. Receipt available.`,
              time: o.updated_at || o.created_at,
              type: "success",
              icon: CheckCircle,
              actionUrl: "/dashboard?tab=payments",
            });
          }

          if (o.status === "rejected") {
            notifs.push({
              id: `rej-${o.id}`,
              text: `Action needed: Payment proof for ${title} was rejected. Please re-upload.`,
              time: o.updated_at || o.created_at,
              type: "urgent",
              icon: ShieldAlert,
              actionUrl: "/dashboard?tab=payments",
            });
          }

          if (o.remaining_amount > 0) {
            notifs.push({
              id: `bal-${o.id}`,
              text: `Remaining balance of NPR ${Number(o.remaining_amount).toLocaleString("en-IN")} for ${title}.`,
              time: o.created_at,
              type: "warning",
              icon: AlertCircle,
              actionUrl: "/dashboard?tab=payments",
            });
          }
        });

        const latestAdminMsg = messages.find((m: any) => m.sender_role === "admin");
        if (latestAdminMsg) {
          notifs.push({
            id: `msg-${latestAdminMsg.id}`,
            text: `GyanHub Support: "${latestAdminMsg.content}"`,
            time: latestAdminMsg.created_at,
            type: "info",
            icon: MessageCircle,
            actionUrl: "/dashboard?tab=support",
          });
        }

        if (!currentUser.user_metadata?.avatar_url) {
          notifs.push({
            id: "prof-nudge",
            text: "Complete your profile in Account settings.",
            time: now.toISOString(),
            type: "info",
            icon: Settings,
            actionUrl: "/dashboard?tab=account",
          });
        }

        enrollments.forEach((e: any) => {
          const batch = batches.find((b: any) => b.id === e.batch_id);
          const courseLabel = batch?.course_name || "your enrolled course";
          if (batch && batch.start_datetime) {
            const start = new Date(batch.start_datetime);
            const diffMs = start.getTime() - now.getTime();
            if (diffMs > 0 && diffMs <= 86400000) {
              const isImminent = diffMs <= 3600000;
              notifs.push({
                id: `live-${batch.id}`,
                text: `Reminder: ${courseLabel} starts in ${isImminent ? "less than 1 hour" : "less than 24 hours"}.`,
                time: now.toISOString(),
                type: "urgent",
                icon: Video,
                actionUrl: "/dashboard?tab=learning",
              });
            }
          }

          if (e.is_confirmed === true) {
            notifs.push({
              id: `syl-upd-${e.id}`,
              text: `Study materials are ready in ${courseLabel}.`,
              time: now.toISOString(),
              type: "info",
              icon: BookOpen,
              actionUrl: "/dashboard?tab=learning",
            });
          }
        });

        const uniqueNotifs = Array.from(new Map(notifs.map((item) => [item.id, item])).values());
        uniqueNotifs.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());

        setNotifications(uniqueNotifs);
        if (uniqueNotifs.length > 0) setHasUnread(true);
      } catch (err) {
        console.error("Error fetching notifications:", err);
      }
    },
    [supabase]
  );

  useEffect(() => {
    let mounted = true;

    const fetchSessionStatus = async () => {
      try {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError && (authError.message.includes("Lock broken") || authError.message.includes("steal"))) {
          return;
        }

        if (!user) {
          if (mounted) {
            setUser(null);
            setLoadingUser(false);
          }
          return;
        }

        if (mounted) setUser(user);
        fetchUserActivity(user);
      } catch (err: any) {
        if (err?.name === "AbortError" || err?.message?.includes("Lock broken") || err?.message?.includes("steal")) {
          return;
        }
        console.error("Unexpected error:", err);
      } finally {
        if (mounted) setLoadingUser(false);
      }
    };

    fetchSessionStatus();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      // Ignore INITIAL_SESSION (handled by mount) and TOKEN_REFRESHED (same user; prevents Realtime channel churn & 4x refetches)
      if (event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") return;
      if (session?.user) {
        fetchSessionStatus();
      } else {
        setUser(null);
        setNotifications([]);
        setHasUnread(false);
        setLoadingUser(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [supabase, fetchUserActivity]);

  const userRef = useRef<typeof user>(null);
  userRef.current = user;
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let pendingWhileHidden = false;

    const scheduleRefresh = () => {
      if (typeof document !== "undefined" && document.hidden) {
        pendingWhileHidden = true;
        return;
      }
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (userRef.current?.id === userId) {
          void fetchUserActivity(userRef.current);
        }
      }, 1500);
    };

    const handleVisibility = () => {
      if (!document.hidden && pendingWhileHidden) {
        pendingWhileHidden = false;
        scheduleRefresh();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);

    // Scoped server-side Realtime filters prevent waking every logged-in user on unrelated WAL writes
    const channel = supabase
      .channel(`navbar_realtime_${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders_v2", filter: `user_id=eq.${userId}` },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `user_id=eq.${userId}` },
        scheduleRefresh
      )
      .subscribe();

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, [userId, fetchUserActivity, supabase]);

  // Dismiss activity dropdown on outside click or Escape with focus restoration
  useEffect(() => {
    if (!showNotifications) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (notifDropdownRef.current && !notifDropdownRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowNotifications(false);
        notifTriggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [showNotifications]);

  useEffect(() => {
    const handleScroll = () => {
      const y = window.scrollY;
      setIsScrolled(y > 4);
      if (progressBarRef.current) {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const ratio = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
        progressBarRef.current.style.transform = `scaleX(${ratio})`;
      }
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    setAvatarError(false);
  }, [user?.user_metadata?.avatar_url]);

  // Global Cmd/Ctrl + K shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!isSearchOpen) {
          searchOpenerRef.current = document.activeElement as HTMLElement | null;
          setMobileOpen(false);
        }
        setIsSearchOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isSearchOpen]);

  // Native <dialog> lifecycle for Go-to-Page Search Palette (guarantees true focus trap + Escape + focus return)
  useEffect(() => {
    const dialog = searchDialogRef.current;
    if (!dialog) return;

    if (isSearchOpen) {
      searchUnmountingRef.current = false;
      navigatingRef.current = false;
      if (!dialog.open) dialog.showModal();
      setActiveSearchIdx(0);
      const rafId = requestAnimationFrame(() => searchInputRef.current?.focus());

      return () => {
        cancelAnimationFrame(rafId);
        searchUnmountingRef.current = true;
        if (dialog.open) dialog.close();
        setSearchQuery("");
        if (!navigatingRef.current) {
          const opener = searchOpenerRef.current;
          if (opener && opener.isConnected) opener.focus({ preventScroll: true });
        }
      };
    }
  }, [isSearchOpen]);

  // Native <dialog> lifecycle for Mobile Menu Sheet (guarantees true focus trap + Escape + focus return)
  useEffect(() => {
    const dialog = mobileDialogRef.current;
    if (!dialog) return;

    if (mobileOpen) {
      mobileUnmountingRef.current = false;
      navigatingRef.current = false;
      const opener = mobileOpenerRef.current;
      if (!dialog.open) dialog.showModal();
      const rafId = requestAnimationFrame(() => mobileCloseRef.current?.focus());

      return () => {
        cancelAnimationFrame(rafId);
        mobileUnmountingRef.current = true;
        if (dialog.open) dialog.close();
        if (!navigatingRef.current && opener && opener.isConnected) {
          opener.focus({ preventScroll: true });
        }
      };
    }
  }, [mobileOpen]);

  // Close overlays on route change
  useEffect(() => {
    navigatingRef.current = true;
    setMobileOpen(false);
    setIsSearchOpen(false);
    setShowNotifications(false);
  }, [pathname]);

  const openSearchPalette = (triggerEl?: HTMLElement | null) => {
    searchOpenerRef.current = triggerEl || (document.activeElement as HTMLElement | null);
    setMobileOpen(false);
    setIsSearchOpen(true);
  };

  const handleLogin = () => {
    navigatingRef.current = true;
    setMobileOpen(false);
    router.push(`/login?next=${encodeURIComponent(pathname)}`);
  };

  const isActive = useMemo(() => {
    return (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  }, [pathname]);

  const filteredSearchData = useMemo(() => {
    if (!searchQuery.trim()) return searchData;
    const q = searchQuery.toLowerCase();
    return searchData.filter(
      (item) => item.label.toLowerCase().includes(q) || item.description.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const executeSearchAction = (href: string) => {
    navigatingRef.current = true;
    setIsSearchOpen(false);
    setSearchQuery("");
    setMobileOpen(false);
    router.push(href);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent) => {
    if (!filteredSearchData.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveSearchIdx((prev) => (prev + 1) % filteredSearchData.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveSearchIdx((prev) => (prev - 1 + filteredSearchData.length) % filteredSearchData.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filteredSearchData[activeSearchIdx] || filteredSearchData[0];
      if (target) executeSearchAction(target.href);
    }
  };

  return (
    <>
      {/* Decorative scroll reading strip — stationary / hidden under prefers-reduced-motion */}
      <div
        ref={progressBarRef}
        aria-hidden="true"
        className="print:hidden fixed top-0 left-0 right-0 h-[2px] bg-[#12326B] origin-left z-[70] motion-reduce:hidden pointer-events-none"
        style={{ transform: "scaleX(0)" }}
      />

      <header
        className={`print:hidden sticky top-0 z-50 w-full overflow-x-clip bg-white/95 backdrop-blur-md border-b transition-shadow duration-150 ${
          isScrolled ? "border-[#DCE3ED] shadow-[0_2px_10px_rgba(18,50,107,0.06)]" : "border-[#DCE3ED]"
        }`}
      >
        <div className="mx-auto flex h-[60px] lg:h-[72px] w-full max-w-[1200px] items-center justify-between gap-2 px-3 sm:px-5 lg:px-8">
          {/* Brand zone */}
          <Link
            href="/"
            aria-label="GyanHub Home"
            className="flex shrink-0 items-center rounded-lg py-1 min-h-[44px]"
          >
            {logoError ? (
              <span className="inline-flex items-center gap-2 font-bold tracking-tight text-[#12326B]">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#12326B] text-white text-sm font-bold">
                  G
                </span>
                <span className="text-lg">
                  Gyan<span className="text-[#B44209]">Hub</span>
                </span>
              </span>
            ) : (
              <div className="relative h-[34px] w-[112px] sm:h-[38px] sm:w-[132px] lg:h-[42px] lg:w-[144px]">
                <Image
                  src={LOGO_URL}
                  alt="GyanHub"
                  fill
                  unoptimized
                  sizes="(max-width: 640px) 112px, 144px"
                  className="object-contain object-left"
                  priority
                  onError={() => setLogoError(true)}
                />
              </div>
            )}
          </Link>

          {/* Desktop Navigation — equal weight, 3px solid navy active baseline */}
          <nav aria-label="Primary navigation" className="hidden lg:flex min-w-0 flex-wrap items-center justify-center gap-0.5 xl:gap-2">
            {NAV_LINKS.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative inline-flex min-h-[44px] items-center px-2.5 xl:px-3 py-2 text-[14px] whitespace-nowrap transition-colors duration-150 ${
                    active
                      ? "font-semibold text-[#12326B]"
                      : "font-medium text-[#5B6472] hover:text-[#12326B]"
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-3 right-3 h-[3px] rounded-t-sm bg-[#12326B]"
                    />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Desktop Actions */}
          <div className="hidden lg:flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={(e) => openSearchPalette(e.currentTarget)}
              aria-label="Go to page (Command+K)"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[10px] border border-[#DCE3ED] bg-[#F7F9FC] px-3 text-[13px] font-medium text-[#5B6472] transition-colors duration-150 hover:border-[#12326B] hover:text-[#12326B]"
            >
              <Search className="h-4 w-4 text-[#5B6472]" aria-hidden="true" />
              <span>Go to page</span>
              <kbd className="hidden xl:inline-flex items-center rounded border border-[#DCE3ED] bg-white px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#5B6472]">
                ⌘K
              </kbd>
            </button>

            <div className="flex items-center gap-2 border-l border-[#DCE3ED] pl-3">
              {/* Signed-in Activity Dropdown */}
              {!loadingUser && user && (
                <div className="relative" ref={notifDropdownRef}>
                  <button
                    ref={notifTriggerRef}
                    type="button"
                    onClick={() => {
                      setShowNotifications((prev) => !prev);
                      setHasUnread(false);
                    }}
                    aria-label={hasUnread ? "Activity and updates (unread)" : "Activity and updates"}
                    aria-expanded={showNotifications}
                    aria-haspopup="dialog"
                    className="relative inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-transparent text-[#5B6472] transition-colors hover:border-[#DCE3ED] hover:bg-[#F7F9FC] hover:text-[#12326B]"
                  >
                    <Bell className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                    {hasUnread && (
                      <span
                        aria-hidden="true"
                        className="absolute top-2.5 right-2.5 h-2 w-2 rounded-full bg-[#F26B1D] ring-2 ring-white"
                      />
                    )}
                  </button>

                  {showNotifications && (
                    <div
                      role="dialog"
                      aria-label="Activity and updates"
                      className="absolute right-0 top-[calc(100%+8px)] z-50 flex max-h-[75dvh] w-[360px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-[12px] border border-[#DCE3ED] bg-white shadow-[0_12px_32px_rgba(18,50,107,0.14)]"
                    >
                      <div className="flex items-center justify-between border-b border-[#DCE3ED] bg-[#F7F9FC] px-4 py-3">
                        <div>
                          <h2 className="text-sm font-bold text-[#12326B]">Activity &amp; updates</h2>
                          <p className="text-xs text-[#5B6472]">Your recent timeline</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setShowNotifications(false);
                            notifTriggerRef.current?.focus();
                          }}
                          aria-label="Close activity updates"
                          className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#DCE3ED] bg-white text-[#5B6472] hover:text-[#12326B]"
                        >
                          <X size={16} aria-hidden="true" />
                        </button>
                      </div>

                      <div className="custom-scrollbar flex flex-col gap-1.5 overflow-y-auto p-2.5">
                        {notifications.length === 0 ? (
                          <div className="flex flex-col items-center gap-2 px-4 py-8 text-center text-[#5B6472]">
                            <Bell className="h-6 w-6 text-[#C2CEE0]" aria-hidden="true" />
                            <p className="text-sm font-medium text-[#111827]">No recent updates</p>
                            <p className="text-xs text-[#5B6472]">Enrollment and payment notices appear here.</p>
                          </div>
                        ) : (
                          notifications.map((n) => {
                            const isUrgent = n.type === "urgent";
                            const isWarning = n.type === "warning";
                            const isSuccess = n.type === "success";
                            const badgeLabel = isUrgent
                              ? "Action needed"
                              : isWarning
                                ? "Balance note"
                                : isSuccess
                                  ? "Confirmed"
                                  : "Update";
                            const badgeCls = isUrgent
                              ? "bg-[#FFF1F2] text-[#A61B29]"
                              : isWarning
                                ? "bg-[#FFF7DD] text-[#854A0E]"
                                : isSuccess
                                  ? "bg-[#ECFDF3] text-[#12643F]"
                                  : "bg-[#EEF4FD] text-[#164E9C]";
                            const IconComp = n.icon || Bell;

                            return (
                              <button
                                key={n.id}
                                type="button"
                                onClick={() => {
                                  setShowNotifications(false);
                                  if (n.actionUrl) router.push(n.actionUrl);
                                }}
                                className="flex w-full items-start gap-3 rounded-[10px] border border-[#DCE3ED] bg-white p-3 text-left transition-colors hover:border-[#12326B] hover:bg-[#F7F9FC]"
                              >
                                <span
                                  aria-hidden="true"
                                  className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${badgeCls}`}
                                >
                                  <IconComp size={16} strokeWidth={1.75} />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="flex flex-wrap items-center justify-between gap-1.5">
                                    <span className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-semibold ${badgeCls}`}>
                                      {badgeLabel}
                                    </span>
                                    <span className="text-[11px] font-medium text-[#5B6472]">
                                      {new Date(n.time).toLocaleDateString("en-US", {
                                        month: "short",
                                        day: "numeric",
                                        year: "numeric",
                                      })}
                                    </span>
                                  </span>
                                  <span className="mt-1.5 block text-[13px] font-medium leading-snug text-[#111827]">
                                    {n.text}
                                  </span>
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {loadingUser ? (
                <div className="h-11 w-[82px] rounded-[10px] bg-[#E8EDF4]" aria-hidden="true" />
              ) : !user ? (
                <button type="button" onClick={handleLogin} className="site-account-button min-w-[82px]">
                  Sign in
                </button>
              ) : (
                <Link href="/dashboard" className="site-account-button">
                  <span className="relative h-7 w-7 shrink-0 overflow-hidden rounded-full bg-white/15 ring-1 ring-white/30">
                    {avatarError || !user.user_metadata?.avatar_url ? (
                      <LayoutDashboard className="m-1.5 h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Image
                        src={user.user_metadata.avatar_url}
                        alt=""
                        fill
                        unoptimized
                        sizes="28px"
                        className="object-cover"
                        onError={() => setAvatarError(true)}
                      />
                    )}
                  </span>
                  <span className="text-[14px] font-semibold text-white">Dashboard</span>
                </Link>
              )}
            </div>
          </div>

          {/* Compact Mobile & Tablet Controls — zero overflow even at 320px, all targets >= 44px */}
          <div className="flex items-center gap-1.5 sm:gap-2 lg:hidden">
            <button
              type="button"
              onClick={(e) => openSearchPalette(e.currentTarget)}
              aria-label="Go to page"
              className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-[#DCE3ED] bg-[#F7F9FC] text-[#12326B] transition-colors hover:bg-[#EEF4FD]"
            >
              <Search className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </button>

            {loadingUser ? (
              <div className="h-11 w-[72px] rounded-[10px] bg-[#E8EDF4]" aria-hidden="true" />
            ) : !user ? (
              <button
                type="button"
                onClick={handleLogin}
                className="site-account-button min-w-[72px] !px-3 text-[13px] sm:!px-4 sm:text-[14px]"
              >
                Sign in
              </button>
            ) : (
              <Link
                href="/dashboard"
                className="site-account-button !px-3 text-[13px] sm:!px-4 sm:text-[14px]"
              >
                Dashboard
              </Link>
            )}

            <button
              ref={mobileOpenerRef}
              type="button"
              onClick={() => {
                setIsSearchOpen(false);
                setMobileOpen(true);
              }}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              aria-controls="gh-mobile-drawer"
              className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] border border-[#DCE3ED] bg-white text-[#12326B] transition-colors hover:bg-[#EEF4FD]"
            >
              <Menu className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* --- GO TO PAGE DIALOG (Native <dialog> for guaranteed focus trap & Escape return) --- */}
      <dialog
        ref={searchDialogRef}
        aria-modal="true"
        aria-labelledby="gh-goto-title"
        onCancel={(e) => {
          e.preventDefault();
          setIsSearchOpen(false);
        }}
        onClose={() => {
          if (!searchUnmountingRef.current) setIsSearchOpen(false);
        }}
        onPointerDown={(e) => {
          searchBackdropDownRef.current = e.target === e.currentTarget;
        }}
        onClick={(e) => {
          if (searchBackdropDownRef.current && e.target === e.currentTarget) setIsSearchOpen(false);
          searchBackdropDownRef.current = false;
        }}
        className="print:hidden m-auto mt-[8dvh] w-[min(560px,calc(100vw-24px))] max-h-[82dvh] overflow-hidden rounded-[16px] border border-[#DCE3ED] bg-white p-0 text-[#111827] shadow-[0_12px_32px_rgba(18,50,107,0.2)] backdrop:bg-[#0C2350]/70 open:flex open:flex-col"
      >
        <div className="flex items-center justify-between border-b border-[#DCE3ED] bg-[#F7F9FC] px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-[2px] bg-[#F26B1D]" aria-hidden="true" />
            <h2 id="gh-goto-title" className="text-sm font-bold text-[#12326B]">
              Go to page
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setIsSearchOpen(false)}
            aria-label="Close Go to page"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] border border-[#DCE3ED] bg-white px-3 text-xs font-semibold text-[#12326B] hover:bg-[#EEF4FD]"
          >
            <span>Close</span>
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="border-b border-[#DCE3ED] px-4 py-3">
          <label htmlFor="gh-goto-input" className="mb-1.5 block text-xs font-semibold text-[#5B6472]">
            Filter site destinations
          </label>
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#5B6472]" aria-hidden="true" />
            <input
              id="gh-goto-input"
              ref={searchInputRef}
              type="search"
              role="combobox"
              aria-expanded={filteredSearchData.length > 0}
              aria-controls="gh-goto-listbox"
              aria-activedescendant={
                filteredSearchData[activeSearchIdx] ? `gh-goto-option-${activeSearchIdx}` : undefined
              }
              aria-autocomplete="list"
              placeholder="Where do you want to go?"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setActiveSearchIdx(0);
              }}
              onKeyDown={handleSearchKeyDown}
              className="min-h-[48px] w-full rounded-[10px] border border-[#64748B] bg-white pl-10 pr-4 text-[16px] text-[#111827] placeholder:text-[#5B6472]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2" role="region" aria-label="Matching pages">
          {filteredSearchData.length > 0 ? (
            <ul id="gh-goto-listbox" role="listbox" aria-label="Site destinations" className="flex flex-col gap-1">
              {filteredSearchData.map((item, idx) => {
                const isSelected = idx === activeSearchIdx;
                return (
                  <li key={item.href} id={`gh-goto-option-${idx}`} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onClick={() => executeSearchAction(item.href)}
                      onMouseEnter={() => setActiveSearchIdx(idx)}
                      className={`flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[10px] px-3 py-2.5 text-left transition-colors ${
                        isSelected
                          ? "bg-[#EEF4FD] text-[#12326B]"
                          : "bg-white text-[#111827] hover:bg-[#F7F9FC]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <item.icon
                          className={`h-4 w-4 shrink-0 ${isSelected ? "text-[#12326B]" : "text-[#5B6472]"}`}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-[#111827]">{item.label}</span>
                          <span className="block text-xs text-[#5B6472]">{item.description}</span>
                        </span>
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#5B6472]" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <Search className="mb-2 h-7 w-7 text-[#C2CEE0]" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#111827]">
                No pages match &ldquo;{searchQuery}&rdquo;
              </p>
              <p className="mt-1 text-xs text-[#5B6472]">
                Use course search on the homepage or catalogue pages to search individual courses.
              </p>
            </div>
          )}
        </div>
      </dialog>

      {/* --- MOBILE NAVIGATION SHEET (Native <dialog> for guaranteed focus trap & Escape return) --- */}
      <dialog
        id="gh-mobile-drawer"
        ref={mobileDialogRef}
        aria-modal="true"
        aria-labelledby="gh-mobile-menu-title"
        onCancel={(e) => {
          e.preventDefault();
          setMobileOpen(false);
        }}
        onClose={() => {
          if (!mobileUnmountingRef.current) setMobileOpen(false);
        }}
        onPointerDown={(e) => {
          mobileBackdropDownRef.current = e.target === e.currentTarget;
        }}
        onClick={(e) => {
          if (mobileBackdropDownRef.current && e.target === e.currentTarget) setMobileOpen(false);
          mobileBackdropDownRef.current = false;
        }}
        className="print:hidden m-0 mt-auto mb-0 mx-auto w-full max-w-[540px] max-h-[88dvh] overflow-hidden rounded-t-[16px] border-t border-[#DCE3ED] bg-white p-0 text-[#111827] shadow-[0_-12px_32px_rgba(18,50,107,0.18)] backdrop:bg-[#0C2350]/70 open:flex open:flex-col"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#DCE3ED] bg-white px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-[2px] bg-[#F26B1D]" aria-hidden="true" />
            <h2 id="gh-mobile-menu-title" className="text-base font-bold text-[#12326B]">
              Menu
            </h2>
          </div>
          <button
            ref={mobileCloseRef}
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] border border-[#DCE3ED] bg-[#F7F9FC] px-3 text-sm font-semibold text-[#12326B] hover:bg-[#EEF4FD]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span>Close</span>
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-4 pt-4 pb-[calc(24px+env(safe-area-inset-bottom))]">
          {/* Navigation Group */}
          <div>
            <p className="mb-2 px-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#5B6472]">
              Navigation
            </p>
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {NAV_LINKS.map((item) => {
                const active = isActive(item.href);
                return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => {
                        navigatingRef.current = true;
                        setMobileOpen(false);
                      }}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-[48px] w-full items-center justify-between rounded-[10px] px-3 py-2.5 text-[15px] transition-colors ${
                      active
                        ? "border-l-[3px] border-[#12326B] bg-[#EEF4FD] font-semibold text-[#12326B]"
                        : "font-medium text-[#111827] hover:bg-[#F7F9FC]"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <item.icon className="h-5 w-5 text-[#12326B]" strokeWidth={1.75} aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-[#5B6472]" aria-hidden="true" />
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Account Group */}
          {!loadingUser && user && (
            <div>
              <p className="mb-2 px-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#5B6472]">
                Account
              </p>
              <Link
                href="/dashboard"
                onClick={() => {
                  navigatingRef.current = true;
                  setMobileOpen(false);
                }}
                className="flex min-h-[48px] w-full items-center justify-between rounded-[10px] border border-[#DCE3ED] bg-[#F7F9FC] px-4 py-3 text-[15px] font-semibold text-[#12326B] hover:bg-[#EEF4FD]"
              >
                <span className="flex items-center gap-3">
                  <LayoutDashboard className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Go to Dashboard</span>
                </span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          )}

          {/* Actions Group */}
          <div>
            <p className="mb-2 px-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#5B6472]">
              Actions
            </p>
            <div className="flex flex-col gap-2.5">
              <Link
                href="/onlinecourse"
                onClick={() => {
                  navigatingRef.current = true;
                  setMobileOpen(false);
                }}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[10px] border border-[#12326B] bg-white px-4 py-3 text-[15px] font-semibold text-[#12326B] hover:bg-[#EEF4FD]"
              >
                <MonitorPlay className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Explore Live Online Courses</span>
              </Link>

              {!loadingUser && !user && (
                <button
                  type="button"
                  onClick={handleLogin}
                  className="site-account-button min-h-[48px] w-full text-[15px]"
                >
                  Sign in / Sign up
                </button>
              )}
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
}
