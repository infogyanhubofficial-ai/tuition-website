import 'server-only';
import { registryDatabase } from '@/lib/certificate-registry';
import { classifyEmail } from './normalize';

export type AudienceScopeType =
  | 'marketing_subscribers'
  | 'all_eligible_service'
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
  value?: string; // used for 'course' or 'batch'
}

export interface AudienceDefinition {
  purpose: 'transactional' | 'marketing';
  matchMode: 'union' | 'intersection';
  includeScopes: AudienceScopeRule[];
  excludeScopes?: AudienceScopeRule[];
  manualEmails?: string[];
}

export interface ResolvedRecipient {
  contactId: string | null;
  email: string;
  name: string;
}

export interface AudienceResolutionResult {
  eligible: ResolvedRecipient[];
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

  // Lazy-load orders/enrollments/leads only if needed by any scope
  const allScopes = [...(def.includeScopes || []), ...(def.excludeScopes || [])];
  const needsOrders = allScopes.some((s) =>
    ['confirmed_bookings', 'pending_bookings', 'fully_paid', 'outstanding_payment', 'recording_purchasers'].includes(s.type)
  );

  let orders: Array<{
    id: string;
    email: string | null;
    order_type: string | null;
    locked_price: number | null;
    paid_amount: number | null;
    remaining_amount: number | null;
    enrollment_id: string | null;
    leads_id: string | null;
    deleted: boolean;
  }> = [];
  const confirmedOrderIds = new Set<string>();

  if (needsOrders) {
    orders = (
      await fetchAll<any>(
        'orders_v2',
        'id,email,order_type,locked_price,paid_amount,remaining_amount,enrollment_id,leads_id,deleted'
      )
    ).filter((o) => !o.deleted);

    const enrs = await fetchAll<{ id: string; is_confirmed: boolean; deleted: boolean }>('enrollments_v2', 'id,is_confirmed,deleted');
    const leads = await fetchAll<{ id: string; is_confirmed: boolean; deleted: boolean; status: string | null }>('physical_leads', 'id,is_confirmed,deleted,status');
    const confirmedEnr = new Set(enrs.filter((e) => !e.deleted && e.is_confirmed).map((e) => String(e.id)));
    const confirmedLead = new Set(leads.filter((l) => !l.deleted && l.status !== 'cancelled' && l.is_confirmed).map((l) => String(l.id)));

    for (const o of orders) {
      if ((o.enrollment_id && confirmedEnr.has(String(o.enrollment_id))) || (o.leads_id && confirmedLead.has(String(o.leads_id)))) {
        confirmedOrderIds.add(String(o.id));
      }
    }
  }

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
        for (const src of sources) {
          if (src.source_type === 'certificate') {
            const em = emailByContactId.get(src.contact_id);
            if (em) s.add(em);
          }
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
          if (confirmedOrderIds.has(String(o.id))) {
            const c = classifyEmail(o.email);
            if (c.validity === 'valid') s.add(c.normalized);
          }
        }
        break;
      case 'pending_bookings':
        for (const o of orders) {
          if (!confirmedOrderIds.has(String(o.id)) && (o.enrollment_id || o.leads_id)) {
            const c = classifyEmail(o.email);
            if (c.validity === 'valid') s.add(c.normalized);
          }
        }
        break;
      case 'fully_paid':
        for (const o of orders) {
          const paid = Number(o.paid_amount ?? 0);
          const rem = Math.max(0, Number(o.remaining_amount ?? Number(o.locked_price ?? 0) - paid));
          if (paid > 0 && rem === 0) {
            const c = classifyEmail(o.email);
            if (c.validity === 'valid') s.add(c.normalized);
          }
        }
        break;
      case 'outstanding_payment':
        for (const o of orders) {
          const paid = Number(o.paid_amount ?? 0);
          const rem = Math.max(0, Number(o.remaining_amount ?? Number(o.locked_price ?? 0) - paid));
          if (rem > 0) {
            const c = classifyEmail(o.email);
            if (c.validity === 'valid') s.add(c.normalized);
          }
        }
        break;
      case 'recording_purchasers':
        for (const o of orders) {
          if (o.order_type === 'recording' && Number(o.paid_amount ?? 0) > 0) {
            const c = classifyEmail(o.email);
            if (c.validity === 'valid') s.add(c.normalized);
          }
        }
        break;
    }
    return s;
  };

  const includeSets = (def.includeScopes || []).map(evalScope);
  const excludeSets = (def.excludeScopes || []).map(evalScope);
  const combined = combineScopeEmailSets(includeSets, excludeSets, def.matchMode || 'union');

  // Add manually specified emails (still subject to validation, suppression & consent below!)
  for (const raw of def.manualEmails || []) {
    const c = classifyEmail(raw);
    if (c.validity === 'valid') combined.add(c.normalized);
  }

  const eligible: ResolvedRecipient[] = [];
  const exclusions: Record<string, number> = {
    globally_suppressed: 0,
    no_marketing_consent: 0,
    invalid_or_placeholder: 0,
  };

  for (const email of combined) {
    const rec = contactByEmail.get(email);
    if (rec) {
      if (rec.validity_status !== 'valid') {
        exclusions.invalid_or_placeholder++;
        continue;
      }
      if (rec.global_suppressed) {
        exclusions.globally_suppressed++;
        continue;
      }
      // HARD GUARD: Selecting any scope (even all_eligible_service) NEVER bypasses marketing consent!
      if (def.purpose === 'marketing' && rec.marketing_status !== 'subscribed') {
        exclusions.no_marketing_consent++;
        continue;
      }
      eligible.push({
        contactId: rec.id,
        email,
        name: rec.display_name || 'Student',
      });
    } else {
      // Manual email not yet in email_contacts: allowed for transactional only, blocked for marketing without consent!
      if (def.purpose === 'marketing') {
        exclusions.no_marketing_consent++;
        continue;
      }
      eligible.push({ contactId: null, email, name: 'Student' });
    }
  }

  return {
    eligible,
    excludedCount: Object.values(exclusions).reduce((a, b) => a + b, 0),
    exclusions,
  };
}
