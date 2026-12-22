[CmdletBinding()]
param([switch]$Integration,[switch]$Regression)
$ErrorActionPreference = "Stop"
# Runs dependency-free streaming checks first, then existing frontend/unit/browser/audit.
& (Join-Path $PSScriptRoot "Test-Streaming.ps1") -Integration:$Integration
& (Join-Path $PSScriptRoot "Test-Frontend.ps1")
if ($Regression) {
    & (Join-Path $PSScriptRoot "Test-BackendRegression.ps1")
}
Write-Host "SELECTED LESSONS 58-60 CHECKS PASSED" -ForegroundColor Green
