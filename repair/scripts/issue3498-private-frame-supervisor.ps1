param([Parameter(Mandatory=$true)][string]$Commit,[Parameter(Mandatory=$true)][string]$SupervisorHash,[Parameter(Mandatory=$true)][string]$LauncherHash)
$ErrorActionPreference='Stop'
$stage='validate_input'
try {
foreach($v in @($Commit,$SupervisorHash,$LauncherHash)){if($v -notmatch '^[a-f0-9]{40}$|^[a-f0-9]{64}$'){throw 'invalid_hash'}}
$stage='runtime_paths'
$root=Join-Path (Get-Location) 'Services\Frame_Extractor_Private'
$legacy=Join-Path (Get-Location) 'Services\Frame_Extractor\.venv\Scripts\python.exe'
$launcher=Join-Path $root 'start-private-frame.py'
$dest=Join-Path $root 'supervise-private-frame-v1.py'
$name='SMV2-Private-Frame-3372'
foreach($p in @($root,$legacy,$launcher)){if(-not (Test-Path -LiteralPath $p)){throw 'existing_runtime_missing'}}
foreach($p in @($root,$legacy,$launcher)){ $i=Get-Item -LiteralPath $p -Force; while($i){if($i.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'unexpected_reparse'}; $i=if($i.PSIsContainer){$i.Parent}else{$i.Directory}} }
$stage='launcher_hash'
if((Get-FileHash -LiteralPath $launcher -Algorithm SHA256).Hash.ToLowerInvariant() -ne $LauncherHash){throw 'launcher_hash_mismatch'}
$stage='manifest'
$m=Get-Content -LiteralPath (Join-Path $root '.smv2-private-frame.json') -Raw | ConvertFrom-Json
if($m.commit -ne '695627e66c84472c9af2010d0f27a717f9ab69cf'){throw 'private_commit_mismatch'}
$stage='legacy_health'
$old=Invoke-RestMethod -Uri 'http://127.0.0.1:3334/health' -TimeoutSec 5
if($old.ok -ne $true){throw 'legacy_baseline_unverified'}
$stage='supervisor_install'
if(Test-Path -LiteralPath $dest){
 if((Get-Item -LiteralPath $dest -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'unexpected_supervisor_reparse'}
 if((Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash.ToLowerInvariant() -ne $SupervisorHash){throw 'existing_supervisor_preserved'}
}else{
 $tmp=Join-Path $root ('supervisor-stage-'+[guid]::NewGuid()+'.py')
 try{
  Invoke-WebRequest -UseBasicParsing -Uri "https://raw.githubusercontent.com/jtl6713/SM-Pipeline-V2/$Commit/repair/scripts/issue3498-private-frame-supervisor.py" -OutFile $tmp -TimeoutSec 30
  if((Get-FileHash -LiteralPath $tmp -Algorithm SHA256).Hash.ToLowerInvariant() -ne $SupervisorHash){throw 'supervisor_hash_mismatch'}
  [IO.File]::Move($tmp,$dest)
 }finally{if(Test-Path -LiteralPath $tmp){Remove-Item -LiteralPath $tmp -Force}}
}
$stage='task_identity'
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
$sid=$identity.User.Value
$argsLine='-B "'+$dest+'" '+$LauncherHash
$stage='task_lookup'
$task=Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue
if($task){
 $actions=@($task.Actions)
 $principal=$task.Principal.UserId
 try{$existingSid=(New-Object Security.Principal.NTAccount($principal)).Translate([Security.Principal.SecurityIdentifier]).Value}catch{$existingSid=$principal}
 if($actions.Count -ne 1 -or $actions[0].Execute -ne $legacy -or $actions[0].Arguments -ne $argsLine -or $actions[0].WorkingDirectory -ne $root -or $existingSid -ne $sid){throw 'existing_task_preserved'}
}else{
$stage='task_action'
 $action=New-ScheduledTaskAction -Execute $legacy -Argument $argsLine -WorkingDirectory $root
$stage='task_trigger'
 $boot=New-ScheduledTaskTrigger -AtStartup
 $repeat=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
$stage='task_settings'
 $settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
 # Same identity as the authenticated Ops process; no elevation, password, or change to existing tasks.
 $logon=if($sid -in @('S-1-5-18','S-1-5-19','S-1-5-20')){'ServiceAccount'}else{'S4U'}
$stage='task_principal'
 $p=New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType $logon -RunLevel Limited
$stage='task_registration'
 Register-ScheduledTask -TaskName $name -TaskPath '\' -Action $action -Trigger @($boot,$repeat) -Settings $settings -Principal $p | Out-Null
}
$stage='task_start'
Start-ScheduledTask -TaskName $name -TaskPath '\'
$stage='private_health'
$verified=$false
for($i=0;$i -lt 30;$i++){
 try{
  $h=Invoke-RestMethod -Uri 'http://127.0.0.1:3372/health' -TimeoutSec 3
  $t=Get-ScheduledTask -TaskName $name -TaskPath '\'
  if($t.State -eq 'Running' -and $h.ok -eq $true -and $h.private_only -eq $true -and $h.supports_inline_frames -eq $true -and $h.supports_private_scratch_ledger -eq $true -and $h.deployment_commit -eq $m.commit -and $h.ffmpeg -eq $true -and $h.ffprobe -eq $true){$verified=$true;break}
 }catch{}
 Start-Sleep -Seconds 2
}
if(-not $verified){throw 'scheduled_supervisor_health_unverified'}
$old=Invoke-RestMethod -Uri 'http://127.0.0.1:3334/health' -TimeoutSec 5
if($old.ok -ne $true){throw 'legacy_health_unverified'}
Write-Output 'FRAMESUP3498_PASS={"task_running":true,"private_capability_verified":true,"legacy_health_preserved":true,"existing_services_stopped":0,"reboot_tested":false}'

} catch {
  $err=$_
  $known=@('invalid_hash','existing_runtime_missing','unexpected_reparse','launcher_hash_mismatch','private_commit_mismatch','legacy_baseline_unverified','unexpected_supervisor_reparse','existing_supervisor_preserved','supervisor_hash_mismatch','existing_task_preserved','scheduled_supervisor_health_unverified','legacy_health_unverified')
  $reason=if($known -contains $err.Exception.Message){$err.Exception.Message}else{'windows_operation_failed'}
  $code=$err.Exception.HResult
  $state='unknown'
  $last=$null
  try {
    $t=Get-ScheduledTask -TaskName 'SMV2-Private-Frame-3372' -TaskPath '\' -ErrorAction Stop
    $state=[string]$t.State
    $last=(Get-ScheduledTaskInfo -TaskName 'SMV2-Private-Frame-3372' -TaskPath '\' -ErrorAction Stop).LastTaskResult
  }catch{}
  Write-Output ('FRAMESUP3498_ERROR='+(@{stage=$stage;reason=$reason;hresult=$code;task_state=$state;last_task_result=$last;existing_services_stopped=0}|ConvertTo-Json -Compress))
  exit 1
}
