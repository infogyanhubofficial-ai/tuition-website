export interface ActivityRecord {
  id: string;
  bill_no?: number;
  order_name: string;
  order_type: string;
  full_name: string;
  whatsapp_number: string;
  email?: string | null;
  created_at: string;
  locked_price: number;
  paid_amount: number;
  pending_amount: number;
  remaining_amount: number;
  paymentAction?: "remaining" | "contact";
  service?: {
    confirmed?: boolean | null;
    cancelled?: boolean;
    batch?: string | number;
    created?: string;
  } | null;
}

export function recordPath(
  id: string,
  desk?: string | null,
  booking?: string | null,
  admissions = false,
) {
  const search = new URLSearchParams();
  if (desk != null || booking != null) {
    search.set("desk", desk ?? "");
    search.set("booking", booking ?? "");
    if (admissions) search.set("source", "admissions");
  }
  return (
    "/customer-record/" +
    encodeURIComponent(id) +
    (search.size ? "?" + search : "")
  );
}

export function recordDate(value: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Unavailable";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kathmandu",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function npr(amount: number) {
  return (
    "NPR " +
    new Intl.NumberFormat("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount)
  );
}

export function describeRecord(order: ActivityRecord) {
  const { service, order_type: type } = order;
  const online = ["Online Course", "enrollment"].includes(type);
  const physical = type === "Physical Class";
  const recorded = /^(recording|recorded course)$/i.test(type);
  const bundle =
    /package/i.test(type) || (recorded && / bundle$/i.test(order.order_name));
  const history = order.created_at
    ? [{ date: order.created_at, label: "Order created" }]
    : [];
  if (service?.created)
    history.push({
      date: service.created,
      label: physical
        ? "Physical registration recorded"
        : "Enrollment recorded",
    });
  history.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  return {
    number: "GH-AR-" + (order.bill_no ?? order.id),
    category: online
      ? "Course"
      : physical
        ? "Physical class"
        : bundle
          ? "Course package"
          : recorded
            ? "Recorded course"
            : type,
    mode: online
      ? "Online"
      : physical
        ? "In person"
        : recorded
          ? "Self-paced"
          : null,
    status: service?.cancelled
      ? "Cancelled"
      : service?.confirmed === true
        ? "Confirmed"
        : service?.confirmed === false
          ? "Pending"
          : "Unavailable",
    payment:
      order.locked_price === 0
        ? "No fee"
        : order.remaining_amount === 0
          ? "Fully Paid"
          : order.paid_amount > 0
            ? "Partially Paid"
            : "Unpaid",
    history,
  };
}
