# Same-capacity source installation safety, NOT render admission or capacity activation.
# All callers must independently prove the exact release, idle/drained workloads,
# owned admission fences, terminal inventory, and rollback before stopping.
# Leave the renderer's runtime memory cooldown and adaptive admission unchanged.
function Assert-RemotionSameCapacityInstallHeadroom {
    param(
        [Parameter(Mandatory=$true)]$Capacity,
        [Parameter(Mandatory=$true)][int]$MediaProcessCount,
        [DateTimeOffset]$NowUtc=[DateTimeOffset]::UtcNow
    )
    if($null -eq $Capacity -or $Capacity.ok -isnot [bool] -or -not $Capacity.ok -or $null -eq $Capacity.sample){
        throw 'remotion_deployment_telemetry_unverified'
    }
    $sample=$Capacity.sample
    # Reject missing, nonnumeric, nonfinite or invalid telemetry. Never coerce a
    # string, boolean or missing reading into a successful measurement.
    foreach($key in @('cpuBusy','logicalCpu','freeMemory','freeDisk')){
        $n=$sample.$key
        if(($n -isnot [int] -and $n -isnot [long] -and $n -isnot [double] -and $n -isnot [decimal]) -or
            [double]::IsNaN([double]$n) -or [double]::IsInfinity([double]$n) -or $n -lt 0){
            throw 'remotion_deployment_telemetry_unverified'
        }
        if($key -ne 'cpuBusy' -and [math]::Truncate([double]$n) -ne [double]$n){throw 'remotion_deployment_telemetry_unverified'}
    }
    if($null -eq $sample.sampledAtUtc){throw 'remotion_deployment_telemetry_unverified'}
    try{$stamp=[DateTimeOffset]$sample.sampledAtUtc}catch{throw 'remotion_deployment_telemetry_unverified'}
    $age=($NowUtc.ToUniversalTime()-$stamp.ToUniversalTime()).TotalSeconds
    if($age -lt 0 -or $age -gt 15 -or $sample.cpuBusy -gt 1 -or $MediaProcessCount -lt 0){throw 'remotion_deployment_telemetry_unverified'}
    # Installation/idle bundle and recovery reserve only; no render slots are
    # admitted by this check. Retain the existing 35-GiB backup/disk reserve and
    # <80% CPU load ceiling. The 4-GiB cold-start reserve is independent of
    # the 8/10-GiB capacity-activation floors, which remain unchanged.
    if($sample.logicalCpu -lt 2 -or $sample.cpuBusy -ge 0.8 -or $sample.freeMemory -lt 4GB -or $sample.freeDisk -lt 35GB -or $MediaProcessCount -ne 0){
        throw 'remotion_deployment_resource_floor_unverified'
    }
    return [pscustomobject]@{
        policy='same_capacity_install_v1';sample_age_s=$age;cpu_busy=$sample.cpuBusy;logical_cpu=$sample.logicalCpu
        free_memory_bytes=$sample.freeMemory;free_disk_bytes=$sample.freeDisk;media_process_count=$MediaProcessCount
        minimum_install_memory_bytes=4GB;minimum_install_disk_bytes=35GB
    }
}

# The same-capacity wrapper and final installer must inspect the identical
# complete Runner lease contract. These are local count-only diagnostics;
# never relax the runtime admission policy or expose raw diagnostic payloads.
function Get-RemotionProtectedRunnerDrainCounts {
    param($Snapshot)
    if($null -eq $Snapshot -or $Snapshot.ok -isnot [bool] -or -not $Snapshot.ok -or
       $Snapshot.enabled -isnot [bool] -or -not $Snapshot.enabled -or
       $Snapshot.smv1_maintenance_active -isnot [bool] -or -not $Snapshot.smv1_maintenance_active){
        throw 'runner_final_drain_unverified'
    }
    $scopes=@('worker_heavy','smv1_drain','photo_group','transfer','ratio','supabase_read','supabase_write','library_image_upload','library_image_classify','exact_preparation','external_r3')
    $slots=$Snapshot.active_resource_slots
    if($null -eq $slots){throw 'runner_final_drain_counters_invalid'}
    $counts=[ordered]@{active_jobs=$Snapshot.active_jobs}
    foreach($scope in $scopes){
        $property=@($slots.PSObject.Properties|Where-Object {$_.Name -ceq $scope})
        if($property.Count -ne 1){throw 'runner_final_drain_counters_invalid'}
        $counts[$scope]=$property[0].Value
    }
    $additional=0
    foreach($property in $slots.PSObject.Properties){
        if($property.Name -eq 'active_jobs'){throw 'runner_final_drain_counters_invalid'}
        if($scopes -ccontains $property.Name){continue}
        $n=$property.Value
        if(($n -isnot [int] -and $n -isnot [long]) -or $n -lt 0){throw 'runner_final_drain_counters_invalid'}
        if($n -ne 0){$additional++}
    }
    $counts['additional_nonzero_scopes']=$additional
    foreach($n in $counts.Values){
        if(($n -isnot [int] -and $n -isnot [long]) -or $n -lt 0){throw 'runner_final_drain_counters_invalid'}
    }
    return $counts
}

# The durable handoff can take several minutes; a transient auxiliary lease
# after that must be waited out under the existing maintenance gate. On the
# normal idle path this reads a single local workload snapshot; at most five
# reads, never a Supabase query, never cancellation or admission bypass.
function Wait-RemotionProtectedFinalDrain {
    param([Parameter(Mandatory=$true)][scriptblock]$ReadSnapshot)
    for($attempt=1;$attempt -le 5;$attempt++){
        $counts=Get-RemotionProtectedRunnerDrainCounts (& $ReadSnapshot)
        Write-Output ('REMOTION2846_FINAL_DRAIN_COUNTS='+($counts|ConvertTo-Json -Compress))
        if(@($counts.Values|Where-Object {$_ -ne 0}).Count -eq 0){return}
        if($attempt -lt 5){Start-Sleep -Seconds 3}
    }
    throw 'runner_final_drain_busy'
}

# Validate the same-cap source installation before and during the owned
# admission drain. No queued job can start while maintenance is active.
function Assert-SameCapRunnerHealth($Snapshot,[bool]$Fenced){
    foreach($name in @('ok','enabled','admission_paused','smv1_maintenance_active')){
        if($Snapshot.$name -isnot [bool]){throw 'dual_governor_not_healthy'}
    }
    if(-not $Snapshot.ok -or -not $Snapshot.enabled -or $Snapshot.admission_paused -or
        $Snapshot.database_circuit_phase -cne 'closed' -or $Snapshot.smv1_maintenance_active -ne $Fenced){
        throw 'dual_governor_not_healthy'
    }
    foreach($name in @('active_jobs','queued_jobs','active_worker_heavy')){
        $n=$Snapshot.$name
        if(($n -isnot [int] -and $n -isnot [long]) -or $n -lt 0){throw 'dual_governor_counter_unverified'}
    }
}

function Wait-SameCapRunnerIdle {
    param([Parameter(Mandatory=$true)][scriptblock]$ReadSnapshot)
    $stable=0
    $timer=[Diagnostics.Stopwatch]::StartNew()
    do {
        $snapshot=& $ReadSnapshot
        Assert-SameCapRunnerHealth $snapshot $true
        $counts=Get-RemotionProtectedRunnerDrainCounts $snapshot
        Write-Output ('REMOTION2846_FENCED_GOVERNOR='+(@{active_jobs=$snapshot.active_jobs;queued_jobs=$snapshot.queued_jobs;active_worker_heavy=$snapshot.active_worker_heavy}|ConvertTo-Json -Compress))
        if($snapshot.active_worker_heavy -eq 0 -and @($counts.Values|Where-Object {$_ -ne 0}).Count -eq 0){
            $stable++
        }else{$stable=0}
        if($stable -ge 3){return}
        Start-Sleep -Seconds 3
    }while($timer.Elapsed.TotalSeconds -lt 90)
    throw 'dual_governor_busy'
}
