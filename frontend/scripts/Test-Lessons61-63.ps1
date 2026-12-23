[CmdletBinding()]
param([switch]$Integration,[switch]$Regression)
$ErrorActionPreference = "Stop"
$backend = Resolve-Path (Join-Path $PSScriptRoot "..\..\backend")
Push-Location $backend
try {
    foreach ($file in @("src/app.js","src/routes/engagementRoutes.js","src/models/MoviePreference.js","src/models/MovieReview.js","src/models/NotificationReceipt.js","src/services/engagement/core.js","src/tests/engagementCore.test.js","src/tests/engagementIntegration.test.js")) {
        node --check $file
        if ($LASTEXITCODE -ne 0) { throw "Syntax check failed: $file" }
    }
    node --test src/tests/engagementCore.test.js
    if ($LASTEXITCODE -ne 0) { throw "Engagement core tests failed." }
    if ($Integration) {
        if (-not (Test-Path ".env.test")) { throw "Configure backend/.env.test for an isolated database." }
        if ([Environment]::GetEnvironmentVariable("MONGODB_URI", "Process")) { throw "Remove the process MONGODB_URI override first." }
        if ((Read-Host "Confirm .env.test points to your isolated TEST database (type TEST)") -cne "TEST") { throw "Integration tests canceled." }
        $old = $env:MOVIE_SHOP_ENGAGEMENT_TEST_CONFIRMED
        try {
            $env:MOVIE_SHOP_ENGAGEMENT_TEST_CONFIRMED = "TEST"
            node --env-file=.env.test src/tests/engagementIntegration.test.js
            if ($LASTEXITCODE -ne 0) { throw "Engagement integration tests failed." }
        } finally {
            if ($null -eq $old) { Remove-Item Env:MOVIE_SHOP_ENGAGEMENT_TEST_CONFIRMED -ErrorAction SilentlyContinue }
            else { $env:MOVIE_SHOP_ENGAGEMENT_TEST_CONFIRMED = $old }
        }
    }
} finally {
    Pop-Location
}
& (Join-Path $PSScriptRoot "Test-MediaAccount.ps1") -Integration:$Integration -Regression:$Regression
Write-Host "SELECTED LESSONS 61-63 CHECKS PASSED" -ForegroundColor Green
