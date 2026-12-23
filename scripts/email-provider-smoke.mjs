#!/usr/bin/env node
// GyanHub M04 controlled outbound smoke test.
// Sends ONE synthetic message per provider to the approved test inbox only.
// Keys are read from the process environment and are never printed or logged.
//
// Usage (PowerShell, keys entered interactively so they never touch history or disk):
//   $env:RESEND_API_KEY = Read-Host -AsSecureString | ConvertFrom-SecureString -AsPlainText   # PS7
//   # Windows PowerShell 5.1:  $s = Read-Host -AsSecureString; $env:RESEND_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
//   node scripts/email-provider-smoke.mjs resend     # admin@ via Resend API
//   node scripts/email-provider-smoke.mjs brevo      # info@  via Brevo API
//   Remove-Item Env:RESEND_API_KEY, Env:BREVO_API_KEY
//
// Not part of the application. No database access. No contact lists.

const APPROVED_TEST_INBOX = 'infogyanhubofficial@gmail.com'; // hard allowlist, not configurable
const REPLY_TO = 'admin@gyanhub.com.np';
const provider = (process.argv[2] || '').toLowerCase();
const stamp = new Date().toISOString();
const tag = `GH-M04-${provider.toUpperCase()}-${stamp.replace(/[^0-9]/g, '').slice(0, 14)}`;

const text = [
  'GyanHub controlled infrastructure test (synthetic, no student data).',
  `Test ID: ${tag}`,
  `Provider: ${provider}`,
  `Sent at (UTC): ${stamp}`,
  '',
  'Please reply to this message once to verify Reply-To routing to admin@gyanhub.com.np.',
].join('\n');

async function sendResend() {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('RESEND_API_KEY is not set in this shell');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': tag },
    body: JSON.stringify({
      from: 'GyanHub <admin@gyanhub.com.np>',
      to: [APPROVED_TEST_INBOX],
      reply_to: REPLY_TO,
      subject: `[Test] GyanHub transactional sender check ${tag}`,
      text,
    }),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

async function sendBrevo() {
  const key = process.env.BREVO_API_KEY;
  if (!key) throw new Error('BREVO_API_KEY is not set in this shell');
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'GyanHub', email: 'info@gyanhub.com.np' },
      to: [{ email: APPROVED_TEST_INBOX }],
      replyTo: { email: REPLY_TO },
      subject: `[Test] GyanHub marketing sender check ${tag}`,
      textContent: text,
      tags: ['gh-m04-smoke'],
    }),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

try {
  let r;
  if (provider === 'resend') r = await sendResend();
  else if (provider === 'brevo') r = await sendBrevo();
  else throw new Error('Specify provider: resend | brevo');
  // Print only non-secret fields: HTTP status, provider message id, error name/message.
  const id = r.body.id || r.body.messageId || null;
  const err = r.body.message || r.body.name || r.body.code || null;
  console.log(JSON.stringify({ testId: tag, provider, to: APPROVED_TEST_INBOX, httpStatus: r.status, providerMessageId: id, error: id ? null : err }, null, 2));
  process.exitCode = r.status >= 200 && r.status < 300 ? 0 : 1;
} catch (e) {
  console.error(JSON.stringify({ testId: tag, provider, error: String(e.message) }));
  process.exitCode = 2;
}
