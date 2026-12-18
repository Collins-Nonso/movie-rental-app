[CmdletBinding()]
param(
    [string]$BaseUrl = "http://localhost:5173/api/v1",
    [string]$AdminEmail = "admin01@example.com",
    [string]$CustomerEmail = "customer01@example.com",
    [switch]$ExerciseWrites
)

$ErrorActionPreference = "Stop"
$script:passed = 0
$script:skipped = 0
$admin = $null
$customer = $null
$fixtureHeaders = $null
$movieId = $null
$fixtureId = $null
$fixtureWalletId = $null
$fixtureWalletTouched = $false
$BaseUrl = $BaseUrl.TrimEnd("/")
if ($BaseUrl -notmatch '^http://(localhost|127\.0\.0\.1):(5000|5173)/api/v1$') {
    throw "Use the local development backend (5000) or frontend proxy (5173)."
}

function Assert-Check([bool]$Condition, [string]$Name) {
    if (-not $Condition) { throw "FAIL: $Name" }
    $script:passed++
    Write-Host "PASS: $Name" -ForegroundColor Green
}
function Skip-Check([string]$Name) {
    $script:skipped++
    Write-Host "SKIP: $Name" -ForegroundColor Yellow
}
function Send-Request {
    param([string]$Path, [string]$Method="GET", [hashtable]$Headers=@{}, $Body=$null)
    $params = @{ Uri="$BaseUrl$Path"; Method=$Method; Headers=$Headers; ErrorAction="Stop" }
    if ($null -ne $Body) {
        $params.ContentType = "application/json"
        $params.Body = ConvertTo-Json -InputObject $Body -Depth 8
    }
    Invoke-RestMethod @params
}
function Assert-Status {
    param([string]$Name,[string]$Path,[int]$Expected,[string]$Method="GET",[hashtable]$Headers=@{},$Body=$null)
    $params = @{ Uri="$BaseUrl$Path"; Method=$Method; Headers=$Headers; UseBasicParsing=$true; ErrorAction="Stop" }
    if ($null -ne $Body) {
        $params.ContentType = "application/json"
        $params.Body = ConvertTo-Json -InputObject $Body -Depth 8
    }
    try { $code = [int](Invoke-WebRequest @params).StatusCode }
    catch {
        if (-not $_.Exception.Response) { throw }
        $code = [int]$_.Exception.Response.StatusCode
    }
    Assert-Check ($code -eq $Expected) "$Name (expected $Expected, received $code)"
}
function Get-Id($record) {
    if ($record.id) { return [string]$record.id }
    if ($record._id) { return [string]$record._id }
    throw "Record ID missing in API response"
}
function Get-Items($result) {
    if ($result.success -ne $true) { throw "API did not return success" }
    if ($result.data -is [array]) { return $result.data }
    if ($null -ne $result.data -and $result.data.PSObject.Properties.Name -contains "items") {
        return $result.data.items
    }
    throw "Unexpected list envelope"
}
function Open-Session([string]$Email,[string]$Password,[string]$Role) {
    $res = Send-Request -Path "/auth/login" -Method POST -Body @{email=$Email;password=$Password}
    if (-not $res.success -or -not $res.data.accessToken -or $res.data.user.role -ne $Role) {
        throw "Authentication or role check failed"
    }
    return @{Authorization="Bearer $($res.data.accessToken)"}
}
function Prompt-Session([string]$Email,[string]$Role) {
    $credential = Get-Credential -UserName $Email -Message "Enter your development $Role password"
    if (-not $credential) { throw "Login canceled" }
    Open-Session $Email ($credential.GetNetworkCredential().Password) $Role
}

try {
    if ($ExerciseWrites) {
        Write-Host "Write tests create a disposable movie and customer in the connected database." -ForegroundColor Yellow
        Write-Host "No payment gateway call, deposit, withdrawal or direct balance edit will be made." -ForegroundColor Yellow
        if ((Read-Host "Confirm this is a development database by typing DEV") -cne "DEV") { throw "Write tests canceled." }
    }
    $admin = Prompt-Session $AdminEmail "admin"
    Assert-Check ($null -ne $admin) "Admin login"
    $customer = Prompt-Session $CustomerEmail "customer"
    Assert-Check ($null -ne $customer) "Customer login"

    foreach ($path in @("/movies/admin","/admin/customers","/admin/wallets","/admin/transactions")) {
        Assert-Status "Anonymous access denied: $path" $path 401
        Assert-Status "Customer access denied: $path" $path 403 -Headers $customer
        Assert-Status "Administrator access: $path" $path 200 -Headers $admin
    }
    $movies = @(Get-Items (Send-Request -Path "/movies/admin" -Headers $admin))
    if ($movies.Count -gt 0) {
        $id = Get-Id $movies[0]
        Assert-Status "Admin movie detail" "/movies/admin/$id" 200 -Headers $admin
    } else { Skip-Check "No movies for detail test" }

    $encodedEmail = [uri]::EscapeDataString($CustomerEmail)
    $customers = @(Get-Items (Send-Request -Path "/admin/customers?search=$encodedEmail&page=1&limit=10" -Headers $admin))
    Assert-Check (@($customers | Where-Object { $_.email -eq $CustomerEmail }).Count -eq 1) "Customer search"
    $existingId = Get-Id ($customers | Where-Object { $_.email -eq $CustomerEmail } | Select-Object -First 1)
    $profile = (Send-Request -Path "/admin/customers/$existingId" -Headers $admin).data
    Assert-Check ($profile.email -eq $CustomerEmail) "Customer detail"
    Assert-Status "Active customer filter" "/admin/customers?status=active&page=1&limit=10" 200 -Headers $admin
    Assert-Status "Wallet status filter" "/admin/wallets?status=active&page=1&limit=10" 200 -Headers $admin
    Assert-Status "Deposit transaction filter" "/admin/transactions?type=deposit&page=1&limit=10" 200 -Headers $admin
    Assert-Status "Successful transaction filter" "/admin/transactions?status=successful&page=1&limit=10" 200 -Headers $admin
    foreach ($resource in @("customers","wallets","transactions")) {
        Assert-Status "Invalid $resource pagination rejected" "/admin/${resource}?page=0" 400 -Headers $admin
    }
    $wallets = @(Get-Items (Send-Request -Path "/admin/wallets?page=1&limit=10" -Headers $admin))
    if ($wallets.Count -gt 0) {
        $id = Get-Id $wallets[0]
        Assert-Status "Admin wallet detail" "/admin/wallets/$id" 200 -Headers $admin
        Assert-Status "Customer wallet detail denied" "/admin/wallets/$id" 403 -Headers $customer
    } else { Skip-Check "No wallets for detail and validation tests" }
    $transactions = @(Get-Items (Send-Request -Path "/admin/transactions?page=1&limit=10" -Headers $admin))
    if ($transactions.Count -gt 0) {
        $id = Get-Id $transactions[0]
        Assert-Status "Admin transaction detail" "/admin/transactions/$id" 200 -Headers $admin
        Assert-Status "Customer transaction detail denied" "/admin/transactions/$id" 403 -Headers $customer
        $ref = [uri]::EscapeDataString([string]$transactions[0].reference)
        $matches = @(Get-Items (Send-Request -Path "/admin/transactions?search=$ref&page=1&limit=10" -Headers $admin))
        Assert-Check (@($matches | Where-Object { $_.reference -eq $transactions[0].reference }).Count -ge 1) "Transaction search"
    } else { Skip-Check "No transactions for detail and reference search tests" }

    if ($ExerciseWrites) {
        $suffix = [guid]::NewGuid().ToString("N")
        $movieBody = @{
            title="Lesson 44 test $suffix"; description="Disposable admin interface smoke test."
            genres=@("Drama");releaseYear=2026;durationMinutes=90;language="English"
            rentalPriceKobo=150025;rentalDurationHours=48;isAvailable=$true;isPublished=$false
        }
        Write-Host "Disposable movie title: $($movieBody.title)"
        Assert-Status "Customer movie creation rejected" "/movies" 403 -Method POST -Headers $customer -Body $movieBody
        $movie = Send-Request -Path "/movies" -Method POST -Headers $admin -Body $movieBody
        $movieId = Get-Id $movie.data
        Assert-Check ($movie.success -and $movie.data.rentalPriceKobo -eq 150025) "Create disposable movie and retain kobo"
        Assert-Status "Draft hidden publicly" "/movies/$movieId" 404
        $updated = Send-Request -Path "/movies/$movieId" -Method PATCH -Headers $admin -Body @{isPublished=$true;rentalPriceKobo=200050}
        Assert-Check ($updated.data.isPublished -and $updated.data.rentalPriceKobo -eq 200050) "Edit and publish movie"
        Assert-Status "Published movie publicly visible" "/movies/$movieId" 200
        $archived = Send-Request -Path "/movies/$movieId" -Method DELETE -Headers $admin
        Assert-Check ($archived.success -eq $true) "Archive disposable movie"
        Assert-Status "Archived movie hidden from admin catalogue" "/movies/admin/$movieId" 404 -Headers $admin
        $movieId = $null

        $email = "lesson45-$suffix@example.com"
        Write-Host "Disposable customer email: $email"
        $password = "Dev-" + [guid]::NewGuid().ToString("N") + "aA1!"
        $registered = Send-Request -Path "/auth/register" -Method POST -Body @{
            firstName="Lesson";lastName="Fixture";email=$email;password=$password;confirmPassword=$password
        }
        $fixtureId = Get-Id $registered.data
        Assert-Check ($registered.data.role -eq "customer") "Registered disposable customer"
        $fixtureHeaders = Open-Session $email $password "customer"
        $before = (Send-Request -Path "/wallet/balance" -Headers $fixtureHeaders).data.balanceKobo
        $detail = (Send-Request -Path "/admin/customers/$fixtureId" -Headers $admin).data
        $fixtureWalletId = Get-Id $detail.wallet
        Assert-Check ($null -ne $fixtureWalletId) "Disposable customer wallet"
        $suspended = Send-Request -Path "/admin/customers/$fixtureId/status" -Method PATCH -Headers $admin -Body @{isActive=$false;reason="Disposable lesson suspension test"}
        Assert-Check ($suspended.data.customer.isActive -eq $false) "Suspend disposable customer"
        Assert-Status "Suspended customer access rejected" "/auth/me" 403 -Headers $fixtureHeaders
        $reactivated = Send-Request -Path "/admin/customers/$fixtureId/status" -Method PATCH -Headers $admin -Body @{isActive=$true;reason="Disposable lesson reactivation test"}
        Assert-Check ($reactivated.data.customer.isActive -eq $true) "Reactivate disposable customer"
        Assert-Status "Old session stays revoked" "/auth/me" 401 -Headers $fixtureHeaders
        $fixtureHeaders = Open-Session $email $password "customer"
        $revoked = Send-Request -Path "/admin/customers/$fixtureId/revoke-sessions" -Method POST -Headers $admin -Body @{reason="Disposable lesson revoke test"}
        Assert-Check ($revoked.data.revokedSessions -ge 1) "Revoke disposable customer sessions"
        Assert-Status "Revoked token rejected" "/auth/me" 401 -Headers $fixtureHeaders

        $fixtureWalletTouched = $true
        Assert-Status "Wallet balance mutation rejected" "/admin/wallets/$fixtureWalletId/status" 400 -Method PATCH -Headers $admin -Body @{status="active";reason="Disposable wallet validation test";balanceKobo=999}
        $null = Send-Request -Path "/admin/wallets/$fixtureWalletId/status" -Method PATCH -Headers $admin -Body @{status="suspended";reason="Disposable lesson wallet suspension"}
        $w = (Send-Request -Path "/admin/wallets/$fixtureWalletId" -Headers $admin).data
        Assert-Check ($w.status -eq "suspended" -and $w.balanceKobo -eq $before) "Suspend wallet; balance unchanged"
        $null = Send-Request -Path "/admin/wallets/$fixtureWalletId/status" -Method PATCH -Headers $admin -Body @{status="active";reason="Disposable lesson wallet reactivation"}
        $w = (Send-Request -Path "/admin/wallets/$fixtureWalletId" -Headers $admin).data
        Assert-Check ($w.status -eq "active" -and $w.balanceKobo -eq $before) "Reactivate wallet; balance unchanged"
        $fixtureWalletTouched = $false
    }
    Write-Host "`n$script:passed CHECKS PASSED; $script:skipped SKIPPED" -ForegroundColor Green
} finally {
    if ($movieId -and $admin) {
        try { $null=Send-Request -Path "/movies/$movieId" -Method DELETE -Headers $admin }
        catch { Write-Warning "Disposable movie cleanup not confirmed: $movieId" }
    }
    if ($fixtureWalletTouched -and $fixtureWalletId -and $admin) {
        try { $null=Send-Request -Path "/admin/wallets/$fixtureWalletId/status" -Method PATCH -Headers $admin -Body @{status="active";reason="Restore disposable wallet after smoke test"} }
        catch { Write-Warning "Disposable wallet restore not confirmed: $fixtureWalletId" }
    }
    if ($fixtureId -and $admin) {
        try { $null=Send-Request -Path "/admin/customers/$fixtureId/status" -Method PATCH -Headers $admin -Body @{isActive=$false;reason="Disable disposable lesson test account"}; Write-Host "Disposable customer disabled: $fixtureId" }
        catch { Write-Warning "Disposable customer cleanup not confirmed: $fixtureId" }
    }
    foreach ($headers in @($fixtureHeaders,$customer,$admin)) {
        if ($headers) { try { $null=Send-Request -Path "/auth/logout" -Method POST -Headers $headers } catch { Write-Verbose "Logout not confirmed (session may already be revoked)." } }
    }
    Remove-Variable password,fixtureHeaders,customer,admin -ErrorAction SilentlyContinue
}
