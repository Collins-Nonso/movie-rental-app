[CmdletBinding()]
param(
    [string]$BaseUrl = "http://localhost:5173/api/v1",
    [string]$AdminEmail = "admin01@example.com",
    [string]$CustomerEmail = "customer01@example.com",
    [switch]$SandboxProviderChecks,
    [switch]$VerifyBankAccount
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
        foreach ($key in @("items","transactions","withdrawals","banks")) {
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

if ($VerifyBankAccount -and -not $SandboxProviderChecks) { throw "Use -SandboxProviderChecks together with -VerifyBankAccount." }
function Unwrap-Record($result, [string]$kind) {
    if (-not $result.success -or -not $result.data) { throw "Invalid record response" }
    if ($kind -eq "withdrawals" -and $result.data.withdrawal) { return $result.data.withdrawal }
    if ($kind -eq "payments" -and $result.data.payment) { return $result.data.payment }
    return $result.data
}
try {
    if ($SandboxProviderChecks) {
        Write-Host "Optional tests may call OPay sandbox bank lookup and verify existing successful records. No new deposit orders or payouts will be created." -ForegroundColor Yellow
        if ((Read-Host "Confirm isolated DEVELOPMENT database and approved OPay SANDBOX configuration by typing SANDBOX") -cne "SANDBOX") { throw "Canceled." }
    }
    $admin=Prompt-Session $AdminEmail "admin"
    Assert-Check ($null -ne $admin) "Administrator login"
    $customer=Prompt-Session $CustomerEmail "customer"
    Assert-Check ($null -ne $customer) "Customer login"
    $before=(Send-Request "/wallet/balance" -Headers $customer).data
    Assert-Check ($null -ne $before.balanceKobo -and [decimal]$before.balanceKobo -ge 0 -and [decimal]$before.balanceKobo % 1 -eq 0 -and $before.currency -eq "NGN") "Wallet balance in integer kobo and NGN"
    Assert-Status "Anonymous wallet denied" "/wallet/balance" 401
    Assert-Status "Anonymous ledger denied" "/wallet/transactions" 401
    Assert-Status "Administrator ledger denied" "/wallet/transactions" 403 -Headers $admin
    $ledger=Send-Request "/wallet/transactions?page=1&limit=10" -Headers $customer
    $items=@(Get-Items $ledger)
    Assert-Check ($ledger.success -eq $true -and $items.Count -le 10) "Wallet transaction pagination"
    foreach ($type in @("deposit","withdrawal","rental_payment")) {
        $filtered=Send-Request "/wallet/transactions?type=$type&page=1&limit=10" -Headers $customer
        $rows=@(Get-Items $filtered)
        Assert-Check (@($rows | Where-Object {$_.type -ne $type}).Count -eq 0) "Wallet transaction filter: $type"
    }
    Assert-Status "Invalid transaction pagination rejected" "/wallet/transactions?page=0" 400 -Headers $customer
    Assert-Status "Invalid transaction type rejected" "/wallet/transactions?type=invalid" 400 -Headers $customer
    Assert-Status "Unknown transaction query field rejected" "/wallet/transactions?user=another-user" 400 -Headers $customer

    # Deliberately invalid amounts/beneficiaries: no valid initiation in this script.
    $invalidDeposit=@{provider="OPay";amountKobo=-100}
    $invalidWithdrawal=@{bankCode="ABC";accountNumber="123";amountKobo=-100;idempotencyKey=[guid]::NewGuid().ToString()}
    Assert-Status "Anonymous deposit rejected" "/payments/deposit" 401 POST -Body $invalidDeposit
    Assert-Status "Administrator deposit rejected" "/payments/deposit" 403 POST -Headers $admin -Body $invalidDeposit
    Assert-Status "Negative deposit rejected" "/payments/deposit" 400 POST -Headers $customer -Body $invalidDeposit
    Assert-Status "Unsupported payment provider rejected" "/payments/deposit" 400 POST -Headers $customer -Body @{provider="Unsupported";amountKobo=10000}
    Assert-Status "Invalid deposit reference rejected" "/payments/invalid" 400 -Headers $customer
    $missingDeposit="DEP-$([guid]::NewGuid())"
    Assert-Status "Missing deposit rejected" "/payments/$missingDeposit" 404 -Headers $customer
    Assert-Status "Anonymous deposit verification rejected" "/payments/$missingDeposit/verify" 401 POST
    Assert-Status "Administrator deposit verification rejected" "/payments/$missingDeposit/verify" 403 POST -Headers $admin
    Assert-Status "Anonymous bank list rejected" "/withdrawals/banks" 401
    Assert-Status "Administrator bank list rejected" "/withdrawals/banks" 403 -Headers $admin
    Assert-Status "Invalid bank code rejected" "/withdrawals/verify-account" 400 POST -Headers $customer -Body @{bankCode="ABC";accountNumber="0000000000"}
    Assert-Status "Invalid account number rejected" "/withdrawals/verify-account" 400 POST -Headers $customer -Body @{bankCode="058";accountNumber="123"}
    Assert-Status "Anonymous withdrawal rejected" "/withdrawals" 401 POST -Body $invalidWithdrawal
    Assert-Status "Administrator withdrawal rejected" "/withdrawals" 403 POST -Headers $admin -Body $invalidWithdrawal
    Assert-Status "Invalid withdrawal rejected" "/withdrawals" 400 POST -Headers $customer -Body $invalidWithdrawal
    Assert-Status "Anonymous withdrawal history rejected" "/withdrawals" 401
    Assert-Status "Administrator withdrawal history rejected" "/withdrawals" 403 -Headers $admin
    $payouts=@(Get-Items (Send-Request "/withdrawals?page=1&limit=10" -Headers $customer))
    Assert-Check ($payouts.Count -le 10) "Customer withdrawal history pagination"
    Assert-Status "Invalid withdrawal pagination rejected" "/withdrawals?page=0" 400 -Headers $customer
    Assert-Status "Invalid withdrawal reference rejected" "/withdrawals/invalid" 400 -Headers $customer
    $missingWithdrawal="WDR-$([guid]::NewGuid())"
    Assert-Status "Missing withdrawal rejected" "/withdrawals/$missingWithdrawal" 404 -Headers $customer
    Assert-Status "Anonymous withdrawal verification rejected" "/withdrawals/$missingWithdrawal/verify" 401 POST
    Assert-Status "Administrator withdrawal verification rejected" "/withdrawals/$missingWithdrawal/verify" 403 POST -Headers $admin
    # Existing customer-owned references only.
    $deposits=@(Get-Items (Send-Request "/wallet/transactions?type=deposit&page=1&limit=20" -Headers $customer))
    $depositRow=$deposits | Where-Object {$_.provider -eq "OPay" -and $_.status -eq "successful" -and $_.reference -match '^DEP-[0-9a-f-]{36}$'} | Select-Object -First 1
    $withdrawalRow=$payouts | Where-Object {$_.provider -eq "OPay" -and $_.status -eq "successful" -and $_.reference -match '^WDR-[0-9a-f-]{36}$'} | Select-Object -First 1
    foreach ($kind in @("payments","withdrawals")) {
        $row=if ($kind -eq "payments") {$depositRow} else {$withdrawalRow}
        if (-not $row) { Skip-Check "No previously successful customer $kind record"; continue }
        $ref=[uri]::EscapeDataString([string]$row.reference)
        $detail=Unwrap-Record (Send-Request "/$kind/$ref" -Headers $customer) $kind
        Assert-Check ($detail.reference -eq $row.reference -and $detail.provider -eq "OPay" -and $detail.currency -eq "NGN" -and $detail.amountKobo -eq $row.amountKobo -and $detail.status -eq "successful") "Customer $kind details match wallet record"
        Assert-Status "Anonymous $kind detail rejected" "/$kind/$ref" 401
        Assert-Status "Administrator customer $kind detail rejected" "/$kind/$ref" 403 -Headers $admin
    }
    if ($SandboxProviderChecks) {
        $summary=(Send-Request "/admin/reports/summary" -Headers $admin).data
        Assert-Check ($summary.paymentEnvironment -eq "sandbox" -and $summary.withdrawalEnvironment -eq "sandbox") "Both server provider environments confirmed sandbox"
        $banks=@(Get-Items (Send-Request "/withdrawals/banks" -Headers $customer))
        Assert-Check ($banks.Count -gt 0 -and @($banks | Where-Object {$_.bankCode -and $_.bankName}).Count -gt 0) "OPay sandbox bank list"
        if ($VerifyBankAccount) {
            $bankCode=Read-Host "Authorized sandbox bank code"
            $secureAccount=Read-Host "Authorized sandbox account number (masked)" -AsSecureString
            $account=([PSCredential]::new("sandbox",$secureAccount)).GetNetworkCredential().Password
            if ($bankCode -notmatch '^\d{3,6}$' -or $account -notmatch '^\d{10}$') { throw "Invalid sandbox beneficiary format." }
            $beneficiary=Send-Request "/withdrawals/verify-account" POST $customer @{bankCode=$bankCode;accountNumber=$account}
            $b=if ($beneficiary.data.beneficiary) {$beneficiary.data.beneficiary} elseif ($beneficiary.data.account) {$beneficiary.data.account} else {$beneficiary.data}
            Assert-Check ($beneficiary.success -and [bool]$b.accountName) "Sandbox beneficiary verified (details not printed)"
            Remove-Variable account,secureAccount,beneficiary,b -ErrorAction SilentlyContinue
        }
        foreach ($kind in @("payments","withdrawals")) {
            $row=if ($kind -eq "payments") {$depositRow} else {$withdrawalRow}
            if (-not $row) { Skip-Check "No successful customer $kind for verification"; continue }
            $ref=[uri]::EscapeDataString([string]$row.reference)
            $adminDetail=(Send-Request "/admin/$kind/$ref" -Headers $admin).data
            if ($adminDetail.environment -ne "sandbox" -or $adminDetail.provider -ne "OPay" -or $adminDetail.status -ne "successful") { Skip-Check "$kind record not confirmed as previously successful sandbox"; continue }
            $balanceBefore=(Send-Request "/wallet/balance" -Headers $customer).data.balanceKobo
            $verified=Unwrap-Record (Send-Request "/$kind/$ref/verify" POST $customer) $kind
            Assert-Check ($verified.reference -eq $row.reference -and $verified.status -eq "successful" -and $verified.amountKobo -eq $row.amountKobo) "Existing settled sandbox $kind verified"
            $after=(Send-Request "/wallet/balance" -Headers $customer).data.balanceKobo
            Assert-Check ($null -ne $balanceBefore -and $balanceBefore -eq $after) "Settled $kind verification did not change wallet balance"
        }
    }
    $closing=(Send-Request "/wallet/balance" -Headers $customer).data.balanceKobo
    Assert-Check ($closing -eq $before.balanceKobo) "No test changed the customer balance (no concurrent wallet operations)"
    Write-Host "`n$script:passed CHECKS PASSED; $script:skipped SKIPPED" -ForegroundColor Green
} finally {
    foreach ($session in @($admin,$customer)) {
        if ($session) { try { $null=Send-Request "/auth/logout" POST $session } catch { Write-Warning "Test logout could not be confirmed." } }
    }
    Remove-Variable account,secureAccount,beneficiary,b,admin,customer -ErrorAction SilentlyContinue
}
