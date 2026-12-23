[CmdletBinding()]
param()
$ErrorActionPreference = "Stop"
$credential = Get-Credential -Message "Create a staging-only administrator (email and unique password)"
if (-not $credential) { throw "Canceled." }
$oldEncoding = $OutputEncoding
try {
    $OutputEncoding = New-Object System.Text.UTF8Encoding($false)
    $json = @{email=$credential.UserName;password=$credential.GetNetworkCredential().Password} | ConvertTo-Json -Compress
    $json | docker compose -f (Join-Path $PSScriptRoot "compose.yaml") exec -T backend node src/scripts/createStagingAdmin.js
    if ($LASTEXITCODE -ne 0) { throw "Staging administrator creation failed." }
} finally {
    $OutputEncoding = $oldEncoding
    Remove-Variable credential,json -ErrorAction SilentlyContinue
}
