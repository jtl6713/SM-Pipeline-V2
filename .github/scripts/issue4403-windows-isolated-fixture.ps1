# Controlled non-publishing isolated renderer fixture. Never restart a production service.
$ErrorActionPreference='Stop'
$phase='preflight'
$clock=[Diagnostics.Stopwatch]::StartNew()
$base='D:\Content Creation\ChicagoShining Pipeline'
$repo=Join-Path $base 'Source Control\SM-Pipeline-V2'
$rt=Join-Path $base 'Services\Remotion_Renderer'
$rr=Join-Path $base 'Services\pipeline-runner\service'
$source='43abd5b7240f56ecda4e7118ace04458aa9a2c36'
$runnerSource='541af3f9fff23cb183e5798c32e48a7ff0708440'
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
 $mf=Get-Content -LiteralPath (Join-Path $rt '.smv2-deployment.json') -Raw|ConvertFrom-Json
 $rm=Get-Content -LiteralPath (Join-Path $rr '.smv2-deployment.json') -Raw|ConvertFrom-Json
 Need ($mf.deployed_commit -ceq $source -and $rm.deployed_commit -ceq $runnerSource)
 $cr=Get-Content -LiteralPath (Join-Path $rr '.env.remotion-housekeeping') -Raw|ConvertFrom-Json
 Need ($cr.version -eq 1 -and $cr.admission -cmatch '^[a-f0-9]{64}$')
 $ah=@{Authorization=('Bearer '+$cr.admission)}
 $line=@(Get-Content -LiteralPath (Join-Path $rr '.env')|Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
 Need ($line.Count -eq 1)
 $key=([string]($line[0] -split '=',2)[1]).Trim().Trim('"').Trim([char]39)
 Need ($key.Length -ge 24)
 $rh=@{'X-Pipeline-Secret'=$key}
 $health=Invoke-RestMethod 'http://127.0.0.1:3350/health' -TimeoutSec 10
 Need ($health.ok -eq $true -and $health.studio_concurrent_render_trial -eq $true -and $health.supabase_pipeline_writes -eq $true -and $health.studio_write_source -ceq 'supabase')
 AssertIdle (GetWork) (GetRender) $false
 AssertHeadroom
 $phase='staged_identity'
 # The original attempt failed before launch. Reuse only the independently
 # verified scratch tree; do not repeat copying or create a second fixture.
 $stamp=[DateTimeOffset]::Parse('2026-12-11T19:44:00.6846736Z').UtcDateTime
 $dirs=@(Get-ChildItem -LiteralPath $env:TEMP -Directory -Force|Where-Object {$_.Name -cmatch '^issue4403-fixture-[a-f0-9]{32}$' -and $_.CreationTimeUtc -eq $stamp})
 Need ($dirs.Count -eq 1 -and (($dirs[0].Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0))
 $scratch=$dirs[0].FullName
 $root=Join-Path $scratch 'services\remotion-renderer'
 $dep=Join-Path $root 'node_modules'
 foreach($p in @((Join-Path $scratch 'services'),$root,$dep)){
  Need ((Test-Path -LiteralPath $p -PathType Container) -and (((Get-Item -LiteralPath $p -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0))
 }
 foreach($p in @('fixture.cjs','fixture.stdout','fixture.stderr','tmp')){Need (!(Test-Path -LiteralPath (Join-Path $scratch $p)))}
 $phase='source_inventory'
 $entries=@(& git.exe -C $repo ls-tree -r --full-tree $source -- services/remotion-renderer)
 Need ($LASTEXITCODE -eq 0 -and $entries.Count -eq 55)
 $prefix='services/remotion-renderer/'
 foreach($entry in $entries){
  Need ($entry -cmatch '^100(644|755) blob ([0-9a-f]{40})\tservices/remotion-renderer/(.+)$')
  $expected=$Matches[2];$rel=$Matches[3]
  Need ($rel -notmatch '(^[\\/]|[:\x00-\x1f]|(^|[\\/])\.\.?([\\/]|$))')
  $f=$root
  foreach($part in ($rel -split '/')){
   $f=Join-Path $f $part
   Need (((Get-Item -LiteralPath $f -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0)
  }
  # Git archive on this Windows host converts the 55 tracked text blobs to CRLF.
  # Accept exact bytes or exact strict UTF-8 CRLF->LF Git blob only; no broad filters.
  $bytes=[IO.File]::ReadAllBytes($f)
  function InventoryBlob([byte[]]$data){
   $header=[Text.Encoding]::ASCII.GetBytes("blob $($data.Length)"+[char]0)
   $sha=[Security.Cryptography.SHA1]::Create()
   try{return ([BitConverter]::ToString($sha.ComputeHash([byte[]]($header+$data)))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
  }
  $actual=InventoryBlob $bytes
  if($actual -cne $expected){
   Need ($rel -match '(?i)(^|/)(\.gitignore|\.prettierrc|Dockerfile)$|\.(md|js|mjs|json|ts|tsx|css)$')
   $utf8=[Text.UTF8Encoding]::new($false,$true)
   $value=$utf8.GetString($bytes)
   Need (!$value.Contains([char]0))
   $lf=$value.Replace(([string][char]13+[char]10),[string][char]10)
   if((InventoryBlob ($utf8.GetBytes($lf))) -cne $expected){throw ('inventory_mismatch:'+ $rel)}
  }
 }
 $phase='staged_dependencies'
 Need (@(Get-ChildItem -LiteralPath $dep -Directory -Force).Count -eq 272)
 foreach($p in @('.bin\remotion.cmd','@remotion\cli\package.json','remotion\package.json','express\package.json')){
  $a=Join-Path (Join-Path $rt 'node_modules') $p;$b=Join-Path $dep $p
  Need ((Test-Path -LiteralPath $b -PathType Leaf) -and (Get-FileHash -LiteralPath $a).Hash -ceq (Get-FileHash -LiteralPath $b).Hash)
 }
 Write-Host ('WINDOWS4403_STAGED_SOURCE_VERIFIED='+(@{managed_blobs=$entries.Count;dependency_directories=272;source_commit=$source;stage_reused=$true}|ConvertTo-Json -Compress))
 $node=(Get-Command node.exe -CommandType Application).Source
 $fixture=Join-Path $scratch 'fixture.cjs'
 # Wrapper injects the exact reviewed file as a separate scratch input.
 Copy-Item -LiteralPath $env:QA4403_PINNED_HARNESS -Destination $fixture
 Need ((Get-FileHash $fixture).Hash -ceq $env:QA4403_HARNESS_SHA256)
 # Bind the scratch service to loopback, not the production network.
 $server=Join-Path $root 'render-server.js'
 $raw=[IO.File]::ReadAllText($server)
 $old="app.listen(PORT, '0.0.0.0',"
 Need ([regex]::Matches($raw,[regex]::Escape($old)).Count -eq 1)
 [IO.File]::WriteAllText($server,$raw.Replace($old,"app.listen(PORT, '127.0.0.1',"),[Text.UTF8Encoding]::new($false))
 New-Item -ItemType Directory -Path (Join-Path $scratch 'tmp')|Out-Null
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
 Need ($clock.Elapsed.TotalSeconds -lt 115)
 $env:QA4403_WINDOWS_ISOLATED='1'
 $env:QA4403_FIXTURE_ROOT=$root
 $stdout=Join-Path $scratch 'fixture.stdout'
 $stderr=Join-Path $scratch 'fixture.stderr'
 $fixtureArg='"'+$fixture+'"'
 $fixtureProc=Start-Process -FilePath $node -ArgumentList @($fixtureArg) -WorkingDirectory $scratch -RedirectStandardOutput $stdout -RedirectStandardError $stderr -WindowStyle Hidden -PassThru
 if(!$fixtureProc.WaitForExit(120000)){
  & taskkill.exe /PID $fixtureProc.Id /T /F | Out-Null
  throw 'fixture_timeout'
 }
 Get-Content -LiteralPath $stdout|Where-Object {$_ -match '^4403_(BATCH|MEDIA|HOST|CAPACITY_BLOCKED|ISOLATED_TRIPLE_PASS|ADAPTIVE_PARTIAL)='}
 if($fixtureProc.ExitCode -ne 0){throw 'fixture_not_accepted'}
 Need (@(Get-Content -LiteralPath $stdout|Where-Object {$_ -match '^4403_ISOLATED_TRIPLE_PASS='}).Count -eq 1)
 $phase='postflight'
 AssertIdle (GetWork) (GetRender) $true
 $success=$true
} catch {
 Write-Host ('WINDOWS4403_FIXTURE_FAILED='+$phase)
 if($_.Exception.Message -match '^inventory_mismatch:[A-Za-z0-9_./-]+
} finally {
 # Only release leases acquired by this invocation, never another owner's.
 $renderRelease=$false;$runnerRelease=$false
 if($rendererAttempt){try{$g=ChangeGate 'http://127.0.0.1:3333/admin/admission-fence' $ah @{action='end';owner=$owner};$renderRelease=($g.ok -eq $true)}catch{}}
 if($runnerAttempt){try{$g=ChangeGate 'http://127.0.0.1:3350/admin/workload/smv1-maintenance' $rh @{action='end';token=$owner};$runnerRelease=($g.ok -eq $true)}catch{}}
 $released=$false;$h=$null
 try{$h=GetRender;$w=GetWork;$released=($h.ok -eq $true -and $w.ok -eq $true -and !$h.admissionFence.admissionClosed -and !$w.smv1_maintenance_active)}catch{}
 Write-Output ('WINDOWS4403_POSTFLIGHT='+(@{fixture_success=$success;renderer_lease_acquired=$rendererLease;runner_lease_acquired=$runnerLease;renderer_release=$renderRelease;runner_release=$runnerRelease;normal_admission=$released;cap=$h.remotionMaxConcurrent;production_writes=0;production_render_submissions=0;production_restarts=0;scratch_retained=([bool]$scratch)}|ConvertTo-Json -Compress))
 if(!$success -or !$released -or !$renderRelease -or !$runnerRelease){exit 1}
}
){Write-Host ('WINDOWS4403_INVENTORY_MISMATCH='+$_.Exception.Message)}
} finally {
 # Only release leases acquired by this invocation, never another owner's.
 $renderRelease=$false;$runnerRelease=$false
 if($rendererAttempt){try{$g=ChangeGate 'http://127.0.0.1:3333/admin/admission-fence' $ah @{action='end';owner=$owner};$renderRelease=($g.ok -eq $true)}catch{}}
 if($runnerAttempt){try{$g=ChangeGate 'http://127.0.0.1:3350/admin/workload/smv1-maintenance' $rh @{action='end';token=$owner};$runnerRelease=($g.ok -eq $true)}catch{}}
 $released=$false;$h=$null
 try{$h=GetRender;$w=GetWork;$released=($h.ok -eq $true -and $w.ok -eq $true -and !$h.admissionFence.admissionClosed -and !$w.smv1_maintenance_active)}catch{}
 Write-Output ('WINDOWS4403_POSTFLIGHT='+(@{fixture_success=$success;renderer_lease_acquired=$rendererLease;runner_lease_acquired=$runnerLease;renderer_release=$renderRelease;runner_release=$runnerRelease;normal_admission=$released;cap=$h.remotionMaxConcurrent;production_writes=0;production_render_submissions=0;production_restarts=0;scratch_retained=([bool]$scratch)}|ConvertTo-Json -Compress))
 if(!$success -or !$released -or !$renderRelease -or !$runnerRelease){exit 1}
}
