import NepaliDatePkg from "nepali-date-converter";
const NepaliDate: typeof NepaliDatePkg =
  (NepaliDatePkg as unknown as { default?: typeof NepaliDatePkg })?.default ?? NepaliDatePkg;

export const BS_MONTH_NAMES = [
  "Baisakh",
  "Jestha",
  "Ashadh",
  "Shrawan",
  "Bhadra",
  "Ashoj",
  "Kartik",
  "Mangsir",
  "Poush",
  "Magh",
  "Falgun",
  "Chaitra",
] as const;

export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export interface BsYearMonth {
  year: number;
  month: number; // 0 = Baisakh .. 11 = Chaitra
}

export interface BsCalendarDayCell {
  bsYear: number;
  bsMonth: number;
  bsDay: number;
  adYmd: string;
  weekday: number; // 0 = Sun .. 6 = Sat
  isToday: boolean;
}

export interface CalendarTransactionLike {
  id: string;
  transaction_date: string;
  category: string;
  accounting_status: string;
  amount: number;
  is_accounting: boolean;
}

export interface DayTransactionBucket<T extends CalendarTransactionLike = CalendarTransactionLike> {
  adYmd: string;
  bsDay: number;
  incomeTotal: number; // includes INCOME + OWNER_INVESTMENT (green #1E8F6F)
  expenseTotal: number; // red #B23B3B
  withdrawalTotal: number; // blue #2563EB
  untracedTotal: number; // orange #F37021
  hasDue: boolean;
  items: T[];
}

export function getKathmanduTodayAdYmd(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kathmandu",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function adYmdToBs(adYmd: string): { year: number; month: number; day: number } {
  const [y, m, d] = adYmd.slice(0, 10).split("-").map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  const nd = new NepaliDate(dt);
  return { year: nd.getYear(), month: nd.getMonth(), day: nd.getDate() };
}

export function bsToAdYmd(bsYear: number, bsMonth0: number, bsDay: number): string {
  const nd = new NepaliDate(bsYear, bsMonth0, bsDay);
  const js = nd.toJsDate();
  const y = js.getFullYear();
  const m = String(js.getMonth() + 1).padStart(2, "0");
  const d = String(js.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getBsMonthLength(bsYear: number, bsMonth0: number): number {
  for (let day = 32; day >= 28; day--) {
    try {
      const nd = new NepaliDate(bsYear, bsMonth0, day);
      if (nd.getYear() === bsYear && nd.getMonth() === bsMonth0 && nd.getDate() === day) {
        return day;
      }
    } catch {
      // try smaller day
    }
  }
  return 30;
}

export function shiftBsMonth(ym: BsYearMonth, deltaMonths: number): BsYearMonth {
  const total = ym.year * 12 + ym.month + deltaMonths;
  const year = Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  return { year, month };
}

export function formatBsMonthTitle(ym: BsYearMonth): string {
  return `${BS_MONTH_NAMES[ym.month] || "Baisakh"} ${ym.year}`;
}

export function buildBsMonthGrid(
  ym: BsYearMonth,
  todayAdYmd: string = getKathmanduTodayAdYmd()
): {
  leadingEmpty: number;
  days: BsCalendarDayCell[];
  monthLength: number;
} {
  const monthLength = getBsMonthLength(ym.year, ym.month);
  const firstAd = bsToAdYmd(ym.year, ym.month, 1);
  const [fy, fm, fd] = firstAd.split("-").map(Number);
  const leadingEmpty = new Date(fy, fm - 1, fd).getDay();

  const days: BsCalendarDayCell[] = [];
  for (let bsDay = 1; bsDay <= monthLength; bsDay++) {
    const adYmd = bsToAdYmd(ym.year, ym.month, bsDay);
    const [ay, am, ad] = adYmd.split("-").map(Number);
    const weekday = new Date(ay, am - 1, ad).getDay();
    days.push({
      bsYear: ym.year,
      bsMonth: ym.month,
      bsDay,
      adYmd,
      weekday,
      isToday: adYmd === todayAdYmd,
    });
  }

  return { leadingEmpty, days, monthLength };
}

/**
 * Classifies a transaction into the exact color group used in the /gh-command list:
 * - untraced (!is_accounting) -> orange #F37021
 * - OWNER_WITHDRAWAL -> blue #2563EB
 * - COURSE_INCOME / OTHER_INCOME / OWNER_INVESTMENT -> green #1E8F6F
 * - all other accounting categories (expenses) -> red #B23B3B
 */
export function classifyCalendarColorGroup(
  tx: Pick<CalendarTransactionLike, "category" | "is_accounting">
): "income" | "expense" | "withdrawal" | "untraced" {
  if (!tx.is_accounting) return "untraced";
  if (tx.category === "OWNER_WITHDRAWAL") return "withdrawal";
  if (
    tx.category === "COURSE_INCOME" ||
    tx.category === "OTHER_INCOME" ||
    tx.category === "OWNER_INVESTMENT"
  ) {
    return "income";
  }
  return "expense";
}

export function groupTransactionsByBsMonth<T extends CalendarTransactionLike>(
  transactions: readonly T[],
  ym: BsYearMonth
): Map<number, DayTransactionBucket<T>> {
  const map = new Map<number, DayTransactionBucket<T>>();
  for (const tx of transactions) {
    if (!tx.transaction_date) continue;
    // Exclude untraced (!is_accounting) and outstanding (DUE) entries from Calendar View
    if (!tx.is_accounting || tx.accounting_status === "OUTSTANDING") continue;
    const bs = adYmdToBs(tx.transaction_date);
    if (bs.year !== ym.year || bs.month !== ym.month) continue;
    let bucket = map.get(bs.day);
    if (!bucket) {
      bucket = {
        adYmd: tx.transaction_date.slice(0, 10),
        bsDay: bs.day,
        incomeTotal: 0,
        expenseTotal: 0,
        withdrawalTotal: 0,
        untracedTotal: 0,
        hasDue: false,
        items: [],
      };
      map.set(bs.day, bucket);
    }
    const amt = Number(tx.amount) || 0;
    const group = classifyCalendarColorGroup(tx);
    if (group === "withdrawal") bucket.withdrawalTotal += amt;
    else if (group === "income") bucket.incomeTotal += amt;
    else if (group === "expense") bucket.expenseTotal += amt;
    bucket.items.push(tx);
  }
  return map;
}
