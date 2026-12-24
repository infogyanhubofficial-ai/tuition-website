import 'server-only';
import { registryDatabase } from '@/lib/certificate-registry';
import { classifyEmail, normalizeEmail } from './normalize';

export type ContactSourceType =
  | 'auth_user'
  | 'profile'
  | 'newsletter'
  | 'enrollment'
  | 'physical_lead'
  | 'order'
  | 'recording_order'
  | 'certificate'
  | 'crm'
  | 'contact_inquiry'
  | 'csv_import'
  | 'manual_entry';

export interface UpsertContactInput {
  email: string;
  displayName?: string | null;
  sourceType: ContactSourceType;
  sourceRecordId: string;
  courseRef?: string | null;
  batchRef?: string | null;
  studentName?: string | null;
  metadata?: Record<string, unknown>;
  /** Only set true when explicit marketing opt-in evidence exists. */
  explicitMarketingConsent?: boolean;
  consentSource?: string;
  consentEvidence?: string;
  consentWordingVersion?: string;
  actor?: string;
  /** Only true for explicit user resubscribe (never true for imports/backfills). */
  allowResubscribe?: boolean;
}

export async function upsertContactWithSource(input: UpsertContactInput): Promise<{
  contactId: string | null;
  validity: 'valid' | 'invalid' | 'placeholder';
  skippedReason?: string;
}> {
  const { normalized, validity, reason } = classifyEmail(input.email);
  if (!normalized || validity === 'invalid') {
    return { contactId: null, validity: 'invalid', skippedReason: reason || 'invalid' };
  }

  const db = registryDatabase();

  // Check existing contact first so we NEVER overwrite an existing unsubscribe or suppression!
  const { data: existing } = await db
    .from('email_contacts')
    .select('id, display_name, marketing_status, global_suppressed, validity_status')
    .eq('email_normalized', normalized)
    .maybeSingle();

  let contactId: string;

  if (!existing) {
    const initialMarketing =
      validity === 'valid' && input.explicitMarketingConsent ? 'subscribed' : 'unknown';

    const { data: inserted, error: insErr } = await db
      .from('email_contacts')
      .insert({
        email_normalized: normalized,
        display_name: input.displayName?.trim() || input.studentName?.trim() || null,
        validity_status: validity,
        marketing_status: initialMarketing,
        verification_evidence: input.sourceType === 'auth_user' ? 'supabase_auth_confirmed' : null,
      })
      .select('id')
      .single();

    if (insErr) {
      // Handle race on unique email_normalized
      const { data: raced } = await db
        .from('email_contacts')
        .select('id')
        .eq('email_normalized', normalized)
        .single();
      if (!raced) throw insErr;
      contactId = raced.id;
    } else {
      contactId = inserted.id;
      if (initialMarketing === 'subscribed') {
        await db.from('email_consents').insert({
          contact_id: contactId,
          purpose: 'marketing',
          action: 'subscribed',
          source: input.consentSource || input.sourceType,
          evidence: input.consentEvidence || 'explicit_opt_in',
          wording_version: input.consentWordingVersion || 'v1',
          actor: input.actor || 'system',
        });
      }
    }
  } else {
    contactId = existing.id;
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (!existing.display_name && (input.displayName || input.studentName)) {
      updates.display_name = (input.displayName || input.studentName)!.trim();
    }

    // Never lift global suppression automatically; only lift unsubscribed on explicit resubscribe
    if (
      validity === 'valid' &&
      input.explicitMarketingConsent &&
      !existing.global_suppressed &&
      (existing.marketing_status === 'unknown' ||
        (existing.marketing_status === 'unsubscribed' && input.allowResubscribe))
    ) {
      const action = existing.marketing_status === 'unsubscribed' ? 'resubscribed' : 'subscribed';
      updates.marketing_status = 'subscribed';
      await db.from('email_consents').insert({
        contact_id: contactId,
        purpose: 'marketing',
        action,
        source: input.consentSource || input.sourceType,
        evidence: input.consentEvidence || 'explicit_opt_in',
        wording_version: input.consentWordingVersion || 'v1',
        actor: input.actor || 'system',
      });
    }

    if (Object.keys(updates).length > 1) {
      await db.from('email_contacts').update(updates).eq('id', contactId);
    }
  }

  // Upsert source lineage (preserves multiple students sharing one email)
  await db.from('email_contact_sources').upsert(
    {
      contact_id: contactId,
      source_type: input.sourceType,
      source_record_id: String(input.sourceRecordId),
      course_ref: input.courseRef || null,
      batch_ref: input.batchRef || null,
      student_name: input.studentName?.trim() || input.displayName?.trim() || null,
      metadata: input.metadata || {},
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: 'contact_id,source_type,source_record_id' }
  );

  return { contactId, validity };
}

export interface ImportRow {
  email: string;
  name?: string;
  courseRef?: string;
}

export async function previewContactImport(rows: ImportRow[]) {
  const seen = new Set<string>();
  const validEmails: string[] = [];
  let invalidCount = 0;
  let placeholderCount = 0;
  let duplicateInBatch = 0;

  for (const r of rows) {
    const { normalized, validity } = classifyEmail(r.email);
    if (validity === 'invalid') {
      invalidCount++;
      continue;
    }
    if (validity === 'placeholder') {
      placeholderCount++;
      continue;
    }
    if (seen.has(normalized)) {
      duplicateInBatch++;
      continue;
    }
    seen.add(normalized);
    validEmails.push(normalized);
  }

  const db = registryDatabase();
  let existingCount = 0;
  let existingUnsubscribed = 0;
  let existingSuppressed = 0;

  // Check in chunks of 200
  for (let i = 0; i < validEmails.length; i += 200) {
    const chunk = validEmails.slice(i, i + 200);
    const { data } = await db
      .from('email_contacts')
      .select('email_normalized, marketing_status, global_suppressed')
      .in('email_normalized', chunk);
    for (const row of data || []) {
      existingCount++;
      if (row.marketing_status === 'unsubscribed') existingUnsubscribed++;
      if (row.global_suppressed) existingSuppressed++;
    }
  }

  return {
    totalRows: rows.length,
    validUnique: validEmails.length,
    newContacts: validEmails.length - existingCount,
    existingContacts: existingCount,
    existingUnsubscribedPreserved: existingUnsubscribed,
    existingSuppressedPreserved: existingSuppressed,
    duplicateInBatch,
    invalidCount,
    placeholderCount,
  };
}

export async function executeContactImport(
  rows: ImportRow[],
  options: {
    sourceLabel: string;
    courseRef?: string;
    explicitMarketingConsent: boolean;
    consentEvidence?: string;
    actor: string;
  }
) {
  let imported = 0;
  let skippedInvalid = 0;
  let skippedPlaceholder = 0;
  const batchId = `imp_${Date.now()}`;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const { normalized, validity } = classifyEmail(r.email);
    if (validity === 'invalid') {
      skippedInvalid++;
      continue;
    }
    if (validity === 'placeholder') {
      skippedPlaceholder++;
      continue;
    }
    await upsertContactWithSource({
      email: normalized,
      displayName: r.name,
      studentName: r.name,
      sourceType: 'csv_import',
      sourceRecordId: `${options.sourceLabel}:${batchId}:${i}`,
      courseRef: r.courseRef || options.courseRef || null,
      explicitMarketingConsent: options.explicitMarketingConsent,
      consentSource: 'csv_import',
      consentEvidence: options.consentEvidence || `import:${options.sourceLabel}`,
      actor: options.actor,
      allowResubscribe: false, // Imports NEVER reverse an existing unsubscribe!
    });
    imported++;
  }

  return { imported, skippedInvalid, skippedPlaceholder, batchId };
}

async function fetchAllRows<T>(table: string, select: string, pageSize = 1000): Promise<T[]> {
  const db = registryDatabase();
  const all: T[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await db.from(table).select(select).range(from, from + pageSize - 1);
    if (error || !data || data.length === 0) break;
    all.push(...(data as T[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

/**
 * Backfill existing Supabase operational tables into email_contacts & email_contact_sources.
 * Creates contacts ONLY: sends zero emails, preserves existing unsubscribes.
 */
export async function syncOperationalSourcesToContacts(actor = 'registrar_sync') {
  const summary: Record<string, { scanned: number; linked: number; skipped: number }> = {};

  const track = async (
    key: string,
    items: Array<{
      email: string | null | undefined;
      name?: string | null;
      sourceType: ContactSourceType;
      sourceRecordId: string;
      courseRef?: string | null;
      batchRef?: string | null;
      explicitConsent?: boolean;
      evidence?: string;
    }>
  ) => {
    let linked = 0;
    let skipped = 0;
    for (const item of items) {
      const n = normalizeEmail(item.email);
      if (!n) {
        skipped++;
        continue;
      }
      const res = await upsertContactWithSource({
        email: n,
        displayName: item.name,
        studentName: item.name,
        sourceType: item.sourceType,
        sourceRecordId: item.sourceRecordId,
        courseRef: item.courseRef,
        batchRef: item.batchRef,
        explicitMarketingConsent: Boolean(item.explicitConsent),
        consentSource: item.explicitConsent ? 'backfill' : undefined,
        consentEvidence: item.evidence,
        actor,
        allowResubscribe: false,
      });
      if (res.contactId) linked++;
      else skipped++;
    }
    summary[key] = { scanned: items.length, linked, skipped };
  };

  const newsletters = await fetchAllRows<{ id: string | number; email: string; subscribed_at?: string }>(
    'newsletter_subscribers',
    'id,email,subscribed_at'
  );
  await track(
    'newsletter_subscribers',
    newsletters.map((r) => ({
      email: r.email,
      sourceType: 'newsletter',
      sourceRecordId: String(r.id ?? r.email),
      explicitConsent: true,
      evidence: `legacy_newsletter_subscribers:${r.subscribed_at || 'existing'}`,
    }))
  );

  const profiles = await fetchAllRows<{ id: string; email: string; full_name?: string }>('profiles', 'id,email,full_name');
  await track(
    'profiles',
    profiles.map((r) => ({
      email: r.email,
      name: r.full_name,
      sourceType: 'profile',
      sourceRecordId: String(r.id),
    }))
  );

  const enrollments = await fetchAllRows<{ id: string; email?: string; full_name?: string; batch_id?: string; deleted?: boolean }>(
    'enrollments_v2',
    'id,email,full_name,batch_id,deleted'
  );
  await track(
    'enrollments_v2',
    enrollments
      .filter((r) => !r.deleted)
      .map((r) => ({
        email: r.email,
        name: r.full_name,
        sourceType: 'enrollment',
        sourceRecordId: String(r.id),
        batchRef: r.batch_id || null,
      }))
  );

  const physicals = await fetchAllRows<{
    id: string;
    email?: string;
    full_name?: string;
    course_code?: string;
    batch_no?: string | number;
    deleted?: boolean;
  }>('physical_leads', 'id,email,full_name,course_code,batch_no,deleted');
  await track(
    'physical_leads',
    physicals
      .filter((r) => !r.deleted)
      .map((r) => ({
        email: r.email,
        name: r.full_name,
        sourceType: 'physical_lead',
        sourceRecordId: String(r.id),
        courseRef: r.course_code || null,
        batchRef: r.batch_no != null ? String(r.batch_no) : null,
      }))
  );

  const orders = await fetchAllRows<{
    id: string;
    email?: string;
    full_name?: string;
    order_name?: string;
    order_type?: string;
    deleted?: boolean;
  }>('orders_v2', 'id,email,full_name,order_name,order_type,deleted');
  await track(
    'orders_v2',
    orders
      .filter((r) => !r.deleted)
      .map((r) => ({
        email: r.email,
        name: r.full_name,
        sourceType: r.order_type === 'recording' ? 'recording_order' : 'order',
        sourceRecordId: String(r.id),
        courseRef: r.order_name || null,
      }))
  );

  const certs = await fetchAllRows<{
    id: number;
    email?: string;
    name?: string;
    syllabus_name?: string;
    deleted?: boolean;
  }>('certificates', 'id,email,name,syllabus_name,deleted');
  await track(
    'certificates',
    certs
      .filter((r) => !r.deleted)
      .map((r) => ({
        email: r.email,
        name: r.name,
        sourceType: 'certificate',
        sourceRecordId: String(r.id),
        courseRef: r.syllabus_name || null,
      }))
  );

  // Also sync confirmed Supabase Auth users (paginated)
  try {
    const db = registryDatabase();
    const authItems: Array<{ email: string; name?: string | null; sourceType: ContactSourceType; sourceRecordId: string }> = [];
    for (let page = 1; page <= 20; page++) {
      const { data: list } = await db.auth.admin.listUsers({ page, perPage: 200 });
      const users = list?.users || [];
      for (const u of users) {
        if (u.email && u.email_confirmed_at) {
          authItems.push({
            email: u.email,
            name: (u.user_metadata?.full_name as string | undefined) || (u.user_metadata?.name as string | undefined) || null,
            sourceType: 'auth_user',
            sourceRecordId: u.id,
          });
        }
      }
      if (users.length < 200) break;
    }
    await track('auth_users', authItems);
  } catch {
    summary.auth_users = { scanned: 0, linked: 0, skipped: 0 };
  }

  const inquiries = await fetchAllRows<{ id: string | number; email?: string; name?: string }>(
    'contact_inquiries',
    'id,email,name'
  );
  await track(
    'contact_inquiries',
    inquiries.map((r) => ({
      email: r.email,
      name: r.name,
      sourceType: 'contact_inquiry',
      sourceRecordId: String(r.id),
    }))
  );

  return summary;
}
