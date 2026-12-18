[CmdletBinding()]
param()
$ErrorActionPreference = "Stop"
$backend = Resolve-Path (Join-Path $PSScriptRoot "..\..\backend")
Push-Location $backend
try {
    if (-not (Test-Path ".env.test")) { throw "Expected backend/.env.test. Configure an isolated test database first." }
    Write-Host "These existing suites write temporary test fixtures." -ForegroundColor Yellow
    if ((Read-Host "Confirm .env.test points to your isolated test database (type TEST)") -cne "TEST") { throw "Regression tests canceled." }
    $tests = @(
        "adminReportService.test.js",
        "adminBusinessService.test.js",
        "adminCustomerService.test.js",
        "walletService.test.js",
        "rentalService.test.js",
        "withdrawalService.test.js",
        "opayProvider.test.js",
        "opayCallback.test.js",
        "opayPayoutProvider.test.js",
        "opayPayoutResponse.test.js",
        "refreshTokenUtils.test.js",
        "sessionModel.test.js"
    )
    $passed = 0
    foreach ($test in $tests) {
        $file = Join-Path "src/tests" $test
        if (-not (Test-Path $file)) { throw "Missing regression suite: $file" }
        Write-Host "`nRunning $test" -ForegroundColor Cyan
        node --env-file=.env.test $file
        if ($LASTEXITCODE -ne 0) { throw "Regression suite failed: $test" }
        $passed++
    }
    Write-Host "`n$passed/$($tests.Count) BACKEND REGRESSION SUITES PASSED" -ForegroundColor Green
} finally {
    Pop-Location
}
