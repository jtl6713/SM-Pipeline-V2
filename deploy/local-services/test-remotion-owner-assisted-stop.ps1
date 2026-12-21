# Non-destructive tests: extract pure request validator, never execute the helper.
$ErrorActionPreference='Stop'
$path=Join-Path $PSScriptRoot 'Confirm-RemotionOwnerAssistedStop.ps1'
$t=$null;$e=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile($path,[ref]$t,[ref]$e)
if($e.Count){throw 'owner stop helper parse failed'}
$fn=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Assert-Request'},$true)
if(-not $fn){throw 'request validator missing'}
. ([scriptblock]::Create($fn.Extent.Text))
$Commit='a'*40
function Fixture {
    [pscustomobject]@{schema=1;commit=$Commit;pid=1234;created_utc='2026-12-09T00:00:00Z';issued_utc=[DateTimeOffset]::UtcNow.AddSeconds(-1).ToString('o');expires_utc=[DateTimeOffset]::UtcNow.AddSeconds(90).ToString('o');archive_sha256=('b'*64)}
}
function Expect-Block($r){
    $blocked=$false
    try {Assert-Request $r}catch{$blocked=$true}
    if(-not $blocked){throw 'unsafe request accepted'}
}
Assert-Request (Fixture)
$r=Fixture;$r|Add-Member -NotePropertyName mode -NotePropertyValue 'adaptive_two';Expect-Block $r
$AdaptiveTwoTrial=$true
Assert-Request $r
Expect-Block (Fixture)
$AdaptiveTwoTrial=$false
$r=Fixture;$r.commit='c'*40;Expect-Block $r
$r=Fixture;$r.pid=-1;Expect-Block $r
$r=Fixture;$r.pid='1234';Expect-Block $r
$r=Fixture;$r.archive_sha256='bad';Expect-Block $r
$r=Fixture;$r.expires_utc=[DateTimeOffset]::UtcNow.AddSeconds(-1).ToString('o');Expect-Block $r
$r=Fixture;$r.expires_utc=[DateTimeOffset]::UtcNow.AddSeconds(5).ToString('o');Expect-Block $r
$r=Fixture;$r.issued_utc=[DateTimeOffset]::UtcNow.AddSeconds(20).ToString('o');Expect-Block $r
$r=Fixture;$r.expires_utc=[DateTimeOffset]::UtcNow.AddMinutes(10).ToString('o');Expect-Block $r
Write-Output 'REMOTION4403_OWNER_REQUEST_TESTS=12_PASS'

$identityFn=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Assert-ExactRendererProcess'},$true)
if(-not $identityFn){throw 'process validator missing'}
. ([scriptblock]::Create($identityFn.Extent.Text))
$node='C:\Program Files\nodejs\node.exe'
function ProcessFixture {
    [pscustomobject]@{ProcessId=1234;SessionId=0;Name='node.exe';ExecutablePath=$node;CommandLine=('"'+$node+'" render-server.js');CreationDate=[datetime]'2026-12-09T00:00:00Z'}
}
$r=Fixture
$r.created_utc=(ProcessFixture).CreationDate.ToUniversalTime().ToString('o')
function Expect-IdentityBlocked($p,$pattern) {
    $blocked=$false
    try{Assert-ExactRendererProcess $p $r $node}catch{
        if($_.Exception.Message -notmatch $pattern){throw}
        $blocked=$true
    }
    if(-not $blocked){throw 'unsafe process identity accepted'}
}
Assert-ExactRendererProcess (ProcessFixture) $r $node
$p=ProcessFixture;$p.CommandLine+=' ';Assert-ExactRendererProcess $p $r $node
$p=ProcessFixture;$p.CommandLine=('"'+$node+'"'+[char]9+'render-server.js');Assert-ExactRendererProcess $p $r $node
$p=ProcessFixture;$p.CommandLine=$p.CommandLine.ToUpperInvariant();Assert-ExactRendererProcess $p $r $node
$p=ProcessFixture;$p.CommandLine+=' --other';Expect-IdentityBlocked $p 'command arguments'
$p=ProcessFixture;$p.CommandLine=('"'+$node+'" other.js render-server.js');Expect-IdentityBlocked $p 'command arguments'
$p=ProcessFixture;$p.CommandLine+=[char]10;Expect-IdentityBlocked $p 'command arguments'
$p=ProcessFixture;$p.CommandLine=('"'+$node+'" render-server.js.bak');Expect-IdentityBlocked $p 'command arguments'
$p=ProcessFixture;$p.ExecutablePath='C:\other\node.exe';Expect-IdentityBlocked $p 'executable path'
$p=ProcessFixture;$p.CreationDate=$p.CreationDate.AddTicks(1);Expect-IdentityBlocked $p 'creation timestamp'
$p=ProcessFixture;$p.ProcessId=5678;Expect-IdentityBlocked $p 'PID mismatch'
$p=ProcessFixture;$p.SessionId=1;Expect-IdentityBlocked $p 'session mismatch'
$p=ProcessFixture;$p.Name='other.exe';Expect-IdentityBlocked $p 'process name'
Write-Output 'REMOTION4403_OWNER_PROCESS_IDENTITY_TESTS=13_PASS'

# Pure launch setting checks, no runtime/process mutation in CI.
$deploymentPath=Join-Path $PSScriptRoot 'Deploy-SMService.ps1'
$t=$null;$e=$null
$deployAst=[System.Management.Automation.Language.Parser]::ParseFile($deploymentPath,[ref]$t,[ref]$e)
if($e.Count){throw 'deploy helper parse failed'}
$launchFn=$deployAst.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-AdaptiveTwoLaunchEnv'},$true)
if(-not $launchFn){throw 'adaptive launch settings missing'}
. ([scriptblock]::Create($launchFn.Extent.Text))
$enabled=Get-AdaptiveTwoLaunchEnv $true
$rollback=Get-AdaptiveTwoLaunchEnv $false
if($enabled.Count -ne 2 -or $enabled.REMOTION_MAX_CONCURRENT -ne '2' -or $enabled.REMOTION_RESOURCE_CAPACITY_TRIAL -ne '1'){throw 'adaptive trial settings invalid'}
if($rollback.Count -ne 2 -or $rollback.REMOTION_MAX_CONCURRENT -ne '1' -or $rollback.REMOTION_RESOURCE_CAPACITY_TRIAL -ne '0'){throw 'adaptive rollback settings invalid'}
Write-Output 'REMOTION4403_ADAPTIVE_LAUNCH_ROLLBACK_TESTS=2_PASS'

$three=Get-AdaptiveTwoLaunchEnv $true 3
$twoAgain=Get-AdaptiveTwoLaunchEnv $false 3
if($three.REMOTION_MAX_CONCURRENT -ne '3' -or $three.REMOTION_RESOURCE_CAPACITY_TRIAL -ne '1'){throw 'adaptive three launch invalid'}
if($twoAgain.REMOTION_MAX_CONCURRENT -ne '2' -or $twoAgain.REMOTION_RESOURCE_CAPACITY_TRIAL -ne '1'){throw 'adaptive three rollback invalid'}
Write-Output 'REMOTION4403_ADAPTIVE_THREE_ROLLBACK_TESTS=2_PASS'

# Same-cap source release must preserve adaptive three on launch AND rollback.
foreach($activate in @($true,$false)){
    $same=Get-AdaptiveTwoLaunchEnv $activate 3 $true
    if($same.REMOTION_MAX_CONCURRENT -ne '3' -or $same.REMOTION_RESOURCE_CAPACITY_TRIAL -ne '1'){throw 'same-cap three launch or rollback invalid'}
}
$blocked=$false
try{Get-AdaptiveTwoLaunchEnv $true 2 $true|Out-Null}catch{$blocked=$true}
if(-not $blocked){throw 'same-cap invalid target accepted'}
Write-Output 'REMOTION4632_SAME_CAP_ROLLBACK_TESTS=3_PASS'
