# GyanHub Zero-Cost Backup & Recovery Runbook

## 1. Encryption Key Recovery (Independent of GitHub Actions)
- **Key Storage:** Windows CurrentUser DPAPI-encrypted file at:
  `C:\Users\user\.gyanhub-secrets\backup-encryption-key.dpapi` (ACLs restricted to current Windows user only).
- **Recovery Command (PowerShell, prints key locally only when needed for emergency restore):**
  ```powershell
  $enc = Get-Content "$env:USERPROFILE\.gyanhub-secrets\backup-encryption-key.dpapi" -Raw
  $sec = ConvertTo-SecureString $enc
  [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
  ```
- **Off-Machine Safety:** Copy the decrypted 64-char hex key once into your personal password manager (e.g., Bitwarden / Google Password Manager / 1Password) so recovery still works even if this Windows PC is lost.

## 2. Automated Daily Cloud Backup (GitHub Actions — Rs. 0/mo)
- **Schedule:** Daily at `20:15 UTC` (`02:00 AM NPT`) via `.github/workflows/daily-backup.yml`.
- **Contents:**
  - All 20 critical Supabase tables (orders, enrollments, profiles, CRM leads, certificates, courses, batches, reviews, email contacts/templates/jobs, accounting).
  - Complete Storage inventory manifest across all 6 buckets (`3,015+` objects).
  - Actual certificate image binaries created/updated in the last `48 hours` (incremental WebP binaries).
- **Encryption & Integrity:** AES-256-GCM + gzip + SHA-256 checksum, verified automatically on every run (`--verify-restore`).
- **Retention:** `7 days` (~`15 MB` total = `3%` of GitHub Free's `500 MB` private artifact quota).

## 3. Historical Certificate Binary Archive (782.72 MB — Local Encrypted Archive)
- Because the 2,562 legacy PNG/JPEG certificates total `782.72 MB` (exceeding GitHub Free's `500 MB` private artifact cap), full historical binary archival runs locally on demand using the same DPAPI key:
  ```powershell
  node scripts/backup-gyanhub.mjs --out-dir "C:\Users\user\GyanHub_Backups" --include-certificates
  ```
- *Note on Supabase Egress:* A one-time full binary pull uses `~0.78 GB` of Supabase's `5 GB/month` free egress allowance (`15.6%`).

## 4. Isolated Restoration & Verification Procedure
1. Download the desired `.ghbk.enc` + `.ghbk.enc.sha256` artifact from GitHub Actions (`daily-backup.yml`).
2. Verify SHA-256 and decrypt into memory / isolated review without touching production:
   ```powershell
   $env:BACKUP_ENCRYPTION_KEY="<key>"
   node scripts/backup-gyanhub.mjs --verify-restore .\gyanhub-backup-YYYY-MM-DD.ghbk.enc
   ```
3. Never restore test data directly into production. Always inspect decrypted table counts and restore selectively into a staging/isolated PostgreSQL instance first.
