/**
 * Pure, unit-testable helpers for Gmail IMAP Inbox filtering, HTML sanitization,
 * threading, and payment-screenshot flagging.
 *
 * SECURITY INVARIANTS:
 * 1. ONLY import emails involving admin@gyanhub.com.np or info@gyanhub.com.np.
 *    Unrelated personal Gmail mail is NEVER imported.
 * 2. Incoming HTML is strictly sanitized AND rendered inside <iframe sandbox="">.
 * 3. Payment screenshot detection ONLY adds a review flag — NEVER marks an order paid.
 */

export const OFFICIAL_MAILBOX_ALIASES = [
  'admin@gyanhub.com.np',
  'info@gyanhub.com.np',
] as const;

export type OfficialMailboxAlias = (typeof OFFICIAL_MAILBOX_ALIASES)[number];

export function extractAliasMatch(headersAndAddresses: {
  from?: string[];
  to?: string[];
  cc?: string[];
  deliveredTo?: string[];
  replyTo?: string[];
}): { matched: boolean; alias: OfficialMailboxAlias | null; direction: 'inbound' | 'outbound' } {
  const norm = (arr?: string[]) =>
    (arr || []).map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);

  const fromList = norm(headersAndAddresses.from);
  const toList = norm(headersAndAddresses.to);
  const ccList = norm(headersAndAddresses.cc);
  const deliveredList = norm(headersAndAddresses.deliveredTo);
  const replyToList = norm(headersAndAddresses.replyTo);

  // Check if sent FROM an official alias (outbound reply sent via Gmail SMTP)
  for (const alias of OFFICIAL_MAILBOX_ALIASES) {
    if (fromList.some((addr) => addr === alias || addr.includes(`<${alias}>`))) {
      return { matched: true, alias, direction: 'outbound' };
    }
  }

  // Check if addressed TO / CC / Delivered-To / X-Original-To an official alias (inbound via ImprovMX)
  const inboundPool = [...deliveredList, ...toList, ...ccList, ...replyToList];
  for (const alias of OFFICIAL_MAILBOX_ALIASES) {
    if (inboundPool.some((addr) => addr === alias || addr.includes(`<${alias}>`))) {
      return { matched: true, alias, direction: 'inbound' };
    }
  }

  return { matched: false, alias: null, direction: 'inbound' };
}

/**
 * Strips executable elements, event handlers, and unsafe URLs from untrusted incoming HTML.
 */
export function sanitizeInboxHtml(rawHtml: string | null | undefined): string {
  if (!rawHtml) return '';
  let html = String(rawHtml);

  // Remove executable / external active tags completely
  html = html.replace(/<\s*(script|iframe|object|embed|form|meta|link|base|applet)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  html = html.replace(/<\s*(script|iframe|object|embed|form|meta|link|base|applet)[^>]*\/?\s*>/gi, '');

  // Strip inline event handlers (onclick=, onload=, onerror=, etc.)
  html = html.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Neutralize javascript:, vbscript:, and data:text/html URLs in href/src
  html = html.replace(/(href|src)\s*=\s*(["'])\s*(?:javascript:|vbscript:|data:\s*text\/html)[^"']*\2/gi, '$1="#"');
  html = html.replace(/(href|src)\s*=\s*(?:javascript:|vbscript:)[^\s>]+/gi, '$1="#"');

  return html.trim();
}

export function normalizeSubjectForThread(subject: string | null | undefined): string {
  return String(subject || '')
    .replace(/^(?:\s*(?:re|fwd|fw)\s*:\s*)+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function buildThreadKey(input: {
  references?: string | null;
  inReplyTo?: string | null;
  messageId?: string | null;
  subject?: string | null;
  counterpartyEmail?: string | null;
}): string {
  const refTokens = String(input.references || '')
    .match(/<[^>]+>/g)
    ?.map((s) => s.trim().toLowerCase()) || [];
  if (refTokens.length > 0) return `msg:${refTokens[0]}`;

  const inReply = String(input.inReplyTo || '').trim().toLowerCase();
  if (inReply) return `msg:${inReply}`;

  const normSubj = normalizeSubjectForThread(input.subject);
  const party = String(input.counterpartyEmail || '').trim().toLowerCase();
  if (normSubj && party) return `subj:${party}::${normSubj.slice(0, 120)}`;

  const msgId = String(input.messageId || '').trim().toLowerCase();
  return `msg:${msgId || 'standalone'}`;
}

const PAYMENT_KEYWORDS_RE =
  /\b(payment|paid|screenshot|receipt|voucher|fonepay|esewa|khalti|connectips|bank\s*transfer|remittance|due|balance|fee)\b/i;

export function detectPaymentScreenshotSignal(input: {
  subject?: string | null;
  bodyText?: string | null;
  attachments?: Array<{ contentType?: string; filename?: string }>;
}): boolean {
  const hasVisualOrPdf = (input.attachments || []).some((a) => {
    const ct = String(a.contentType || '').toLowerCase();
    const fn = String(a.filename || '').toLowerCase();
    return (
      ct.startsWith('image/') ||
      ct === 'application/pdf' ||
      /\.(png|jpe?g|webp|pdf)$/i.test(fn)
    );
  });
  const text = `${input.subject || ''} ${input.bodyText || ''}`;
  return hasVisualOrPdf && PAYMENT_KEYWORDS_RE.test(text);
}

export const ALLOWED_ATTACHMENT_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]);
