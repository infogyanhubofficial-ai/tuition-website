export const statuses = {
  new: "New", old: "Old", contacted: "Contacted", follow_up: "Follow Up",
  interested: "Interested", not_interested: "Not Interested", enrolled: "Enrolled",
};
export const periods = {
  today: "Today", "7": "Last 7 days", "15": "Last 15 days",
  "20": "Last 20 days", "30": "Last 30 days", all: "All Time", custom: "Custom dates",
};

export function createdWindow(period: string, start = "", end = "", now = Date.now()) {
  const day = 86_400_000;
  const offset = 345 * 60_000;
  const today = Math.floor((now + offset) / day) * day - offset;
  if (!Object.hasOwn(periods, period)) throw Error("Invalid period");
  if (period === "all") return null;
  function midnight(date: string) {
    const ms = Date.parse(date + "T00:00:00Z");
    if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== date) throw Error("Invalid date");
    return ms - offset;
  }
  const from = period === "custom" ? midnight(start) : today - (period === "today" ? 0 : Number(period) - 1) * day;
  const until = (period === "custom" ? midnight(end) : today) + day;
  if (from >= until) throw Error("Invalid date range");
  return { from: new Date(from).toISOString(), until: new Date(until).toISOString() };
}

export function normalizePhone(input: string) {
  const text = input.trim().replace(/[०-९]/g, n => String(n.charCodeAt(0) - 2406));
  if (!/^\+?[\d()\s.-]+$/.test(text)) return "";
  let n = text.replace(/[()\s.-]/g, "");
  if (/^(?:\+977|00977)/.test(n)) n = n.replace(/^(?:\+977|00977)/, "");
  else if (n.startsWith("977") && n.length > 10) n = n.slice(3);
  // Keep domestic landline trunk zeros. Never pad or truncate partial numbers.
  return /^(?:9[678]\d{8}|0[1-9]\d{7})$/.test(n) ? n : "";
}

export function pastedValues(text: string) {
  return text.split(/[\r\n,;\t]+/).flatMap(part => {
    const value = part.trim();
    if (!value) return [];
    if (normalizePhone(value)) return [value];
    const tokens = value.split(/\s+/);
    return tokens.some(normalizePhone) ? tokens : [value];
  });
}

export const results = {
  ready: "Ready", added: "Successfully added", refresh: "Will refresh to New",
  refreshed: "Refreshed to New", recent: "Skipped — recently added within 15 days.",
  protected: "Archived or protected",
  duplicate: "Duplicate within input", invalid: "Invalid number", failed: "Failed to add",
};
export type PhoneRow = { phone: string; status: keyof typeof results; reason: string };

export function classify(values: string[]): PhoneRow[] {
  const seen = new Set<string>();
  return values.map(raw => {
    const phone = normalizePhone(raw);
    if (!phone) return { phone: raw, status: "invalid", reason: "Check the digits and Nepal prefix" };
    if (seen.has(phone)) return { phone, status: "duplicate", reason: "Already listed above" };
    seen.add(phone);
    return { phone, status: "ready", reason: "" };
  });
}

export function csvLine(fields: string[]) {
  return fields.map(value => {
    const safe = /^(?:[\r\n\t]|\s*[=+\-@＝＋－＠])/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(",") + "\r\n";
}
