#requires -Version 5.1
<#
.SYNOPSIS
  Securely installs ONLY RESEND_WEBHOOK_SECRET and BREVO_WEBHOOK_SECRET into Vercel Production
  using hidden interactive input. Leaves existing API keys untouched.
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
  $env:CI = '1'
  npx --yes vercel@latest env rm $Name production --yes 2>$null | Out-Null
  $Value | npx --yes vercel@latest env add $Name production --sensitive
  if ($LASTEXITCODE -ne 0) { throw "Failed to add $Name to Vercel production." }
  Write-Host "[OK] $Name saved as sensitive Vercel production secret." -ForegroundColor Green
}

Write-Host "=== GyanHub Webhook Signing Secrets -> Vercel Production ===" -ForegroundColor Cyan
$resendWh = Read-SecretPlain "Paste RESEND_WEBHOOK_SECRET (whsec_..., hidden)"
$brevoWh  = Read-SecretPlain "Paste BREVO_WEBHOOK_SECRET (the Bearer Token you set in Brevo Step 2, hidden)"

Push-Location 'C:\Users\user\Desktop\tuition-website'
try {
  Set-VercelProdSecret 'RESEND_WEBHOOK_SECRET' $resendWh
  Set-VercelProdSecret 'BREVO_WEBHOOK_SECRET' $brevoWh
  Write-Host "`nWebhook secrets saved cleanly. Reply 'Webhook secrets saved' so Antigravity can redeploy and verify live delivery events." -ForegroundColor Green
}
finally {
  Pop-Location
  $resendWh = $brevoWh = $null
  [GC]::Collect()
}
