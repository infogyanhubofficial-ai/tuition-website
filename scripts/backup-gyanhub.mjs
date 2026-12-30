#!/usr/bin/env node
/**
 * GyanHub Zero-Cost Encrypted Backup & Integrity Verification Tool (H-01)
 *
 * - Exports critical Supabase public tables (read-only) + Storage certificate manifest
 * - Encrypts the bundle using AES-256-GCM with scrypt-derived key + random salt/IV
 * - Writes SHA-256 checksum manifest
 * - Supports `--verify-restore <encryptedFile>` for isolated decryption & integrity verification
 * - Never prints secrets or student PII to stdout
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { pathToFileURL } from "node:url";

const CRITICAL_TABLES = [
  "online_courses_v2",
  "physicalcourses",
  "syllabi_v2",
  "course_batches_v2",
  "online_tutors",
  "orders_v2",
  "enrollments_v2",
  "admissions",
  "crm_leads",
  "certificates",
  "reviews",
  "gyanhub_stories",
  "email_contacts",
  "email_settings",
  "email_templates",
  "email_automation_rules",
  "email_jobs",
  "expenses",
  "profiles",
  "command_revoked_sessions",
];

const STORAGE_BUCKETS = [
  "certificates",
  "others",
  "syllabi",
  "course-images",
  "order-proofs",
  "email-inbox-attachments",
];

function deriveKey(passphrase, salt) {
  return crypto.scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
}

export function encryptBuffer(plainBuf, passphrase) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(passphrase, salt);
  const compressed = zlib.gzipSync(plainBuf, { level: 9 });
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const authTag = cipher.getAuthTag();
  // Format: Magic(8) + Salt(16) + IV(12) + Tag(16) + Ciphertext
  const magic = Buffer.from("GHBK0001", "ascii");
  return Buffer.concat([magic, salt, iv, authTag, encrypted]);
}

export function decryptBuffer(encBuf, passphrase) {
  const magic = encBuf.subarray(0, 8).toString("ascii");
  if (magic !== "GHBK0001") throw new Error("Invalid backup header magic");
  const salt = encBuf.subarray(8, 24);
  const iv = encBuf.subarray(24, 36);
  const authTag = encBuf.subarray(36, 52);
  const ciphertext = encBuf.subarray(52);
  const key = deriveKey(passphrase, salt);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return zlib.gunzipSync(compressed);
}

async function fetchTablePaginated(supabaseUrl, serviceKey, table) {
  const rows = [];
  const pageSize = 1000;
  let offset = 0;
  while (true) {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/${table}?select=*`,
      {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          Range: `${offset}-${offset + pageSize - 1}`,
          Prefer: "count=exact",
        },
      }
    );
    if (res.status === 404 || res.status === 400) {
      return { table, skipped: true, status: res.status, count: 0, rows: [] };
    }
    if (!res.ok && res.status !== 206) {
      throw new Error(`Failed reading ${table}: HTTP ${res.status}`);
    }
    const batch = await res.json();
    if (!Array.isArray(batch)) break;
    rows.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  return { table, skipped: false, status: 200, count: rows.length, rows };
}

async function listBucketObjects(supabaseUrl, serviceKey, bucket, prefix = "") {
  const files = [];
  let offset = 0;
  const limit = 1000;
  while (true) {
    const res = await fetch(`${supabaseUrl}/storage/v1/object/list/${bucket}`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prefix, limit, offset, sortBy: { column: "name", order: "asc" } }),
    });
    if (!res.ok) break;
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    for (const item of batch) {
      if (item.id === null && item.name) {
        const nested = await listBucketObjects(
          supabaseUrl,
          serviceKey,
          bucket,
          prefix ? `${prefix}/${item.name}` : item.name
        );
        files.push(...nested);
      } else if (item.name) {
        files.push({
          name: prefix ? `${prefix}/${item.name}` : item.name,
          size: item.metadata?.size ?? 0,
          mimetype: item.metadata?.mimetype ?? "unknown",
          updated_at: item.updated_at ?? null,
        });
      }
    }
    if (batch.length < limit) break;
    offset += limit;
  }
  return files;
}

async function run() {
  const args = process.argv.slice(2);
  const outDir = args.includes("--out-dir")
    ? args[args.indexOf("--out-dir") + 1]
    : path.join(process.cwd(), ".backups");

  const passphrase = process.env.BACKUP_ENCRYPTION_KEY;
  if (!passphrase || passphrase.length < 16) {
    console.error("ERROR: BACKUP_ENCRYPTION_KEY must be set (min 16 chars).");
    process.exit(1);
  }

  if (args.includes("--verify-restore")) {
    const encFile = args[args.indexOf("--verify-restore") + 1];
    const encBuf = fs.readFileSync(encFile);
    const shaFile = `${encFile}.sha256`;
    const actualSha = crypto.createHash("sha256").update(encBuf).digest("hex");
    if (fs.existsSync(shaFile)) {
      const expectedSha = fs.readFileSync(shaFile, "utf8").trim().split(/\s+/)[0];
      if (actualSha !== expectedSha) {
        throw new Error("SHA-256 integrity mismatch!");
      }
    }
    const plain = decryptBuffer(encBuf, passphrase);
    const parsed = JSON.parse(plain.toString("utf8"));
    const tableSummary = Object.fromEntries(
      Object.entries(parsed.tables || {}).map(([k, v]) => [k, v.count])
    );
    const storageSummary = Object.fromEntries(
      Object.entries(parsed.storageManifest || {}).map(([k, v]) => [k, v.length])
    );
    const certBlobs = Array.isArray(parsed.certificateFiles) ? parsed.certificateFiles : [];
    const certBytesRecovered = certBlobs.reduce(
      (sum, f) => sum + (f.base64 ? Buffer.from(f.base64, "base64").length : 0),
      0
    );
    console.log(
      JSON.stringify(
        {
          verified: true,
          createdAt: parsed.createdAt,
          sha256: actualSha,
          encryptedBytes: encBuf.length,
          decryptedBytes: plain.length,
          tableCounts: tableSummary,
          storageObjectCounts: storageSummary,
          certificateImagesVerified: certBlobs.length,
          certificateBytesRecovered: certBytesRecovered,
        },
        null,
        2
      )
    );
    return;
  }

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!supabaseUrl || !serviceKey) {
    console.error("ERROR: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
    process.exit(1);
  }

  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const bundle = {
    version: "1.0",
    createdAt: new Date().toISOString(),
    project: "gyanhub-production",
    tables: {},
    storageManifest: {},
  };

  for (const table of CRITICAL_TABLES) {
    const res = await fetchTablePaginated(supabaseUrl, serviceKey, table);
    bundle.tables[table] = {
      skipped: res.skipped,
      count: res.count,
      rows: res.rows,
    };
  }

  const includeCerts = args.includes("--include-certificates");
  const recentHours = args.includes("--include-recent-certificates")
    ? Number(args[args.indexOf("--include-recent-certificates") + 1] || 48)
    : 0;
  const certLimit = args.includes("--cert-limit")
    ? Number(args[args.indexOf("--cert-limit") + 1] || 0)
    : 0;

  for (const bucket of STORAGE_BUCKETS) {
    bundle.storageManifest[bucket] = await listBucketObjects(supabaseUrl, serviceKey, bucket);
  }

  // Optional actual certificate image binary backup (read-only download, encrypted inside bundle)
  bundle.certificateFiles = [];
  if (includeCerts || recentHours > 0) {
    const cutoffMs = recentHours > 0 ? Date.now() - recentHours * 3600 * 1000 : 0;
    const certList = (bundle.storageManifest.certificates || []).filter((f) => {
      if (!(f.size > 0 && /\.(png|jpe?g|webp)$/i.test(f.name))) return false;
      if (cutoffMs > 0) {
        const ts = f.updated_at ? Date.parse(f.updated_at) : 0;
        return Number.isFinite(ts) && ts >= cutoffMs;
      }
      return true;
    });
    const targets = certLimit > 0 ? certList.slice(0, certLimit) : certList;
    for (const item of targets) {
      const encodedPath = item.name.split("/").map(encodeURIComponent).join("/");
      const dlRes = await fetch(
        `${supabaseUrl}/storage/v1/object/authenticated/certificates/${encodedPath}`,
        { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } }
      );
      if (dlRes.ok) {
        const buf = Buffer.from(await dlRes.arrayBuffer());
        bundle.certificateFiles.push({
          name: item.name,
          mimetype: item.mimetype,
          bytes: buf.length,
          sha256: crypto.createHash("sha256").update(buf).digest("hex"),
          base64: buf.toString("base64"),
        });
      }
    }
  }

  const plainBuf = Buffer.from(JSON.stringify(bundle), "utf8");
  const encBuf = encryptBuffer(plainBuf, passphrase);
  const encPath = path.join(outDir, `gyanhub-backup-${stamp}.ghbk.enc`);
  const sha = crypto.createHash("sha256").update(encBuf).digest("hex");

  fs.writeFileSync(encPath, encBuf);
  fs.writeFileSync(`${encPath}.sha256`, `${sha}  ${path.basename(encPath)}\n`, "utf8");

  console.log(
    JSON.stringify(
      {
        ok: true,
        encryptedFile: encPath,
        sha256: sha,
        plainBytes: plainBuf.length,
        encryptedBytes: encBuf.length,
        tablesExported: Object.keys(bundle.tables).filter((t) => !bundle.tables[t].skipped).length,
        totalRows: Object.values(bundle.tables).reduce((s, t) => s + t.count, 0),
        storageObjectsIndexed: Object.values(bundle.storageManifest).reduce((s, a) => s + a.length, 0),
        certificateImagesBackedUp: bundle.certificateFiles.length,
      },
      null,
      2
    )
  );
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  run().catch((err) => {
    console.error("Backup failed:", err.message || err);
    process.exit(1);
  });
}
