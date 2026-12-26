"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Lock,
  SearchX,
  Send,
  MessageCircle,
  Copy,
  Check,
  MapPin,
  Mail,
  Phone,
  Clock,
  ChevronRight,
  BookOpen,
  GraduationCap,
  Briefcase,
  ExternalLink,
  Navigation,
  HelpCircle,
  Video,
  CreditCard,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Modal } from "@/components/ui/learning-ui";

interface ChatMessage {
  id: string;
  user_id: string;
  sender_role: "user" | "admin" | "student" | "tutor";
  content: string;
  created_at: string;
}

function useNepalOpenStatus() {
  const [status, setStatus] = useState<{ open: boolean; label: string }>({
    open: false,
    label: "Sun – Fri, 9 AM – 6 PM NPT",
  });

  useEffect(() => {
    const compute = () => {
      const now = new Date();
      const utc = now.getTime() + now.getTimezoneOffset() * 60000;
      const npt = new Date(utc + (5 * 60 + 45) * 60000);
      const day = npt.getDay();
      const hour = npt.getHours();
      const isSaturday = day === 6;
      const withinHours = hour >= 9 && hour < 18;
      const open = !isSaturday && withinHours;
      setStatus({
        open,
        label: open
          ? "Open now (NPT)"
          : isSaturday
          ? "Closed Saturday"
          : "Closed — opens 9 AM NPT",
      });
    };
    compute();
    const id = setInterval(compute, 60000);
    return () => clearInterval(id);
  }, []);

  return status;
}

function CopyButton({ value, channelName }: { value: string; channelName: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          } catch {
            // clipboard unavailable
          }
        }}
        className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#DCE3ED] bg-[#F7F9FC] text-[#12326B] transition-colors hover:bg-[#EEF4FD]"
        aria-label={`Copy ${channelName}`}
      >
        {copied ? (
          <Check size={15} className="text-[#166534]" aria-hidden="true" />
        ) : (
          <Copy size={15} aria-hidden="true" />
        )}
      </button>
      <span role="status" aria-live="polite" className="text-xs font-semibold text-[#166534]">
        {copied ? `${channelName} copied` : ""}
      </span>
    </span>
  );
}

function ContactForm({
  idPrefix = "contact",
  title = "Send us a message",
  subtitle = "No sign-in required. Our admissions and support desk typically responds within 24 hours.",
  messagePlaceholder = "How can we help? Admissions, courses, payments, or certificates...",
  submitLabel = "Submit inquiry",
  successTitle = "Message received",
  successBody = "Thanks for reaching out. Our team typically replies within 24 hours.",
  tag = "",
  onSuccess,
}: {
  idPrefix?: string;
  title?: string;
  subtitle?: string;
  messagePlaceholder?: string;
  submitLabel?: string;
  successTitle?: string;
  successBody?: string;
  tag?: string;
  onSuccess?: () => void;
}) {
  const [supabase] = useState(() => createClient());
  const [form, setForm] = useState({ name: "", email: "", phone: "", message: "" });
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.message.trim()) return;
    setStatus("sending");
    try {
      const { error } = await supabase.from("contact_inquiries").insert([
        {
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || null,
          message: `${tag}${form.message.trim()}`,
        },
      ]);
      if (error) throw error;
      setStatus("sent");
      setForm({ name: "", email: "", phone: "", message: "" });
      onSuccess?.();
    } catch (err) {
      console.error("Error submitting inquiry:", err);
      setStatus("error");
    }
  };

  if (status === "sent") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex h-full flex-col items-center justify-center rounded-xl border border-[#BBF7D0] bg-white p-8 text-center"
      >
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#DCFCE7] text-[#166534]">
          <Check size={24} aria-hidden="true" />
        </div>
        <h3 className="text-lg font-bold text-[#111827]">{successTitle}</h3>
        <p className="mt-1.5 max-w-xs text-sm text-[#5B6472]">{successBody}</p>
        <button
          type="button"
          onClick={() => setStatus("idle")}
          className="mt-5 inline-flex min-h-[44px] items-center rounded-lg border border-[#DCE3ED] px-4 text-sm font-semibold text-[#12326B] hover:bg-[#EEF4FD]"
        >
          Send another message
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col rounded-xl border border-[#DCE3ED] bg-white p-6 sm:p-7">
      <h2 className="flex items-center gap-2 text-xl font-extrabold text-[#111827]">
        <MessageCircle size={20} className="text-[#12326B]" aria-hidden="true" />
        {title}
      </h2>
      <p className="mt-1 text-sm text-[#5B6472]">{subtitle}</p>

      <form onSubmit={handleSubmit} className="mt-5 flex flex-1 flex-col gap-4">
        <div>
          <label htmlFor={`${idPrefix}-name`} className="mb-1.5 block text-sm font-semibold text-[#111827]">
            Full name
          </label>
          <input
            id={`${idPrefix}-name`}
            type="text"
            required
            placeholder="Your full name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="min-h-[48px] w-full rounded-lg border border-[#DCE3ED] bg-white px-3.5 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9]"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${idPrefix}-email`} className="mb-1.5 block text-sm font-semibold text-[#111827]">
              Email address
            </label>
            <input
              id={`${idPrefix}-email`}
              type="email"
              required
              placeholder="you@example.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="min-h-[48px] w-full rounded-lg border border-[#DCE3ED] bg-white px-3.5 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9]"
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-phone`} className="mb-1.5 block text-sm font-semibold text-[#111827]">
              Phone / WhatsApp <span className="font-normal text-[#5B6472]">(optional)</span>
            </label>
            <input
              id={`${idPrefix}-phone`}
              type="tel"
              placeholder="98XXXXXXXX"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="min-h-[48px] w-full rounded-lg border border-[#DCE3ED] bg-white px-3.5 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9]"
            />
          </div>
        </div>

        <div className="flex flex-1 flex-col">
          <label htmlFor={`${idPrefix}-message`} className="mb-1.5 block text-sm font-semibold text-[#111827]">
            Message
          </label>
          <textarea
            id={`${idPrefix}-message`}
            required
            placeholder={messagePlaceholder}
            rows={4}
            value={form.message}
            onChange={(e) => setForm({ ...form, message: e.target.value })}
            className="min-h-[120px] w-full flex-1 resize-y rounded-lg border border-[#DCE3ED] bg-white p-3.5 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9]"
          />
        </div>

        {status === "error" && (
          <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEE2E2] px-3 py-2 text-xs font-semibold text-[#991B1B]">
            Something went wrong submitting your message. Please try again or reach us on WhatsApp.
          </p>
        )}

        <button
          type="submit"
          disabled={status === "sending"}
          className="inline-flex min-h-[48px] w-full items-center justify-center rounded-lg bg-[#12326B] px-5 text-sm font-bold text-white transition-colors hover:bg-[#0C2350] disabled:opacity-60"
        >
          {status === "sending" ? "Sending…" : submitLabel}
        </button>
      </form>
    </div>
  );
}

function ChatBox({
  userId,
  userName,
  isTutor,
}: {
  userId: string | null;
  userName: string;
  isTutor: boolean;
}) {
  const [supabase] = useState(() => createClient());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!userId) return;
    const fetchMessages = async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("id,user_id,sender_role,content,created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: true });

      if (!error && data) {
        setMessages(data as ChatMessage[]);
      }
      setLoading(false);
    };

    void fetchMessages();

    const subscription = supabase
      .channel(`contact_messages_${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const newMsg = payload.new as ChatMessage;
          if (newMsg.user_id === userId) {
            setMessages((prev) =>
              prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]
            );
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(subscription);
    };
  }, [userId, supabase]);

  useEffect(() => {
    if (messagesEndRef.current?.parentElement) {
      const container = messagesEndRef.current.parentElement;
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    }
  }, [messages]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !userId) return;

    const currentRole = isTutor ? "tutor" : "student";
    const msgData = {
      user_id: userId,
      sender_role: currentRole,
      content: newMessage.trim(),
    };

    setNewMessage("");
    const { error } = await supabase.from("messages").insert([msgData]);
    if (error) {
      console.error("Error sending message:", error);
    }
  };

  return (
    <div
      id="chatbox-section"
      className="flex h-[520px] w-full scroll-mt-24 flex-col overflow-hidden rounded-xl border border-[#DCE3ED] bg-white"
    >
      <div className="border-b border-[#DCE3ED] bg-[#F7F9FC] px-5 py-4">
        <h2 className="flex items-center gap-2 text-lg font-extrabold text-[#12326B]">
          <MessageCircle size={18} aria-hidden="true" />
          Student support center
        </h2>
        <p className="mt-0.5 text-xs text-[#5B6472]">
          Signed in as {userName} · Replies typically within a few hours
        </p>
      </div>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto bg-[#F7F9FC] p-5">
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-[#5B6472]">
            Loading conversation…
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center text-[#5B6472]">
            <SearchX size={32} className="mb-2 opacity-60" aria-hidden="true" />
            <p className="text-sm font-semibold text-[#111827]">Start a support conversation</p>
            <p className="mt-1 text-xs">Ask about admissions, courses, payments, or certificates.</p>
          </div>
        ) : (
          messages.map((msg) => {
            const isAdmin = msg.sender_role === "admin";
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isAdmin ? "items-start" : "items-end"}`}
              >
                <span className="mb-1 px-1 text-[11px] font-semibold text-[#5B6472]">
                  {isAdmin ? "GyanHub Support" : `${isTutor ? "Tutor" : "You"} · ${userName}`}
                </span>
                <div
                  className={`max-w-[82%] rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                    isAdmin
                      ? "border border-[#DCE3ED] bg-white text-[#111827]"
                      : "bg-[#12326B] text-white"
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      <form
        onSubmit={handleSendMessage}
        className="flex items-center gap-2.5 border-t border-[#DCE3ED] bg-white p-3.5"
      >
        <label htmlFor="support-chat-input" className="sr-only">
          Message support
        </label>
        <input
          id="support-chat-input"
          type="text"
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
          placeholder="Type your message..."
          className="min-h-[44px] flex-1 rounded-lg border border-[#DCE3ED] bg-white px-3.5 text-base text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563C9]"
        />
        <button
          type="submit"
          disabled={!newMessage.trim()}
          aria-label="Send message"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#12326B] text-white hover:bg-[#0C2350] disabled:opacity-50"
        >
          <Send size={17} aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}

export default function ContactPage() {
  const [supabase] = useState(() => createClient());
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [userName, setUserName] = useState<string>("User");
  const [isTutor, setIsTutor] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [showConsultation, setShowConsultation] = useState(false);
  const officeStatus = useNepalOpenStatus();

  const OFFICE_ADDRESS = "New Baneshwor (Near Eyeplex Mall), Kathmandu, Nepal";
  const MAP_LAT = 27.6920528;
  const MAP_LNG = 85.3362545;
  const MAP_EMBED_SRC = `https://www.google.com/maps?q=${MAP_LAT},${MAP_LNG}(Gyan+Hub+Pvt.+Ltd)&z=17&output=embed`;
  const DIRECTIONS_URL = "https://maps.app.goo.gl/GXcMpBFLjnPFyij8A";
  const EMAIL = "admin@gyanhub.com.np";
  const PHONE_DISPLAY = "+977 9763695665";
  const PHONE_TEL = "+9779763695665";
  const WHATSAPP_URL = "https://wa.me/9779763695665";

  useEffect(() => {
    const initAuth = async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (data?.user) {
          setIsSignedIn(true);
          setUserId(data.user.id);
          setUserName(
            data.user.user_metadata?.full_name || data.user.email?.split("@")[0] || "User"
          );

          const { data: tutorProfile } = await supabase
            .from("tutors")
            .select("id")
            .eq("user_id", data.user.id)
            .maybeSingle();
          if (tutorProfile) setIsTutor(true);
        }
      } catch (err) {
        console.error("Auth check failed:", err);
      } finally {
        setAuthLoading(false);
      }
    };
    void initAuth();
  }, [supabase]);

  return (
    <div className="min-h-screen bg-[#F7F9FC] text-[#111827]">
      {/* Compact Navy Masthead */}
      <header className="border-b border-[#DCE3ED] bg-[#12326B] text-white">
        <div className="gh-container-public py-10 sm:py-12">
          <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/80">
            <span className="h-2 w-2 rounded-sm bg-[#F26B1D]" aria-hidden="true" />
            Admissions &amp; Student Support
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Contact GyanHub
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/85 sm:text-base">
            Reach our New Baneshwor office or online support team for admissions guidance, course
            schedules, payments, or certificate verification help.
          </p>
        </div>
      </header>

      {/* Primary Contact Details & Form FIRST (Before promotional shortcuts) */}
      <section className="gh-container-public py-8 sm:py-12">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Left Column: Direct Phone, WhatsApp, Email, Office Hours */}
          <div className="space-y-5 lg:col-span-5">
            <div className="rounded-xl border border-[#DCE3ED] bg-white p-6">
              <h2 className="border-b border-[#DCE3ED] pb-3 text-lg font-extrabold text-[#12326B]">
                Direct channels
              </h2>

              <div className="mt-5 space-y-5">
                {/* Phone & WhatsApp */}
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EEF4FD] text-[#12326B]">
                    <Phone size={18} aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold text-[#111827]">Phone &amp; WhatsApp</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <a
                        href={`tel:${PHONE_TEL}`}
                        className="gh-num text-sm font-semibold text-[#12326B] hover:underline"
                      >
                        {PHONE_DISPLAY}
                      </a>
                      <CopyButton value={PHONE_DISPLAY} channelName="phone number" />
                    </div>
                    <a
                      href={WHATSAPP_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#BBF7D0] bg-[#DCFCE7] px-3 text-xs font-semibold text-[#166534] hover:bg-[#BBF7D0]"
                    >
                      <MessageCircle size={14} aria-hidden="true" />
                      Chat on WhatsApp
                    </a>
                  </div>
                </div>

                {/* Email */}
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EEF4FD] text-[#12326B]">
                    <Mail size={18} aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold text-[#111827]">Email</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <a
                        href={`mailto:${EMAIL}`}
                        className="break-all text-sm font-semibold text-[#12326B] hover:underline"
                      >
                        {EMAIL}
                      </a>
                      <CopyButton value={EMAIL} channelName="email address" />
                    </div>
                    <p className="mt-1 text-xs text-[#5B6472]">
                      Replies within 24 hours · English &amp; Nepali
                    </p>
                  </div>
                </div>

                {/* Head Office */}
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EEF4FD] text-[#12326B]">
                    <MapPin size={18} aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#111827]">Kathmandu office</h3>
                    <p className="mt-0.5 text-sm text-[#5B6472]">{OFFICE_ADDRESS}</p>
                    <p className="mt-0.5 text-xs text-[#5B6472]">
                      Walk-in counseling available during office hours
                    </p>
                  </div>
                </div>

                {/* Hours */}
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EEF4FD] text-[#12326B]">
                    <Clock size={18} aria-hidden="true" />
                  </div>
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#111827]">Office hours</h3>
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                          officeStatus.open
                            ? "border border-[#BBF7D0] bg-[#DCFCE7] text-[#166534]"
                            : "border border-[#DCE3ED] bg-[#F7F9FC] text-[#5B6472]"
                        }`}
                      >
                        {officeStatus.label}
                      </span>
                    </div>
                    <dl className="mt-2 divide-y divide-[#EEF4FD] text-xs text-[#5B6472]">
                      <div className="flex justify-between py-1.5">
                        <dt>Sunday – Friday</dt>
                        <dd className="font-semibold text-[#111827]">9:00 AM – 6:00 PM</dd>
                      </div>
                      <div className="flex justify-between py-1.5">
                        <dt>Saturday</dt>
                        <dd className="font-semibold text-[#991B1B]">Closed</dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </div>
            </div>

            <Link
              href="/company/faqs"
              className="flex min-h-[56px] items-center justify-between rounded-xl border border-[#DCE3ED] bg-white px-5 py-3.5 text-sm font-semibold text-[#12326B] hover:border-[#2563C9]"
            >
              <span>Looking for quick answers? Read FAQs</span>
              <ChevronRight size={18} aria-hidden="true" />
            </Link>
          </div>

          {/* Right Column: Contact Form or Signed-in Support Chat */}
          <div className="lg:col-span-7">
            {authLoading ? (
              <div className="flex h-[460px] items-center justify-center rounded-xl border border-[#DCE3ED] bg-white text-sm text-[#5B6472]">
                Loading support options…
              </div>
            ) : isSignedIn ? (
              <ChatBox userId={userId} userName={userName} isTutor={isTutor} />
            ) : (
              <div className="space-y-4">
                <ContactForm idPrefix="main-contact" />
                <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-[#DCE3ED] bg-white p-5 sm:flex-row sm:items-center">
                  <div className="flex items-start gap-3">
                    <Lock size={18} className="mt-0.5 shrink-0 text-[#12326B]" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-bold text-[#111827]">
                        Already enrolled? Use account support chat
                      </p>
                      <p className="mt-0.5 text-xs text-[#5B6472]">
                        Sign in to message our team with your enrollment and payment history linked.
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/login"
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-[#12326B] px-5 text-sm font-semibold text-white hover:bg-[#0C2350]"
                  >
                    Sign in
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Helpful Shortcuts & Consultation Trigger */}
      <section className="border-y border-[#DCE3ED] bg-white py-10">
        <div className="gh-container-public">
          <h2 className="text-lg font-extrabold text-[#111827]">Quick shortcuts</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href="/onlinecourse"
              className="flex items-start gap-3 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-4 hover:border-[#2563C9]"
            >
              <BookOpen size={18} className="mt-0.5 shrink-0 text-[#12326B]" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-[#111827]">Live online classes</p>
                <p className="mt-0.5 text-xs text-[#5B6472]">Upcoming interactive schedules</p>
              </div>
            </Link>
            <Link
              href="/offline-class"
              className="flex items-start gap-3 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-4 hover:border-[#2563C9]"
            >
              <MapPin size={18} className="mt-0.5 shrink-0 text-[#12326B]" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-[#111827]">Physical classes</p>
                <p className="mt-0.5 text-xs text-[#5B6472]">New Baneshwor lab batches</p>
              </div>
            </Link>
            <Link
              href="/recording"
              className="flex items-start gap-3 rounded-xl border border-[#DCE3ED] bg-[#F7F9FC] p-4 hover:border-[#2563C9]"
            >
              <Video size={18} className="mt-0.5 shrink-0 text-[#12326B]" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-[#111827]">Recorded courses</p>
                <p className="mt-0.5 text-xs text-[#5B6472]">Self-paced lifetime library</p>
              </div>
            </Link>
            <button
              type="button"
              onClick={() => setShowConsultation(true)}
              className="flex items-start gap-3 rounded-xl border border-[#12326B] bg-[#EEF4FD] p-4 text-left hover:bg-[#DCEAFE]"
            >
              <GraduationCap size={18} className="mt-0.5 shrink-0 text-[#12326B]" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-[#12326B]">Book a consultation</p>
                <p className="mt-0.5 text-xs text-[#5B6472]">Talk to a training advisor</p>
              </div>
            </button>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: GraduationCap, title: "Admissions guidance", desc: "Choose the right course for your semester or job track." },
              { icon: CreditCard, title: "Payments & receipts", desc: "Help with deposits, activity records, and proof verification." },
              { icon: HelpCircle, title: "Portal & access", desc: "Assistance with Google sign-in, recordings, and links." },
              { icon: Briefcase, title: "Institutional training", desc: "College workshops and firm training partnerships." },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="rounded-xl border border-[#DCE3ED] bg-white p-4">
                <Icon size={18} className="text-[#12326B]" aria-hidden="true" />
                <h3 className="mt-2.5 text-sm font-bold text-[#111827]">{title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#5B6472]">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Visit Our Office Map */}
      <section className="gh-container-public py-12">
        <div className="overflow-hidden rounded-xl border border-[#DCE3ED] bg-white">
          <div className="flex flex-col justify-between gap-4 border-b border-[#DCE3ED] p-6 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-xl font-extrabold text-[#111827]">Visit our Kathmandu office</h2>
              <p className="mt-1 text-sm text-[#5B6472]">
                {OFFICE_ADDRESS}. Walk-in counseling available Sun – Fri, 9 AM – 6 PM.
              </p>
            </div>
            <a
              href={DIRECTIONS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#12326B] px-5 text-sm font-semibold text-white hover:bg-[#0C2350]"
            >
              <Navigation size={15} aria-hidden="true" />
              Get directions
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          </div>

          <div className="relative h-[360px] w-full bg-[#E6ECF5]">
            <iframe
              src={MAP_EMBED_SRC}
              width="100%"
              height="100%"
              style={{ border: 0 }}
              allowFullScreen={false}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              title="GyanHub Head Office in New Baneshwor, Kathmandu"
            />
          </div>
        </div>
      </section>

      {/* Native <dialog> Consultation Modal */}
      <Modal
        open={showConsultation}
        onClose={() => setShowConsultation(false)}
        title="Book a free consultation"
        subtitle="Share your goals and a training advisor will contact you."
        size="sm"
      >
        <ContactForm
          idPrefix="modal-consult"
          title="Consultation details"
          subtitle="We usually reply within 24 hours."
          messagePlaceholder="Which software or engineering track are you considering?"
          submitLabel="Request consultation"
          successTitle="Consultation requested"
          successBody="Thanks! An advisor will reach out shortly to schedule your call."
          tag="[Consultation Request] "
        />
      </Modal>
    </div>
  );
}
