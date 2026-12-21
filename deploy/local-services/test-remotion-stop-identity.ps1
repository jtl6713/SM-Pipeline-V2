# Non-destructive mocked process identity regression. No real process operations.
$ErrorActionPreference='Stop'
$t=$null;$e=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'Deploy-SMService.ps1'),[ref]$t,[ref]$e)
if($e.Count){throw 'invalid deploy script'}
foreach($name in @('Get-VerifiedRemotionListener','Stop-LocalService')){
    $fn=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name},$true)
    if(-not $fn){throw "missing $name"}
    . ([scriptblock]::Create($fn.Extent.Text))
}
$PipelineRoot='D:\pipeline'
$Service='remotion-renderer'
$config=@{Port=3333;StartFile='render-server.js';RuntimePath='Services\Remotion_Renderer';DisplayName='fixture'}
function Get-NetTCPConnection {
    param($LocalPort,$State,$ErrorAction)
    if($script:enumerationFails){throw 'fixture access denied'}
    foreach($id in $script:ids){[pscustomobject]@{LocalPort=3333;OwningProcess=$id}}
}
function Get-CimInstance {
    param($ClassName,$Filter,$ErrorAction)
    $script:reads++
    $p=$script:proc.PSObject.Copy()
    if($script:drift -and $script:reads -gt 1){$p.CreationDate=$p.CreationDate.AddSeconds(1)}
    $p
}
function Get-Command {param($Name,$ErrorAction) [pscustomobject]@{Source='C:\Program Files\nodejs\node.exe'}}
function Invoke-CimMethod {param($InputObject,$MethodName,$ErrorAction) [pscustomobject]@{ReturnValue=$script:ownerCode}}
function Start-Process {
    param($FilePath,$ArgumentList,$WindowStyle,[switch]$Wait,[switch]$PassThru,$ErrorAction)
    if($FilePath -ne 'taskkill.exe' -or ($ArgumentList -join ' ') -ne '/PID 1234 /F'){throw 'unexpected process command'}
    $script:kills++
    if($script:exitCode -eq 0){$script:ids=@()}
    [pscustomobject]@{ExitCode=$script:exitCode}
}
function Reset-Fixture {
    $script:ids=@(1234);$script:reads=0;$script:kills=0;$script:drift=$false;$script:enumerationFails=$false
    $script:exitCode=0;$script:ownerCode=0
    $script:proc=[pscustomobject]@{ProcessId=1234;Name='node.exe';ExecutablePath='C:\Program Files\nodejs\node.exe';CommandLine='"C:\Program Files\nodejs\node.exe" render-server.js';CreationDate=[datetime]'2026-12-09T00:00:00';SessionId=0}
}
function Expect-Blocked($label,$pattern,$expectedKills=0){
    $caught=$false
    try{Stop-LocalService -Config $config}catch{
        if($_.Exception.Message -notmatch $pattern){throw}
        $caught=$true
    }
    if(-not $caught -or $script:kills -ne $expectedKills){throw "failed fixture $label"}
}
Reset-Fixture
Stop-LocalService -Config $config
if($script:kills -ne 1 -or $script:ids.Count -ne 0){throw 'verified stop fixture failed'}
Reset-Fixture
$script:proc.CommandLine=$null
Expect-Blocked 'inaccessible' 'metadata inaccessible'
Reset-Fixture
$script:ownerCode=2
Expect-Blocked 'owner denied' 'owner inaccessible'
Reset-Fixture
$script:proc.CommandLine='"C:\Program Files\nodejs\node.exe" other.js render-server.js'
Expect-Blocked 'wrong script' 'runtime identity unverified'
Reset-Fixture
$script:ids=@(1234,5678)
Expect-Blocked 'multiple listeners' 'multiple remotion listener owners'
Reset-Fixture
$script:drift=$true
Expect-Blocked 'PID reuse' 'identity changed'
Reset-Fixture
$script:exitCode=5
Expect-Blocked 'termination denied' 'termination failed' 1
Reset-Fixture
$script:enumerationFails=$true
Expect-Blocked 'enumeration denied' 'fixture access denied'
Write-Output 'REMOTION4403_MOCKED_STOP_IDENTITY_TESTS=8_PASS'
