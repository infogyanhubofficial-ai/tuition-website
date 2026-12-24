# GyanHub — One-Command Zero-Cost Email Scheduler Activation (Migration 044)
# Prompts interactively (hidden input) for the Supabase Postgres password and existing EMAIL_SWEEP_SECRET.
# Never prints or logs secrets. Clears temporary credentials in `finally`.

$ErrorActionPreference = "Stop"
$psql = "C:\Program Files\PostgreSQL\19\bin\psql.exe"
if (-not (Test-Path $psql)) {
  throw "PostgreSQL 19 psql.exe not found at $psql"
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$migrationFile = Join-Path $repoRoot "supabase\migrations\202612240044_zero_cost_email_scheduler.sql"
if (-not (Test-Path $migrationFile)) {
  throw "Migration 044 file not found at $migrationFile"
}

$dbHost = "aws-0-ap-south-1.pooler.supabase.com"
$dbPort = "5432"
$dbUser = "postgres.zuktarghyexwodqnnxlu"
$dbName = "postgres"

$secDbPass = Read-Host "Enter Supabase Production Postgres Password (hidden)" -AsSecureString
$secSweep  = Read-Host "Enter existing Production EMAIL_SWEEP_SECRET (hidden)" -AsSecureString

$bstrPass  = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secDbPass)
$bstrSweep = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secSweep)

try {
  $env:PGPASSWORD = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstrPass)
  $env:PGSSLMODE  = "require"
  $sweepPlain     = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstrSweep).Trim()

  if ($sweepPlain.Length -lt 16) {
    throw "EMAIL_SWEEP_SECRET appears too short (< 16 chars). Aborting safely."
  }

  Write-Host "1/4 Checking pre-activation email queue state..." -ForegroundColor Cyan
  $preSql = @"
SELECT
  (SELECT global_enabled FROM public.email_settings WHERE id = 1) AS global_enabled,
  (SELECT count(*) FROM public.email_jobs WHERE status = 'queued' AND scheduled_at <= now() AND next_attempt_at <= now()) AS due_now,
  (SELECT count(*) FROM public.email_jobs WHERE status = 'delivered') AS delivered_total;
"@
  $preSql | & $psql -h $dbHost -p $dbPort -U $dbUser -d $dbName -v ON_ERROR_STOP=1
  if ($LASTEXITCODE -ne 0) { throw "Pre-check failed." }

  Write-Host "2/4 Configuring Vault secret 'email_sweep_secret' (idempotent, value hidden)..." -ForegroundColor Cyan
  $vaultSql = @"
DO `$v`$
DECLARE
  v_id uuid;
BEGIN
  SELECT id INTO v_id FROM vault.secrets WHERE name = 'email_sweep_secret' LIMIT 1;
  IF v_id IS NULL THEN
    PERFORM vault.create_secret(:'sweep_val', 'email_sweep_secret', 'Bearer token for /api/email/sweep');
  ELSE
    PERFORM vault.update_secret(v_id, :'sweep_val', 'email_sweep_secret', 'Bearer token for /api/email/sweep');
  END IF;
END;
`$v`$;
"@
  $vaultSql | & $psql -h $dbHost -p $dbPort -U $dbUser -d $dbName -v ON_ERROR_STOP=1 -v "sweep_val=$sweepPlain" -q
  if ($LASTEXITCODE -ne 0) { throw "Vault secret configuration failed." }

  Write-Host "3/4 Applying Migration 044 (pg_cron 2-minute empty-queue-aware scheduler)..." -ForegroundColor Cyan
  & $psql -h $dbHost -p $dbPort -U $dbUser -d $dbName -v ON_ERROR_STOP=1 -f $migrationFile
  if ($LASTEXITCODE -ne 0) { throw "Migration 044 failed." }

  Write-Host "4/4 Verifying active cron job and empty-queue guard..." -ForegroundColor Cyan
  $postSql = @"
SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname = 'gyanhub_email_due_sweep_2m';
SELECT 'vault_configured=' || EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'email_sweep_secret' AND length(trim(decrypted_secret)) >= 16);
SELECT 'dispatch_check_result=' || public.dispatch_due_email_jobs_if_any();
"@
  $postSql | & $psql -h $dbHost -p $dbPort -U $dbUser -d $dbName -v ON_ERROR_STOP=1
  if ($LASTEXITCODE -ne 0) { throw "Post-activation verification failed." }

  Write-Host "ALL MIGRATION 044 ACTIVATION CHECKS PASSED." -ForegroundColor Green
} finally {
  $env:PGPASSWORD = $null
  $sweepPlain = $null
  if ($bstrPass  -ne [IntPtr]::Zero) { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstrPass) }
  if ($bstrSweep -ne [IntPtr]::Zero) { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstrSweep) }
}
