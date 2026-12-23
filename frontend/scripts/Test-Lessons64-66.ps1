[CmdletBinding()]
param([switch]$Integration,[switch]$Regression)
$ErrorActionPreference = "Stop"
$backend = Resolve-Path (Join-Path $PSScriptRoot "..\..\backend")
Push-Location $backend
try {
    foreach ($file in @("src/app.js","src/routes/operationsRoutes.js","src/models/AppSetting.js","src/models/AppAnnouncement.js","src/models/SupportTicket.js","src/models/MovieReview.js","src/services/operations/core.js","src/services/operations/settings.js","src/tests/operationsCore.test.js","src/tests/operationsIntegration.test.js")) {
        node --check $file
        if ($LASTEXITCODE -ne 0) { throw "Syntax check failed: $file" }
    }
    node --test src/tests/operationsCore.test.js
    if ($LASTEXITCODE -ne 0) { throw "Operations core tests failed." }
    if ($Integration) {
        if (-not (Test-Path ".env.test")) { throw "Configure backend/.env.test for an isolated database." }
        if ([Environment]::GetEnvironmentVariable("MONGODB_URI", "Process")) { throw "Remove the process MONGODB_URI override first." }
        if ((Read-Host "Confirm .env.test points to your isolated TEST database (type TEST)") -cne "TEST") { throw "Integration tests canceled." }
        $old = $env:MOVIE_SHOP_OPERATIONS_TEST_CONFIRMED
        try {
            $env:MOVIE_SHOP_OPERATIONS_TEST_CONFIRMED = "TEST"
            node --env-file=.env.test src/tests/operationsIntegration.test.js
            if ($LASTEXITCODE -ne 0) { throw "Operations integration tests failed." }
        } finally {
            if ($null -eq $old) { Remove-Item Env:MOVIE_SHOP_OPERATIONS_TEST_CONFIRMED -ErrorAction SilentlyContinue }
            else { $env:MOVIE_SHOP_OPERATIONS_TEST_CONFIRMED = $old }
        }
    }
} finally {
    Pop-Location
}
& (Join-Path $PSScriptRoot "Test-Lessons61-63.ps1") -Integration:$Integration -Regression:$Regression
Write-Host "SELECTED LESSONS 64-66 CHECKS PASSED" -ForegroundColor Green
