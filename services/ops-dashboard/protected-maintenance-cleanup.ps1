# Dedicated protected maintenance cleanup. Owner values arrive only in the
# supervisor-owned process environment. Never print credentials or provider bodies.
$ErrorActionPreference='Stop'
try {
  $job=$env:SMV2_PROTECTED_MAINTENANCE_JOB
  $owner=$env:SMV2_PROTECTED_OWNER
  $rendererOwner=$env:SMV2_PROTECTED_RENDERER_OWNER
  $expected=$env:SMV2_PROTECTED_EXPECTED_COMMIT
  $cap=[int]$env:SMV2_PROTECTED_EXPECTED_CAP
  $adaptive=$env:SMV2_PROTECTED_EXPECTED_ADAPTIVE -ceq 'true'
  if($job -cnotmatch '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' -or
     $owner -cnotmatch '^[a-f0-9]{32}$' -or $rendererOwner -cnotmatch '^[a-f0-9]{32}$' -or
     $expected -cnotmatch '^[a-f0-9]{40}$' -or $cap -notin @(1,2,3) -or
     $env:SMV2_PROTECTED_EXPECTED_ADAPTIVE -cnotin @('true','false') -or
     $env:SMV2_PROTECTED_CLEANUP_PHASE -cnotin @('preflight','verified','rolled-back')){throw 'cleanup_identity_unverified'}
  $base=(Get-Location).Path
  $root=Join-Path $base 'Services\pipeline-runner\service'
  $rendererRoot=Join-Path $base 'Services\Remotion_Renderer'
  $line=@(Get-Content -LiteralPath (Join-Path $root '.env')|Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
  if($line.Count -ne 1){throw 'runner_secret_unavailable'}
  $secret=([string]($line[0] -split '=',2)[1]).Trim().Trim('"').Trim([char]39)
  if($secret.Length -lt 24){throw 'runner_secret_invalid'}
  $headers=@{'X-Pipeline-Secret'=$secret}
  $credentialPath=Join-Path $root '.env.remotion-housekeeping'
  $item=Get-Item -LiteralPath $credentialPath
  if($item.PSIsContainer -or $item.Length -gt 4096 -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'credential_identity_invalid'}
  $cred=Get-Content -LiteralPath $credentialPath -Raw|ConvertFrom-Json
  if($cred.version -ne 1 -or $cred.admission -cnotmatch '^[a-f0-9]{64}$' -or $cred.cleanup -cnotmatch '^[a-f0-9]{64}$' -or $cred.admission -ceq $cred.cleanup){throw 'credential_invalid'}
  $rh=@{Authorization=('Bearer '+$cred.admission)}
  $local='http://127.0.0.1:3333'
  $runner='http://127.0.0.1:3350'
  function Get-ExactRenderer {
    $manifest=Get-Content -LiteralPath (Join-Path $rendererRoot '.smv2-deployment.json') -Raw|ConvertFrom-Json
    $h=Invoke-RestMethod -Uri "$local/health" -TimeoutSec 10
    # Capacity admission stays unchanged; verify only expected established runtime.
    if($manifest.deployed_commit -cne $expected -or $h.ok -ne $true -or $h.remotionMaxConcurrent -ne $cap -or
      ($null -ne $h.remotionExecutionCapacity -and ($h.remotionExecutionCapacity.configured -ne $cap -or $h.remotionExecutionCapacity.enabled -ne $adaptive)) -or
      ($adaptive -and $null -eq $h.remotionExecutionCapacity) -or
      $h.admissionFence.version -ne 1 -or $h.admissionFence.admissionClosed -isnot [bool] -or
      $h.cleanup.privateRenderTempV1 -ne $true -or $h.cleanup.cleanupAuthorizationConfigured -ne $true){throw 'renderer_identity_unverified'}
    return $h
  }
  function Assert-IdleRenderer($h){
    foreach($n in @($h.remotionActiveRenders,$h.remotionInFlightJobs,$h.remotionPreparingJobs,$h.remotionQueuedRenders,$h.admissionFence.activeAcceptedOperations)){
      if(($n -isnot [int] -and $n -isnot [long]) -or $n -ne 0){throw 'renderer_not_idle'}
    }
  }
  function Get-Runner {
    $w=Invoke-RestMethod -Uri "$runner/admin/workload" -Headers $headers -TimeoutSec 10
    if($w.ok -ne $true -or $w.enabled -ne $true -or $w.smv1_maintenance_active -isnot [bool]){throw 'runner_identity_unverified'}
    return $w
  }
  function Invoke-ExactCleanup {
    $h=Get-ExactRenderer
    $w=Get-Runner
    if($h.admissionFence.admissionClosed -eq $true){
      Assert-IdleRenderer $h
      $end=Invoke-RestMethod -Method POST -Uri "$local/admin/admission-fence" -Headers $rh -ContentType 'application/json' -Body (@{action='end';owner=$rendererOwner}|ConvertTo-Json -Compress) -TimeoutSec 10
      if($end.ok -ne $true -or $end.admissionClosed -ne $false){throw 'renderer_owner_release_unverified'}
    }
    $h=Get-ExactRenderer
    if($h.admissionFence.admissionClosed -ne $false){throw 'renderer_gate_not_open'}
    if($w.smv1_maintenance_active -eq $true){
      Assert-IdleRenderer $h
      $end=Invoke-RestMethod -Method POST -Uri "$runner/admin/workload/smv1-maintenance" -Headers $headers -ContentType 'application/json' -Body (@{action='end';token=$owner}|ConvertTo-Json -Compress) -TimeoutSec 10
      if($end.ok -ne $true){throw 'runner_owner_release_unverified'}
    }
    $w=Get-Runner
    $h=Get-ExactRenderer
    if($w.smv1_maintenance_active -ne $false -or $h.admissionFence.admissionClosed -ne $false){throw 'cleanup_readback_unverified'}
  }
  # For a transport failure, re-read both gates before retrying. Never retry
  # a known CAS refusal or validation failure. The supervisor caps the entire
  # helper at 90 seconds, including this single retry.
  for($attempt=0;$attempt -lt 2;$attempt++){
    try { Invoke-ExactCleanup; break }
    catch {
      $ex=$_.Exception
      $transient=$false
      if($ex -is [Net.WebException]){
        $transient=$ex.Status -in @([Net.WebExceptionStatus]::Timeout,[Net.WebExceptionStatus]::ConnectFailure,[Net.WebExceptionStatus]::ConnectionClosed,[Net.WebExceptionStatus]::ReceiveFailure,[Net.WebExceptionStatus]::SendFailure)
      }
      if(($ex.GetType().FullName -ceq 'System.Net.Http.HttpRequestException' -and -not $ex.StatusCode) -or $ex -is [Threading.Tasks.TaskCanceledException]){$transient=$true}
      if($ex.Response -and [int]$ex.Response.StatusCode -in @(500,502,503,504)){$transient=$true}
      if($attempt -ne 0 -or -not $transient){throw}
      Start-Sleep -Seconds 1
    }
  }
  Write-Output 'PROTECTED_MAINTENANCE_CLEANUP_PASS'
  exit 0
}catch{
  Write-Output 'PROTECTED_MAINTENANCE_CLEANUP_BLOCKED'
  exit 1
}
