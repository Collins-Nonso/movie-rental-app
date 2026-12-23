[CmdletBinding()]
param()
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$secretDir = Join-Path $PSScriptRoot "secrets"
$mongoFile = Join-Path $secretDir "mongodb-uri.txt"
$jwtFile = Join-Path $secretDir "jwt-access-secret.txt"
foreach ($relative in @("deploy/secrets/mongodb-uri.txt","deploy/secrets/jwt-access-secret.txt")) {
    git -C $root check-ignore --quiet -- $relative
    if ($LASTEXITCODE -ne 0) { throw "Secret path is not ignored by Git: $relative. Add deploy/secrets/ to .gitignore before continuing." }
    $tracked=git -C $root ls-files -- $relative
    if ($tracked) { throw "Secret path is already tracked: $relative" }
}
if ((Test-Path $mongoFile) -or (Test-Path $jwtFile)) { throw "Staging secret files already exist. They will not be overwritten; verify them before reusing the environment." }
if ((Read-Host "Confirm you have a SEPARATE staging MongoDB database and user (type STAGING)") -cne "STAGING") { throw "Canceled." }
$secure = Read-Host "Enter the staging MongoDB URI (not your development/live URI)" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $uri = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    if ($uri -cnotmatch '^mongodb\+srv://[^/]+/movie_shop_staging(?:_[a-z0-9_]+)?(?:\?|$)') { throw "Use an Atlas mongodb+srv URI selecting movie_shop_staging or movie_shop_staging_<suffix>." }
    $bytes = New-Object byte[] 64
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    $secret = ([BitConverter]::ToString($bytes)).Replace("-","").ToLowerInvariant()
    New-Item -ItemType Directory -Path $secretDir -Force | Out-Null
    $encoding = New-Object System.Text.UTF8Encoding($false)
    [IO.File]::WriteAllText($mongoFile,$uri,$encoding)
    [IO.File]::WriteAllText($jwtFile,$secret,$encoding)
    Write-Host "Staging secrets created. Keep deploy/secrets private and do not copy credentials into the Dockerfiles." -ForegroundColor Green
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    Remove-Variable uri,secret,bytes,secure -ErrorAction SilentlyContinue
}
