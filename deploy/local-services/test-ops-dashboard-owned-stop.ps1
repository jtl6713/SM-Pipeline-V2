# Isolated exact-process stop contract. No real listener, process, or network.
$ErrorActionPreference='Stop'
$file=Join-Path $PSScriptRoot 'Deploy-SMService.ps1'
$tokens=$null;$errors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile($file,[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'deployer parse failed'}
$fn=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Stop-VerifiedOpsDashboardListener'},$true)
if(-not $fn -or $fn.Extent.Text -match 'taskkill|/T|Stop-Process'){throw 'exact listener function missing or unsafe tree stop'}
. ([scriptblock]::Create($fn.Extent.Text))
$stop=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Stop-LocalService'},$true).Extent.Text
if($stop.IndexOf('Stop-VerifiedOpsDashboardListener -Listeners $listeners') -lt 0 -or $stop.IndexOf('Stop-VerifiedOpsDashboardListener -Listeners $listeners') -ge $stop.IndexOf('foreach ($listener in $listeners)')){throw 'Ops stop can fall through to generic tree kill'}
function Get-CimInstance {
 param($ClassName,$Filter,$ErrorAction)
 $global:OpsFixtureCimCount++
 $created=if($global:OpsFixtureMode -eq 'reused-pid' -and $global:OpsFixtureCimCount -gt 1){2}else{1}
 return @{Name='node.exe';CreationDate=$created;ExecutablePath='C:\node.exe';CommandLine='node.exe "server.js"';ParentProcessId=123}
}
function Get-Command {param($Name,$ErrorAction);return @{Source='C:\node.exe'}}
function Invoke-RestMethod {
 param($Uri,$TimeoutSec)
 if($Uri -cne 'http://127.0.0.1:3361/health'){throw 'unexpected health endpoint'}
 return @{ok=$true;service=if($global:OpsFixtureMode -eq 'foreign-health'){'other'}else{'ops-dashboard'}}
}
function Get-NetTCPConnection {
 param($LocalPort,$State,$ErrorAction)
 if($LocalPort -ne 3361 -or $State -ne 'Listen'){throw 'unexpected port'}
 if($global:OpsFixtureKilled){
   if($global:OpsFixtureMode -eq 'replaced-listener'){return [pscustomobject]@{OwningProcess=456}}
   return
 }
 if($global:OpsFixtureMode -eq 'changed-owner'){return [pscustomobject]@{OwningProcess=456}}
 return [pscustomobject]@{OwningProcess=321}
}
function Get-Process {
 param($Id,$ErrorAction)
 if($Id -ne 321){throw 'wrong PID'}
 $o=[pscustomobject]@{Handle=1}
 $o|Add-Member ScriptMethod Kill {$global:OpsFixtureKilled=$true}
 $o|Add-Member ScriptMethod WaitForExit {param($ms);if($ms -ne 15000){throw 'unbounded wait'};return ($global:OpsFixtureMode -ne 'exit-unconfirmed')}
 $o|Add-Member ScriptMethod Dispose {}
 return $o
}
function Fixture($Mode,$ExpectedKill,$ExpectedSuccess,$Listeners){
 $global:OpsFixtureMode=$Mode;$global:OpsFixtureCimCount=0;$global:OpsFixtureKilled=$false
 $ok=$true
 try{Stop-VerifiedOpsDashboardListener -Listeners $Listeners}catch{$ok=$false}
 if($ok -ne $ExpectedSuccess -or $global:OpsFixtureKilled -ne $ExpectedKill){throw ('unexpected fixture result: '+$Mode)}
}
$one=@([pscustomobject]@{OwningProcess=321})
Fixture 'success' $true $true $one
Fixture 'already-stopped' $false $true @()
Fixture 'multiple-owners' $false $false @([pscustomobject]@{OwningProcess=321},[pscustomobject]@{OwningProcess=322})
Fixture 'foreign-health' $false $false $one
Fixture 'reused-pid' $false $false $one
Fixture 'changed-owner' $false $false $one
Fixture 'exit-unconfirmed' $true $false $one
Fixture 'replaced-listener' $true $false $one
Write-Output 'OPS_DASHBOARD_EXACT_STOP_8_PASS'

# Start wrapper contract: isolated mock process, no actual listener or network.
$launcherFn=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Invoke-BoundedOpsLauncher'},$true)
if(-not $launcherFn){throw 'bounded Ops launcher missing'}
. ([scriptblock]::Create($launcherFn.Extent.Text))
$start=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Start-LocalService'},$true).Extent.Text
if($start -notmatch "(?s)if\(\x24ServiceName -eq 'ops-dashboard'\)\{\s*Invoke-BoundedOpsLauncher -Launcher \x24hidden -LogDirectory \x24LogBase\s*return"){throw 'Ops start can fall through to unbounded native path'}
$source=Get-Content -LiteralPath $file -Raw
if($source.IndexOf("if ("+'$Service'+" -eq 'ops-dashboard' -and "+'$script:OpsLaunchUncertain'+")") -lt 0 -or $source.IndexOf("if ("+'$Service'+" -eq 'ops-dashboard' -and "+'$script:OpsLaunchUncertain'+")") -gt $source.IndexOf("Write-Host 'Automatic rollback starting...'")){throw 'Ops uncertain launch can trigger rollback'}
function New-Item {param($ItemType,[switch]$Force,$Path)}
function Start-Process {
    param($FilePath,$ArgumentList,$WindowStyle,$RedirectStandardOutput,$RedirectStandardError,[switch]$PassThru)
    if($ArgumentList -notcontains '-NonInteractive' -or $ArgumentList[-1] -cne 'ops-dashboard' -or
        $WindowStyle -ne 'Hidden' -or -not $RedirectStandardOutput.EndsWith('.out.log') -or
        -not $RedirectStandardError.EndsWith('.err.log') -or -not $PassThru){throw 'unsafe launcher process contract'}
    if($global:OpsLaunchMode -eq 'start-failure'){throw 'simulated start failure'}
    $o=[pscustomobject]@{Handle=123;HasExited=$false;ExitCode=if($global:OpsLaunchMode -eq 'nonzero'){37}elseif($global:OpsLaunchMode -eq 'null-exit'){$null}else{0}}
    $o|Add-Member ScriptMethod WaitForExit {param($ms)
        if($ms -eq 5000){return $true}
        if($ms -ne 120000){throw 'unexpected wait bound'}
        return ($global:OpsLaunchMode -ne 'timeout')
    }
    $o|Add-Member ScriptMethod Kill {$global:OpsLaunchKilled=$true}
    $o|Add-Member ScriptMethod Dispose {$global:OpsLaunchDisposed=$true}
    return $o
}
function LauncherFixture($Mode,$ExpectedSuccess,$ExpectedKill,$ExpectedDispose){
    $global:OpsLaunchMode=$Mode;$global:OpsLaunchKilled=$false;$global:OpsLaunchDisposed=$false
    $ok=$true
    try{Invoke-BoundedOpsLauncher -Launcher 'fixture launcher.ps1' -LogDirectory $PSScriptRoot}catch{$ok=$false}
    if($ok -ne $ExpectedSuccess -or $script:OpsLaunchUncertain -eq $ExpectedSuccess -or
       $global:OpsLaunchKilled -ne $ExpectedKill -or $global:OpsLaunchDisposed -ne $ExpectedDispose){throw ('unexpected launcher fixture result: '+$Mode)}
}
LauncherFixture 'success' $true $false $true
LauncherFixture 'nonzero' $false $false $true
LauncherFixture 'null-exit' $false $false $true
LauncherFixture 'timeout' $false $true $true
LauncherFixture 'start-failure' $false $false $false
Write-Output 'OPS_DASHBOARD_BOUNDED_LAUNCH_5_PASS'

# Deployment ownership must cover the full install and final receipt.
$lockFn=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Enter-OpsDeploymentLock'},$true)
if(-not $lockFn){throw 'Ops deployment lock missing'}
. ([scriptblock]::Create($lockFn.Extent.Text))
$ownership=@($ast.EndBlock.Statements|Where-Object {$_ -is [System.Management.Automation.Language.TryStatementAst] -and $_.Body.Extent.Text -match 'Enter-OpsDeploymentLock -LogDirectory'})
if($ownership.Count -ne 1 -or $ownership[0].Body.Extent.Text -notmatch '8/8  Record exact deployed Git commit' -or
   $ownership[0].Body.Extent.Text -notmatch "'worktree','remove'" -or $ownership[0].Finally.Extent.Text -notmatch '\x24opsDeploymentLock\.Dispose\(\)' -or
   $ownership[0].Body.Extent.Text -notmatch "if \(\x24Service -eq 'ops-dashboard'\) \{\s*\x24opsDeploymentLock=Enter-OpsDeploymentLock"){
    throw 'Ops ownership does not enclose deployment, receipt and worktree cleanup'
}
$fixtureDir=Join-Path ([IO.Path]::GetTempPath()) ('ops-deployment-lock-fixture-'+[guid]::NewGuid().ToString('N'))
$first=$null;$second=$null
try {
    $first=Enter-OpsDeploymentLock -LogDirectory $fixtureDir
    $blocked=$false
    try {$second=Enter-OpsDeploymentLock -LogDirectory $fixtureDir}catch{if($_.Exception.Message -match 'ownership unavailable'){$blocked=$true}else{throw}}
    if(-not $blocked -or $second){throw 'overlapping deployment was not refused'}
    $first.Dispose();$first=$null
    $second=Enter-OpsDeploymentLock -LogDirectory $fixtureDir
    if(-not $second){throw 'lock cannot be reacquired after release'}
    if(-not [IO.File]::Exists((Join-Path $fixtureDir 'ops-dashboard-deployment.lock'))){throw 'lock file missing while handle held'}
} finally {
    if($first){$first.Dispose()}
    if($second){$second.Dispose()}
    [IO.File]::Delete((Join-Path $fixtureDir 'ops-dashboard-deployment.lock'))
    [IO.Directory]::Delete($fixtureDir,$false)
}
Write-Output 'OPS_DASHBOARD_DEPLOYMENT_OWNERSHIP_PASS'
