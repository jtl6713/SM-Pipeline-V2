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
    $entry=Join-Path $code 'supervisor.py'
    $task=Get-ScheduledTask -TaskName 'SM-Pipeline Runner Supervisor' -TaskPath '\' -ErrorAction Stop
    $boot=Get-ScheduledTask -TaskName 'SM-Pipeline Boot Startup' -TaskPath '\' -ErrorAction Stop
    function Resolve-ControlSid([string]$name){
        if($name -match '^S-1-'){return ([Security.Principal.SecurityIdentifier]::new($name)).Value}
        return ([Security.Principal.NTAccount]::new($name)).Translate([Security.Principal.SecurityIdentifier]).Value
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
        [Parameter(Mandatory)][ValidateSet('status','begin','start','stop','restart','finish')][string]$Operation,
        [string]$Token,
        [string]$Source
    )
    $ErrorActionPreference='Stop'
    $root=Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'SM-Pipeline-V2-Runner-Supervisor'
    $keyPath=Join-Path $root 'private\control.key'
    $key=(Get-Content -LiteralPath $keyPath -Raw).Trim()
    if($key -cnotmatch '^[a-f0-9]{64}$'){throw 'Runner supervisor credential not provisioned'}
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
