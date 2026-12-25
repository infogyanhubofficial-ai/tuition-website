import crypto from 'node:crypto';

export type EmailProviderName = 'resend' | 'brevo';

export interface ProviderAttachment {
  filename: string;
  contentBase64: string;
  contentType?: string;
}

export interface ProviderSendInput {
  provider: EmailProviderName;
  from: string;
  to: string;
  toName?: string | null;
  replyTo: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
  unsubscribeUrl?: string;
  inReplyTo?: string;
  references?: string;
  attachments?: ProviderAttachment[];
  tags?: string[];
}

export interface ProviderSendResult {
  outcome: 'accepted' | 'transient_error' | 'permanent_error' | 'uncertain';
  httpStatus: number | null;
  providerMessageId: string | null;
  error: string | null;
}

function parseFromHeader(from: string): { name: string; email: string } {
  const m = from.match(/^(.*?)<([^<>]+)>$/);
  if (m) return { name: m[1].trim().replace(/^["']|["']$/g, '') || 'GyanHub', email: m[2].trim() };
  return { name: 'GyanHub', email: from.trim() };
}

export async function sendViaProvider(input: ProviderSendInput): Promise<ProviderSendResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    if (input.provider === 'resend') {
      const apiKey = process.env.RESEND_API_KEY;
      if (!apiKey) {
        return { outcome: 'permanent_error', httpStatus: null, providerMessageId: null, error: 'RESEND_API_KEY not configured' };
      }

      const headers: Record<string, string> = {};
      if (input.unsubscribeUrl) {
        headers['List-Unsubscribe'] = `<${input.unsubscribeUrl}>`;
        headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
      }
      if (input.inReplyTo) headers['In-Reply-To'] = input.inReplyTo;
      if (input.references) headers['References'] = input.references;

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': input.idempotencyKey.slice(0, 255),
        },
        body: JSON.stringify({
          from: input.from,
          to: [input.to],
          reply_to: input.replyTo,
          subject: input.subject,
          html: input.html,
          text: input.text,
          ...(Object.keys(headers).length ? { headers } : {}),
          ...(input.attachments?.length
            ? {
                attachments: input.attachments.map((a) => ({
                  filename: a.filename,
                  content: a.contentBase64,
                })),
              }
            : {}),
        }),
      });

      const body = await res.json().catch(() => ({})) as Record<string, unknown>;
      if (res.ok && typeof body.id === 'string') {
        return { outcome: 'accepted', httpStatus: res.status, providerMessageId: body.id, error: null };
      }
      const errMsg = String(body.message || body.name || `Resend HTTP ${res.status}`);
      if (res.status === 429 || res.status >= 500) {
        return { outcome: 'transient_error', httpStatus: res.status, providerMessageId: null, error: errMsg };
      }
      return { outcome: 'permanent_error', httpStatus: res.status, providerMessageId: null, error: errMsg };
    }

    // Brevo transactional / marketing SMTP API
    const apiKey = process.env.BREVO_API_KEY;
    if (!apiKey) {
      return { outcome: 'permanent_error', httpStatus: null, providerMessageId: null, error: 'BREVO_API_KEY not configured' };
    }
    const sender = parseFromHeader(input.from);
    const headers: Record<string, string> = {};
    if (input.unsubscribeUrl) {
      headers['List-Unsubscribe'] = `<${input.unsubscribeUrl}>`;
      headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
    }
    if (input.inReplyTo) headers['In-Reply-To'] = input.inReplyTo;
    if (input.references) headers['References'] = input.references;

    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender,
        to: [{ email: input.to, ...(input.toName ? { name: input.toName } : {}) }],
        replyTo: { email: input.replyTo },
        subject: input.subject,
        htmlContent: input.html,
        textContent: input.text,
        ...(Object.keys(headers).length ? { headers } : {}),
        ...(input.attachments?.length
          ? {
              attachment: input.attachments.map((a) => ({
                name: a.filename,
                content: a.contentBase64,
              })),
            }
          : {}),
        ...(input.tags?.length ? { tags: input.tags } : {}),
      }),
    });

    const body = await res.json().catch(() => ({})) as Record<string, unknown>;
    if (res.ok && typeof body.messageId === 'string') {
      return { outcome: 'accepted', httpStatus: res.status, providerMessageId: body.messageId, error: null };
    }
    const errMsg = String(body.message || body.code || `Brevo HTTP ${res.status}`);
    if (res.status === 429 || res.status >= 500) {
      return { outcome: 'transient_error', httpStatus: res.status, providerMessageId: null, error: errMsg };
    }
    return { outcome: 'permanent_error', httpStatus: res.status, providerMessageId: null, error: errMsg };
  } catch (err: unknown) {
    // Network abort/timeout may have been accepted by provider — mark uncertain, NEVER blindly duplicate!
    const msg = err instanceof Error ? err.message : 'Network error';
    return { outcome: 'uncertain', httpStatus: null, providerMessageId: null, error: msg };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Sync marketing unsubscribe / suppression to Brevo (best-effort; Supabase remains authoritative).
 */
export async function syncUnsubscribeToBrevo(emailNormalized: string): Promise<{ ok: boolean; status?: number }> {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) return { ok: false };
  try {
    const res = await fetch('https://api.brevo.com/v3/contacts', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        email: emailNormalized,
        emailBlacklisted: true,
        updateEnabled: true,
      }),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false };
  }
}

/**
 * Verify Resend (Svix) webhook signature on raw request body.
 */
export function verifyResendWebhookSignature(
  rawBody: string,
  svixId: string | null,
  svixTimestamp: string | null,
  svixSignature: string | null,
  secret: string | undefined
): boolean {
  if (!secret || !svixId || !svixTimestamp || !svixSignature) return false;
  const ts = Number(svixTimestamp);
  if (!Number.isFinite(ts) || Math.abs(Math.floor(Date.now() / 1000) - ts) > 300) return false;

  const keyBytes = secret.startsWith('whsec_')
    ? Buffer.from(secret.slice(6), 'base64')
    : Buffer.from(secret, 'utf8');
  const signedPayload = `${svixId}.${svixTimestamp}.${rawBody}`;
  const expected = crypto.createHmac('sha256', keyBytes).update(signedPayload).digest('base64');

  const candidates = svixSignature.split(' ').map((s) => s.replace(/^v1,/, '').trim()).filter(Boolean);
  for (const c of candidates) {
    const a = Buffer.from(c, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
  }
  return false;
}
