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
