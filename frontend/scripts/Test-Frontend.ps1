$ErrorActionPreference = "Stop"
Push-Location (Join-Path $PSScriptRoot "..")
try {
    npm ci
    if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed" }
    npm test
    if ($LASTEXITCODE -ne 0) { throw "Unit tests failed" }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Build failed" }
    npx playwright install chromium
    if ($LASTEXITCODE -ne 0) { throw "Browser installation failed" }
    npm run test:e2e
    if ($LASTEXITCODE -ne 0) { throw "Browser tests failed" }
    npm audit --omit=dev
    if ($LASTEXITCODE -ne 0) { throw "Production dependency audit needs review" }
    Write-Host "`nALL FRONTEND CHECKS PASSED" -ForegroundColor Green
} finally {
    Pop-Location
}
