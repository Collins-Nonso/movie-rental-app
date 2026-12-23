[CmdletBinding()]
param([switch]$Integration,[switch]$Regression)
$ErrorActionPreference = "Stop"
$backend = Resolve-Path (Join-Path $PSScriptRoot "..\..\backend")
Push-Location $backend
try {
    $files = @(
        "src/app.js", "src/models/Movie.js", "src/models/User.js",
        "src/controllers/authController.js", "src/controllers/userController.js",
        "src/routes/userRoutes.js", "src/validators/movieValidator.js",
        "src/routes/imageRoutes.js", "src/routes/emailChangeRoutes.js",
        "src/routes/streamingRoutes.js", "src/services/media/images.js",
        "src/services/media/trailer.js", "src/services/media/conversion.js",
        "src/services/emailChange.js", "src/tests/mediaAccountCore.test.js",
        "src/tests/mediaAccountIntegration.test.js"
    )
    foreach ($file in $files) {
        node --check $file
        if ($LASTEXITCODE -ne 0) { throw "Syntax check failed: $file" }
    }
    node --test src/tests/mediaAccountCore.test.js
    if ($LASTEXITCODE -ne 0) { throw "Media/account core tests failed." }
    if ($Integration) {
        if (-not (Test-Path ".env.test")) { throw "Configure backend/.env.test for an isolated database." }
        if ([Environment]::GetEnvironmentVariable("MONGODB_URI", "Process")) { throw "Remove the process MONGODB_URI override first." }
        if ((Read-Host "Confirm .env.test points to your isolated TEST database (type TEST)") -cne "TEST") { throw "Integration tests canceled." }
        $old = $env:MOVIE_SHOP_MEDIA_ACCOUNT_TEST_CONFIRMED
        try {
            $env:MOVIE_SHOP_MEDIA_ACCOUNT_TEST_CONFIRMED = "TEST"
            node --env-file=.env.test src/tests/mediaAccountIntegration.test.js
            if ($LASTEXITCODE -ne 0) { throw "Media/account integration tests failed." }
        } finally {
            if ($null -eq $old) { Remove-Item Env:MOVIE_SHOP_MEDIA_ACCOUNT_TEST_CONFIRMED -ErrorAction SilentlyContinue }
            else { $env:MOVIE_SHOP_MEDIA_ACCOUNT_TEST_CONFIRMED = $old }
        }
    }
} finally {
    Pop-Location
}
& (Join-Path $PSScriptRoot "Test-Lessons58-60.ps1") -Integration:$Integration -Regression:$Regression
Write-Host "SELECTED MEDIA AND ACCOUNT CHECKS PASSED" -ForegroundColor Green
