# #3396 staged provisioning only. No process start, stop, reboot, or deployment.
[CmdletBinding()]
param(
    [ValidateSet('Plan','Install','Check','Activate')][string]$Mode='Plan',
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$Commit,
    [ValidatePattern('^[a-f0-9]{40}
$ErrorActionPreference='Stop'
$base='D:\Content Creation\ChicagoShining Pipeline'
$repo=Join-Path $base 'Source Control\SM-Pipeline-V2'
$root=Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'SM-Pipeline-V2-Runner-Supervisor'
$code=Join-Path $root 'code'
$private=Join-Path $root 'private'
$state=Join-Path $private 'state'
$exe='C:\Python314\python.exe'
$name='SM-Pipeline Runner Supervisor'
$entry=Join-Path $code 'supervisor.py'
$argsLine='-I -B "'+$entry+'"'
$files=@('owned_job.py','lifecycle.py','source_identity.py','windows_runner.py','journal.py','control_server.py','supervisor.py','verify_boot_source.py')
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
$sid=$identity.User
$admins=[Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
$system=[Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$elevated=([Security.Principal.WindowsPrincipal]$identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
function Need([bool]$ok,[string]$reason){if(-not $ok){throw $reason}}
function Resolve-Sid([string]$account){
    if($account -match '^S-1-'){return ([Security.Principal.SecurityIdentifier]::new($account)).Value}
    return ([Security.Principal.NTAccount]::new($account)).Translate([Security.Principal.SecurityIdentifier]).Value
}
function GitRead([string[]]$argv){
    $result=@(& git.exe --no-pager -C $repo @argv)
    Need ($LASTEXITCODE -eq 0) 'Approved Git read failed'
    return $result
}
function BlobHash([byte[]]$bytes){
    $hash=[Security.Cryptography.SHA1]::Create()
    try{
        $prefix=[Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)"+[char]0)
        return ([BitConverter]::ToString($hash.ComputeHash([byte[]]($prefix+$bytes)))).Replace('-','').ToLowerInvariant()
    }finally{$hash.Dispose()}
}
function Read-VerifiedCode([string]$file){
    $path='deploy/local-services/runner-supervisor/'+$file
    $expected=@(GitRead @('rev-parse',($Commit+':'+$path)))
    Need ($expected.Count -eq 1 -and $expected[0] -cmatch '^[0-9a-f]{40}$') 'Approved code blob unavailable'
    # Read the local reviewed checkout, accepting only exact Git bytes or
    # the expected Windows CRLF materialization of UTF-8 source.
    $src=Join-Path $PSScriptRoot ('runner-supervisor\'+$file)
    $bytes=[IO.File]::ReadAllBytes($src)
    if((BlobHash $bytes) -cne $expected[0]){
        $utf=[Text.UTF8Encoding]::new($false,$true)
        $text=$utf.GetString($bytes)
        Need (-not $text.Contains([char]0)) 'Invalid source encoding'
        $bytes=$utf.GetBytes($text.Replace(([string][char]13+[char]10),[string][char]10))
    }
    Need ((BlobHash $bytes) -ceq $expected[0]) 'Local source differs from approved Git blob'
    return ,$bytes
}
function New-LimitedDirectoryAcl([bool]$writable){
    $acl=[Security.AccessControl.DirectorySecurity]::new()
    $acl.SetAccessRuleProtection($true,$false)
    $acl.SetOwner($admins)
    $inherit=[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'
    foreach($principal in @($admins,$system,$sid)){
        $rights=[Security.AccessControl.FileSystemRights]::FullControl
        if($principal.Value -eq $sid.Value){
            $rights=if($writable){[Security.AccessControl.FileSystemRights]::Modify}else{[Security.AccessControl.FileSystemRights]::ReadAndExecute}
        }
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($principal,$rights,$inherit,[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow))
    }
    return $acl
}
function Assert-Directory([string]$path,[bool]$writable){
    $item=Get-Item -LiteralPath $path -Force
    Need ($item.PSIsContainer -and -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) 'Control directory untrusted'
    $acl=Get-Acl -LiteralPath $path
    Need ($acl.AreAccessRulesProtected -and (Resolve-Sid $acl.Owner) -in @($admins.Value,$system.Value)) 'Control ACL owner/inheritance unverified'
    $allowed=@($admins.Value,$system.Value,$sid.Value)
    $write=[Security.AccessControl.FileSystemRights]::Write -bor [Security.AccessControl.FileSystemRights]::Delete -bor [Security.AccessControl.FileSystemRights]::ChangePermissions -bor [Security.AccessControl.FileSystemRights]::TakeOwnership -bor [Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles
    foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
        if($rule.AccessControlType -ne 'Allow'){continue}
        Need ($rule.IdentityReference.Value -in $allowed) 'Unexpected supervisor directory grant'
        if($rule.IdentityReference.Value -eq $sid.Value -and -not $writable){
            Need (-not ($rule.FileSystemRights -band $write)) 'Supervisor code or secret directory is writable by Ops'
        }
    }
}
function Assert-ProtectedFile([string]$path){
    $item=Get-Item -LiteralPath $path -Force
    Need (-not $item.PSIsContainer -and -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) 'Control file untrusted'
    $acl=Get-Acl -LiteralPath $path
    Need ((Resolve-Sid $acl.Owner) -in @($admins.Value,$system.Value)) 'Control file owner unverified'
    $write=[Security.AccessControl.FileSystemRights]::Write -bor [Security.AccessControl.FileSystemRights]::Delete -bor [Security.AccessControl.FileSystemRights]::ChangePermissions -bor [Security.AccessControl.FileSystemRights]::TakeOwnership
    foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
        if($rule.AccessControlType -ne 'Allow'){continue}
        Need ($rule.IdentityReference.Value -in @($admins.Value,$system.Value,$sid.Value)) 'Unexpected control file grant'
        if($rule.IdentityReference.Value -eq $sid.Value){Need (-not ($rule.FileSystemRights -band $write)) 'Control file writable by Ops'}
    }
}
function Set-ProtectedFileOwner([string]$path){
    $acl=Get-Acl -LiteralPath $path
    $acl.SetOwner($admins)
    Set-Acl -LiteralPath $path -AclObject $acl
}
function Assert-Task($task){
    Need ($null -ne $task -and @($task.Actions).Count -eq 1) 'Supervisor task action unavailable'
    Need ((Resolve-Sid $task.Principal.UserId) -eq $sid.Value -and $task.Principal.LogonType -eq 'S4U' -and $task.Principal.RunLevel -eq 'Limited') 'Supervisor task principal unverified'
    Need ($task.Actions[0].Execute -ceq $exe -and $task.Actions[0].Arguments -ceq $argsLine -and $task.Actions[0].WorkingDirectory -ceq $code) 'Supervisor task executable contract unverified'
    Need (@($task.Triggers|Where-Object {$_}).Count -eq 0 -and $task.Settings.MultipleInstances -eq 'IgnoreNew' -and $task.Settings.ExecutionTimeLimit -eq 'PT0S' -and $task.State -eq 'Ready') 'Supervisor staged task contract unverified'
}
$origin=@(GitRead @('remote','get-url','origin'))
Need ($origin.Count -eq 1 -and $origin[0] -match '(?i)github\.com[/:]jtl6713/SM-Pipeline-V2(?:\.git)?$') 'Git origin unverified'
& git.exe -C $repo merge-base --is-ancestor $Commit origin/main
Need ($LASTEXITCODE -eq 0) 'Commit is not approved origin/main ancestry'
$boot=Get-ScheduledTask -TaskName 'SM-Pipeline Boot Startup' -TaskPath '\'
Need ((Resolve-Sid $boot.Principal.UserId) -eq $sid.Value -and $boot.Principal.LogonType -eq 'S4U' -and $boot.Principal.RunLevel -eq 'Limited') 'Existing boot principal unverified'
$python=Get-Item -LiteralPath $exe -Force
Need (-not $python.PSIsContainer -and -not ($python.Attributes -band [IO.FileAttributes]::ReparsePoint)) 'Fixed Python executable unverified'
$approved=@{}
foreach($file in $files){$approved[$file]=Read-VerifiedCode $file}
$existing=Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue
if($Mode -eq 'Plan'){
    Write-Output "RUNNER3396_SUPERVISOR_PLAN=PASS commit=$Commit no_start=true no_stop=true"
    return
}
if($Mode -eq 'Install' -and -not $existing){
    Need $elevated 'One-time owner Administrator provisioning required'
    Need (-not (Test-Path -LiteralPath $root)) 'Partial provisioning exists; do not overwrite'
    # Stage only. No automatic activation or boot trigger.
    [void][IO.Directory]::CreateDirectory($root,(New-LimitedDirectoryAcl $false))
    [void][IO.Directory]::CreateDirectory($code,(New-LimitedDirectoryAcl $false))
    [void][IO.Directory]::CreateDirectory($private,(New-LimitedDirectoryAcl $false))
    [void][IO.Directory]::CreateDirectory($state,(New-LimitedDirectoryAcl $true))
    foreach($file in $files){
        $dest=Join-Path $code $file
        [IO.File]::WriteAllBytes($dest,[byte[]]$approved[$file])
        Set-ProtectedFileOwner $dest
    }
    $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
    try{$random=New-Object byte[] 32;$rng.GetBytes($random)}finally{$rng.Dispose()}
    $keyPath=Join-Path $private 'control.key'
    [IO.File]::WriteAllText($keyPath,([BitConverter]::ToString($random)).Replace('-','').ToLowerInvariant(),[Text.Encoding]::ASCII)
    Set-ProtectedFileOwner $keyPath
    [Array]::Clear($random,0,$random.Length)
    # No source may automatically boot until a genuine controlled migration.
    [IO.File]::WriteAllText((Join-Path $state 'intent.json'),'{"schema":1,"source":null,"pending":false}',[Text.Encoding]::ASCII)
    $action=New-ScheduledTaskAction -Execute $exe -Argument $argsLine -WorkingDirectory $code
    $principal=New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType S4U -RunLevel Limited
    $settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask -TaskName $name -TaskPath '\' -Action $action -Principal $principal -Settings $settings -Description 'Staged fixed Runner supervisor; no boot trigger until protected migration'|Out-Null
}
Assert-Directory $root $false
Assert-Directory $code $false
Assert-Directory $private $false
Assert-Directory $state $true
foreach($file in $files){
    $dest=Join-Path $code $file
    Assert-ProtectedFile $dest
    Need ((BlobHash ([IO.File]::ReadAllBytes($dest))) -ceq (BlobHash ([byte[]]$approved[$file]))) 'Installed supervisor code differs from approved source'
}
$keyPath=Join-Path $private 'control.key'
Assert-ProtectedFile $keyPath
Need (([IO.File]::ReadAllText($keyPath)) -cmatch '^[a-f0-9]{64}$') 'Control credential format invalid'
Assert-Task (Get-ScheduledTask -TaskName $name -TaskPath '\')
if($Mode -ne 'Activate'){
    Write-Output "RUNNER3396_SUPERVISOR_STAGE=PASS commit=$Commit no_start=true no_stop=true no_boot_trigger=true"
    return
}
# This is a one-time activation, not a production stop or privilege workaround.
# The incumbent must have been independently drained and stopped by the
# existing approved owner-local exact-identity procedure before this point.
Need ($elevated -and $ConfirmMaintenanceWindow -and $ConfirmLegacyLaunchersFenced -and $Source) 'Activation requires coordinated owner-local maintenance and external launcher fencing'
$active=Join-Path $root 'active.json'
Need (-not (Test-Path -LiteralPath $active)) 'Activation already attempted; reconcile, do not retry'
function Assert-PortsEmpty {
    try{$rows=@(Get-NetTCPConnection -State Listen -ErrorAction Stop)}
    catch{if($_.FullyQualifiedErrorId -notmatch 'CmdletizationQuery_NotFound'){throw};$rows=@()}
    Need (@($rows|Where-Object {$_.LocalPort -in @(3350,3351)}).Count -eq 0) 'Runner or supervisor port occupied; no activation'
}
Assert-PortsEmpty
$watchdog=Get-ScheduledTask -TaskName 'SM-Pipeline Local Service Watchdog' -TaskPath '\' -ErrorAction Stop
Need ($watchdog.State -eq 'Disabled') 'Legacy interactive watchdog must be disabled for coordinated migration'
$old=Get-ScheduledTask -TaskName 'SM-Pipeline Runner Limited Start' -TaskPath '\' -ErrorAction Stop
Need ($old.State -in @('Ready','Disabled')) 'Legacy start task not idle'
foreach($location in @([Environment]::GetFolderPath('Startup'),[Environment]::GetFolderPath('CommonStartup'))){
    if(-not $location){continue}
    $matches=@(Get-ChildItem -LiteralPath $location -File -ErrorAction Stop|Where-Object {$_.BaseName -match '(?i)start.*chicago.?shining.*services'})
    Need ($matches.Count -eq 0) 'Legacy login startup shortcut still present; retire before activation'
}
$journalPath=Join-Path $state 'intent.json'
$intent=Get-Content -LiteralPath $journalPath -Raw|ConvertFrom-Json
Need ($intent.schema -eq 1 -and $null -eq $intent.source -and $intent.pending -eq $false) 'Initial journal not clean'
$evidence=@(& $exe -I -B (Join-Path $code 'verify_boot_source.py') $Source)
Need ($LASTEXITCODE -eq 0 -and $evidence.Count -eq 1 -and $evidence[0].StartsWith('RUNNER3396_ACTIVATION_SOURCE=')) 'Approved installed source/receipt not reconciled'
$sourceEvidence=$evidence[0].Substring('RUNNER3396_ACTIVATION_SOURCE='.Length)|ConvertFrom-Json
Need ($sourceEvidence.commit -ceq $Source -and $sourceEvidence.digest -cmatch '^[0-9a-f]{64}$') 'Initial source evidence invalid'
Assert-PortsEmpty
# Fencing is deliberately irreversible automatically once active.json exists.
# Leave any partial activation for explicit reconciliation instead of invoking
# the old launcher, deleting the marker, or retrying a possibly live task.
Disable-ScheduledTask -TaskName 'SM-Pipeline Runner Limited Start' -TaskPath '\'|Out-Null
Need ((Get-ScheduledTask -TaskName 'SM-Pipeline Runner Limited Start' -TaskPath '\').State -eq 'Disabled') 'Legacy fixed start task not disabled'
$bootTrigger=New-ScheduledTaskTrigger -AtStartup
$bootTrigger.Delay='PT2M'
Set-ScheduledTask -TaskName $name -TaskPath '\' -Trigger $bootTrigger|Out-Null
$initial=@{schema=1;source=$Source;pending=$false}|ConvertTo-Json -Compress
$tmp=Join-Path $state ('initial-'+[guid]::NewGuid().ToString('N')+'.json')
[IO.File]::WriteAllText($tmp,$initial,[Text.Encoding]::ASCII)
[IO.File]::Replace($tmp,$journalPath,$null)
$marker=@{schema=1;supervisor_commit=$Commit;initial_runner_commit=$Source;inventory_digest=$sourceEvidence.digest}|ConvertTo-Json -Compress
[IO.File]::WriteAllText($active,$marker,[Text.Encoding]::ASCII)
Set-ProtectedFileOwner $active
Assert-ProtectedFile $active
. (Join-Path $PSScriptRoot 'Runner-SupervisorControl.ps1')
$null=Assert-RunnerSupervisorTask
Assert-PortsEmpty
Start-ScheduledTask -TaskName $name -TaskPath '\'
Write-Output 'RUNNER3396_SUPERVISOR_ACTIVATION_REQUESTED=1 acceptance_pending=true'
# Startup and receipt evidence must be independently observed. Task start
# success is not a deployment or live health receipt.
)][string]$Source,
    [switch]$ConfirmMaintenanceWindow,
    [switch]$ConfirmLegacyLaunchersFenced
)
$ErrorActionPreference='Stop'
$base='D:\Content Creation\ChicagoShining Pipeline'
$repo=Join-Path $base 'Source Control\SM-Pipeline-V2'
$root=Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'SM-Pipeline-V2-Runner-Supervisor'
$code=Join-Path $root 'code'
$private=Join-Path $root 'private'
$state=Join-Path $private 'state'
$exe='C:\Python314\python.exe'
$name='SM-Pipeline Runner Supervisor'
$entry=Join-Path $code 'supervisor.py'
$argsLine='-I -B "'+$entry+'"'
$files=@('owned_job.py','lifecycle.py','source_identity.py','windows_runner.py','journal.py','control_server.py','supervisor.py')
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
$sid=$identity.User
$admins=[Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
$system=[Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$elevated=([Security.Principal.WindowsPrincipal]$identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
function Need([bool]$ok,[string]$reason){if(-not $ok){throw $reason}}
function Resolve-Sid([string]$account){
    if($account -match '^S-1-'){return ([Security.Principal.SecurityIdentifier]::new($account)).Value}
    return ([Security.Principal.NTAccount]::new($account)).Translate([Security.Principal.SecurityIdentifier]).Value
}
function GitRead([string[]]$argv){
    $result=@(& git.exe --no-pager -C $repo @argv)
    Need ($LASTEXITCODE -eq 0) 'Approved Git read failed'
    return $result
}
function BlobHash([byte[]]$bytes){
    $hash=[Security.Cryptography.SHA1]::Create()
    try{
        $prefix=[Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)"+[char]0)
        return ([BitConverter]::ToString($hash.ComputeHash([byte[]]($prefix+$bytes)))).Replace('-','').ToLowerInvariant()
    }finally{$hash.Dispose()}
}
function Read-VerifiedCode([string]$file){
    $path='deploy/local-services/runner-supervisor/'+$file
    $expected=@(GitRead @('rev-parse',($Commit+':'+$path)))
    Need ($expected.Count -eq 1 -and $expected[0] -cmatch '^[0-9a-f]{40}$') 'Approved code blob unavailable'
    # Read the local reviewed checkout, accepting only exact Git bytes or
    # the expected Windows CRLF materialization of UTF-8 source.
    $src=Join-Path $PSScriptRoot ('runner-supervisor\'+$file)
    $bytes=[IO.File]::ReadAllBytes($src)
    if((BlobHash $bytes) -cne $expected[0]){
        $utf=[Text.UTF8Encoding]::new($false,$true)
        $text=$utf.GetString($bytes)
        Need (-not $text.Contains([char]0)) 'Invalid source encoding'
        $bytes=$utf.GetBytes($text.Replace(([string][char]13+[char]10),[string][char]10))
    }
    Need ((BlobHash $bytes) -ceq $expected[0]) 'Local source differs from approved Git blob'
    return ,$bytes
}
function New-LimitedDirectoryAcl([bool]$writable){
    $acl=[Security.AccessControl.DirectorySecurity]::new()
    $acl.SetAccessRuleProtection($true,$false)
    $acl.SetOwner($admins)
    $inherit=[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'
    foreach($principal in @($admins,$system,$sid)){
        $rights=[Security.AccessControl.FileSystemRights]::FullControl
        if($principal.Value -eq $sid.Value){
            $rights=if($writable){[Security.AccessControl.FileSystemRights]::Modify}else{[Security.AccessControl.FileSystemRights]::ReadAndExecute}
        }
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($principal,$rights,$inherit,[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow))
    }
    return $acl
}
function Assert-Directory([string]$path,[bool]$writable){
    $item=Get-Item -LiteralPath $path -Force
    Need ($item.PSIsContainer -and -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) 'Control directory untrusted'
    $acl=Get-Acl -LiteralPath $path
    Need ($acl.AreAccessRulesProtected -and (Resolve-Sid $acl.Owner) -in @($admins.Value,$system.Value)) 'Control ACL owner/inheritance unverified'
    $allowed=@($admins.Value,$system.Value,$sid.Value)
    $write=[Security.AccessControl.FileSystemRights]::Write -bor [Security.AccessControl.FileSystemRights]::Delete -bor [Security.AccessControl.FileSystemRights]::ChangePermissions -bor [Security.AccessControl.FileSystemRights]::TakeOwnership -bor [Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles
    foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
        if($rule.AccessControlType -ne 'Allow'){continue}
        Need ($rule.IdentityReference.Value -in $allowed) 'Unexpected supervisor directory grant'
        if($rule.IdentityReference.Value -eq $sid.Value -and -not $writable){
            Need (-not ($rule.FileSystemRights -band $write)) 'Supervisor code or secret directory is writable by Ops'
        }
    }
}
function Assert-ProtectedFile([string]$path){
    $item=Get-Item -LiteralPath $path -Force
    Need (-not $item.PSIsContainer -and -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) 'Control file untrusted'
    $acl=Get-Acl -LiteralPath $path
    Need ((Resolve-Sid $acl.Owner) -in @($admins.Value,$system.Value)) 'Control file owner unverified'
    $write=[Security.AccessControl.FileSystemRights]::Write -bor [Security.AccessControl.FileSystemRights]::Delete -bor [Security.AccessControl.FileSystemRights]::ChangePermissions -bor [Security.AccessControl.FileSystemRights]::TakeOwnership
    foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
        if($rule.AccessControlType -ne 'Allow'){continue}
        Need ($rule.IdentityReference.Value -in @($admins.Value,$system.Value,$sid.Value)) 'Unexpected control file grant'
        if($rule.IdentityReference.Value -eq $sid.Value){Need (-not ($rule.FileSystemRights -band $write)) 'Control file writable by Ops'}
    }
}
function Set-ProtectedFileOwner([string]$path){
    $acl=Get-Acl -LiteralPath $path
    $acl.SetOwner($admins)
    Set-Acl -LiteralPath $path -AclObject $acl
}
function Assert-Task($task){
    Need ($null -ne $task -and @($task.Actions).Count -eq 1) 'Supervisor task action unavailable'
    Need ((Resolve-Sid $task.Principal.UserId) -eq $sid.Value -and $task.Principal.LogonType -eq 'S4U' -and $task.Principal.RunLevel -eq 'Limited') 'Supervisor task principal unverified'
    Need ($task.Actions[0].Execute -ceq $exe -and $task.Actions[0].Arguments -ceq $argsLine -and $task.Actions[0].WorkingDirectory -ceq $code) 'Supervisor task executable contract unverified'
    Need (@($task.Triggers|Where-Object {$_}).Count -eq 0 -and $task.Settings.MultipleInstances -eq 'IgnoreNew' -and $task.Settings.ExecutionTimeLimit -eq 'PT0S' -and $task.State -eq 'Ready') 'Supervisor staged task contract unverified'
}
$origin=@(GitRead @('remote','get-url','origin'))
Need ($origin.Count -eq 1 -and $origin[0] -match '(?i)github\.com[/:]jtl6713/SM-Pipeline-V2(?:\.git)?$') 'Git origin unverified'
& git.exe -C $repo merge-base --is-ancestor $Commit origin/main
Need ($LASTEXITCODE -eq 0) 'Commit is not approved origin/main ancestry'
$boot=Get-ScheduledTask -TaskName 'SM-Pipeline Boot Startup' -TaskPath '\'
Need ((Resolve-Sid $boot.Principal.UserId) -eq $sid.Value -and $boot.Principal.LogonType -eq 'S4U' -and $boot.Principal.RunLevel -eq 'Limited') 'Existing boot principal unverified'
$python=Get-Item -LiteralPath $exe -Force
Need (-not $python.PSIsContainer -and -not ($python.Attributes -band [IO.FileAttributes]::ReparsePoint)) 'Fixed Python executable unverified'
$approved=@{}
foreach($file in $files){$approved[$file]=Read-VerifiedCode $file}
$existing=Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue
if($Mode -eq 'Plan'){
    Write-Output "RUNNER3396_SUPERVISOR_PLAN=PASS commit=$Commit no_start=true no_stop=true"
    return
}
if($Mode -eq 'Install' -and -not $existing){
    Need $elevated 'One-time owner Administrator provisioning required'
    Need (-not (Test-Path -LiteralPath $root)) 'Partial provisioning exists; do not overwrite'
    # Stage only. No automatic activation or boot trigger.
    [void][IO.Directory]::CreateDirectory($root,(New-LimitedDirectoryAcl $false))
    [void][IO.Directory]::CreateDirectory($code,(New-LimitedDirectoryAcl $false))
    [void][IO.Directory]::CreateDirectory($private,(New-LimitedDirectoryAcl $false))
    [void][IO.Directory]::CreateDirectory($state,(New-LimitedDirectoryAcl $true))
    foreach($file in $files){
        $dest=Join-Path $code $file
        [IO.File]::WriteAllBytes($dest,[byte[]]$approved[$file])
        Set-ProtectedFileOwner $dest
    }
    $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
    try{$random=New-Object byte[] 32;$rng.GetBytes($random)}finally{$rng.Dispose()}
    $keyPath=Join-Path $private 'control.key'
    [IO.File]::WriteAllText($keyPath,([BitConverter]::ToString($random)).Replace('-','').ToLowerInvariant(),[Text.Encoding]::ASCII)
    Set-ProtectedFileOwner $keyPath
    [Array]::Clear($random,0,$random.Length)
    # No source may automatically boot until a genuine controlled migration.
    [IO.File]::WriteAllText((Join-Path $state 'intent.json'),'{"schema":1,"source":null,"pending":false}',[Text.Encoding]::ASCII)
    $action=New-ScheduledTaskAction -Execute $exe -Argument $argsLine -WorkingDirectory $code
    $principal=New-ScheduledTaskPrincipal -UserId $identity.Name -LogonType S4U -RunLevel Limited
    $settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask -TaskName $name -TaskPath '\' -Action $action -Principal $principal -Settings $settings -Description 'Staged fixed Runner supervisor; no boot trigger until protected migration'|Out-Null
}
Assert-Directory $root $false
Assert-Directory $code $false
Assert-Directory $private $false
Assert-Directory $state $true
foreach($file in $files){
    $dest=Join-Path $code $file
    Assert-ProtectedFile $dest
    Need ((BlobHash ([IO.File]::ReadAllBytes($dest))) -ceq (BlobHash ([byte[]]$approved[$file]))) 'Installed supervisor code differs from approved source'
}
$keyPath=Join-Path $private 'control.key'
Assert-ProtectedFile $keyPath
Need (([IO.File]::ReadAllText($keyPath)) -cmatch '^[a-f0-9]{64}$') 'Control credential format invalid'
Assert-Task (Get-ScheduledTask -TaskName $name -TaskPath '\')
Write-Output "RUNNER3396_SUPERVISOR_STAGE=PASS commit=$Commit no_start=true no_stop=true no_boot_trigger=true"
