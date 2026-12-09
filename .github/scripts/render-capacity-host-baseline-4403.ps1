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
  $rh=Invoke-RestMethod -Uri 'http://127.0.0.1:3333/health' -TimeoutSec 8
  if($rh.ok -ne $true){throw 'renderer_health_unverified'}
  $samples+= [ordered]@{
    at_utc=[DateTime]::UtcNow.ToString('o')
    logical_cpu=[int]($cpu|Measure-Object NumberOfLogicalProcessors -Sum).Sum
    cpu_percent=[double]($cpu|Measure-Object LoadPercentage -Average).Average
    free_memory_bytes=[int64]$mem.FreePhysicalMemory*1024
    max_concurrent=[int]$rh.remotionMaxConcurrent
    active=[int]$rh.remotionActiveRenders
    in_flight=[int]$rh.remotionInFlightJobs
    preparing=[int]$rh.remotionPreparingJobs
    queued=[int]$rh.remotionQueuedRenders
    renderer_version=[string]$rh.version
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
$summary=[ordered]@{
  schema='studio.render-capacity-baseline.1'
  total_memory_bytes=[int64]$os.TotalVisibleMemorySize*1024
  disks=$disks;samples=$samples
  observed_completed_count=$durations.Count
  observed_created_to_last_update_seconds=@($durations|Sort-Object|Select-Object -First 50)
  read_only=$true;render_submissions=0
}
Write-Output ('render4403_baseline='+($summary|ConvertTo-Json -Depth 6 -Compress))
