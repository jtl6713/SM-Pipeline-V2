# Fixed local Runner start authority; no elevated child, no generic stop task.
[CmdletBinding()]
param([ValidateSet('Plan','Install','Check','Start','SelfTest')][string]$Mode='Plan')
$ErrorActionPreference='Stop'
$TaskName='SM-Pipeline Runner Limited Start'
$PipelineRoot='D:\Content Creation\ChicagoShining Pipeline'
$Runtime=Join-Path $PipelineRoot 'Services\pipeline-runner\service'
$Root=Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'SM-Pipeline-V2-Runner-Control'
$Launcher=Join-Path $Root 'Start-ChicagoShiningHidden.ps1'
$Source=Join-Path $PSScriptRoot 'Start-ChicagoShiningHidden.ps1'
$Exe=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$Arguments='-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "'+$Launcher+'" -Service pipeline-runner'
$Identity=[Security.Principal.WindowsIdentity]::GetCurrent()
$Sid=$Identity.User.Value
$Elevated=([Security.Principal.WindowsPrincipal]$Identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

function Resolve-Sid([string]$Name) {
    if ($Name -match '^S-1-') { return ([Security.Principal.SecurityIdentifier]::new($Name)).Value }
    return ([Security.Principal.NTAccount]::new($Name)).Translate([Security.Principal.SecurityIdentifier]).Value
}
function Assert-TaskContract($Task,[string]$ExpectedSid,[string]$ExpectedExe,[string]$ExpectedArgs,[string]$ExpectedDir) {
    if (-not $Task -or @($Task.Actions).Count -ne 1 -or
        [string]$Task.Principal.LogonType -ne 'S4U' -or [string]$Task.Principal.RunLevel -ne 'Limited' -or
        (Resolve-Sid $Task.Principal.UserId) -ne $ExpectedSid -or
        [string]$Task.Actions[0].Execute -ne $ExpectedExe -or
        [string]$Task.Actions[0].Arguments -cne $ExpectedArgs -or
        [string]$Task.Actions[0].WorkingDirectory -ne $ExpectedDir -or
        @($Task.Triggers | Where-Object { $_ }).Count -ne 0 -or
        [string]$Task.Settings.MultipleInstances -ne 'IgnoreNew' -or
        [string]$Task.State -eq 'Disabled') {
        throw 'Runner fixed limited start task contract not verified'
    }
}
function Assert-ProtectedFolder {
    $item=Get-Item -LiteralPath $Root -ErrorAction Stop
    if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Runner control directory not trusted' }
    $acl=Get-Acl -LiteralPath $Root
    if (-not $acl.AreAccessRulesProtected) { throw 'Runner control directory inheritance not disabled' }
    $owner=Resolve-Sid $acl.Owner
    if ($owner -notin @('S-1-5-32-544','S-1-5-18')) { throw 'Runner control directory owner not privileged' }
    $writeMask=[Security.AccessControl.FileSystemRights]::Write -bor [Security.AccessControl.FileSystemRights]::Delete -bor [Security.AccessControl.FileSystemRights]::ChangePermissions -bor [Security.AccessControl.FileSystemRights]::TakeOwnership -bor [Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles
    foreach ($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
        if ($rule.AccessControlType -eq 'Allow' -and ($rule.FileSystemRights -band $writeMask) -and
            $rule.IdentityReference.Value -notin @('S-1-5-32-544','S-1-5-18')) { throw 'Runner control directory allows unprivileged writes' }
    }
}
function Get-LauncherCanonicalHash([string]$Path) {
    # Git for Windows may materialize CRLF in the checkout. Normalize only
    # CRLF to LF, preserving all other bytes (including BOM, spaces and lone CR).
    $encoding=[Text.Encoding]::GetEncoding(28591)
    $bytes=[IO.File]::ReadAllBytes($Path)
    $canonical=$encoding.GetBytes($encoding.GetString($bytes).Replace("`r`n","`n"))
    $sha=[Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash($canonical)).Replace('-','') }
    finally { $sha.Dispose() }
}
function Assert-Launcher {
    Assert-ProtectedFolder
    $item=Get-Item -LiteralPath $Launcher -ErrorAction Stop
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Runner control launcher not trusted' }
    $acl=Get-Acl -LiteralPath $Launcher
    $owner=Resolve-Sid $acl.Owner
    if ($owner -notin @('S-1-5-32-544','S-1-5-18')) { throw 'Runner launcher owner not privileged' }
    $writeMask=[Security.AccessControl.FileSystemRights]::Write -bor [Security.AccessControl.FileSystemRights]::Delete -bor [Security.AccessControl.FileSystemRights]::ChangePermissions -bor [Security.AccessControl.FileSystemRights]::TakeOwnership
    foreach ($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
        if ($rule.AccessControlType -eq 'Allow' -and ($rule.FileSystemRights -band $writeMask) -and
            $rule.IdentityReference.Value -notin @('S-1-5-32-544','S-1-5-18')) { throw 'Runner launcher allows unprivileged writes' }
    }
    # The old protected copy intentionally stays unchanged for pre-cutover
    # rollback. Accept only the previously reviewed exact Git blob (or current
    # reviewed launcher), never a broad hash bypass.
    $legacyBytes=[IO.File]::ReadAllBytes($Launcher)
    $enc=[Text.Encoding]::GetEncoding(28591)
    $canonical=$enc.GetBytes($enc.GetString($legacyBytes).Replace(([string][char]13+[char]10),[string][char]10))
    $sha1=[Security.Cryptography.SHA1]::Create()
    try {
        $prefix=[Text.Encoding]::ASCII.GetBytes("blob $($canonical.Length)"+[char]0)
        $legacyBlob=([BitConverter]::ToString($sha1.ComputeHash([byte[]]($prefix+$canonical)))).Replace('-','').ToLowerInvariant()
    } finally { $sha1.Dispose() }
    if ((Get-LauncherCanonicalHash $Launcher) -cne (Get-LauncherCanonicalHash $Source) -and $legacyBlob -cne '60cad4d221463dcfff37bbb8164eaf70acb479fa') {
        throw 'Runner protected launcher differs from reviewed source; owner reinstall required'
    }
}
function Get-RunnerPythonImages([string]$RuntimePath) {
    $images=@((Join-Path $RuntimePath '.venv\Scripts\python.exe'),(Join-Path $RuntimePath '.venv\Scripts\pythonw.exe'))
    $venvCfg=Join-Path $RuntimePath '.venv\pyvenv.cfg'
    if (Test-Path -LiteralPath $venvCfg -PathType Leaf) {
        $venvHomeLines=@(Get-Content -LiteralPath $venvCfg | Where-Object { $_ -match '^\s*home\s*=' })
        if ($venvHomeLines.Count -eq 1) {
            $baseDir=($venvHomeLines[0] -split '=',2)[1].Trim()
            if ($baseDir) { $images+=@((Join-Path $baseDir 'python.exe'),(Join-Path $baseDir 'pythonw.exe')) }
        }
    }
    return $images
}
function Assert-NoForcedElevation {
    # Read-only. Do not clear registry values automatically.
    $images=@(Get-RunnerPythonImages $Runtime)
    foreach ($key in @('HKCU:\Software\Microsoft\Windows NT\CurrentVersion\AppCompatFlags\Layers','HKLM:\Software\Microsoft\Windows NT\CurrentVersion\AppCompatFlags\Layers')) {
        if (-not (Test-Path -LiteralPath $key)) { continue }
        $values=Get-ItemProperty -LiteralPath $key
        foreach ($image in $images) {
            $prop=$values.PSObject.Properties[$image]
            if ($prop -and [string]$prop.Value -match 'RUNASADMIN') { throw 'Runner Python has forced elevation compatibility flag; owner must review before deployment' }
        }
    }
}
function Get-Owners {
    # Enumerate all listeners: a port-not-found CIM error must not be confused
    # with a failed inspection. An empty listen table is that same CIM error.
    try {
        return @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object LocalPort -eq 3350 | Select-Object -ExpandProperty OwningProcess -Unique)
    } catch {
        if ($_.Exception.Message -match 'No matching') { return @() }
        throw
    }
}
function Assert-Installed {
    Assert-Launcher
    Assert-NoForcedElevation
    $task=Get-ScheduledTask -TaskName $TaskName -TaskPath '\' -ErrorAction Stop
    Assert-TaskContract $task $Sid $Exe $Arguments $Runtime
    return $task
}
function New-RestrictedAcl([bool]$Directory) {
    $admins=[Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
    $system=[Security.Principal.SecurityIdentifier]::new('S-1-5-18')
    $user=[Security.Principal.SecurityIdentifier]::new($Sid)
    $acl=if($Directory){[Security.AccessControl.DirectorySecurity]::new()}else{[Security.AccessControl.FileSecurity]::new()}
    $acl.SetAccessRuleProtection($true,$false)
    $acl.SetOwner($admins)
    $inherit=if($Directory){[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'}else{[Security.AccessControl.InheritanceFlags]::None}
    foreach($id in @($admins,$system,$user)){
        $rights=if($id.Value -eq $Sid){[Security.AccessControl.FileSystemRights]::ReadAndExecute}else{[Security.AccessControl.FileSystemRights]::FullControl}
        $rule=[Security.AccessControl.FileSystemAccessRule]::new($id,$rights,$inherit,[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow)
        $acl.AddAccessRule($rule)
    }
    return $acl
}
if ($Mode -ne 'SelfTest') {
    $supervisorRoot=Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'SM-Pipeline-V2-Runner-Supervisor'
    if(Test-Path -LiteralPath (Join-Path $supervisorRoot 'active.json')){
        throw 'Legacy Runner control disabled by supervisor activation fence'
    }
}
if ($Mode -eq 'SelfTest') {
    # Exercise the real venv configuration parser; $HOME is read-only in Windows PowerShell.
    $fixtureRoot=Join-Path ([IO.Path]::GetTempPath()) ('runner3396-fixture-'+[guid]::NewGuid().ToString())
    try {
        $fixtureVenv=Join-Path $fixtureRoot '.venv'
        $null=New-Item -ItemType Directory -Path $fixtureVenv -Force
        $fixtureBase=Join-Path $fixtureRoot 'base python'
        Set-Content -LiteralPath (Join-Path $fixtureVenv 'pyvenv.cfg') -Value "home = $fixtureBase" -Encoding ASCII
        $lfPath=Join-Path $fixtureRoot 'launcher-lf.ps1'
        $crlfPath=Join-Path $fixtureRoot 'launcher-crlf.ps1'
        $alteredPath=Join-Path $fixtureRoot 'launcher-altered.ps1'
        [IO.File]::WriteAllBytes($lfPath,[byte[]](65,10,66,10))
        [IO.File]::WriteAllBytes($crlfPath,[byte[]](65,13,10,66,13,10))
        [IO.File]::WriteAllBytes($alteredPath,[byte[]](65,13,10,67,13,10))
        $canonical=Get-LauncherCanonicalHash $lfPath
        if ($canonical -cne (Get-LauncherCanonicalHash $crlfPath) -or $canonical -ceq (Get-LauncherCanonicalHash $alteredPath)) {
            throw 'Runner launcher canonical hash fixture failed'
        }
        [IO.File]::WriteAllBytes($alteredPath,[byte[]](239,187,191,65,10,66,10))
        if ($canonical -ceq (Get-LauncherCanonicalHash $alteredPath)) { throw 'Runner launcher BOM fixture failed' }
        $originalHome=$HOME
        $fixtureImages=@(Get-RunnerPythonImages $fixtureRoot)
        if ($fixtureImages.Count -ne 4 -or (Join-Path $fixtureBase 'python.exe') -notin $fixtureImages -or
            (Join-Path $fixtureBase 'pythonw.exe') -notin $fixtureImages -or $HOME -cne $originalHome) {
            throw 'Runner venv home parser fixture failed'
        }
    } finally {
        if (Test-Path -LiteralPath $fixtureRoot) { Remove-Item -LiteralPath $fixtureRoot -Recurse -Force }
    }
    $task=[pscustomobject]@{Principal=[pscustomobject]@{LogonType='S4U';RunLevel='Limited';UserId=$Sid};Actions=@([pscustomobject]@{Execute=$Exe;Arguments=$Arguments;WorkingDirectory=$Runtime});Triggers=@();Settings=[pscustomobject]@{MultipleInstances='IgnoreNew'};State='Ready'}
    Assert-TaskContract $task $Sid $Exe $Arguments $Runtime
    foreach ($case in @('highest','interactive','wrong_command','extra_action','trigger','parallel','disabled','wrong_user')) {
        $copy=$task|ConvertTo-Json -Depth 8|ConvertFrom-Json
        switch($case){
            'highest' {$copy.Principal.RunLevel='Highest'}
            'interactive' {$copy.Principal.LogonType='Interactive'}
            'wrong_command' {$copy.Actions[0].Arguments+=' -StopFirst'}
            'extra_action' {$copy.Actions=@($copy.Actions)+@($copy.Actions[0])}
            'trigger' {$copy.Triggers=@([pscustomobject]@{Enabled=$true})}
            'parallel' {$copy.Settings.MultipleInstances='Parallel'}
            'disabled' {$copy.State='Disabled'}
            'wrong_user' {$copy.Principal.UserId='S-1-5-18'}
        }
        $rejected=$false
        try {Assert-TaskContract $copy $Sid $Exe $Arguments $Runtime} catch {$rejected=$true}
        if(-not $rejected){throw "Unsafe task fixture accepted: $case"}
    }
    Write-Output 'RUNNER3396_LIMITED_CONTROL_FIXTURES=PASS'
    return
}
if ($Mode -in @('Install','Plan')) {
    $boot=Get-ScheduledTask -TaskName 'SM-Pipeline Boot Startup' -TaskPath '\' -ErrorAction Stop
    if ((Resolve-Sid $boot.Principal.UserId) -ne $Sid -or [string]$boot.Principal.LogonType -ne 'S4U' -or [string]$boot.Principal.RunLevel -ne 'Limited') { throw 'Existing boot task principal not verified as current limited user' }
    Assert-NoForcedElevation
    if (-not (Test-Path -LiteralPath $Source -PathType Leaf)) { throw 'Reviewed launcher source missing' }
    if (-not (Test-Path -LiteralPath (Join-Path $Runtime '.venv\Scripts\python.exe') -PathType Leaf)) { throw 'Runner virtual environment missing' }
    if ($Mode -eq 'Plan') {
        Write-Output "RUNNER3396_PLAN=PASS existing_boot_principal=S4U_Limited launcher_sha256=$((Get-FileHash -LiteralPath $Source -Algorithm SHA256).Hash) no_restart=true"
        return
    }
    if (-not $Elevated) { throw 'Owner Administrator PowerShell required for one-time provisioning' }
    $existing=Get-ScheduledTask -TaskName $TaskName -TaskPath '\' -ErrorAction SilentlyContinue
    if ($existing) {
        $null=Assert-Installed
        Write-Output 'RUNNER3396_INSTALL=ALREADY_VERIFIED no_restart=true'
        return
    }
    if (-not (Test-Path -LiteralPath $Root)) {
        [void][IO.Directory]::CreateDirectory($Root,(New-RestrictedAcl $true))
    }
    Assert-ProtectedFolder
    if (Test-Path -LiteralPath $Launcher) { Assert-Launcher }
    else {
        [IO.File]::Copy($Source,$Launcher,$false)
        Set-Acl -LiteralPath $Launcher -AclObject (New-RestrictedAcl $false)
        Assert-Launcher
    }
    $action=New-ScheduledTaskAction -Execute $Exe -Argument $Arguments -WorkingDirectory $Runtime
    $principal=New-ScheduledTaskPrincipal -UserId $Identity.Name -LogonType S4U -RunLevel Limited
    $settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 3) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask -TaskName $TaskName -TaskPath '\' -Action $action -Principal $principal -Settings $settings -Description 'Fixed on-demand limited Runner start; never stops a process' -ErrorAction Stop|Out-Null
    $null=Assert-Installed
    Write-Output 'RUNNER3396_INSTALL=PASS task=S4U_Limited no_restart=true'
    return
}
$task=Assert-Installed
if ($Mode -eq 'Check') {Write-Output 'RUNNER3396_CHECK=PASS task=S4U_Limited';return}
# Start is only used after the existing authenticated deployment drain and
# exact stop. Never start on an occupied port, never stop or elevate.
if ([string]$task.State -ne 'Ready' -or @(Get-Owners).Count -ne 0) { throw 'Runner start deferred: task busy or port occupied' }
$prior=(Get-ScheduledTaskInfo -TaskName $TaskName -TaskPath '\').LastRunTime
$started=Get-Date
Start-ScheduledTask -TaskName $TaskName -TaskPath '\' -ErrorAction Stop
$deadline=$started.AddSeconds(120)
do {
    $current=Get-ScheduledTask -TaskName $TaskName -TaskPath '\'
    $info=Get-ScheduledTaskInfo -TaskName $TaskName -TaskPath '\'
    if ($info.LastRunTime -gt $prior -and [string]$current.State -eq 'Ready') {
        if ($info.LastTaskResult -ne 0) { throw 'Runner limited start task failed; reconcile runtime before retry' }
        $owners=@(Get-Owners)
        if ($owners.Count -ne 1) { throw 'Runner limited task did not establish a unique listener' }
        $proc=Get-CimInstance Win32_Process -Filter "ProcessId=$($owners[0])" -ErrorAction Stop
        $parent=Get-CimInstance Win32_Process -Filter "ProcessId=$($proc.ParentProcessId)" -ErrorAction Stop
        $expected=Join-Path $Runtime '.venv\Scripts\python.exe'
        $exact=($proc.ExecutablePath -eq $expected) -or ($parent.ExecutablePath -eq $expected -and $parent.CreationDate -le $proc.CreationDate -and $parent.SessionId -eq 0)
        $owner=Invoke-CimMethod -InputObject $proc -MethodName GetOwnerSid -ErrorAction Stop
        if (-not $exact -or $proc.SessionId -ne 0 -or $proc.CreationDate -lt $started.AddSeconds(-2) -or $owner.ReturnValue -ne 0 -or $owner.Sid -ne $Sid) {
            throw 'Runner limited start identity not verified; no retry'
        }
        $health=Invoke-RestMethod -Uri 'http://127.0.0.1:3350/health' -TimeoutSec 10
        if ($health.ok -ne $true) { throw 'Runner limited start health not verified' }
        Write-Output "RUNNER3396_START=PASS session=0 listener=$($proc.ProcessId) task_result=0"
        return
    }
    Start-Sleep -Milliseconds 500
}while((Get-Date) -lt $deadline)
throw 'Runner limited start result uncertain; reconcile before retry'
