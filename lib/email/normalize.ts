import sanitizeHtml from 'sanitize-html';

export type EmailValidity = 'valid' | 'invalid' | 'placeholder';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

const PLACEHOLDER_DOMAINS = new Set([
  'example.com',
  'example.net',
  'example.org',
  'test.com',
  'invalid.com',
  'localhost',
]);

const RESERVED_TLDS = ['.test', '.local', '.invalid', '.localhost', '.example'];

const PLACEHOLDER_LOCALS = new Set([
  'noemail',
  'no-email',
  'none',
  'unknown',
  'dummy',
  'na',
  'n/a',
  'noreply',
  'no-reply',
  'test',
  'null',
  'nil',
]);

const EXACT_PLACEHOLDERS = new Set([
  'unknown@gmail.com',
  'student@example.com',
  'test@gmail.com',
  'noemail@gmail.com',
  'none@gmail.com',
]);

/**
 * Normalize by trimming and lowercasing ONLY.
 * Never strips dots or +tags (preserves distinct mailbox routing).
 */
export function normalizeEmail(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

export function classifyEmail(raw: string | null | undefined): {
  normalized: string;
  validity: EmailValidity;
  reason?: string;
} {
  const normalized = normalizeEmail(raw);
  if (!normalized) return { normalized: '', validity: 'invalid', reason: 'missing' };
  if (normalized.length > 254 || /[\r\n\t\x00-\x1f]/.test(normalized)) {
    return { normalized, validity: 'invalid', reason: 'control_or_length' };
  }
  if (!EMAIL_RE.test(normalized)) {
    return { normalized, validity: 'invalid', reason: 'syntax' };
  }
  const at = normalized.lastIndexOf('@');
  const local = normalized.slice(0, at);
  const domain = normalized.slice(at + 1);
  if (!local || local.length > 64 || !domain || domain.includes('..') || local.startsWith('.') || local.endsWith('.')) {
    return { normalized, validity: 'invalid', reason: 'syntax' };
  }
  if (
    EXACT_PLACEHOLDERS.has(normalized) ||
    PLACEHOLDER_DOMAINS.has(domain) ||
    RESERVED_TLDS.some((tld) => domain.endsWith(tld)) ||
    PLACEHOLDER_LOCALS.has(local)
  ) {
    return { normalized, validity: 'placeholder', reason: 'placeholder_pattern' };
  }
  return { normalized, validity: 'valid' };
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

const TRUSTED_HTML_KEYS = new Set(['orientation_line_html', 'review_cta_html']);

export function sanitizeEmailHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      'p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li',
      'a', 'h1', 'h2', 'h3', 'h4', 'div', 'span', 'table', 'thead',
      'tbody', 'tr', 'th', 'td', 'hr', 'blockquote', 'img',
    ],
    allowedAttributes: {
      a: ['href', 'target', 'rel', 'style'],
      img: ['src', 'alt', 'width', 'height', 'style', 'border'],
      p: ['style', 'class'],
      div: ['style', 'class'],
      span: ['style', 'class'],
      h1: ['style', 'class'],
      h2: ['style', 'class'],
      h3: ['style', 'class'],
      ul: ['style', 'class'],
      ol: ['style', 'class'],
      li: ['style', 'class'],
      hr: ['style'],
      table: ['style', 'class', 'role', 'cellpadding', 'cellspacing', 'border', 'width', 'align', 'bgcolor'],
      thead: ['style'],
      tbody: ['style'],
      tr: ['style', 'bgcolor'],
      td: ['style', 'class', 'width', 'align', 'valign', 'bgcolor', 'colspan'],
      th: ['style', 'class', 'width', 'align', 'valign', 'bgcolor', 'colspan'],
    },
    allowedSchemes: ['https', 'mailto'],
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer' }),
    },
  });
}

export function renderEmailContent(
  subjectTemplate: string,
  htmlTemplate: string,
  textTemplate: string,
  variables: Record<string, string | number | null | undefined>
): { subject: string; html: string; text: string } {
  const getVal = (key: string) => {
    const v = variables[key];
    return v === null || v === undefined ? '' : String(v);
  };

  const subject = sanitizeHeaderValue(
    subjectTemplate.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k: string) => getVal(k))
  );

  const rawHtml = htmlTemplate.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k: string) => {
    const val = getVal(k);
    return TRUSTED_HTML_KEYS.has(k) ? val : escapeHtml(val);
  });

  const html = sanitizeEmailHtml(rawHtml);

  const text = textTemplate.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k: string) => getVal(k));

  return { subject, html, text };
}

/**
 * Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) on CSV export.
 */
export function safeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

/**
 * Convert an Asia/Kathmandu (+05:45) local datetime string ("YYYY-MM-DDTHH:mm") to UTC ISO.
 */
export function kathmanduLocalToUtcIso(localDateTime: string): string | null {
  const trimmed = localDateTime.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) return null;
  const withSec = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
  const ms = Date.parse(`${withSec}+05:45`);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function formatNpr(amount: number | string | null | undefined): string {
  const n = Number(amount ?? 0);
  if (!Number.isFinite(n)) return '0';
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n);
}

export function parsePastedEmails(raw: string): Array<{ email: string; name?: string }> {
  const lines = raw.split(/\r?\n/);
  const out: Array<{ email: string; name?: string }> = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // Support "Name <email@domain.com>" or "email, Name" or plain "email"
    const angle = trimmed.match(/^(.*?)<([^<>]+)>$/);
    if (angle) {
      out.push({ name: angle[1].trim().replace(/^["']|["']$/g, '') || undefined, email: angle[2].trim() });
      continue;
    }
    const parts = trimmed.split(/[,\t;]+/).map((p) => p.trim()).filter(Boolean);
    if (parts.length === 1) {
      out.push({ email: parts[0] });
    } else if (parts.length >= 2) {
      const emailPart = parts.find((p) => p.includes('@'));
      const namePart = parts.find((p) => p !== emailPart);
      if (emailPart) out.push({ email: emailPart, name: namePart });
      else out.push({ email: parts[0] });
    }
  }
  return out;
}
