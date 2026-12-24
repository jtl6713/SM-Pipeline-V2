$ErrorActionPreference='Stop'
$phase='health'
trap {Write-Output ('HANDOFF4403_ERROR='+$phase);exit 1}
$root='D:\Content Creation\ChicagoShining Pipeline\Services\Remotion_Renderer'
$runner='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service'
$h=Invoke-RestMethod 'http://127.0.0.1:3333/health' -TimeoutSec 15
if($h.ok -ne $true -or $h.version -cne '2026-12-09-4403-concurrent-memory-v1'){throw 'renderer'}
$jobs=@($h.remotionJobs|Where-Object {$_.status -in @('completed','failed')})
if($jobs.Count -gt 512){throw 'inventory_bound'}
$by=@{}
foreach($j in $jobs){
 if($j.jobId -cnotmatch '^job-[A-Za-z0-9_-]{8,150}$' -or $by.ContainsKey($j.jobId)){throw 'job_identity'}
 $by[$j.jobId]=$j
}
$phase='authority'
# Read only the canonical Supabase URL and service credential; never log values.
$cfg=@{}
foreach($line in (Get-Content -LiteralPath (Join-Path $runner '.env'))){
 if($line -match '^\s*(SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY)\s*=(.*)$'){
  if($cfg.ContainsKey($Matches[1])){throw 'duplicate_config'}
  $cfg[$Matches[1]]=$Matches[2].Trim().Trim('"').Trim([char]39)
 }
}
$project='https://vkwvscgisqsbuwagdvtb.supabase.co'
if($cfg.SUPABASE_URL.TrimEnd('/') -cne $project -or $cfg.SUPABASE_SERVICE_ROLE_KEY.Length -lt 32){throw 'canonical_project'}
$headers=@{apikey=$cfg.SUPABASE_SERVICE_ROLE_KEY;Authorization=('Bearer '+$cfg.SUPABASE_SERVICE_ROLE_KEY)}
$phase='consumers'
$bad=@();$refs=0;$seen=@{}
$ids=@($by.Keys|Sort-Object)
for($i=0;$i -lt $ids.Count;$i+=16){
 $batch=@($ids[$i..([Math]::Min($i+15,$ids.Count-1))])
 $filter=[Uri]::EscapeDataString('in.('+($batch -join ',')+')')
 $uri=$project+'/rest/v1/platform_outputs?remotion_job_id='+$filter+'&select=id,remotion_job_id,render_status,output_status,final_file_url,studio_preview_url&limit=501'
 $phase='consumer_query'
 $response=Invoke-RestMethod -Uri $uri -Headers $headers -TimeoutSec 15
 $rows=@($response | Where-Object {$null -ne $_})
 $phase='consumer_bound'
 if($rows.Count -gt 500){throw 'consumer_bound'}
 foreach($r in $rows){
  $phase='consumer_identity'
  if(-not $r.id -or $r.remotion_job_id -cnotin $batch -or $seen.ContainsKey([string]$r.id)){throw 'consumer_identity'}
  $seen[[string]$r.id]=$true;$refs++
  $phase='consumer_state'
  $j=$by[$r.remotion_job_id]
  $final=[bool]$r.final_file_url;$preview=[bool]$r.studio_preview_url
  $ok=if($j.status -eq 'completed'){($r.render_status -ceq 'Rendered' -and $final -and $preview)}else{($r.render_status -ceq 'Failed' -and -not $final -and -not $preview)}
  if(-not $ok){
   $phase='consumer_media'
   $name=[string]$j.filename
   $exists=$false;$bytes=0
   if($name -cmatch '^[A-Za-z0-9][A-Za-z0-9_.-]{0,240}\.mp4$' -and -not $name.Contains('..')){
    $p=Join-Path (Join-Path $root 'out') $name
    if(Test-Path -LiteralPath $p -PathType Leaf){
     $item=Get-Item -LiteralPath $p
     if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0){$exists=$true;$bytes=$item.Length}
    }
   }
   $bad+=@{output_id=[string]$r.id;job_id=$j.jobId;terminal=$j.status;render_status=$r.render_status;output_status=$r.output_status;has_final=$final;has_preview=$preview;local_media_present=$exists;local_media_bytes=$bytes;job_updated=$j.updatedAt}
  }
 }
}
$phase='recheck'
$h2=Invoke-RestMethod 'http://127.0.0.1:3333/health' -TimeoutSec 15
$stable=(@($h2.remotionJobs|Where-Object {$_.status -in @('completed','failed')}|ForEach-Object {$_.jobId+'|'+$_.status+'|'+$_.updatedAt}|Sort-Object) -join ';') -ceq (@($jobs|ForEach-Object {$_.jobId+'|'+$_.status+'|'+$_.updatedAt}|Sort-Object) -join ';')
$out=@{schema='studio.4403.consumer-observation.1';read_only=$true;renderer_ok=$h2.ok;version=$h2.version;cap=$h2.remotionMaxConcurrent;fence_closed=$h2.admissionFence.admissionClosed;terminal_jobs=$jobs.Count;canonical_refs=$refs;inventory_stable=$stable;unsettled_count=$bad.Count;unsettled=$bad}
Write-Output ('HANDOFF4403_OBSERVATION='+($out|ConvertTo-Json -Depth 6 -Compress))
