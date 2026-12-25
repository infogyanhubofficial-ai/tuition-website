/**
 * Stage-aware Payment Reminder (M2) eligibility and cooldown policy.
 *
 * Design guarantees:
 * 1. First (1), Second (2), Third (3), and Last (4) Reminders each have their own stage slot
 *    so Stage 1's cooldown NEVER blocks sending an eligible Stage 2 (Second Reminder), Stage 3,
 *    or Stage 4 (Last Reminder).
 * 2. Failed, dead_letter, cancelled, and suppressed attempts NEVER count as successful reminders
 *    and NEVER trigger cooldown.
 * 3. Simultaneous / concurrent duplicate sends are prevented via:
 *    - Active in-flight lock (any existing `queued` or `processing` M2 job for the same order)
 *    - Short simultaneous-dispatch lock (default 90 seconds from the last successful send)
 * 4. Once Stage 4 (Last Reminder) has been sent, any further reminder enforces the full
 *    `cooldownHours` window measured against `sent_at` (relative to target dispatch / scheduledAt).
 * 5. Returns clear, human-friendly reasons whenever an order is ineligible.
 */

export type PaymentReminderStage = 1 | 2 | 3 | 4;

export interface ReminderHistoryJob {
  id?: string;
  status: string;
  sent_at?: string | null;
  scheduled_at?: string | null;
  created_at?: string | null;
  variables?: Record<string, unknown> | null;
}

export interface PaymentReminderEligibilityResult {
  eligible: boolean;
  reasonCode:
    | 'eligible'
    | 'reminder_already_in_progress'
    | 'simultaneous_duplicate_guard'
    | 'payment_reminder_cooldown';
  plainReason: string;
  completedCount: number;
  nextStage: PaymentReminderStage;
  stageLabel: string;
  lastSentAt: string | null;
  nextEligibleAt: string | null;
}

const COMPLETED_STATUSES = new Set(['sent', 'delivered']);
const IN_FLIGHT_STATUSES = new Set(['queued', 'processing']);

export function getReminderStageLabel(stage: number): string {
  if (stage <= 1) return 'First Reminder';
  if (stage === 2) return 'Second Reminder';
  if (stage === 3) return 'Third Reminder';
  return 'Last Reminder';
}

export function extractJobStage(job: ReminderHistoryJob): number | null {
  const raw = job.variables?.reminder_stage ?? job.variables?.reminderStage;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : null;
}

export function evaluatePaymentReminderEligibility(input: {
  existingJobs: ReminderHistoryJob[];
  requestedStage?: number | null;
  cooldownHours: number;
  nowMs?: number;
  targetDispatchMs?: number | null;
  simultaneousGuardSeconds?: number;
  formatTime?: (iso: string) => string;
}): PaymentReminderEligibilityResult {
  const nowMs = input.nowMs ?? Date.now();
  const targetMs = input.targetDispatchMs && Number.isFinite(input.targetDispatchMs) ? input.targetDispatchMs : nowMs;
  const cooldownMs = Math.max(0, Number(input.cooldownHours || 0)) * 3600 * 1000;
  const simultaneousGuardMs = Math.max(0, input.simultaneousGuardSeconds ?? 90) * 1000;

  const jobs = Array.isArray(input.existingJobs) ? input.existingJobs : [];

  // 1. Only count completed sends (sent / delivered) — failed / dead_letter / cancelled / suppressed NEVER count!
  const completed = jobs
    .filter((j) => COMPLETED_STATUSES.has(String(j.status || '').toLowerCase()))
    .map((j) => {
      const tsStr = j.sent_at || j.created_at || null;
      const tsMs = tsStr ? Date.parse(tsStr) : NaN;
      return { job: j, tsStr, tsMs: Number.isFinite(tsMs) ? tsMs : 0 };
    })
    .sort((a, b) => b.tsMs - a.tsMs);

  const completedCount = completed.length;
  const nextStageNum = Math.min(4, completedCount + 1) as PaymentReminderStage;
  const requestedStage =
    input.requestedStage && Number.isInteger(input.requestedStage) && input.requestedStage >= 1
      ? (Math.min(4, input.requestedStage) as PaymentReminderStage)
      : nextStageNum;
  const stageLabel = getReminderStageLabel(requestedStage);
  const latestCompleted = completed[0] || null;
  const lastSentAt = latestCompleted?.tsStr || null;

  // 2. Block simultaneous / already in-flight M2 reminder for this exact order
  const inFlight = jobs.find((j) => IN_FLIGHT_STATUSES.has(String(j.status || '').toLowerCase()));
  if (inFlight) {
    return {
      eligible: false,
      reasonCode: 'reminder_already_in_progress',
      plainReason: 'A payment reminder is already queued or currently sending for this order.',
      completedCount,
      nextStage: nextStageNum,
      stageLabel,
      lastSentAt,
      nextEligibleAt: null,
    };
  }

  // 3. Prevent rapid simultaneous duplicate dispatches (e.g., double-click or race within 90s)
  if (latestCompleted && latestCompleted.tsMs > 0 && simultaneousGuardMs > 0) {
    const elapsedSinceLast = targetMs - latestCompleted.tsMs;
    if (elapsedSinceLast >= 0 && elapsedSinceLast < simultaneousGuardMs) {
      const unlockIso = new Date(latestCompleted.tsMs + simultaneousGuardMs).toISOString();
      return {
        eligible: false,
        reasonCode: 'simultaneous_duplicate_guard',
        plainReason: `A payment reminder was just sent moments ago. Please wait ${Math.ceil((simultaneousGuardMs - elapsedSinceLast) / 1000)}s to prevent a duplicate send.`,
        completedCount,
        nextStage: nextStageNum,
        stageLabel,
        lastSentAt,
        nextEligibleAt: unlockIso,
      };
    }
  }

  // 4. Stage-aware cooldown check:
  //    - If the requested stage is a NEW progression stage (2 = Second, 3 = Third, 4 = Last)
  //      and has NOT been sent yet (`completedCount < requestedStage` and `completedCount < 4`),
  //      allow progression cleanly without being blocked by the earlier stage's cooldown!
  //    - If the SAME stage was already sent OR all 4 stages (including Last Reminder) were already sent,
  //      enforce the configured `cooldownHours` from the last successful `sent_at` relative to `targetDispatchMs`.
  if (cooldownMs > 0 && latestCompleted && latestCompleted.tsMs > 0) {
    const alreadySentSameOrFinalStage =
      completedCount >= 4 ||
      requestedStage <= completedCount ||
      completed.some((c) => extractJobStage(c.job) === requestedStage);

    if (alreadySentSameOrFinalStage) {
      const unlockMs = latestCompleted.tsMs + cooldownMs;
      if (targetMs < unlockMs) {
        const unlockIso = new Date(unlockMs).toISOString();
        const unlockLabel = input.formatTime ? input.formatTime(unlockIso) : unlockIso;
        return {
          eligible: false,
          reasonCode: 'payment_reminder_cooldown',
          plainReason: `${stageLabel} cooldown active until ${unlockLabel} (Nepal Time).`,
          completedCount,
          nextStage: nextStageNum,
          stageLabel,
          lastSentAt,
          nextEligibleAt: unlockIso,
        };
      }
    }
  }

  return {
    eligible: true,
    reasonCode: 'eligible',
    plainReason: `Eligible to send ${stageLabel}.`,
    completedCount,
    nextStage: nextStageNum,
    stageLabel,
    lastSentAt,
    nextEligibleAt: null,
  };
}
