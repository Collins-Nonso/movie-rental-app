[CmdletBinding()]
param(
    [string]$BaseUrl = "http://localhost:5173/api/v1",
    [string]$AdminEmail = "admin01@example.com",
    [string]$CustomerEmail = "customer01@example.com",
    [switch]$ExerciseCheckout,
    [string]$OtherCustomerEmail = ""
)

$ErrorActionPreference = "Stop"
$script:passed = 0
$script:skipped = 0
$admin = $null
$customer = $null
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
    if ($null -ne $result.data) {
        foreach ($key in @("items","movies","rentals","invoices")) {
            if ($result.data.PSObject.Properties.Name -contains $key) { return $result.data.$key }
        }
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

$other = $null
$movieId = $null
try {
    if ($ExerciseCheckout) {
        Write-Host "This optional test creates a development movie, rents it for NGN 1.00 (100 kobo), checks retries, and archives the movie. The debit, rental and invoice remain in the database. No OPay request is made." -ForegroundColor Yellow
        if ((Read-Host "Confirm an isolated DEVELOPMENT database and permission for the test debit by typing RENTAL") -cne "RENTAL") { throw "Checkout test canceled." }
    }
    $admin = Prompt-Session $AdminEmail "admin"
    Assert-Check ($null -ne $admin) "Administrator login"
    $customer = Prompt-Session $CustomerEmail "customer"
    Assert-Check ($null -ne $customer) "Customer login"
    if ($OtherCustomerEmail) {
        $other = Prompt-Session $OtherCustomerEmail "customer"
        $me = Send-Request "/auth/me" -Headers $customer
        $otherMe = Send-Request "/auth/me" -Headers $other
        Assert-Check ((Get-Id $me.data) -ne (Get-Id $otherMe.data)) "Second customer is a different account"
    }

    Assert-Status "Public movie catalogue" "/movies" 200
    $movies = @(Get-Items (Send-Request "/movies"))
    Assert-Check (@($movies | Where-Object {$_.isPublished -eq $false -or $_.isAvailable -eq $false -or $_.isDeleted -eq $true}).Count -eq 0) "Public catalogue contains no explicitly unavailable, deleted or unpublished movies"
    Assert-Status "Customer cannot access administrative catalogue" "/movies/admin" 403 -Headers $customer
    if ($movies.Count -gt 0) {
        $publicId = Get-Id $movies[0]
        Assert-Status "Public movie details" "/movies/$publicId" 200
        $movie = (Send-Request "/movies/$publicId").data
        Assert-Check ((Get-Id $movie) -eq $publicId) "Public movie details match selected record"
        Assert-Check ($null -ne $movie.rentalPriceKobo -and [decimal]$movie.rentalPriceKobo -ge 0 -and [decimal]$movie.rentalPriceKobo % 1 -eq 0 -and [int]$movie.rentalDurationHours -gt 0) "Catalogue rental price is integer kobo and duration is positive"
    } else { Skip-Check "Public movie details (catalogue empty)" }
    Assert-Status "Anonymous wallet denied" "/wallet/balance" 401
    $balance = (Send-Request "/wallet/balance" -Headers $customer).data
    Assert-Check ($null -ne $balance.balanceKobo -and [decimal]$balance.balanceKobo -ge 0 -and [decimal]$balance.balanceKobo % 1 -eq 0 -and $balance.currency -eq "NGN") "Customer wallet balance and currency"
    foreach ($resource in @("rentals","invoices")) {
        $path = "/$resource"
        Assert-Status "Anonymous $resource denied" $path 401
        Assert-Status "Administrator $resource denied" $path 403 -Headers $admin
        Assert-Status "Customer $resource list" "${path}?page=1&limit=10" 200 -Headers $customer
        Assert-Status "Invalid $resource ID rejected" "$path/invalid" 400 -Headers $customer
        $records = @(Get-Items (Send-Request "${path}?page=1&limit=10" -Headers $customer))
        if ($records.Count -gt 0) {
            $id = Get-Id $records[0]
            $record = (Send-Request "$path/$id" -Headers $customer).data
            Assert-Check ((Get-Id $record) -eq $id) "Customer $resource detail"
            if ($other) { Assert-Status "Other customer $resource denied" "$path/$id" 404 -Headers $other }
        } else { Skip-Check "Customer $resource detail (no records)" }
    }
    Assert-Status "Active rentals filter" "/rentals?status=active&page=1&limit=10" 200 -Headers $customer
    Assert-Status "Expired rentals filter" "/rentals?status=expired&page=1&limit=10" 200 -Headers $customer
    Assert-Status "Paid invoices filter" "/invoices?status=paid&page=1&limit=10" 200 -Headers $customer
    Assert-Status "Invalid rental pagination rejected" "/rentals?page=0" 400 -Headers $customer
    # No successful checkout is attempted in default mode.
    $invalid = @{movieId="invalid";checkoutReference=[guid]::NewGuid().ToString()}
    $roleProbe = @{movieId="507f1f77bcf86cd799439011";checkoutReference=[guid]::NewGuid().ToString()}
    Assert-Status "Anonymous checkout denied" "/rentals/checkout" 401 POST -Body $roleProbe
    Assert-Status "Administrator checkout denied" "/rentals/checkout" 403 POST -Headers $admin -Body $roleProbe
    Assert-Status "Invalid movie ID rejected at checkout" "/rentals/checkout" 400 POST -Headers $customer -Body $invalid

    if ($ExerciseCheckout) {
        $before = (Send-Request "/wallet/balance" -Headers $customer).data
        Assert-Check ($before.status -eq "active" -and $before.balanceKobo -ge 100) "Test wallet active and sufficiently funded"
        $created = Send-Request "/movies" POST $admin @{
            title="Lessons 50-52 Rental Test $([guid]::NewGuid().ToString('N').Substring(0,8))"
            description="Isolated development checkout fixture"
            genres=@("Drama"); releaseYear=2026;durationMinutes=90;language="English"
            rentalPriceKobo=100;rentalDurationHours=1;isAvailable=$true;isPublished=$true
        }
        $movieId=Get-Id $created.data
        Assert-Check ([bool]$movieId) "Development movie created"
        $body=@{movieId=$movieId;checkoutReference=[guid]::NewGuid().ToString()}
        Write-Host "Test checkout reference: $($body.checkoutReference)"
        $checkout=Send-Request "/rentals/checkout" POST $customer $body
        $rentalId=Get-Id $checkout.data.rental
        $invoiceId=Get-Id $checkout.data.invoice
        Assert-Check ($checkout.success -eq $true -and $checkout.data.rental.status -eq "active") "Rental checkout confirmed"
        Assert-Check ($checkout.data.invoice.status -eq "paid" -and $checkout.data.transaction.status -eq "successful") "Invoice paid and transaction successful"
        $after=(Send-Request "/wallet/balance" -Headers $customer).data
        Assert-Check ($after.balanceKobo -eq ($before.balanceKobo - 100)) "Exactly 100 kobo debited"
        $replay=Send-Request "/rentals/checkout" POST $customer $body
        Assert-Check ($replay.data.replayed -eq $true -and (Get-Id $replay.data.rental) -eq $rentalId -and (Get-Id $replay.data.invoice) -eq $invoiceId) "Identical checkout reference returns original rental and invoice"
        $afterReplay=(Send-Request "/wallet/balance" -Headers $customer).data
        Assert-Check ($afterReplay.balanceKobo -eq $after.balanceKobo) "No duplicate debit"
        $duplicate=@{movieId=$movieId;checkoutReference=[guid]::NewGuid().ToString()}
        Assert-Status "Duplicate active rental denied" "/rentals/checkout" 409 POST -Headers $customer -Body $duplicate
        $manipulated=@{movieId=$movieId;checkoutReference=[guid]::NewGuid().ToString();rentalPriceKobo=1}
        Assert-Status "Client pricing rejected" "/rentals/checkout" 400 POST -Headers $customer -Body $manipulated
        $rental=(Send-Request "/rentals/$rentalId" -Headers $customer).data
        $invoice=(Send-Request "/invoices/$invoiceId" -Headers $customer).data
        Assert-Check ((Get-Id $rental) -eq $rentalId -and $rental.remainingSeconds -gt 0) "Rental details and countdown"
        Assert-Check ((Get-Id $invoice) -eq $invoiceId -and $invoice.amountKobo -eq 100) "Invoice details and recorded amount"
        if ($other) {
            Assert-Status "Other customer test rental denied" "/rentals/$rentalId" 404 -Headers $other
            Assert-Status "Other customer test invoice denied" "/invoices/$invoiceId" 404 -Headers $other
        }
        Assert-Status "Test movie archived" "/movies/$movieId" 200 DELETE -Headers $admin
        $movieId=$null
        Assert-Status "Rental preserved after archive" "/rentals/$rentalId" 200 -Headers $customer
        Assert-Status "Invoice preserved after archive" "/invoices/$invoiceId" 200 -Headers $customer
    }
    Write-Host "`n$script:passed CHECKS PASSED; $script:skipped SKIPPED" -ForegroundColor Green
} finally {
    if ($movieId -and $admin) {
        try { $null=Send-Request "/movies/$movieId" DELETE $admin; Write-Host "Test movie archived during cleanup." }
        catch { Write-Warning "Could not archive test movie $movieId. Archive it manually. Do not repeat a failed purchase using a new reference." }
    }
    foreach ($session in @($admin,$customer,$other)) {
        if ($session) { try { $null=Send-Request "/auth/logout" POST $session } catch { Write-Warning "A test session could not be explicitly revoked; use admin session controls if necessary." } }
    }
}
