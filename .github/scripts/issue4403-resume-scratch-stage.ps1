# Resume only the exact existing isolated test staging. No maintenance, no renderer submissions.
$ErrorActionPreference='Stop'
$phase='identity'
try{
 $base='D:\Content Creation\ChicagoShining Pipeline'
 $repo=Join-Path $base 'Source Control\SM-Pipeline-V2'
 $rt=Join-Path $base 'Services\Remotion_Renderer'
 $rr=Join-Path $base 'Services\pipeline-runner\service'
 $source='43abd5b7240f56ecda4e7118ace04458aa9a2c36'
 $mf=Get-Content -LiteralPath (Join-Path $rt '.smv2-deployment.json') -Raw|ConvertFrom-Json
 if($mf.deployed_commit -cne $source){throw 'renderer_source_changed'}
 $stamp=[DateTimeOffset]::Parse('2026-12-11T19:44:00.6846736Z').UtcDateTime
 $dirs=@(Get-ChildItem -LiteralPath $env:TEMP -Directory -Force|Where-Object {$_.Name -cmatch '^issue4403-fixture-[a-f0-9]{32}$' -and $_.CreationTimeUtc -eq $stamp})
 if($dirs.Count -ne 1 -or ($dirs[0].Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'exact_scratch_identity'}
 $d=$dirs[0]
 $root=Join-Path $d.FullName 'services\remotion-renderer'
 $dep=Join-Path $root 'node_modules'
 foreach($p in @((Join-Path $d.FullName 'services'),$root,$dep)){
  if(!(Test-Path -LiteralPath $p -PathType Container) -or ((Get-Item -LiteralPath $p -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'scratch_path_unverified'}
 }
 foreach($p in @('package-lock.json','render-server.js')){
  $expected=& git.exe -C $repo rev-parse ($source+':services/remotion-renderer/'+$p)
  if($LASTEXITCODE -ne 0 -or $expected -cnotmatch '^[0-9a-f]{40}$'){throw 'expected_blob'}
  foreach($f in @((Join-Path $rt $p),(Join-Path $root $p))){
   $actual=& git.exe -C $repo hash-object ('--path=services/remotion-renderer/'+$p) $f
   if($LASTEXITCODE -ne 0 -or $actual -cne $expected){throw 'source_blob_mismatch'}
  }
 }
 $phase='capacity'
 $line=@(Get-Content -LiteralPath (Join-Path $rr '.env')|Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
 if($line.Count -ne 1){throw 'runner_auth'}
 $key=([string]($line[0] -split '=',2)[1]).Trim().Trim('"').Trim([char]39)
 if($key.Length -lt 24){throw 'runner_auth'}
 $rh=@{'X-Pipeline-Secret'=$key}
 $w=Invoke-RestMethod 'http://127.0.0.1:3350/admin/workload' -Headers $rh -TimeoutSec 10
 $h=Invoke-RestMethod 'http://127.0.0.1:3333/health' -TimeoutSec 10
 if($w.ok -ne $true -or $w.database_circuit_phase -cne 'closed' -or $w.smv1_maintenance_active -ne $false -or $w.active_jobs -ne 0 -or $w.queued_jobs -ne 0 -or $w.active_worker_heavy -ne 0 -or $h.ok -ne $true -or $h.admissionFence.admissionClosed -ne $false -or $h.admissionFence.activeAcceptedOperations -ne 0){throw 'production_busy'}
 if(@(Get-CimInstance Win32_Process -Filter "Name='robocopy.exe'"|Where-Object {$_.CommandLine -and $_.CommandLine.Contains($d.Name)}).Count){throw 'copy_already_active'}
 $phase='resume_copy'
 $src=Join-Path $rt 'node_modules'
 $srcArg='"'+$src+'"';$dstArg='"'+$dep+'"'
 $argsCopy=@($srcArg,$dstArg,'/E','/XJ','/R:0','/W:0','/MT:4','/NFL','/NDL','/NJH','/NJS','/NP')
 $timer=[Diagnostics.Stopwatch]::StartNew()
 $copy=Start-Process -FilePath 'robocopy.exe' -ArgumentList $argsCopy -PassThru -WindowStyle Hidden
 if(!$copy.WaitForExit(150000)){$copy.Kill();throw 'bounded_copy_timeout'}
 if($copy.ExitCode -ge 8){throw 'copy_failed'}
 $phase='verification'
 $sourceCount=@(Get-ChildItem -LiteralPath $src -Directory -Force).Count
 $destCount=@(Get-ChildItem -LiteralPath $dep -Directory -Force).Count
 foreach($p in @('.bin\remotion.cmd','@remotion\cli\package.json','remotion\package.json','express\package.json')){
  $a=Join-Path $src $p;$b=Join-Path $dep $p
  if(!(Test-Path -LiteralPath $b -PathType Leaf) -or (Get-FileHash $a).Hash -cne (Get-FileHash $b).Hash){throw 'dependency_file_mismatch'}
 }
 if($sourceCount -ne $destCount){throw 'dependency_directory_count_mismatch'}
 $verify=Start-Process -FilePath 'robocopy.exe' -ArgumentList @($srcArg,$dstArg,'/L','/E','/XJ','/R:0','/W:0','/NFL','/NDL','/NJH','/NJS','/NP') -PassThru -WindowStyle Hidden
 if(!$verify.WaitForExit(60000)){$verify.Kill();throw 'copy_readback_timeout'}
 if($verify.ExitCode -ne 0){throw 'copy_readback_differences'}
 $h=Invoke-RestMethod 'http://127.0.0.1:3333/health' -TimeoutSec 10
 $w=Invoke-RestMethod 'http://127.0.0.1:3350/admin/workload' -Headers $rh -TimeoutSec 10
 $out=@{schema='studio.4403.scratch-staged.1';source_commit=$source;scratch_created_utc=$d.CreationTimeUtc.ToString('o');dependency_directories=$destCount;source_dependency_directories=$sourceCount;copy_exit=$copy.ExitCode;readonly_compare_exit=$verify.ExitCode;elapsed_seconds=[Math]::Round($timer.Elapsed.TotalSeconds,2);renderer_ok=$h.ok;cap=$h.remotionMaxConcurrent;normal_admission=(!$h.admissionFence.admissionClosed -and !$w.smv1_maintenance_active);production_render_submissions=0;production_writes=0;production_restarts=0;maintenance_acquired=$false}
 Write-Output ('WINDOWS4403_STAGE_READY='+($out|ConvertTo-Json -Compress))
}catch{Write-Host ('WINDOWS4403_STAGE_FAILED='+$phase+';'+$_.Exception.Message.Split([char]10)[0].Split([char]13)[0]);exit 1}
