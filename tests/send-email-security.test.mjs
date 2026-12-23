import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const routePath = path.join(process.cwd(), 'app', 'api', 'send-email', 'route.ts');

test('legacy /api/send-email is explicitly disabled with 410 and no SMTP/Nodemailer', () => {
  const src = fs.readFileSync(routePath, 'utf8');
  assert.doesNotMatch(src, /nodemailer/i, 'must not import or use nodemailer');
  assert.doesNotMatch(src, /EMAIL_USER|EMAIL_PASSWORD|createTransport|sendMail/i, 'must not reference legacy SMTP credentials or transport');
  assert.match(src, /status:\s*410/, 'must return HTTP 410 Gone');
  assert.match(src, /no-store/, 'must set Cache-Control: no-store');
  for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
    assert.match(src, new RegExp(`export\\s+async\\s+function\\s+${method}\\b`), `must export ${method} handler`);
  }
});
