# The protected marker is created only in owner-local activation. Its presence
# is fail-closed even if the task or control listener disappears.
function Test-RunnerSupervisorActivated {
    $root=Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'SM-Pipeline-V2-Runner-Supervisor'
    return (Test-Path -LiteralPath (Join-Path $root 'active.json'))
}
function Assert-RunnerSupervisorTask {
    param([switch]$RequireRunning)
    $root=Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'SM-Pipeline-V2-Runner-Supervisor'
    $code=Join-Path $root 'code'
    $markerPath=Join-Path $root 'active.json'
    $marker=Get-Content -LiteralPath $markerPath -Raw -ErrorAction Stop|ConvertFrom-Json
    if($marker.schema -ne 1 -or $marker.supervisor_commit -cnotmatch '^[0-9a-f]{40}$' -or
        $marker.initial_runner_commit -cnotmatch '^[0-9a-f]{40}$' -or $marker.inventory_digest -cnotmatch '^[0-9a-f]{64}$'){
        throw 'Runner supervisor activation marker invalid'
    }
    $repo='D:\Content Creation\ChicagoShining Pipeline\Source Control\SM-Pipeline-V2'
    & git.exe -C $repo merge-base --is-ancestor $marker.supervisor_commit origin/main
    if($LASTEXITCODE -ne 0){throw 'Supervisor code commit not approved main ancestry'}
    $trusted=@('S-1-5-32-544','S-1-5-18')
    $currentSid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $writeMask=[Security.AccessControl.FileSystemRights]::Write -bor [Security.AccessControl.FileSystemRights]::Delete -bor [Security.AccessControl.FileSystemRights]::ChangePermissions -bor [Security.AccessControl.FileSystemRights]::TakeOwnership -bor [Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles
    function Assert-ControlReadOnly([string]$path,[bool]$directory){
        $item=Get-Item -LiteralPath $path -Force -ErrorAction Stop
        $acl=Get-Acl -LiteralPath $path
        $owner=Resolve-ControlSid $acl.Owner
        if($item.PSIsContainer -ne $directory -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $owner -notin $trusted -or ($directory -and -not $acl.AreAccessRulesProtected)){
            throw 'Supervisor protected path unverified'
        }
        foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
            if($rule.AccessControlType -ne 'Allow'){continue}
            if($rule.IdentityReference.Value -notin ($trusted+@($currentSid)) -or ($rule.IdentityReference.Value -notin $trusted -and ($rule.FileSystemRights -band $writeMask))){
                throw 'Supervisor protected path ACL unverified'
            }
        }
    }
    $entry=Join-Path $code 'supervisor.py'
    $task=Get-ScheduledTask -TaskName 'SM-Pipeline Runner Supervisor' -TaskPath '\' -ErrorAction Stop
    $boot=Get-ScheduledTask -TaskName 'SM-Pipeline Boot Startup' -TaskPath '\' -ErrorAction Stop
    function Resolve-ControlSid([string]$name){
        if($name -match '^S-1-'){return ([Security.Principal.SecurityIdentifier]::new($name)).Value}
        return ([Security.Principal.NTAccount]::new($name)).Translate([Security.Principal.SecurityIdentifier]).Value
    }
    foreach($path in @($root,$code,(Join-Path $root 'private'))){Assert-ControlReadOnly $path $true}
    foreach($path in @($markerPath,(Join-Path $root 'private\control.key'))){Assert-ControlReadOnly $path $false}
    foreach($file in @('owned_job.py','lifecycle.py','source_identity.py','windows_runner.py','journal.py','control_server.py','supervisor.py','verify_boot_source.py')){
        $path=Join-Path $code $file
        Assert-ControlReadOnly $path $false
        $expected=@(& git.exe --no-pager -C $repo rev-parse ($marker.supervisor_commit+':deploy/local-services/runner-supervisor/'+$file))
        if($LASTEXITCODE -ne 0 -or $expected.Count -ne 1 -or $expected[0] -cnotmatch '^[0-9a-f]{40}$'){throw 'Supervisor approved blob unavailable'}
        $bytes=[IO.File]::ReadAllBytes($path)
        $prefix=[Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)"+[char]0)
        $sha=[Security.Cryptography.SHA1]::Create()
        try{$actual=([BitConverter]::ToString($sha.ComputeHash([byte[]]($prefix+$bytes)))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
        if($actual -cne $expected[0]){throw 'Supervisor protected source mismatch'}
    }
    $expectedSid=Resolve-ControlSid $boot.Principal.UserId
    $currentSid=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    if($expectedSid -ne $currentSid -or (Resolve-ControlSid $task.Principal.UserId) -ne $expectedSid -or
        $task.Principal.LogonType -ne 'S4U' -or $task.Principal.RunLevel -ne 'Limited' -or
        $boot.Principal.LogonType -ne 'S4U' -or $boot.Principal.RunLevel -ne 'Limited' -or
        @($task.Actions).Count -ne 1 -or $task.Actions[0].Execute -cne 'C:\Python314\python.exe' -or
        $task.Actions[0].Arguments -cne ('-I -B "'+$entry+'"') -or $task.Actions[0].WorkingDirectory -cne $code -or
        $task.Settings.MultipleInstances -ne 'IgnoreNew' -or $task.Settings.ExecutionTimeLimit -ne 'PT0S'){
        throw 'Runner supervisor fixed task contract not verified'
    }
    $triggers=@($task.Triggers|Where-Object {$_})
    if($triggers.Count -ne 1 -or $triggers[0].CimClass.CimClassName -ne 'MSFT_TaskBootTrigger' -or
        $triggers[0].Enabled -ne $true -or $triggers[0].Delay -ne 'PT2M'){
        throw 'Runner supervisor boot trigger not verified'
    }
    if($task.State -notin @('Ready','Running') -or ($RequireRunning -and $task.State -ne 'Running')){
        throw 'Runner supervisor task is not operational'
    }
    $old=Get-ScheduledTask -TaskName 'SM-Pipeline Runner Limited Start' -TaskPath '\' -ErrorAction Stop
    if($old.State -ne 'Disabled'){throw 'Legacy Runner start task is not fenced'}
    return $task
}
function Invoke-RunnerSupervisorObservation {
    # Startup/watchdog callers never start the child or acquire a deployment
    # lease. Task Scheduler owns supervisor boot; supervisor owns recovery.
    $null=Assert-RunnerSupervisorTask -RequireRunning
    $status=Invoke-RunnerSupervisorControl -Operation status
    if($status.deployment_fenced -eq $true){
        Write-Host 'Runner supervisor deployment in progress; no competing start'
        return
    }
    if($status.state -ne 'running'){throw 'Runner supervisor requires reconciliation; no legacy fallback'}
    Write-Host 'Runner supervisor owns lifecycle; no competing start'
}

# Dot-source from the protected deployment script; no standalone command dispatch.
# Never print the bearer credential or the returned deployment token.
function Invoke-RunnerSupervisorControl {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][ValidateSet('status','begin','start','stop','restart','finish','reconcile-startup')][string]$Operation,
        [string]$Token,
        [string]$Source
    )
    $ErrorActionPreference='Stop'
    $root=Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'SM-Pipeline-V2-Runner-Supervisor'
    $keyPath=Join-Path $root 'private\control.key'
    $key=(Get-Content -LiteralPath $keyPath -Raw).Trim()
    if($key -cnotmatch '^[a-f0-9]{64}$'){throw 'Runner supervisor credential not provisioned'}
    if($Operation -eq 'reconcile-startup'){
        $null=Assert-RunnerSupervisorTask -RequireRunning
        if($Token -or $Source){throw 'Startup reconciliation takes no caller-provided identity or lease'}
    }
    $body=@{operation=$Operation}
    if($Operation -in @('start','stop','restart','finish')){
        if($Token -cnotmatch '^[a-f0-9]{64}$'){throw 'Runner supervisor deployment lease required'}
        $body.token=$Token
    } elseif($Token){throw 'Unexpected lease'}
    if($Operation -in @('start','restart')){
        if($Source -cnotmatch '^[a-f0-9]{40}$'){throw 'Exact approved Runner commit required'}
        $body.source=$Source
    } elseif($Source){throw 'Unexpected source'}
    $bytes=[Text.Encoding]::UTF8.GetBytes(($body|ConvertTo-Json -Compress))
    $request=[Net.HttpWebRequest]::Create('http://127.0.0.1:3351/v1/control')
    $request.Proxy=$null
    $request.AllowAutoRedirect=$false
    $request.Method='POST'
    $request.Timeout=660000
    $request.ReadWriteTimeout=660000
    $request.ContentType='application/json'
    $request.Headers.Add('Authorization',('Bearer '+$key))
    $request.ContentLength=$bytes.Length
    try{
        $stream=$request.GetRequestStream()
        try{$stream.Write($bytes,0,$bytes.Length)}finally{$stream.Dispose()}
        $response=$request.GetResponse()
        try{
            if([int]$response.StatusCode -ne 200){throw 'Runner supervisor command refused'}
            $reader=[IO.StreamReader]::new($response.GetResponseStream())
            try{
                $buffer=New-Object char[] 4097
                $n=$reader.ReadBlock($buffer,0,$buffer.Length)
                if($n -gt 4096){throw 'Runner supervisor response oversized'}
                $result=(-join $buffer[0..($n-1)])|ConvertFrom-Json
            }finally{$reader.Dispose()}
        }finally{$response.Dispose()}
    }catch{
        # The request may have been accepted even if the response was lost.
        # Never retry a mutation blindly; durable supervisor state is authoritative.
        throw "Runner supervisor $Operation not confirmed; no automatic retry"
    }
    if($result.ok -ne $true){throw 'Runner supervisor command unverified'}
    if($Operation -eq 'begin'){
        if($result.token -cnotmatch '^[a-f0-9]{64}$'){throw 'Runner supervisor lease unverified'}
    }else{
        if($result.state -notin @('running','stopped','uncertain','recovering')){throw 'Runner supervisor state unverified'}
    }
    return $result
}
