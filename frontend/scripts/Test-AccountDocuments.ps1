[CmdletBinding()]
param(
    [string]$BaseUrl = "http://localhost:5173/api/v1",
    [string]$AdminEmail = "admin01@example.com",
    [string]$CustomerEmail = "customer01@example.com",
    [switch]$ExerciseProfileAndSessions
)
$ErrorActionPreference = "Stop"
$BaseUrl = $BaseUrl.TrimEnd("/")
if ($BaseUrl -notmatch '^http://(localhost|127\.0\.0\.1):(5000|5173)/api/v1$') {
    throw "Use the local development backend or Vite proxy."
}
$script:passed=0
$script:skipped=0
function Check([string]$Name,[bool]$Condition) {
    if (-not $Condition) { throw "FAIL: $Name" }
    $script:passed++
    Write-Host "PASS: $Name" -ForegroundColor Green
}
function Skip([string]$Name) {
    $script:skipped++
    Write-Host "SKIP: $Name" -ForegroundColor Yellow
}
function Request([string]$Path,[hashtable]$Headers=@{},[string]$Method="GET",$Body=$null) {
    $params=@{Uri="$BaseUrl$Path";Method=$Method;Headers=$Headers;ErrorAction="Stop"}
    if ($null -ne $Body) {
        $params.ContentType="application/json"
        $params.Body=ConvertTo-Json -InputObject $Body -Depth 5
    }
    Invoke-RestMethod @params
}
function Status([string]$Name,[string]$Path,[int]$Expected,[hashtable]$Headers=@{},[string]$Method="GET",$Body=$null) {
    try { $null=Request $Path $Headers $Method $Body; $actual=200 }
    catch { if (-not $_.Exception.Response) {throw}; $actual=[int]$_.Exception.Response.StatusCode }
    Check "$Name (expected $Expected, received $actual)" ($actual -eq $Expected)
}
function Login([System.Management.Automation.PSCredential]$Credential,[string]$Role) {
    $body=@{email=$Credential.UserName;password=$Credential.GetNetworkCredential().Password}
    try {
        $result=Request "/auth/login" @{} "POST" $body
        if (-not $result.success -or -not $result.data.accessToken -or $result.data.user.role -ne $Role) {throw "Login or role check failed"}
        return @{Authorization="Bearer $($result.data.accessToken)"}
    } finally { Remove-Variable body -ErrorAction SilentlyContinue }
}
function Id($Record) {
    if ($Record.id) {return [string]$Record.id}
    if ($Record._id) {return [string]$Record._id}
    throw "Record ID missing"
}
function Items($Result) {
    if (-not $Result.success) {throw "Unexpected list response"}
    if ($Result.data -is [array]) {return $Result.data}
    if ($null -ne $Result.data -and $Result.data.PSObject.Properties.Name -contains "items") {return $Result.data.items}
    throw "Unexpected list envelope"
}
$admin=$null; $customer=$null; $other=$null; $fresh=$null; $customerCredential=$null
try {
    if ($ExerciseProfileAndSessions) {
        Write-Host "This optional test temporarily changes the selected test customer's first name, restores it, and revokes ALL that customer's sessions. It does not change any wallet balance or payment records." -ForegroundColor Yellow
        if ((Read-Host "Confirm an isolated development database and a dedicated test customer by typing TEST") -cne "TEST") {throw "Canceled"}
    }
    $credential=Get-Credential -UserName $AdminEmail -Message "Development administrator"
    $admin=Login $credential "admin"
    Remove-Variable credential
    Check "Administrator login" ($null -ne $admin)
    $customerCredential=Get-Credential -UserName $CustomerEmail -Message "Development test customer"
    $customer=Login $customerCredential "customer"
    Check "Customer login" ($null -ne $customer)
    $me=(Request "/auth/me" $customer).data
    Check "Customer profile" ($me.role -eq "customer" -and $me.email -eq $customerCredential.UserName -and $me.isActive -eq $true)
    Check "Profile has no password or token fields" (-not ($me.PSObject.Properties.Name | Where-Object {$_ -in @("password","passwordHash","accessToken","refreshToken")}))
    Status "Anonymous profile update denied" "/users/me" 401 @{} "PATCH" @{firstName="Test"}
    Status "Anonymous logout-all denied" "/auth/logout-all" 401 @{} "POST"
    foreach ($kind in @("invoices","transactions")) {
        Status "Anonymous admin $kind denied" "/admin/$kind" 401
        Status "Customer admin $kind denied" "/admin/$kind" 403 $customer
        $records=@(Items (Request "/admin/${kind}?page=1&limit=10" $admin))
        Check "Admin $kind list" ($records.Count -le 10)
        if ($records.Count -eq 0) {Skip "No existing $kind detail available";continue}
        $id=Id $records[0]
        $path="/admin/$kind/$([uri]::EscapeDataString($id))"
        $record=(Request $path $admin).data
        Check "Admin $kind exact detail" ((Id $record) -eq $id)
        Check "$kind amount and currency" ($null -ne $record.amountKobo -and [decimal]$record.amountKobo -ge 0 -and [decimal]$record.amountKobo % 1 -eq 0 -and $record.currency -eq "NGN")
        $reference=if($kind -eq "invoices"){$record.invoiceNumber}else{$record.reference}
        Check "$kind reference and status" ([bool]$reference -and [bool]$record.status)
        Status "Customer $kind detail denied" $path 403 $customer
    }
    if ($ExerciseProfileAndSessions) {
        $old=[string]$me.firstName
        if (-not $old) {throw "Test profile has no first name to restore"}
        $new=if ($old -eq "ProfileTest") {"ProfileCheck"} else {"ProfileTest"}
        $restoreNeeded=$true
        try {
            $updated=Request "/users/me" $customer "PATCH" @{firstName=$new}
            Check "Profile PATCH acknowledged" ($updated.success -eq $true)
            $changed=(Request "/auth/me" $customer).data
            Check "Changed name persisted" ($changed.firstName -eq $new)
            Check "Protected email and role unchanged" ($changed.email -eq $me.email -and $changed.role -eq $me.role)
            Status "Empty profile PATCH denied" "/users/me" 400 $customer "PATCH" @{}
        } finally {
            if ($restoreNeeded) {
                $restore=Request "/users/me" $customer "PATCH" @{firstName=$old}
                Check "Original name restored" ($restore.success -eq $true -and (Request "/auth/me" $customer).data.firstName -eq $old)
            }
        }
        $other=Login $customerCredential "customer"
        Status "Second customer session active" "/auth/me" 200 $other
        $revocation=Request "/auth/logout-all" $customer "POST"
        Check "All sessions revocation acknowledged" ($revocation.success -eq $true)
        Status "First session revoked" "/auth/me" 401 $customer
        Status "Second session revoked" "/auth/me" 401 $other
        $fresh=Login $customerCredential "customer"
        Status "Fresh customer login succeeds" "/auth/me" 200 $fresh
    } else {
        Skip "Profile mutation and logout-all require -ExerciseProfileAndSessions"
    }
    Write-Host "`n$script:passed CHECKS PASSED; $script:skipped SKIPPED" -ForegroundColor Green
} finally {
    foreach ($session in @($admin,$customer,$other,$fresh)) {
        if ($session) {try { $null=Request "/auth/logout" $session "POST" } catch {}}
    }
    Remove-Variable customerCredential,admin,customer,other,fresh,credential -ErrorAction SilentlyContinue
}
