$ErrorActionPreference='Stop'
$phase='identity'
trap {Write-Output ('triple4403_preflight_error='+$phase);exit 1}
$root='D:\Content Creation\ChicagoShining Pipeline\Services\Remotion_Renderer'
$runner='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service'
$manifest=Get-Content -LiteralPath (Join-Path $root '.smv2-deployment.json') -Raw|ConvertFrom-Json
if($manifest.deployed_commit -cne '92089794a6a2d6d9dfdf43a984c3e991e185ed59'){throw 'renderer_release_changed'}
$ids=@(Get-NetTCPConnection -LocalPort 3333 -State Listen -ErrorAction Stop|Select-Object -ExpandProperty OwningProcess -Unique)
if($ids.Count -ne 1){throw 'listener_count'}
$proc=Get-CimInstance Win32_Process -Filter "ProcessId=$($ids[0])"
if(-not $proc -or $proc.Name -ine 'node.exe' -or -not $proc.CreationDate){throw 'listener_identity'}
$metadata=($null -ne $proc.ExecutablePath -and $null -ne $proc.CommandLine -and [string]$proc.ExecutablePath -ne '' -and [string]$proc.CommandLine -ne '')
$ownerRead=$false;$sameOwner=$false;$exactCommand=$false
if($metadata){
  try{
    $owner=Invoke-CimMethod -InputObject $proc -MethodName GetOwner -ErrorAction Stop
    $ownerRead=($owner.ReturnValue -eq 0)
    $sameOwner=($ownerRead -and ($owner.Domain+'\'+$owner.User) -ieq [Security.Principal.WindowsIdentity]::GetCurrent().Name)
    $node=(Get-Command node.exe -ErrorAction Stop).Source
    $exactCommand=($proc.ExecutablePath -ieq $node -and [string]$proc.CommandLine -imatch ('\A[ \t]*"'+[regex]::Escape($node)+'"[ \t]+render-server\.js[ \t]*\z'))
  }catch{}
}
$phase='authorization'
$cred=Get-Content -LiteralPath (Join-Path $runner '.env.remotion-housekeeping') -Raw|ConvertFrom-Json
if($cred.version -ne 1 -or $cred.admission -cnotmatch '\A[a-f0-9]{64}\z'){throw 'capacity_auth_unavailable'}
$key=@(Get-Content -LiteralPath (Join-Path $runner '.env')|Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
if($key.Count -ne 1){throw 'runner_auth_unavailable'}
$secret=([string]($key[0] -split '=',2)[1]).Trim().Trim('"').Trim([char]39)
if($secret.Length -lt 24){throw 'runner_auth_unavailable'}
$phase='governor'
$w=Invoke-RestMethod -Uri 'http://127.0.0.1:3350/admin/workload' -Headers @{'X-Pipeline-Secret'=$secret} -TimeoutSec 10
$r=Invoke-RestMethod -Uri 'http://127.0.0.1:3350/health' -TimeoutSec 10
$runnerIdle=($r.ok -eq $true -and $r.studio_write_source -ceq 'supabase' -and $r.supabase_pipeline_writes -eq $true -and $r.workload_governor_enabled -eq $true -and $r.recovery_read_only -eq $false -and $w.ok -eq $true -and $w.enabled -eq $true -and $w.database_circuit_phase -ceq 'closed' -and $w.admission_paused -eq $false -and $w.smv1_maintenance_active -eq $false -and $w.active_jobs -eq 0 -and $w.queued_jobs -eq 0 -and $w.active_worker_heavy -eq 0)
$phase='capacity'
$samples=@()
for($i=0;$i -lt 3;$i++){
  $h=Invoke-RestMethod -Uri 'http://127.0.0.1:3333/health' -TimeoutSec 10
  $c=Invoke-RestMethod -Uri 'http://127.0.0.1:3333/internal/render-capacity' -Headers @{Authorization=('Bearer '+$cred.admission)} -TimeoutSec 10
  if($c.ok -ne $true -or $h.ok -ne $true -or $h.version -cne '2026-12-09-4403-concurrent-memory-v1' -or $h.remotionMaxConcurrent -ne 2 -or $h.remotionExecutionCapacity.configured -ne 2 -or $h.remotionExecutionCapacity.enabled -ne $true){throw 'active_cap_two_renderer_unverified'}
  $m=$c.sample
  if($null -eq $m -or $null -eq $m.sampledAtUtc){throw 'sample_unavailable'}
  $stamp=[DateTimeOffset]$m.sampledAtUtc
  $age=([DateTimeOffset]::UtcNow-$stamp.ToUniversalTime()).TotalSeconds
  $media=@(Get-CimInstance Win32_Process -Filter "Name='ffmpeg.exe' OR Name='ffprobe.exe'")
  $idle=($h.admissionFence.admissionClosed -eq $false -and $h.admissionFence.activeAcceptedOperations -eq 0 -and $h.remotionActiveRenders -eq 0 -and $h.remotionInFlightJobs -eq 0 -and $h.remotionPreparingJobs -eq 0 -and $h.remotionQueuedRenders -eq 0 -and $media.Count -eq 0)
  $fresh=($age -ge 0 -and $age -le 15 -and $null -ne $m.cpuBusy -and $null -ne $m.freeMemory -and $null -ne $m.freeDisk -and $c.memory.cooldownActive -eq $false)
  $dualFloor=($fresh -and $idle -and $m.logicalCpu -ge 6 -and $m.cpuBusy -lt 0.8 -and $m.freeMemory -ge 10GB -and $m.freeDisk -ge 35GB)
  $samples+=@{sample_age_s=[math]::Round($age,2);free_memory_bytes=[int64]$m.freeMemory;free_disk_bytes=[int64]$m.freeDisk;cpu_busy=$m.cpuBusy;logical_cpu=$m.logicalCpu;idle=$idle;fresh=$fresh;three_floor=$dualFloor}
  if($i -lt 2){Start-Sleep -Seconds 5}
}
$after=@(Get-NetTCPConnection -LocalPort 3333 -State Listen -ErrorAction Stop|Select-Object -ExpandProperty OwningProcess -Unique)
if($after.Count -ne 1 -or $after[0] -ne $ids[0]){throw 'listener_changed'}
$summary=@{schema='studio.4403.dual-preflight.1';read_only=$true;render_submissions=0;activation_authorized=$false;renderer_commit=$manifest.deployed_commit;cap=2;listener_session=[int]$proc.SessionId;metadata_accessible=$metadata;owner_readable=$ownerRead;same_ops_owner=$sameOwner;exact_command_verified=$exactCommand;runner_idle=$runnerIdle;runner_trial_readback=($r.studio_concurrent_render_trial -eq $true);all_samples_three_floor=(@($samples|Where-Object{-not $_.three_floor}).Count -eq 0);samples=$samples}
Write-Output ('triple4403_preflight='+($summary|ConvertTo-Json -Depth 6 -Compress))
