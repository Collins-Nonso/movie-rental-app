[CmdletBinding()]
param([switch]$Integration,[switch]$Regression)
$ErrorActionPreference = "Stop"
$backend = Resolve-Path (Join-Path $PSScriptRoot "..\..\backend")
Push-Location $backend
try {
    foreach ($file in @("src/app.js","src/server.js","src/config/database.js","src/routes/authRoutes.js","src/routes/monitoringRoutes.js","src/routes/operationsRoutes.js","src/routes/engagementRoutes.js","src/services/runtime/config.js","src/services/runtime/monitoring.js","src/services/runtime/rateLimits.js","src/scripts/createStagingAdmin.js","src/tests/runtimeCore.test.js","src/tests/runtimeHttp.test.js","src/tests/runtimeIntegration.test.js")) {
        node --check $file
        if ($LASTEXITCODE -ne 0) { throw "Syntax check failed: $file" }
    }
    node --test src/tests/runtimeCore.test.js src/tests/runtimeHttp.test.js
    if ($LASTEXITCODE -ne 0) { throw "Runtime core/HTTP tests failed." }
    if ($Integration) {
        if (-not (Test-Path ".env.test")) { throw "Configure backend/.env.test for an isolated database." }
        if ([Environment]::GetEnvironmentVariable("MONGODB_URI","Process")) { throw "Remove the process MONGODB_URI override first." }
        if ((Read-Host "Confirm .env.test points to your isolated TEST database (type TEST)") -cne "TEST") { throw "Integration tests canceled." }
        $old = $env:MOVIE_SHOP_RUNTIME_TEST_CONFIRMED
        try {
            $env:MOVIE_SHOP_RUNTIME_TEST_CONFIRMED = "TEST"
            node --env-file=.env.test src/tests/runtimeIntegration.test.js
            if ($LASTEXITCODE -ne 0) { throw "Runtime integration checks failed." }
        } finally {
            if ($null -eq $old) { Remove-Item Env:MOVIE_SHOP_RUNTIME_TEST_CONFIRMED -ErrorAction SilentlyContinue }
            else { $env:MOVIE_SHOP_RUNTIME_TEST_CONFIRMED = $old }
        }
    }
    npm audit --omit=dev
    if ($LASTEXITCODE -ne 0) { throw "Backend production dependency audit needs review." }
} finally {
    Pop-Location
}
& (Join-Path $PSScriptRoot "Test-Lessons64-66.ps1") -Integration:$Integration -Regression:$Regression
Write-Host "SELECTED LESSONS 67-69 CHECKS PASSED" -ForegroundColor Green
