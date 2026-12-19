# Full-length production-media replay on isolated scratch only.
param([Parameter(Mandatory=$true)][ValidateSet('probe','stage','single','dual','triple')][string]$Mode)
$ErrorActionPreference='Stop'
$phase='preflight'
$clock=[Diagnostics.Stopwatch]::StartNew()
$base='D:\Content Creation\ChicagoShining Pipeline'
$repo=Join-Path $base 'Source Control\SM-Pipeline-V2'
$rt=Join-Path $base 'Services\Remotion_Renderer'
$rr=Join-Path $base 'Services\pipeline-runner\service'
$source='43abd5b7240f56ecda4e7118ace04458aa9a2c36'
$runnerSource='9842bcb3479a51b6adc1bddc25ba687740a8b9a5'
$owner=[guid]::NewGuid().ToString('N')
$scratch=$null
$runnerLease=$false
$rendererLease=$false
$runnerAttempt=$false
$rendererAttempt=$false
$fixtureProc=$null
$success=$false
function Need([bool]$ok){if(!$ok){throw 'unverified'}}
function GetWork {Invoke-RestMethod -Uri 'http://127.0.0.1:3350/admin/workload' -Headers $rh -TimeoutSec 10}
function GetRender {Invoke-RestMethod -Uri 'http://127.0.0.1:3333/health' -TimeoutSec 10}
function ChangeGate([string]$url,[hashtable]$headers,[hashtable]$body){
 Invoke-RestMethod -Method POST -Uri $url -Headers $headers -ContentType 'application/json' -Body ($body|ConvertTo-Json -Compress) -TimeoutSec 10
}
function AssertIdle($w,$h,[bool]$fenced){
 Need ($w.ok -eq $true -and $w.enabled -eq $true -and $w.database_circuit_phase -ceq 'closed' -and $w.admission_paused -eq $false -and $w.smv1_maintenance_active -eq $fenced -and $w.active_jobs -eq 0 -and $w.queued_jobs -eq 0)
 foreach($scope in @('worker_heavy','smv1_drain','photo_group','transfer','ratio')){Need ($null -ne $w.active_resource_slots.$scope -and $w.active_resource_slots.$scope -eq 0)}
 Need ($h.ok -eq $true -and $h.remotionMaxConcurrent -eq 3 -and $h.remotionExecutionCapacity.enabled -eq $true -and $h.admissionFence.admissionClosed -eq $fenced -and $h.admissionFence.activeAcceptedOperations -eq 0)
 foreach($k in @('remotionActiveRenders','remotionInFlightJobs','remotionPreparingJobs','remotionQueuedRenders')){Need ($null -ne $h.$k -and $h.$k -eq 0)}
}
function AssertHeadroom {
 $c=Invoke-RestMethod -Uri 'http://127.0.0.1:3333/internal/render-capacity' -Headers $ah -TimeoutSec 10
 $m=$c.sample
 $age=([DateTimeOffset]::UtcNow-([DateTimeOffset]$m.sampledAtUtc)).TotalSeconds
 Need ($c.ok -eq $true -and $age -ge 0 -and $age -le 15 -and $null -ne $m.cpuBusy -and $m.logicalCpu -ge 6 -and $m.cpuBusy -ge 0 -and $m.cpuBusy -lt 0.8 -and $m.freeMemory -ge 10GB -and $m.freeDisk -ge 35GB -and $c.memory.cooldownActive -eq $false)
}
try {
 $phase='preflight_exact_source'
 $mf=Get-Content -LiteralPath (Join-Path $rt '.smv2-deployment.json') -Raw|ConvertFrom-Json
 $rm=Get-Content -LiteralPath (Join-Path $rr '.smv2-deployment.json') -Raw|ConvertFrom-Json
 Need ($mf.deployed_commit -ceq $source -and $rm.deployed_commit -ceq $runnerSource)
 $phase='preflight_admission_credentials'
 $cr=Get-Content -LiteralPath (Join-Path $rr '.env.remotion-housekeeping') -Raw|ConvertFrom-Json
 Need ($cr.version -eq 1 -and $cr.admission -cmatch '^[a-f0-9]{64}$')
 $ah=@{Authorization=('Bearer '+$cr.admission)}
 $line=@(Get-Content -LiteralPath (Join-Path $rr '.env')|Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
 Need ($line.Count -eq 1)
 $key=([string]($line[0] -split '=',2)[1]).Trim().Trim('"').Trim([char]39)
 Need ($key.Length -ge 24)
 $rh=@{'X-Pipeline-Secret'=$key}
 $phase='preflight_runner_health'
 $health=Invoke-RestMethod 'http://127.0.0.1:3350/health' -TimeoutSec 10
 Need ($health.ok -eq $true -and $health.studio_concurrent_render_trial -eq $true -and $health.supabase_pipeline_writes -eq $true -and $health.studio_write_source -ceq 'supabase')
 $phase='preflight_idle'
 AssertIdle (GetWork) (GetRender) $false
 $phase='preflight_headroom'
 AssertHeadroom
 if($Mode -eq 'probe'){$phase='preflight_complete';$success=$true;return}
 $phase='full_length_scratch_identity'
 $scratch=Join-Path $env:TEMP 'issue4403-fixture-8a17d7a70e1f41ea9912a64bc2b06003'
 $root=Join-Path $scratch 'services\remotion-renderer'
 $dep=Join-Path $root 'node_modules'
 $stageFile=Join-Path $scratch 'full-length-stage.json'
 $fixture=Join-Path $scratch 'fixture.cjs'
 $caseDir=Join-Path $scratch 'cases'
 $sourceRows=@(
 @{output=11776;job='job-20261211221404-92c56c37-fa51ebce005de551c0c5d6773e0dada2';sha='cd9f2c60a8463f48e6244d3a2dc92f69163eefc9abb1bc924cc5c1077d0bd0bc'},
 @{output=11777;job='job-20261211221622-1d70e97d-0747db1be6dd6f36473ecad6b330ae78';sha='67eff0d0ebd4c445014eddc1f47dd9418b0ed4bc0887e8b37c1d047b77810d96'},
 @{output=11779;job='job-20261211221846-ebc5ec54-b8e9ea908609a7b5833beaaa7111be96';sha='67eff0d0ebd4c445014eddc1f47dd9418b0ed4bc0887e8b37c1d047b77810d96'})
 function SafeDir([string]$p){Need ((Test-Path -LiteralPath $p -PathType Container) -and ((Get-Item -LiteralPath $p -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)}
 function SafeFile([string]$p){Need ((Test-Path -LiteralPath $p -PathType Leaf) -and ((Get-Item -LiteralPath $p -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)}
 function HashFile([string]$p){SafeFile $p;return (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant()}
 function InventoryBlob([byte[]]$data){
  $header=[Text.Encoding]::ASCII.GetBytes("blob $($data.Length)"+[char]0)
  $sha=[Security.Cryptography.SHA1]::Create()
  try{return ([BitConverter]::ToString($sha.ComputeHash([byte[]]($header+$data)))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
 }
 function VerifySource([bool]$patched){
  $entries=@(& git.exe -C $repo ls-tree -r --full-tree $source -- services/remotion-renderer)
  Need ($LASTEXITCODE -eq 0 -and $entries.Count -eq 55)
  $utf8=[Text.UTF8Encoding]::new($false,$true)
  foreach($entry in $entries){
   Need ($entry -cmatch '^100(644|755) blob ([0-9a-f]{40})\tservices/remotion-renderer/(.+)$')
   $expected=$Matches[2];$rel=$Matches[3]
   Need ($rel -notmatch '(^[\\/]|[:\x00-\x1f]|(^|[\\/])\.\.?([\\/]|$))')
   $file=$root
   foreach($part in ($rel -split '/')){$file=Join-Path $file $part;Need (((Get-Item -LiteralPath $file -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)}
   $bytes=[IO.File]::ReadAllBytes($file)
   $actual=InventoryBlob $bytes
   if($actual -cne $expected){
    Need ($rel -match '(?i)(^|/)(\.gitignore|\.prettierrc|Dockerfile)$|\.(md|js|mjs|json|ts|tsx|css)$')
    $v=$utf8.GetString($bytes);Need (!$v.Contains([char]0))
    $lf=$v.Replace(([string][char]13+[char]10),[string][char]10)
    if($patched -and $rel -ceq 'render-server.js'){
     $old="app.listen(PORT, '127.0.0.1',"
     Need ([regex]::Matches($lf,[regex]::Escape($old)).Count -eq 1)
     $lf=$lf.Replace($old,"app.listen(PORT, '0.0.0.0',")
    }
    if((InventoryBlob ($utf8.GetBytes($lf))) -cne $expected){throw ('inventory_mismatch:'+ $rel)}
   }
  }
 }
 if($Mode -eq 'stage'){
  Need (!(Test-Path -LiteralPath $scratch))
  [void](New-Item -ItemType Directory -Path $scratch)
  $zip=Join-Path $scratch 'renderer.zip'
  & git.exe -C $repo archive --format=zip "--output=$zip" $source services/remotion-renderer
  Need ($LASTEXITCODE -eq 0)
  Expand-Archive -LiteralPath $zip -DestinationPath $scratch
  SafeDir $root
  VerifySource $false
  $phase='full_length_dependencies'
  SafeDir (Join-Path $rt 'node_modules')
  & robocopy.exe (Join-Path $rt 'node_modules') $dep /E /XJ /MT:4 /R:0 /W:0 /NFL /NDL /NJH /NJS /NP | Out-Null
  Need ($LASTEXITCODE -lt 8)
  SafeDir $dep
  Need (@(Get-ChildItem -LiteralPath $dep -Directory -Force).Count -eq 272)
  foreach($p in @('.bin\remotion.cmd','@remotion\cli\package.json','remotion\package.json','express\package.json')){
   Need ((HashFile (Join-Path (Join-Path $rt 'node_modules') $p)) -ceq (HashFile (Join-Path $dep $p)))
  }
  $phase='full_length_stage_assets'
 Need ($clock.Elapsed.TotalSeconds -lt 165)
  [void](New-Item -ItemType Directory -Path $caseDir)
  [void](New-Item -ItemType Directory -Path (Join-Path $root 'job-assets'))
  [void](New-Item -ItemType Directory -Path (Join-Path $scratch 'tmp'))
  $caseEntries=@()
  foreach($row in $sourceRows){
   $job=$row.job
   $journalKey=[Security.Cryptography.SHA256]::Create()
   try{$name=([BitConverter]::ToString($journalKey.ComputeHash([Text.Encoding]::UTF8.GetBytes($job)))).Replace('-','').ToLowerInvariant()+'.json'}finally{$journalKey.Dispose()}
   $journal=Join-Path (Join-Path $rt 'selected-photo-terminal-journal-v1') $name
   SafeFile $journal
   $j=Get-Content -LiteralPath $journal -Raw|ConvertFrom-Json
   Need ($j.jobId -ceq $job -and $j.status -ceq 'completed' -and $j.artifact.sha256 -ceq $row.sha -and $j.artifact.bytes -eq 18821407)
   $pr=Join-Path (Join-Path $rt 'render-props') ($job+'.json')
   $prHash=HashFile $pr
   $props=Get-Content -LiteralPath $pr -Raw|ConvertFrom-Json
   Need ($props.durationInFrames -eq 1683 -and $props.width -eq 1080 -and $props.height -eq 1920 -and $props.fps -eq 30 -and $props.clips.Count -eq 10)
   $dest=Join-Path $caseDir ($row.output.ToString()+'.json')
   Copy-Item -LiteralPath $pr -Destination $dest
   Need ((HashFile $dest) -ceq $prHash -and (HashFile $pr) -ceq $prHash)
   $old=Join-Path (Join-Path $rt 'job-assets') $job
   SafeDir $old
   $new=Join-Path (Join-Path $root 'job-assets') $job
   [void](New-Item -ItemType Directory -Path $new)
   $items=@(Get-ChildItem -LiteralPath $old -Force)
   Need ($items.Count -eq 13)
   $files=@()
   foreach($item in $items){
    Need (!$item.PSIsContainer -and $item.Name -cmatch '^[A-Za-z0-9_. -]+$' -and $item.Name -notin @('.','..') -and $item.Length -gt 0)
    $h=HashFile $item.FullName
    $target=Join-Path $new $item.Name
    Copy-Item -LiteralPath $item.FullName -Destination $target
    Need ((HashFile $target) -ceq $h -and (HashFile $item.FullName) -ceq $h)
    $files+=@{name=$item.Name;sha256=$h;bytes=$item.Length}
   }
   $caseEntries+=@{output=$row.output;job=$job;propsSha256=$prHash;files=$files}
  }
  $server=Join-Path $root 'render-server.js'
  $raw=[IO.File]::ReadAllText($server)
  $old="app.listen(PORT, '0.0.0.0',"
  Need ([regex]::Matches($raw,[regex]::Escape($old)).Count -eq 1)
  [IO.File]::WriteAllText($server,$raw.Replace($old,"app.listen(PORT, '127.0.0.1',"),[Text.UTF8Encoding]::new($false))
  VerifySource $true
  Need ((HashFile $env:QA4403_PINNED_HARNESS) -ceq $env:QA4403_HARNESS_SHA256.ToLowerInvariant())
  Copy-Item -LiteralPath $env:QA4403_PINNED_HARNESS -Destination $fixture
  Need ((HashFile $fixture) -ceq $env:QA4403_HARNESS_SHA256.ToLowerInvariant())
  $stage=@{source=$source;cases=$caseEntries;harnessSha256=(HashFile $fixture)}
  [IO.File]::WriteAllText($stageFile,($stage|ConvertTo-Json -Depth 8 -Compress),[Text.UTF8Encoding]::new($false))
  Write-Output ('WINDOWS4403_FULL_STAGE='+(@{source=$source;outputs=@(11776,11777,11779);assets=39;frames=1683;stage_sha256=(HashFile $stageFile);production_writes=0;production_render_submissions=0}|ConvertTo-Json -Compress))
  $success=$true
  return
 }
 SafeDir $scratch;SafeDir $root;SafeDir $dep;SafeFile $stageFile;SafeFile $fixture
 VerifySource $true
 $stage=Get-Content -LiteralPath $stageFile -Raw|ConvertFrom-Json
 Need ($stage.source -ceq $source -and $stage.cases.Count -eq 3 -and (HashFile $fixture) -ceq $stage.harnessSha256 -and $stage.harnessSha256 -ceq $env:QA4403_HARNESS_SHA256.ToLowerInvariant())
 $n=@{single=1;dual=2;triple=3}[$Mode]
 $marker=Join-Path $scratch ('batch-'+$Mode+'.once')
 $stdout=Join-Path $scratch ('fixture-'+$Mode+'.stdout')
 $stderr=Join-Path $scratch ('fixture-'+$Mode+'.stderr')
 foreach($p in @($marker,$stdout,$stderr)){Need (!(Test-Path -LiteralPath $p))}
 $node=(Get-Command node.exe -CommandType Application).Source
 $phase='exclusive_gate'
 Need ($clock.Elapsed.TotalSeconds -lt 80)
 AssertIdle (GetWork) (GetRender) $false
 AssertHeadroom
 $runnerAttempt=$true
 $g=ChangeGate 'http://127.0.0.1:3350/admin/workload/smv1-maintenance' $rh @{action='begin';token=$owner}
 Need ($g.ok -eq $true)
 $runnerLease=$true
 $rendererAttempt=$true
 $g=ChangeGate 'http://127.0.0.1:3333/admin/admission-fence' $ah @{action='begin';owner=$owner}
 Need ($g.ok -eq $true)
 $rendererLease=$true
 AssertIdle (GetWork) (GetRender) $true
 AssertHeadroom
 Need (@(Get-CimInstance Win32_Process -Filter "Name='ffmpeg.exe' OR Name='ffprobe.exe'").Count -eq 0)
 $phase='fixture'
 Need ($clock.Elapsed.TotalSeconds -lt 70)
 $fd=[IO.File]::Open($marker,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None);$fd.Dispose()
 $env:QA4403_FULL_BATCH=[string]$n
 $env:QA4403_WINDOWS_ISOLATED='1'
 $env:QA4403_FIXTURE_ROOT=$root
 $fixtureArg='"'+$fixture+'"'
 $fixtureProc=Start-Process -FilePath $node -ArgumentList @($fixtureArg) -WorkingDirectory $scratch -RedirectStandardOutput $stdout -RedirectStandardError $stderr -WindowStyle Hidden -PassThru
 $retainedProcessHandle=$fixtureProc.Handle
 Need ($retainedProcessHandle -ne [IntPtr]::Zero)
 if(!$fixtureProc.WaitForExit(210000)){
  & taskkill.exe /PID $fixtureProc.Id /T /F | Out-Null
  throw 'fixture_timeout'
 }
 Get-Content -LiteralPath $stdout|Where-Object {$_ -match '^4403_(BATCH|MEDIA|HOST|CAPACITY_BLOCKED|FULL_LENGTH_PASS)='}
 # Windows PowerShell can lose ExitCode unless the process handle is retained.
 $fixtureProc.Refresh()
 $exitCode=$fixtureProc.ExitCode
 Write-Host ('WINDOWS4403_PROCESS_EXIT='+(@{pid=$fixtureProc.Id;has_exited=$fixtureProc.HasExited;exit_code=$exitCode}|ConvertTo-Json -Compress))
 if($null -eq $exitCode -or $exitCode -ne 0){throw 'fixture_not_accepted'}
 Need (@(Get-Content -LiteralPath $stdout|Where-Object {$_ -match '^4403_FULL_LENGTH_PASS='}).Count -eq 1)
 $phase='postflight'
 AssertIdle (GetWork) (GetRender) $true
 $success=$true
} catch {
 Write-Output ('WINDOWS4403_FIXTURE_FAILED='+$phase)
 if($_.Exception.Message -eq 'fixture_not_accepted'){Write-Host 'WINDOWS4403_EXIT_UNVERIFIED'}
 if($_.Exception.Message -match '^inventory_mismatch:[A-Za-z0-9_./-]+$'){Write-Output ('WINDOWS4403_INVENTORY_MISMATCH='+$_.Exception.Message)}
} finally {
 # Only release leases acquired by this invocation, never another owner's.
 $renderRelease=$false;$runnerRelease=$false
 if($rendererAttempt){try{$g=ChangeGate 'http://127.0.0.1:3333/admin/admission-fence' $ah @{action='end';owner=$owner};$renderRelease=($g.ok -eq $true)}catch{}}
 if($runnerAttempt){try{$g=ChangeGate 'http://127.0.0.1:3350/admin/workload/smv1-maintenance' $rh @{action='end';token=$owner};$runnerRelease=($g.ok -eq $true)}catch{}}
 $released=$false;$h=$null
 try{$h=GetRender;$w=GetWork;$released=($h.ok -eq $true -and $w.ok -eq $true -and !$h.admissionFence.admissionClosed -and !$w.smv1_maintenance_active)}catch{}
 Write-Output ('WINDOWS4403_POSTFLIGHT='+(@{fixture_success=$success;mode=$Mode;phase=$phase;renderer_lease_acquired=$rendererLease;runner_lease_acquired=$runnerLease;renderer_release=$renderRelease;runner_release=$runnerRelease;normal_admission=$released;cap=$h.remotionMaxConcurrent;production_writes=0;production_render_submissions=0;production_restarts=0;scratch_retained=([bool]$scratch)}|ConvertTo-Json -Compress))
 if($Mode -in @('probe','stage')){if(!$success -or !$released){exit 1}}elseif(!$success -or !$released -or !$renderRelease -or !$runnerRelease){exit 1}
}
