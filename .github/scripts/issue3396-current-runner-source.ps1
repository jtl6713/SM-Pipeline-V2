$ErrorActionPreference='Stop'
$phase='authority'
trap {Write-Output ('RUNNER3396_CURRENT_SOURCE_ERROR='+$phase);exit 1}
$commit='ef1bf617643a3063d4c8b05988714cfdbe0586be'
$priorCommit='9842bcb3479a51b6adc1bddc25ba687740a8b9a5'
$base='D:\Content Creation\ChicagoShining Pipeline'
$repo=Join-Path $base 'Source Control\SM-Pipeline-V2'
$root=Join-Path $base 'Services\pipeline-runner\service'
function Need([bool]$ok){if(-not $ok){throw 'verification_failed'}}
function GitRead([string[]]$argv){$out=@(& git.exe --no-pager -C $repo @argv);Need ($LASTEXITCODE -eq 0);return $out}
function SafeFile([string]$rel){
  Need ($rel -notmatch '(^[\\/]|[:\x00-\x1f]|(^|[\\/])\.\.?([\\/]|$)|[\\/]{2})')
  $p=$root
  foreach($part in ($rel -split '[\\/]')){
    $p=Join-Path $p $part
    Need (((Get-Item -LiteralPath $p -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)
  }
  Need (Test-Path -LiteralPath $p -PathType Leaf)
  return $p
}
function Hash([byte[]]$b,[string]$algorithm){
  $h=[Security.Cryptography.HashAlgorithm]::Create($algorithm)
  try{return ([BitConverter]::ToString($h.ComputeHash($b))).Replace('-','').ToLowerInvariant()}finally{$h.Dispose()}
}
function Blob([byte[]]$b){return (Hash ([byte[]]([Text.Encoding]::ASCII.GetBytes("blob $($b.Length)"+[char]0)+$b)) 'SHA1')}
function VerifyBlob([string]$rel,[string]$expected){
  $bytes=[IO.File]::ReadAllBytes((SafeFile $rel))
  if((Blob $bytes) -ceq $expected){return}
  Need ($rel -match '(?i)(\.(py|pyw|txt|json|md|ini|cfg|yaml|yml|toml|csv|bat|cmd|ps1|sh|sql|html|css|js|mjs|ts|xml)$|(^|/)Dockerfile$)')
  $utf=[Text.UTF8Encoding]::new($false,$true)
  $s=$utf.GetString($bytes)
  Need (-not $s.Contains([char]0))
  Need ((Blob ($utf.GetBytes($s.Replace(([string][char]13+[char]10),[string][char]10)))) -ceq $expected)
}
& git.exe -C $repo merge-base --is-ancestor $commit origin/main
Need ($LASTEXITCODE -eq 0)
$phase='inventory'
$m=Get-Content -LiteralPath (SafeFile '.smv2-deployment.json') -Raw|ConvertFrom-Json
Need ($m.schema_version -eq 1 -and $m.service -ceq 'pipeline-runner' -and ($m.deployed_commit -ceq $priorCommit -or $m.deployed_commit -ceq $commit) -and $m.runtime_path -ieq $root)
$recordedCommit=[string]$m.deployed_commit
$receiptHash=(Get-FileHash -LiteralPath (SafeFile '.smv2-deployment.json') -Algorithm SHA256).Hash
$expected=@{}
foreach($line in @(GitRead @('ls-tree','-r','--full-tree',$commit,'--','services/pipeline-runner'))){
  Need ($line -cmatch '^100(644|755) blob ([0-9a-f]{40})\tservices/pipeline-runner/(.+)$')
  $blob=$Matches[2];$rel=$Matches[3];$name=($rel -split '/')[-1]
  if(($rel -split '/')[0] -in @('.venv','venv','__pycache__','logs','tmp','temp') -or $name -in @('.gitignore','.env.example','README.md')){continue}
  Need ($name -notmatch '(?i)^\.env($|\.)|^(client[_-]?secret|credentials|oauth[_-]?credentials|oauth[_-]?token|token|refresh[_-]?token).*\.json$|\.(pem|key|pfx|p12|crt|cer)$')
  Need (-not $expected.ContainsKey($rel));$expected[$rel]=$blob
}
$names=@('issue3159-predue-evidence.py','issue3096-historical-qualify.py')
foreach($name in $names){
  $sha=@(GitRead @('rev-parse',($commit+':repair/scripts/'+$name)))
  Need ($sha.Count -eq 1 -and $sha[0] -cmatch '^[a-f0-9]{40}$')
  $expected['qualification_runtime/'+$name]=$sha[0]
}
$gen='qualification_runtime/source-manifest.json'
Need (-not $expected.ContainsKey($gen))
$seen=@{}
foreach($entry in @($m.managed_files)){
  $rel=([string]$entry).Replace('\','/')
  Need (-not $seen.ContainsKey($rel) -and ($rel -ceq $gen -or $expected.ContainsKey($rel)))
  $seen[$rel]=$true
}
Need ($seen.Count -eq ($expected.Count+1) -and $seen.ContainsKey($gen))
$phase='blobs'
$paths=[string[]]@($expected.Keys)
[Array]::Sort($paths,[StringComparer]::Ordinal)
$lines=@(foreach($rel in $paths){VerifyBlob $rel $expected[$rel];$rel+[char]9+$expected[$rel]})
$digest=Hash ([Text.Encoding]::UTF8.GetBytes(($lines -join [char]10)+[char]10)) 'SHA256'
$phase='generated'
$q=Get-Content -LiteralPath (SafeFile $gen) -Raw|ConvertFrom-Json
Need ($q.schema_version -eq 1 -and $q.source_commit -ceq $commit)
foreach($name in $names){
  $actual=(Get-FileHash -LiteralPath (SafeFile ('qualification_runtime/'+$name)) -Algorithm SHA256).Hash.ToLowerInvariant()
  Need ($q.sha256.$name -ceq $actual)
}
function Marker([string]$path,[string]$value){
  if(@(GitRead @('ls-tree',$commit,'--',$path)).Count -eq 0){return $false}
  return ((@(GitRead @('show',($commit+':'+$path))) -join [char]10).Trim() -ceq $value)
}
$enabled=(Marker 'deploy/3159-predue-durable-heartbeat-enabled.txt' '3159-durable-heartbeat-v1') -and (Marker 'deploy/3159-predue-qualification-enabled.txt' '3159-predue-correction-v1')
$catchup=$enabled -and (Marker 'deploy/3159-local-qualification-catchup-enabled.txt' '3159-local-catchup-v1')
Need ($q.qualification_enabled -is [bool] -and $q.qualification_enabled -eq $enabled -and $q.local_catchup_enabled -is [bool] -and $q.local_catchup_enabled -eq $catchup)
$phase='identity_observation'
$task=Get-ScheduledTaskInfo -TaskName 'SM-Pipeline Runner Limited Start' -TaskPath '\' -ErrorAction Stop
Need ($task.LastTaskResult -eq 0)
$ids=@(Get-NetTCPConnection -LocalPort 3350 -State Listen|Select-Object -ExpandProperty OwningProcess -Unique)
Need ($ids.Count -eq 1)
$p=Get-CimInstance Win32_Process -Filter "ProcessId=$($ids[0])"
$parent=Get-CimInstance Win32_Process -Filter "ProcessId=$($p.ParentProcessId)"
Need ($p.Name -ieq 'python.exe' -and $parent.Name -ieq 'python.exe' -and $parent.CreationDate -le $p.CreationDate -and $parent.SessionId -eq $p.SessionId -and $p.SessionId -eq 0 -and $p.CreationDate -ge $task.LastRunTime.AddSeconds(-2))
$phase='health'
foreach($url in @('http://127.0.0.1:3350/health','https://pipeline.chicagoshining.com/health')){
  $h=Invoke-RestMethod -Uri $url -Headers @{'Cache-Control'='no-cache'} -TimeoutSec 15
  Need ($h.ok -eq $true -and $h.version -ceq '2026-12-12-empty-port-start-4498' -and $h.studio_concurrent_render_trial -eq $true -and $h.studio_concurrent_render_claim_protocol -eq 1 -and $h.supabase_pipeline_writes -eq $true -and $h.workload_governor_enabled -eq $true -and $h.recovery_read_only -eq $false -and $h.recovery_producer_only_enabled -eq $false)
  foreach($k in @('studio_write_source','studio_phase6_write_source','studio_runner_output_read_source','studio_runner_content_read_source')){Need ($h.$k -ceq 'supabase')}
}
$phase='recheck'
$after=@(Get-NetTCPConnection -LocalPort 3350 -State Listen|Select-Object -ExpandProperty OwningProcess -Unique)
$p2=Get-CimInstance Win32_Process -Filter "ProcessId=$($p.ProcessId)"
$pp2=Get-CimInstance Win32_Process -Filter "ProcessId=$($parent.ProcessId)"
$m2=Get-Content -LiteralPath (SafeFile '.smv2-deployment.json') -Raw|ConvertFrom-Json
Need ($after.Count -eq 1 -and $after[0] -eq $ids[0] -and $p2.CreationDate -eq $p.CreationDate -and $p2.ParentProcessId -eq $parent.ProcessId -and $pp2.CreationDate -eq $parent.CreationDate -and $m2.deployed_commit -ceq $recordedCommit -and (Get-FileHash -LiteralPath (SafeFile '.smv2-deployment.json') -Algorithm SHA256).Hash -ceq $receiptHash -and $m2.deployed_at_utc -ceq $m.deployed_at_utc)
$out=@{schema='studio.3396.current-source-evidence.1';commit=$commit;recorded_receipt_commit=$recordedCommit;task_result=0;task_run_utc=$task.LastRunTime.ToUniversalTime().ToString('o');managed_blobs_verified=$expected.Count;inventory_digest=$digest;generated_qualification_verified=$true;listener_pid=[int]$p.ProcessId;launcher_pid=[int]$parent.ProcessId;listener_created_utc=$p.CreationDate.ToUniversalTime().ToString('o');launcher_created_utc=$parent.CreationDate.ToUniversalTime().ToString('o');session=[int]$p.SessionId;manifest_utc=$m.deployed_at_utc;observed_utc=[DateTime]::UtcNow.ToString('o');local_public_health_verified=$true;privileged_identity_verified=$false;read_only=$true;status_authorized=$false}
Write-Output ('RUNNER3396_CURRENT_SOURCE_EVIDENCE='+($out|ConvertTo-Json -Compress))
