import { NextRequest, NextResponse } from "next/server";
import { hasAdmissionsSession } from "@/lib/admissions-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import { fail, headers } from "@/lib/admissions-request";

export async function GET(req: NextRequest) {
  if (!hasAdmissionsSession(req))
    return fail(401, "Admissions session required.");
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin)
    return fail(403, "Invalid origin");

  try {
    const db = registryDatabase();
    const cols = "id, invoice, activity, submitted_at, changes, resolution";

    // 1. Fetch ALL unresolved pending review events (resolution IS NULL), paginated
    //    so PostgREST row caps and the 2,000-event history limit never hide open reviews.
    const unresolved: Array<{ id: number; [key: string]: unknown }> = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db
        .from("desk_review_events")
        .select(cols)
        .is("resolution", null)
        .order("id", { ascending: true })
        .range(from, from + 999);
      if (error) return fail(503, "Review status unavailable. Try refreshing.");
      const rows = (data ?? []) as Array<{ id: number; [key: string]: unknown }>;
      unresolved.push(...rows);
      if (rows.length < 1000) break;
    }

    // 2. Fetch latest 2,000 historical events (paginated in 1,000-row chunks).
    const [recentPage1, recentPage2] = await Promise.all([
      db
        .from("desk_review_events")
        .select(cols)
        .order("id", { ascending: false })
        .range(0, 999),
      db
        .from("desk_review_events")
        .select(cols)
        .order("id", { ascending: false })
        .range(1000, 1999),
    ]);
    if (recentPage1.error || recentPage2.error) {
      return fail(503, "Review status unavailable. Try refreshing.");
    }

    // 3. Merge & deduplicate by id, returning ascending id order.
    const byId = new Map<number, { id: number; [key: string]: unknown }>();
    for (const row of unresolved) byId.set(row.id, row);
    for (const row of (recentPage1.data ?? []) as Array<{ id: number; [key: string]: unknown }>) {
      byId.set(row.id, row);
    }
    for (const row of (recentPage2.data ?? []) as Array<{ id: number; [key: string]: unknown }>) {
      byId.set(row.id, row);
    }
    const events = Array.from(byId.values()).sort((a, b) => a.id - b.id);

    return NextResponse.json({ events }, { headers });
  } catch {
    return fail(503, "Review status unavailable.");
  }
}
