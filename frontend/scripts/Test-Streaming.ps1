[CmdletBinding()]
param([switch]$Integration)
$ErrorActionPreference = "Stop"
$backend = Resolve-Path (Join-Path $PSScriptRoot "..\..\backend")
Push-Location $backend
try {
    $files = @(
        "src/app.js",
        "src/server.js",
        "src/routes/streamingRoutes.js",
        "src/models/MovieMedia.js",
        "src/models/PlaybackProgress.js",
        "src/services/media/core.js",
        "src/tests/streamingFixture.js",
        "src/tests/streamingCore.test.js",
        "src/tests/streamingIntegration.test.js"
    )
    foreach ($file in $files) {
        node --check $file
        if ($LASTEXITCODE -ne 0) { throw "Syntax check failed: $file" }
    }
    node --test src/tests/streamingCore.test.js
    if ($LASTEXITCODE -ne 0) { throw "Streaming core tests failed." }
    if ($Integration) {
        if (-not (Test-Path ".env.test")) { throw "Configure backend/.env.test using your isolated test database." }
        if ([Environment]::GetEnvironmentVariable("MONGODB_URI", "Process")) { throw "Remove the process MONGODB_URI override so .env.test is authoritative." }
        if ((Read-Host "Confirm .env.test points to your isolated TEST database (type TEST)") -cne "TEST") { throw "Integration tests canceled." }
        $old = $env:MOVIE_SHOP_STREAMING_TEST_CONFIRMED
        try {
            $env:MOVIE_SHOP_STREAMING_TEST_CONFIRMED = "TEST"
            node --env-file=.env.test src/tests/streamingIntegration.test.js
            if ($LASTEXITCODE -ne 0) { throw "Streaming integration tests failed." }
        } finally {
            if ($null -eq $old) { Remove-Item Env:MOVIE_SHOP_STREAMING_TEST_CONFIRMED -ErrorAction SilentlyContinue }
            else { $env:MOVIE_SHOP_STREAMING_TEST_CONFIRMED = $old }
        }
    }
    Write-Host "STREAMING CHECKS PASSED" -ForegroundColor Green
} finally {
    Pop-Location
}
