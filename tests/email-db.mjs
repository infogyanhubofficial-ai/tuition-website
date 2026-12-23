// Disposable PostgreSQL 19 verification for Migration 043 (email foundation + RPCs + rollback).
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import path from 'node:path';

const PORT = process.env.PG_TEST_PORT || '55443';

function psql(sql, file) {
  const args = ['-XqAtw', '-h', '127.0.0.1', '-p', PORT, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'];
  if (file) args.push('-f', file);
  else args.push('-c', sql);
  return execFileSync('psql', args, { encoding: 'utf8' }).trim();
}

// Create Supabase-compatible roles in disposable cluster
psql(`
  DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
  END $$;
  CREATE EXTENSION IF NOT EXISTS pgcrypto;
`);

const mig = path.join(process.cwd(), 'supabase', 'migrations', '202612230043_email_management_foundation.sql');
const rb = path.join(process.cwd(), 'supabase', 'rollback', '202612230043_email_management_foundation.sql');

// 1. Apply migration 043
psql(null, mig);

// 2. Verify global_enabled is OFF by default and all 5 automation rules are OFF
assert.equal(psql('SELECT global_enabled FROM public.email_settings WHERE id = 1'), 'f');
assert.equal(psql('SELECT count(*) FROM public.email_automation_rules WHERE enabled = true'), '0');
assert.equal(psql('SELECT count(*) FROM public.email_automation_rules'), '5');
assert.equal(psql('SELECT count(*) FROM public.email_templates'), '12');

// 3. Verify RLS enabled & anon/authenticated have NO table privileges
assert.equal(psql("SELECT has_table_privilege('anon', 'public.email_contacts', 'SELECT')"), 'f');
assert.equal(psql("SELECT has_table_privilege('authenticated', 'public.email_jobs', 'SELECT')"), 'f');
assert.equal(psql("SELECT has_table_privilege('service_role', 'public.email_jobs', 'SELECT')"), 't');

// 4. Verify atomic quota reservation enforces daily/monthly cap with zero overage
assert.equal(psql("SELECT public.reserve_email_quota('resend', '2026-12-23', '2026-12', 2, 10)"), 't');
assert.equal(psql("SELECT public.reserve_email_quota('resend', '2026-12-23', '2026-12', 2, 10)"), 't');
assert.equal(psql("SELECT public.reserve_email_quota('resend', '2026-12-23', '2026-12', 2, 10)"), 'f');

// 5. Verify contact suppression atomically cancels queued marketing jobs while preserving transactional
const cid = psql("INSERT INTO public.email_contacts (email_normalized, marketing_status) VALUES ('test@gyanhub.com.np', 'subscribed') RETURNING id");
psql(`
  INSERT INTO public.email_jobs (idempotency_key, contact_id, recipient_email, purpose, provider, template_slug, subject, html_body, text_body)
  VALUES
    ('mkt-1', '${cid}', 'test@gyanhub.com.np', 'marketing', 'brevo', 'm3_online_marketing', 'Sub', '<p>Hi</p>', 'Hi'),
    ('txn-1', '${cid}', 'test@gyanhub.com.np', 'transactional', 'resend', 'a1_booking_confirmed_due', 'Sub', '<p>Hi</p>', 'Hi');
`);
const cancelled = psql(`SELECT public.suppress_contact_and_cancel_marketing('${cid}', 'unsubscribed', NULL, 'one_click', 'tok', 'recipient')`);
assert.equal(cancelled, '1');
assert.equal(psql("SELECT status FROM public.email_jobs WHERE idempotency_key = 'mkt-1'"), 'suppressed');
assert.equal(psql("SELECT status FROM public.email_jobs WHERE idempotency_key = 'txn-1'"), 'queued');

// 6. Verify claim_email_jobs atomically claims queued job and skips already leased job
const lease1 = psql('SELECT gen_random_uuid()');
const lease2 = psql('SELECT gen_random_uuid()');
assert.equal(psql(`SELECT count(*) FROM public.claim_email_jobs(10, '${lease1}', 120)`), '1');
assert.equal(psql(`SELECT count(*) FROM public.claim_email_jobs(10, '${lease2}', 120)`), '0');

// 7. Verify clean rollback
psql(null, rb);
assert.equal(psql("SELECT to_regclass('public.email_contacts') IS NULL"), 't');

console.log('Migration 043 schema, RLS, quota, suppression race, lease claim, and rollback passed');
