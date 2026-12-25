import 'server-only';
import crypto from 'node:crypto';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { registryDatabase } from '@/lib/certificate-registry';
import { getEmailSettings } from './engine';
import { sendViaProvider, type EmailProviderName, type ProviderAttachment } from './providers';
import { renderBrandedEmail } from './design-system';
import { plainTextToSafeHtml } from './composer-copy';
import { recordEmailFailure } from './failures-server';
import {
  buildThreadKey,
  classifyAttachmentCandidate,
  detectPaymentScreenshotSignal,
  extractAliasMatch,
  normalizeContentId,
  sanitizeInboxHtml,
  type InboxAttachmentMeta,
  type OfficialMailboxAlias,
} from './inbox-utils';

export function isGmailImapConfigured(): boolean {
  return Boolean(process.env.GMAIL_IMAP_PASSWORD && process.env.GMAIL_IMAP_PASSWORD.trim().length >= 8);
}

export function getGmailImapUser(): string {
  return (process.env.GMAIL_IMAP_USER || 'infogyanhubofficial@gmail.com').trim();
}

function extractAddressList(addrObj: any): string[] {
  if (!addrObj) return [];
  const list = Array.isArray(addrObj) ? addrObj : [addrObj];
  const out: string[] = [];
  for (const item of list) {
    if (Array.isArray(item?.value)) {
      for (const v of item.value) {
        if (v?.address) out.push(String(v.address).trim().toLowerCase());
      }
    } else if (typeof item?.text === 'string') {
      const m = item.text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi);
      if (m) out.push(...m.map((x: string) => x.toLowerCase()));
    } else if (typeof item === 'string') {
      const m = item.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi);
      if (m) out.push(...m.map((x: string) => x.toLowerCase()));
    }
  }
  return Array.from(new Set(out));
}

function getHeaderStrings(headers: Map<string, any> | undefined, keys: string[]): string[] {
  if (!headers) return [];
  const out: string[] = [];
  for (const k of keys) {
    const val = headers.get(k);
    if (!val) continue;
    if (typeof val === 'string') out.push(val);
    else if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string') out.push(item);
        else if (item?.text) out.push(String(item.text));
      }
    } else if (val?.text) {
      out.push(String(val.text));
    }
  }
  return out;
}

async function processParsedAttachments(
  db: ReturnType<typeof registryDatabase>,
  parsedAttachments: any[] | undefined
): Promise<InboxAttachmentMeta[]> {
  const savedAttachments: InboxAttachmentMeta[] = [];
  for (const att of parsedAttachments || []) {
    const ct = String(att.contentType || 'application/octet-stream').trim().toLowerCase();
    const contentBuf: Buffer | undefined = Buffer.isBuffer(att.content) ? att.content : undefined;
    const rawSize = Number(att.size ?? contentBuf?.length ?? 0);
    const contentId = normalizeContentId(att.cid || att.contentId);
    const isInline =
      String(att.contentDisposition || '').toLowerCase() === 'inline' || Boolean(contentId);

    const extFromMime =
      ct === 'image/jpeg'
        ? 'jpg'
        : ct === 'image/png'
        ? 'png'
        : ct === 'image/webp'
        ? 'webp'
        : ct === 'image/gif'
        ? 'gif'
        : ct === 'application/pdf'
        ? 'pdf'
        : 'bin';
    const rawName = String(att.filename || (isInline ? `inline-image.${extFromMime}` : `attachment.${extFromMime}`));
    const safeName = rawName.replace(/[^a-z0-9._-]/gi, '_').slice(0, 90) || `attachment.${extFromMime}`;

    const check = classifyAttachmentCandidate({ filename: safeName, contentType: ct, size: rawSize });
    if (!check.allowed) {
      savedAttachments.push({
        filename: safeName,
        contentType: ct,
        size: rawSize,
        storagePath: null,
        contentId,
        isInline,
        status: check.status,
        reason: check.reason,
      });
      continue;
    }

    if (!contentBuf || contentBuf.length === 0) continue;

    const storagePath = `inbox/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}-${safeName}`;
    const { error: upErr } = await db.storage
      .from('email-inbox-attachments')
      .upload(storagePath, contentBuf, { contentType: ct, upsert: false });

    if (!upErr) {
      savedAttachments.push({
        filename: safeName,
        contentType: ct,
        size: contentBuf.length,
        storagePath,
        contentId,
        isInline,
        status: 'stored',
        reason: null,
      });
    } else {
      savedAttachments.push({
        filename: safeName,
        contentType: ct,
        size: contentBuf.length,
        storagePath: null,
        contentId,
        isInline,
        status: 'upload_failed',
        reason: 'Attachment upload to private storage failed. Click Check Attachments to retry.',
      });
    }
  }
  return savedAttachments;
}

/**
 * Re-fetches attachments & inline images for already-synced Inbox messages that
 * were imported before rich attachment/inline support — updates existing rows in
 * place and NEVER inserts duplicate messages.
 */
async function backfillAttachmentsWithClient(
  client: ImapFlow,
  db: ReturnType<typeof registryDatabase>,
  options?: { threadKey?: string; limit?: number }
): Promise<{ checked: number; updated: number }> {
  const limit = Math.min(20, Math.max(1, options?.limit ?? 8));
  let q = db
    .from('email_inbox_messages')
    .select('id, gmail_folder, gmail_uid, subject, body_text, attachments')
    .not('gmail_uid', 'is', null)
    .in('gmail_folder', ['INBOX', '[Gmail]/Sent Mail'])
    .order('received_at', { ascending: false })
    .limit(limit);

  if (options?.threadKey) {
    q = q.eq('thread_key', options.threadKey);
  } else {
    q = q.is('attachments_synced_at', null);
  }

  const { data: rows } = await q;
  const targets = (rows || []).filter((r: any) => {
    const existingAtts = Array.isArray(r.attachments) ? r.attachments : [];
    // Re-fetch when explicitly requested for a thread without stored attachments, or when never checked
    return existingAtts.length === 0 || existingAtts.some((a: any) => a?.status === 'upload_failed');
  });

  if (targets.length === 0) return { checked: 0, updated: 0 };

  const byFolder = new Map<string, any[]>();
  for (const r of targets) {
    const folder = String(r.gmail_folder || 'INBOX');
    const arr = byFolder.get(folder) || [];
    arr.push(r);
    byFolder.set(folder, arr);
  }

  let checked = 0;
  let updated = 0;
  const nowIso = new Date().toISOString();

  for (const [folder, folderRows] of byFolder.entries()) {
    try {
      const lock = await client.getMailboxLock(folder);
      try {
        const uids = folderRows.map((r) => Number(r.gmail_uid)).filter((u) => Number.isFinite(u) && u > 0);
        const byUid = new Map<number, any>();
        for (const r of folderRows) byUid.set(Number(r.gmail_uid), r);

        if (uids.length > 0) {
          for await (const msg of client.fetch(uids, { uid: true, source: true }, { uid: true })) {
            const row = byUid.get(Number(msg.uid));
            if (!row || !msg.source) continue;
            checked++;
            const parsed = await simpleParser(msg.source);
            const savedAttachments = await processParsedAttachments(db, parsed.attachments);
            const sanitizedHtml = sanitizeInboxHtml(typeof parsed.html === 'string' ? parsed.html : '').slice(0, 120_000);
            const hasPaySignal = detectPaymentScreenshotSignal({
              subject: row.subject,
              bodyText: row.body_text,
              attachments: savedAttachments.filter((a) => a.status === 'stored'),
            });

            const patch: Record<string, any> = {
              attachments_synced_at: nowIso,
            };
            if (savedAttachments.length > 0) {
              patch.attachments = savedAttachments;
              if (sanitizedHtml) patch.body_html_sanitized = sanitizedHtml;
              if (hasPaySignal) patch.has_payment_screenshot = true;
              updated++;
            }
            await db.from('email_inbox_messages').update(patch).eq('id', row.id);
          }
        }
        // Mark any expunged UIDs as checked so we don't repeatedly re-query them
        for (const r of folderRows) {
          if (!r.attachments_synced_at) {
            await db
              .from('email_inbox_messages')
              .update({ attachments_synced_at: nowIso })
              .eq('id', r.id)
              .is('attachments_synced_at', null);
          }
        }
      } finally {
        lock.release();
      }
    } catch {
      // Non-fatal: continue with other folders
    }
  }

  return { checked, updated };
}

export async function backfillMissingInboxAttachments(options?: {
  threadKey?: string;
  limit?: number;
}): Promise<{ ok: boolean; checked: number; updated: number; error?: string }> {
  if (!isGmailImapConfigured()) {
    return { ok: false, checked: 0, updated: 0, error: 'Gmail IMAP is not configured.' };
  }
  const db = registryDatabase();
  const client = new ImapFlow({
    host: 'imap.gmail.com',
    port: 993,
    secure: true,
    auth: { user: getGmailImapUser(), pass: process.env.GMAIL_IMAP_PASSWORD!.trim() },
    logger: false,
    connectionTimeout: 10_000,
    greetingTimeout: 8_000,
    socketTimeout: 15_000,
  });
  try {
    await client.connect();
    const res = await backfillAttachmentsWithClient(client, db, options);
    return { ok: true, ...res };
  } catch (err: unknown) {
    return { ok: false, checked: 0, updated: 0, error: err instanceof Error ? err.message : 'IMAP backfill failed' };
  } finally {
    await client.logout().catch(() => {});
  }
}

/**
 * Bounded, incremental Gmail IMAP sync strictly scoped to admin@gyanhub.com.np and info@gyanhub.com.np.
 * Unrelated personal Gmail messages are ignored and never persisted.
 */
export async function syncGmailInbox(options?: { maxPerFolder?: number }): Promise<{
  ok: boolean;
  configured: boolean;
  imported: number;
  skippedPersonal: number;
  duplicates: number;
  folders: Record<string, { imported: number; lastUid: number; error?: string }>;
  message?: string;
}> {
  if (!isGmailImapConfigured()) {
    return {
      ok: true,
      configured: false,
      imported: 0,
      skippedPersonal: 0,
      duplicates: 0,
      folders: {},
      message: 'Gmail IMAP App Password (GMAIL_IMAP_PASSWORD) is not configured in Vercel yet.',
    };
  }

  const db = registryDatabase();
  const maxPerFolder = Math.min(30, Math.max(5, options?.maxPerFolder ?? 20));
  const user = getGmailImapUser();
  const pass = process.env.GMAIL_IMAP_PASSWORD!.trim();

  const client = new ImapFlow({
    host: 'imap.gmail.com',
    port: 993,
    secure: true,
    auth: { user, pass },
    logger: false,
    connectionTimeout: 10_000,
    greetingTimeout: 8_000,
    socketTimeout: 15_000,
  });

  let importedTotal = 0;
  let skippedPersonal = 0;
  let duplicates = 0;
  const folderResults: Record<string, { imported: number; lastUid: number; error?: string }> = {};

  try {
    await client.connect();
  } catch (connErr: unknown) {
    const errMsg = connErr instanceof Error ? connErr.message : 'IMAP connection failed';
    await recordEmailFailure({
      stage: 'gmail_sync_failure',
      sourcePage: 'Gmail Inbox Sync',
      recipientEmail: user,
      subject: 'Gmail IMAP Connection',
      rawError: errMsg,
    });
    await db.from('email_inbox_sync_state').upsert({
      folder: 'INBOX',
      last_synced_at: new Date().toISOString(),
      last_status: 'error',
      last_error: errMsg.slice(0, 300),
      updated_at: new Date().toISOString(),
    });
    return {
      ok: false,
      configured: true,
      imported: 0,
      skippedPersonal: 0,
      duplicates: 0,
      folders: { INBOX: { imported: 0, lastUid: 0, error: errMsg } },
      message: errMsg,
    };
  }

  try {

    const targetFolders = ['INBOX', '[Gmail]/Sent Mail'];
    for (const folder of targetFolders) {
      let folderImported = 0;
      let highestUid = 0;

      try {
        const { data: stateRow } = await db
          .from('email_inbox_sync_state')
          .select('last_uid, uid_validity')
          .eq('folder', folder)
          .maybeSingle();
        let prevLastUid = Number(stateRow?.last_uid ?? 0);
        const prevUidValidity = stateRow?.uid_validity ? Number(stateRow.uid_validity) : null;
        highestUid = prevLastUid;

        const lock = await client.getMailboxLock(folder);
        let currentUidValidity: number | null = prevUidValidity;
        try {
          const mailboxAny = client.mailbox as any;
          const exists = mailboxAny ? Number(mailboxAny.exists ?? 0) : 0;
          if (mailboxAny?.uidValidity != null) {
            currentUidValidity = Number(mailboxAny.uidValidity);
            // If Gmail rotated UIDVALIDITY, reset last_uid so no messages are silently missed
            if (prevUidValidity != null && currentUidValidity !== prevUidValidity) {
              prevLastUid = 0;
              highestUid = 0;
            }
          }
          if (exists === 0) {
            folderResults[folder] = { imported: 0, lastUid: highestUid };
            continue;
          }

          // Reconcile Gmail \Seen read flags for any currently-unread messages in this folder
          if (folder === 'INBOX') {
            const { data: localUnread } = await db
              .from('email_inbox_messages')
              .select('id, gmail_uid')
              .eq('gmail_folder', folder)
              .eq('is_read', false)
              .not('gmail_uid', 'is', null)
              .limit(50);
            const unreadUids = (localUnread || [])
              .map((r: any) => Number(r.gmail_uid))
              .filter((u: number) => Number.isFinite(u) && u > 0);
            if (unreadUids.length > 0) {
              try {
                for await (const flagMsg of client.fetch(unreadUids, { uid: true, flags: true }, { uid: true })) {
                  if (flagMsg.flags?.has('\\Seen')) {
                    const match = (localUnread || []).find((r: any) => Number(r.gmail_uid) === Number(flagMsg.uid));
                    if (match) {
                      await db.from('email_inbox_messages').update({ is_read: true }).eq('id', match.id);
                    }
                  }
                }
              } catch {
                // Non-fatal: UID may have been expunged/deleted in Gmail
              }
            }
          }

          // Fetch only new UIDs since last_uid, or the latest `maxPerFolder` messages on initial sync
          let uids: number[] = [];
          if (prevLastUid > 0) {
            const found = await client.search({ uid: `${prevLastUid + 1}:*` }, { uid: true });
            uids = (Array.isArray(found) ? found : []).filter((u) => u > prevLastUid).slice(-maxPerFolder);
          } else {
            const startSeq = Math.max(1, exists - maxPerFolder + 1);
            for await (const m of client.fetch(`${startSeq}:${exists}`, { uid: true })) {
              if (m.uid) uids.push(m.uid);
            }
          }

          if (uids.length > 0) {
            for await (const msg of client.fetch(uids, { uid: true, source: true, flags: true }, { uid: true })) {
              const uid = Number(msg.uid || 0);
              if (uid > highestUid) highestUid = uid;
              if (!msg.source) continue;

              const parsed = await simpleParser(msg.source);
              const fromList = extractAddressList(parsed.from);
              const toList = extractAddressList(parsed.to);
              const ccList = extractAddressList(parsed.cc);
              const replyToList = extractAddressList(parsed.replyTo);
              const deliveredTo = getHeaderStrings(parsed.headers, [
                'delivered-to',
                'x-original-to',
                'x-forwarded-to',
                'envelope-to',
              ]);

              const aliasCheck = extractAliasMatch({
                from: fromList,
                to: toList,
                cc: ccList,
                deliveredTo,
                replyTo: replyToList,
              });

              if (!aliasCheck.matched || !aliasCheck.alias) {
                skippedPersonal++;
                continue;
              }

              const direction: 'inbound' | 'outbound' =
                folder === '[Gmail]/Sent Mail' ? 'outbound' : aliasCheck.direction;
              const fromEmail = fromList[0] || user;
              const fromName =
                parsed.from?.value?.[0]?.name ||
                (direction === 'outbound' ? 'GyanHub' : fromEmail.split('@')[0]);
              const counterpartyEmail =
                direction === 'outbound' ? toList[0] || '' : fromEmail;

              const messageIdHeader =
                (parsed.messageId || '').trim() ||
                `<imap-${folder.replace(/[^a-z0-9]/gi, '')}-${uid}@gyanhub.local>`;

              const inReplyTo = parsed.inReplyTo ? String(parsed.inReplyTo).trim() : null;
              const referencesHeader = Array.isArray(parsed.references)
                ? parsed.references.join(' ')
                : parsed.references
                ? String(parsed.references)
                : null;
              const subject = (parsed.subject || '(No subject)').trim().slice(0, 300);
              const bodyText = (parsed.text || '').trim().slice(0, 60_000);
              const bodyHtmlSanitized = sanitizeInboxHtml(
                typeof parsed.html === 'string' ? parsed.html : ''
              ).slice(0, 120_000);
              const snippet = (bodyText || subject).replace(/\s+/g, ' ').slice(0, 180);

              const threadKey = buildThreadKey({
                references: referencesHeader,
                inReplyTo,
                messageId: messageIdHeader,
                subject,
                counterpartyEmail,
              });

              // Upload allowed image/PDF attachments & inline images (<= 10MB) to private Storage bucket,
              // and record metadata notices for oversized/disallowed attachments without storing them.
              const savedAttachments = await processParsedAttachments(db, parsed.attachments);

              const hasPaymentScreenshot =
                direction === 'inbound' &&
                detectPaymentScreenshotSignal({
                  subject,
                  bodyText,
                  attachments: savedAttachments.filter((a) => a.status === 'stored'),
                });

              // Match counterparty email to latest active booking & contact (unmatched mail still saved!)
              let linkedOrderId: string | null = null;
              let linkedContactId: string | null = null;
              let linkedStudentName: string | null = null;
              let linkedCourseName: string | null = null;
              if (counterpartyEmail) {
                const [{ data: ord }, { data: contact }] = await Promise.all([
                  db
                    .from('orders_v2')
                    .select('id, full_name, order_name')
                    .eq('deleted', false)
                    .ilike('email', counterpartyEmail)
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .maybeSingle(),
                  db
                    .from('email_contacts')
                    .select('id, display_name')
                    .eq('email_normalized', counterpartyEmail.toLowerCase())
                    .maybeSingle(),
                ]);
                if (ord) {
                  linkedOrderId = ord.id;
                  linkedStudentName = ord.full_name || null;
                  linkedCourseName = ord.order_name || null;
                }
                if (contact) {
                  linkedContactId = contact.id;
                  if (!linkedStudentName) linkedStudentName = contact.display_name || null;
                }
              }

              const receivedAt =
                parsed.date && Number.isFinite(parsed.date.getTime())
                  ? parsed.date.toISOString()
                  : new Date().toISOString();

              const isAutomatedReport =
                /^(?:noreply|no-reply|donotreply|dmarc|mailer-daemon|postmaster)[@._-]/i.test(fromEmail) ||
                /\bdmarc\b/i.test(fromEmail) ||
                /^report domain:/i.test(subject);

              const { data: insertedRows, error: insErr } = await db
                .from('email_inbox_messages')
                .upsert(
                  {
                    gmail_uid: uid,
                    gmail_folder: folder,
                    message_id_header: messageIdHeader,
                    in_reply_to: inReplyTo,
                    references_header: referencesHeader,
                    thread_key: threadKey,
                    direction,
                    mailbox_alias: aliasCheck.alias,
                    from_email: fromEmail,
                    from_name: fromName,
                    to_emails: toList,
                    cc_emails: ccList,
                    subject,
                    snippet,
                    body_text: bodyText,
                    body_html_sanitized: bodyHtmlSanitized || null,
                    received_at: receivedAt,
                    is_read: direction === 'outbound' || Boolean(msg.flags?.has('\\Seen')),
                    is_archived: false,
                    needs_reply: direction === 'inbound' && !isAutomatedReport,
                    has_payment_screenshot: hasPaymentScreenshot,
                    attachments: savedAttachments,
                    attachments_synced_at: new Date().toISOString(),
                    linked_order_id: linkedOrderId,
                    linked_contact_id: linkedContactId,
                    linked_student_name: linkedStudentName,
                    linked_course_name: linkedCourseName,
                  },
                  { onConflict: 'message_id_header', ignoreDuplicates: true }
                )
                .select('id');

              if (insErr) {
                if (insErr.code === '23505') duplicates++;
              } else if (!insertedRows || insertedRows.length === 0) {
                duplicates++;
              } else {
                folderImported++;
                importedTotal++;
                // If this is an outbound reply, clear needs_reply on earlier inbound messages in the thread
                if (direction === 'outbound') {
                  await db
                    .from('email_inbox_messages')
                    .update({ needs_reply: false })
                    .eq('thread_key', threadKey)
                    .eq('direction', 'inbound');
                }
              }
            }
          }
        } finally {
          lock.release();
        }

        await db.from('email_inbox_sync_state').upsert({
          folder,
          last_uid: highestUid,
          ...(currentUidValidity != null ? { uid_validity: currentUidValidity } : {}),
          last_synced_at: new Date().toISOString(),
          last_status: 'ok',
          last_error: null,
          imported_count: folderImported,
          updated_at: new Date().toISOString(),
        });
        folderResults[folder] = { imported: folderImported, lastUid: highestUid };
      } catch (folderErr: unknown) {
        const errMsg = folderErr instanceof Error ? folderErr.message : 'Folder sync failed';
        await recordEmailFailure({
          stage: 'gmail_sync_failure',
          sourcePage: 'Gmail Inbox Sync',
          recipientEmail: user,
          subject: `Gmail Folder Sync (${folder})`,
          rawError: errMsg,
        });
        await db.from('email_inbox_sync_state').upsert({
          folder,
          last_uid: highestUid,
          last_synced_at: new Date().toISOString(),
          last_status: 'error',
          last_error: errMsg.slice(0, 300),
          updated_at: new Date().toISOString(),
        });
        folderResults[folder] = { imported: folderImported, lastUid: highestUid, error: errMsg };
      }
    }
    // Also run a bounded pass to backfill missing attachments/inline images on already-synced messages (zero duplicates)
    await backfillAttachmentsWithClient(client, db, { limit: 8 }).catch(() => {});
  } finally {
    await client.logout().catch(() => {});
  }

  return {
    ok: true,
    configured: true,
    imported: importedTotal,
    skippedPersonal,
    duplicates,
    folders: folderResults,
  };
}

/**
 * Send a threaded reply from the Dashboard through the existing quota guard & email_jobs pipeline.
 * Sends from the exact official alias (`admin@gyanhub.com.np` or `info@gyanhub.com.np`) that
 * the student wrote to, setting proper In-Reply-To and References headers.
 */
export async function sendThreadedInboxReply(input: {
  threadKey: string;
  toEmail: string;
  toName?: string | null;
  fromAlias: OfficialMailboxAlias;
  subject: string;
  replyText: string;
  inReplyTo?: string | null;
  references?: string | null;
  linkedOrderId?: string | null;
  linkedContactId?: string | null;
  attachments?: ProviderAttachment[];
  repliedBy?: string;
}): Promise<{ ok: boolean; jobId?: string; providerMessageId?: string | null; error?: string }> {
  const db = registryDatabase();
  const settings = await getEmailSettings();

  if (!settings.global_enabled && !settings.test_mode) {
    return { ok: false, error: 'Global email sending is disabled in Settings.' };
  }

  const normalizedTo = input.toEmail.trim().toLowerCase();
  const allowlist = new Set((settings.test_allowlist || []).map((e) => e.trim().toLowerCase()));
  if (settings.test_mode && !allowlist.has(normalizedTo)) {
    return { ok: false, error: 'Blocked by test_mode allowlist. Disable test mode or use allowlisted address.' };
  }

  const provider: EmailProviderName = input.fromAlias === 'info@gyanhub.com.np' ? 'brevo' : 'resend';
  const now = new Date();
  const dayKey = now.toISOString().slice(0, 10);
  const monthKey = now.toISOString().slice(0, 7);
  const dailyCap = provider === 'resend' ? settings.resend_daily_cap : settings.brevo_daily_cap;
  const monthlyCap = provider === 'resend' ? settings.resend_monthly_cap : settings.brevo_monthly_cap;

  const { data: reserved } = await db.rpc('reserve_email_quota', {
    p_provider: provider,
    p_day_key: dayKey,
    p_month_key: monthKey,
    p_daily_cap: dailyCap,
    p_monthly_cap: monthlyCap,
  });

  if (!reserved) {
    return { ok: false, error: `${provider} daily/monthly free quota cap reached.` };
  }

  const replySubject = /^re:/i.test(input.subject.trim())
    ? input.subject.trim()
    : `Re: ${input.subject.trim()}`;

  const rendered = renderBrandedEmail({
    subjectTemplate: replySubject,
    htmlBodyTemplate: plainTextToSafeHtml(input.replyText.trim()),
    textBodyTemplate: input.replyText.trim(),
    preheaderTemplate: input.replyText.trim().slice(0, 120),
    badgeText: 'Reply',
    badgeTone: 'navy',
    senderType: 'transactional',
    includeActivityDisclaimer: false,
    variables: {},
  });

  const fromHeader =
    input.fromAlias === 'info@gyanhub.com.np'
      ? settings.from_marketing || 'GyanHub <info@gyanhub.com.np>'
      : settings.from_transactional || 'GyanHub <admin@gyanhub.com.np>';

  const idempKey = `inbox_reply:${input.threadKey}:${Date.now()}`;
  const refs = [input.references, input.inReplyTo].filter(Boolean).join(' ').trim() || undefined;

  const result = await sendViaProvider({
    provider,
    from: fromHeader,
    to: normalizedTo,
    toName: input.toName || undefined,
    replyTo: input.fromAlias,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    idempotencyKey: idempKey,
    inReplyTo: input.inReplyTo || undefined,
    references: refs,
    attachments: input.attachments,
    tags: ['inbox_reply'],
  });

  const nowIso = new Date().toISOString();

  // Persist into email_jobs + email_deliveries (single authoritative audit trail)
  const { data: jobRow } = await db
    .from('email_jobs')
    .insert({
      idempotency_key: idempKey,
      contact_id: input.linkedContactId || null,
      recipient_email: normalizedTo,
      recipient_name: input.toName || null,
      purpose: 'transactional',
      provider,
      template_slug: 'inbox_reply',
      template_version: 1,
      priority: 10,
      status: result.outcome === 'accepted' ? 'sent' : 'failed',
      subject: rendered.subject,
      html_body: rendered.html,
      text_body: rendered.text,
      variables: { thread_key: input.threadKey, reply_from: input.fromAlias },
      source_event_type: 'inbox_reply',
      source_event_id: input.linkedOrderId || null,
      initiated_by: input.repliedBy || 'Registrar (Inbox)',
      provider_message_id: result.providerMessageId,
      sent_at: result.outcome === 'accepted' ? nowIso : null,
      last_error: result.error,
      scheduled_at: nowIso,
      next_attempt_at: nowIso,
    })
    .select('id')
    .single();

  if (jobRow?.id) {
    await db.from('email_deliveries').insert({
      job_id: jobRow.id,
      provider,
      provider_message_id: result.providerMessageId,
      event_type: result.outcome === 'accepted' ? 'accepted' : 'failed',
      recipient_email: normalizedTo,
      http_status: result.httpStatus,
      detail: result.error,
    });
  }

  if (result.outcome !== 'accepted') {
    await recordEmailFailure({
      jobId: jobRow?.id || null,
      orderId: input.linkedOrderId || null,
      stage: result.outcome === 'uncertain' ? 'uncertain' : 'provider_rejected',
      sourcePage: 'Inbox Reply',
      recipientEmail: normalizedTo,
      recipientName: input.toName || null,
      subject: rendered.subject,
      templateSlug: 'inbox_reply',
      provider,
      rawError: result.error || 'Provider rejected reply',
      status: result.outcome,
    });
    return { ok: false, error: result.error || 'Provider rejected reply' };
  }

  // Record outbound reply directly in email_inbox_messages & clear needs_reply on thread
  const outboundMessageId = result.providerMessageId
    ? `<${result.providerMessageId.replace(/^<|>$/g, '')}@gyanhub.com.np>`
    : `<reply-${crypto.randomUUID()}@gyanhub.com.np>`;

  await db.from('email_inbox_messages').insert({
    gmail_folder: 'DASHBOARD_SENT',
    message_id_header: outboundMessageId,
    in_reply_to: input.inReplyTo || null,
    references_header: refs || null,
    thread_key: input.threadKey,
    direction: 'outbound',
    mailbox_alias: input.fromAlias,
    from_email: input.fromAlias,
    from_name: 'GyanHub',
    to_emails: [normalizedTo],
    subject: rendered.subject,
    snippet: input.replyText.trim().replace(/\s+/g, ' ').slice(0, 180),
    body_text: input.replyText.trim(),
    body_html_sanitized: rendered.html,
    received_at: nowIso,
    is_read: true,
    is_archived: false,
    needs_reply: false,
    has_payment_screenshot: false,
    attachments: (input.attachments || []).map((a) => ({
      filename: a.filename,
      contentType: a.contentType || 'application/octet-stream',
      size: Math.round((a.contentBase64.length * 3) / 4),
    })),
    linked_order_id: input.linkedOrderId || null,
    linked_contact_id: input.linkedContactId || null,
    email_job_id: jobRow?.id || null,
  });

  await db
    .from('email_inbox_messages')
    .update({ needs_reply: false, is_read: true })
    .eq('thread_key', input.threadKey)
    .eq('direction', 'inbound');

  return { ok: true, jobId: jobRow?.id, providerMessageId: result.providerMessageId };
}
