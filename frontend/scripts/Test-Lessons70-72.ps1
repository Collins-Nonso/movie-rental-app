[CmdletBinding()]
param([switch]$Integration,[switch]$Regression)
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Push-Location $root
try {
    if (Get-Command py -ErrorAction SilentlyContinue) {
        py -3 -m unittest discover -s deploy/cloud -p "test_*.py"
        if ($LASTEXITCODE -ne 0) { throw "Deployment tests failed." }
        py -3 scripts/ci/secret-paths.py
        if ($LASTEXITCODE -ne 0) { throw "Private file check failed." }
    } else {
        $python = Get-Command python3 -ErrorAction SilentlyContinue
        if (-not $python) { $python = Get-Command python -ErrorAction SilentlyContinue }
        if (-not $python) { throw "Python 3.10+ is required for deployment scripts and tests." }
        & $python.Source -m unittest discover -s deploy/cloud -p "test_*.py"
        if ($LASTEXITCODE -ne 0) { throw "Deployment tests failed." }
        & $python.Source scripts/ci/secret-paths.py
        if ($LASTEXITCODE -ne 0) { throw "Private file check failed." }
    }
    node --check backend/src/services/runtime/config.js
    if ($LASTEXITCODE -ne 0) { throw "Runtime configuration syntax failed." }
    node --check backend/src/scripts/createStagingAdmin.js
    if ($LASTEXITCODE -ne 0) { throw "Administrator script syntax failed." }
} finally { Pop-Location }
& (Join-Path $PSScriptRoot "Test-Lessons67-69.ps1") -Integration:$Integration -Regression:$Regression
Write-Host "SELECTED LESSONS 70-72 LOCAL CHECKS PASSED" -ForegroundColor Green
