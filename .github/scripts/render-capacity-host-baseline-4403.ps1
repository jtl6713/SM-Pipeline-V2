$ErrorActionPreference='Stop'
$phase='host_read'
trap { Write-Output ('render4403_failure_phase='+$phase); exit 1 }
$os=Get-CimInstance Win32_OperatingSystem
$disks=@(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object {
  [ordered]@{volume=[string]$_.DeviceID;total_bytes=[int64]$_.Size;free_bytes=[int64]$_.FreeSpace}
})
$samples=@()
for($i=0;$i -lt 3;$i++){
  $phase='sample'
  $cpu=@(Get-CimInstance Win32_Processor)
  $mem=Get-CimInstance Win32_OperatingSystem
  # Read-only commit/pagefile pressure and process-name aggregate; no command lines, IDs or paths.
  $perf=Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory
  $paging=@(Get-CimInstance Win32_PageFileUsage)
  $groups=@(Get-CimInstance Win32_Process | Group-Object Name | ForEach-Object {
    [ordered]@{name=[string]$_.Name; count=[int]$_.Count; working_set_bytes=[int64](($_.Group|Measure-Object WorkingSetSize -Sum).Sum)}
  } | Sort-Object { $_.working_set_bytes } -Descending | Select-Object -First 8)
  $rh=Invoke-RestMethod -Uri 'http://127.0.0.1:3333/health' -TimeoutSec 8
  if($rh.ok -ne $true){throw 'renderer_health_unverified'}
  # Whole-host process names only, never command lines, arguments, paths or
  # process identities. Counts are an observation, not proof of ownership.
  $media=@(Get-CimInstance Win32_Process -Filter "Name='ffmpeg.exe' OR Name='ffprobe.exe'")
  $ffmpeg=@($media|Where-Object {$_.Name -ieq 'ffmpeg.exe'})
  $ffprobe=@($media|Where-Object {$_.Name -ieq 'ffprobe.exe'})
  $samples+= [ordered]@{
    at_utc=[DateTime]::UtcNow.ToString('o')
    logical_cpu=[int]($cpu|Measure-Object NumberOfLogicalProcessors -Sum).Sum
    cpu_percent=[double]($cpu|Measure-Object LoadPercentage -Average).Average
    free_memory_bytes=[int64]$mem.FreePhysicalMemory*1024
    committed_bytes=[int64]$perf.CommittedBytes
    commit_limit_bytes=[int64]$perf.CommitLimit
    commit_headroom_bytes=[int64]$perf.CommitLimit-[int64]$perf.CommittedBytes
    pagefile_allocated_mib=[int64](($paging|Measure-Object AllocatedBaseSize -Sum).Sum)
    pagefile_used_mib=[int64](($paging|Measure-Object CurrentUsage -Sum).Sum)
    pagefile_peak_mib=[int64](($paging|Measure-Object PeakUsage -Sum).Sum)
    top_working_set_groups=$groups
    capacity_reason=[string]$rh.remotionExecutionCapacity.reason
    capacity_reserved=$rh.remotionExecutionCapacity.reserved
    capacity_available=$rh.remotionExecutionCapacity.available

    max_concurrent=[int]$rh.remotionMaxConcurrent
    active=[int]$rh.remotionActiveRenders
    in_flight=[int]$rh.remotionInFlightJobs
    preparing=[int]$rh.remotionPreparingJobs
    queued=[int]$rh.remotionQueuedRenders
    renderer_version=[string]$rh.version
    ffmpeg_processes=[int]$ffmpeg.Count
    ffprobe_processes=[int]$ffprobe.Count
    media_working_set_bytes=[int64](($media|Measure-Object WorkingSetSize -Sum).Sum)
  }
  if($i -lt 2){Start-Sleep -Seconds 3}
}
# Only aggregate observable timestamps, not content, job IDs or credentials.
$phase='duration_observation'
$durations=@()
foreach($job in @($rh.remotionJobs)){
  if($job.status -ne 'completed' -or -not $job.createdAt -or -not $job.updatedAt){continue}
  try{
    $delta=([DateTimeOffset]::Parse($job.updatedAt)-[DateTimeOffset]::Parse($job.createdAt)).TotalSeconds
    if($delta -gt 0 -and $delta -lt 86400){$durations+=[math]::Round($delta,2)}
  }catch{}
}
# Exact runtime identity for controlled release; expose only known commit,
# version, boolean capability and aggregate counters, never env/credentials.
$rendererRoot='D:\Content Creation\ChicagoShining Pipeline\Services\Remotion_Renderer'
$manifestPath=Join-Path $rendererRoot '.smv2-deployment.json'
$phase='release_identity'
$manifest=Get-Content -LiteralPath $manifestPath -Raw|ConvertFrom-Json
if($manifest.deployed_commit -cnotmatch '^[a-f0-9]{40}$'){throw 'renderer_deploy_identity_unverified'}
$rendererRelease=[ordered]@{
 deployed_commit=[string]$manifest.deployed_commit
 version=[string]$rh.version
 admission_closed=($rh.admissionFence.admissionClosed -eq $true)
 active_accepted_operations=[int]$rh.admissionFence.activeAcceptedOperations
 terminal_map_count=@($rh.remotionJobs).Count
 nonterminal_map_count=@($rh.remotionJobs|Where-Object {$_.status -notin @('completed','failed')}).Count
 trial_enabled=($rh.remotionExecutionCapacity.enabled -eq $true)
 memory_incident_schema_present=($null -ne $rh.remotionMemoryIncident)
 private_temp_enabled=($rh.cleanup.privateRenderTempEnabled -eq $true)
}
$summary=[ordered]@{
  renderer_release=$rendererRelease
  schema='studio.render-capacity-baseline.1'
  total_memory_bytes=[int64]$os.TotalVisibleMemorySize*1024
  disks=$disks;samples=$samples
  observed_completed_count=$durations.Count
  observed_created_to_last_update_seconds=@($durations|Sort-Object|Select-Object -First 50)
  read_only=$true;render_submissions=0
}
Write-Output ('render4403_baseline='+($summary|ConvertTo-Json -Depth 6 -Compress))
