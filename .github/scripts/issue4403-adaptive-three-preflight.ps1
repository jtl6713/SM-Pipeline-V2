$ErrorActionPreference='Stop'
$ph='identity'
trap {Write-Output ('triple4403_preflight_error='+$ph);exit 1}
$base='D:\Content Creation\ChicagoShining Pipeline'
$rt=Join-Path $base 'Services\Remotion_Renderer'
$rr=Join-Path $base 'Services\pipeline-runner\service'
$repo=Join-Path $base 'Source Control\SM-Pipeline-V2'
$mf=Get-Content -LiteralPath (Join-Path $rt '.smv2-deployment.json') -Raw|ConvertFrom-Json
$rm=Get-Content -LiteralPath (Join-Path $rr '.smv2-deployment.json') -Raw|ConvertFrom-Json
function Listener([int]$port,[string]$name){
 $ids=@(Get-NetTCPConnection -LocalPort $port -State Listen|Select-Object -ExpandProperty OwningProcess -Unique)
 if($ids.Count -ne 1){throw 'listener_count'}
 $p=Get-CimInstance Win32_Process -Filter "ProcessId=$($ids[0])"
 if(!$p -or $p.Name -ine $name -or !$p.CreationDate){throw 'listener_identity'}
 return $p
}
function SameProcess($a,$b){return ($a.ProcessId -eq $b.ProcessId -and $a.CreationDate -eq $b.CreationDate)}
function BlobMatches([string]$commit,[string]$rel,[string]$file){
 if($commit -cnotmatch '^[a-f0-9]{40}$'){return $false}
 $e=& git.exe -C $repo rev-parse ($commit+':'+$rel) 2>$null
 if($LASTEXITCODE -ne 0){return $false}
 $a=& git.exe -C $repo hash-object ('--path='+$rel) $file 2>$null
 return ($LASTEXITCODE -eq 0 -and $e -cmatch '^[a-f0-9]{40}$' -and $a -ceq $e)
}
$pr=Listener 3333 'node.exe'
$rp=Listener 3350 'python.exe'
$rc=@{commit=$rm.deployed_commit;manifest=($rm.schema_version -eq 1 -and $rm.service -ceq 'pipeline-runner' -and $rm.runtime_path -ieq $rr -and $rm.deployed_commit -ceq '541af3f9fff23cb183e5798c32e48a7ff0708440');status_authorized=$false;owner_privilege_verified=$false}
$rc.core_blobs=(@('app.py','config.py','requirements.txt','studio_produce/processor.py','studio_produce/steps.py','studio_produce/workload_governor.py','r4/processor.py','r5/processor.py','render/scoped_mix_4324.py')|ForEach-Object {BlobMatches $rm.deployed_commit ('services/pipeline-runner/'+$_) (Join-Path $rr $_)}) -notcontains $false
$rendererBlob=BlobMatches $mf.deployed_commit 'services/remotion-renderer/render-server.js' (Join-Path $rt 'render-server.js')
$ph='authorization'
$cr=Get-Content -LiteralPath (Join-Path $rr '.env.remotion-housekeeping') -Raw|ConvertFrom-Json
if($cr.version -ne 1 -or $cr.admission -cnotmatch '^[a-f0-9]{64}$'){throw 'capacity_auth_unavailable'}
$key=@(Get-Content -LiteralPath (Join-Path $rr '.env')|Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
if($key.Count -ne 1){throw 'runner_auth_unavailable'}
$sc=([string]($key[0] -split '=',2)[1]).Trim().Trim('"').Trim([char]39)
if($sc.Length -lt 24){throw 'runner_auth_unavailable'}
$ph='governor'
$r=Invoke-RestMethod -Uri 'http://127.0.0.1:3350/health' -TimeoutSec 10
$rc.health=($r.ok -eq $true -and $r.studio_concurrent_render_trial -eq $true -and $r.studio_concurrent_render_claim_protocol -eq 1 -and $r.supabase_pipeline_writes -eq $true -and $r.workload_governor_enabled -eq $true -and $r.recovery_read_only -eq $false)
foreach($k in @('studio_write_source','studio_phase6_write_source','studio_runner_output_read_source','studio_runner_content_read_source')){if($r.$k -cne 'supabase'){$rc.health=$false}}
$ph='capacity'
$ss=@()
for($i=0;$i -lt 4;$i++){
 $w=Invoke-RestMethod -Uri 'http://127.0.0.1:3350/admin/workload' -Headers @{'X-Pipeline-Secret'=$sc} -TimeoutSec 10
 $h=Invoke-RestMethod -Uri 'http://127.0.0.1:3333/health' -TimeoutSec 10
 $c=Invoke-RestMethod -Uri 'http://127.0.0.1:3333/internal/render-capacity' -Headers @{Authorization=('Bearer '+$cr.admission)} -TimeoutSec 10
 if($c.ok -ne $true -or $h.ok -ne $true -or $w.ok -ne $true -or $h.remotionMaxConcurrent -ne 3 -or $h.remotionExecutionCapacity.configured -ne 3 -or $h.remotionExecutionCapacity.enabled -ne $true){throw 'active_cap_three_unverified'}
 $m=$c.sample
 if($null -eq $m -or $null -eq $m.sampledAtUtc){throw 'sample_unavailable'}
 $age=([DateTimeOffset]::UtcNow-([DateTimeOffset]$m.sampledAtUtc).ToUniversalTime()).TotalSeconds
 $fresh=($age -ge 0 -and $age -le 15 -and $null -ne $m.cpuBusy -and $null -ne $m.freeMemory -and $null -ne $m.freeDisk)
 $jobs=@($h.remotionJobs|Where-Object {$_.status -ceq 'rendering' -and $_.holdsRemotionSlot -eq $true})
 if($jobs.Count -gt 3){throw 'slot_count'}
 $children=@()
 foreach($j in $jobs){
  if($j.jobId -cnotmatch '^job-[A-Za-z0-9_-]{8,150}$'){throw 'job_identity'}
  $d=Invoke-RestMethod -Uri ('http://127.0.0.1:3333/status/'+$j.jobId) -TimeoutSec 5
  if($d.jobId -cne $j.jobId -or $d.status -cne 'rendering' -or !$d.holdsRemotionSlot -or !$d.childPid){continue}
  $proc=Get-CimInstance Win32_Process -Filter "ProcessId=$([int]$d.childPid)"
  if($proc -and $proc.ParentProcessId -eq $pr.ProcessId -and $proc.CreationDate -ge $pr.CreationDate){$children+=@{job_id=$j.jobId;pid=[int]$proc.ProcessId;created=$proc.CreationDate.ToUniversalTime().ToString('o')}}
 }
 # Recheck job identity and process generation in a common observation window.
 $h2=Invoke-RestMethod -Uri 'http://127.0.0.1:3333/health' -TimeoutSec 10
 $verified=@()
 foreach($child in $children){
  $alive=Get-CimInstance Win32_Process -Filter "ProcessId=$($child.pid)"
  $j2=@($h2.remotionJobs|Where-Object {$_.jobId -ceq $child.job_id -and $_.status -ceq 'rendering' -and $_.holdsRemotionSlot -eq $true})
  if($alive -and $alive.CreationDate.ToUniversalTime().ToString('o') -ceq $child.created -and $alive.ParentProcessId -eq $pr.ProcessId -and $j2.Count -eq 1){$verified+=$child}
 }
 $physical=@($verified|ForEach-Object {$_.pid}|Sort-Object -Unique).Count
 $ss+=@{at_utc=[DateTime]::UtcNow.ToString('o');sample_age_s=[math]::Round($age,2);fresh=$fresh;logical_cpu=$m.logicalCpu;cpu_busy=$m.cpuBusy;free_memory_bytes=$m.freeMemory;free_disk_bytes=$m.freeDisk;memory_cooldown=$c.memory.cooldownActive;configured=$c.execution.configured;effective=([int]$c.execution.available+[int]$c.execution.reserved);recommended_effective=$c.recommendation.effectiveCap;available=$c.execution.available;reserved=$c.execution.reserved;reason=$c.execution.reason;recommendation_reason=$c.recommendation.reason;active=$h.remotionActiveRenders;preparing=$h.remotionPreparingJobs;queued=$h.remotionQueuedRenders;verified_child_count=$physical;children=$verified;producer_active=$w.active_jobs;producer_queued=$w.queued_jobs;producer_paused=$w.paused_jobs;producer_cap=$w.max_jobs;maintenance=$w.smv1_maintenance_active;admission_paused=$w.admission_paused;renderer_fenced=$h.admissionFence.admissionClosed;circuit=$w.database_circuit_phase;process_completed=$c.processLifetime.completed;process_failed=$c.processLifetime.failed}
 if($i -lt 3){Start-Sleep -Seconds 5}
}
$ph='renderer_listener_recheck'
$pr2=Listener 3333 'node.exe'
if(!(SameProcess $pr $pr2)){throw 'renderer_listener_changed'}
$ph='runner_listener_recheck'
$rp2=Listener 3350 'python.exe'
if(!(SameProcess $rp $rp2)){throw 'runner_listener_changed'}
$ph='aggregate'
$peak=0
foreach($sample in $ss){$peak=[Math]::Max($peak,[int]$sample.verified_child_count)}
$out=@{schema='studio.4403.adaptive-live-observation.2';read_only=$true;render_submissions=0;activation_authorized=$false;runner_receipt=$rc;renderer_commit=$mf.deployed_commit;renderer_core_blob=$rendererBlob;renderer_version=$h.version;cap=3;listener_session=$pr.SessionId;peak_verified_children=$peak;samples=$ss}
Write-Output ('triple4403_preflight='+($out|ConvertTo-Json -Depth 7 -Compress))
