[CmdletBinding()]
param()
$ErrorActionPreference = "Stop"
$base = "http://localhost:8080"
$health = Invoke-RestMethod "$base/api/v1/health" -TimeoutSec 10
$ready = Invoke-RestMethod "$base/api/v1/ready" -TimeoutSec 10
if (-not $health.success -or -not $ready.success -or -not $ready.data.ready) { throw "Staging health or readiness failed." }
$page = Invoke-WebRequest "$base/login" -UseBasicParsing -TimeoutSec 10
if ($page.StatusCode -ne 200 -or -not $page.Headers["Content-Security-Policy"]) { throw "SPA or security header missing." }
try {
    Invoke-WebRequest "$base/api/v1/monitoring" -UseBasicParsing -TimeoutSec 10 -ErrorAction Stop | Out-Null
    throw "Administrator monitoring endpoint unexpectedly accessible."
} catch {
    if (-not $_.Exception.Response -or [int]$_.Exception.Response.StatusCode -ne 401) { throw }
}
try {
    Invoke-WebRequest "$base/api/v1/health" -Headers @{Origin="https://unapproved.example.test"} -UseBasicParsing -TimeoutSec 10 -ErrorAction Stop | Out-Null
    throw "Unapproved origin unexpectedly allowed."
} catch {
    if (-not $_.Exception.Response -or [int]$_.Exception.Response.StatusCode -ne 403) { throw }
}
Write-Host "STAGING SMOKE CHECKS PASSED (health, database readiness, SPA/CSP, role protection, origin restriction)" -ForegroundColor Green
