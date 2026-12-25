import 'server-only';
import { registryDatabase } from '@/lib/certificate-registry';
import { isGmailImapConfigured } from './inbox-sync';

export interface OfficialInboxThreadSummary {
  threadKey: string;
  subject: string;
  mailboxAlias: 'admin@gyanhub.com.np' | 'info@gyanhub.com.np';
  counterpartyEmail: string;
  counterpartyName: string;
  snippet: string;
  lastAt: string;
  unreadCount: number;
  messageCount: number;
  attachmentCount: number;
  needsReply: boolean;
  hasPaymentScreenshot: boolean;
  isArchived: boolean;
  linkedOrderId: string | null;
  linkedContactId: string | null;
  linkedStudentName: string | null;
  linkedCourseName: string | null;
}

export interface OfficialInboxCounts {
  /** Unread active threads (badge on Inbox tab & Unread filter) */
  unread: number;
  /** Unread active threads needing reply (badge on Needs Reply filter) */
  needsReply: number;
  /** Unread active threads with payment screenshots (badge on Payment Screenshots filter) */
  paymentScreenshots: number;
  /** Total active threads needing reply (including opened ones, NOT used as an alert badge) */
  needsReplyTotal: number;
  /** Total active threads with payment screenshots (NOT used as an alert badge) */
  paymentScreenshotsTotal: number;
  totalActive: number;
}

/**
 * Single authoritative query & thread aggregator shared by BOTH `inbox_counts`
 * and `inbox_threads` so EVERY alert badge reflects UNOPENED (unread) items only:
 * - Opening a thread marks it read -> alert badges drop immediately.
 * - Opening does NOT clear `needs_reply` -> the thread remains in the Needs Reply
 *   filter until a reply is sent.
 * - A new incoming reply marks the thread unread again -> alert badges increment.
 */
export async function loadOfficialInboxState(options?: {
  filter?: string;
  q?: string;
  page?: number;
  pageSize?: number;
  countsOnly?: boolean;
}): Promise<{
  threads: OfficialInboxThreadSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  counts: OfficialInboxCounts;
  imapConfigured: boolean;
  syncStates: any[];
}> {
  const db = registryDatabase();
  const filter = options?.filter || 'all';
  const q = (options?.q || '').trim().toLowerCase();
  const page = Math.max(1, Number(options?.page || 1));
  const pageSize = Math.min(50, Math.max(5, Number(options?.pageSize || 20)));

  const selectCols =
    'id, thread_key, mailbox_alias, direction, from_email, from_name, to_emails, subject, snippet, received_at, is_read, is_archived, needs_reply, has_payment_screenshot, attachments, linked_order_id, linked_contact_id, linked_student_name, linked_course_name';

  // Fetch recent messages + ALWAYS include any unread/non-archived messages so unread threads are never truncated by limits
  const [{ data: recentMsgs, error: mErr }, { data: unreadMsgs }, { data: syncStates }] = await Promise.all([
    db
      .from('email_inbox_messages')
      .select(selectCols)
      .order('received_at', { ascending: false })
      .limit(1000),
    db
      .from('email_inbox_messages')
      .select(selectCols)
      .eq('is_read', false)
      .eq('is_archived', false)
      .order('received_at', { ascending: false })
      .limit(200),
    db.from('email_inbox_sync_state').select('*').order('folder', { ascending: true }),
  ]);

  if (mErr) {
    return {
      threads: [],
      total: 0,
      page,
      pageSize,
      totalPages: 1,
      counts: {
        unread: 0,
        needsReply: 0,
        paymentScreenshots: 0,
        needsReplyTotal: 0,
        paymentScreenshotsTotal: 0,
        totalActive: 0,
      },
      imapConfigured: isGmailImapConfigured(),
      syncStates: [],
    };
  }

  // Merge and deduplicate by message ID (maintaining received_at DESC order)
  const seenMsgIds = new Set<string>();
  const allMsgs: any[] = [];
  for (const m of [...(recentMsgs || []), ...(unreadMsgs || [])]) {
    if (!m?.id || seenMsgIds.has(String(m.id))) continue;
    seenMsgIds.add(String(m.id));
    allMsgs.push(m);
  }
  allMsgs.sort((a, b) => String(b.received_at || '').localeCompare(String(a.received_at || '')));

  const threadMap = new Map<string, OfficialInboxThreadSummary>();
  for (const m of allMsgs) {
    const key = String(m.thread_key);
    const partyEmail =
      m.direction === 'outbound'
        ? (Array.isArray(m.to_emails) && m.to_emails[0]) || m.from_email
        : m.from_email;
    const partyName =
      m.direction === 'outbound'
        ? m.linked_student_name || partyEmail
        : m.from_name || m.linked_student_name || partyEmail;
    const msgAttCount = Array.isArray(m.attachments) ? m.attachments.length : 0;

    const existing = threadMap.get(key);
    if (!existing) {
      threadMap.set(key, {
        threadKey: key,
        subject: m.subject || '(No subject)',
        mailboxAlias: m.mailbox_alias === 'info@gyanhub.com.np' ? 'info@gyanhub.com.np' : 'admin@gyanhub.com.np',
        counterpartyEmail: partyEmail || '',
        counterpartyName: partyName || partyEmail || 'Unknown',
        snippet: m.snippet || '',
        lastAt: m.received_at,
        unreadCount: m.is_read ? 0 : 1,
        messageCount: 1,
        attachmentCount: msgAttCount,
        needsReply: Boolean(m.needs_reply),
        hasPaymentScreenshot: Boolean(m.has_payment_screenshot),
        isArchived: Boolean(m.is_archived),
        linkedOrderId: m.linked_order_id || null,
        linkedContactId: m.linked_contact_id || null,
        linkedStudentName: m.linked_student_name || null,
        linkedCourseName: m.linked_course_name || null,
      });
    } else {
      existing.messageCount++;
      existing.attachmentCount += msgAttCount;
      if (!m.is_read) existing.unreadCount++;
      if (m.needs_reply) existing.needsReply = true;
      if (m.has_payment_screenshot) existing.hasPaymentScreenshot = true;
      // A thread is archived ONLY when EVERY message in the thread is archived
      existing.isArchived = existing.isArchived && Boolean(m.is_archived);
      if (!existing.linkedOrderId && m.linked_order_id) existing.linkedOrderId = m.linked_order_id;
      if (!existing.linkedContactId && m.linked_contact_id) existing.linkedContactId = m.linked_contact_id;
      if (!existing.linkedStudentName && m.linked_student_name) existing.linkedStudentName = m.linked_student_name;
      if (!existing.linkedCourseName && m.linked_course_name) existing.linkedCourseName = m.linked_course_name;
    }
  }

  const allThreads = Array.from(threadMap.values());
  const nonArchived = allThreads.filter((t) => !t.isArchived);
  const counts: OfficialInboxCounts = {
    unread: nonArchived.filter((t) => t.unreadCount > 0).length,
    needsReply: nonArchived.filter((t) => t.needsReply && t.unreadCount > 0).length,
    paymentScreenshots: nonArchived.filter((t) => t.hasPaymentScreenshot && t.unreadCount > 0).length,
    needsReplyTotal: nonArchived.filter((t) => t.needsReply).length,
    paymentScreenshotsTotal: nonArchived.filter((t) => t.hasPaymentScreenshot).length,
    totalActive: nonArchived.length,
  };

  if (options?.countsOnly) {
    return {
      threads: [],
      total: 0,
      page: 1,
      pageSize,
      totalPages: 1,
      counts,
      imapConfigured: isGmailImapConfigured(),
      syncStates: syncStates || [],
    };
  }

  const filtered = allThreads.filter((t) => {
    if (filter === 'archived') {
      if (!t.isArchived) return false;
    } else {
      if (t.isArchived) return false;
      if (filter === 'unread' && t.unreadCount === 0) return false;
      if (filter === 'needs_reply' && !t.needsReply) return false;
      if (filter === 'payment_screenshots' && !t.hasPaymentScreenshot) return false;
    }
    if (q) {
      const hay = `${t.subject} ${t.counterpartyEmail} ${t.counterpartyName} ${t.snippet} ${t.mailboxAlias} ${t.linkedCourseName || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => String(b.lastAt || '').localeCompare(String(a.lastAt || '')));

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const pagedThreads = filtered.slice((page - 1) * pageSize, page * pageSize);

  return {
    threads: pagedThreads,
    total,
    page,
    pageSize,
    totalPages,
    counts,
    imapConfigured: isGmailImapConfigured(),
    syncStates: syncStates || [],
  };
}
