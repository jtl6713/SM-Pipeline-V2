param([string]$Commit,[string]$DeployScript)
$ErrorActionPreference='Stop'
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
$owner=[guid]::NewGuid().ToString('N')
$rendererOwner=[guid]::NewGuid().ToString('N')
$runner='http://127.0.0.1:3350'
$local='http://127.0.0.1:3333'
$entered=$false
$rendererEntered=$false
$bootstrap=$false
$priorOwnerEnv=[Environment]::GetEnvironmentVariable('REMOTION_BOOTSTRAP_ADMISSION_OWNER','Process')
function RendererGate($action){
  Invoke-RestMethod -Method POST -Uri "$local/admin/admission-fence" -Headers $rendererHeaders -ContentType 'application/json' -Body (@{action=$action;owner=$rendererOwner}|ConvertTo-Json -Compress) -TimeoutSec 15
}
try{
  $before=Invoke-RestMethod -Uri "$local/health" -TimeoutSec 15
  $manifest=Get-Content -LiteralPath (Join-Path $rendererRoot '.smv2-deployment.json') -Raw|ConvertFrom-Json
  if($before.ok -ne $true -or $before.version -ne '2026-11-30-3498-render-artifact-fence-v1' -or $manifest.deployed_commit -ne '06239743feef92055b58f58752ebbc75c97f417f' -or $before.cleanup.privateRenderTempV1 -eq $true){throw 'expected_precredential_renderer_unverified'}
  $g=Invoke-RestMethod -Method POST -Uri "$runner/admin/workload/smv1-maintenance" -Headers $headers -ContentType 'application/json' -Body (@{action='begin';token=$owner}|ConvertTo-Json -Compress) -TimeoutSec 15
  if($g.ok -ne $true){throw 'runner_gate_not_acknowledged'}
  $entered=$true
  try{
    $rg=RendererGate 'begin'
    if($rg.ok -ne $true -or $rg.admissionClosed -ne $true){throw 'renderer_gate_not_acknowledged'}
    $rendererEntered=$true
  }catch{
    $code=$null
    if($_.Exception.Response){$code=[int]$_.Exception.Response.StatusCode}
    if($code -ne 403 -or $before.cleanup.cleanupAuthorizationConfigured -eq $true -or $before.admissionFence.version -ne 1 -or $before.admissionFence.admissionClosed -ne $false){throw 'renderer_auth_bootstrap_not_verified'}
    # Previously deployed exact runtime predates local credential loader.
    # Only this specific first credential bootstrap permits the upstream
    # public and Runner fences + zero accepted operations instead.
    $bootstrap=$true
    Write-Output 'REMOTION3498_PRE_CREDENTIAL_BOOTSTRAP=exact_prior_runtime'
  }
  $stable=0
  $clock=[Diagnostics.Stopwatch]::StartNew()
  do{
    $w=Invoke-RestMethod -Uri "$runner/admin/workload" -Headers $headers -TimeoutSec 15
    $h=Invoke-RestMethod -Uri "$local/health" -TimeoutSec 15
    if($w.ok -ne $true -or $w.enabled -ne $true -or $w.smv1_maintenance_active -ne $true -or $h.ok -ne $true -or $h.version -ne '2026-11-30-3498-render-artifact-fence-v1' -or $h.admissionFence.version -ne 1){throw 'drain_unverified'}
    if((-not $bootstrap -and $h.admissionFence.admissionClosed -ne $true) -or ($bootstrap -and $h.admissionFence.admissionClosed -ne $false)){throw 'unexpected_admission_state'}
    $counts=@($w.active_jobs,$w.active_resource_slots.worker_heavy,$w.active_resource_slots.smv1_drain,$w.active_resource_slots.photo_group,$w.active_resource_slots.transfer,$w.active_resource_slots.ratio,$h.remotionActiveRenders,$h.remotionInFlightJobs,$h.remotionPreparingJobs,$h.remotionQueuedRenders,$h.admissionFence.activeAcceptedOperations)
    foreach($n in $counts){if(($n -isnot [int] -and $n -isnot [long]) -or $n -lt 0){throw 'drain_counter_unverified'}}
    if(@($counts|Where-Object{$_ -ne 0}).Count -eq 0){$stable++}else{$stable=0}
    if($stable -ge 3){break}
    Start-Sleep -Seconds 3
  }while($clock.Elapsed.TotalSeconds -lt 120)
  if($stable -lt 3){throw 'active_jobs_not_drained'}
  if($null -eq $h.remotionJobs -or @($h.remotionJobs).Count -ne 0){throw 'consumer_job_map_nonempty'}
  foreach($id in @('job-20261125052526-923be5ce','job-20261124233020-a55ab2dd')){
    $code=$null
    try{$q=Invoke-WebRequest -Uri "$local/status/$id" -UseBasicParsing -TimeoutSec 10;$code=[int]$q.StatusCode}catch{if($_.Exception.Response){$code=[int]$_.Exception.Response.StatusCode}}
    if($code -ne 404){throw 'existing_stale_job_status_not_404'}
  }
  Write-Output 'REMOTION3498_DRAIN_PASS=runner_and_renderer_idle_stale_jobs_already_missing'
  # The new process starts with its local admission closed, before listen().
  [Environment]::SetEnvironmentVariable('REMOTION_BOOTSTRAP_ADMISSION_OWNER',$rendererOwner,'Process')
  & $DeployScript -Service remotion-renderer -Commit $Commit -Yes -RemotionControlledBootstrap -RemotionInitialCredentialBootstrap:$bootstrap
  if($LASTEXITCODE -and $LASTEXITCODE -ne 0){throw 'deploy_script_failed'}
  $h=Invoke-RestMethod -Uri "$local/health" -TimeoutSec 15
  $p=Invoke-RestMethod -Uri 'https://render.chicagoshining.com/health' -TimeoutSec 15
  foreach($x in @($h,$p)){
    if($x.ok -ne $true -or $x.version -ne '2026-12-02-3498-private-housekeeping-v1' -or $x.cleanup.artifactLifecycleV1 -ne $true -or $x.cleanup.privateRenderTempV1 -ne $true -or $x.cleanup.privateRenderTempEnabled -ne $true -or $x.cleanup.cleanupAuthorizationConfigured -ne $true -or $x.admissionFence.version -ne 1 -or $x.admissionFence.admissionClosed -ne $true -or $x.admissionFence.activeAcceptedOperations -ne 0){throw 'new_runtime_unverified'}
  }
  $rendererEntered=$true
  $manifest=Get-Content -LiteralPath (Join-Path $rendererRoot '.smv2-deployment.json') -Raw|ConvertFrom-Json
  if($manifest.deployed_commit -ne $Commit){throw 'exact_deploy_commit_unverified'}
  $rg=RendererGate 'end'
  if($rg.ok -ne $true -or $rg.admissionClosed -ne $false){throw 'new_renderer_gate_release_unverified'}
  $rendererEntered=$false
  Write-Output 'REMOTION3498_LOCAL_AUTH_GATE_PASS'
  Write-Output ('REMOTION3498_DEPLOY_PASS='+(@{commit=$Commit;local=$true;public=$true;artifact_lifecycle=$true;admission_fence=$true;private_temp_enabled=$true;cleanup_auth=$true;historical_deleted=0}|ConvertTo-Json -Compress))
}finally{
  [Environment]::SetEnvironmentVariable('REMOTION_BOOTSTRAP_ADMISSION_OWNER',$priorOwnerEnv,'Process')
  try{
    if($rendererEntered){
      try{$null=RendererGate 'end'}catch{Write-Output 'REMOTION3498_LOCAL_RELEASE_UNCONFIRMED'}
    }
  }finally{
    if($entered){
      $end=Invoke-RestMethod -Method POST -Uri "$runner/admin/workload/smv1-maintenance" -Headers $headers -ContentType 'application/json' -Body (@{action='end';token=$owner}|ConvertTo-Json -Compress) -TimeoutSec 15
      if($end.ok -ne $true){throw 'runner_gate_release_unverified'}
      Write-Output 'REMOTION3498_RUNNER_RELEASE_PASS'
    }
  }
}
