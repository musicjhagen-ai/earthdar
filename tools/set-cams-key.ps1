# Stores the Copernicus (CAMS) API key for the pollen and air-quality forecast maps.
#   powershell -ExecutionPolicy Bypass -File tools\set-cams-key.ps1
# Asks for the key (typing is hidden), then saves it as CAMS_API_KEY in two places:
#   - the Cloudflare Worker (wrangler secret put)
#   - the GitHub repo, for the daily data job (gh secret set), when the GitHub CLI is installed and signed in
# The key is never written to a file or shown on screen.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

$secure = Read-Host "Paste the CAMS API key (hidden), then press Enter" -AsSecureString
$key = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)).Trim()
if ($key -match "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}") { $key = $Matches[0] }   # the whole "url: ... key: ..." block pasted: keep only the token
if (-not $key) { Write-Host "No key entered; nothing changed."; exit 1 }

Write-Host "`nCloudflare Worker..."
$key | npx wrangler secret put CAMS_API_KEY
if ($LASTEXITCODE -ne 0) { Write-Host "wrangler failed (run 'npx wrangler login' first?)"; exit 1 }

if (Get-Command gh -ErrorAction SilentlyContinue) {
  Write-Host "`nGitHub repo secret..."
  $key | gh secret set CAMS_API_KEY --repo musicjhagen-ai/earthdar
  if ($LASTEXITCODE -ne 0) { Write-Host "gh failed; the Worker secret is set. Add it on GitHub by hand if needed." }
} else {
  Write-Host "`nGitHub CLI not found: skipped the repo secret (fine if you already added it on github.com)."
}
$key = $null
Write-Host "`nDone: CAMS_API_KEY is stored."
