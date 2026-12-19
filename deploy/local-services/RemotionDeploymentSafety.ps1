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
