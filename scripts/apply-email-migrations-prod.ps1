#requires -Version 5.1
<#
.SYNOPSIS
  GyanHub Controlled Production Migration Script for Migrations 042 & 043.
  Uses PostgreSQL 19 (C:\Program Files\PostgreSQL\19\bin), hidden interactive password,
  fresh verified backup + SHA256 + DPAPI copy, pre/post baselines, and ON_ERROR_STOP=1.
  NEVER logs or persists the database password.
#>

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$PgBin = 'C:\Program Files\PostgreSQL\19\bin'
$Psql = Join-Path $PgBin 'psql.exe'
$PgDump = Join-Path $PgBin 'pg_dump.exe'
$PgRestore = Join-Path $PgBin 'pg_restore.exe'

foreach ($exe in @($Psql, $PgDump, $PgRestore)) {
  if (-not (Test-Path -LiteralPath $exe)) {
    throw "Required PostgreSQL 19 executable not found: $exe"
  }
}

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
$Mig042 = Join-Path $RepoRoot 'supabase\migrations\202612230042_remaining_payment_guard.sql'
$Mig043 = Join-Path $RepoRoot 'supabase\migrations\202612230043_email_management_foundation.sql'

$ExpectedHash042 = '07EDD45B79F5BAF7BF5B906B5A6C94FBC5279ED8614AAAED001DAD1A27EF1949'
$ExpectedHash043 = '7D1A4337B7CC45175750B1B00BA2EEBB66C6FA4A142D9B51887FC7DD757494F2'

$ActualHash042 = (Get-FileHash -Algorithm SHA256 -LiteralPath $Mig042).Hash.ToUpperInvariant()
$ActualHash043 = (Get-FileHash -Algorithm SHA256 -LiteralPath $Mig043).Hash.ToUpperInvariant()

if ($ActualHash042 -ne $ExpectedHash042) {
  throw "Migration 042 SHA256 mismatch! Expected $ExpectedHash042, got $ActualHash042"
}
if ($ActualHash043 -ne $ExpectedHash043) {
  throw "Migration 043 SHA256 mismatch! Expected $ExpectedHash043, got $ActualHash043"
}
Write-Host "[OK] Migration 042 & 043 SHA256 hashes verified." -ForegroundColor Green

$DbHost = Read-Host 'Production Supabase DB host (press Enter for db.zuktarghyexwodqnnxlu.supabase.co)'
if ([string]::IsNullOrWhiteSpace($DbHost)) { $DbHost = 'db.zuktarghyexwodqnnxlu.supabase.co' }
$DbPort = Read-Host 'DB port (press Enter for 5432)'
if ([string]::IsNullOrWhiteSpace($DbPort)) { $DbPort = '5432' }
$DbUser = Read-Host 'DB user (press Enter for postgres)'
if ([string]::IsNullOrWhiteSpace($DbUser)) { $DbUser = 'postgres' }
$DbName = 'postgres'

$SecPass = Read-Host 'Enter production Supabase DB password (hidden)' -AsSecureString
$Bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecPass)
$PlainPass = [Runtime.InteropServices.Marshal]::PtrToStringAuto($Bstr)
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($Bstr)

$BackupDir = 'C:\Users\user\AppData\Local\GyanHub\Backups'
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$DumpFile = Join-Path $BackupDir "pre-email-042-043-$Stamp.dump"
$DpapiFile = "$DumpFile.dpapi"

try {
  $env:PGPASSWORD = $PlainPass
  $env:PGSSLMODE = 'require'

  Write-Host "`n[1/7] Verifying SSL connection and target production database..." -ForegroundColor Cyan
  $targetInfo = & $Psql -X -h $DbHost -p $DbPort -U $DbUser -d $DbName -v ON_ERROR_STOP=1 -At -c "SELECT current_database(), current_user, inet_server_addr(), (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()), (SELECT COUNT(*) FROM public.orders_v2 WHERE deleted = false);"
  if ($LASTEXITCODE -ne 0) { throw "Connection failed." }
  Write-Host "Connected: $targetInfo" -ForegroundColor Yellow

  $confirm = Read-Host "Confirm this is the intended GyanHub production database? Type YES to continue"
  if ($confirm -ne 'YES') { throw "Aborted by operator." }

  Write-Host "`n[2/7] Creating fresh production backup ($DumpFile)..." -ForegroundColor Cyan
  & $PgDump -h $DbHost -p $DbPort -U $DbUser -d $DbName -Fc --no-owner --no-privileges -f $DumpFile
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed." }

  Write-Host "[3/7] Verifying archive readability with pg_restore --list..." -ForegroundColor Cyan
  $listOut = & $PgRestore --list $DumpFile
  if ($LASTEXITCODE -ne 0 -or $listOut.Count -lt 20) { throw "pg_restore verification failed." }
  Write-Host "[OK] Archive verified ($($listOut.Count) TOC entries)." -ForegroundColor Green

  Write-Host "[4/7] Computing SHA256 and writing DPAPI-encrypted copy..." -ForegroundColor Cyan
  $dumpHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $DumpFile).Hash
  "$dumpHash  $(Split-Path -Leaf $DumpFile)" | Set-Content -LiteralPath "$DumpFile.sha256" -Encoding ASCII

  Add-Type -AssemblyName System.Security
  $rawBytes = [IO.File]::ReadAllBytes($DumpFile)
  $encBytes = [Security.Cryptography.ProtectedData]::Protect($rawBytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
  [IO.File]::WriteAllBytes($DpapiFile, $encBytes)
  $dpapiHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $DpapiFile).Hash
  "$dpapiHash  $(Split-Path -Leaf $DpapiFile)" | Set-Content -LiteralPath "$DpapiFile.sha256" -Encoding ASCII
  Write-Host "[OK] Dump SHA256: $dumpHash" -ForegroundColor Green
  Write-Host "[OK] DPAPI SHA256: $dpapiHash" -ForegroundColor Green

  Write-Host "`n[5/7] Capturing pre-migration financial, certificate, VAT, commission & RLS baselines..." -ForegroundColor Cyan
  $baselineSql = @"
SELECT
  (SELECT COUNT(*) FROM public.orders_v2 WHERE deleted = false) AS active_orders,
  (SELECT COALESCE(SUM(locked_price),0) FROM public.orders_v2 WHERE deleted = false) AS locked_sum,
  (SELECT COALESCE(SUM(paid_amount),0) FROM public.orders_v2 WHERE deleted = false) AS paid_sum,
  (SELECT COALESCE(SUM(remaining_amount),0) FROM public.orders_v2 WHERE deleted = false) AS remaining_sum,
  (SELECT COUNT(*) FROM public.certificates WHERE deleted = false) AS active_certs,
  (SELECT COUNT(*) FROM public.vat_bills) AS vat_rows,
  (SELECT COUNT(*) FROM public.gyanhub_accounting) AS erp_rows,
  (SELECT COUNT(*) FROM public.desk_commissions) AS commission_rows,
  (SELECT COUNT(*) FROM pg_policies WHERE schemaname = 'public') AS rls_policies;
"@
  $preBase = & $Psql -X -h $DbHost -p $DbPort -U $DbUser -d $DbName -v ON_ERROR_STOP=1 -At -c $baselineSql
  if ($LASTEXITCODE -ne 0) { throw "Baseline capture failed." }
  Write-Host "PRE-BASELINE:  $preBase" -ForegroundColor Yellow

  Write-Host "`n[6/7] Applying Migrations 042 and 043 with ON_ERROR_STOP=1..." -ForegroundColor Cyan
  $has042 = & $Psql -X -h $DbHost -p $DbPort -U $DbUser -d $DbName -v ON_ERROR_STOP=1 -At -c "SELECT to_regprocedure('public.checkout_service_state(uuid,timestamptz)') IS NOT NULL;"
  if ($has042 -eq 't') {
    Write-Host "[SKIP] Migration 042 already present (checkout_service_state exists)." -ForegroundColor Yellow
  } else {
    & $Psql -X -h $DbHost -p $DbPort -U $DbUser -d $DbName -v ON_ERROR_STOP=1 -f $Mig042
    if ($LASTEXITCODE -ne 0) { throw "Migration 042 failed!" }
    Write-Host "[OK] Migration 042 applied." -ForegroundColor Green
  }

  $has043 = & $Psql -X -h $DbHost -p $DbPort -U $DbUser -d $DbName -v ON_ERROR_STOP=1 -At -c "SELECT to_regclass('public.email_contacts') IS NOT NULL;"
  if ($has043 -eq 't') {
    Write-Host "[SKIP] Migration 043 already present (email_contacts exists)." -ForegroundColor Yellow
  } else {
    & $Psql -X -h $DbHost -p $DbPort -U $DbUser -d $DbName -v ON_ERROR_STOP=1 -f $Mig043
    if ($LASTEXITCODE -ne 0) { throw "Migration 043 failed!" }
    Write-Host "[OK] Migration 043 applied." -ForegroundColor Green
  }

  Write-Host "`n[7/7] Running post-migration integrity, RLS, and OFF-default checks..." -ForegroundColor Cyan
  $postBase = & $Psql -X -h $DbHost -p $DbPort -U $DbUser -d $DbName -v ON_ERROR_STOP=1 -At -c $baselineSql
  Write-Host "POST-BASELINE: $postBase" -ForegroundColor Yellow
  if ($preBase -ne $postBase) {
    Write-Warning "Baseline changed between pre and post snapshot (verify if live traffic occurred during migration)."
  } else {
    Write-Host "[OK] Financial, certificate, VAT, ERP, commission & RLS baselines 100% unchanged!" -ForegroundColor Green
  }

  $verifySql = @"
SELECT
  (SELECT global_enabled FROM public.email_settings WHERE id = 1) AS global_enabled,
  (SELECT test_mode FROM public.email_settings WHERE id = 1) AS test_mode,
  (SELECT COUNT(*) FROM public.email_automation_rules WHERE enabled = true) AS enabled_rules,
  (SELECT COUNT(*) FROM public.email_templates) AS templates_seeded,
  has_table_privilege('anon', 'public.email_contacts', 'SELECT') AS anon_contacts,
  has_table_privilege('authenticated', 'public.email_jobs', 'SELECT') AS auth_jobs,
  has_table_privilege('service_role', 'public.email_jobs', 'SELECT') AS srv_jobs;
"@
  $verifyOut = & $Psql -X -h $DbHost -p $DbPort -U $DbUser -d $DbName -v ON_ERROR_STOP=1 -At -c $verifySql
  Write-Host "EMAIL VERIFY (expect f|t|0|12|f|f|t): $verifyOut" -ForegroundColor Green
  if ($verifyOut -ne 'f|t|0|12|f|f|t') {
    throw "Post-migration email security/OFF-default check failed: $verifyOut"
  }

  Write-Host "`nALL MIGRATION CHECKS PASSED SUCCESSFULLY." -ForegroundColor Green
}
finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  Remove-Item Env:PGSSLMODE -ErrorAction SilentlyContinue
  $PlainPass = $null
  $SecPass = $null
  [GC]::Collect()
  Write-Host "[OK] Temporary database credentials cleared from session." -ForegroundColor DarkGray
}
