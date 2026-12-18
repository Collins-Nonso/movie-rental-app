[CmdletBinding()]
param(
    [string]$BaseUrl = "http://localhost:5173/api/v1",
    [string]$AdminEmail = "admin01@example.com",
    [string]$CustomerEmail = "customer01@example.com",
    [switch]$VerifySettledSandbox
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
    if ($VerifySettledSandbox) {
        Write-Host "Optional verification may contact OPay or reconcile records. Only previously successful sandbox fixtures will be selected." -ForegroundColor Yellow
        if ((Read-Host "Confirm an isolated DEVELOPMENT database and SANDBOX provider configuration by typing SANDBOX") -cne "SANDBOX") { throw "Verification canceled." }
    }
    $admin = Prompt-Session $AdminEmail "admin"
    Assert-Check ($null -ne $admin) "Admin login"
    $customer = Prompt-Session $CustomerEmail "customer"
    Assert-Check ($null -ne $customer) "Customer login"

    foreach ($resource in @("payments","withdrawals","rentals","invoices")) {
        $path="/admin/$resource"
        Assert-Status "Anonymous $resource rejected" $path 401
        Assert-Status "Customer $resource rejected" $path 403 -Headers $customer
        Assert-Status "Administrator $resource list" "${path}?page=1&limit=10" 200 -Headers $admin
        Assert-Status "Invalid $resource pagination rejected" "${path}?page=0" 400 -Headers $admin
        Assert-Status "Invalid $resource status rejected" "${path}?status=invalid" 400 -Headers $admin
        $items = @(Get-Items (Send-Request -Path "${path}?page=1&limit=10" -Headers $admin))
        if ($items.Count -eq 0) { Skip-Check "No $resource records for detail/search"; continue }
        $item = $items[0]
        $identifier = if ($resource -in @("payments","withdrawals")) { [string]$item.reference } else { Get-Id $item }
        if (-not $identifier) { throw "Missing $resource identifier" }
        $id = [uri]::EscapeDataString($identifier)
        Assert-Status "Admin $resource detail" "$path/$id" 200 -Headers $admin
        Assert-Status "Customer $resource detail rejected" "$path/$id" 403 -Headers $customer
        if ($resource -in @("payments","withdrawals","invoices")) {
            $needle = if ($resource -eq "invoices") { [string]$item.invoiceNumber } else { [string]$item.reference }
            if ($needle) {
                $search = [uri]::EscapeDataString($needle)
                $matches = @(Get-Items (Send-Request -Path "${path}?search=$search&page=1&limit=10" -Headers $admin))
                $matched = if ($resource -eq "invoices") { @($matches | Where-Object { $_.invoiceNumber -eq $needle }).Count -ge 1 } else { @($matches | Where-Object { $_.reference -eq $needle }).Count -ge 1 }
                Assert-Check $matched "$resource reference search"
            } else { Skip-Check "No $resource reference for search" }
        }
    }
    Assert-Status "OPay deposit filter" "/admin/payments?provider=OPay&status=successful" 200 -Headers $admin
    Assert-Status "OPay withdrawal filter" "/admin/withdrawals?provider=OPay&status=successful" 200 -Headers $admin
    foreach ($resource in @("payments","withdrawals")) {
        foreach ($status in @("pending","failed")) {
            Assert-Status "$resource $status filter" "/admin/${resource}?status=$status" 200 -Headers $admin
        }
    }
    Assert-Status "Active rentals" "/admin/rentals?status=active" 200 -Headers $admin
    Assert-Status "Expired rentals" "/admin/rentals?status=expired" 200 -Headers $admin
    Assert-Status "Paid invoices" "/admin/invoices?status=paid" 200 -Headers $admin

    foreach ($path in @("/admin/reports/summary","/admin/reports/daily","/admin/reports/top-movies","/admin/audit-logs","/admin/reports/export/transactions")) {
        Assert-Status "Anonymous $path rejected" $path 401
        Assert-Status "Customer $path rejected" $path 403 -Headers $customer
        if ($path -notlike "*/export/*") { Assert-Status "Administrator $path" $path 200 -Headers $admin }
    }
    Assert-Status "Impossible report date rejected" "/admin/reports/summary?from=2026-02-31" 400 -Headers $admin
    Assert-Status "Reversed report dates rejected" "/admin/reports/summary?from=2026-12-31&to=2026-01-01" 400 -Headers $admin
    Assert-Status "Unsupported export resource rejected" "/admin/reports/export/users" 400 -Headers $admin
    Assert-Status "Audit pagination validation" "/admin/audit-logs?page=0" 400 -Headers $admin

    $summary=(Send-Request -Path "/admin/reports/summary" -Headers $admin).data
    $period=$summary.period
    Assert-Check ($period.from -and $period.to -and $period.timezone -eq "UTC") "Summary reports UTC period"
    $query="from=$($period.from)&to=$($period.to)"
    $daily=(Send-Request -Path "/admin/reports/daily?$query" -Headers $admin).data
    $top=(Send-Request -Path "/admin/reports/top-movies?$query" -Headers $admin).data
    Assert-Check ($daily.period.from -eq $period.from -and $daily.period.to -eq $period.to -and $daily.period.timezone -eq $period.timezone) "Daily report period matches summary"
    Assert-Check ($top.period.from -eq $period.from -and $top.period.to -eq $period.to -and $top.period.timezone -eq $period.timezone) "Top movies period matches summary"
    Assert-Check ($null -ne $summary.successfulTransactions.grossRentalCharges.amountKobo) "Gross rental charges returned as kobo"
    Assert-Check ($daily.PSObject.Properties.Name -contains "items") "Daily report collection"
    Assert-Check ($top.PSObject.Properties.Name -contains "items") "Top movies collection"

    # CSV exports create audit events but do not change financial balances.
    foreach ($resource in @("transactions","payments","withdrawals","rentals","invoices")) {
        $response=Invoke-WebRequest -Uri "$BaseUrl/admin/reports/export/${resource}?$query" -Headers $admin -UseBasicParsing -ErrorAction Stop
        Assert-Check ([int]$response.StatusCode -eq 200 -and [string]$response.Headers["Content-Type"] -match 'text/csv' -and $response.RawContentLength -gt 0) "Server CSV export: $resource"
    }
    $logs=@(Get-Items (Send-Request -Path "/admin/audit-logs?action=REPORT_EXPORTED&page=1&limit=10" -Headers $admin))
    Assert-Check (@($logs | Where-Object { $_.action -eq "REPORT_EXPORTED" }).Count -ge 1) "Report export auditable"
    Assert-Status "Audit date range" "/admin/audit-logs?$query&page=1&limit=10" 200 -Headers $admin

    if ($VerifySettledSandbox) {
        if ($summary.paymentEnvironment -ne "sandbox" -or $summary.withdrawalEnvironment -ne "sandbox") { throw "Provider environment is not confirmed as sandbox. Stopping." }
        foreach ($resource in @("payments","withdrawals")) {
            $items=@(Get-Items (Send-Request -Path "/admin/${resource}?provider=OPay&status=successful" -Headers $admin))
            $item=$items | Where-Object { $_.environment -eq "sandbox" -and $_.provider -eq "OPay" -and $_.status -eq "successful" } | Select-Object -First 1
            if (-not $item) { Skip-Check "No successful sandbox $resource fixture"; continue }
            $ref=[uri]::EscapeDataString([string]$item.reference)
            $detail=(Send-Request -Path "/admin/$resource/$ref" -Headers $admin).data
            if ($detail.environment -ne "sandbox" -or $detail.provider -ne "OPay" -or $detail.status -ne "successful") { throw "Selected record is not a previously successful sandbox record." }
            $walletId=if ($detail.wallet -is [string]) { $detail.wallet } else { Get-Id $detail.wallet }
            if (-not $walletId) { throw "Wallet ID missing." }
            $verifyPath="/admin/$resource/$ref/verify"
            $body=@{reason="Lesson 47 sandbox settled record verification"}
            Assert-Status "Anonymous $resource verification denied" $verifyPath 401 -Method POST -Body $body
            Assert-Status "Customer $resource verification denied" $verifyPath 403 -Method POST -Headers $customer -Body $body
            $before=(Send-Request -Path "/admin/wallets/$walletId" -Headers $admin).data.balanceKobo
            $result=Send-Request -Path $verifyPath -Method POST -Headers $admin -Body $body
            $after=(Send-Request -Path "/admin/wallets/$walletId" -Headers $admin).data.balanceKobo
            Assert-Check ($result.success -and $result.data.previouslySettled -eq $true -and $result.data.currentStatus -eq "successful") "$resource previously settled"
            Assert-Check ($null -ne $before -and $before -eq $after) "$resource wallet balance unchanged"
        }
    }
    Write-Host "`n$script:passed CHECKS PASSED; $script:skipped SKIPPED" -ForegroundColor Green
} finally {
    foreach ($headers in @($customer,$admin)) {
        if ($headers) { try { $null=Send-Request -Path "/auth/logout" -Method POST -Headers $headers } catch { Write-Verbose "Logout not confirmed." } }
    }
    Remove-Variable admin,customer -ErrorAction SilentlyContinue
}
