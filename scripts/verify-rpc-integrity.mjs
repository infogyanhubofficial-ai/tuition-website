#!/usr/bin/env node
/**
 * Mandatory Post-Migration RPC Integrity Verification Generator
 *
 * Extracts the exact latest expected definition of every tracked RPC function
 * from committed Supabase migrations (in chronological filename order), computes
 * both exact-trimmed and whitespace-normalized MD5 hashes plus security metadata
 * (owner, SECURITY DEFINER, search_path, grants, PT409/40001 token counts), and
 * outputs a single read-only PostgreSQL verification query that fails loudly if
 * any live function diverges from the committed migration files.
 *
 * Usage:
 *   node scripts/verify-rpc-integrity.mjs --sql       # print read-only SQL check
 *   node scripts/verify-rpc-integrity.mjs --json      # print JSON manifest
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const REPO_ROOT = process.cwd();
const MIGRATIONS = [
  'supabase/migrations/202612290054_fix_custom_40001_to_pt409.sql',
  'supabase/migrations/202612290055_configurable_inbox_sync_interval.sql',
  'supabase/migrations/202612300056_hotfix_moderate_desk_admission_num_nulls.sql',
];

function extractFunctions() {
  const map = new Map();
  for (const relPath of MIGRATIONS) {
    const absPath = path.join(REPO_ROOT, relPath);
    if (!fs.existsSync(absPath)) continue;
    const sql = fs.readFileSync(absPath, 'utf8').replace(/\r\n/g, '\n');
    const parts = sql.split(/(?=CREATE OR REPLACE FUNCTION public\.)/).slice(1);
    for (const part of parts) {
      const sigMatch = part.match(/^CREATE OR REPLACE FUNCTION public\.([a-z0-9_]+)\(([^)]*)\)/);
      const bodyMatch = part.match(/AS \$([a-z0-9_]*)\$([\s\S]*?)\$\1\$;/);
      if (!sigMatch || !bodyMatch) continue;
      const proname = sigMatch[1];
      const rawBody = bodyMatch[2];
      const trimmedBody = rawBody.trim();
      const normBody = trimmedBody.replace(/\s+/g, ' ');
      const exactMd5 = crypto.createHash('md5').update(trimmedBody).digest('hex');
      const normMd5 = crypto.createHash('md5').update(normBody).digest('hex');
      const secdef = /SECURITY DEFINER/i.test(part.slice(0, bodyMatch.index));
      const hasEmptySearchPath = /SET search_path\s*(?:TO|=)\s*''/i.test(part.slice(0, bodyMatch.index));
      const grantsServiceRole = new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${proname}\\([^)]*\\) TO service_role`, 'i').test(part);
      const numNulls = (rawBody.match(/num_nulls\(/g) || []).length;
      const numNonnulls = (rawBody.match(/num_nonnulls\(/g) || []).length;
      const pt409 = (rawBody.match(/PT409/g) || []).length;
      const err40001 = (rawBody.match(/40001/g) || []).length;
      map.set(proname, {
        proname,
        sourceMigration: path.basename(relPath),
        exactMd5,
        exactLen: trimmedBody.length,
        normMd5,
        normLen: normBody.length,
        secdef,
        hasEmptySearchPath,
        grantsServiceRole,
        numNulls,
        numNonnulls,
        pt409,
        err40001,
      });
    }
  }
  return [...map.values()].sort((a, b) => a.proname.localeCompare(b.proname));
}

function buildVerificationSql(manifest) {
  const valuesSql = manifest
    .map(
      (f) =>
        `    ('${f.proname}', '${f.sourceMigration}', '${f.normMd5}', ${f.normLen}, '${f.exactMd5}', ${f.secdef}, ${f.hasEmptySearchPath}, ${f.grantsServiceRole}, ${f.numNulls}, ${f.numNonnulls}, ${f.pt409}, ${f.err40001})`
    )
    .join(',\n');

  return `-- Mandatory Post-Migration RPC Integrity Check (${manifest.length} functions)
-- Strictly READ-ONLY. Every row MUST report logic_integrity_ok = true.
WITH expected(
  proname, source_migration, exp_norm_md5, exp_norm_len, exp_exact_md5,
  exp_secdef, exp_empty_sp, exp_sr_grant, exp_num_nulls, exp_num_nonnulls, exp_pt409, exp_40001
) AS (
  VALUES
${valuesSql}
),
live AS (
  SELECT
    p.proname,
    pg_get_function_identity_arguments(p.oid) AS args,
    pg_get_userbyid(p.proowner) AS owner,
    p.prosecdef AS live_secdef,
    ('search_path=""' = ANY(coalesce(p.proconfig, ARRAY[]::text[])) OR 'search_path=' = ANY(coalesce(p.proconfig, ARRAY[]::text[]))) AS live_empty_sp,
    coalesce(p.proacl::text, '') AS live_acl,
    md5(regexp_replace(btrim(replace(p.prosrc, E'\\r\\n', E'\\n'), E' \\t\\r\\n'), '\\s+', ' ', 'g')) AS live_norm_md5,
    length(regexp_replace(btrim(replace(p.prosrc, E'\\r\\n', E'\\n'), E' \\t\\r\\n'), '\\s+', ' ', 'g')) AS live_norm_len,
    md5(btrim(replace(p.prosrc, E'\\r\\n', E'\\n'), E' \\t\\r\\n')) AS live_exact_md5,
    (SELECT count(*) FROM regexp_matches(p.prosrc, 'num_nulls\\(', 'g')) AS live_num_nulls,
    (SELECT count(*) FROM regexp_matches(p.prosrc, 'num_nonnulls\\(', 'g')) AS live_num_nonnulls,
    (SELECT count(*) FROM regexp_matches(p.prosrc, 'PT409', 'g')) AS live_pt409,
    (SELECT count(*) FROM regexp_matches(p.prosrc, '40001', 'g')) AS live_40001
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
)
SELECT
  e.proname,
  e.source_migration,
  (l.proname IS NOT NULL) AS exists_in_db,
  (l.live_norm_md5 = e.exp_norm_md5) AS norm_md5_match,
  (l.live_exact_md5 = e.exp_exact_md5) AS exact_md5_match,
  (l.owner = 'postgres' AND l.live_secdef = e.exp_secdef AND l.live_empty_sp = e.exp_empty_sp) AS security_ok,
  (
    (position('anon=X/' in l.live_acl) = 0)
    AND (position('authenticated=X/' in l.live_acl) = 0)
    AND (l.live_acl !~ '[{,]=X/')
    AND ((position('service_role=X/' in l.live_acl) > 0) = e.exp_sr_grant)
  ) AS acl_ok,
  (
    l.live_num_nulls = e.exp_num_nulls
    AND l.live_num_nonnulls = e.exp_num_nonnulls
    AND l.live_pt409 = e.exp_pt409
    AND l.live_40001 = e.exp_40001
  ) AS tokens_ok,
  (
    l.proname IS NOT NULL
    AND l.live_norm_md5 = e.exp_norm_md5
    AND l.owner = 'postgres'
    AND l.live_secdef = e.exp_secdef
    AND l.live_empty_sp = e.exp_empty_sp
    AND position('anon=X/' in l.live_acl) = 0
    AND position('authenticated=X/' in l.live_acl) = 0
    AND l.live_acl !~ '[{,]=X/'
    AND ((position('service_role=X/' in l.live_acl) > 0) = e.exp_sr_grant)
    AND l.live_num_nulls = e.exp_num_nulls
    AND l.live_num_nonnulls = e.exp_num_nonnulls
    AND l.live_pt409 = e.exp_pt409
    AND l.live_40001 = e.exp_40001
  ) AS logic_integrity_ok,
  e.exp_norm_len,
  l.live_norm_len,
  l.owner,
  l.live_acl
FROM expected e
LEFT JOIN live l ON l.proname = e.proname
ORDER BY logic_integrity_ok ASC NULLS FIRST, e.proname;
`;
}

const manifest = extractFunctions();
const arg = process.argv[2] || '--json';
if (arg === '--sql') {
  console.log(buildVerificationSql(manifest));
} else {
  console.log(JSON.stringify({ count: manifest.length, functions: manifest }, null, 2));
}
