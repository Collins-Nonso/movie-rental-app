[CmdletBinding()]
param([switch]$Docker)
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Push-Location $root
try {
    if (Get-Command py -ErrorAction SilentlyContinue) {
        $python = "py"; $prefix = @("-3")
    } else {
        $python = "python"; $prefix = @()
    }
    & $python @prefix -m unittest discover -s deploy/cloud -p "test_*.py"
    if ($LASTEXITCODE -ne 0) { throw "Deployment unit tests failed." }
    & $python @prefix scripts/ci/secret-paths.py
    if ($LASTEXITCODE -ne 0) { throw "Private file check failed." }
    & $python @prefix -m py_compile scripts/ci/test-images.py
    if ($LASTEXITCODE -ne 0) { throw "Container smoke test syntax failed." }
    node --check scripts/ci/media-smoke.cjs
    if ($LASTEXITCODE -ne 0) { throw "Media smoke test syntax failed." }
    if ($Docker) {
        $dockerOs = docker info --format '{{.OSType}}'
        if ($LASTEXITCODE -ne 0 -or $dockerOs -ne "linux") { throw "Start Docker Desktop in Linux-container mode." }
        & $python @prefix scripts/ci/test-images.py --build
        if ($LASTEXITCODE -ne 0) { throw "Container checks failed." }
    } else {
        Write-Host "Docker builds and fresh scans will run on GitHub Actions." -ForegroundColor Yellow
    }
    Write-Host "SELECTED CONTAINER REMEDIATION CHECKS PASSED" -ForegroundColor Green
} finally { Pop-Location }
