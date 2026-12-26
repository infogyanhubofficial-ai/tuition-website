"use client";
import React, { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Home,
  BookOpen,
  Award,
  Receipt,
  Phone,
  LogOut,
  MessageCircle,
  PlayCircle,
  Send,
  Loader2,
  Clock,
  MapPin,
  Video,
  Lock,
  Calendar,
  ArrowRight,
  Copy,
  Settings,
  User as UserIcon,
  Activity,
} from 'lucide-react';
import { certificatePath, certificateEmail } from '@/lib/certificate';
import { createClient } from '@/lib/supabase/client';
import {
  displayDate,
  EmptyState,
  Logo,
  Modal,
  StatusBadge,
  Toast,
  useNotice,
} from '@/components/ui/learning-ui';
import './dashboard.css';

import { BUNDLES } from '@/lib/recording-catalog';

// Keep tab values compatible with existing dashboard links.
const NAV = [
  { key: "dashboard", label: "Home", icon: Home },
  { key: "learning", label: "My courses", icon: BookOpen },
  { key: "achievements", label: "My certificates", icon: Award },
  { key: "payments", label: "Billing", icon: Receipt },
  { key: "support", label: "Help", icon: MessageCircle },
  { key: "account", label: "Account", icon: Settings },
] as const;

type NavKey = typeof NAV[number]["key"];
type CourseType = "online" | "offline" | "recording";

const notDeleted = (rows: any[] | null | undefined) => (rows || []).filter((r) => !r?.is_deleted && !r?.deleted);

const formatNpr = (amount: number) => `NPR ${Math.round(Number(amount) || 0).toLocaleString()}`;

function courseTypeLabel(type: CourseType): string {
  if (type === 'online') return 'Live online';
  if (type === 'offline') return 'Physical class';
  return 'Recorded course';
}

interface LearningItem {
  id: string;
  courseType: CourseType;
  title: string;
  status: "confirmed" | "pending" | "rejected";
  batchNo?: number;
  startingDate?: string | null;
  location?: string | null;
  timing?: string | null;
  paidAmount: number;
  remainingAmount: number;
  currentDueToPay: number;
  isBookingFeeDue?: boolean;
  lockedPrice?: number;
  isFullyPaid: boolean;
  hasUnverifiedPayment: boolean;
  meta?: {
    tutorName?: string;
    duration?: string;
    classroomLink?: string;
    whatsappLink?: string;
    recordingLink?: string;
    original_bundle?: string;
    sourceOrderId?: string;
  };
}

function Avatar({ name, src }: { name: string; src: string | null }) {
  return src ? (
    <img src={src} alt="" className="gh-avatar" />
  ) : (
    <span className="gh-avatar" aria-hidden="true">
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

function DashboardSkeleton() {
  return (
    <div className="gh-ui gh-shell" aria-label="Loading student workspace" aria-busy="true">
      <aside className="gh-sidebar">
        <Logo />
        {NAV.map((n) => (
          <div key={n.key} className="gh-skeleton h-11" />
        ))}
      </aside>
      <div className="gh-main gh-stack">
        <div className="gh-skeleton h-10 w-1/2" />
        <div className="gh-summary">
          {[0, 1, 2].map((n) => (
            <div key={n} className="gh-card h-28 gh-skeleton" />
          ))}
        </div>
        <div className="gh-card h-40 gh-skeleton" />
      </div>
    </div>
  );
}

function DashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createClient();

  // State
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState('');
  const [userName, setUserName] = useState('User');
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const [isLoadingUser, setIsLoadingUser] = useState(true);

  const activeTab = NAV.find((n) => n.key === searchParams.get('tab'))?.key || 'dashboard';
  const activeNavObj = NAV.find((n) => n.key === activeTab) || NAV[0];
  const navigate = (tab: NavKey) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', tab);
    router.push('/dashboard?' + params.toString(), { scroll: false });
  };
  const [learningFilter, setLearningFilter] = useState<'all' | CourseType>('all');
  const { notice, notify: showToast } = useNotice();
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<any[]>([]);
  const [certificates, setCertificates] = useState<any[]>([]);
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [recordingsList, setRecordingsList] = useState<any[]>([]);
  const [physicalLeads, setPhysicalLeads] = useState<any[]>([]);
  const [physicalCourses, setPhysicalCourses] = useState<any[]>([]);

  const [orientationData, setOrientationData] = useState<{ link: string; date: string; courseTitle?: string } | null>(
    null,
  );
  const [selectedTransaction, setSelectedTransaction] = useState<any | null>(null);

  useEffect(() => {
    document.title = `GyanHub | ${activeNavObj.label}`;
  }, [activeNavObj.label]);

  useEffect(() => {
    const run = async () => {
      setLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push("/login?next=/dashboard");
        return;
      }

      setUserId(user.id);
      setUserEmail(user.email || "");
      setUserName(user.user_metadata?.full_name || user.email?.split("@")[0] || "User");
      setUserAvatar(user.user_metadata?.avatar_url || null);
      setIsLoadingUser(false);

      const uid = user.id;
      const email = user.email || "";

      try {
        const studentFilter = certificateEmail(email)
          ? "user_id.eq." + uid + ",and(user_id.is.null,email.eq." + JSON.stringify(email) + ")"
          : "user_id.eq." + uid;
        const [{ data: rawOrders }, { data: certs }, { data: recordings }, { data: leads }, { data: pCourses }, { data: rawEnrolls }] = await Promise.all([
          supabase
            .from("orders_v2")
            .select("id,order_type,order_name,paid_amount,pending_amount,remaining_amount,locked_price,payment_screenshots,status,created_at,enrollment_id,leads_id,deleted")
            .eq("deleted", false)
            .or(studentFilter)
            .order("created_at", { ascending: false }),
          fetch("/api/dashboard/certificates", { cache: "no-store" }).then(async (response) => ({ data: response.ok ? await response.json() : [] })),
          fetch("/api/dashboard/recordings", { cache: "no-store" }).then(async (response) => ({ data: response.ok ? await response.json() : [] })),
          supabase.from("physical_leads").select("*").eq("email", email).eq("deleted", false).order("created_at", { ascending: false }),
          supabase.from("physicalcourses").select("*"),
          supabase
            .from("enrollments_v2")
            .select("id,batch_id,course_id,course_name,is_confirmed,status,created_at,deleted")
            .eq("deleted", false)
            .or(studentFilter)
            .order("created_at", { ascending: false }),
        ]);
        const fetchedOrders = notDeleted(rawOrders);
        const mappedOrders = fetchedOrders
          .filter((o: any) => o.enrollment_id || o.leads_id || (o.paid_amount || 0) > 0 || (o.pending_amount || 0) > 0)
          .map((o: any) => ({
            id: o.id,
            order_type: o.order_type?.toLowerCase() || "other",
            order_name: o.order_name,
            paid_amount: o.paid_amount || 0,
            pending_amount: Number(o.pending_amount) || 0,
            remaining_amount: Number(o.remaining_amount) || 0,
            locked_price: o.locked_price,
            screenshot_url: o.payment_screenshots?.[0] || "",
            status: o.status || "pending",
            created_at: o.created_at,
            enrollment_id: o.enrollment_id,
            leads_id: o.leads_id,
            service: o.order_name || "GyanHub Service",
          }));

        setCertificates(Array.isArray(certs) ? certs : []);
        setRecordingsList(notDeleted(recordings));

        const finalLeads = notDeleted(leads);
        setPhysicalLeads(finalLeads);
        setPhysicalCourses(pCourses || []);

        const enrollsV2 = notDeleted(rawEnrolls);

        let finalMappedEnrollments: any[] = [];
        if (enrollsV2.length > 0) {
          const { data: rawBatches } = await supabase.rpc("student_learning_batches");
          const batchesV2 = notDeleted(rawBatches);
          const relatedSyllabusIds: string[] = [];
          batchesV2.forEach((b: any) => {
            if (b.syllabus_id) relatedSyllabusIds.push(b.syllabus_id);
            if (b.course_id) relatedSyllabusIds.push(b.course_id);
          });

          const [{ data: rawCourses }, { data: rawSyllabi }] = await Promise.all([
            supabase.from("online_courses_v2").select("syllabus_id,name,fee").in("syllabus_id", relatedSyllabusIds),
            supabase.from("syllabi_v2").select("id,name,tutor_id,duration").in("id", relatedSyllabusIds),
          ]);
          const coursesV2 = notDeleted(rawCourses);
          const syllabiV2 = notDeleted(rawSyllabi);

          const tutorIds = [...new Set(syllabiV2.map((s: any) => s.tutor_id).filter(Boolean))];
          const { data: tutorsData } = await supabase.from("online_tutors").select("id, name").in("id", tutorIds);

          finalMappedEnrollments = enrollsV2
            .map((e: any) => {
              const batch = batchesV2.find((b: any) => b.id === e.batch_id);
              const targetSyllabusId = batch?.syllabus_id || batch?.course_id;
              const syllabus = syllabiV2.find((s: any) => s.id === targetSyllabusId);
              const courseStorefront = coursesV2.find((c: any) => c.syllabus_id === targetSyllabusId || c.id === targetSyllabusId);
              const courseName = syllabus?.name || courseStorefront?.name || "Unknown Course";

              const relatedOrders = fetchedOrders.filter((o: any) => o.enrollment_id === e.id);
              const primaryOrder = relatedOrders.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];

              let paid = 0,
                remaining = Number(courseStorefront?.fee) || 0,
                locked = remaining;
              if (primaryOrder) {
                paid = Number(primaryOrder.paid_amount);
                remaining = Number(primaryOrder.remaining_amount);
                locked = Number(primaryOrder.locked_price);
              }

              const tutor = tutorsData?.find((t: any) => t.id === syllabus?.tutor_id);
              const isRejected = primaryOrder?.status?.toLowerCase() === "rejected";
              return {
                id: e.id,
                course_id: targetSyllabusId || "",
                batch_id: e.batch_id,
                course_name: courseName,
                status: isRejected ? "rejected" : e.is_confirmed ? "confirmed" : "pending",
                paid_amount: paid,
                remaining_amount: remaining,
                locked_price: locked,
                starting_date: batch?.start_datetime || new Date().toISOString(),
                batch_no: batch?.batch_no || 1,
                created_at: e.created_at,
                batch,
                tutor_name: tutor?.name,
                duration: syllabus?.duration,
              };
            })
            .sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

          setEnrollments(finalMappedEnrollments);
        }

        const synthesizedOrders = [...mappedOrders];

        finalMappedEnrollments.forEach((e: any) => {
          const hasLinkedOrderRow = mappedOrders.some(
            (o) =>
              o.enrollment_id === e.id ||
              (!o.enrollment_id && !o.leads_id && o.order_name?.toLowerCase() === e.course_name?.toLowerCase()),
          );
          if (!hasLinkedOrderRow && e.remaining_amount > 0) {
            synthesizedOrders.push({
              id: `synth-${e.id}`,
              order_type: "online course",
              order_name: e.course_name,
              paid_amount: e.paid_amount,
              pending_amount: 0,
              remaining_amount: e.remaining_amount,
              locked_price: e.locked_price,
              screenshot_url: "",
              status: "pending",
              created_at: e.created_at,
              enrollment_id: e.id,
              leads_id: null,
              service: e.course_name,
            });
          }
        });

        finalLeads.forEach((l: any) => {
          const hasLinkedOrderRow = mappedOrders.some(
            (o) =>
              o.leads_id === l.id ||
              (o.order_name?.toLowerCase() === l.course_title?.toLowerCase() && o.order_type.includes("physical")),
          );
          const total = l.discount_price ?? l.course_price;
          const paid = 0; // Only a linked activity record establishes verified payment.
          const remaining = Math.max(0, total - paid);

          if (!hasLinkedOrderRow && remaining > 0) {
            synthesizedOrders.push({
              id: `synth-lead-${l.id}`,
              order_type: "Physical Class",
              order_name: l.course_title,
              paid_amount: paid,
              pending_amount: 0,
              remaining_amount: remaining,
              locked_price: total,
              screenshot_url: "",
              status: "pending",
              created_at: l.created_at,
              enrollment_id: null,
              leads_id: l.id,
              service: l.course_title,
            });
          }
        });

        setOrders(synthesizedOrders);
      } catch (err) {
        console.warn("dashboard fetch exception:", err);
      } finally {
        setLoading(false);
      }
    };
    run();
  }, [supabase, router]);

  const expandedRecordingOrders = useMemo(() => {
    const recOrders = orders.filter((o) => o.order_type === "recording");
    return recOrders.flatMap((o) => {
      const rawName = o.order_name.toLowerCase().trim();
      const key = rawName.replace(" (featured)", "").trim();
      let courses = BUNDLES[key] || BUNDLES[rawName];
      if (!courses && key.endsWith(" bundle")) courses = BUNDLES[key.replace(" bundle", "").trim()];
      if (courses)
        return courses.map((name, idx) => ({
          ...o,
          id: `${o.id}-${idx}`,
          sourceOrderId: String(o.id),
          order_name: name,
          original_bundle: o.order_name,
        }));
      return [{ ...o, sourceOrderId: String(o.id) }];
    });
  }, [orders]);

  const pendingVerificationOrders = useMemo(
    () =>
      orders.filter((o) => {
        if (o.id?.toString().startsWith("synth-")) return false;
        return (
          Number(o.pending_amount) > 0 ||
          (!o.enrollment_id && !o.leads_id && ["pending", "processing"].includes((o.status || "").toLowerCase()))
        );
      }),
    [orders],
  );

  const learningItems: LearningItem[] = useMemo(() => {
    const online: LearningItem[] = enrollments.map((e) => {
      const isFuture = e.starting_date ? new Date(e.starting_date).getTime() > Date.now() : false;
      const locked = e.locked_price || 0;
      const tenPercent = Math.round(locked * 0.1);
      let dueToPay = e.remaining_amount;
      let bookingFeeDue = false;

      if (isFuture) {
        if (e.paid_amount < tenPercent) {
          dueToPay = Math.round(tenPercent - e.paid_amount);
          bookingFeeDue = true;
        } else dueToPay = 0;
      }

      return {
        id: e.id,
        courseType: "online",
        title: e.course_name,
        status: e.status,
        batchNo: e.batch_no,
        startingDate: e.batch?.start_datetime,
        timing: e.batch?.timing,
        paidAmount: e.paid_amount,
        remainingAmount: e.remaining_amount,
        lockedPrice: e.locked_price,
        currentDueToPay: dueToPay,
        isBookingFeeDue: bookingFeeDue,
        isFullyPaid: (e.remaining_amount || 0) <= 0,
        hasUnverifiedPayment: pendingVerificationOrders.some(
          (o) =>
            o.enrollment_id === e.id ||
            (o.order_name?.toLowerCase() === e.course_name?.toLowerCase() && o.order_type !== "recording"),
        ),
        meta: {
          tutorName: e.tutor_name,
          duration: e.duration,
          classroomLink: e.batch?.google_classroom_link,
          whatsappLink: e.batch?.whatsapp_group_link,
        },
      };
    });

    const recordings: LearningItem[] = expandedRecordingOrders.map((r) => {
      const matched = recordingsList.find((rl) => rl.course_name.toLowerCase() === r.order_name.toLowerCase());
      const st = r.status?.toLowerCase();
      return {
        id: r.id,
        courseType: "recording",
        title: r.order_name,
        status: st === "verified" ? "confirmed" : st === "rejected" ? "rejected" : "pending",
        paidAmount: Math.round(r.paid_amount),
        remainingAmount: st === "rejected" ? Math.round(r.paid_amount || 0) : 0,
        currentDueToPay: st === "rejected" ? Math.round(r.paid_amount || 0) : 0,
        isFullyPaid: st === "verified",
        hasUnverifiedPayment: st === "pending" || st === "processing",
        meta: {
          recordingLink: matched?.recording_link,
          original_bundle: r.original_bundle,
          sourceOrderId: r.sourceOrderId,
        },
      };
    });

    const offline: LearningItem[] = physicalLeads.map((l) => {
      const relatedOrders = orders.filter((o) => o.leads_id === l.id);
      const primaryOrder = relatedOrders.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      )[0];

      const total = l.discount_price ?? l.course_price;
      let paid = 0; // Only a linked activity record establishes verified payment.
      let remaining = Math.max(0, total - paid);
      let hasUnverified = false;

      if (primaryOrder) {
        paid = primaryOrder.paid_amount;
        remaining = primaryOrder.remaining_amount;
        const isSynth = primaryOrder.id?.toString().startsWith("synth-");
        hasUnverified = !isSynth && primaryOrder.pending_amount > 0;
      }

      const isRejected = l.status?.toLowerCase() === "rejected" || primaryOrder?.status === "rejected";
      const pCourse = physicalCourses.find((c) => c.title === l.course_title);
      const actualStartDate = l.start_date || pCourse?.start_date;

      const isFuture = actualStartDate ? new Date(actualStartDate).getTime() > Date.now() : false;
      const tenPercent = Math.round(total * 0.1);
      let dueToPay = remaining;
      let bookingFeeDue = false;

      if (isFuture) {
        if (paid < tenPercent) {
          dueToPay = Math.round(tenPercent - paid);
          bookingFeeDue = true;
        } else dueToPay = 0;
      }
      if (isRejected) {
        dueToPay = Math.max(Math.round(paid), Math.round(remaining));
        bookingFeeDue = false;
      }

      return {
        id: l.id,
        courseType: "offline",
        title: l.course_title,
        status: isRejected ? "rejected" : l.is_confirmed ? "confirmed" : "pending",
        batchNo: l.batch_no,
        startingDate: actualStartDate,
        location: l.office_location,
        paidAmount: paid,
        remainingAmount: remaining,
        lockedPrice: total,
        currentDueToPay: dueToPay,
        isBookingFeeDue: bookingFeeDue,
        isFullyPaid: !isRejected && remaining <= 0,
        hasUnverifiedPayment: hasUnverified,
      };
    });

    return [...online, ...recordings, ...offline];
  }, [enrollments, expandedRecordingOrders, recordingsList, physicalLeads, physicalCourses, pendingVerificationOrders, orders]);

  const allActionablePayments = useMemo(() => {
    return learningItems
      .filter((i) => i.currentDueToPay > 0 && !i.isFullyPaid && !i.hasUnverifiedPayment)
      .map((i) => ({
        id: i.id,
        course_name: i.title,
        amount_to_pay: i.currentDueToPay,
        courseType: i.courseType,
        isBookingFeeDue: i.isBookingFeeDue,
      }));
  }, [learningItems]);

  const totalRemainingBalance = useMemo(() => {
    const seenRecordingOrders = new Set<string>();
    return learningItems.reduce((sum, item) => {
      if (item.courseType === "recording" && item.meta?.sourceOrderId) {
        if (seenRecordingOrders.has(item.meta.sourceOrderId)) return sum;
        seenRecordingOrders.add(item.meta.sourceOrderId);
      }
      return sum + (Number(item.remainingAmount) || 0);
    }, 0);
  }, [learningItems]);

  const filterCounts = useMemo(
    () => ({
      all: learningItems.length,
      online: learningItems.filter((i) => i.courseType === 'online').length,
      offline: learningItems.filter((i) => i.courseType === 'offline').length,
      recording: learningItems.filter((i) => i.courseType === 'recording').length,
    }),
    [learningItems],
  );

  const filteredLearningItems =
    learningFilter === "all" ? learningItems : learningItems.filter((i) => i.courseType === learningFilter);
  const totalCourses = learningItems.length;

  const timelineEvents = useMemo(
    () =>
      [
        ...orders
          .filter((o) => o.order_type === "recording" && !o.id.toString().startsWith("synth-"))
          .map((o) => ({ id: o.id, title: `Purchased ${o.order_name} recordings`, date: new Date(o.created_at) })),
        ...enrollments.map((e) => ({ id: e.id, title: `Enrolled in ${e.course_name}`, date: new Date(e.created_at) })),
        ...physicalLeads.map((l) => ({
          id: l.id,
          title: `Applied for ${l.course_title} (Physical class)`,
          date: new Date(l.created_at),
        })),
        ...certificates.map((c) => ({
          id: `cert-${c.id}`,
          title: `Earned: ${c.syllabus_name || c.name}`,
          date: new Date(c.issue_date || NaN),
        })),
      ]
        .sort((a, b) => b.date.getTime() - a.date.getTime())
        .slice(0, 5),
    [orders, enrollments, physicalLeads, certificates],
  );

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    window.location.href = "/";
  };

  const goPay = (courseName: string, amount: number, orderTypeStr: string = "course") => {
    let type = "course";
    if (orderTypeStr) {
      const lower = orderTypeStr.toLowerCase();
      if (lower.includes("offline") || lower.includes("physical")) type = "offline course";
      else if (lower.includes("recording")) type = "recording";
      else type = "course";
    }
    router.push(`/order?order_type=${encodeURIComponent(type)}&courseName=${encodeURIComponent(courseName)}&price=${amount}`);
  };

  if (loading || isLoadingUser) return <DashboardSkeleton />;
  const mainNav = NAV.filter((n) => n.key !== 'account');
  function navItem(n: (typeof NAV)[number]) {
    const isActive = activeTab === n.key;
    return (
      <button
        key={n.key}
        type="button"
        onClick={() => navigate(n.key)}
        aria-current={isActive ? 'page' : undefined}
        className={isActive ? 'is-active' : undefined}
      >
        <n.icon size={20} aria-hidden="true" />
        <span>{n.label}</span>
      </button>
    );
  }
  return (
    <div className="gh-ui gh-shell">
      <aside className="gh-sidebar">
        <Link href="/">
          <Logo />
        </Link>
        <div className="gh-person">
          <Avatar name={userName} src={userAvatar} />
          <strong className="min-w-0 break-words">{userName}</strong>
        </div>
        <nav aria-label="Student navigation">{mainNav.map(navItem)}</nav>
        <div className="gh-sidebar-foot">
          <a href="https://wa.me/9763695665" target="_blank" rel="noreferrer">
            <Phone size={20} aria-hidden="true" />
            <span>WhatsApp support</span>
          </a>
          {navItem(NAV[5])}
        </div>
      </aside>
      <div className="gh-mobile-head">
        <Link href="/">
          <Logo />
        </Link>
        <button
          type="button"
          className="inline-flex items-center gap-2 min-h-[44px] px-2.5 py-1.5 rounded-lg border border-[#DCE3ED] bg-white text-sm font-semibold text-[#111827] hover:bg-[#F7F9FC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12326B] focus-visible:ring-offset-2"
          aria-current={activeTab === 'account' ? 'page' : undefined}
          onClick={() => navigate('account')}
        >
          <Avatar name={userName} src={userAvatar} />
          <span>Account</span>
        </button>
      </div>
      <div className="gh-main gh-stack">
        {activeTab === 'dashboard' ? (
          <OverviewView
            userName={userName}
            totalCourses={totalCourses}
            certificates={certificates}
            payments={allActionablePayments}
            totalRemainingBalance={totalRemainingBalance}
            pending={pendingVerificationOrders}
            items={learningItems}
            events={timelineEvents}
            navigate={navigate}
            goPay={goPay}
          />
        ) : (
          <h1>{activeNavObj.label}</h1>
        )}
        {activeTab === 'learning' && (
          <LearningView
            items={filteredLearningItems}
            counts={filterCounts}
            filter={learningFilter}
            setFilter={setLearningFilter}
            onOrientation={setOrientationData}
            goPay={goPay}
          />
        )}
        {activeTab === 'achievements' && (
          <AchievementsView certificates={certificates} showToast={showToast} />
        )}
        {activeTab === 'payments' && (
          <PaymentsView
            orders={orders}
            enrollments={enrollments}
            physicalLeads={physicalLeads}
            setSelectedTransaction={setSelectedTransaction}
            goPay={goPay}
          />
        )}
        {activeTab === 'support' && <SupportView userId={userId} showToast={showToast} />}
        {activeTab === 'account' && (
          <div className="gh-stack max-w-[640px]">
            <div className="gh-card">
              <div className="flex items-center gap-3">
                <Avatar name={userName} src={userAvatar} />
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#111827] break-words">{userName}</h2>
                  <p className="text-sm text-[#5B6472] break-all">{userEmail}</p>
                </div>
              </div>
              <dl className="gh-pairs mt-5">
                <div>
                  <dt>Full name</dt>
                  <dd className="break-words">{userName}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd className="break-all">{userEmail}</dd>
                </div>
              </dl>
            </div>
            <button type="button" className="gh-btn danger justify-self-start" onClick={handleSignOut}>
              <LogOut size={18} aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        )}
      </div>
      <nav className="gh-mobile-nav" aria-label="Student navigation">
        {mainNav.map(navItem)}
      </nav>
      {orientationData && (
        <OrientationModal data={orientationData} onClose={() => setOrientationData(null)} />
      )}
      {selectedTransaction && (
        <TransactionModal
          order={selectedTransaction}
          enrollments={enrollments}
          physicalLeads={physicalLeads}
          onClose={() => setSelectedTransaction(null)}
          goPay={goPay}
          router={router}
        />
      )}
      <Toast notice={notice} />
    </div>
  );
}

function OverviewView({
  userName,
  totalCourses,
  certificates,
  payments,
  totalRemainingBalance,
  pending,
  items,
  events,
  navigate,
  goPay,
}: any) {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const rejected = items.find((item: LearningItem) => item.status === 'rejected') as
    | LearningItem
    | undefined;
  const first = payments[0];
  const future = (items as LearningItem[])
    .filter((i) => i.startingDate && Date.parse(i.startingDate) > Date.now())
    .sort((a, b) => Date.parse(a.startingDate!) - Date.parse(b.startingDate!))[0];
  const remaining =
    payments.length -
    (rejected
      ? Number(
          payments.some((p: any) => p.id === rejected.id && p.courseType === rejected.courseType),
        )
      : Number(Boolean(first)));

  const dueNowAmount = payments.reduce((sum: number, p: any) => sum + (Number(p.amount_to_pay) || 0), 0);

  const summary = [
    {
      label: 'Courses',
      value: String(totalCourses),
      sub: totalCourses === 1 ? '1 course record' : `${totalCourses} records`,
      tab: 'learning' as NavKey,
      Icon: BookOpen,
    },
    {
      label: 'Certificates',
      value: String(certificates.length),
      sub: certificates.length ? 'Ready to view or share' : 'Issued upon completion',
      tab: 'achievements' as NavKey,
      Icon: Award,
    },
    {
      label: 'Due now',
      value: pending.length ? 'Under review' : formatNpr(dueNowAmount),
      sub:
        totalRemainingBalance > 0
          ? `Remaining balance: ${formatNpr(totalRemainingBalance)}`
          : 'No remaining balance',
      tab: 'payments' as NavKey,
      Icon: Receipt,
    },
  ];

  return (
    <>
      <header>
        <h1>
          {greeting}, {userName.split(' ')[0]}
        </h1>
        <p className="gh-muted mt-1.5">Your upcoming sessions, due payments, and course access.</p>
      </header>

      {pending.length > 0 && (
        <section className="gh-notice" aria-label="Payments under review">
          <h2>
            <Clock size={20} aria-hidden="true" />
            <span>Payments under review</span>
          </h2>
          <ul>
            {pending.map((o: any) => (
              <li key={o.id}>
                Proof received for{' '}
                <strong className="gh-num">
                  {formatNpr(o.pending_amount > 0 ? o.pending_amount : o.paid_amount)}
                </strong>{' '}
                ({o.service}) — pending staff verification.
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="gh-next gh-card">
        <div className="gh-label">
          <ArrowRight size={16} aria-hidden="true" />
          <span>Next step</span>
        </div>
        {rejected ? (
          <>
            <h2>Review your rejected payment</h2>
            <p className="break-words">{rejected.title}</p>
            {!pending.length && (
              <button
                type="button"
                className="gh-btn primary"
                onClick={() =>
                  goPay(
                    rejected.title,
                    rejected.currentDueToPay > 0
                      ? rejected.currentDueToPay
                      : rejected.remainingAmount,
                    rejected.courseType,
                  )
                }
              >
                Retry payment
              </button>
            )}
          </>
        ) : !pending.length && first ? (
          <>
            <h2>{first.isBookingFeeDue ? 'Booking deposit due now' : 'Payment due now'}</h2>
            <p className="break-words">{first.course_name}</p>
            <button
              type="button"
              className="gh-btn primary"
              onClick={() => goPay(first.course_name, first.amount_to_pay, first.courseType)}
            >
              Pay {formatNpr(first.amount_to_pay)}
            </button>
          </>
        ) : future ? (
          <>
            <h2>Your next class</h2>
            <p className="break-words">
              <strong>{future.title}</strong>
              {future.batchNo ? ` · Batch ${future.batchNo}` : ''}
              {' · '}
              {displayDate(future.startingDate)}
              {future.timing ? ` · ${future.timing}` : ''}
            </p>
            <button type="button" className="gh-btn primary" onClick={() => navigate('learning')}>
              Open my courses
            </button>
          </>
        ) : (
          <>
            <h2>You are all caught up</h2>
            <p className="gh-muted">No upcoming session alerts or immediate dues right now.</p>
            <button type="button" className="gh-btn primary" onClick={() => navigate('learning')}>
              Open my courses
            </button>
          </>
        )}
        {!pending.length && remaining > 0 && (
          <button type="button" className="gh-btn quiet" onClick={() => navigate('payments')}>
            View {remaining} more in Billing
          </button>
        )}
      </section>

      <div className="gh-summary">
        {summary.map(({ label, value, sub, tab, Icon }) => (
          <button
            key={label}
            type="button"
            className="gh-card text-left"
            onClick={() => navigate(tab)}
          >
            <span className="gh-summary-label">
              <Icon size={18} aria-hidden="true" />
              {label}
            </span>
            <strong className="gh-num break-words whitespace-normal">{value}</strong>
            <span className="text-xs text-[#5B6472] mt-1 block gh-num break-words">{sub}</span>
          </button>
        ))}
      </div>

      <section className="gh-card">
        <div className="gh-row">
          <h2>My courses</h2>
          <button type="button" className="gh-btn quiet" onClick={() => navigate('learning')}>
            <span>View all</span>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
        {items.length ? (
          items.slice(0, 3).map((i: LearningItem) => (
            <div className="gh-list-row" key={i.courseType + i.id}>
              <BookOpen size={18} aria-hidden="true" className="shrink-0" />
              <div className="min-w-0 flex-1">
                <strong className="block break-words">{i.title}</strong>
                <span className="text-xs text-[#5B6472]">
                  {courseTypeLabel(i.courseType)}
                  {i.batchNo ? ` · Batch ${i.batchNo}` : ''}
                </span>
              </div>
              <StatusBadge status={i.status} />
            </div>
          ))
        ) : (
          <p className="gh-muted">Your enrolled courses will appear here.</p>
        )}
      </section>

      <section className="gh-card">
        <h2>Recent activity</h2>
        {events.length ? (
          <ul>
            {events.map((e: any) => (
              <li className="gh-list-row" key={e.title + e.id}>
                <Activity size={18} aria-hidden="true" className="shrink-0" />
                <span className="min-w-0 flex-1 break-words">{e.title}</span>
                <small className="shrink-0">{displayDate(e.date)}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="gh-muted mt-2">Your course and billing activity will appear here.</p>
        )}
      </section>
    </>
  );
}

const courseFilters = [
  { key: 'all', label: 'All' },
  { key: 'online', label: 'Live online' },
  { key: 'offline', label: 'Physical classes' },
  { key: 'recording', label: 'Recordings' },
] as const;

function usableLink(link?: string) {
  return Boolean(link?.trim() && !link.trim().startsWith('#'));
}

function LearningView({ items, counts, filter, setFilter, onOrientation, goPay }: any) {
  const activeFilterLabel = courseFilters.find((f) => f.key === filter)?.label || 'All';

  return (
    <>
      <div className="gh-actions">
        <Link className="gh-btn primary" href="/onlinecourse">
          Browse live courses
        </Link>
        <Link className="gh-btn quiet" href="/offline-class">
          Physical classes
        </Link>
        <Link className="gh-btn quiet" href="/recording">
          Recordings
        </Link>
      </div>
      <div className="space-y-2">
        <div className="gh-filters" role="group" aria-label="Filter courses by format">
          {courseFilters.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={f.key === filter}
              onClick={() => setFilter(f.key)}
            >
              <span>{f.label}</span>
              <span className="ml-1.5 text-xs opacity-80 gh-num">({counts?.[f.key] ?? 0})</span>
            </button>
          ))}
        </div>
        <p className="text-xs text-[#5B6472]">
          Showing <strong className="text-[#111827]">{activeFilterLabel}</strong> ({items.length}{' '}
          {items.length === 1 ? 'course' : 'courses'})
        </p>
      </div>
      {items.length ? (
        <div className="gh-two">
          {items.map((item: LearningItem) => (
            <LearningCard
              key={item.courseType + item.id}
              item={item}
              onOrientation={onOrientation}
              goPay={goPay}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={BookOpen}
          title={
            filter === 'all'
              ? 'No courses yet'
              : `No ${activeFilterLabel.toLowerCase()} yet`
          }
        >
          Courses you enroll in will appear here.
        </EmptyState>
      )}
    </>
  );
}

function LearningCard({
  item,
  onOrientation,
  goPay,
}: {
  item: LearningItem;
  onOrientation: (v: { date: string; link: string; courseTitle?: string }) => void;
  goPay: (name: string, amount: number, type: string) => void;
}) {
  const isClassStarted = item.startingDate
    ? new Date(item.startingDate).getTime() <= Date.now()
    : true;
  return (
    <article className={'gh-card gh-course ' + item.courseType}>
      <div className="gh-row">
        <span className="gh-label">
          {courseTypeLabel(item.courseType)}
          {item.batchNo ? ` · Batch ${item.batchNo}` : ''}
        </span>
        <StatusBadge status={item.status} />
      </div>
      <h2 className="break-words leading-snug" title={item.title}>
        {item.title}
      </h2>
      <div className="gh-meta">
        {item.startingDate && (
          <p>
            <Calendar size={16} aria-hidden="true" />
            <span>{displayDate(item.startingDate)}</span>
          </p>
        )}
        {item.timing && (
          <p>
            <Clock size={16} aria-hidden="true" />
            <span>{item.timing}</span>
          </p>
        )}
        {item.location && (
          <p>
            <MapPin size={16} aria-hidden="true" />
            <span>{item.location}</span>
          </p>
        )}
        {item.meta?.tutorName && (
          <p>
            <UserIcon size={16} aria-hidden="true" />
            <span>{item.meta.tutorName}</span>
          </p>
        )}
      </div>

      {item.status === 'rejected' ? (
        <div className="gh-paybox">
          <div className="min-w-0">
            <strong className="block">Payment rejected</strong>
            {item.remainingAmount > 0 && (
              <span className="text-xs text-[#5B6472] gh-num">
                Remaining balance: {formatNpr(item.remainingAmount)}
              </span>
            )}
          </div>
          <button
            type="button"
            className="gh-btn danger"
            onClick={() =>
              goPay(
                item.title,
                item.currentDueToPay > 0 ? item.currentDueToPay : item.remainingAmount,
                item.courseType,
              )
            }
          >
            Retry payment
          </button>
        </div>
      ) : !item.isFullyPaid && item.currentDueToPay > 0 && !item.hasUnverifiedPayment ? (
        <div className="gh-paybox">
          <div className="min-w-0">
            <strong className="block gh-num">
              Due now: {formatNpr(item.currentDueToPay)}
            </strong>
            {item.remainingAmount > item.currentDueToPay && (
              <span className="text-xs text-[#5B6472] gh-num">
                Remaining balance: {formatNpr(item.remainingAmount)}
              </span>
            )}
          </div>
          <button
            type="button"
            className="gh-btn primary"
            onClick={() => goPay(item.title, item.currentDueToPay, item.courseType)}
          >
            Pay {formatNpr(item.currentDueToPay)}
          </button>
        </div>
      ) : !item.isFullyPaid &&
        item.currentDueToPay === 0 &&
        item.remainingAmount > 0 &&
        !item.hasUnverifiedPayment ? (
        <div className="gh-paybox">
          <div className="min-w-0">
            <strong className="block">Seat reserved · NPR 0 due now</strong>
            <span className="text-xs text-[#5B6472] gh-num">
              Remaining balance: {formatNpr(item.remainingAmount)}
            </span>
          </div>
          <button
            type="button"
            className="gh-btn"
            onClick={() => goPay(item.title, item.remainingAmount, item.courseType)}
          >
            Pay remaining
          </button>
        </div>
      ) : null}

      <div className="gh-actions mt-auto">
        {item.courseType === 'recording' &&
          (item.hasUnverifiedPayment ? (
            <span className="gh-label">
              <Lock size={16} aria-hidden="true" />
              <span>Pending verification</span>
            </span>
          ) : (
            <Link
              className="gh-btn"
              target={usableLink(item.meta?.recordingLink) ? '_blank' : undefined}
              rel="noreferrer"
              href={
                usableLink(item.meta?.recordingLink)
                  ? item.meta!.recordingLink!
                  : '/recording/' + encodeURIComponent(item.title)
              }
            >
              <PlayCircle size={18} aria-hidden="true" />
              <span>Watch recording</span>
            </Link>
          ))}
        {item.courseType === 'online' &&
          (item.hasUnverifiedPayment || !item.isFullyPaid ? (
            <span className="gh-label">
              <Lock size={16} aria-hidden="true" />
              <span>
                {item.hasUnverifiedPayment
                  ? 'Payment under review'
                  : 'Complete payment to unlock links'}
              </span>
            </span>
          ) : (
            <>
              {!isClassStarted && item.startingDate && (
                <button
                  type="button"
                  className="gh-btn"
                  onClick={() =>
                    onOrientation({ date: item.startingDate!, link: '', courseTitle: item.title })
                  }
                >
                  <Video size={18} aria-hidden="true" />
                  <span>Orientation · {displayDate(item.startingDate)}</span>
                </button>
              )}
              {!usableLink(item.meta?.classroomLink) && (
                <span className="gh-small">Classroom link not available yet</span>
              )}
              {usableLink(item.meta?.classroomLink) && (
                <a
                  className="gh-btn"
                  href={item.meta!.classroomLink}
                  target="_blank"
                  rel="noreferrer"
                >
                  <BookOpen size={18} aria-hidden="true" />
                  <span>Classroom</span>
                </a>
              )}
              {item.status === 'confirmed' && usableLink(item.meta?.whatsappLink) && (
                <a
                  className="gh-btn"
                  href={item.meta!.whatsappLink}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Phone size={18} aria-hidden="true" />
                  <span>WhatsApp group</span>
                </a>
              )}
            </>
          ))}
        {item.courseType === 'offline' && (
          <span className="gh-label">
            <MapPin size={16} aria-hidden="true" />
            <span>In-person physical class</span>
          </span>
        )}
      </div>
    </article>
  );
}

function AchievementsView({ certificates, showToast }: any) {
  async function copy(code: string, title: string) {
    try {
      await navigator.clipboard.writeText(window.location.origin + certificatePath(code));
      showToast(`Verification link copied for ${title}`);
    } catch {
      showToast('Copy failed. Please try again.', 'error');
    }
  }
  if (!certificates.length)
    return (
      <EmptyState
        icon={Award}
        title="No certificates yet"
        action={
          <Link className="gh-btn primary" href="/onlinecourse">
            Browse courses
          </Link>
        }
      >
        Certificates issued to you will appear here.
      </EmptyState>
    );
  return (
    <div className="gh-two">
      {certificates.map((c: any) => {
        const certTitle = c.syllabus_name || 'Professional certification';
        return (
          <article key={c.id} className="gh-card gh-stack">
            <div className="gh-row">
              <span className="gh-icon" aria-hidden="true">
                <Award />
              </span>
              <StatusBadge certificate status={c.status} />
            </div>
            <div className="min-w-0">
              <h2 className="break-words">{certTitle}</h2>
              <p className="break-words">Issued to {c.name}</p>
              <p className="gh-small">
                {displayDate(c.issue_date)}
                {c.certificate_code ? ` · ${c.certificate_code}` : ''}
              </p>
            </div>
            <div className="gh-actions">
              <Link
                className="gh-btn"
                href={certificatePath(c.certificate_code)}
                aria-label={`View certificate for ${certTitle} (${c.certificate_code})`}
              >
                View certificate
              </Link>
              <a
                className="gh-btn primary"
                href={`${certificatePath(c.certificate_code)}/download`}
                aria-label={`Download certificate for ${certTitle} (${c.certificate_code})`}
              >
                Download
              </a>
              <button
                type="button"
                className="gh-btn quiet"
                aria-label={`Copy verification link for ${certTitle} (${c.certificate_code})`}
                onClick={() => copy(c.certificate_code, certTitle)}
              >
                <Copy size={16} aria-hidden="true" />
                <span>Copy link</span>
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function PaymentsView({ orders, enrollments, physicalLeads, setSelectedTransaction, goPay }: any) {
  if (!orders.length)
    return (
      <EmptyState icon={Receipt} title="No transactions yet">
        Your payments and receipts will appear here.
      </EmptyState>
    );
  return (
    <div className="space-y-3">
      <p className="text-xs text-[#5B6472]">
        Remaining balance shows total unpaid ledger amount for each course. Future reserved courses may have NPR 0 due now until orientation.
      </p>
      <div className="gh-bills">
        <div className="gh-bill-head" aria-hidden="true">
          {['Item', 'Date', 'Verified paid', 'Remaining balance', 'Status', 'Action'].map((h) => (
            <strong key={h}>{h}</strong>
          ))}
        </div>
        {orders.map((order: any) => {
          const relatedEnrollment = enrollments?.find(
            (e: any) =>
              e.id === order.enrollment_id ||
              e.course_name?.toLowerCase() === order.order_name?.toLowerCase(),
          );
          const relatedLead = physicalLeads?.find(
            (l: any) =>
              l.id === order.leads_id ||
              l.course_title?.toLowerCase() === order.order_name?.toLowerCase(),
          );
          const remainingDue =
            order.remaining_amount ??
            relatedEnrollment?.remaining_amount ??
            (relatedLead
              ? Math.max(
                  0,
                  (relatedLead.discount_price ?? relatedLead.course_price ?? 0) -
                    (order.paid_amount ?? 0),
                )
              : 0);

          const totalAmount = (Number(order.paid_amount) || 0) + (Number(remainingDue) || 0);
          const paidPercent =
            totalAmount === 0 ? 100 : Math.round((Number(order.paid_amount) / totalAmount) * 100);

          const hasPending = order.pending_amount > 0;
          const isRejected = order.status?.toLowerCase() === 'rejected';

          const pay = (amount: number) =>
            goPay(
              relatedEnrollment?.course_name || relatedLead?.course_title || order.order_name,
              amount,
              order.order_type,
            );
          return (
            <article className="gh-bill" key={order.id}>
              <button
                type="button"
                className="gh-bill-open"
                aria-label={'Open receipt details for ' + order.service}
                onClick={() => setSelectedTransaction(order)}
              >
                <strong className="break-words">{order.service}</strong>
                <small>{order.order_type}</small>
              </button>
              <div>
                <small>Date</small>
                <span>{displayDate(order.created_at)}</span>
              </div>
              <div className="gh-num">
                <small>Verified paid</small>
                <span>{formatNpr(order.paid_amount)}</span>
              </div>
              <div className="gh-num">
                <small>Remaining balance</small>
                <span>{formatNpr(remainingDue)}</span>
              </div>
              <div>
                <small>Status</small>
                <StatusBadge status={order.status} />
              </div>
              <div className="gh-bill-action">
                {isRejected ? (
                  <button
                    type="button"
                    className="gh-btn danger"
                    onClick={() => pay(remainingDue || order.paid_amount)}
                  >
                    Retry
                  </button>
                ) : remainingDue > 0 && !hasPending ? (
                  <button type="button" className="gh-btn primary" onClick={() => pay(remainingDue)}>
                    Pay balance
                  </button>
                ) : (
                  <button
                    type="button"
                    className="gh-btn quiet"
                    aria-label={'View receipt for ' + order.service}
                    onClick={() => setSelectedTransaction(order)}
                  >
                    <Receipt size={16} aria-hidden="true" />
                    <span>Details</span>
                  </button>
                )}
              </div>
              {totalAmount > 0 && (
                <div className="gh-progress" aria-label={'Paid ' + paidPercent + ' percent'}>
                  <span style={{ width: Math.min(paidPercent, 100) + '%' }} />
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}

function TransactionModal({ order, enrollments, physicalLeads, onClose, router, goPay }: any) {
  const getScreenshotUrl = (path: string) =>
    path.startsWith('http') || path.startsWith('/api/payment-proof/')
      ? path
      : `https://zuktarghyexwodqnnxlu.supabase.co/storage/v1/object/public/others/${path}`;
  const relatedEnrollment = enrollments?.find(
    (e: any) =>
      e.id === order.enrollment_id ||
      e.course_name?.toLowerCase() === order.order_name?.toLowerCase(),
  );
  const relatedLead = physicalLeads?.find(
    (l: any) =>
      l.id === order.leads_id || l.course_title?.toLowerCase() === order.order_name?.toLowerCase(),
  );

  const remainingDue =
    order.remaining_amount ??
    relatedEnrollment?.remaining_amount ??
    (relatedLead
      ? Math.max(
          0,
          (relatedLead.discount_price ?? relatedLead.course_price ?? 0) -
            (order.paid_amount ?? 0),
        )
      : 0);

  const hasPending = order.pending_amount > 0;
  const isRejected = order.status?.toLowerCase() === 'rejected';
  const isSynthetic = String(order.id).startsWith('synth-');

  const pay = (amount: number) =>
    goPay(
      relatedEnrollment?.course_name || relatedLead?.course_title || order.order_name,
      amount,
      order.order_type,
    );

  return (
    <Modal title="Transaction receipt" subtitle={order.service} onClose={onClose}>
      <div className="space-y-4">
        {/* Lead with Status, Amount, and Reference first */}
        <div className="rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <StatusBadge status={order.status} />
            {!isSynthetic && (
              <span className="text-xs font-mono text-[#5B6472] select-all break-all">
                Ref: {order.id}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <span className="text-xs text-[#5B6472] block">Verified paid</span>
              <strong className="text-lg font-bold text-[#111827] gh-num">
                {formatNpr(order.paid_amount)}
              </strong>
            </div>
            <div>
              <span className="text-xs text-[#5B6472] block">Remaining balance</span>
              <strong className="text-lg font-bold text-[#12326B] gh-num">
                {remainingDue > 0 ? formatNpr(remainingDue) : 'Fully paid'}
              </strong>
            </div>
          </div>
        </div>

        <dl className="gh-pairs">
          <div>
            <dt>Service</dt>
            <dd className="break-words">{order.service}</dd>
          </div>
          <div>
            <dt>Type</dt>
            <dd className="capitalize">{order.order_type}</dd>
          </div>
          <div>
            <dt>Date</dt>
            <dd>{displayDate(order.created_at, 'long')}</dd>
          </div>
          {hasPending && (
            <div>
              <dt>Pending review</dt>
              <dd className="gh-num">{formatNpr(order.pending_amount)}</dd>
            </div>
          )}
        </dl>

        {isRejected ? (
          <div className="gh-paybox">
            <StatusBadge status="rejected" />
            <button
              type="button"
              className="gh-btn danger"
              onClick={() => pay(remainingDue || order.paid_amount)}
            >
              Retry payment
            </button>
          </div>
        ) : (
          remainingDue > 0 &&
          !hasPending && (
            <button type="button" className="gh-btn primary" onClick={() => pay(remainingDue)}>
              Pay remaining ({formatNpr(remainingDue)})
            </button>
          )
        )}

        <div>
          <h3 className="text-sm font-semibold text-[#111827] mb-2">Payment screenshot</h3>
          {order.screenshot_url ? (
            <img
              className="mt-2 max-h-72 w-full object-contain rounded-lg border border-[#DCE3ED] bg-[#F7F9FC]"
              alt={`Payment screenshot for ${order.service}`}
              src={getScreenshotUrl(order.screenshot_url)}
            />
          ) : (
            <p className="gh-muted">No receipt image provided.</p>
          )}
        </div>

        {order.status === 'verified' && !isSynthetic && (
          <button
            type="button"
            className="gh-btn"
            onClick={() => router.push('/customer-record/' + order.id)}
          >
            <Receipt size={18} aria-hidden="true" />
            <span>View Activity Record</span>
          </button>
        )}
      </div>
    </Modal>
  );
}

function SupportView({ userId, showToast }: any) {
  return (
    <div className="gh-help">
      <ChatWidget userId={userId} showToast={showToast} />
      <div className="gh-stack">
        <a className="gh-card" href="https://wa.me/9763695665" target="_blank" rel="noreferrer">
          <span className="gh-icon" aria-hidden="true">
            <Phone />
          </span>
          <h2 className="mt-3">WhatsApp support</h2>
          <p className="text-sm text-[#5B6472] mt-1">+977 9763695665</p>
        </a>
        <a
          className="gh-card"
          href="https://maps.app.goo.gl/CcgigHh5BRMhcHnEA"
          target="_blank"
          rel="noreferrer"
        >
          <span className="gh-icon" aria-hidden="true">
            <MapPin />
          </span>
          <h2 className="mt-3">Visit our office</h2>
          <p>New Baneshwor, near Eyeplex Mall</p>
        </a>
      </div>
    </div>
  );
}

function ChatWidget({ userId, showToast }: any) {
  const [supabase] = useState(() => createClient());
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!userId) return;
    const fetchMessages = async () => {
      const { data } = await supabase
        .from('messages')
        .select('id,user_id,sender_role,content,created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: true });
      if (data) setMessages(data);
    };
    fetchMessages();
    const channel = supabase
      .channel(`support_chat_${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `user_id=eq.${userId}` },
        (payload) => {
          setMessages((prev) =>
            prev.some((m) => m.id === payload.new.id) ? prev : [...prev, payload.new],
          );
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, supabase]);

  useEffect(() => {
    const list = bottomRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, sending]);

  const handleSend = async () => {
    if (!input.trim() || !userId) return;
    setSending(true);
    const content = input.trim();
    setInput('');
    const tempId = Date.now().toString();
    const tempMsg = {
      id: tempId,
      user_id: userId,
      sender_role: 'student',
      content,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempMsg]);
    const { data, error } = await supabase
      .from('messages')
      .insert([{ user_id: userId, sender_role: 'student', content }])
      .select();
    if (data && data.length > 0)
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempId && m.id !== data[0].id),
        data[0],
      ]);
    else if (error) {
      showToast('Failed to send message.', 'error');
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
    }
    setSending(false);
  };

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    return isNaN(d.getTime())
      ? ''
      : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <section className="gh-card gh-chat">
      <h2>
        <MessageCircle size={20} aria-hidden="true" />
        <span>GyanHub support</span>
      </h2>
      <div className="gh-messages" ref={bottomRef} role="log" aria-label="Chat messages">
        {!messages.length && (
          <EmptyState icon={MessageCircle} title="Start a conversation">
            Ask about your courses, payments or account.
          </EmptyState>
        )}
        {messages.map((msg) => (
          <div className={'gh-message ' + (msg.sender_role !== 'admin' ? 'own' : '')} key={msg.id}>
            <p>{msg.content}</p>
            <small>{formatTime(msg.created_at)}</small>
          </div>
        ))}
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
      >
        <label htmlFor="gh-message" className="text-xs font-semibold text-[#111827]">
          Message support
        </label>
        <div className="flex items-center gap-2">
          <input
            id="gh-message"
            className="flex-1 min-h-[48px] text-base"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about classes, receipts, or account access…"
          />
          <button
            type="submit"
            className="gh-btn primary shrink-0"
            disabled={sending || !input.trim()}
            aria-label="Send message to support"
          >
            {sending ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Send size={18} aria-hidden="true" />}
            <span className="hidden sm:inline">Send</span>
          </button>
        </div>
      </form>
    </section>
  );
}

function OrientationModal({
  data,
  onClose,
}: {
  data: { link: string; date: string; courseTitle?: string };
  onClose: () => void;
}) {
  const [timeLeft, setTimeLeft] = useState({ d: 0, h: 0, m: 0, s: 0 });
  useEffect(() => {
    const target = new Date(data.date.split('T')[0] + 'T20:00:00+05:45').getTime();
    const tick = () => {
      const diff = target - Date.now();
      if (diff <= 0) {
        setTimeLeft({ d: 0, h: 0, m: 0, s: 0 });
        return false;
      }
      setTimeLeft({
        d: Math.floor(diff / 86400000),
        h: Math.floor((diff % 86400000) / 3600000),
        m: Math.floor((diff % 3600000) / 60000),
        s: Math.floor((diff % 60000) / 1000),
      });
      return true;
    };
    if (!tick()) return;
    const interval = setInterval(() => {
      if (!tick()) clearInterval(interval);
    }, 1000);
    return () => clearInterval(interval);
  }, [data.date]);

  return (
    <Modal title="Orientation session" subtitle={data.courseTitle} onClose={onClose}>
      <p className="font-medium text-[#111827]">{displayDate(data.date, 'long')} · 8:00 PM (Nepal time)</p>
      <div className="gh-countdown mt-4">
        {[
          ['Days', timeLeft.d],
          ['Hours', timeLeft.h],
          ['Minutes', timeLeft.m],
          ['Seconds', timeLeft.s],
        ].map(([label, value]) => (
          <div key={label}>
            <strong className="gh-num">{String(value).padStart(2, '0')}</strong>
            <small>{label}</small>
          </div>
        ))}
      </div>
      <div className="mt-4">
        {usableLink(data.link) ? (
          <a className="gh-btn primary" href={data.link} target="_blank" rel="noreferrer">
            Join orientation
          </a>
        ) : (
          <p className="gh-muted">Orientation join link will appear here before the session begins.</p>
        )}
      </div>
    </Modal>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}
