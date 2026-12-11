$ErrorActionPreference='Stop'
$ph='identity'
trap {Write-Output ('triple4403_preflight_error='+$ph);exit 1}
$rt='D:\Content Creation\ChicagoShining Pipeline\Services\Remotion_Renderer'
$rr='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service'
$mf=Get-Content -LiteralPath (Join-Path $rt '.smv2-deployment.json') -Raw|ConvertFrom-Json
if($mf.deployed_commit -cne '92089794a6a2d6d9dfdf43a984c3e991e185ed59'){throw 'renderer_release_changed'}
$ids=@(Get-NetTCPConnection -LocalPort 3333 -State Listen -ErrorAction Stop|Select-Object -ExpandProperty OwningProcess -Unique)
if($ids.Count -ne 1){throw 'listener_count'}
$pr=Get-CimInstance Win32_Process -Filter "ProcessId=$($ids[0])"
if(-not $pr -or $pr.Name -ine 'node.exe' -or -not $pr.CreationDate){throw 'listener_identity'}
$md=($null -ne $pr.ExecutablePath -and $null -ne $pr.CommandLine -and [string]$pr.ExecutablePath -ne '' -and [string]$pr.CommandLine -ne '')
$or=$false;$so=$false;$ec=$false
if($md){
try{
$ow=Invoke-CimMethod -InputObject $pr -MethodName GetOwner -ErrorAction Stop
$or=($ow.ReturnValue -eq 0)
$so=($or -and ($ow.Domain+'\'+$ow.User) -ieq [Security.Principal.WindowsIdentity]::GetCurrent().Name)
$nd=(Get-Command node.exe -ErrorAction Stop).Source
$ec=($pr.ExecutablePath -ieq $nd -and [string]$pr.CommandLine -imatch ('\A[ \t]*"'+[regex]::Escape($nd)+'"[ \t]+render-server\.js[ \t]*\z'))
}catch{}
}
$ph='authorization'
$cr=Get-Content -LiteralPath (Join-Path $rr '.env.remotion-housekeeping') -Raw|ConvertFrom-Json
if($cr.version -ne 1 -or $cr.admission -cnotmatch '\A[a-f0-9]{64}\z'){throw 'capacity_auth_unavailable'}
$key=@(Get-Content -LiteralPath (Join-Path $rr '.env')|Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
if($key.Count -ne 1){throw 'runner_auth_unavailable'}
$sc=([string]($key[0] -split '=',2)[1]).Trim().Trim('"').Trim([char]39)
if($sc.Length -lt 24){throw 'runner_auth_unavailable'}
$ph='governor'
$w=Invoke-RestMethod -Uri 'http://127.0.0.1:3350/admin/workload' -Headers @{'X-Pipeline-Secret'=$sc} -TimeoutSec 10
$r=Invoke-RestMethod -Uri 'http://127.0.0.1:3350/health' -TimeoutSec 10
$ri=($r.ok -eq $true -and $r.studio_write_source -ceq 'supabase' -and $r.supabase_pipeline_writes -eq $true -and $r.workload_governor_enabled -eq $true -and $r.recovery_read_only -eq $false -and $w.ok -eq $true -and $w.enabled -eq $true -and $w.database_circuit_phase -ceq 'closed' -and $w.admission_paused -eq $false -and $w.smv1_maintenance_active -eq $false -and $w.active_jobs -eq 0 -and $w.queued_jobs -eq 0 -and $w.active_worker_heavy -eq 0)
$ph='capacity'
$ss=@()
for($i=0;$i -lt 3;$i++){
$h=Invoke-RestMethod -Uri 'http://127.0.0.1:3333/health' -TimeoutSec 10
$c=Invoke-RestMethod -Uri 'http://127.0.0.1:3333/internal/render-capacity' -Headers @{Authorization=('Bearer '+$cr.admission)} -TimeoutSec 10
if($c.ok -ne $true -or $h.ok -ne $true -or $h.version -cne '2026-12-09-4403-concurrent-memory-v1' -or $h.remotionMaxConcurrent -ne 2 -or $h.remotionExecutionCapacity.configured -ne 2 -or $h.remotionExecutionCapacity.enabled -ne $true){throw 'active_cap_two_renderer_unverified'}
$m=$c.sample
if($null -eq $m -or $null -eq $m.sampledAtUtc){throw 'sample_unavailable'}
$stamp=[DateTimeOffset]$m.sampledAtUtc
$ag=([DateTimeOffset]::UtcNow-$stamp.ToUniversalTime()).TotalSeconds
$media=@(Get-CimInstance Win32_Process -Filter "Name='ffmpeg.exe' OR Name='ffprobe.exe'")
$idle=($h.admissionFence.admissionClosed -eq $false -and $h.admissionFence.activeAcceptedOperations -eq 0 -and $h.remotionActiveRenders -eq 0 -and $h.remotionInFlightJobs -eq 0 -and $h.remotionPreparingJobs -eq 0 -and $h.remotionQueuedRenders -eq 0 -and $media.Count -eq 0)
$fr=($ag -ge 0 -and $ag -le 15 -and $null -ne $m.cpuBusy -and $null -ne $m.freeMemory -and $null -ne $m.freeDisk -and $c.memory.cooldownActive -eq $false)
$df=($fr -and $idle -and $m.logicalCpu -ge 6 -and $m.cpuBusy -lt 0.8 -and $m.freeMemory -ge 10GB -and $m.freeDisk -ge 35GB)
$ss+=@{sample_age_s=[math]::Round($ag,2);free_memory_bytes=[int64]$m.freeMemory;free_disk_bytes=[int64]$m.freeDisk;cpu_busy=$m.cpuBusy;logical_cpu=$m.logicalCpu;idle=$idle;fresh=$fr;three_floor=$df}
if($i -lt 2){Start-Sleep -Seconds 5}
}
$after=@(Get-NetTCPConnection -LocalPort 3333 -State Listen -ErrorAction Stop|Select-Object -ExpandProperty OwningProcess -Unique)
if($after.Count -ne 1 -or $after[0] -ne $ids[0]){throw 'listener_changed'}
$rc=@{commit='ca8ab4930003d1f439cc1a762ecc23aaf80644c3';manifest=$false;core_blobs=$false;identity=$false;health=$false;status_authorized=$false}
try{
$rm=Get-Content -LiteralPath (Join-Path $rr '.smv2-deployment.json') -Raw|ConvertFrom-Json
$rc.manifest=($rm.schema_version -eq 1 -and $rm.service -ceq 'pipeline-runner' -and $rm.deployed_commit -ceq $rc.commit -and $rm.runtime_path -ieq $rr)
$repo='D:\Content Creation\ChicagoShining Pipeline\Source Control\SM-Pipeline-V2'
$n=0
foreach($f in @('app.py','config.py','requirements.txt')){
$rel='services/pipeline-runner/'+$f
$e=& git.exe -C $repo rev-parse ($rc.commit+':'+$rel) 2>$null
if($LASTEXITCODE -ne 0){throw 'blob'}
$a=& git.exe -C $repo hash-object ('--path='+$rel) (Join-Path $rr $f) 2>$null
if($LASTEXITCODE -eq 0 -and $e -cmatch '^[a-f0-9]{40}$' -and $a -ceq $e){$n++}
}
$rc.core_blobs=($n -eq 3)
$rp=@(Get-NetTCPConnection -LocalPort 3350 -State Listen|Select-Object -ExpandProperty OwningProcess -Unique)
$d=@{single=($rp.Count -eq 1)}
$rc.identity_checks=$d
if($d.single){
$p=Get-CimInstance Win32_Process -Filter "ProcessId=$($rp[0])"
$pp=Get-CimInstance Win32_Process -Filter "ProcessId=$($p.ParentProcessId)"
$d.child_session=[int]$p.SessionId
$d.parent_session=if($pp){[int]$pp.SessionId}else{-1}
$d.child_metadata=[bool]($p.ExecutablePath -and $p.CommandLine)
$d.parent_metadata=[bool]($pp.ExecutablePath -and $pp.CommandLine)
$d.child_python=($p.Name -ieq 'python.exe')
$d.venv=($pp.ExecutablePath -ieq (Join-Path $rr '.venv\Scripts\python.exe'))
$d.child_app=($p.CommandLine -match '\sapp\.py\s*$')
$d.parent_app=($pp.CommandLine -match '\sapp\.py\s*$')
$d.owner=$false
try{
$own=Invoke-CimMethod -InputObject $p -MethodName GetOwner
$po=Invoke-CimMethod -InputObject $pp -MethodName GetOwner
$d.owner=($own.ReturnValue -eq 0 -and $po.ReturnValue -eq 0 -and $own.User -ieq $po.User -and $own.Domain -ieq $po.Domain)
}catch{}
$aa=Get-CimInstance Win32_Process -Filter "ProcessId=$($rp[0])"
$now=@(Get-NetTCPConnection -LocalPort 3350 -State Listen|Select-Object -ExpandProperty OwningProcess -Unique)
$d.stable=($now.Count -eq 1 -and $now[0] -eq $rp[0] -and $aa.CreationDate -eq $p.CreationDate)
$rc.identity=($d.child_python -and $d.venv -and $d.child_app -and $d.parent_app -and $d.owner -and $d.stable)
}
}catch{}
$rc.health=($r.ok -eq $true -and $r.version -ceq '2026-12-10-4324-story-remix' -and $r.studio_concurrent_render_trial -eq $true -and $r.studio_concurrent_render_claim_protocol -eq 1 -and $r.supabase_pipeline_writes -eq $true -and $r.workload_governor_enabled -eq $true -and $r.recovery_read_only -eq $false -and $r.recovery_producer_only_enabled -eq $false)
foreach($k in @('studio_write_source','studio_phase6_write_source','studio_runner_output_read_source','studio_runner_content_read_source')){if($r.$k -cne 'supabase'){$rc.health=$false}}
$su=@{workload=@{active=$w.active_jobs;queued=$w.queued_jobs;heavy=$w.active_worker_heavy;paused=$w.admission_paused;maintenance=$w.smv1_maintenance_active;circuit=$w.database_circuit_phase};runner_receipt=$rc;schema='studio.4403.dual-preflight.1';read_only=$true;render_submissions=0;activation_authorized=$false;renderer_commit=$mf.deployed_commit;cap=2;listener_session=[int]$pr.SessionId;metadata_accessible=$md;owner_readable=$or;same_ops_owner=$so;exact_command_verified=$ec;runner_idle=$ri;runner_trial_readback=($r.studio_concurrent_render_trial -eq $true);all_samples_three_floor=(@($ss|Where-Object{-not $_.three_floor}).Count -eq 0);samples=$ss}
Write-Output ('triple4403_preflight='+($su|ConvertTo-Json -Depth 6 -Compress))
