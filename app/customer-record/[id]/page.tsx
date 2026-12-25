"use client";

import { use, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import QRCode from "react-qr-code";
import { ArrowLeft, Download, ExternalLink, Link2, Printer } from "lucide-react";
import {
  describeRecord,
  npr,
  recordDate,
  recordPath,
  type ActivityRecord,
} from "@/lib/activity-record";
import { downloadRecord } from "@/lib/activity-record-pdf";
import "./record.css";

export default function RecordPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const query = useSearchParams();
  const desk = query.get("desk"),
    booking = query.get("booking");
  const staff = desk !== null || booking !== null;
  const reception = staff && query.get("source") === "admissions";
  const endpoint = staff
    ? (reception ? "/api/admissions/invoice?" : "/gh-command/invoice?") +
      new URLSearchParams({ id, desk: desk ?? "", booking: booking ?? "" })
    : "/api/dashboard/order?record=1&id=" + encodeURIComponent(id);
  return (
    <RecordView
      key={endpoint}
      id={id}
      endpoint={endpoint}
      path={recordPath(id, desk, booking, reception)}
      login={reception ? "/priya-mam" : staff ? "/gh-command/login" : null}
    />
  );
}

function RecordView({
  id,
  endpoint,
  path,
  login,
}: {
  id: string;
  endpoint: string;
  path: string;
  login: string | null;
}) {
  const router = useRouter();
  const paper = useRef<HTMLElement>(null);
  const [order, setOrder] = useState<ActivityRecord>();
  const [payLinkUrl, setPayLinkUrl] = useState<string | null>(null);
  const [payLinkState, setPayLinkState] = useState<"idle" | "loading" | "ready" | "unavailable">("idle");
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch(endpoint, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await res.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (res.status === 401)
          return router.replace(
            login ?? "/login?next=" + encodeURIComponent(path),
          );
        if (res.ok && data?.id === id.toLowerCase()) setOrder(data);
        else
          setFailure(
            login
              ? data?.error || "Open this record from the original booking."
              : "Sign in with the booking account or use the original checkout browser.",
          );
      } catch {
        if (!controller.signal.aborted)
          setFailure("Check your connection and try again.");
      }
    }
    void load();
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setOrder(undefined);
        setFailure("");
        void load();
      }
    };
    window.addEventListener("pageshow", restore);
    return () => {
      controller.abort();
      window.removeEventListener("pageshow", restore);
    };
  }, [endpoint, id, login, path, router]);

  // Pre-resolve the exact signed shareable payment link whenever this record has an active payable balance
  useEffect(() => {
    if (!order) return;
    const isPayable =
      order.remaining_amount > 0 &&
      !(order.pending_amount > 0) &&
      (login ? true : order.paymentAction === "remaining");
    if (!isPayable) {
      setPayLinkUrl(null);
      setPayLinkState("unavailable");
      return;
    }
    let cancelled = false;
    setPayLinkState("loading");
    fetch("/api/pay-remaining/link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: order.id }),
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (ok && typeof data?.url === "string" && data.url) {
          setPayLinkUrl(data.url);
          setPayLinkState("ready");
        } else {
          setPayLinkUrl(null);
          setPayLinkState("unavailable");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPayLinkUrl(null);
          setPayLinkState("unavailable");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [order, login]);

  if (!order)
    return (
      <div className="ar-message">
        {failure ? (
          <div role="alert">
            <h1>Activity Record unavailable</h1>
            <p>{failure}</p>
            {!login && <a className="block underline" href={"/login?next=" + encodeURIComponent(path)}>Sign in with the booking account</a>}
            <button onClick={() => router.back()}>Go back</button>
          </div>
        ) : (
          <p role="status">Loading Activity Record…</p>
        )}
      </div>
    );

  const record = describeRecord(order);
  const url = new URL(path, window.location.origin).href;
  async function save() {
    if (!paper.current || busy) return;
    setBusy(true);
    setNotice("");
    try {
      await downloadRecord(paper.current, record.number);
    } catch {
      setNotice(
        "Download failed. Use Print Activity Record and select Save as PDF.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNotice(
        "Link copied. Access requires the original account or authorized session.",
      );
    } catch {
      setNotice("Copy the link from your browser’s address bar.");
    }
  }
  async function copyPayLink() {
    if (!order) return;
    try {
      let targetUrl = payLinkUrl;
      if (!targetUrl) {
        const res = await fetch("/api/pay-remaining/link", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderId: order.id }),
        });
        const data = await res.json();
        if (!res.ok || !data.url) throw new Error(data.error || "Unable to create payment link.");
        targetUrl = data.url;
        setPayLinkUrl(targetUrl);
        setPayLinkState("ready");
      }
      await navigator.clipboard.writeText(targetUrl!);
      setNotice("Shareable payment link copied! Anyone with this link can pay the remaining balance without logging in.");
    } catch {
      setNotice("Unable to copy shareable payment link right now.");
    }
  }
  return (
    <div className="ar">
      <nav aria-label="Activity Record actions">
        <button onClick={() => router.back()}>
          <ArrowLeft />
          Back
        </button>
        <button onClick={copy}>
          <Link2 />
          Copy link
        </button>
        <button onClick={() => window.print()}>
          <Printer />
          Print Activity Record
        </button>
        <button disabled={busy} onClick={save}>
          <Download />
          {busy ? "Preparing PDF…" : "Download Activity Record"}
        </button>
      </nav>
      {!login && order.pending_amount > 0 ? (
        <p role="status">Payment under review. Please do not pay again.</p>
      ) : !login && order.paymentAction === "remaining" ? (
        <div className="ar-payment">
          <span>Outstanding balance <strong>{npr(order.remaining_amount)}</strong></span>
          <div className="ar-payment-actions">
            <button type="button" onClick={copyPayLink}>
              <Link2 size={15} /> Copy Pay Link
            </button>
            {payLinkUrl ? (
              <a
                href={payLinkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ar-go-pay"
              >
                <ExternalLink size={15} /> Go to Pay
              </a>
            ) : (
              <a
                href={"/order?order_id=" + encodeURIComponent(order.id) + "&payment_mode=remaining"}
                target="_blank"
                rel="noopener noreferrer"
                className="ar-go-pay"
              >
                <ExternalLink size={15} /> Go to Pay
              </a>
            )}
          </div>
        </div>
      ) : login && order.remaining_amount > 0 && !(order.pending_amount > 0) ? (
        <div className="ar-payment">
          <span>Outstanding balance <strong>{npr(order.remaining_amount)}</strong></span>
          <div className="ar-payment-actions">
            <button type="button" onClick={copyPayLink}>
              <Link2 size={15} /> Copy Pay Link
            </button>
            {payLinkUrl ? (
              <a
                href={payLinkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ar-go-pay"
              >
                <ExternalLink size={15} /> Go to Pay
              </a>
            ) : (
              <button
                type="button"
                disabled
                title={
                  payLinkState === "loading"
                    ? "Preparing payment link…"
                    : "No valid payment link is available for this record."
                }
                className="ar-go-pay-disabled"
              >
                <ExternalLink size={15} /> {payLinkState === "loading" ? "Preparing link…" : "Go to Pay"}
              </button>
            )}
          </div>
        </div>
      ) : !login && order.paymentAction === "contact" ? (
        <p role="status">Please contact GyanHub Administration to correct your booking details before paying.</p>
      ) : null}
      {notice && <p role="status">{notice}</p>}
      <article className="ar-paper" ref={paper}>
        <header>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img width="84" height="84" alt="GyanHub" src="/logo.png" />
          <div>
            <strong>Gyan Hub Pvt. Ltd.</strong>
            <br />
            New Baneshwor, Kathmandu
            <br />
            www.gyanhub.com.np · +977-9763695665
            <br />
            admin@gyanhub.com.np
          </div>
          <figure>
            <QRCode value={url} size={84} level="M" />
            <figcaption>Secure access</figcaption>
          </figure>
        </header>
        <div className="ar-title">
          <h1>GYANHUB — CUSTOMER ACTIVITY RECORD</h1>
          <p>Record of Services and Payment Status</p>
        </div>
        <div className="ar-meta">
          <div>
            Activity Record No.<b>{record.number}</b>
          </div>
          <div>
            Record Issued On<b>{recordDate(order.created_at)}</b>
          </div>
        </div>
        <div className="ar-columns">
          <section>
            <h2>Customer Information</h2>
            <strong>{order.full_name || "Name unavailable"}</strong>
            {order.email?.trim() && <p>{order.email}</p>}
            <p>{order.whatsapp_number}</p>
          </section>
          <section>
            <h2>Service Details</h2>
            <strong>{order.order_name}</strong>
            <p>
              {record.category}
              {record.mode && " · " + record.mode}
            </p>
            {order.service?.batch != null && <p>Batch {order.service.batch}</p>}
            <p>
              {order.service?.created ? "Registration" : "Order"} ·{" "}
              {recordDate(order.service?.created || order.created_at)}
            </p>
          </section>
        </div>
        <div className="ar-status">
          <div>
            Payment Status <b data-state={record.payment}>{record.payment}</b>
          </div>
          <div>
            Service Status <b data-state={record.status}>{record.status}</b>
          </div>
        </div>
        <section className="ar-summary">
          <h2>Financial Summary</h2>
          <p>
            Agreed Service Amount <b>{npr(order.locked_price)}</b>
          </p>
          <p>
            Amount Received <b>{npr(order.paid_amount)}</b>
          </p>
          <p className="ar-balance">
            Outstanding Amount <b>{npr(order.remaining_amount)}</b>
          </p>
          {order.pending_amount > 0 && (
            <p className="ar-pending">
              Payment Under Verification <b>{npr(order.pending_amount)}</b>
            </p>
          )}
        </section>
        {record.history.length > 0 && (
          <section className="ar-history">
            <h2>Activity History</h2>
            {record.history.map((event) => (
              <p key={event.label}>
                <time>{recordDate(event.date)}</time>
                {event.label}
              </p>
            ))}
          </section>
        )}
        <footer>
          <p>
            This is an informational record of customer activities and payment
            status with GyanHub. It is not a tax invoice or accounting document.
          </p>
          <p>
            For an official VAT bill or tax invoice, please contact{" "}
            <a href="mailto:admin@gyanhub.com.np">GyanHub Administration</a>.
          </p>
        </footer>
      </article>
    </div>
  );
}
