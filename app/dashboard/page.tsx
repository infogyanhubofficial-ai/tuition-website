"use client";
import React, { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Home, BookOpen, Award, Receipt, Phone, LogOut, MessageCircle, PlayCircle, Send, Loader2, Clock, MapPin, Video, Lock, Calendar, ArrowRight, Copy, Settings, User as UserIcon, Activity } from 'lucide-react';
import { certificatePath } from '@/lib/certificate';
import { createClient } from '@/lib/supabase/client';
import { displayDate, EmptyState, Logo, Modal, StatusBadge, Toast, useNotice } from '@/components/ui/learning-ui';
import './dashboard.css';

const BUNDLES: Record<string, string[]> = {
  "architectural design": ["AutoCAD Basic to Advanced Course", "Autodesk Revit", "Architectural Visualization: AutoCAD, SketchUp, Enscape & Photoshop"],
  "architectural design bundle": ["AutoCAD Basic to Advanced Course", "Autodesk Revit", "Architectural Visualization: AutoCAD, SketchUp, Enscape & Photoshop"],
  "civil engineering": ["Structural Design and Analysis", "Estimation, Costing & Contract Billing", "Property Valuation"],
  "civil engineering bundle": ["Structural Design and Analysis", "Estimation, Costing & Contract Billing", "Property Valuation"],
  "complete engineering package": ["AutoCAD Basic to Advanced Course", "Autodesk Revit", "Architectural Visualization: AutoCAD, SketchUp, Enscape & Photoshop", "Structural Design and Analysis", "Estimation, Costing & Contract Billing", "Property Valuation", "ArcGIS and Mapping"],
  "complete engineering package bundle": ["AutoCAD Basic to Advanced Course", "Autodesk Revit", "Architectural Visualization: AutoCAD, SketchUp, Enscape & Photoshop", "Structural Design and Analysis", "Estimation, Costing & Contract Billing", "Property Valuation", "ArcGIS and Mapping"],
};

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
  meta?: { tutorName?: string; duration?: string; classroomLink?: string; whatsappLink?: string; recordingLink?: string; original_bundle?: string };
}

function Avatar({name,src}:{name:string;src:string|null}) {
  return src ? <img src={src} alt="" className="gh-avatar"/> : <span className="gh-avatar">{name.charAt(0).toUpperCase()}</span>;
}
function DashboardSkeleton() {
  return <div className="gh-ui gh-shell" aria-label="Loading dashboard" aria-busy="true"><aside className="gh-sidebar"><Logo/>{NAV.map(n=><div key={n.key} className="gh-skeleton h-11"/>)}</aside><div className="gh-main gh-stack"><div className="gh-skeleton h-10 w-1/2"/><div className="gh-summary">{[0,1,2].map(n=><div key={n} className="gh-card h-28 gh-skeleton"/>)}</div><div className="gh-card h-40 gh-skeleton"/></div></div>;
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

  const [orientationData, setOrientationData] = useState<{ link: string; date: string } | null>(
    null,
  );
  const [selectedTransaction, setSelectedTransaction] = useState<any | null>(null);

  useEffect(() => { document.title = `GyanHub | ${activeTab}`; }, [activeTab]);

  useEffect(() => {
    const run = async () => {
      setLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login?next=/dashboard"); return; }

      setUserId(user.id);
      setUserEmail(user.email || "");
      setUserName(user.user_metadata?.full_name || user.email?.split("@")[0] || "User");
      setUserAvatar(user.user_metadata?.avatar_url || null);
      setIsLoadingUser(false);

      const uid = user.id;
      const email = user.email || "";

      try {
        const { data: rawOrders } = await supabase.from("orders_v2").select("*").or(`user_id.eq.${uid},email.ilike.${email}`).order("created_at", { ascending: false });
        const fetchedOrders = notDeleted(rawOrders);
        const mappedOrders = fetchedOrders
          .filter((o: any) => (o.paid_amount || 0) > 0 || (o.pending_amount || 0) > 0)
          .map((o: any) => ({
            id: o.id, order_type: o.order_type?.toLowerCase() || "other", order_name: o.order_name,
            paid_amount: o.paid_amount || 0, pending_amount: Number(o.pending_amount) || 0,
            remaining_amount: Number(o.remaining_amount) || 0, locked_price: o.locked_price,
            screenshot_url: o.payment_screenshots?.[0] || "", status: o.status || "pending",
            created_at: o.created_at, enrollment_id: o.enrollment_id, leads_id: o.leads_id, service: o.order_name || "GyanHub Service",
          }));

        const { data: certs } = await supabase.rpc("my_registry_certificates").select("id,name,certificate_code,issue_date,syllabus_name,status");
        setCertificates(Array.isArray(certs) ? certs : []);

        const { data: recordings } = await supabase.from("recordings").select("*");
        setRecordingsList(notDeleted(recordings));

        const { data: leads } = await supabase.from("physical_leads").select("*").eq("email", email).eq("deleted", false).order("created_at", { ascending: false });
        const finalLeads = notDeleted(leads);
        setPhysicalLeads(finalLeads);

        const { data: pCourses } = await supabase.from("physicalcourses").select("*");
        setPhysicalCourses(pCourses || []);

        const { data: rawEnrolls } = await supabase.from("enrollments_v2").select("*").or(`user_id.eq.${uid},email.ilike.${email}`).order("created_at", { ascending: false });
        const enrollsV2 = notDeleted(rawEnrolls);

        let finalMappedEnrollments: any[] = [];
        if (enrollsV2.length > 0) {
          const batchIds = Array.from(new Set(enrollsV2.map((e: any) => e.batch_id)));
          const { data: rawBatches } = await supabase.from("course_batches_v2").select("*").in("id", batchIds);
          const batchesV2 = notDeleted(rawBatches);
          const relatedSyllabusIds: string[] = [];
          batchesV2.forEach((b: any) => { if (b.syllabus_id) relatedSyllabusIds.push(b.syllabus_id); if (b.course_id) relatedSyllabusIds.push(b.course_id); });
          
          const { data: rawCourses } = await supabase.from("online_courses_v2").select("*");
          const coursesV2 = notDeleted(rawCourses);
          const { data: rawSyllabi } = await supabase.from("syllabi_v2").select("*").in("id", relatedSyllabusIds);
          const syllabiV2 = notDeleted(rawSyllabi);
          
          const tutorIds = [...new Set(syllabiV2.map((s: any) => s.tutor_id).filter(Boolean))];
          const { data: tutorsData } = await supabase.from("online_tutors").select("id, name").in("id", tutorIds);

          finalMappedEnrollments = enrollsV2.map((e: any) => {
            const batch = batchesV2.find((b: any) => b.id === e.batch_id);
            const targetSyllabusId = batch?.syllabus_id || batch?.course_id;
            const syllabus = syllabiV2.find((s: any) => s.id === targetSyllabusId);
            const courseStorefront = coursesV2.find((c: any) => c.syllabus_id === targetSyllabusId || c.id === targetSyllabusId);
            const courseName = syllabus?.name || courseStorefront?.title || "Unknown Course";
            
            const relatedOrders = fetchedOrders.filter((o: any) => o.enrollment_id === e.id);
            const primaryOrder = relatedOrders.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];
            
            let paid = 0, remaining = Number(courseStorefront?.fee) || 0, locked = remaining;
            if (primaryOrder) { 
              paid = Number(primaryOrder.paid_amount); 
              remaining = Number(primaryOrder.remaining_amount); 
              locked = Number(primaryOrder.locked_price); 
            }
            
            const tutor = tutorsData?.find((t: any) => t.id === syllabus?.tutor_id);
            const isRejected = primaryOrder?.status?.toLowerCase() === "rejected";
            return {
              id: e.id, course_id: targetSyllabusId || "", batch_id: e.batch_id, course_name: courseName,
              status: isRejected ? "rejected" : e.is_confirmed ? "confirmed" : "pending",
              paid_amount: paid, remaining_amount: remaining,
              locked_price: locked, starting_date: batch?.start_datetime || new Date().toISOString(),
              batch_no: batch?.batch_no || 1, created_at: e.created_at, batch,
              tutor_name: tutor?.name, duration: syllabus?.duration,
            };
          }).sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

          setEnrollments(finalMappedEnrollments);
        }

        const synthesizedOrders = [...mappedOrders];
        
        finalMappedEnrollments.forEach((e: any) => {
          const hasLinkedOrderRow = mappedOrders.some(o => o.enrollment_id === e.id || (o.order_name?.toLowerCase() === e.course_name?.toLowerCase()));
          if (!hasLinkedOrderRow && e.remaining_amount > 0) {
            synthesizedOrders.push({
              id: `synth-${e.id}`, order_type: "online course", order_name: e.course_name,
              paid_amount: e.paid_amount, pending_amount: 0, remaining_amount: e.remaining_amount,
              locked_price: e.locked_price, screenshot_url: "", status: "pending", created_at: e.created_at,
              enrollment_id: e.id, leads_id: null, service: e.course_name,
            });
          }
        });

        finalLeads.forEach((l: any) => {
          const hasLinkedOrderRow = mappedOrders.some(o => o.leads_id === l.id || (o.order_name?.toLowerCase() === l.course_title?.toLowerCase() && o.order_type.includes("physical")));
          const total = l.discount_price ?? l.course_price;
          const paid = l.booking_amount || 0;
          const remaining = Math.max(0, total - paid);

          if (!hasLinkedOrderRow && remaining > 0) {
            synthesizedOrders.push({
              id: `synth-lead-${l.id}`, order_type: "Physical Class", order_name: l.course_title,
              paid_amount: paid, pending_amount: 0, remaining_amount: remaining,
              locked_price: total, screenshot_url: "", status: "pending", created_at: l.created_at,
              enrollment_id: null, leads_id: l.id, service: l.course_title,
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
      if (courses) return courses.map((name, idx) => ({ ...o, id: `${o.id}-${idx}`, order_name: name, original_bundle: o.order_name }));
      return [o];
    });
  }, [orders]);

  const pendingVerificationOrders = useMemo(() => orders.filter((o) => {
    if (o.id?.toString().startsWith("synth-")) return false; 
    return (Number(o.pending_amount) > 0) || ["pending", "processing"].includes((o.status || "").toLowerCase());
  }), [orders]);

  const learningItems: LearningItem[] = useMemo(() => {
    const online: LearningItem[] = enrollments.map((e) => {
      const isFuture = e.starting_date ? new Date(e.starting_date).getTime() > Date.now() : false;
      const locked = e.locked_price || 0;
      const tenPercent = Math.round(locked * 0.1);
      let dueToPay = Math.round(e.remaining_amount);
      let bookingFeeDue = false;

      if (isFuture) {
        if (e.paid_amount < tenPercent) { dueToPay = Math.round(tenPercent - e.paid_amount); bookingFeeDue = true; }
        else dueToPay = 0; 
      }

      return {
        id: e.id, courseType: "online", title: e.course_name, status: e.status,
        batchNo: e.batch_no, startingDate: e.batch?.start_datetime, timing: e.batch?.timing,
        paidAmount: Math.round(e.paid_amount), remainingAmount: Math.round(e.remaining_amount), lockedPrice: e.locked_price,
        currentDueToPay: dueToPay, isBookingFeeDue: bookingFeeDue, isFullyPaid: (e.remaining_amount || 0) <= 0,
        hasUnverifiedPayment: pendingVerificationOrders.some((o) => o.enrollment_id === e.id || (o.order_name?.toLowerCase() === e.course_name?.toLowerCase() && o.order_type !== "recording")),
        meta: { tutorName: e.tutor_name, duration: e.duration, classroomLink: e.batch?.google_classroom_link, whatsappLink: e.batch?.whatsapp_group_link },
      };
    });

    const recordings: LearningItem[] = expandedRecordingOrders.map((r) => {
      const matched = recordingsList.find((rl) => rl.course_name.toLowerCase() === r.order_name.toLowerCase());
      const st = r.status?.toLowerCase();
      return {
        id: r.id, courseType: "recording", title: r.order_name,
        status: st === "verified" ? "confirmed" : st === "rejected" ? "rejected" : "pending",
        paidAmount: Math.round(r.paid_amount), remainingAmount: st === "rejected" ? Math.round(r.paid_amount || 0) : 0,
        currentDueToPay: st === "rejected" ? Math.round(r.paid_amount || 0) : 0,
        isFullyPaid: st === "verified", hasUnverifiedPayment: st === "pending" || st === "processing",
        meta: { recordingLink: matched?.recording_link, original_bundle: r.original_bundle },
      };
    });

    const offline: LearningItem[] = physicalLeads.map((l) => {
      const relatedOrders = orders.filter((o) => o.leads_id === l.id);
      const primaryOrder = relatedOrders.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];
      
      const total = l.discount_price ?? l.course_price;
      let paid = l.booking_amount || 0;
      let remaining = Math.max(0, total - paid);
      let hasUnverified = false;

      if (primaryOrder) {
        paid = primaryOrder.paid_amount; remaining = primaryOrder.remaining_amount;
        const isSynth = primaryOrder.id?.toString().startsWith("synth-");
        hasUnverified = !isSynth && (primaryOrder.pending_amount > 0 || ["pending", "processing"].includes((primaryOrder.status || "").toLowerCase()));
      }
      
      const isRejected = l.status?.toLowerCase() === "rejected" || primaryOrder?.status === "rejected";
      const pCourse = physicalCourses.find(c => c.title === l.course_title);
      const actualStartDate = l.start_date || pCourse?.start_date;
      
      const isFuture = actualStartDate ? new Date(actualStartDate).getTime() > Date.now() : false;
      const tenPercent = Math.round(total * 0.1);
      let dueToPay = Math.round(remaining);
      let bookingFeeDue = false;

      if (isFuture) {
        if (paid < tenPercent) { dueToPay = Math.round(tenPercent - paid); bookingFeeDue = true; }
        else dueToPay = 0; 
      }
      if (isRejected) { dueToPay = Math.max(Math.round(paid), Math.round(remaining)); bookingFeeDue = false; }

      return {
        id: l.id, courseType: "offline", title: l.course_title,
        status: isRejected ? "rejected" : l.is_confirmed ? "confirmed" : "pending",
        batchNo: l.batch_no, startingDate: actualStartDate, location: l.office_location,
        paidAmount: Math.round(paid), remainingAmount: isRejected ? Math.max(Math.round(paid), Math.round(remaining)) : Math.round(remaining), lockedPrice: total,
        currentDueToPay: dueToPay, isBookingFeeDue: bookingFeeDue,
        isFullyPaid: !isRejected && remaining <= 0, hasUnverifiedPayment: hasUnverified,
      };
    });

    return [...online, ...recordings, ...offline];
  }, [enrollments, expandedRecordingOrders, recordingsList, physicalLeads, physicalCourses, pendingVerificationOrders, orders]);

  const allActionablePayments = useMemo(() => {
    return learningItems
      .filter((i) => i.currentDueToPay > 0 && !i.isFullyPaid && !i.hasUnverifiedPayment)
      .map((i) => ({
        id: i.id, course_name: i.title, amount_to_pay: i.currentDueToPay,
        courseType: i.courseType, isBookingFeeDue: i.isBookingFeeDue
      }));
  }, [learningItems]);

  const filteredLearningItems = learningFilter === "all" ? learningItems : learningItems.filter((i) => i.courseType === learningFilter);
  const totalCourses = learningItems.length;

  const timelineEvents = useMemo(() => [
    ...orders.filter((o) => o.order_type === "recording" && !o.id.toString().startsWith("synth-")).map((o) => ({ id: o.id, title: `Purchased ${o.order_name} recordings`, date: new Date(o.created_at) })),
    ...enrollments.map((e) => ({ id: e.id, title: `Enrolled in ${e.course_name}`, date: new Date(e.created_at) })),
    ...physicalLeads.map((l) => ({ id: l.id, title: `Applied for ${l.course_title} (Offline)`, date: new Date(l.created_at) })),
    ...certificates.map((c) => ({ id: `cert-${c.id}`, title: `Earned: ${c.syllabus_name || c.name}`, date: new Date(c.issue_date || NaN) })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 5), [orders, enrollments, physicalLeads, certificates]);

  const handleSignOut = async () => { await supabase.auth.signOut(); window.location.href = "/"; };
  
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
    return (
      <button
        key={n.key}
        onClick={() => navigate(n.key)}
        aria-current={activeTab === n.key ? 'page' : undefined}
      >
        <n.icon size={20} />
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
          <strong>{userName}</strong>
        </div>
        <nav aria-label="Student navigation">{mainNav.map(navItem)}</nav>
        <div className="gh-sidebar-foot">
          <a href="https://wa.me/9763695665" target="_blank" rel="noreferrer">
            <Phone size={20} />
            WhatsApp
          </a>
          {navItem(NAV[5])}
        </div>
      </aside>
      <div className="gh-mobile-head">
        <Link href="/">
          <Logo />
        </Link>
        <button aria-label="Open account" onClick={() => navigate('account')}>
          <Avatar name={userName} src={userAvatar} />
        </button>
      </div>
      <div className="gh-main gh-stack">
        {activeTab === 'dashboard' ? (
          <OverviewView
            userName={userName}
            totalCourses={totalCourses}
            certificates={certificates}
            payments={allActionablePayments}
            pending={pendingVerificationOrders}
            items={learningItems}
            events={timelineEvents}
            navigate={navigate}
            goPay={goPay}
          />
        ) : (
          <h1>{NAV.find((n) => n.key === activeTab)?.label}</h1>
        )}
        {activeTab === 'learning' && (
          <LearningView
            items={filteredLearningItems}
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
              <Avatar name={userName} src={userAvatar} />
              <dl className="gh-pairs mt-4">
                <div>
                  <dt>Full name</dt>
                  <dd>{userName}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>{userEmail}</dd>
                </div>
              </dl>
            </div>
            <button className="gh-btn danger justify-self-start" onClick={handleSignOut}>
              <LogOut />
              Sign out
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
  pending,
  items,
  events,
  navigate,
  goPay,
}: any) {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const rejected = items.find((item: LearningItem) => item.status === 'rejected') as
    LearningItem | undefined;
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
  const summary = [
    { label: 'Courses', value: totalCourses, tab: 'learning', Icon: BookOpen },
    { label: 'Certificates', value: certificates.length, tab: 'achievements', Icon: Award },
    {
      label: 'Amount due',
      value: pending.length
        ? 'Under review'
        : 'Rs. ' + payments.reduce((sum: number, p: any) => sum + p.amount_to_pay, 0),
      tab: 'payments',
      Icon: Receipt,
    },
  ];
  return (
    <>
      <header>
        <h1>
          {greeting}, {userName.split(' ')[0]}
        </h1>
        <p className="gh-muted mt-2">Your courses, payments and recent activity.</p>
      </header>
      {pending.length > 0 && (
        <section className="gh-notice">
          <h2>
            <Clock size={20} />
            Payments under review
          </h2>
          <ul>
            {pending.map((o: any) => (
              <li key={o.id}>
                Your payment of{' '}
                <strong>Rs. {o.pending_amount > 0 ? o.pending_amount : o.paid_amount}</strong> for{' '}
                {o.service} will be reviewed.
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="gh-next gh-card">
        <div className="gh-label">
          <ArrowRight size={16} />
          Next step
        </div>
        {rejected ? (
          <>
            <h2>Review your rejected payment</h2>
            <p>{rejected.title}</p>
            {!pending.length && (
              <button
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
            <h2>{first.isBookingFeeDue ? 'Booking fee due' : 'Payment due'}</h2>
            <p>{first.course_name}</p>
            <button
              className="gh-btn primary"
              onClick={() => goPay(first.course_name, first.amount_to_pay, first.courseType)}
            >
              Pay Rs. {first.amount_to_pay}
            </button>
          </>
        ) : future ? (
          <>
            <h2>Your next class</h2>
            <p>
              {future.title} · {displayDate(future.startingDate)} {future.timing}
            </p>
            <button className="gh-btn primary" onClick={() => navigate('learning')}>
              View my courses
            </button>
          </>
        ) : (
          <h2>You are all caught up</h2>
        )}
        {!pending.length && remaining > 0 && (
          <button className="gh-btn quiet" onClick={() => navigate('payments')}>
            View {remaining} more in Billing
          </button>
        )}
      </section>
      <div className="gh-summary">
        {summary.map(({ label, value, tab, Icon }) => (
          <button key={label} className="gh-card" onClick={() => navigate(tab)}>
            <span className="gh-summary-label">
              <Icon size={18} />
              {label}
            </span>
            <strong>{value}</strong>
          </button>
        ))}
      </div>
      <section className="gh-card">
        <div className="gh-row">
          <h2>My courses</h2>
          <button className="gh-btn quiet" onClick={() => navigate('learning')}>
            View all
            <ArrowRight />
          </button>
        </div>
        {items.length ? (
          items.slice(0, 3).map((i: LearningItem) => (
            <div className="gh-list-row" key={i.courseType + i.id}>
              <BookOpen size={18} />
              <strong>{i.title}</strong>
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
                <Activity size={18} />
                <span>{e.title}</span>
                <small>{displayDate(e.date)}</small>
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
  { key: 'online', label: 'Online' },
  { key: 'offline', label: 'Offline' },
  { key: 'recording', label: 'Recordings' },
] as const;
function usableLink(link?: string) {
  return Boolean(link?.trim() && !link.trim().startsWith('#'));
}
function LearningView({ items, filter, setFilter, onOrientation, goPay }: any) {
  return (
    <>
      <div className="gh-actions">
        <Link className="gh-btn primary" href="/onlinecourse">
          Browse courses
        </Link>
        <Link className="gh-btn quiet" href="/offline-class">
          Offline classes
        </Link>
        <Link className="gh-btn quiet" href="/recording">
          Recordings
        </Link>
      </div>
      <div className="gh-filters" role="group" aria-label="Course type">
        {courseFilters.map((f) => (
          <button key={f.key} aria-pressed={f.key === filter} onClick={() => setFilter(f.key)}>
            {f.label}
          </button>
        ))}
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
              : 'No ' + (filter === 'recording' ? 'recordings' : filter + ' courses') + ' yet'
          }
        >
          Courses you enrol in will appear here.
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
  onOrientation: (v: { date: string; link: string }) => void;
  goPay: (name: string, amount: number, type: string) => void;
}) {
  const isClassStarted = item.startingDate
    ? new Date(item.startingDate).getTime() <= Date.now()
    : true;
  return (
    <article className={'gh-card gh-course ' + item.courseType}>
      <div className="gh-row">
        <span className="gh-label capitalize">{item.courseType}</span>
        <StatusBadge status={item.status} />
      </div>
      <h2 className="line-clamp-2" title={item.title}>
        {item.title}
      </h2>
      <div className="gh-meta">
        {item.startingDate && (
          <p>
            <Calendar />
            {displayDate(item.startingDate)}
          </p>
        )}
        {item.timing && (
          <p>
            <Clock />
            {item.timing}
          </p>
        )}
        {item.location && (
          <p>
            <MapPin />
            {item.location}
          </p>
        )}
        {item.meta?.tutorName && (
          <p>
            <UserIcon />
            {item.meta.tutorName}
          </p>
        )}
      </div>
      {item.status === 'rejected' ? (
        <div className="gh-paybox">
          <strong>Payment rejected</strong>
          <button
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
          <strong>Rs. {item.currentDueToPay} due</strong>
          <button
            className="gh-btn primary"
            onClick={() => goPay(item.title, item.currentDueToPay, item.courseType)}
          >
            Pay Rs. {item.currentDueToPay}
          </button>
        </div>
      ) : !item.isFullyPaid &&
        item.currentDueToPay === 0 &&
        item.remainingAmount > 0 &&
        !item.hasUnverifiedPayment ? (
        <div className="gh-paybox">
          <strong>Seat reserved</strong>
          <button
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
              <Lock size={16} />
              Pending verification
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
              <PlayCircle />
              Watch recording
            </Link>
          ))}
        {item.courseType === 'online' &&
          (item.hasUnverifiedPayment || !item.isFullyPaid ? (
            <span className="gh-label">
              <Lock size={16} />
              Clear dues to unlock
            </span>
          ) : (
            <>
              {!isClassStarted && (
                <button
                  className="gh-btn"
                  onClick={() => onOrientation({ date: item.startingDate!, link: '' })}
                >
                  <Video />
                  Orientation
                </button>
              )}
              <span className="gh-small">Link not available yet</span>
              {usableLink(item.meta?.classroomLink) && (
                <a
                  className="gh-btn"
                  href={item.meta!.classroomLink}
                  target="_blank"
                  rel="noreferrer"
                >
                  <BookOpen />
                  Classroom
                </a>
              )}
              {item.status === 'confirmed' && usableLink(item.meta?.whatsappLink) && (
                <a
                  className="gh-btn"
                  href={item.meta!.whatsappLink}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Phone />
                  WhatsApp group
                </a>
              )}
            </>
          ))}
        {item.courseType === 'offline' && (
          <span className="gh-label">
            <MapPin size={16} />
            In-person class
          </span>
        )}
      </div>
    </article>
  );
}
function AchievementsView({ certificates, showToast }: any) {
  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(window.location.origin + certificatePath(code));
      showToast('Certificate link copied');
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
      {certificates.map((c: any) => (
        <article key={c.id} className="gh-card gh-stack">
          <div className="gh-row">
            <span className="gh-icon">
              <Award />
            </span>
            <StatusBadge certificate status={c.status} />
          </div>
          <div>
            <h2>{c.syllabus_name || 'Professional certification'}</h2>
            <p>Issued to {c.name}</p>
            <p className="gh-small">{displayDate(c.issue_date)}</p>
          </div>
          <div className="gh-actions">
            <Link className="gh-btn" href={certificatePath(c.certificate_code)}>
              View certificate
            </Link>
            <button className="gh-btn quiet" onClick={() => copy(c.certificate_code)}>
              <Copy />
              Copy link
            </button>
          </div>
        </article>
      ))}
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
    <div className="gh-bills">
      <div className="gh-bill-head" aria-hidden>
        {['Item', 'Date', 'Paid', 'Due', 'Status', 'Action'].map((h) => (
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
                  (relatedLead.booking_amount ?? 0),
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
              className="gh-bill-open"
              aria-label={'Open receipt for ' + order.service}
              onClick={() => setSelectedTransaction(order)}
            >
              <strong>{order.service}</strong>
              <small>{order.order_type}</small>
            </button>
            <div>
              <small>Date</small>
              {displayDate(order.created_at)}
            </div>
            <div>
              <small>Paid</small>Rs. {order.paid_amount}
            </div>
            <div>
              <small>Due</small>Rs. {remainingDue}
            </div>
            <div>
              <small>Status</small>
              <StatusBadge status={order.status} />
            </div>
            <div className="gh-bill-action">
              {isRejected ? (
                <button
                  className="gh-btn danger"
                  onClick={() => pay(remainingDue || order.paid_amount)}
                >
                  Retry
                </button>
              ) : remainingDue > 0 && !hasPending ? (
                <button className="gh-btn primary" onClick={() => pay(remainingDue)}>
                  Pay now
                </button>
              ) : (
                <Receipt size={18} aria-hidden />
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
  );
}
function TransactionModal({ order, enrollments, physicalLeads, onClose, router, goPay }: any) {
  const getScreenshotUrl = (path: string) =>
    path.startsWith('http')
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
            (relatedLead.booking_amount ?? 0),
        )
      : 0);

  const hasPending = order.pending_amount > 0;
  const isRejected = order.status?.toLowerCase() === 'rejected';

  const pay = (amount: number) =>
    goPay(
      relatedEnrollment?.course_name || relatedLead?.course_title || order.order_name,
      amount,
      order.order_type,
    );
  return (
    <Modal title="Receipt" onClose={onClose}>
      <div>
        <h3>{order.service}</h3>
        <small>{order.order_type}</small>
      </div>
      <dl className="gh-pairs">
        <div>
          <dt>Paid</dt>
          <dd>Rs. {order.paid_amount}</dd>
        </div>
        <div>
          <dt>Date</dt>
          <dd>{displayDate(order.created_at, 'long')}</dd>
        </div>
        {hasPending && (
          <div>
            <dt>Unverified amount</dt>
            <dd>Rs. {order.pending_amount}</dd>
          </div>
        )}
        <div>
          <dt>Remaining due</dt>
          <dd>{remainingDue > 0 ? 'Rs. ' + remainingDue : 'Fully paid'}</dd>
        </div>
      </dl>
      {isRejected ? (
        <div className="gh-paybox">
          <StatusBadge status="rejected" />
          <button className="gh-btn danger" onClick={() => pay(remainingDue || order.paid_amount)}>
            Retry payment
          </button>
        </div>
      ) : (
        remainingDue > 0 &&
        !hasPending && (
          <button className="gh-btn primary" onClick={() => pay(remainingDue)}>
            Pay now
          </button>
        )
      )}
      <div>
        <h3>Payment screenshot</h3>
        {order.screenshot_url ? (
          <img
            className="mt-2 max-h-72 w-full object-contain"
            alt="Payment screenshot"
            src={getScreenshotUrl(order.screenshot_url)}
          />
        ) : (
          <p className="gh-muted">No receipt image provided.</p>
        )}
      </div>
      {order.status === 'verified' && !String(order.id).startsWith('synth-') && (
        <button className="gh-btn" onClick={() => router.push('/invoice/' + order.id)}>
          <Receipt />
          View official invoice
        </button>
      )}
    </Modal>
  );
}
function SupportView({ userId, showToast }: any) {
  return (
    <div className="gh-help">
      <ChatWidget userId={userId} showToast={showToast} />
      <div className="gh-stack">
        <a className="gh-card" href="https://wa.me/9763695665" target="_blank" rel="noreferrer">
          <span className="gh-icon">
            <Phone />
          </span>
          <h2 className="mt-3">WhatsApp</h2>
        </a>
        <a
          className="gh-card"
          href="https://maps.app.goo.gl/CcgigHh5BRMhcHnEA"
          target="_blank"
          rel="noreferrer"
        >
          <span className="gh-icon">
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
  const supabase = createClient();
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!userId) return;
    const fetchMessages = async () => {
      const { data } = await supabase
        .from('messages')
        .select('*')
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
        <MessageCircle size={20} />
        GyanHub support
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
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
      >
        <label htmlFor="gh-message" className="sr-only">
          Message to GyanHub support
        </label>
        <input
          id="gh-message"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type your message…"
        />
        <button
          className="gh-btn primary"
          disabled={sending || !input.trim()}
          aria-label="Send message"
        >
          {sending ? <Loader2 className="animate-spin" /> : <Send />}
        </button>
      </form>
    </section>
  );
}
function OrientationModal({
  data,
  onClose,
}: {
  data: { link: string; date: string };
  onClose: () => void;
}) {
  const [timeLeft, setTimeLeft] = useState({ d: 0, h: 0, m: 0, s: 0 });
  useEffect(() => {
    const target = new Date(data.date.split('T')[0] + 'T20:00:00+05:45').getTime();
    const interval = setInterval(() => {
      const diff = target - Date.now();
      if (diff <= 0) {
        setTimeLeft({ d: 0, h: 0, m: 0, s: 0 });
        clearInterval(interval);
      } else
        setTimeLeft({
          d: Math.floor(diff / 86400000),
          h: Math.floor((diff % 86400000) / 3600000),
          m: Math.floor((diff % 3600000) / 60000),
          s: Math.floor((diff % 60000) / 1000),
        });
    }, 1000);
    return () => clearInterval(interval);
  }, [data.date]);

  return (
    <Modal title="Orientation session" onClose={onClose}>
      <p>{displayDate(data.date, 'long')} · 8:00 PM (Nepal time)</p>
      <div className="gh-countdown">
        {[
          ['Days', timeLeft.d],
          ['Hours', timeLeft.h],
          ['Minutes', timeLeft.m],
          ['Seconds', timeLeft.s],
        ].map(([label, value]) => (
          <div key={label}>
            <strong>{String(value).padStart(2, '0')}</strong>
            <small>{label}</small>
          </div>
        ))}
      </div>
      {usableLink(data.link) ? (
        <a className="gh-btn primary" href={data.link} target="_blank" rel="noreferrer">
          Join orientation
        </a>
      ) : (
        <p className="gh-muted">Link not available yet</p>
      )}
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
