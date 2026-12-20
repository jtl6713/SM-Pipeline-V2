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

# Final drain must count every known auxiliary slot and any future additive
# slot, before and after the durable handoff. The idle path reads only once.
function New-ProtectedRunnerSnapshot {
    $slots=[ordered]@{}
    foreach($name in @('worker_heavy','smv1_drain','photo_group','transfer','ratio','supabase_read','supabase_write','library_image_upload','library_image_classify','exact_preparation','external_r3')){$slots[$name]=0}
    [pscustomobject]@{ok=$true;enabled=$true;smv1_maintenance_active=$true;active_jobs=0;active_resource_slots=[pscustomobject]$slots}
}
$s=New-ProtectedRunnerSnapshot
$counts=Get-RemotionProtectedRunnerDrainCounts $s
if(@($counts.Values|Where-Object {$_ -ne 0}).Count -ne 0 -or $counts.Count -ne 13){throw 'full idle drain contract invalid'}
$script:passed++
foreach($scope in @('supabase_read','supabase_write','library_image_upload','library_image_classify','exact_preparation','external_r3')){
    $s=New-ProtectedRunnerSnapshot;$s.active_resource_slots.$scope=1
    if((Get-RemotionProtectedRunnerDrainCounts $s)[$scope] -ne 1){throw 'auxiliary active scope lost'}
    $script:passed++
}
$s=New-ProtectedRunnerSnapshot;$s.active_resource_slots|Add-Member NoteProperty future_scope 2
if((Get-RemotionProtectedRunnerDrainCounts $s).additional_nonzero_scopes -ne 1){throw 'future scope ignored'}
$script:passed++
$s=New-ProtectedRunnerSnapshot;$s.active_resource_slots.PSObject.Properties.Remove('external_r3')
Expect-Block {Get-RemotionProtectedRunnerDrainCounts $s} 'runner_final_drain_counters_invalid'
$s=New-ProtectedRunnerSnapshot;$s.active_resource_slots.supabase_read='0'
Expect-Block {Get-RemotionProtectedRunnerDrainCounts $s} 'runner_final_drain_counters_invalid'
$s=New-ProtectedRunnerSnapshot;$s.smv1_maintenance_active=$false
Expect-Block {Get-RemotionProtectedRunnerDrainCounts $s} 'runner_final_drain_unverified'
function Start-Sleep {param([int]$Seconds);if($Seconds -ne 3){throw 'unexpected drain wait'}}
$script:reads=0
Expect-Pass {Wait-RemotionProtectedFinalDrain -ReadSnapshot {$script:reads++;New-ProtectedRunnerSnapshot}}
if($script:reads -ne 1){throw 'idle path makes extra local workload reads'}
$script:reads=0
Expect-Pass {Wait-RemotionProtectedFinalDrain -ReadSnapshot {
    $script:reads++;$s=New-ProtectedRunnerSnapshot
    if($script:reads -lt 3){$s.active_resource_slots.library_image_classify=1}
    $s
}}
if($script:reads -ne 3){throw 'transient lease not waited out'}
$script:reads=0
Expect-Block {Wait-RemotionProtectedFinalDrain -ReadSnapshot {
    $script:reads++;$s=New-ProtectedRunnerSnapshot;$s.active_resource_slots.external_r3=1;$s
}} 'runner_final_drain_busy'
if($script:reads -ne 5){throw 'busy drain read bound exceeded'}
if($wrapperText -notmatch 'Get-RemotionProtectedRunnerDrainCounts \x24w' -or $inner.ToString() -notmatch 'Wait-RemotionProtectedFinalDrain -ReadSnapshot'){throw 'shared count contract not wired to both paths'}
$script:passed++

# Assert the actual normal deploy stop branch records installing only after
# the full drain. A standalone preflight or rollback must not be mistaken for
# verification of the normal deployment path.
$installerText=$installerAst.Extent.Text
$begin=$installerText.IndexOf("Write-Step '5/8  Stop only the selected service'")
$end=$installerText.IndexOf("Write-Step '6/8  Apply approved source")
$stopSequence=$installerText.Substring($begin,$end-$begin)
if($stopSequence -notmatch 'Assert-RemotionDeploymentDrain\s+\}\s+if \(\x24Service -eq ''remotion-renderer''\) \{ Enter-RemotionProtectedInstallPhase \}\s+Stop-LocalService'){throw 'actual mutation boundary missing or misplaced'}
$script:passed++
. (Get-FunctionBody $installerAst 'Enter-RemotionProtectedInstallPhase')
$phaseDir=Join-Path ([IO.Path]::GetTempPath()) ('remotion-phase-fixture-'+[guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($phaseDir)|Out-Null
$phaseFile=Join-Path $phaseDir 'owned.phase'
$oldJob=$env:SMV2_PROTECTED_MAINTENANCE_JOB;$oldPhase=$env:SMV2_PROTECTED_PHASE_FILE;$oldDeadline=$env:SMV2_PROTECTED_DEADLINE_MS
try{
    $RemotionTerminalHandoffScript='fixture'
    $env:SMV2_PROTECTED_MAINTENANCE_JOB='fixture'
    $env:SMV2_PROTECTED_PHASE_FILE=$phaseFile
    $env:SMV2_PROTECTED_DEADLINE_MS=[string][DateTimeOffset]::UtcNow.AddMinutes(10).ToUnixTimeMilliseconds()
    [IO.File]::WriteAllText($phaseFile,"preflight"+[char]10)
    $script:health=New-Health 3 $true $true
    $script:health.admissionFence|Add-Member NoteProperty version 1
    $script:health.admissionFence|Add-Member NoteProperty admittedOperationsDrained $true
    $script:health.admissionFence|Add-Member NoteProperty remainingMs 100000
    Expect-Pass {Enter-RemotionProtectedInstallPhase}
    if(([IO.File]::ReadAllLines($phaseFile) -join ',') -cne 'preflight,installing'){throw 'durable install phase not recorded'}
    Expect-Block {Enter-RemotionProtectedInstallPhase} 'protected_maintenance_phase_invalid'
    [IO.File]::WriteAllText($phaseFile,"preflight"+[char]10)
    $script:health.admissionFence.remainingMs=64999
    Expect-Block {Enter-RemotionProtectedInstallPhase} 'protected_maintenance_live_fence_unverified'
    if(([IO.File]::ReadAllLines($phaseFile) -join ',') -cne 'preflight'){throw 'invalid fence marked installing'}
    $script:health.admissionFence.remainingMs=100000
    $env:SMV2_PROTECTED_DEADLINE_MS=[string][DateTimeOffset]::UtcNow.AddMinutes(3).ToUnixTimeMilliseconds()
    Expect-Block {Enter-RemotionProtectedInstallPhase} 'protected_maintenance_phase_invalid'
    if(([IO.File]::ReadAllLines($phaseFile) -join ',') -cne 'preflight'){throw 'expired reserve marked installing'}
}finally{
    $env:SMV2_PROTECTED_MAINTENANCE_JOB=$oldJob;$env:SMV2_PROTECTED_PHASE_FILE=$oldPhase;$env:SMV2_PROTECTED_DEADLINE_MS=$oldDeadline
    [IO.File]::Delete($phaseFile);[IO.Directory]::Delete($phaseDir,$false)
}



function New-SameCapSample {
    $row=New-ProtectedRunnerSnapshot
    $row|Add-Member NoteProperty admission_paused $false
    $row|Add-Member NoteProperty database_circuit_phase 'closed'
    $row|Add-Member NoteProperty queued_jobs 3
    $row|Add-Member NoteProperty active_worker_heavy 0
    return $row
}
$s=New-SameCapSample
Expect-Block {Assert-SameCapRunnerHealth $s $false} 'dual_governor_not_healthy'
$s.smv1_maintenance_active=$false
Expect-Pass {Assert-SameCapRunnerHealth $s $false}
Expect-Block {Wait-SameCapRunnerIdle -ReadSnapshot {$s}} 'dual_governor_not_healthy'
$s=New-SameCapSample;$s.database_circuit_phase='open'
Expect-Block {Wait-SameCapRunnerIdle -ReadSnapshot {$s}} 'dual_governor_not_healthy'
$s=New-SameCapSample;$s.queued_jobs='0'
Expect-Block {Wait-SameCapRunnerIdle -ReadSnapshot {$s}} 'dual_governor_counter_unverified'
& {
    function Start-Sleep {param([int]$Seconds)}
    $script:reads=0
    Wait-SameCapRunnerIdle -ReadSnapshot {
        $script:reads++
        if($script:reads -gt 9){throw 'idle never verified'}
        $row=New-SameCapSample
        if($script:reads -eq 1){$row.active_jobs=1}
        if($script:reads -eq 3){$row.active_worker_heavy=1}
        if($script:reads -eq 6){$row.active_resource_slots.transfer=1}
        $row
    }
    if($script:reads -ne 9){throw 'must have three consecutive fenced idle samples'}
}

Write-Output "REMOTION_DEPLOYMENT_SAFETY_TESTS=${script:passed}_PASS"
