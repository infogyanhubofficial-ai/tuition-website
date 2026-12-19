export const titles = {
  "04": "Daily cash low points",
  "07": "Tutor cost as a share of fees",
  "08": "Overhead pressure",
  "11": "Revenue concentration by course",
  "12": "Reference batch comparisons and missing costs",
  "13": "Advertising return after tutor costs",
  "15": "VAT bill collection aging",
  "16": "Monthly VAT register and review flags",
};
export type ReportId = keyof typeof titles;
export type Entry = {
  transaction_date: string;
  category: string;
  accounting_status: string;
  syllabus_id: number | null;
  batch_name: string | null;
  sub_type: string | null;
  amount: number;
  is_accounting: boolean;
};
export type Sale = {
  date: string;
  bill_no: string;
  payment_status: string;
  verified_paid_amount: number;
  unverified_payment_amount: number;
  taxable_amount: number;
  grand_total: number;
  vat_paid: boolean;
};
export type Purchase = {
  date: string;
  vat_amount: number;
  total_amount: number;
  vat_paid: boolean;
};
export type Filters = {
  from: string;
  until: string;
  course: string;
  reference: string;
  focus: string;
  subtype: string;
};
export const emptyFilters: Filters = {
  from: "",
  until: "",
  course: "",
  reference: "",
  focus: "",
  subtype: "",
};
export const aging = ["0–30", "31–60", "61–90", "91+"];
export const overhead = ["RENT", "SALARY", "OFFICE_EXPENSE", "MISCELLANEOUS"];
export const focusOptions = {
  "04": ["Operating only", "Owners only"],
  "07": ["CURRENT", "OUTSTANDING", "PREPAID"],
  "08": overhead,
  "11": [],
  "12": ["Missing tutor", "Missing marketing"],
  "13": ["Below break-even", "No allocation", "Incomplete costs"],
  "15": ["Awaiting review", "No proof pending"],
  "16": ["VAT marked paid", "VAT unmarked"],
};
export type View = {
  metrics: Record<string, string>;
  columns: string[];
  rows: string[][];
  note: string;
  plot: string;
  series: [string, number][];
  detail?: string[][];
};

// Compute money in paisa. Ratios are computed from sums before rounding.
const cents = (n: number) => Math.round(Number(n ?? 0) * 100);
const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const money = (n: number) => format.format(n / 100);
const ratio = (n: number, d: number, pct = true) =>
  d > 0 ? ((n / d) * (pct ? 100 : 1)).toFixed(2) + (pct ? "%" : "x") : "—";
const sum = <T>(list: T[], fn: (x: T) => number) =>
  list.reduce((n, x) => n + fn(x), 0);
function groups<T>(list: T[], key: (x: T) => string) {
  const map = new Map<string, T[]>();
  for (const item of list) {
    const k = key(item);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(item);
  }
  return [...map];
}
const income = ["COURSE_INCOME", "OTHER_INCOME"];
const isOpen = (r: Entry) => r.accounting_status === "OUTSTANDING";
const amt = (r: Entry) => cents(r.amount);
const asc = (a: Entry, b: Entry) =>
  a.transaction_date.localeCompare(b.transaction_date);
const drill = (items: Entry[]) =>
  items.map((r) => [
    r.transaction_date,
    r.category,
    r.batch_name || "—",
    r.sub_type || "—",
    r.accounting_status,
    money(amt(r)),
  ]);

export function report(
  id: ReportId,
  ledger: Entry[],
  courses: { id: number; name: string }[],
  f: Filters,
  today: string,
  month: (day: string) => string,
  sales: Sale[] = [],
  purchases: Purchase[] = [],
): View {
  const inside = (day: string) =>
    (!f.from || day >= f.from) && (!f.until || day <= f.until);
  const course = (n: number | null) =>
    courses.find((c) => c.id === n)?.name ??
    (n == null ? "Unassigned" : "Course #" + n);
  const book = ledger.filter((r) => r.is_accounting);
  const selected = (r: Entry) => !f.subtype || f.subtype === r.sub_type;
  if (id === "04") {
    const cash = book
      .filter(
        (r) =>
          r.accounting_status === "CURRENT" &&
          (!f.focus ||
            r.category.startsWith("OWNER_") === (f.focus === "Owners only")),
      )
      .sort(asc);
    const inflow = (r: Entry) =>
      income.includes(r.category) || r.category === "OWNER_INVESTMENT";
    let balance = 0,
      low = Infinity,
      below = 0,
      lowDay = "",
      opening = 0;
    const rows: string[][] = [],
      series: View["series"] = [];
    for (const [day, items] of groups(cash, (r) => r.transaction_date)) {
      const received = sum(items.filter(inflow), amt),
        spent = sum(items, amt) - received;
      balance += received - spent;
      if (day < f.from) opening = balance;
      if (!inside(day)) continue;
      if (balance < low) {
        low = balance;
        lowDay = day;
      }
      if (balance < 0) below++;
      rows.push([
        day,
        money(received),
        money(spent),
        money(received - spent),
        money(balance),
      ]);
      series.push([day, balance / 100]);
    }
    return {
      metrics: {
        Opening: money(opening),
        ["Low · " + (lowDay || "—")]: lowDay ? money(low) : "—",
        "Dates below zero": String(below),
        Closing: money(
          series.length ? series[series.length - 1][1] * 100 : opening,
        ),
      },
      columns: ["Date", "In", "Out", "Net", "Closing"],
      rows,
      plot: "Closing balance · NPR",
      series,
      note: "Reconstructed from zero using CURRENT book entries and prior days. Only transaction dates appear. Actual bank balances may differ.",
    };
  }
  if (id === "08") {
    const settled = book.filter((r) => !isOpen(r)).sort(asc);
    const costs = (r: Entry) =>
      overhead.includes(r.category) &&
      (!f.focus || r.category === f.focus) &&
      selected(r);
    const total = (items: Entry[]) => sum(items.filter(costs), amt);
    const revenue = (items: Entry[]) =>
      sum(
        items.filter((r) => income.includes(r.category)),
        amt,
      );
    const months = new Map(groups(settled, (r) => month(r.transaction_date)));
    const current = settled.filter((r) => inside(r.transaction_date));
    const series: View["series"] = [];
    const rows = groups(current, (r) => month(r.transaction_date)).map(
      ([label, items]) => {
        const day = new Date(items[0].transaction_date + "T12:00:00Z");
        do {
          day.setUTCDate(day.getUTCDate() - 1);
        } while (
          month(day.toISOString().slice(0, 10)) === label &&
          day.getUTCFullYear() > 1900
        );
        const prev = months.get(month(day.toISOString().slice(0, 10)));
        const cols = overhead.map((k) =>
          total(items.filter((r) => r.category === k)),
        );
        series.push([label, total(items) / 100]);
        return [
          label,
          ...cols.map(money),
          money(total(items)),
          money(revenue(items)),
          ratio(total(items), revenue(items)),
          prev ? money(total(items) - total(prev)) : "—",
          ...overhead.map((k, i) =>
            prev
              ? money(cols[i] - total(prev.filter((r) => r.category === k)))
              : "—",
          ),
        ];
      },
    );
    const fixed = total(
      current.filter((r) => ["RENT", "SALARY"].includes(r.category)),
    );
    return {
      metrics: {
        "Rent + salary": money(fixed),
        "Office + misc.": money(total(current) - fixed),
        Overhead: money(total(current)),
        "Share of income": ratio(total(current), revenue(current)),
      },
      plot: "Monthly overhead · NPR",
      series,
      columns: [
        "BS month",
        "Rent",
        "Salary",
        "Office",
        "Misc.",
        "Total",
        "Income",
        "Share",
        "Change",
        "Δ Rent",
        "Δ Salary",
        "Δ Office",
        "Δ Misc.",
      ],
      rows,
      detail: drill(current.filter(costs)),
      note: "Book income and costs exclude OUTSTANDING. Changes compare selected dates in each month with the previous full BS month. Filters narrow costs only.",
    };
  }
  if (id === "15") {
    const open = sales
      .filter((s) => inside(s.date) && s.payment_status === "unpaid")
      .map((s) => ({
        ...s,
        age: Math.max(
          0,
          Math.round((Date.parse(today) - Date.parse(s.date)) / 86400000),
        ),
        due: Math.max(0, cents(s.grand_total) - cents(s.verified_paid_amount)),
        proof: cents(s.unverified_payment_amount),
      }))
      .filter(
        (s) =>
          (!f.focus || s.proof > 0 === (f.focus === "Awaiting review")) &&
          (!f.subtype ||
            aging[Math.min(3, Math.max(0, Math.ceil(s.age / 30) - 1))] ===
              f.subtype),
      )
      .sort((a, b) => b.age - a.age);
    const series: View["series"] = aging.map((label, i) => [
      label,
      sum(
        open.filter(
          (s) =>
            s.age > (i ? i * 30 : -1) && (i === 3 || s.age <= (i + 1) * 30),
        ),
        (s) => s.due,
      ) / 100,
    ]);
    return {
      metrics: {
        "Open bills": String(open.length),
        Balance: money(sum(open, (s) => s.due)),
        Unverified: money(sum(open, (s) => s.proof)),
        "91+ days": money(series[3][1] * 100),
      },
      series,
      plot: "Balance by age in days · NPR",
      columns: [
        "Bill",
        "Date",
        "Days",
        "Gross",
        "Verified",
        "Unverified",
        "Balance",
      ],
      rows: open.map((s) => [
        String(s.bill_no),
        s.date,
        String(s.age),
        money(cents(s.grand_total)),
        money(cents(s.verified_paid_amount)),
        money(s.proof),
        money(s.due),
      ]),
      note:
        "Age at " +
        today +
        " from bill date. Unverified amounts do not reduce the outstanding gross bill. Cancelled bills are excluded. This is separate from manual receivables.",
    };
  }
  if (id === "16") {
    const bills = [
      ...sales.map((s) => ({
        ...s,
        buy: false,
        tax: Math.max(0, cents(s.grand_total) - cents(s.taxable_amount)),
        gross: cents(s.grand_total),
      })),
      ...purchases.map((p) => ({
        ...p,
        buy: true,
        tax: cents(p.vat_amount),
        gross: cents(p.total_amount),
      })),
    ]
      .filter(
        (b) =>
          inside(b.date) &&
          (!f.focus || Boolean(b.vat_paid) === (f.focus === "VAT marked paid")),
      )
      .sort((a, b) => a.date.localeCompare(b.date));
    const tax = (list: typeof bills, buy: boolean) =>
      sum(
        list.filter((b) => b.buy === buy),
        (b) => b.tax,
      );
    const due = (list: typeof bills) => tax(list, false) - tax(list, true);
    const series: View["series"] = [];
    const rows = groups(bills, (b) => month(b.date)).map(([label, list]) => {
      series.push([label, due(list) / 100]);
      const amounts = [false, true].flatMap((buy) => {
        const subset = list.filter((b) => b.buy === buy);
        return [
          String(subset.length),
          money(sum(subset, (b) => b.gross)),
          money(tax(subset, buy)),
          money(
            tax(
              subset.filter((b) => b.vat_paid),
              buy,
            ),
          ),
          money(
            tax(
              subset.filter((b) => !b.vat_paid),
              buy,
            ),
          ),
        ];
      });
      return [
        label,
        ...amounts,
        money(due(list)),
        list.some((b) => b.buy) ? "Review flags" : "No purchases in view",
      ];
    });
    return {
      metrics: {
        "Sales VAT": money(tax(bills, false)),
        "Purchase VAT": money(tax(bills, true)),
        Difference: money(due(bills)),
        "Unmarked bills": String(bills.filter((b) => !b.vat_paid).length),
      },
      rows,
      series,
      plot: "VAT difference · NPR",
      columns: [
        "BS month",
        "Sales",
        "Gross",
        "Sales VAT",
        "Marked",
        "Unmarked",
        "Purchases",
        "Recorded",
        "Input VAT",
        "Marked",
        "Unmarked",
        "Difference",
        "Coverage",
      ],
      note:
        (purchases.some((p) => inside(p.date))
          ? ""
          : "No purchase records for these dates. ") +
        "Review only. VAT flags do not establish filing or credit eligibility. Cancelled sales excluded. Missing records can overstate the difference.",
    };
  }
  const manual = ledger.filter(
    (r) =>
      inside(r.transaction_date) &&
      (!f.reference || r.batch_name === f.reference) &&
      (!f.course || String(r.syllabus_id) === f.course),
  );
  if (id === "11") {
    const fees = manual.filter(
      (r) =>
        r.category === "COURSE_INCOME" &&
        r.is_accounting &&
        !isOpen(r) &&
        selected(r),
    );
    const ranked = groups(fees, (r) => String(r.syllabus_id))
      .map(([, items]) => ({
        name: course(items[0].syllabus_id),
        amount: sum(items, amt),
        assigned: items[0].syllabus_id !== null,
      }))
      .sort(
        (a, b) =>
          Number(b.assigned) - Number(a.assigned) || b.amount - a.amount,
      );
    const total = sum(fees, amt);
    const top = ranked.filter((r) => r.assigned).slice(0, 3);
    let cumulative = 0;
    return {
      metrics: {
        "Course income": money(total),
        "Leading share": ratio(top[0]?.amount ?? 0, total),
        "Top three": ratio(
          sum(top, (r) => r.amount),
          total,
        ),
        Unassigned: money(
          sum(
            ranked.filter((r) => !r.assigned),
            (r) => r.amount,
          ),
        ),
      },
      rows: ranked.map((r) => [
        r.name,
        money(r.amount),
        ratio(r.amount, total),
        ratio((cumulative += r.amount), total),
      ]),
      columns: ["Course", "Fees", "Share", "Cumulative"],
      series: ranked.map((r) => [r.name, r.amount / 100]),
      plot: "Course income · NPR",
      note: "Non-outstanding course income only. Unassigned entries remain in the denominator. Manual references and teaching modes narrow the entire comparison.",
    };
  }
  const refs = groups(
    manual.filter((r) =>
      r.is_accounting
        ? (r.category === "COURSE_INCOME" && !isOpen(r)) ||
          r.category === "TUTOR_PAYMENT"
        : r.category === "MARKETING" && !isOpen(r),
    ),
    (r) => JSON.stringify([r.syllabus_id, r.batch_name]),
  );
  const results = refs
    .map(([, items]) => {
      const tutors = items.filter((r) => r.category === "TUTOR_PAYMENT");
      const marketing = items.filter((r) => r.category === "MARKETING");
      const fees = sum(
        items.filter((r) => r.category === "COURSE_INCOME"),
        amt,
      );
      const cost = sum(tutors, amt),
        spend = sum(marketing, amt);
      const name = course(items[0].syllabus_id),
        batch = items[0].batch_name ?? "Unassigned";
      const flags = [
        !tutors.length && "Missing tutor",
        !marketing.length && "Missing marketing",
        (!items[0].syllabus_id || !items[0].batch_name) && "Check reference",
      ]
        .filter(Boolean)
        .join(", ");
      return {
        name,
        batch,
        items,
        tutors,
        marketing,
        fees,
        cost,
        spend,
        net: fees - cost - spend,
        flags,
        open: sum(tutors.filter(isOpen), amt),
      };
    })
    .filter(
      (r) =>
        !f.focus ||
        (id === "07"
          ? r.tutors.some((t) => t.accounting_status === f.focus)
          : f.focus === "Below break-even"
            ? r.net < 0
            : f.focus === "No allocation"
              ? !r.spend
              : f.focus === "Incomplete costs"
                ? r.flags
                : r.flags.includes(f.focus)),
    );
  const fees = sum(results, (r) => r.fees),
    cost = sum(results, (r) => r.cost),
    spend = sum(results, (r) => r.spend);
  const base =
    "Exact manual references. Missing costs make contribution provisional. Reused labels can combine years.";
  if (id === "07") {
    const ordered = results.sort(
      (a, b) =>
        (b.fees ? b.cost / b.fees : -1) - (a.fees ? a.cost / a.fees : -1),
    );
    return {
      metrics: {
        Fees: money(fees),
        "Tutor cost": money(cost),
        "Cost / fees": ratio(cost, fees),
        "Unpaid share": ratio(
          sum(results, (r) => r.open),
          cost,
        ),
      },
      columns: [
        "Course",
        "Reference",
        "Fees",
        "Current",
        "Outstanding",
        "Prepaid",
        "Cost",
        "Cost / fees",
        "Unpaid",
      ],
      rows: ordered.map((r) => [
        r.name,
        r.batch,
        money(r.fees),
        ...["CURRENT", "OUTSTANDING", "PREPAID"].map((k) =>
          money(
            sum(
              r.tutors.filter((t) => t.accounting_status === k),
              amt,
            ),
          ),
        ),
        money(r.cost),
        ratio(r.cost, r.fees),
        ratio(r.open, r.cost),
      ]),
      plot: "Tutor cost / fees · %",
      series: ordered
        .filter((r) => r.fees > 0)
        .map((r) => [r.name + " · " + r.batch, (100 * r.cost) / r.fees]),
      detail: drill(ordered.flatMap((r) => r.tutors)),
      note: "Status selects references with matching tutor lines. All obligations count toward cost. Fees exclude OUTSTANDING. No historical tutor ID is recorded.",
    };
  }
  const ads = id === "13";
  const sorted = results.sort((a, b) =>
    ads
      ? (a.spend ? a.net / a.spend : Infinity) -
        (b.spend ? b.net / b.spend : Infinity)
      : a.batch.localeCompare(b.batch) || a.name.localeCompare(b.name),
  );
  return {
    metrics: ads
      ? {
          Allocation: money(spend),
          Contribution: money(fees - cost - spend),
          "Fees / ads": ratio(fees, spend, false),
          Return: ratio(fees - cost - spend, spend, false),
        }
      : {
          Fees: money(fees),
          "Tutor cost": money(cost),
          Allocation: money(spend),
          Contribution: money(fees - cost - spend),
        },
    columns: [
      "Course",
      "Reference",
      "Fees",
      "Tutor cost",
      "Allocation",
      "Contribution",
      ...(ads ? ["Fees / ads", "Return"] : ["Tutor lines", "Ad lines"]),
      "Review",
    ],
    rows: sorted.map((r) => [
      r.name,
      r.batch,
      money(r.fees),
      money(r.cost),
      money(r.spend),
      money(r.net),
      ...(ads
        ? [ratio(r.fees, r.spend, false), ratio(r.net, r.spend, false)]
        : [String(r.tutors.length), String(r.marketing.length)]),
      r.flags || "Both recorded",
    ]),
    plot: ads
      ? "Contribution per allocated rupee"
      : "Contribution before overhead · NPR",
    series: sorted
      .filter((r) => !ads || r.spend > 0)
      .map((r) => [
        r.name + " · " + r.batch,
        ads ? r.net / r.spend : r.net / 100,
      ]),
    detail: drill(sorted.flatMap((r) => r.items)),
    note:
      base +
      " Fees less all tutor costs and non-book ad allocations, before overhead." +
      (ads ? " No campaign attribution. Zero allocations have no ratio." : ""),
  };
}
