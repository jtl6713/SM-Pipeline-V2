# No real network, process, deployment, credentials or database calls.
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'RemotionDeploymentSafety.ps1')
$now=[DateTimeOffset]::UtcNow
function New-Capacity {
    [pscustomobject]@{ok=$true;sample=[pscustomobject]@{sampledAtUtc=$now.AddSeconds(-1).ToString('o');cpuBusy=0.10;logicalCpu=20;freeMemory=[long](5.34*1GB);freeDisk=100GB};memory=[pscustomobject]@{cooldownActive=$true}}
}
$script:passed=0
function Expect-Pass([scriptblock]$block){& $block|Out-Null;$script:passed++}
function Expect-Block([scriptblock]$block,[string]$reason){
    $blocked=$false
    try {& $block|Out-Null}catch{if($_.Exception.Message -notmatch $reason){throw};$blocked=$true}
    if(-not $blocked){throw "unsafe resource fixture accepted: $reason"}
    $script:passed++
}
# The reported 5.34 GiB host passes an idle source-install check even if its
# renderer cooldown is active. It must not be interpreted as render capacity.
$c=New-Capacity
$receipt=Assert-RemotionSameCapacityInstallHeadroom $c 0 $now
if($receipt.policy -ne 'same_capacity_install_v1' -or $receipt.minimum_install_memory_bytes -ne 4GB){throw 'deployment resource policy receipt missing'}
$script:passed++
$c.sample.freeMemory=4GB;Expect-Pass {Assert-RemotionSameCapacityInstallHeadroom $c 0 $now}
$c.sample.freeMemory=4GB-1;Expect-Block {Assert-RemotionSameCapacityInstallHeadroom $c 0 $now} 'resource_floor'
$c=New-Capacity;$c.sample.freeDisk=35GB-1;Expect-Block {Assert-RemotionSameCapacityInstallHeadroom $c 0 $now} 'resource_floor'
$c=New-Capacity;$c.sample.freeDisk=35GB;Expect-Pass {Assert-RemotionSameCapacityInstallHeadroom $c 0 $now}
$c=New-Capacity;$c.sample.cpuBusy=0.8;Expect-Block {Assert-RemotionSameCapacityInstallHeadroom $c 0 $now} 'resource_floor'
$c=New-Capacity;$c.sample.logicalCpu=1;Expect-Block {Assert-RemotionSameCapacityInstallHeadroom $c 0 $now} 'resource_floor'
$c=New-Capacity;$c.sample.logicalCpu=2;Expect-Pass {Assert-RemotionSameCapacityInstallHeadroom $c 0 $now}
$c=New-Capacity;Expect-Block {Assert-RemotionSameCapacityInstallHeadroom $c 1 $now} 'resource_floor'
$c=New-Capacity;Expect-Block {Assert-RemotionSameCapacityInstallHeadroom $c -1 $now} 'telemetry'
$c=New-Capacity;$c.sample.sampledAtUtc=$now.AddSeconds(-16).ToString('o');Expect-Block {Assert-RemotionSameCapacityInstallHeadroom $c 0 $now} 'telemetry'
$c=New-Capacity;$c.sample.sampledAtUtc=$now.AddSeconds(1).ToString('o');Expect-Block {Assert-RemotionSameCapacityInstallHeadroom $c 0 $now} 'telemetry'
$c=New-Capacity;$c.sample.sampledAtUtc='not-a-date';Expect-Block {Assert-RemotionSameCapacityInstallHeadroom $c 0 $now} 'telemetry'
foreach($bad in @($null,'5000000000',$true,[double]::NaN,[double]::PositiveInfinity,-1,5.5)){
    $c=New-Capacity;$c.sample.freeMemory=$bad;Expect-Block {Assert-RemotionSameCapacityInstallHeadroom $c 0 $now} 'telemetry'
}
$c=New-Capacity;$c.ok='true';Expect-Block {Assert-RemotionSameCapacityInstallHeadroom $c 0 $now} 'telemetry'
$c=New-Capacity;$c.sample=$null;Expect-Block {Assert-RemotionSameCapacityInstallHeadroom $c 0 $now} 'telemetry'

# Load the actual route functions via AST; never execute whole deployment scripts.
function Read-Parsed([string]$Path){
    $tokens=$null;$errors=$null
    $ast=[System.Management.Automation.Language.Parser]::ParseFile($Path,[ref]$tokens,[ref]$errors)
    if($errors.Count){throw 'host release script parse error'}
    return $ast
}
function Get-FunctionBody($Ast,[string]$Name){
    $fn=$Ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $Name},$true)
    if(-not $fn){throw "release guard missing: $Name"}
    return [scriptblock]::Create($fn.Extent.Text)
}
$wrapperAst=Read-Parsed (Join-Path $PSScriptRoot '../../repair/scripts/issue2846-remotion-retry-cutover.ps1')
$installerAst=Read-Parsed (Join-Path $PSScriptRoot 'Deploy-SMService.ps1')
. (Get-FunctionBody $wrapperAst 'Assert-ReleaseReadiness')
. (Get-FunctionBody $installerAst 'Assert-RemotionProtectedHostResource')
$outerCalls=@($wrapperAst.FindAll({param($n) $n -is [System.Management.Automation.Language.CommandAst] -and $n.GetCommandName() -eq 'Assert-ReleaseReadiness'},$true))
if($outerCalls.Count -ne 2 -or -not ($outerCalls.Extent.Text -contains 'Assert-ReleaseReadiness $false') -or -not ($outerCalls.Extent.Text -contains 'Assert-ReleaseReadiness $true')){throw 'outer pre/post-drain resource checks not wired'}
$inner=Get-FunctionBody $installerAst 'Assert-RemotionDeploymentDrain'
if($inner.ToString() -notmatch '\bAssert-RemotionProtectedHostResource\b'){throw 'installer resource gate not wired'}
$script:passed+=2
# Controlled pure mocks for exactly the two host read paths.
$local='http://127.0.0.1:3333'
$rendererHeaders=@{}
$PipelineRoot=$PSScriptRoot
$priorVersion='2026-12-09-4403-concurrent-memory-v1'
$priorCap=3;$priorEnabled=$true
$script:mediaCount=0
function Get-CimInstance {param($ClassName,$Filter,$ErrorAction);for($i=0;$i -lt $script:mediaCount;$i++){[pscustomobject]@{Name='ffmpeg.exe'}}}
function Get-Content {param($LiteralPath,[switch]$Raw);return (@{version=1;admission=('a'*64)}|ConvertTo-Json)}
function Invoke-RestMethod {param($Uri,$Headers,$TimeoutSec);if($Uri -like '*/health'){return $script:health};if($Uri -like '*/internal/render-capacity'){return $script:capacity};throw 'unexpected mocked read'}
function New-Health([int]$Cap,[bool]$Enabled,[bool]$Fenced){
    [pscustomobject]@{ok=$true;version=$priorVersion;remotionMaxConcurrent=$Cap;remotionExecutionCapacity=[pscustomobject]@{configured=$Cap;enabled=$Enabled};admissionFence=[pscustomobject]@{admissionClosed=$Fenced;activeAcceptedOperations=0};remotionActiveRenders=0;remotionInFlightJobs=0;remotionPreparingJobs=0;remotionQueuedRenders=0}
}
$SameCapThreeRelease=$true;$AdaptiveThreeTrial=$false;$RemotionSameCapThreeRelease=$true;$RemotionAdaptiveThreeTrial=$false
$script:capacity=New-Capacity;$script:health=New-Health 3 $true $false
Expect-Pass {Assert-ReleaseReadiness $false}
$script:health.admissionFence.admissionClosed=$true;Expect-Pass {Assert-ReleaseReadiness $true}
Expect-Pass {Assert-RemotionProtectedHostResource}
$script:health.remotionActiveRenders=1;Expect-Block {Assert-ReleaseReadiness $true} 'dual_prior_idle_unverified'
$script:health=New-Health 3 $true $false;Expect-Block {Assert-ReleaseReadiness $true} 'dual_prior_idle_unverified'
$script:health=New-Health 2 $true $true;Expect-Block {Assert-ReleaseReadiness $true} 'dual_prior_idle_unverified'
$script:health=New-Health 3 $true $true
$script:capacity.sample.freeMemory=3GB;Expect-Block {Assert-ReleaseReadiness $true} 'deployment_resource_floor';Expect-Block {Assert-RemotionProtectedHostResource} 'deployment_resource_floor'
$script:capacity=New-Capacity;$script:mediaCount=1;Expect-Block {Assert-ReleaseReadiness $true} 'deployment_resource_floor';Expect-Block {Assert-RemotionProtectedHostResource} 'deployment_resource_floor'
$script:mediaCount=0
# Real activation remains strict. Original threshold values are asserted in
# the actual source, then tested against its actual branch logic in both paths.
$wrapperText=$wrapperAst.Extent.Text
if(-not $wrapperText.Contains('$floorRam=if($AdaptiveThreeTrial){10GB}else{8GB}') -or -not $wrapperText.Contains('$floorCpu=if($AdaptiveThreeTrial){6}else{4}') -or -not $wrapperText.Contains('$floorDisk=if($AdaptiveThreeTrial){35GB}else{30GB}')){throw 'activation thresholds drifted'}
$script:passed++
$SameCapThreeRelease=$false;$AdaptiveThreeTrial=$true;$RemotionSameCapThreeRelease=$false;$RemotionAdaptiveThreeTrial=$true
$priorCap=2;$priorEnabled=$true;$floorCpu=6;$floorRam=10GB;$floorDisk=35GB
$script:health=New-Health 2 $true $true;$script:capacity=New-Capacity;$script:capacity.memory.cooldownActive=$false;$script:capacity.sample.freeMemory=10GB-1
Expect-Block {Assert-ReleaseReadiness $true} 'dual_resource_floor';Expect-Block {Assert-RemotionProtectedHostResource} 'adaptive three resource floor'
$script:capacity.sample.freeMemory=10GB;Expect-Pass {Assert-ReleaseReadiness $true};Expect-Pass {Assert-RemotionProtectedHostResource}
$script:capacity.memory.cooldownActive=$true;Expect-Block {Assert-ReleaseReadiness $true} 'dual_telemetry';Expect-Block {Assert-RemotionProtectedHostResource} 'adaptive three telemetry'
$AdaptiveThreeTrial=$false;$priorCap=1;$priorEnabled=$false;$floorCpu=4;$floorRam=8GB;$floorDisk=30GB
$script:health=New-Health 1 $false $true;$script:capacity.memory.cooldownActive=$false;$script:capacity.sample.freeMemory=8GB-1
Expect-Block {Assert-ReleaseReadiness $true} 'dual_resource_floor'
$script:capacity.sample.freeMemory=8GB;Expect-Pass {Assert-ReleaseReadiness $true}
Write-Output "REMOTION_DEPLOYMENT_SAFETY_TESTS=${script:passed}_PASS"
