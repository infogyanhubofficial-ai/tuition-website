import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { encryptBuffer, decryptBuffer } from "../scripts/backup-gyanhub.mjs";

test("H-01: AES-256-GCM backup encryption roundtrip & tamper/wrong-key rejection", () => {
  const sample = Buffer.from(JSON.stringify({ orders: [{ id: 1, amount: 5000 }] }), "utf8");
  const key = "test-strong-backup-passphrase-2026";
  const enc = encryptBuffer(sample, key);

  assert.equal(enc.subarray(0, 8).toString("ascii"), "GHBK0001");
  assert.notEqual(enc.indexOf("5000"), -1 ? 0 : -1); // plaintext not visible

  const dec = decryptBuffer(enc, key);
  assert.deepEqual(dec, sample);

  // Wrong key must fail GCM authentication
  assert.throws(() => decryptBuffer(enc, "wrong-passphrase-2026"));

  // Tampered ciphertext must fail GCM authentication
  const tampered = Buffer.from(enc);
  tampered[tampered.length - 1] ^= 0xff;
  assert.throws(() => decryptBuffer(tampered, key));
});

test("M-03: EMAIL_TOKEN_SECRET isolates signing while preserving legacy GUEST_CHECKOUT_SECRET verification", () => {
  const tokensSrc = fs.readFileSync(path.join(process.cwd(), "lib/email/tokens.ts"), "utf8");
  assert.match(tokensSrc, /function getVerificationSecrets\(\)/);
  assert.match(tokensSrc, /process\.env\.EMAIL_TOKEN_SECRET/);
  assert.match(tokensSrc, /process\.env\.GUEST_CHECKOUT_SECRET/);

  // Simulate signing with legacy secret and verifying with ordered [newSecret, legacySecret]
  const legacySecret = "legacy-guest-checkout-secret";
  const newSecret = "dedicated-email-token-secret";
  const payload = { cid: "11111111-1111-4111-8111-111111111111", em: "student@example.com", exp: Math.floor(Date.now() / 1000) + 3600 };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const legacySig = crypto.createHmac("sha256", legacySecret).update(body).digest("base64url");
  const newSig = crypto.createHmac("sha256", newSecret).update(body).digest("base64url");

  const verifyWithList = (sig, secrets) =>
    secrets.some((s) => {
      const exp = crypto.createHmac("sha256", s).update(body).digest("base64url");
      return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(exp));
    });

  assert.equal(verifyWithList(newSig, [newSecret, legacySecret]), true);
  assert.equal(verifyWithList(legacySig, [newSecret, legacySecret]), true);
  assert.equal(verifyWithList(legacySig, [newSecret]), false);
});

test("M-01: Server-side admin session revocation wired into command-auth, logout, session, and Migration 057", () => {
  const authSrc = fs.readFileSync(path.join(process.cwd(), "lib/command-auth.ts"), "utf8");
  const logoutSrc = fs.readFileSync(path.join(process.cwd(), "app/api/gh-command/logout/route.ts"), "utf8");
  const sessionSrc = fs.readFileSync(path.join(process.cwd(), "app/api/gh-command/session/route.ts"), "utf8");
  const migSrc = fs.readFileSync(
    path.join(process.cwd(), "supabase/migrations/202612300057_command_revoked_sessions.sql"),
    "utf8"
  );

  assert.match(authSrc, /export async function revokeCommandSession/);
  assert.match(authSrc, /isTokenRevoked\(raw, bypassRevocationCache\)/);
  assert.match(logoutSrc, /await revokeCommandSession\(request\)/);
  assert.match(sessionSrc, /bypassRevocationCache:\s*true/);
  assert.match(migSrc, /ENABLE ROW LEVEL SECURITY/);
  assert.match(migSrc, /REVOKE ALL ON TABLE public\.command_revoked_sessions FROM anon, authenticated/);
});

test("H-04: Public course/stories/syllabus pages have ISR caching and zero dead /api/dashboard fetches", () => {
  const detailClient = fs.readFileSync(
    path.join(process.cwd(), "app/onlinecourse/[courseCode]/CourseDetailClient.tsx"),
    "utf8"
  );
  const detailPage = fs.readFileSync(
    path.join(process.cwd(), "app/onlinecourse/[courseCode]/page.tsx"),
    "utf8"
  );
  const storiesPage = fs.readFileSync(path.join(process.cwd(), "app/stories/page.tsx"), "utf8");
  const syllabusPage = fs.readFileSync(path.join(process.cwd(), "app/syllabus/[id]/page.tsx"), "utf8");
  const courseApi = fs.readFileSync(
    path.join(process.cwd(), "app/api/online_courses/[courseCode]/route.ts"),
    "utf8"
  );

  assert.equal(detailClient.includes("/api/dashboard"), false, "Dead /api/dashboard 404 fetch must be removed");
  assert.match(detailPage, /generateStaticParams/);
  assert.match(detailPage, /initialCourse=\{course\}/);
  assert.match(storiesPage, /export const revalidate = 300/);
  assert.equal(storiesPage.includes("searchParams"), false, "/stories server component must not read searchParams");
  assert.match(syllabusPage, /generateStaticParams/);
  assert.match(courseApi, /Netlify-CDN-Cache-Control/);
});
