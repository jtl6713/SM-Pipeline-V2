$ErrorActionPreference='Stop'
$root='D:\Content Creation\ChicagoShining Pipeline\Services\Remotion_Renderer'
$local='http://127.0.0.1:3333'
$id='job-20261125052526-923be5ce'
$name='studio-PR-20261125013420-T2WFQA-instagram-reel.mp4'
$smokeId='job-4403-single-baseline-20261210'
$smokeName='4403-single-baseline-20261210.mp4'
function Plain($p) {
  $item=Get-Item -LiteralPath $p -Force -ErrorAction Stop
  if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'reparse_point'}
  return $item
}
function ExactStatus($job) {
  try {
    $j=Invoke-RestMethod -Uri "$local/status/$job" -TimeoutSec 10
    if($j.jobId -cne $job){throw 'identity_mismatch'}
    return @{http=200;state=[string]$j.status;holds_slot=($j.holdsRemotionSlot -eq $true);child_present=($null -ne $j.childPid -and $j.childPid -ne 0)}
  } catch {
    if($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 404){return @{http=404}}
    throw
  }
}
function FileEvidence($dir,$filename) {
  $p=Join-Path $dir $filename
  if(-not (Test-Path -LiteralPath $p -PathType Leaf)){return @{present=$false}}
  $f=Plain $p
  if($f.Length -lt 1 -or $f.Length -gt 1GB){throw 'file_size_out_of_bounds'}
  return @{present=$true;bytes=[int64]$f.Length;sha256=(Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant()}
}
function Idle {
  $h=Invoke-RestMethod -Uri "$local/health" -TimeoutSec 10
  if($h.ok -ne $true -or $h.version -cne '2026-12-09-4403-concurrent-memory-v1' -or $h.remotionMaxConcurrent -ne 1 -or $h.remotionExecutionCapacity.enabled -ne $false -or $h.remotionActiveRenders -ne 0 -or $h.remotionInFlightJobs -ne 0 -or $h.remotionPreparingJobs -ne 0 -or $h.remotionQueuedRenders -ne 0){throw 'renderer_not_idle_or_changed'}
  return $h
}
$h=Idle
[void](Plain $root)
$props=Join-Path $root 'render-props'
$out=Join-Path $root 'out'
[void](Plain $props);[void](Plain $out)
$archive=Join-Path $props 'terminal-status-handoff-4403.json'
$a=Plain $archive
if($a.Length -le 0 -or $a.Length -gt 32MB){throw 'archive_size_unverified'}
$hash=(Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
if($hash -cne 'a17a5d2568d2528283b152726874808850a884c35ab97210f1318d3d70eeb527'){throw 'cutover_archive_hash_changed'}
$data=Get-Content -LiteralPath $archive -Raw | ConvertFrom-Json
if($data.schema -ne 1 -or @($data.jobs).Count -ne 276){throw 'archive_schema_or_count_changed'}
$exact=@($data.jobs|Where-Object {$_.jobId -ceq $id})
$byName=@($data.jobs|Where-Object {$_.filename -ceq $name})
$proof=@($data.evidence|Where-Object {$_.jobId -ceq $id})
if($exact.Count -gt 1 -or $byName.Count -gt 1 -or $proof.Count -gt 1){throw 'duplicate_archive_identity'}
$old=ExactStatus $id
$smoke=ExactStatus $smokeId
$originalFile=FileEvidence $out $name
$syntheticFile=FileEvidence $out $smokeName
$syntheticMatch=($syntheticFile.present -eq $true -and $syntheticFile.sha256 -ceq '8ed6997ca342618f3b57cd0ce3d12371327ef8989402ac2732e9a098cfc7335f' -and $syntheticFile.bytes -eq 32601)
$h2=Idle
if((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -cne $hash){throw 'archive_changed_during_read'}
$result=[ordered]@{schema='studio.4403.exact-artifact-observation.1';read_only=$true;render_submissions=0;archive_hash=$hash;archive_job_count=@($data.jobs).Count;archive_exact_job_count=$exact.Count;archive_filename_count=$byName.Count;archive_exact_proof_count=$proof.Count;archive_exact_state=$(if($exact.Count -eq 1){[string]$exact[0].status}else{'absent'});archive_filename_same_job=($byName.Count -eq 1 -and $byName[0].jobId -ceq $id);historical_status=$old;historical_file=$originalFile;historical_props_present=(Test-Path -LiteralPath (Join-Path $props ($id+'.json')) -PathType Leaf);smoke_status=$smoke;smoke_file=$syntheticFile;smoke_bytes_match=$syntheticMatch;active_after=[int]$h2.remotionActiveRenders;cap=[int]$h2.remotionMaxConcurrent}
Write-Output ('exact4403='+($result|ConvertTo-Json -Depth 6 -Compress))
