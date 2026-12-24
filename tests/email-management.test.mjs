import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  classifyEmail,
  kathmanduLocalToUtcIso,
  normalizeEmail,
  parsePastedEmails,
  renderEmailContent,
  safeCsvCell,
} from '../lib/email/normalize.ts';
import { createPreferenceToken, verifyPreferenceToken } from '../lib/email/tokens.ts';
import { verifyResendWebhookSignature } from '../lib/email/providers.ts';

test('normalizeEmail preserves dots and plus tags while trimming and lowercasing', () => {
  assert.equal(normalizeEmail('  First.Last+Batch2@Gmail.COM  '), 'first.last+batch2@gmail.com');
  assert.equal(normalizeEmail(''), '');
  assert.equal(normalizeEmail(null), '');
});

test('classifyEmail detects valid, invalid, and placeholder emails accurately', () => {
  assert.equal(classifyEmail('student.name+1@gmail.com').validity, 'valid');
  assert.equal(classifyEmail('not-an-email').validity, 'invalid');
  assert.equal(classifyEmail('bad\r\n@gmail.com').validity, 'invalid');
  assert.equal(classifyEmail('unknown@gmail.com').validity, 'placeholder');
  assert.equal(classifyEmail('student@example.com').validity, 'placeholder');
  assert.equal(classifyEmail('noemail@gyanhub.com.np').validity, 'placeholder');
  assert.equal(classifyEmail('user@domain.test').validity, 'placeholder');
});

test('renderEmailContent escapes XSS, strips header CR/LF, and sanitizes HTML', () => {
  const out = renderEmailContent(
    'Hello {{student_name}}\r\nBcc: evil@attacker.com',
    '<p>Hi {{student_name}}</p><script>alert(1)</script><a href="javascript:alert(1)">bad</a><a href="https://gyanhub.com.np">ok</a>',
    'Hi {{student_name}}',
    { student_name: '<img src=x onerror=alert(1)>' }
  );
  assert.doesNotMatch(out.subject, /[\r\n]/);
  assert.doesNotMatch(out.html, /<script|<img|javascript:/i);
  assert.match(out.html, /https:\/\/gyanhub\.com\.np/);
  assert.match(out.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('safeCsvCell neutralizes spreadsheet formula injection', () => {
  assert.equal(safeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(safeCsvCell('+1234'), "'+1234");
  assert.equal(safeCsvCell('-1+1'), "'-1+1");
  assert.equal(safeCsvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(safeCsvCell('Normal, Name'), '"Normal, Name"');
});

test('kathmanduLocalToUtcIso converts Asia/Kathmandu (+05:45) to UTC ISO accurately', () => {
  assert.equal(kathmanduLocalToUtcIso('2026-12-24T10:45'), '2026-12-24T05:00:00.000Z');
  assert.equal(kathmanduLocalToUtcIso('invalid'), null);
});

test('parsePastedEmails handles plain, CSV, and angle-bracket formats', () => {
  const rows = parsePastedEmails('alice@gyanhub.com.np\nBob Rai <bob@gyanhub.com.np>\ncharlie@gyanhub.com.np, Charlie');
  assert.equal(rows.length, 3);
  assert.equal(rows[0].email, 'alice@gyanhub.com.np');
  assert.equal(rows[1].name, 'Bob Rai');
  assert.equal(rows[1].email, 'bob@gyanhub.com.np');
  assert.equal(rows[2].name, 'Charlie');
});

test('signed preference tokens verify cleanly and reject tampering or expiry', () => {
  process.env.EMAIL_TOKEN_SECRET = 'test-secret-for-unit-tests-only-64-chars-long-1234567890abcdef';
  const tok = createPreferenceToken('11111111-1111-1111-1111-111111111111', 'student@gyanhub.com.np', 3600);
  const verified = verifyPreferenceToken(tok);
  assert.ok(verified);
  assert.equal(verified.em, 'student@gyanhub.com.np');
  assert.equal(verifyPreferenceToken(tok + 'tampered'), null);

  const expired = createPreferenceToken('11111111-1111-1111-1111-111111111111', 'student@gyanhub.com.np', -10);
  assert.equal(verifyPreferenceToken(expired), null);
});

test('verifyResendWebhookSignature validates Svix HMAC-SHA256 signatures and rejects stale/bad ones', () => {
  const rawSecret = Buffer.from('test-webhook-secret-bytes').toString('base64');
  const secret = `whsec_${rawSecret}`;
  const body = JSON.stringify({ type: 'email.delivered', data: { email_id: 'msg_123' } });
  const id = 'msg_svix_1';
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = crypto
    .createHmac('sha256', Buffer.from(rawSecret, 'base64'))
    .update(`${id}.${ts}.${body}`)
    .digest('base64');

  assert.equal(verifyResendWebhookSignature(body, id, ts, `v1,${sig}`, secret), true);
  assert.equal(verifyResendWebhookSignature(body, id, ts, 'v1,invalid', secret), false);
  assert.equal(verifyResendWebhookSignature(body, id, String(Number(ts) - 900), `v1,${sig}`, secret), false);
});

test('multi-scope audience union, intersection, exclusion, and deduplication logic', () => {
  const s1 = new Set(['a@gyanhub.com.np', 'b@gyanhub.com.np', 'c@gyanhub.com.np']);
  const s2 = new Set(['b@gyanhub.com.np', 'c@gyanhub.com.np', 'd@gyanhub.com.np']);
  const ex = new Set(['c@gyanhub.com.np']);

  const unionRes = new Set([...s1, ...s2]);
  for (const e of ex) unionRes.delete(e);
  assert.deepEqual(Array.from(unionRes).sort(), ['a@gyanhub.com.np', 'b@gyanhub.com.np', 'd@gyanhub.com.np']);

  const interRes = new Set([...s1].filter((x) => s2.has(x) && !ex.has(x)));
  assert.deepEqual(Array.from(interRes), ['b@gyanhub.com.np']);
});
