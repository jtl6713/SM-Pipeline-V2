param([string]$Commit,[string]$DeployScript,[string]$HandoffScript,[string]$DeploymentSafetyScript,[switch]$OwnerAssistedStop,[switch]$AdaptiveTwoTrial,[switch]$AdaptiveThreeTrial,[switch]$SameCapThreeRelease)
$ErrorActionPreference='Stop'
if($SameCapThreeRelease){if($AdaptiveTwoTrial -or $AdaptiveThreeTrial -or $OwnerAssistedStop){throw 'same_cap_stop_mode_invalid'};$AdaptiveTwoTrial=$true}
if($AdaptiveThreeTrial){if($AdaptiveTwoTrial -or $OwnerAssistedStop){throw 'dual_three_stop_mode_invalid'};$AdaptiveTwoTrial=$true}
$priorCap=if($SameCapThreeRelease){3}elseif($AdaptiveThreeTrial){2}else{1}
$priorEnabled=[bool]($SameCapThreeRelease -or $AdaptiveThreeTrial)
# The legacy adaptive flag is also used for protocol/identity/rollback. It
# does not imply capacity activation in a same-capacity source installation.
if($SameCapThreeRelease){
  if(-not $DeploymentSafetyScript -or -not (Test-Path -LiteralPath $DeploymentSafetyScript -PathType Leaf)){throw 'remotion_deployment_policy_unavailable'}
  . $DeploymentSafetyScript
}
$floorCpu=if($AdaptiveThreeTrial){6}else{4}
$floorRam=if($AdaptiveThreeTrial){10GB}else{8GB}
$floorDisk=if($AdaptiveThreeTrial){35GB}else{30GB}
$priorVersion=if($AdaptiveTwoTrial){'2026-12-09-4403-concurrent-memory-v1'}else{'2026-12-06-4090-interrupted-recovery-v1'}
$priorCommit=if($SameCapThreeRelease){'48b8bd76e8410c8e1cc1fe490e811c8e17cb4020'}elseif($AdaptiveThreeTrial){'92089794a6a2d6d9dfdf43a984c3e991e185ed59'}elseif($AdaptiveTwoTrial){'107ad3bae4af918f1269f2888d2233cb25f1da63'}else{'747fbfdec8b68a195004b82d6e59f251a88213c2'}
$expectedCap=if($SameCapThreeRelease -or $AdaptiveThreeTrial){3}elseif($AdaptiveTwoTrial){2}else{1}
$handoffArgs=@();if($AdaptiveTwoTrial){$handoffArgs=@('--current-release')};if($SameCapThreeRelease){$handoffArgs+='--durable-same-capacity'}
$base='D:\Content Creation\ChicagoShining Pipeline'
$root=Join-Path $base 'Services\pipeline-runner\service'
$rendererRoot=Join-Path $base 'Services\Remotion_Renderer'
$line=@(Get-Content -LiteralPath (Join-Path $root '.env')|Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
if($line.Count -ne 1){throw 'runner_secret_unavailable'}
$secret=([string]($line[0] -split '=',2)[1]).Trim().Trim('"').Trim([char]39)
if($secret.Length -lt 24){throw 'runner_secret_invalid'}
$headers=@{'X-Pipeline-Secret'=$secret}
$credentialPath=Join-Path $root '.env.remotion-housekeeping'
$item=Get-Item -LiteralPath $credentialPath
if($item.PSIsContainer -or $item.Length -gt 4096 -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'housekeeping_config_identity_invalid'}
$cred=Get-Content -LiteralPath $credentialPath -Raw|ConvertFrom-Json
if($cred.version -ne 1 -or $cred.admission -cnotmatch '\A[a-f0-9]{64}\z' -or $cred.cleanup -cnotmatch '\A[a-f0-9]{64}\z' -or $cred.admission -ceq $cred.cleanup){throw 'housekeeping_config_invalid'}
$rendererHeaders=@{Authorization=('Bearer '+$cred.admission)}
# Dedicated server-supervised maintenance only; never fall back to a generic
# shell timer. Identifiers never appear in output or command arguments.
$owner=$env:SMV2_PROTECTED_OWNER
$rendererOwner=$env:SMV2_PROTECTED_RENDERER_OWNER
$phaseFile=$env:SMV2_PROTECTED_PHASE_FILE
$deadline=$env:SMV2_PROTECTED_DEADLINE_MS
if($env:SMV2_PROTECTED_MAINTENANCE_JOB -cnotmatch '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' -or
   $owner -cnotmatch '^[a-f0-9]{32}$' -or $rendererOwner -cnotmatch '^[a-f0-9]{32}$' -or
   $deadline -cnotmatch '^[0-9]{13}$' -or -not (Test-Path -LiteralPath $phaseFile -PathType Leaf) -or
   (Get-Content -LiteralPath $phaseFile -Raw).Trim() -cne 'preflight'){throw 'protected_maintenance_context_required'}
function Assert-MaintenanceBudget([int]$Seconds){
  if(([long]$deadline-[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()) -lt ($Seconds*1000)){throw 'protected_maintenance_budget_exhausted'}
}
function Set-MaintenancePhase([string]$Phase){
  $lines=@(Get-Content -LiteralPath $phaseFile)
  if($Phase -cne 'verified' -or $lines.Count -ne 2 -or $lines[0] -cne 'preflight' -or $lines[1] -cne 'installing'){throw 'protected_maintenance_phase_invalid'}
  Add-Content -LiteralPath $phaseFile -Value $Phase -Encoding ASCII
}
$runner='http://127.0.0.1:3350'
$local='http://127.0.0.1:3333'
$entered=$false
$rendererEntered=$false
$priorOwnerEnv=[Environment]::GetEnvironmentVariable('REMOTION_BOOTSTRAP_ADMISSION_OWNER','Process')
function Assert-ReleaseReadiness([bool]$Fenced){
  $h=Invoke-RestMethod -Uri "$local/health" -TimeoutSec 10
  $m=Invoke-RestMethod -Uri "$local/internal/render-capacity" -Headers $rendererHeaders -TimeoutSec 10
  if($h.ok -ne $true -or $h.version -cne $priorVersion -or $h.remotionMaxConcurrent -ne $priorCap -or $h.remotionExecutionCapacity.configured -ne $priorCap -or $h.remotionExecutionCapacity.enabled -ne $priorEnabled -or $h.admissionFence.admissionClosed -ne $Fenced -or $h.admissionFence.activeAcceptedOperations -ne 0 -or $h.remotionActiveRenders -ne 0 -or $h.remotionInFlightJobs -ne 0 -or $h.remotionPreparingJobs -ne 0 -or $h.remotionQueuedRenders -ne 0){throw 'dual_prior_idle_unverified'}
  if($SameCapThreeRelease){
    $media=@(Get-CimInstance Win32_Process -Filter "Name='ffmpeg.exe' OR Name='ffprobe.exe'" -ErrorAction Stop)
    $receipt=Assert-RemotionSameCapacityInstallHeadroom -Capacity $m -MediaProcessCount $media.Count
    $receipt|Add-Member -NotePropertyName fenced -NotePropertyValue $Fenced
    Write-Output ('REMOTION2846_DEPLOYMENT_HEADROOM='+($receipt|ConvertTo-Json -Compress))
    return
  }
  # Capacity-increasing releases retain their original admission floors.
  if($m.ok -ne $true -or $null -eq $m.sample -or $null -eq $m.sample.sampledAtUtc -or $null -eq $m.sample.cpuBusy -or $null -eq $m.sample.freeMemory -or $null -eq $m.sample.freeDisk -or $m.memory.cooldownActive -ne $false){throw 'dual_telemetry_unavailable'}
  $stamp=[DateTimeOffset]$m.sample.sampledAtUtc
  $age=([DateTimeOffset]::UtcNow-$stamp.ToUniversalTime()).TotalSeconds
  $media=@(Get-CimInstance Win32_Process -Filter "Name='ffmpeg.exe' OR Name='ffprobe.exe'")
  if($age -lt 0 -or $age -gt 15 -or $m.sample.cpuBusy -lt 0 -or $m.sample.cpuBusy -ge 0.8 -or $m.sample.logicalCpu -lt $floorCpu -or $m.sample.freeMemory -lt $floorRam -or $m.sample.freeDisk -lt $floorDisk -or $media.Count -ne 0){throw 'dual_resource_floor_unverified'}
  Write-Output ('REMOTION2846_DUAL_PREFLIGHT='+(@{fenced=$Fenced;free_memory_bytes=$m.sample.freeMemory;free_disk_bytes=$m.sample.freeDisk;cpu_busy=$m.sample.cpuBusy;logical_cpu=$m.sample.logicalCpu;sample_age_s=$age}|ConvertTo-Json -Compress))
}
function RendererGate($action){
  Invoke-RestMethod -Method POST -Uri "$local/admin/admission-fence" -Headers $rendererHeaders -ContentType 'application/json' -Body (@{action=$action;owner=$rendererOwner}|ConvertTo-Json -Compress) -TimeoutSec 15
}
try{
  $before=Invoke-RestMethod -Uri "$local/health" -TimeoutSec 15
  $manifest=Get-Content -LiteralPath (Join-Path $rendererRoot '.smv2-deployment.json') -Raw|ConvertFrom-Json
  if($before.ok -ne $true -or $before.version -ne $priorVersion -or $manifest.deployed_commit -ne $priorCommit -or $before.cleanup.privateRenderTempV1 -ne $true -or $before.cleanup.cleanupAuthorizationConfigured -ne $true -or $before.admissionFence.admissionClosed -ne $false){throw 'expected_prior_renderer_unverified'}
  if($SameCapThreeRelease){
    # Freeze new admissions under the supervisor's existing owner. Waiting
    # producers stay persisted in SQLite. Only existing owners may finish.
    Assert-MaintenanceBudget 720
    $initial=Invoke-RestMethod -Uri "$runner/admin/workload" -Headers $headers -TimeoutSec 15
    Assert-SameCapRunnerHealth $initial $false
    $g=Invoke-RestMethod -Method POST -Uri "$runner/admin/workload/smv1-maintenance" -Headers $headers -ContentType 'application/json' -Body (@{action='begin';token=$owner}|ConvertTo-Json -Compress) -TimeoutSec 15
    if($g.ok -ne $true){throw 'runner_gate_not_acknowledged'}
    $entered=$true
    Wait-SameCapRunnerIdle -ReadSnapshot {
      Invoke-RestMethod -Uri "$runner/admin/workload" -Headers $headers -TimeoutSec 15
    }
    Assert-ReleaseReadiness $false
  }elseif($AdaptiveTwoTrial){
    # A healthy Runner can briefly have ordinary work between observation and
    # cutover. Wait for its natural idle interval; never pause, cancel, unlock,
    # or accept missing telemetry, circuit faults or another owner's maintenance.
    $idleClock=[Diagnostics.Stopwatch]::StartNew()
    $idleSamples=0
    do{
      $wh=Invoke-RestMethod -Uri "$runner/admin/workload" -Headers $headers -TimeoutSec 15
      if($wh.ok -ne $true -or $wh.enabled -ne $true -or $wh.database_circuit_phase -ne 'closed' -or $wh.admission_paused -ne $false -or $wh.smv1_maintenance_active -ne $false){throw 'dual_governor_not_healthy'}
      foreach($n in @($wh.active_jobs,$wh.queued_jobs,$wh.active_worker_heavy)){
        if(($n -isnot [int] -and $n -isnot [long]) -or $n -lt 0){throw 'dual_governor_counter_unverified'}
      }
      Write-Output ('REMOTION2846_DUAL_GOVERNOR='+(@{active_jobs=$wh.active_jobs;queued_jobs=$wh.queued_jobs;active_worker_heavy=$wh.active_worker_heavy}|ConvertTo-Json -Compress))
      if($wh.active_jobs -eq 0 -and $wh.queued_jobs -eq 0 -and $wh.active_worker_heavy -eq 0){$idleSamples++}else{$idleSamples=0}
      if($idleSamples -ge 3){break}
      Start-Sleep -Seconds 3
    }while($idleClock.Elapsed.TotalSeconds -lt 90)
    if($idleSamples -lt 3){throw 'dual_governor_busy'}
    Assert-ReleaseReadiness $false
  }
  # Session 0 boot services may not be manageable by the interactive Ops account.
  # Fail before starting the Runner drain or preparing another archive.
  $listenerIds=@(Get-NetTCPConnection -LocalPort 3333 -State Listen -ErrorAction Stop|Select-Object -ExpandProperty OwningProcess -Unique)
  if($listenerIds.Count -ne 1){throw 'remotion_listener_identity_unverified'}
  $listener=Get-CimInstance Win32_Process -Filter "ProcessId=$($listenerIds[0])" -ErrorAction Stop
  if($OwnerAssistedStop){
    $principal=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
    if($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'owner_assisted_ops_must_remain_limited'}
    if(-not $listener -or $listener.Name -ne 'node.exe' -or $listener.SessionId -ne 0 -or -not $listener.CreationDate){throw 'owner_assisted_listener_unverified'}
    Write-Output 'REMOTION2846_OWNER_STOP_PREFLIGHT_PASS'
  }else{
    if(-not $listener -or -not $listener.ExecutablePath -or -not $listener.CommandLine -or -not $listener.CreationDate){
      Write-Output 'REMOTION2846_STOP_PREFLIGHT_BLOCKED=listener_metadata_access_denied'
      throw 'remotion_listener_metadata_inaccessible'
    }
    $listenerOwner=Invoke-CimMethod -InputObject $listener -MethodName GetOwner -ErrorAction Stop
    if($null -eq $listenerOwner -or $listenerOwner.ReturnValue -ne 0){
      Write-Output 'REMOTION2846_STOP_PREFLIGHT_BLOCKED=listener_owner_unverified'
      throw 'remotion_listener_owner_unverified'
    }
    if($listener.Name -ne 'node.exe' -or $listener.ExecutablePath -ne (Get-Command node.exe -ErrorAction Stop).Source -or
       ([string]$listener.CommandLine -notmatch '(?i)(^|[\\/\s"])render-server\.js([\s"]|$)')){
      Write-Output 'REMOTION2846_STOP_PREFLIGHT_BLOCKED=listener_runtime_unverified'
      throw 'remotion_listener_runtime_unverified'
    }
    if($AdaptiveTwoTrial -and ($listener.SessionId -ne [System.Diagnostics.Process]::GetCurrentProcess().SessionId -or ($listenerOwner.Domain+'\'+$listenerOwner.User) -ine [Security.Principal.WindowsIdentity]::GetCurrent().Name)){throw 'dual_same_session_owner_unverified'}
    Write-Output 'REMOTION2846_STOP_PREFLIGHT_PASS'
  }
  Assert-MaintenanceBudget 600
  if(-not $entered){
    $g=Invoke-RestMethod -Method POST -Uri "$runner/admin/workload/smv1-maintenance" -Headers $headers -ContentType 'application/json' -Body (@{action='begin';token=$owner}|ConvertTo-Json -Compress) -TimeoutSec 15
    if($g.ok -ne $true){throw 'runner_gate_not_acknowledged'}
    $entered=$true
  }
  $rg=RendererGate 'begin'
  if($rg.ok -ne $true -or $rg.admissionClosed -ne $true){throw 'renderer_gate_not_acknowledged'}
  $rendererEntered=$true
  $stable=0
  $clock=[Diagnostics.Stopwatch]::StartNew()
  do{
    $w=Invoke-RestMethod -Uri "$runner/admin/workload" -Headers $headers -TimeoutSec 15
    $h=Invoke-RestMethod -Uri "$local/health" -TimeoutSec 15
    if($w.ok -ne $true -or $w.enabled -ne $true -or $w.smv1_maintenance_active -ne $true -or $h.ok -ne $true -or $h.version -ne $priorVersion -or $h.admissionFence.version -ne 1){throw 'drain_unverified'}
    if($h.admissionFence.admissionClosed -ne $true){throw 'unexpected_admission_state'}
    $rendererCounts=@($h.remotionActiveRenders,$h.remotionInFlightJobs,$h.remotionPreparingJobs,$h.remotionQueuedRenders,$h.admissionFence.activeAcceptedOperations)
    if($SameCapThreeRelease){
      $runnerCounts=Get-RemotionProtectedRunnerDrainCounts $w
      $counts=@($runnerCounts.Values)+$rendererCounts
      Write-Output ('REMOTION2846_DRAIN_COUNTS='+($runnerCounts|ConvertTo-Json -Compress))
    }else{
      $counts=@($w.active_jobs,$w.active_resource_slots.worker_heavy,$w.active_resource_slots.smv1_drain,$w.active_resource_slots.photo_group,$w.active_resource_slots.transfer,$w.active_resource_slots.ratio)+$rendererCounts
    }
    foreach($n in $counts){if(($n -isnot [int] -and $n -isnot [long]) -or $n -lt 0){throw 'drain_counter_unverified'}}
    if(@($counts|Where-Object{$_ -ne 0}).Count -eq 0){$stable++}else{$stable=0}
    if($stable -ge 3){break}
    Start-Sleep -Seconds 3
  }while($clock.Elapsed.TotalSeconds -lt 120)
  if($stable -lt 3){throw 'active_jobs_not_drained'}
  if($null -eq $h.remotionJobs){throw 'consumer_job_map_unverified'}
  & python $HandoffScript prepare --renderer $rendererRoot --runner $root @handoffArgs
  if($LASTEXITCODE -ne 0){throw 'durable_terminal_handoff_prepare_failed'}
  if($AdaptiveTwoTrial){Assert-ReleaseReadiness $true}
  Write-Output 'REMOTION2846_DRAIN_PASS=runner_and_renderer_idle_terminal_handoff_verified'
  # Preserve a separate cleanup reserve. The installer rechecks the existing
  # local fence before stopping; this is an execution deadline, not an admission floor.
  Assert-MaintenanceBudget 420
  # The new process starts with its local admission closed, before listen().
  [Environment]::SetEnvironmentVariable('REMOTION_BOOTSTRAP_ADMISSION_OWNER',$rendererOwner,'Process')
  & $DeployScript -Service remotion-renderer -Commit $Commit -Yes -RemotionControlledBootstrap -RemotionTerminalHandoffScript $HandoffScript -RemotionDeploymentSafetyScript $DeploymentSafetyScript -RemotionOwnerAssistedStop:$OwnerAssistedStop -RemotionAdaptiveTwoTrial:($AdaptiveTwoTrial -and -not $AdaptiveThreeTrial -and -not $SameCapThreeRelease) -RemotionAdaptiveThreeTrial:$AdaptiveThreeTrial -RemotionSameCapThreeRelease:$SameCapThreeRelease
  if($LASTEXITCODE -and $LASTEXITCODE -ne 0){throw 'deploy_script_failed'}
  $h=Invoke-RestMethod -Uri "$local/health" -TimeoutSec 15
  $p=Invoke-RestMethod -Uri 'https://render.chicagoshining.com/health' -TimeoutSec 15
  foreach($x in @($h,$p)){
    if($x.ok -ne $true -or $x.version -ne '2026-12-09-4403-concurrent-memory-v1' -or $x.selectedPhotoAdmissionV1 -ne $true -or $x.selectedPhotoTerminalJournalV1 -ne $true -or $x.selectedPhotoTerminalProofV1 -ne $true -or $x.selectedPhotoInterruptedRecoveryV1 -ne $true -or $x.cleanup.artifactLifecycleV1 -ne $true -or $x.cleanup.privateRenderTempV1 -ne $true -or $x.cleanup.privateRenderTempEnabled -ne $true -or $x.cleanup.cleanupAuthorizationConfigured -ne $true -or $x.admissionFence.version -ne 1 -or $x.admissionFence.admissionClosed -ne $true -or $x.admissionFence.activeAcceptedOperations -ne 0){throw 'new_runtime_unverified'}
  }
  $rendererEntered=$true
  foreach($x in @($h,$p)){
    if($x.remotionMaxConcurrent -ne $expectedCap -or $x.remotionExecutionCapacity.configured -ne $expectedCap -or $x.remotionExecutionCapacity.enabled -ne [bool]$AdaptiveTwoTrial -or $null -eq $x.remotionMemoryIncident){throw 'inactive_4403_capacity_unverified'}
  }
  & python $HandoffScript readback --renderer $rendererRoot --runner $root @handoffArgs
  if($LASTEXITCODE -ne 0){throw 'independent_terminal_handoff_readback_failed'}
  $manifest=Get-Content -LiteralPath (Join-Path $rendererRoot '.smv2-deployment.json') -Raw|ConvertFrom-Json
  if($manifest.deployed_commit -ne $Commit){throw 'exact_deploy_commit_unverified'}
  Set-MaintenancePhase 'verified'
  Write-Output ('REMOTION2846_DEPLOY_PASS='+(@{commit=$Commit;local=$true;public=$true;artifact_lifecycle=$true;admission_fence=$true;selected_photo_admission=$true;terminal_journal=$true;terminal_proof=$true;interrupted_recovery=$true;private_temp_enabled=$true;cleanup_auth=$true;historical_deleted=0}|ConvertTo-Json -Compress))
}catch{
  # Log only an allowlisted error identifier, never exception text or credentials.
  $reason=[string]$_.Exception.Message
  if($reason -match '\A(?:dual_[a-z_]+|remotion_deployment_[a-z_]+|expected_prior_renderer_unverified|remotion_listener_[a-z_]+|drain_[a-z_]+|active_jobs_not_drained|durable_terminal_handoff_prepare_failed|new_runtime_unverified|inactive_4403_capacity_unverified|exact_deploy_commit_unverified|runner_gate_not_acknowledged|renderer_gate_not_acknowledged|independent_terminal_handoff_readback_failed|new_renderer_gate_release_unverified|runner_final_drain_(?:unverified|counters_invalid|busy)|protected_maintenance_(?:budget_exhausted|phase_invalid|live_fence_unverified))\z'){
    Write-Output ('REMOTION2846_LOCAL_ERROR='+$reason)
  }else{Write-Output 'REMOTION2846_LOCAL_ERROR=unclassified_local_exception'}
  throw
}finally{
  # Cleanup is owned and independently verified by the dedicated supervisor,
  # including when this process is killed. Never clear another owner's gates.
  [Environment]::SetEnvironmentVariable('REMOTION_BOOTSTRAP_ADMISSION_OWNER',$priorOwnerEnv,'Process')
}
