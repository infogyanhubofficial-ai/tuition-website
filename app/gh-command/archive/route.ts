import { NextRequest, NextResponse } from "next/server";
import { commandAccess } from "@/lib/command-auth";
import { registryDatabase } from "@/lib/certificate-registry";
import { fail, headers, jsonObject, uuid } from "@/lib/admissions-request";

const ARCHIVE_MESSAGES: Record<string, string> = {
  "Already archived or not found":
    "This record is already archived or no longer active. Refreshing list.",
  "Active invoice not found":
    "This activity record is already archived or no longer active. Refreshing list.",
  "Active booking not found":
    "The linked booking is already archived or no longer active. Refreshing list.",
  "Record changed since last refresh":
    "This record changed since you loaded the page. Refresh and review before retrying.",
  "Invoice changed":
    "This activity record changed since you loaded the page. Refresh and review before retrying.",
  "Booking linkage changed":
    "The booking and activity record link changed. Refresh and review before retrying.",
  "Open moderation request must be resolved first":
    "Archive blocked: an open Reception moderation request exists for this admission. Approve or decline it in CRM → Moderation first, then retry.",
  "Legacy pending note request must be resolved first":
    "Archive blocked: a pending Reception note request exists on this activity record. Resolve it in CRM → Moderation first, then retry.",
  "Pending payment requires review before archiving":
    "Archive blocked: this admission has an unreviewed pending payment. Click 'Reject Pending' (or verify/reject it in Orders) first, then retry archiving.",
  "Pending payment or moderation review must be resolved first":
    "Archive blocked: resolve the pending payment or open moderation request first.",
  "Pending review":
    "Archive blocked: resolve the pending payment or open moderation request first.",
  "Cannot archive a paid invoice; reconcile verified payment first":
    "Archive blocked: this admission has verified payment(s). Reconcile or refund payment before archiving.",
  "Cannot archive an invoice with settled commission":
    "Archive blocked: this admission has a settled commission record.",
  "Multiple active invoices require reconciliation before archiving":
    "Archive blocked: multiple active activity records are linked to this booking. Reconcile duplicates first.",
  "Duplicate invoice review required":
    "Archive blocked: multiple active activity records are linked to this booking. Reconcile duplicates first.",
  "Active invoice exists for this booking; refresh before archiving":
    "An active activity record exists for this booking. Refresh and review before archiving.",
  "Invalid invoice linkage":
    "Archive blocked: activity record linkage requires manual review before archiving.",
};

export async function POST(req: NextRequest) {
  const access = await commandAccess(req);
  if (!access.ok) return access;
  if (req.headers.get("origin") !== req.nextUrl.origin)
    return fail(403, "Invalid origin");
  const input = await jsonObject(req, 1024);
  if (!input || Object.keys(input).length !== 4)
    return fail(400, "Invalid archive request");
  const { kind, admission, target, reviewed_at } = input;
  const validKind = ["online", "physical", "order"].includes(kind);
  const validAdmission = kind === "order" ? admission === null : uuid(admission);
  const validTarget =
    kind === "order" ? uuid(target) : target === null || uuid(target);
  const validReviewedAt =
    target === null
      ? reviewed_at === null
      : typeof reviewed_at === "string" &&
        Number.isFinite(Date.parse(reviewed_at));

  if (!validKind || !validAdmission || !validTarget || !validReviewedAt)
    return fail(400, "Invalid archive details");
  try {
    const { data, error } = await registryDatabase().rpc("archive_desk_record", {
      kind,
      admission,
      target,
      reviewed_at,
    });
    if (error || data !== true) {
      const mapped = error?.message ? ARCHIVE_MESSAGES[error.message] : undefined;
      return fail(
        409,
        mapped ??
          "Archive blocked. Refresh and review linked records, payments, and pending requests.",
      );
    }
    return NextResponse.json({ ok: true }, { headers });
  } catch {
    return fail(503, "Archive service unavailable");
  }
}
