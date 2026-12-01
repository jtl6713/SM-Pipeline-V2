param([string]$Commit,[string]$DeployScript)
$ErrorActionPreference='Stop'
$base='D:\Content Creation\ChicagoShining Pipeline'
$root=Join-Path $base 'Services\pipeline-runner\service'
$line=@(Get-Content -LiteralPath (Join-Path $root '.env')|Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
if($line.Count -ne 1){throw 'runner_secret_unavailable'}
$secret=([string]($line[0] -split '=',2)[1]).Trim().Trim('"').Trim([char]39)
if($secret.Length -lt 24){throw 'runner_secret_invalid'}
$headers=@{'X-Pipeline-Secret'=$secret}
$owner=[guid]::NewGuid().ToString('N')
$runner='http://127.0.0.1:3350'
$local='http://127.0.0.1:3333'
$entered=$false
try{
  $g=Invoke-RestMethod -Method POST -Uri "$runner/admin/workload/smv1-maintenance" -Headers $headers -ContentType 'application/json' -Body (@{action='begin';token=$owner}|ConvertTo-Json -Compress) -TimeoutSec 15
  if($g.ok -ne $true){throw 'runner_gate_not_acknowledged'}
  $entered=$true
  $stable=0
  $clock=[Diagnostics.Stopwatch]::StartNew()
  do{
    $w=Invoke-RestMethod -Uri "$runner/admin/workload" -Headers $headers -TimeoutSec 15
    $h=Invoke-RestMethod -Uri "$local/health" -TimeoutSec 15
    if($w.ok -ne $true -or $w.enabled -ne $true -or $w.smv1_maintenance_active -ne $true -or $h.ok -ne $true -or $h.version -ne '2026-10-28-3129-visual-integrity-guard'){throw 'drain_unverified'}
    $counts=@($w.active_jobs,$w.active_resource_slots.worker_heavy,$w.active_resource_slots.smv1_drain,$w.active_resource_slots.photo_group,$w.active_resource_slots.transfer,$w.active_resource_slots.ratio,$h.remotionActiveRenders,$h.remotionInFlightJobs,$h.remotionPreparingJobs,$h.remotionQueuedRenders)
    foreach($n in $counts){if(($n -isnot [int] -and $n -isnot [long]) -or $n -lt 0){throw 'drain_counter_unverified'}}
    if(@($counts|Where-Object{$_ -ne 0}).Count -eq 0){$stable++}else{$stable=0}
    if($stable -ge 3){break}
    Start-Sleep -Seconds 3
  }while($clock.Elapsed.TotalSeconds -lt 120)
  if($stable -lt 3){throw 'active_jobs_not_drained'}
  if($null -eq $h.remotionJobs -or @($h.remotionJobs).Count -ne 0){throw 'legacy_job_map_nonempty_consumer_reconciliation_required'}
  foreach($id in @('job-20261125052526-923be5ce','job-20261124233020-a55ab2dd')){
    $code=$null
    try{$q=Invoke-WebRequest -Uri "$local/status/$id" -UseBasicParsing -TimeoutSec 10;$code=[int]$q.StatusCode}catch{if($_.Exception.Response){$code=[int]$_.Exception.Response.StatusCode}}
    if($code -ne 404){throw 'existing_stale_job_status_not_404'}
  }
  Write-Output 'REMOTION3498_DRAIN_PASS=runner_and_renderer_idle_stale_jobs_already_missing'
  & $DeployScript -Service remotion-renderer -Commit $Commit -Yes -RemotionControlledBootstrap
  if($LASTEXITCODE -and $LASTEXITCODE -ne 0){throw 'deploy_script_failed'}
  $h=Invoke-RestMethod -Uri "$local/health" -TimeoutSec 15
  $p=Invoke-RestMethod -Uri 'https://render.chicagoshining.com/health' -TimeoutSec 15
  foreach($x in @($h,$p)){if($x.ok -ne $true -or $x.version -ne '2026-11-30-3498-render-artifact-fence-v1' -or $x.cleanup.artifactLifecycleV1 -ne $true -or $x.admissionFence.version -ne 1){throw 'new_runtime_unverified'}}
  $manifest=Get-Content -LiteralPath (Join-Path $base 'Services\Remotion_Renderer\.smv2-deployment.json') -Raw|ConvertFrom-Json
  if($manifest.deployed_commit -ne $Commit){throw 'exact_deploy_commit_unverified'}
  Write-Output ('REMOTION3498_DEPLOY_PASS='+(@{commit=$Commit;local=$true;public=$true;artifact_lifecycle=$true;admission_fence=$true;historical_deleted=0}|ConvertTo-Json -Compress))
}finally{
  if($entered){
    $end=Invoke-RestMethod -Method POST -Uri "$runner/admin/workload/smv1-maintenance" -Headers $headers -ContentType 'application/json' -Body (@{action='end';token=$owner}|ConvertTo-Json -Compress) -TimeoutSec 15
    if($end.ok -ne $true){throw 'runner_gate_release_unverified'}
    Write-Output 'REMOTION3498_RUNNER_RELEASE_PASS'
  }
}
