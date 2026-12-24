#requires -Version 5.1
<#
.SYNOPSIS
  Securely installs newly rotated Resend & Brevo credentials into Vercel Production
  using hidden interactive input. NEVER echoes keys to terminal, logs, or disk.
#>

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Read-SecretPlain([string]$Prompt) {
  $sec = Read-Host $Prompt -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

function Set-VercelProdSecret([string]$Name, [string]$Value) {
  if ([string]::IsNullOrWhiteSpace($Value)) {
    Write-Host "[SKIP] $Name left blank." -ForegroundColor DarkGray
    return
  }
  # Remove existing if present (ignore errors if absent)
  $env:CI = '1'
  npx --yes vercel@latest env rm $Name production --yes 2>$null | Out-Null
  $Value | npx --yes vercel@latest env add $Name production --sensitive
  if ($LASTEXITCODE -ne 0) { throw "Failed to add $Name to Vercel production." }
  Write-Host "[OK] $Name saved as sensitive Vercel production variable." -ForegroundColor Green
}

Write-Host "=== GyanHub Rotated Email Credentials -> Vercel Production ===" -ForegroundColor Cyan
Write-Host "Ensure you have REVOKED the previously shared keys and generated FRESH keys." -ForegroundColor Yellow

$resendKey = Read-SecretPlain "New ROTATED RESEND_API_KEY (GyanHub-Production-Email, hidden)"
$brevoKey = Read-SecretPlain "New ROTATED BREVO_API_KEY (GyanHub-Email-Management, hidden)"
$resendWh = Read-SecretPlain "RESEND_WEBHOOK_SECRET (whsec_..., optional - Enter to skip)"
$brevoWh = Read-SecretPlain "BREVO_WEBHOOK_SECRET (optional - Enter to skip)"
$sweepSec = Read-SecretPlain "EMAIL_SWEEP_SECRET (random 32+ char token, optional - Enter to skip)"

Push-Location 'C:\Users\user\Desktop\tuition-website'
try {
  Set-VercelProdSecret 'RESEND_API_KEY' $resendKey
  Set-VercelProdSecret 'BREVO_API_KEY' $brevoKey
  Set-VercelProdSecret 'RESEND_WEBHOOK_SECRET' $resendWh
  Set-VercelProdSecret 'BREVO_WEBHOOK_SECRET' $brevoWh
  Set-VercelProdSecret 'EMAIL_SWEEP_SECRET' $sweepSec
  Write-Host "`nAll provided secrets installed securely in Vercel Production." -ForegroundColor Green
}
finally {
  Pop-Location
  $resendKey = $brevoKey = $resendWh = $brevoWh = $sweepSec = $null
  [GC]::Collect()
}
