import 'server-only';
import { registryDatabase } from '@/lib/certificate-registry';
import { classifyEmail } from './normalize';

export type AudienceScopeType =
  | 'marketing_subscribers'
  | 'all_eligible_service'
  | 'online_bookings'
  | 'physical_bookings'
  | 'enrolled_students'
  | 'crm_leads'
  | 'confirmed_bookings'
  | 'pending_bookings'
  | 'fully_paid'
  | 'outstanding_payment'
  | 'recording_purchasers'
  | 'certificate_holders'
  | 'registered_users'
  | 'imported_contacts'
  | 'course'
  | 'batch';

export interface AudienceScopeRule {
  type: AudienceScopeType;
  value?: string; // legacy single value for 'course' or 'batch'
  courses?: string[]; // multi-select course names (empty = All Courses)
  batches?: string[]; // multi-select batch labels e.g. 'Batch 12'
  bookingStatus?: 'all' | 'confirmed' | 'pending';
  paymentStatus?: 'all' | 'fully_paid' | 'outstanding' | 'partially_paid' | 'unpaid';
}

export interface AudienceDefinition {
  purpose: 'transactional' | 'marketing';
  matchMode: 'union' | 'intersection';
  includeScopes: AudienceScopeRule[];
  excludeScopes?: AudienceScopeRule[];
  manualEmails?: string[];
  excludedEmails?: string[];
  audienceType?: 'dynamic' | 'fixed';
  fixedEmails?: string[];
  description?: string;
}

export interface ResolvedRecipient {
  contactId: string | null;
  email: string;
  name: string;
  courses: string[];
  batches: string[];
  sources: string[];
  marketingStatus: string;
  eligible: boolean;
  exclusionReason?: string;
}

export interface AudienceResolutionResult {
  eligible: ResolvedRecipient[];
  excluded: ResolvedRecipient[];
  totalMatched: number;
  excludedCount: number;
  exclusions: Record<string, number>;
}

/**
 * Pure set-combination helper (exported for unit tests).
 */
export function combineScopeEmailSets(
  includeSets: Set<string>[],
  excludeSets: Set<string>[],
  matchMode: 'union' | 'intersection'
): Set<string> {
  let result = new Set<string>();
  if (includeSets.length > 0) {
    if (matchMode === 'intersection') {
      result = new Set(includeSets[0]);
      for (let i = 1; i < includeSets.length; i++) {
        for (const em of Array.from(result)) {
          if (!includeSets[i].has(em)) result.delete(em);
        }
      }
    } else {
      for (const s of includeSets) {
        for (const em of s) result.add(em);
      }
    }
  }
  for (const ex of excludeSets) {
    for (const em of ex) result.delete(em);
  }
  return result;
}

async function fetchAll<T>(table: string, select: string): Promise<T[]> {
  const db = registryDatabase();
  const out: T[] = [];
  for (let from = 0; from < 10000; from += 1000) {
    const { data, error } = await db.from(table).select(select).range(from, from + 999);
    if (error || !data || data.length === 0) break;
    out.push(...(data as T[]));
    if (data.length < 1000) break;
  }
  return out;
}

/**
 * Resolves multi-scope include/exclude audiences with Union (OR) / Intersection (AND),
 * automatic deduplication, and strict marketing-consent & global-suppression enforcement.
 */
export async function resolveAudience(def: AudienceDefinition): Promise<AudienceResolutionResult> {
  const contacts = await fetchAll<{
    id: string;
    email_normalized: string;
    display_name: string | null;
    validity_status: string;
    marketing_status: string;
    global_suppressed: boolean;
  }>('email_contacts', 'id,email_normalized,display_name,validity_status,marketing_status,global_suppressed');

  const sources = await fetchAll<{
    contact_id: string;
    source_type: string;
    course_ref: string | null;
    batch_ref: string | null;
  }>('email_contact_sources', 'contact_id,source_type,course_ref,batch_ref');

  const contactByEmail = new Map(contacts.map((c) => [c.email_normalized, c]));
  const emailByContactId = new Map(contacts.map((c) => [c.id, c.email_normalized]));
  const metaByContactId = new Map<string, { courses: Set<string>; batches: Set<string>; sources: Set<string> }>();
  for (const src of sources) {
    const m = metaByContactId.get(src.contact_id) || { courses: new Set(), batches: new Set(), sources: new Set() };
    m.sources.add(src.source_type);
    if (src.course_ref) m.courses.add(src.course_ref);
    if (src.batch_ref) m.batches.add(src.batch_ref);
    metaByContactId.set(src.contact_id, m);
  }

  // Lazy-load operational tables only if needed by any scope
  const allScopes = [...(def.includeScopes || []), ...(def.excludeScopes || [])];
  const needsOrders = allScopes.some((s) =>
    [
      'online_bookings',
      'physical_bookings',
      'enrolled_students',
      'confirmed_bookings',
      'pending_bookings',
      'fully_paid',
      'outstanding_payment',
      'recording_purchasers',
    ].includes(s.type)
  );
  const needsCerts = allScopes.some((s) => s.type === 'certificate_holders');
  const needsCrmLeads = allScopes.some((s) => s.type === 'crm_leads');

  let orders: Array<{
    id: string;
    email: string | null;
    order_name: string | null;
    order_type: string | null;
    locked_price: number | null;
    paid_amount: number | null;
    remaining_amount: number | null;
    enrollment_id: string | null;
    leads_id: string | null;
    deleted: boolean;
  }> = [];
  const confirmedOrderIds = new Set<string>();
  const batchLabelByOrderId = new Map<string, string>();

  if (needsOrders) {
    orders = (
      await fetchAll<any>(
        'orders_v2',
        'id,email,order_name,order_type,locked_price,paid_amount,remaining_amount,enrollment_id,leads_id,deleted'
      )
    ).filter((o) => !o.deleted);

    const [enrs, batches, leads] = await Promise.all([
      fetchAll<{ id: string; is_confirmed: boolean; deleted: boolean; batch_id: string | null }>(
        'enrollments_v2',
        'id,is_confirmed,deleted,batch_id'
      ),
      fetchAll<{ id: string; batch_no: number | string | null }>('course_batches_v2', 'id,batch_no'),
      fetchAll<{ id: string; is_confirmed: boolean; deleted: boolean; status: string | null; batch_no: number | string | null }>(
        'physical_leads',
        'id,is_confirmed,deleted,status,batch_no'
      ),
    ]);

    const batchNoById = new Map(batches.map((b) => [String(b.id), b.batch_no != null ? `Batch ${b.batch_no}` : '']));
    const enrById = new Map(enrs.filter((e) => !e.deleted).map((e) => [String(e.id), e]));
    const leadById = new Map(leads.filter((l) => !l.deleted && l.status !== 'cancelled').map((l) => [String(l.id), l]));

    for (const o of orders) {
      if (o.enrollment_id) {
        const enr = enrById.get(String(o.enrollment_id));
        if (enr?.is_confirmed) confirmedOrderIds.add(String(o.id));
        const bLbl = enr?.batch_id ? batchNoById.get(String(enr.batch_id)) : '';
        if (bLbl) batchLabelByOrderId.set(String(o.id), bLbl);
      } else if (o.leads_id) {
        const ld = leadById.get(String(o.leads_id));
        if (ld?.is_confirmed) confirmedOrderIds.add(String(o.id));
        if (ld?.batch_no != null) batchLabelByOrderId.set(String(o.id), `Batch ${ld.batch_no}`);
      }
    }
  }

  let certRows: Array<{ email: string | null; syllabus_name: string | null; status: string | null; deleted: boolean }> = [];
  if (needsCerts) {
    certRows = (
      await fetchAll<any>('certificates', 'email,syllabus_name,status,deleted')
    ).filter((c) => !c.deleted && c.status === 'valid');
  }

  let crmRows: Array<{ email: string | null; interested_course: string | null }> = [];
  if (needsCrmLeads) {
    crmRows = await fetchAll<any>('crm_leads', 'email,interested_course');
  }

  const matchesCourseList = (courseName: string | null | undefined, selected?: string[]): boolean => {
    if (!selected || selected.length === 0) return true;
    const target = (courseName || '').trim().toLowerCase();
    if (!target) return false;
    return selected.some((c) => {
      const needle = c.trim().toLowerCase();
      return needle && (target === needle || target.includes(needle) || needle.includes(target));
    });
  };

  const matchesBatchList = (batchLabel: string | undefined, selected?: string[]): boolean => {
    if (!selected || selected.length === 0) return true;
    const target = (batchLabel || '').trim().toLowerCase();
    if (!target) return false;
    return selected.some((b) => target === b.trim().toLowerCase() || target.includes(b.trim().toLowerCase()));
  };

  const matchesOrderFilters = (o: (typeof orders)[number], scope: AudienceScopeRule): boolean => {
    if (!matchesCourseList(o.order_name, scope.courses)) return false;
    if (!matchesBatchList(batchLabelByOrderId.get(String(o.id)), scope.batches)) return false;
    const isConf = confirmedOrderIds.has(String(o.id));
    if (scope.bookingStatus === 'confirmed' && !isConf) return false;
    if (scope.bookingStatus === 'pending' && isConf) return false;
    const paid = Number(o.paid_amount ?? 0);
    const rem = Math.max(0, Number(o.remaining_amount ?? Number(o.locked_price ?? 0) - paid));
    if (scope.paymentStatus === 'fully_paid' && !(paid > 0 && rem === 0)) return false;
    if (scope.paymentStatus === 'outstanding' && !(rem > 0)) return false;
    if (scope.paymentStatus === 'partially_paid' && !(paid > 0 && rem > 0)) return false;
    if (scope.paymentStatus === 'unpaid' && !(paid === 0 && rem > 0)) return false;
    return true;
  };

  const evalScope = (scope: AudienceScopeRule): Set<string> => {
    const s = new Set<string>();
    const val = (scope.value || '').trim().toLowerCase();

    switch (scope.type) {
      case 'marketing_subscribers':
        for (const c of contacts) {
          if (c.validity_status === 'valid' && !c.global_suppressed && c.marketing_status === 'subscribed') {
            s.add(c.email_normalized);
          }
        }
        break;
      case 'all_eligible_service':
        for (const c of contacts) {
          if (c.validity_status === 'valid' && !c.global_suppressed) s.add(c.email_normalized);
        }
        break;
      case 'registered_users':
        for (const src of sources) {
          if (src.source_type === 'auth_user' || src.source_type === 'profile') {
            const em = emailByContactId.get(src.contact_id);
            if (em) s.add(em);
          }
        }
        break;
      case 'certificate_holders':
        if (certRows.length > 0) {
          for (const cert of certRows) {
            if (!matchesCourseList(cert.syllabus_name, scope.courses)) continue;
            const c = classifyEmail(cert.email);
            if (c.validity === 'valid') s.add(c.normalized);
          }
        } else {
          for (const src of sources) {
            if (src.source_type === 'certificate' && matchesCourseList(src.course_ref, scope.courses)) {
              const em = emailByContactId.get(src.contact_id);
              if (em) s.add(em);
            }
          }
        }
        break;
      case 'online_bookings':
        for (const o of orders) {
          if (!['Online Course', 'enrollment'].includes(String(o.order_type || ''))) continue;
          if (!matchesOrderFilters(o, scope)) continue;
          const c = classifyEmail(o.email);
          if (c.validity === 'valid') s.add(c.normalized);
        }
        break;
      case 'physical_bookings':
        for (const o of orders) {
          if (o.order_type !== 'Physical Class') continue;
          if (!matchesOrderFilters(o, scope)) continue;
          const c = classifyEmail(o.email);
          if (c.validity === 'valid') s.add(c.normalized);
        }
        break;
      case 'enrolled_students':
        for (const o of orders) {
          if (!confirmedOrderIds.has(String(o.id))) continue;
          if (!matchesOrderFilters(o, scope)) continue;
          const c = classifyEmail(o.email);
          if (c.validity === 'valid') s.add(c.normalized);
        }
        break;
      case 'crm_leads':
        for (const lead of crmRows) {
          if (!matchesCourseList(lead.interested_course, scope.courses)) continue;
          const c = classifyEmail(lead.email);
          if (c.validity === 'valid') s.add(c.normalized);
        }
        break;
      case 'imported_contacts':
        for (const src of sources) {
          if (src.source_type === 'csv_import' || src.source_type === 'manual_entry') {
            const em = emailByContactId.get(src.contact_id);
            if (em) s.add(em);
          }
        }
        break;
      case 'course':
        if (val) {
          for (const src of sources) {
            if ((src.course_ref || '').toLowerCase().includes(val)) {
              const em = emailByContactId.get(src.contact_id);
              if (em) s.add(em);
            }
          }
        }
        break;
      case 'batch':
        if (val) {
          for (const src of sources) {
            if ((src.batch_ref || '').toLowerCase().includes(val)) {
              const em = emailByContactId.get(src.contact_id);
              if (em) s.add(em);
            }
          }
        }
        break;
      case 'confirmed_bookings':
        for (const o of orders) {
          if (confirmedOrderIds.has(String(o.id)) && matchesOrderFilters(o, scope)) {
            const c = classifyEmail(o.email);
            if (c.validity === 'valid') s.add(c.normalized);
          }
        }
        break;
      case 'pending_bookings':
        for (const o of orders) {
          if (!confirmedOrderIds.has(String(o.id)) && (o.enrollment_id || o.leads_id) && matchesOrderFilters(o, scope)) {
            const c = classifyEmail(o.email);
            if (c.validity === 'valid') s.add(c.normalized);
          }
        }
        break;
      case 'fully_paid':
        for (const o of orders) {
          const paid = Number(o.paid_amount ?? 0);
          const rem = Math.max(0, Number(o.remaining_amount ?? Number(o.locked_price ?? 0) - paid));
          if (paid > 0 && rem === 0 && matchesOrderFilters(o, scope)) {
            const c = classifyEmail(o.email);
            if (c.validity === 'valid') s.add(c.normalized);
          }
        }
        break;
      case 'outstanding_payment':
        for (const o of orders) {
          const paid = Number(o.paid_amount ?? 0);
          const rem = Math.max(0, Number(o.remaining_amount ?? Number(o.locked_price ?? 0) - paid));
          if (rem > 0 && matchesOrderFilters(o, scope)) {
            const c = classifyEmail(o.email);
            if (c.validity === 'valid') s.add(c.normalized);
          }
        }
        break;
      case 'recording_purchasers':
        for (const o of orders) {
          if (o.order_type === 'recording' && Number(o.paid_amount ?? 0) > 0 && matchesOrderFilters(o, scope)) {
            const c = classifyEmail(o.email);
            if (c.validity === 'valid') s.add(c.normalized);
          }
        }
        break;
    }
    return s;
  };

  const includeSets =
    def.audienceType === 'fixed' && Array.isArray(def.fixedEmails) && def.fixedEmails.length > 0
      ? [new Set(def.fixedEmails.map((e) => classifyEmail(e).normalized).filter(Boolean))]
      : (def.includeScopes || []).map(evalScope);
  const excludeSets = (def.excludeScopes || []).map(evalScope);
  const combined = combineScopeEmailSets(includeSets, excludeSets, def.matchMode || 'union');

  // Add manually specified emails (still subject to validation, suppression & consent below!)
  for (const raw of def.manualEmails || []) {
    const c = classifyEmail(raw);
    if (c.validity === 'valid') combined.add(c.normalized);
  }

  const manuallyExcluded = new Set((def.excludedEmails || []).map((e) => classifyEmail(e).normalized).filter(Boolean));

  const eligible: ResolvedRecipient[] = [];
  const excluded: ResolvedRecipient[] = [];
  const exclusions: Record<string, number> = {
    globally_suppressed: 0,
    no_marketing_consent: 0,
    invalid_or_placeholder: 0,
    manually_excluded: 0,
  };

  for (const email of combined) {
    const rec = contactByEmail.get(email);
    const meta = rec ? metaByContactId.get(rec.id) : undefined;
    const baseRow: Omit<ResolvedRecipient, 'eligible' | 'exclusionReason'> = {
      contactId: rec?.id || null,
      email,
      name: rec?.display_name || 'Student',
      courses: meta ? Array.from(meta.courses).slice(0, 4) : [],
      batches: meta ? Array.from(meta.batches).slice(0, 3) : [],
      sources: meta ? Array.from(meta.sources) : ['manual'],
      marketingStatus: rec?.marketing_status || 'unknown',
    };

    if (manuallyExcluded.has(email)) {
      exclusions.manually_excluded++;
      excluded.push({ ...baseRow, eligible: false, exclusionReason: 'Excluded by Registrar' });
      continue;
    }

    if (rec) {
      if (rec.validity_status !== 'valid') {
        exclusions.invalid_or_placeholder++;
        excluded.push({ ...baseRow, eligible: false, exclusionReason: 'Invalid / placeholder address' });
        continue;
      }
      if (rec.global_suppressed) {
        exclusions.globally_suppressed++;
        excluded.push({ ...baseRow, eligible: false, exclusionReason: 'Globally suppressed (bounce/complaint)' });
        continue;
      }
      if (def.purpose === 'marketing' && rec.marketing_status !== 'subscribed') {
        exclusions.no_marketing_consent++;
        excluded.push({ ...baseRow, eligible: false, exclusionReason: 'No marketing consent' });
        continue;
      }
      eligible.push({ ...baseRow, eligible: true });
    } else {
      if (def.purpose === 'marketing') {
        exclusions.no_marketing_consent++;
        excluded.push({ ...baseRow, eligible: false, exclusionReason: 'No marketing consent' });
        continue;
      }
      eligible.push({ ...baseRow, eligible: true });
    }
  }

  return {
    eligible,
    excluded,
    totalMatched: combined.size,
    excludedCount: excluded.length,
    exclusions,
  };
}
