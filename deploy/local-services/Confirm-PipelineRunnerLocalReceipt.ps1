<#
.SYNOPSIS
  Read-only owner-local Runner deployment evidence. No service changes,
  job submissions, ACL changes, or GitHub deployment status writes.
#>
[CmdletBinding()]
param(
  [string]$Commit,
  [string]$ExpectedInventoryDigest,
  [string]$ObservationChallenge,
  [string]$PipelineRoot='D:\Content Creation\ChicagoShining Pipeline',
  [switch]$SelfTest
)
$ErrorActionPreference='Stop'
$phase='initial'
function BlobHash([byte[]]$Bytes) {
  $header=[Text.Encoding]::ASCII.GetBytes("blob $($Bytes.Length)"+[char]0)
  $sha=[Security.Cryptography.SHA1]::Create()
  try { return ([BitConverter]::ToString($sha.ComputeHash([byte[]]($header+$Bytes)))).Replace('-','').ToLowerInvariant() }
  finally { $sha.Dispose() }
}
function BlobMatches([byte[]]$Bytes,[string]$Expected,[string]$Relative) {
  if($Expected -cnotmatch '^[a-f0-9]{40}$'){return $false}
  if((BlobHash $Bytes) -ceq $Expected){return $true}
  # Permit Windows CRLF conversion only for known text types.
  if($Relative -notmatch '(?i)(\.(py|pyw|txt|json|md|ini|cfg|yaml|yml|toml|csv|bat|cmd|ps1|sh|sql|html|css|js|mjs|ts|xml)$|(^|[\\/])Dockerfile$)'){return $false}
  try{
    $utf8=[Text.UTF8Encoding]::new($false,$true)
    $s=$utf8.GetString($Bytes)
    if($s.Contains([char]0)){return $false}
    return ((BlobHash ($utf8.GetBytes($s.Replace(([string][char]13+[char]10),[string][char]10)))) -ceq $Expected)
  }catch{return $false}
}
function SafeRelative([string]$Relative){
  return (-not [string]::IsNullOrWhiteSpace($Relative) -and $Relative -notmatch '(^[\\/]|[:\x00-\x1f]|(^|[\\/])\.\.?([\\/]|$)|[\\/]{2})')
}
function Deployable([string]$Relative){
  if(-not (SafeRelative $Relative)){throw 'unsafe_relative'}
  $r=$Relative.Replace('/','\')
  $name=[IO.Path]::GetFileName($r)
  if(($r -split '\\',2)[0] -in @('.venv','venv','__pycache__','logs','tmp','temp')){return $false}
  if($name -in @('.gitignore','.env.example','README.md')){return $false}
  if($name -match '(?i)^\.env($|\.)|^(client[_-]?secret|credentials|oauth[_-]?credentials|oauth[_-]?token|token|refresh[_-]?token).*\.json$|\.(pem|key|pfx|p12|crt|cer)$'){throw 'secret_source'}
  return $true
}
function SafeFile([string]$Root,[string]$Relative){
  if(-not (SafeRelative $Relative)){throw 'unsafe_relative'}
  $path=$Root
  foreach($part in ($Relative -split '[\\/]')){
    $path=Join-Path $path $part
    $item=Get-Item -LiteralPath $path -Force
    if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw 'reparse_point'}
  }
  if(-not (Test-Path -LiteralPath $path -PathType Leaf)){throw 'missing_file'}
  return $path
}
function Require([bool]$Condition){if(-not $Condition){throw 'verification_failed'}}
if($SelfTest){
  $lf=[Text.Encoding]::UTF8.GetBytes("hello"+[char]10)
  $crlf=[Text.Encoding]::UTF8.GetBytes("hello"+[char]13+[char]10)
  $hash=BlobHash $lf
  Require ($hash -ceq 'ce013625030ba8dba906f756967f9e9ca394464a')
  Require (BlobMatches $crlf $hash 'sample.py')
  Require (-not (BlobMatches $crlf $hash 'sample.bin'))
  Require (-not (BlobMatches ([Text.Encoding]::UTF8.GetBytes('changed')) $hash 'sample.py'))
  Require (-not (SafeRelative '..\outside.py'))
  Require (-not (SafeRelative 'C:\outside.py'))
  Require (-not (Deployable '.venv\Scripts\python.exe'))
  Require (-not (Deployable '.env.example'))
  Require (Deployable 'r4\processor.py')
  $rejected=$false
  try{[void](Deployable '.env')}catch{$rejected=$true}
  Require $rejected
  Write-Output 'RUNNER3396_RECEIPT_SELF_TEST=PASS'
  return
}
try{
  $phase='authority'
  Require ($Commit -cmatch '^[a-f0-9]{40}$' -and $ExpectedInventoryDigest -cmatch '^[a-f0-9]{64}$' -and $ObservationChallenge -cmatch '^[0-9]{8,20}:[0-9]{8,20}$')
  $id=[Security.Principal.WindowsIdentity]::GetCurrent()
  $principal=[Security.Principal.WindowsPrincipal]::new($id)
  Require ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator))
  $repo=Join-Path $PipelineRoot 'Source Control\SM-Pipeline-V2'
  $runtime=Join-Path $PipelineRoot 'Services\pipeline-runner\service'
  function GitRead([string[]]$Arguments){
    $result=@(& git.exe --no-pager -C $repo @Arguments)
    if($LASTEXITCODE -ne 0){throw 'git_read_failed'}
    return $result
  }
  $resolved=@(GitRead @('rev-parse',($Commit+'^{commit}')))
  Require ($resolved.Count -eq 1 -and $resolved[0] -ceq $Commit)
  & git.exe -C $repo merge-base --is-ancestor $Commit origin/main
  Require ($LASTEXITCODE -eq 0)
  $phase='manifest'
  $manifestPath=SafeFile $runtime '.smv2-deployment.json'
  $manifest=Get-Content -LiteralPath $manifestPath -Raw|ConvertFrom-Json
  Require ($manifest.schema_version -eq 1 -and $manifest.service -ceq 'pipeline-runner' -and $manifest.deployed_commit -ceq $Commit -and $manifest.runtime_path -ieq $runtime)
  $expected=@{}
  foreach($line in @(GitRead @('ls-tree','-r','--full-tree',$Commit,'--','services/pipeline-runner'))){
    if($line -cnotmatch '^100(644|755) blob ([0-9a-f]{40})\tservices/pipeline-runner/(.+)$'){throw 'tree_entry'}
    $blob=$Matches[2];$rel=$Matches[3].Replace('/','\')
    if(-not (Deployable $rel)){continue}
    if($expected.ContainsKey($rel)){throw 'duplicate_tree_path'}
    $expected[$rel]=$blob
  }
  $qualification=@('issue3159-predue-evidence.py','issue3096-historical-qualify.py')
  foreach($name in $qualification){
    $blob=@(GitRead @('rev-parse',($Commit+':repair/scripts/'+$name)))
    Require ($blob.Count -eq 1 -and $blob[0] -cmatch '^[a-f0-9]{40}$')
    $expected['qualification_runtime\'+$name]=$blob[0]
  }
  $generated='qualification_runtime\source-manifest.json'
  Require (-not $expected.ContainsKey($generated))
  $expected[$generated]=''
  $seen=@{}
  foreach($entry in @($manifest.managed_files)){
    $rel=([string]$entry).Replace('/','\')
    if(-not (SafeRelative $rel) -or $seen.ContainsKey($rel) -or -not $expected.ContainsKey($rel)){throw 'inventory_mismatch'}
    $seen[$rel]=$true
  }
  Require ($seen.Count -eq $expected.Count -and $seen.Count -gt 3)
  $phase='managed_source'
  $verified=0
  foreach($rel in $expected.Keys){
    $path=SafeFile $runtime $rel
    if($rel -eq $generated){continue}
    Require (BlobMatches ([IO.File]::ReadAllBytes($path)) $expected[$rel] $rel)
    $verified++
  }
  $phase='inventory_digest'
  $paths=[string[]]@($expected.Keys|Where-Object {$_ -ne $generated}|ForEach-Object {$_.Replace('\','/')})
  [Array]::Sort($paths,[StringComparer]::Ordinal)
  $lines=@(foreach($rel in $paths){$rel+[char]9+$expected[$rel.Replace('/','\')]})
  $sha256=[Security.Cryptography.SHA256]::Create()
  try{
    $inventoryDigest=([BitConverter]::ToString($sha256.ComputeHash([Text.Encoding]::UTF8.GetBytes(($lines -join [char]10)+[char]10)))).Replace('-','').ToLowerInvariant()
  }finally{$sha256.Dispose()}
  Require ($inventoryDigest -ceq $ExpectedInventoryDigest)
  $phase='generated_qualification'
  $q=Get-Content -LiteralPath (SafeFile $runtime $generated) -Raw|ConvertFrom-Json
  Require ($q.schema_version -eq 1 -and $q.source_commit -ceq $Commit)
  foreach($name in $qualification){
    $actual=(Get-FileHash -LiteralPath (SafeFile $runtime ('qualification_runtime\'+$name)) -Algorithm SHA256).Hash.ToLowerInvariant()
    Require ($q.sha256.$name -ceq $actual)
  }
  function Marker([string]$path,[string]$value){
    if(@(GitRead @('ls-tree',$Commit,'--',$path)).Count -eq 0){return $false}
    $data=@(GitRead @('show',($Commit+':'+$path))) -join [Environment]::NewLine
    return ($data.Trim() -ceq $value)
  }
  $enabled=(Marker 'deploy/3159-predue-durable-heartbeat-enabled.txt' '3159-durable-heartbeat-v1') -and (Marker 'deploy/3159-predue-qualification-enabled.txt' '3159-predue-correction-v1')
  $catchup=$enabled -and (Marker 'deploy/3159-local-qualification-catchup-enabled.txt' '3159-local-catchup-v1')
  Require ($q.qualification_enabled -is [bool] -and $q.qualification_enabled -eq $enabled -and $q.local_catchup_enabled -is [bool] -and $q.local_catchup_enabled -eq $catchup)
  $phase='listener_identity'
  $ids=@(Get-NetTCPConnection -LocalPort 3350 -State Listen|Select-Object -ExpandProperty OwningProcess -Unique)
  Require ($ids.Count -eq 1)
  $p=Get-CimInstance Win32_Process -Filter "ProcessId=$($ids[0])"
  Require ($null -ne $p)
  $parent=Get-CimInstance Win32_Process -Filter "ProcessId=$($p.ParentProcessId)"
  Require ($null -ne $parent)
  $venv=Join-Path $runtime '.venv\Scripts\python.exe'
  $appArg='(^|[\\/\s"])app\.py([\s"]|$)'
  $a=Invoke-CimMethod -InputObject $p -MethodName GetOwner
  $b=Invoke-CimMethod -InputObject $parent -MethodName GetOwner
  Require ($p.Name -ieq 'python.exe' -and $p.ExecutablePath -and $p.CommandLine -match $appArg -and $parent.Name -ieq 'python.exe' -and $parent.ExecutablePath -ieq $venv -and $parent.CommandLine -match $appArg -and $parent.CreationDate -le $p.CreationDate -and $parent.SessionId -eq $p.SessionId -and $a.ReturnValue -eq 0 -and $b.ReturnValue -eq 0 -and $a.User -ieq $b.User -and $a.Domain -ieq $b.Domain -and ($a.Domain+'\'+$a.User) -ieq $id.Name)
  $phase='health'
  $config=Get-Content -LiteralPath (SafeFile $runtime 'config.py') -Raw
  Require ($config -match 'PIPELINE_RUNNER_CODE_VERSION\s*=\s*"([^"]+)"')
  $version=$Matches[1]
  foreach($url in @('http://127.0.0.1:3350/health','https://pipeline.chicagoshining.com/health')){
    $h=Invoke-RestMethod -Uri $url -Headers @{'Cache-Control'='no-cache'} -TimeoutSec 15
    Require ($h.ok -eq $true -and $h.version -ceq $version -and $h.studio_concurrent_render_trial -eq $true -and $h.studio_concurrent_render_claim_protocol -eq 1 -and $h.supabase_pipeline_writes -eq $true -and $h.workload_governor_enabled -eq $true -and $h.recovery_read_only -eq $false -and $h.recovery_producer_only_enabled -eq $false -and $h.airtable_activity.ok -eq $true -and $h.airtable_activity.any_read -eq $false -and $h.airtable_activity.any_write -eq $false)
    foreach($key in @('studio_write_source','studio_phase6_write_source','studio_runner_output_read_source','studio_runner_content_read_source')){Require ($h.$key -ceq 'supabase')}
  }
  $phase='identity_recheck'
  $ids2=@(Get-NetTCPConnection -LocalPort 3350 -State Listen|Select-Object -ExpandProperty OwningProcess -Unique)
  $p2=Get-CimInstance Win32_Process -Filter "ProcessId=$($p.ProcessId)"
  $parent2=Get-CimInstance Win32_Process -Filter "ProcessId=$($parent.ProcessId)"
  Require ($ids2.Count -eq 1 -and $ids2[0] -eq $ids[0] -and $p2.CreationDate -eq $p.CreationDate -and $p2.ParentProcessId -eq $parent.ProcessId -and $parent2.CreationDate -eq $parent.CreationDate -and $parent2.ExecutablePath -ieq $venv)
  $manifest2=Get-Content -LiteralPath $manifestPath -Raw|ConvertFrom-Json
  Require ($manifest2.deployed_commit -ceq $Commit -and $manifest2.deployed_at_utc -ceq $manifest.deployed_at_utc)
  $out=@{schema='studio.3396.owner-local-evidence.1';commit=$Commit;version=$version;manifest_utc=$manifest.deployed_at_utc;observed_utc=[DateTime]::UtcNow.ToString('o');managed_blobs_verified=$verified;inventory_digest=$inventoryDigest;observation_challenge=$ObservationChallenge;generated_qualification_verified=$true;listener_pid=[int]$p.ProcessId;launcher_pid=[int]$parent.ProcessId;session=[int]$p.SessionId;listener_created_utc=$p.CreationDate.ToUniversalTime().ToString('o');launcher_created_utc=$parent.CreationDate.ToUniversalTime().ToString('o');owner_identity_verified=$true;local_public_health_verified=$true;read_only=$true;status_authorized=$false}
  Write-Output ('RUNNER3396_LOCAL_EVIDENCE='+($out|ConvertTo-Json -Compress))
}catch{throw ('RUNNER3396_LOCAL_EVIDENCE_FAILED phase='+$phase)}
