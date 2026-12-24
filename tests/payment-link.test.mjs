import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

// Self-contained test matching lib/email/payment-link.ts HMAC-SHA256 contract
function sign(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`gh-pay-v1:${body}`).digest('base64url');
  return `${body}.${sig}`;
}

function verify(token, secret) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', secret).update(`gh-pay-v1:${body}`).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (parsed.scope !== 'pay_remaining') return null;
  if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
  return parsed;
}

test('shareable login-free payment token validates cleanly and rejects tampering, wrong scope, and expiry', () => {
  const secret = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const oid = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  const valid = sign({ scope: 'pay_remaining', oid, exp: Math.floor(Date.now() / 1000) + 3600, jti: '1234567890abcdef' }, secret);

  const ok = verify(valid, secret);
  assert.ok(ok);
  assert.equal(ok.oid, oid);

  assert.equal(verify(valid + 'x', secret), null, 'tampered token must be rejected');
  assert.equal(verify(valid, 'wrong-secret'), null, 'wrong secret must be rejected');

  const expired = sign({ scope: 'pay_remaining', oid, exp: Math.floor(Date.now() / 1000) - 5, jti: '1234567890abcdef' }, secret);
  assert.equal(verify(expired, secret), null, 'expired token must be rejected');

  const wrongScope = sign({ scope: 'admin_all', oid, exp: Math.floor(Date.now() / 1000) + 3600, jti: '1234567890abcdef' }, secret);
  assert.equal(verify(wrongScope, secret), null, 'wrong scope must be rejected');
});
