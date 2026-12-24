[CmdletBinding()]
param()
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$target = Join-Path $root ".gitignore"
$marker = "# Movie Shop private files (Lessons 70-72)"
$rules = @'
# Movie Shop private files (Lessons 70-72)
**/.env*
!**/.env.example
!**/.env.test.example
!**/.env.production.example
**/secrets/
**/private-media/
**/__pycache__/
deploy/cloud/state/
deploy/cloud/backups/
'@
if (-not (Test-Path -LiteralPath $target)) { throw "Missing root .gitignore; review before proceeding." }
$text = [IO.File]::ReadAllText($target)
if (-not $text.Contains($marker)) {
    [IO.File]::AppendAllText($target, "`n`n" + $rules + "`n", (New-Object System.Text.UTF8Encoding($false)))
}
foreach ($p in @("backend/.env","backend/.env.test","backend/.env copy.test","deploy/secrets/mongodb-uri.txt","deploy/cloud/secrets/mongodb-uri.txt","deploy/cloud/state/cloud.env")) {
    git -C $root check-ignore --quiet -- $p
    if ($LASTEXITCODE -ne 0) { throw "Private path is not ignored: $p. Check for tracked files; do not publish." }
    $tracked = git -C $root ls-files -- $p
    if ($tracked) { throw "Private file tracked: $p. Review and rotate credentials if exposed; do not publish." }
}
Write-Host "Private configuration ignore rules verified." -ForegroundColor Green
