/**
 * Authoritative predicate for the "Pending Deposit Verification" filter on
 * /gh-command/orders.
 *
 * Financial safety rule:
 * - Only orders where a student actually submitted deposit/payment proof AND
 *   a positive pending amount is awaiting explicit admin Accept/Reject qualify.
 * - Excludes:
 *   1. Orders without submitted payment proof
 *   2. Already accepted deposits (pending_amount === 0)
 *   3. Rejected deposits (status === 'rejected' or pending_amount === 0)
 *   4. Unrelated unpaid orders (pending_amount === 0, no proof)
 */

export interface OrderVerificationLike {
  deleted?: boolean | null;
  status?: string | null;
  pending_amount?: number | null;
  paid_amount?: number | null;
  screenshot_url?: string | null;
  payment_screenshots?: string[] | null;
}

export function hasSubmittedPaymentProof(order: OrderVerificationLike): boolean {
  if (Array.isArray(order.payment_screenshots)) {
    const hasArrayProof = order.payment_screenshots.some(
      (entry) => typeof entry === "string" && entry.trim().length > 0
    );
    if (hasArrayProof) return true;
  }
  return typeof order.screenshot_url === "string" && order.screenshot_url.trim().length > 0;
}

export function isPendingDepositVerification(order: OrderVerificationLike): boolean {
  if (order.deleted === true) return false;
  const pending = Number(order.pending_amount ?? 0);
  if (!Number.isFinite(pending) || pending <= 0) return false;
  const status = String(order.status ?? "").trim().toLowerCase();
  if (status === "rejected" || status === "cancelled") return false;
  return hasSubmittedPaymentProof(order);
}

export function countPendingDepositVerifications(
  orders: readonly OrderVerificationLike[]
): number {
  let count = 0;
  for (const order of orders) {
    if (isPendingDepositVerification(order)) count += 1;
  }
  return count;
}
