/**
 * Course & Batch Analytics aggregation strictly anchored to manual accounting
 * reference batch names (gyanhub_accounting.batch_name).
 *
 * Business rules:
 * 1. For ERP and Accounts, the manual accounting reference batch name is the
 *    sole authoritative batch identity.
 * 2. Database batch IDs / batch_no (course_batches_v2) MUST NEVER create
 *    separate or duplicate batch categories in Course Analytics or Top Batches.
 * 3. Historical manual accounting entries are never rewritten or mutated.
 * 4. Course-level student billing (Agreed Fees / Student Due) still aggregates
 *    across all active orders for that syllabus. Batch-level student billing
 *    only attaches to an ALREADY-EXISTING manual reference batch when an
 *    unambiguous match exists.
 */

export interface AccountingLedgerRowLike {
  id?: string | number;
  transaction_date: string;
  category: string;
  accounting_status: string;
  syllabus_id: number | null;
  batch_name: string | null;
  amount: number;
  is_accounting: boolean;
}

export interface CourseBillingRowLike {
  syllabusId: number;
  batchNo: number | null;
  agreedFee: number;
  verifiedPaid: number;
  pendingVerification: number;
  createdAt: string;
}

export interface SyllabusLike {
  id: number;
  name: string;
}

export interface CourseAccumulated {
  id: string;
  syllabusId: number;
  name: string;
  revenue: number;
  tutor: number;
  marketing: number;
  hasOrderData: boolean;
  agreedFees: number;
  orderVerifiedRevenue: number;
  pendingVerification: number;
  hasTutorData: boolean;
  tutorPaid: number;
  tutorOutstanding: number;
}

export interface BatchAccumulated extends CourseAccumulated {
  courseName: string;
  batch: string;
  lastDate: string;
}

/**
 * Preserves the exact manual reference batch string (trimmed) without rewriting
 * or synthesizing a different label format.
 */
export function normalizeReferenceBatchName(raw: string | null | undefined): string {
  if (raw === null || raw === undefined) return "";
  return String(raw).trim();
}

export function referenceBatchKey(syllabusId: number, referenceBatchName: string): string {
  return `${syllabusId}::${normalizeReferenceBatchName(referenceBatchName).toLowerCase()}`;
}

export function sameReferenceBatch(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  const left = normalizeReferenceBatchName(a).toLowerCase();
  const right = normalizeReferenceBatchName(b).toLowerCase();
  return left.length > 0 && left === right;
}

/**
 * Extracts a standalone batch number if the reference batch name unambiguously
 * represents a numbered batch (e.g. "Batch 21", "Batch #21", "21", "Batch 21 (Online)").
 */
function extractNumericBatchToken(referenceBatchName: string): number | null {
  const trimmed = normalizeReferenceBatchName(referenceBatchName);
  if (!trimmed) return null;
  const direct = trimmed.match(/^(?:batch\s*#?\s*)?(\d+)(?:\b|[\s\-–—(]|$)/i);
  if (direct) {
    const n = Number(direct[1]);
    if (Number.isInteger(n) && n > 0) return n;
  }
  return null;
}

/**
 * Finds an ALREADY-EXISTING manual reference batch for a billing row without
 * ever creating a new or duplicate batch category.
 */
function findExistingReferenceBatchForBilling(
  syllabusId: number,
  batchNo: number | null,
  batchMap: Map<string, BatchAccumulated>
): BatchAccumulated | null {
  if (!batchNo || !Number.isInteger(batchNo) || batchNo <= 0) return null;

  // 1. Exact case-insensitive match on "Batch N" or "N"
  const exactBatchLabel = batchMap.get(referenceBatchKey(syllabusId, `Batch ${batchNo}`));
  if (exactBatchLabel) return exactBatchLabel;
  const exactNumLabel = batchMap.get(referenceBatchKey(syllabusId, String(batchNo)));
  if (exactNumLabel) return exactNumLabel;

  // 2. Unambiguous single numeric match among existing manual reference batches for this course
  const candidates: BatchAccumulated[] = [];
  for (const row of batchMap.values()) {
    if (row.syllabusId !== syllabusId) continue;
    if (extractNumericBatchToken(row.batch) === batchNo) {
      candidates.push(row);
    }
  }
  return candidates.length === 1 ? candidates[0] : null;
}

export function aggregateCourseAndBatchAnalytics({
  accountingRows,
  syllabi,
  billingRows = [],
}: {
  accountingRows: AccountingLedgerRowLike[];
  syllabi: SyllabusLike[];
  billingRows?: CourseBillingRowLike[];
}) {
  const courseMap = new Map<number, CourseAccumulated>();
  const batchMap = new Map<string, BatchAccumulated>();

  const ensureCourse = (syllabusId: number): CourseAccumulated => {
    let cRow = courseMap.get(syllabusId);
    if (!cRow) {
      const syllabus = syllabi.find((s) => s.id === syllabusId);
      const cName = syllabus ? syllabus.name : `Course #${syllabusId}`;
      cRow = {
        id: String(syllabusId),
        syllabusId,
        name: cName,
        revenue: 0,
        tutor: 0,
        marketing: 0,
        hasOrderData: false,
        agreedFees: 0,
        orderVerifiedRevenue: 0,
        pendingVerification: 0,
        hasTutorData: false,
        tutorPaid: 0,
        tutorOutstanding: 0,
      };
      courseMap.set(syllabusId, cRow);
    }
    return cRow;
  };

  const ensureReferenceBatch = (
    syllabusId: number,
    rawReferenceBatch: string,
    txDate: string
  ): BatchAccumulated | null => {
    const refBatch = normalizeReferenceBatchName(rawReferenceBatch);
    if (!refBatch) return null;
    const bId = referenceBatchKey(syllabusId, refBatch);
    let bRow = batchMap.get(bId);
    if (!bRow) {
      const cRow = ensureCourse(syllabusId);
      bRow = {
        id: bId,
        syllabusId,
        name: cRow.name,
        courseName: cRow.name,
        batch: refBatch,
        revenue: 0,
        tutor: 0,
        marketing: 0,
        hasOrderData: false,
        agreedFees: 0,
        orderVerifiedRevenue: 0,
        pendingVerification: 0,
        hasTutorData: false,
        tutorPaid: 0,
        tutorOutstanding: 0,
        lastDate: txDate,
      };
      batchMap.set(bId, bRow);
    }
    if (txDate && txDate > bRow.lastDate) bRow.lastDate = txDate;
    return bRow;
  };

  // 1. Aggregate manual accounting ledger entries FIRST.
  //    Reference batch names (t.batch_name) are the sole source of batch categories.
  accountingRows.forEach((t) => {
    const isAllocatedMarketing = t.category === "MARKETING" && t.is_accounting === false;
    const isTutorExpense = t.category === "TUTOR_PAYMENT" && t.is_accounting === true;
    const isDirectCoursePnl =
      (t.category === "COURSE_INCOME" || t.category === "TUTOR_PAYMENT") &&
      t.is_accounting === true;

    if (t.accounting_status === "OUTSTANDING" && !isTutorExpense) return;
    if (!isAllocatedMarketing && !isDirectCoursePnl) return;
    if (!t.syllabus_id) return;

    const cRow = ensureCourse(t.syllabus_id);
    const bRow = t.batch_name
      ? ensureReferenceBatch(t.syllabus_id, t.batch_name, t.transaction_date)
      : null;

    if (t.category === "COURSE_INCOME") {
      cRow.revenue += t.amount;
      if (bRow) bRow.revenue += t.amount;
    }
    if (t.category === "TUTOR_PAYMENT") {
      cRow.tutor += t.amount;
      cRow.hasTutorData = true;
      if (bRow) {
        bRow.tutor += t.amount;
        bRow.hasTutorData = true;
      }
      if (t.accounting_status === "OUTSTANDING") {
        cRow.tutorOutstanding += t.amount;
        if (bRow) bRow.tutorOutstanding += t.amount;
      } else {
        cRow.tutorPaid += t.amount;
        if (bRow) bRow.tutorPaid += t.amount;
      }
    }
    if (t.category === "MARKETING") {
      cRow.marketing += t.amount;
      if (bRow) bRow.marketing += t.amount;
    }
  });

  // 2. Aggregate authoritative student billing onto courses, and attach to an
  //    ALREADY-EXISTING reference batch only when unambiguously matched.
  //    NEVER create new batch categories from database batch IDs / batch_no.
  billingRows.forEach((b) => {
    const cRow = ensureCourse(b.syllabusId);
    cRow.hasOrderData = true;
    cRow.agreedFees += b.agreedFee;
    cRow.orderVerifiedRevenue += b.verifiedPaid;
    cRow.pendingVerification += b.pendingVerification;

    const existingRefBatch = findExistingReferenceBatchForBilling(
      b.syllabusId,
      b.batchNo,
      batchMap
    );
    if (existingRefBatch) {
      existingRefBatch.hasOrderData = true;
      existingRefBatch.agreedFees += b.agreedFee;
      existingRefBatch.orderVerifiedRevenue += b.verifiedPaid;
      existingRefBatch.pendingVerification += b.pendingVerification;
    }
  });

  return { courseMap, batchMap };
}
