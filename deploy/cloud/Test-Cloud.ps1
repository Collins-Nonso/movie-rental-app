[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$Domain)
$ErrorActionPreference = "Stop"
if ($Domain -notmatch '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.duckdns\.org$') { throw "Enter the Duck DNS hostname only." }
$base = "https://$Domain"
# Standard TLS validation is mandatory; no certificate-check bypass.
$redirect = curl.exe --silent --show-error --max-time 20 --output NUL --write-out "%{http_code}|%{redirect_url}" "http://$Domain/login"
if ($LASTEXITCODE -ne 0 -or $redirect -notmatch ('^30[1278]\|'+[regex]::Escape("$base/login")+'$')) { throw "HTTP to HTTPS redirect check failed." }
$health = Invoke-RestMethod "$base/api/v1/health" -TimeoutSec 30
$ready = Invoke-RestMethod "$base/api/v1/ready" -TimeoutSec 30
if (-not $health.success -or $health.environment -ne "production" -or -not $ready.success -or -not $ready.data.ready) { throw "Health/readiness failed." }
$page = Invoke-WebRequest "$base/login" -UseBasicParsing -TimeoutSec 30
if ($page.StatusCode -ne 200 -or -not $page.Headers["Content-Security-Policy"] -or -not $page.Headers["Strict-Transport-Security"]) { throw "SPA or security headers missing." }
function Assert-Status($uri,$expected,$headers=@{}) {
    try {
        Invoke-WebRequest $uri -Headers $headers -UseBasicParsing -TimeoutSec 20 -ErrorAction Stop | Out-Null
        throw "Expected HTTP $expected."
    } catch {
        if (-not $_.Exception.Response -or [int]$_.Exception.Response.StatusCode -ne $expected) { throw }
    }
}
Assert-Status "$base/api/v1/monitoring" 401
Assert-Status "$base/api/v1/health" 403 @{Origin="https://unapproved.example.test"}
Write-Host "CLOUD SMOKE CHECKS PASSED (trusted TLS, redirect, readiness, SPA/CSP/HSTS, authorization, origin policy)" -ForegroundColor Green
