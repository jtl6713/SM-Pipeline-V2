# One-time owner-local recovery of interrupted deployment 49074247933 (#4273).
# Run only on JOE-GAMING, in owner-local Administrator PowerShell, from the
# approved checkout. Restore only the verified prior source after exact drain/stop;
# retain the interrupted journal backup. No supervisor code or configuration changes.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{40}$')][string]$Commit,
    [switch]$ConfirmMaintenanceWindow,
    [switch]$ConfirmLegacyLaunchersFenced,
    [switch]$PreflightOnly
)
$ErrorActionPreference='Stop'
$prior='5eb754d6be8f5c92df75a35a329b34abe859c8ca'
$source='aecbd18c1f1bc60e8596e0e0660d2df937d3f1e3'
$initial='ef1bf617643a3063d4c8b05988714cfdbe0586be'
$failed='420b2ed09693a5eb71c431e062b0db5fe4c36e2c'
$base='D:\Content Creation\ChicagoShining Pipeline'
$repo=Join-Path $base 'Source Control\SM-Pipeline-V2'
$runtime=Join-Path $base 'Services\pipeline-runner\service'
$root=Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'SM-Pipeline-V2-Runner-Supervisor'
$code=Join-Path $root 'code'
$state=Join-Path $root 'private\state'
$active=Join-Path $root 'active.json'
$journalPath=Join-Path $state 'intent.json'
$taskName='SM-Pipeline Runner Supervisor'
$exe='C:\Python314\python.exe'
$who=[Security.Principal.WindowsIdentity]::GetCurrent()
$sid=$who.User.Value
$admins=[Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
$files=@('owned_job.py','lifecycle.py','source_identity.py','windows_runner.py','journal.py','control_server.py','supervisor.py','verify_boot_source.py')
function Need([bool]$ok,[string]$why){if(-not $ok){throw $why}}
function GitRead([string[]]$argv){
    $ErrorActionPreference='Continue'
    $rows=@(& git.exe --no-pager -C $repo @argv 2>&1)
    $exitCode=$LASTEXITCODE
    Need ($exitCode -eq 0) 'Approved Git read failed'
    Need (@($rows|Where-Object {$_ -is [System.Management.Automation.ErrorRecord]}).Count -eq 0) 'Unexpected Git diagnostic; approved read not confirmed'
    return $rows
}
function BlobHash([byte[]]$bytes){
    $hash=[Security.Cryptography.SHA1]::Create()
    try{
        $prefix=[Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)"+[char]0)
        return ([BitConverter]::ToString($hash.ComputeHash([byte[]]($prefix+$bytes)))).Replace('-','').ToLowerInvariant()
    }finally{$hash.Dispose()}
}
function Read-Approved([string]$path){
    $want=@(GitRead @('rev-parse',($Commit+':'+$path)))
    Need ($want.Count -eq 1 -and $want[0] -cmatch '^[a-f0-9]{40}$') 'Approved blob unavailable'
    $bytes=[IO.File]::ReadAllBytes((Join-Path $repo $path))
    if((BlobHash $bytes) -cne $want[0]){
        $utf=[Text.UTF8Encoding]::new($false,$true)
        $text=$utf.GetString($bytes)
        Need (-not $text.Contains([char]0)) 'Invalid source encoding'
        $bytes=$utf.GetBytes($text.Replace(([string][char]13+[char]10),[string][char]10))
    }
    Need ((BlobHash $bytes) -ceq $want[0]) 'Checkout differs from approved blob'
    return ,$bytes
}
# Git blob verification above includes the BOM. Remove only the encoding
# signature when decoding approved script bytes, as ParseFile does.
function Convert-ApprovedScriptText([byte[]]$bytes){
    $utf=[Text.UTF8Encoding]::new($false,$true)
    $text=$utf.GetString($bytes)
    if($text.Length -gt 0 -and $text[0] -eq [char]0xFEFF){$text=$text.Substring(1)}
    Need (-not $text.Contains([char]0)) 'Invalid approved script encoding'
    return $text
}
function Get-ApprovedDrainGuard([byte[]]$bytes){
    $tokens=$null;$errors=$null
    $ast=[System.Management.Automation.Language.Parser]::ParseInput((Convert-ApprovedScriptText $bytes),[ref]$tokens,[ref]$errors)
    if($errors.Count){
        $e=$errors[0]
        throw ("Approved drain guard parse failed: {0} line={1} column={2}" -f $e.ErrorId,$e.Extent.StartLineNumber,$e.Extent.StartColumnNumber)
    }
    $defs=@($ast.FindAll({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-RunnerDeploymentDrainCounts'},$true))
    Need ($defs.Count -eq 1) 'Approved drain guard ambiguous'
    return [scriptblock]::Create($defs[0].Extent.Text)
}
function FixedJson([string]$url,[string]$method='GET',[hashtable]$headers=@{},$body=$null){
    $request=[Net.HttpWebRequest]::Create($url)
    $request.Proxy=$null
    $request.AllowAutoRedirect=$false
    $request.Method=$method
    $request.Timeout=15000
    $request.ReadWriteTimeout=15000
    $request.Accept='application/json'
    $request.UserAgent='ChicagoShining-Runner-Health/1.0'
    $request.Headers.Add('Cache-Control','no-cache')
    foreach($k in $headers.Keys){$request.Headers.Add($k,[string]$headers[$k])}
    if($null -ne $body){
        $bytes=[Text.Encoding]::UTF8.GetBytes(($body|ConvertTo-Json -Compress))
        $request.ContentType='application/json'
        $request.ContentLength=$bytes.Length
        $stream=$request.GetRequestStream()
        try{$stream.Write($bytes,0,$bytes.Length)}finally{$stream.Dispose()}
    }
    $response=$request.GetResponse()
    try{
        Need ([int]$response.StatusCode -eq 200) 'HTTP status not confirmed'
        $reader=[IO.StreamReader]::new($response.GetResponseStream())
        try{
            $buffer=New-Object char[] 1048577
            $n=$reader.ReadBlock($buffer,0,$buffer.Length)
            Need ($n -gt 0 -and $n -le 1048576) 'HTTP response length invalid'
            return ((-join $buffer[0..($n-1)])|ConvertFrom-Json)
        }finally{$reader.Dispose()}
    }finally{$response.Dispose()}
}
function Get-PortOwners([int]$port){
    try{$rows=@(Get-NetTCPConnection -State Listen -ErrorAction Stop)}
    catch{if($_.FullyQualifiedErrorId -notmatch 'CmdletizationQuery_NotFound'){throw};$rows=@()}
    return @($rows|Where-Object LocalPort -eq $port|Select-Object -ExpandProperty OwningProcess -Unique)
}
function Assert-EmptyPorts{
    Need (@(Get-PortOwners 3350).Count -eq 0 -and @(Get-PortOwners 3351).Count -eq 0) 'Recovery ports not empty'
}
function Assert-LegacyFenced{
    foreach($name in @('SM-Pipeline Runner Limited Start','SM-Pipeline Local Service Watchdog')){
        Need ((Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction Stop).State -eq 'Disabled') 'Legacy launcher not fenced'
    }
    $hourly=Get-ScheduledTask -TaskName 'ChicagoShining Desk Companion Hourly' -TaskPath '\' -ErrorAction SilentlyContinue
    Need ($null -eq $hourly -or $hourly.State -eq 'Disabled') 'Hourly companion not fenced'
    foreach($location in @([Environment]::GetFolderPath('Startup'),[Environment]::GetFolderPath('CommonStartup'))){
        if($location){
            $matches=@(Get-ChildItem -LiteralPath $location -File -ErrorAction Stop|Where-Object {$_.BaseName -match '(?i)start.*chicago.?shining.*services'})
            Need ($matches.Count -eq 0) 'Legacy startup shortcut still present'
        }
    }
}
function Assert-OldIntent{
    $marker=Get-Content -LiteralPath $active -Raw|ConvertFrom-Json
    $journal=Get-Content -LiteralPath $journalPath -Raw|ConvertFrom-Json
    Need ($marker.schema -eq 1 -and $marker.supervisor_commit -ceq $prior -and $marker.initial_runner_commit -ceq $initial -and $marker.inventory_digest -cmatch '^[a-f0-9]{64}$' -and $null -eq $marker.initial_activation_recovery) 'Exact installed supervisor marker not verified'
    Need ($journal.schema -eq 1 -and $journal.source -ceq $source -and $journal.pending -is [bool] -and $journal.pending -eq $true -and @($journal.PSObject.Properties).Count -eq 3) 'Exact pending original intent not verified'
    Need (@(Get-ChildItem -LiteralPath $state -Filter 'intent.json.pre-deploy-4273-*.bak' -File).Count -eq 0) 'Interrupted deployment recovery already attempted'
    return $marker
}
function Assert-OriginalStatus{
    $status=Invoke-RunnerSupervisorControl -Operation status
    Need ($status.state -eq 'uncertain' -and $status.source -ceq $source -and $status.deployment_fenced -eq $true -and $status.recovery_failures -eq 0) 'Exact interrupted deployment fence is not eligible'
}
# Original activation has two long-lived OS console helpers, one per
# supervisor/launcher, both born within 11 ms of their exact parent.
# They are not business workloads. Accept only positively verified system
# console infrastructure; never terminate these helper PIDs ourselves.
function Test-RecoveryConsoleHost($child,$parent,$all){
    if($null -eq $parent -or $child.Name -ine 'conhost.exe' -or
        $child.SessionId -ne 0 -or $parent.SessionId -ne 0 -or
        $child.ParentProcessId -ne $parent.ProcessId -or
        -not $child.CreationDate -or -not $parent.CreationDate){return $false}
    $delta=($child.CreationDate-$parent.CreationDate).TotalMilliseconds
    if($delta -lt 0 -or $delta -gt 1000 -or @($all|Where-Object ParentProcessId -eq $child.ProcessId).Count -ne 0){return $false}
    $expected=Join-Path $env:SystemRoot 'System32\conhost.exe'
    $image=[string]$child.ExecutablePath
    if([string]::IsNullOrWhiteSpace($image)){
        # Elevated same-host query, identity correlated to the observed CIM
        # creation time. No inference from a process name or missing path.
        try{
            $p=Get-Process -Id $child.ProcessId -ErrorAction Stop
            try{
                if($p.HasExited -or $p.SessionId -ne 0 -or
                    [Math]::Abs(($p.StartTime.ToUniversalTime()-$child.CreationDate.ToUniversalTime()).TotalMilliseconds) -ge 1){return $false}
                $image=[string]$p.Path
            }finally{$p.Dispose()}
        }catch{return $false}
    }
    if($image -ine $expected){return $false}
    $sig=Get-AuthenticodeSignature -LiteralPath $expected -ErrorAction Stop
    if($sig.Status -ne 'Valid' -or $null -eq $sig.SignerCertificate -or
        $sig.SignerCertificate.Subject -notmatch '(^|,\s*)CN=Microsoft (Windows|Corporation)(,|$)'){return $false}
    $owner=Invoke-CimMethod -InputObject $child -MethodName GetOwnerSid -ErrorAction Stop
    if($owner.ReturnValue -ne 0 -or $owner.Sid -notin @($sid,'S-1-5-18')){return $false}
    # An elevated read must establish the same process again after signature
    # verification. Refuse PID reuse, an unexpected child, or missing evidence.
    $again=@(Get-CimInstance Win32_Process -Filter ('ProcessId='+[int]$child.ProcessId) -ErrorAction Stop)
    if($again.Count -ne 1 -or $again[0].ProcessId -ne $child.ProcessId -or
        $again[0].ParentProcessId -ne $parent.ProcessId -or
        $again[0].CreationDate -ne $child.CreationDate -or
        $again[0].SessionId -ne 0 -or $again[0].Name -ine 'conhost.exe'){return $false}
    return $true
}
function Get-RecoveryTree{
    param([switch]$AllowAdditionalChildren,[switch]$CheckConsoleHosts)
    $runnerIds=@(Get-PortOwners 3350);$superIds=@(Get-PortOwners 3351)
    Need ($runnerIds.Count -eq 1 -and $superIds.Count -eq 1) 'Exact listeners unavailable'
    $all=@(Get-CimInstance Win32_Process -ErrorAction Stop)
    $listener=@($all|Where-Object ProcessId -eq $runnerIds[0])
    $super=@($all|Where-Object ProcessId -eq $superIds[0])
    Need ($listener.Count -eq 1 -and $super.Count -eq 1) 'Listener identity unavailable'
    $listener=$listener[0];$super=$super[0]
    $launcher=@($all|Where-Object ProcessId -eq $listener.ParentProcessId)
    Need ($launcher.Count -eq 1) 'Launcher identity unavailable'
    $launcher=$launcher[0]
    Need ($launcher.ParentProcessId -eq $super.ProcessId -and $super.CreationDate -le $launcher.CreationDate -and $launcher.CreationDate -le $listener.CreationDate) 'Exact process ancestry not verified'
    $expectedLauncher=Join-Path $runtime '.venv\Scripts\python.exe'
    $homeLines=@(Get-Content -LiteralPath (Join-Path $runtime '.venv\pyvenv.cfg')|Where-Object {$_ -match '^\s*home\s*='})
    Need ($homeLines.Count -eq 1) 'Venv base identity unavailable'
    $basePython=Join-Path (($homeLines[0] -split '=',2)[1].Trim()) 'python.exe'
    $entry=Join-Path $code 'supervisor.py'
    $superArgs='^\s*(?:"'+[regex]::Escape($exe)+'"|'+[regex]::Escape($exe)+')\s+-I\s+-B\s+"'+[regex]::Escape($entry)+'"\s*$'
    $runnerArgs='^\s*(?:"[^"]+"|\S+)\s+-B\s+(?:"app\.py"|app\.py)\s*$'
    Need ($super.ExecutablePath -ieq $exe -and $super.CommandLine -match $superArgs -and $launcher.ExecutablePath -ieq $expectedLauncher -and $launcher.CommandLine -match $runnerArgs -and $listener.ExecutablePath -in @($basePython,$expectedLauncher) -and $listener.CommandLine -match $runnerArgs) 'Fixed process executable/arguments not verified'
    foreach($p in @($super,$launcher,$listener)){
        $owner=Invoke-CimMethod -InputObject $p -MethodName GetOwnerSid -ErrorAction Stop
        Need ($p.SessionId -eq 0 -and $p.CreationDate -and $owner.ReturnValue -eq 0 -and $owner.Sid -eq $sid) 'Session 0 owner identity not verified'
    }
    $ids=@($super.ProcessId,$launcher.ProcessId,$listener.ProcessId)
    if($CheckConsoleHosts -or -not $AllowAdditionalChildren){
        $extras=@($all|Where-Object {$_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids})
        $verifiedConsoleIds=@()
        foreach($parent in @($super,$launcher)){
            $hosts=@($extras|Where-Object {$_.ParentProcessId -eq $parent.ProcessId -and $_.Name -ieq 'conhost.exe' -and $_.CreationDate -and
                ($_.CreationDate-$parent.CreationDate).TotalMilliseconds -ge 0 -and ($_.CreationDate-$parent.CreationDate).TotalMilliseconds -le 1000})
            Need ($hosts.Count -le 1) 'Original console host identity unverified'
            foreach($hostProcess in $hosts){
                Need (Test-RecoveryConsoleHost $hostProcess $parent $all) 'Original console host identity unverified'
                $verifiedConsoleIds+=@($hostProcess.ProcessId)
            }
        }
        if($CheckConsoleHosts){Write-Host ('RUNNER4273_CONSOLE_HOSTS_VERIFIED='+$verifiedConsoleIds.Count)}
        $otherChildren=@($extras|Where-Object {$_.ProcessId -notin $verifiedConsoleIds})
        Need ($AllowAdditionalChildren -or $otherChildren.Count -eq 0) 'Additional child process present; preserve incumbent'
    }
    return @($super,$launcher,$listener)
}
function TreeStamp($tree){
    return (($tree|ForEach-Object {"$($_.ProcessId):$($_.ParentProcessId):$($_.CreationDate.ToUniversalTime().Ticks):$($_.ExecutablePath)"}) -join '|')
}
function Assert-RecoveryProtectedFile([string]$path){
    $item=Get-Item -LiteralPath $path -Force
    Need (-not $item.PSIsContainer -and -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) 'Protected replacement path unverified'
    $acl=Get-Acl -LiteralPath $path
    $trusted=@('S-1-5-32-544','S-1-5-18')
    $owner=$acl.GetOwner([Security.Principal.SecurityIdentifier]).Value
    Need ($owner -in $trusted) 'Protected replacement owner unverified'
    $mask=[Security.AccessControl.FileSystemRights]::Write -bor [Security.AccessControl.FileSystemRights]::Delete -bor [Security.AccessControl.FileSystemRights]::ChangePermissions -bor [Security.AccessControl.FileSystemRights]::TakeOwnership
    foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
        if($rule.AccessControlType -ne 'Allow'){continue}
        Need ($rule.IdentityReference.Value -in ($trusted+@($sid))) 'Unexpected replacement ACL grant'
        if($rule.IdentityReference.Value -notin $trusted){Need (-not ($rule.FileSystemRights -band $mask)) 'Replacement writable by limited identity'}
    }
}
function Replace-Protected([string]$dest,[byte[]]$bytes){
    # All files are preverified. Existing ACL/owner are retained and checked.
    $tmp=$dest+'.recovery-'+[guid]::NewGuid().ToString('N')+'.tmp'
    $backup=$dest+'.pre-recovery-'+[guid]::NewGuid().ToString('N')+'.bak'
    Assert-RecoveryProtectedFile $dest
    [IO.File]::WriteAllBytes($tmp,$bytes)
    $acl=Get-Acl -LiteralPath $tmp
    $acl.SetOwner($admins)
    Set-Acl -LiteralPath $tmp -AclObject $acl
    [IO.File]::Replace($tmp,$dest,$backup)
    foreach($path in @($dest,$backup)){
        $acl=Get-Acl -LiteralPath $path
        $acl.SetOwner($admins)
        Set-Acl -LiteralPath $path -AclObject $acl
        Assert-RecoveryProtectedFile $path
    }
    Need ((BlobHash ([IO.File]::ReadAllBytes($dest))) -ceq (BlobHash $bytes) -and (Test-Path -LiteralPath $backup -PathType Leaf)) 'Protected replacement not confirmed'
}
function Assert-Health($h,[string]$version){
    Need ($h.version -ceq $version) 'Runner version not verified'
    foreach($key in @('ok','supabase_pipeline_writes','workload_governor_enabled','studio_concurrent_render_trial')){
        Need ($h.$key -is [bool] -and $h.$key -eq $true) 'Runner positive health field not verified'
    }
    foreach($key in @('recovery_read_only','recovery_producer_only_enabled')){
        Need ($h.$key -is [bool] -and $h.$key -eq $false) 'Runner recovery mode not verified'
    }
    $p=$h.studio_concurrent_render_claim_protocol
    Need (($p -is [int] -or $p -is [long]) -and $p -eq 1) 'Runner claim protocol not verified'
    foreach($key in @('studio_write_source','studio_phase6_write_source','studio_runner_output_read_source','studio_runner_content_read_source')){Need ($h.$key -ceq 'supabase') 'Runner authority not verified'}
}
function Get-RecoveryRendererCounts{
    $h=FixedJson 'http://127.0.0.1:3333/health'
    Need ($h.ok -is [bool] -and $h.ok -eq $true) 'Renderer health not verified'
    $counts=[ordered]@{}
    foreach($key in @('remotionActiveRenders','remotionInFlightJobs','remotionPreparingJobs','remotionQueuedRenders')){
        $v=$h.$key
        Need (($v -is [int] -or $v -is [long]) -and $v -ge 0) 'Renderer counter not verified'
        $counts[$key]=$v
    }
    return $counts
}
function Assert-RendererIdle{
    $counts=Get-RecoveryRendererCounts
    Need (@($counts.Values|Where-Object {$_ -ne 0}).Count -eq 0) 'Renderer not idle; no interruption'
}
function Assert-OpsIdle{
    $h=FixedJson 'http://127.0.0.1:3361/api/status' 'GET' $opsHeaders
    Need ($h.ok -is [bool] -and $h.ok -eq $true -and $h.hostname -ieq 'JOE-GAMING' -and $null -ne $h.PSObject.Properties['activeJobId']) 'Ops status unverified'
    Need ($null -eq $h.activeJobId) 'Ops job active'
}
function Get-RecoveryFailureCode($record){
    # Only fixed guard messages and numeric HTTP status. Never echo arbitrary
    # exceptions, command arguments, response bodies or authentication data.
    switch -Exact ($record.Exception.Message){
        'Ops status unverified' {return 'ops_status_unverified'}
        'Ops job active' {return 'ops_busy'}
        'Ops remained busy during bounded drain' {return 'ops_busy_timeout'}
        'Incumbent changed' {return 'process_tree_changed'}
        'Additional child process present; preserve incumbent' {return 'additional_child'}
        'Original console host identity unverified' {return 'console_identity_unverified'}
        'Workload did not drain within bounded window' {return 'drain_timeout'}
        'runner quiescence unverifiable' {return 'quiescence_unverified'}
        'runner quiescence counters missing or invalid' {return 'counter_invalid'}
        'runner quiescence counter collision' {return 'counter_collision'}
        'Renderer health not verified' {return 'renderer_health_unverified'}
        'Renderer counter not verified' {return 'renderer_counter_invalid'}
        'Renderer not idle; no interruption' {return 'renderer_busy'}
        'Maintenance ownership not confirmed' {return 'lease_unconfirmed'}
        'Process tree changed before stop' {return 'process_tree_changed'}
        'Original source changed during drain' {return 'source_changed'}
        'Process tree changed after source verification' {return 'process_tree_changed'}
        'Workload drain no longer proven' {return 'workload_not_idle'}
        'Final drain no longer proven' {return 'workload_not_idle'}
        'Maintenance too old for stop' {return 'lease_too_old'}
        'Own maintenance release not acknowledged' {return 'lease_release_unconfirmed'}
        'Own token release unconfirmed' {return 'lease_release_unconfirmed'}
        'Admission release readback not confirmed' {return 'lease_release_readback_unconfirmed'}
        'Protected replacement owner unverified' {return 'replacement_owner_unverified'}
        'Protected replacement path unverified' {return 'replacement_path_unverified'}
        'Unexpected replacement ACL grant' {return 'replacement_acl_unverified'}
        'Replacement writable by limited identity' {return 'replacement_acl_unverified'}
        'New retained ownership not proven; do not retry' {return 'owned_start_unverified'}
    }
    $e=$record.Exception
    while($null -ne $e){
        if($e -is [Net.WebException] -and $e.Response -is [Net.HttpWebResponse]){
            return ('http_'+[int]$e.Response.StatusCode)
        }
        $e=$e.InnerException
    }
    return 'unclassified'
}
function Wait-RecoveryOpsIdle {
    $clock=[Diagnostics.Stopwatch]::StartNew()
    $reported=$false
    do{
        try{Assert-OpsIdle;return}catch{
            if((Get-RecoveryFailureCode $_) -ne 'ops_busy'){throw}
            if(-not $reported){Write-Host 'RUNNER4273_OPS_WAIT=BUSY_NO_MAINTENANCE';$reported=$true}
        }
        Start-Sleep -Seconds 3
    }while($clock.Elapsed.TotalSeconds -lt 90)
    throw 'Ops job active'
}
function Wait-RecoveryDrain($clock,[string]$stamp){
    $last=''
    do{
        try{Assert-OpsIdle}catch{
            if((Get-RecoveryFailureCode $_) -ne 'ops_busy'){throw}
            # No stop or source change while another job holds Ops. Its
            # natural completion is followed by every original proof anew.
            if($last -cne 'ops_busy'){Write-Host 'RUNNER4273_DRAIN_PROGRESS ops=busy awaiting_idle=true';$last='ops_busy'}
            Start-Sleep -Seconds 3
            continue
        }
        $counts=Get-RunnerDeploymentDrainCounts (FixedJson 'http://127.0.0.1:3350/admin/workload' 'GET' $headers) $false
        $renderer=Get-RecoveryRendererCounts
        $busy=@($counts.Values|Where-Object {$_ -ne 0}).Count
        $renderBusy=@($renderer.Values|Where-Object {$_ -ne 0}).Count
        # Check the exact core tree every time. A normal transient child may
        # finish after the workload counter reaches zero. Never terminate it.
        Need ((TreeStamp (Get-RecoveryTree -AllowAdditionalChildren)) -ceq $stamp) 'Process tree changed before stop'
        $children='not_checked'
        if($busy -eq 0 -and $renderBusy -eq 0){
            try{
                Need ((TreeStamp (Get-RecoveryTree)) -ceq $stamp) 'Process tree changed before stop'
                $children='clear'
            }catch{
                if((Get-RecoveryFailureCode $_) -ne 'additional_child'){throw}
                $children='busy'
            }
        }
        $summary=('active_jobs='+$counts.active_jobs+' busy_counters='+$busy+' renderer_busy_counters='+$renderBusy+' children='+$children)
        if($summary -cne $last){Write-Host ('RUNNER4273_DRAIN_PROGRESS '+$summary);$last=$summary}
        if($busy -eq 0 -and $renderBusy -eq 0 -and $children -eq 'clear'){
            Need ($clock.Elapsed.TotalSeconds -lt 480) 'Workload did not drain within bounded window'
            return
        }
        Start-Sleep -Seconds 3
    }while($clock.Elapsed.TotalSeconds -lt 480)
    if($last -ceq 'ops_busy'){throw 'Ops remained busy during bounded drain'}
    throw 'Workload did not drain within bounded window'
}
function Confirm-RecoveryMaintenanceReleased([string]$stamp,[string]$token){
    Need ($token -cmatch '^[a-f0-9]{32}$') 'Maintenance ownership not confirmed'
    Need ((TreeStamp (Get-RecoveryTree -AllowAdditionalChildren)) -ceq $stamp) 'Incumbent changed'
    $snapshot=FixedJson 'http://127.0.0.1:3350/admin/workload' 'GET' $headers
    Need ($snapshot.ok -is [bool] -and $snapshot.ok -eq $true -and $snapshot.smv1_maintenance_active -is [bool]) 'Maintenance ownership not confirmed'
    if($snapshot.smv1_maintenance_active){
        $end=FixedJson 'http://127.0.0.1:3350/admin/workload/smv1-maintenance' 'POST' $headers @{action='end';token=$token}
        Need ($end.ok -is [bool] -and $end.ok -eq $true) 'Own token release unconfirmed'
        $snapshot=FixedJson 'http://127.0.0.1:3350/admin/workload' 'GET' $headers
        Need ($snapshot.ok -is [bool] -and $snapshot.ok -eq $true -and $snapshot.smv1_maintenance_active -is [bool] -and $snapshot.smv1_maintenance_active -eq $false) 'Admission release readback not confirmed'
    }
    Write-Host 'RUNNER4273_MAINTENANCE_INACTIVE=CONFIRMED'
}
Need ($env:COMPUTERNAME -ieq 'JOE-GAMING' -and ([Security.Principal.WindowsPrincipal]$who).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -and [Diagnostics.Process]::GetCurrentProcess().SessionId -ne 0) 'Owner-local Administrator maintenance required'
Need ($PreflightOnly -or ($ConfirmMaintenanceWindow -and $ConfirmLegacyLaunchersFenced)) 'Apply requires explicit maintenance and launcher fencing confirmations'
$origin=@(GitRead @('remote','get-url','origin'))
Need ($origin.Count -eq 1 -and $origin[0] -match '(?i)github\.com[/:]jtl6713/SM-Pipeline-V2(?:\.git)?$') 'Git origin unverified'
$main=@(GitRead @('rev-parse','origin/main'))
Need ($main.Count -eq 1 -and $main[0] -ceq $Commit -and $Commit -cne $prior) 'Exact current approved origin/main required'
& git.exe -C $repo merge-base --is-ancestor $prior $Commit
Need ($LASTEXITCODE -eq 0) 'Original supervisor ancestry unverified'
& git.exe -C $repo merge-base --is-ancestor $failed $Commit
Need ($LASTEXITCODE -eq 0) 'Failed deployment ancestry unverified'
# Retain installed supervisor bytes; Assert-RunnerSupervisorTask verifies them.
Need ($PSCommandPath -ieq (Join-Path $repo 'deploy\local-services\Recover-RunnerDeployment4273.ps1')) 'Run only the approved checkout recovery script'
$null=Read-Approved 'deploy/local-services/Recover-RunnerDeployment4273.ps1'
. ([scriptblock]::Create((Convert-ApprovedScriptText (Read-Approved 'deploy/local-services/Runner-SupervisorControl.ps1'))))
. (Get-ApprovedDrainGuard (Read-Approved 'deploy/local-services/Deploy-SMService.ps1'))
$task=Assert-RunnerSupervisorTask -RequireRunning
Need ($task.Settings.RestartCount -eq 0) 'Unexpected automatic task restart policy'
Assert-LegacyFenced
$oldMarker=Assert-OldIntent
Assert-OriginalStatus
$tree=Get-RecoveryTree -AllowAdditionalChildren -CheckConsoleHosts
$stamp=TreeStamp $tree
$sourceResult=@(& $exe -I -B (Join-Path $code 'verify_boot_source.py') $source)
Need ($LASTEXITCODE -eq 0 -and $sourceResult.Count -eq 1 -and $sourceResult[0].StartsWith('RUNNER3396_ACTIVATION_SOURCE=')) 'Original installed source/receipt not verified'
$identity=$sourceResult[0].Substring('RUNNER3396_ACTIVATION_SOURCE='.Length)|ConvertFrom-Json
Need ($identity.commit -ceq $source -and $identity.digest -cmatch '^[0-9a-f]{64}) 'Original inventory changed'
Assert-Health (FixedJson 'http://127.0.0.1:3350/health') $identity.version
Assert-Health (FixedJson 'https://pipeline.chicagoshining.com/health') $identity.version
$lines=@(Get-Content -LiteralPath (Join-Path $runtime '.env')|Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
Need ($lines.Count -eq 1) 'Runner authentication unavailable'
$secret=($lines[0] -split '=',2)[1].Trim().Trim('"').Trim([char]39)
Need ($secret.Length -ge 24) 'Runner authentication invalid'
$headers=@{'X-Pipeline-Secret'=$secret}
$opsLines=@(Get-Content -LiteralPath (Join-Path $base 'Services\ops-dashboard\.env')|Where-Object {$_ -match '^\s*DASHBOARD_TOKEN\s*='})
Need ($opsLines.Count -eq 1) 'Ops authentication unavailable'
$opsKey=($opsLines[0] -split '=',2)[1].Trim().Trim('"').Trim([char]39)
Need ($opsKey.Length -gt 0) 'Ops authentication invalid'
$opsHeaders=@{Authorization=('Bearer '+$opsKey)}
Wait-RecoveryOpsIdle
$snapshot=FixedJson 'http://127.0.0.1:3350/admin/workload' 'GET' $headers
Need ($snapshot.smv1_maintenance_active -is [bool] -and $snapshot.smv1_maintenance_active -eq $false) 'Another maintenance owner or unavailable state; no change'
# Before acquiring any lease, prove the exact current counter contracts.
# Bootstrap=true is observation only: the mutation path below always uses false.
$initialCounts=Get-RunnerDeploymentDrainCounts $snapshot $true
$initialRendererCounts=Get-RecoveryRendererCounts
$token=[guid]::NewGuid().ToString('N')
$leaseAttempted=$false;$leased=$false;$stopAttempted=$false;$verified=$false;$handles=@();$stage='preflight'
try{
    foreach($p in $tree){
        $proc=Get-Process -Id $p.ProcessId -ErrorAction Stop
        $handles+=@($proc)
        $null=$proc.Handle
        Need (-not $proc.HasExited -and $proc.SessionId -eq 0 -and [Math]::Abs(($proc.StartTime.ToUniversalTime()-$p.CreationDate.ToUniversalTime()).TotalMilliseconds) -lt 1) 'Retained process identity changed'
    }
    Need ((TreeStamp (Get-RecoveryTree -AllowAdditionalChildren)) -ceq $stamp) 'Process tree changed before drain'
    Write-Output ('RUNNER4273_RECOVERY_PREFLIGHT=PASS active_jobs='+$initialCounts.active_jobs+' renderer_active='+$initialRendererCounts.remotionActiveRenders+' maintenance_active=false')
    if($PreflightOnly){
        Write-Output 'RUNNER4273_RECOVERY_READ_ONLY=COMPLETE no_lease=true no_stop=true no_install=true'
        return
    }
    $stage='lease-begin'
    Wait-RecoveryOpsIdle
    $clock=[Diagnostics.Stopwatch]::StartNew()
    $leaseAttempted=$true
    $gate=FixedJson 'http://127.0.0.1:3350/admin/workload/smv1-maintenance' 'POST' $headers @{action='begin';token=$token}
    Need ($gate.ok -is [bool] -and $gate.ok -eq $true) 'Maintenance ownership not confirmed'
    $leased=$true
    Write-Host 'RUNNER4273_MAINTENANCE_ACQUIRED=PASS'
    $stage='drain-wait'
    Wait-RecoveryDrain $clock $stamp
    $stage='drain-renderer'
    Assert-RendererIdle
    $stage='drain-ops'
    Assert-OpsIdle
    $stage='drain-task'
    $null=Assert-RunnerSupervisorTask -RequireRunning
    $null=Assert-OldIntent
    Assert-OriginalStatus
    Assert-LegacyFenced
    $stage='drain-process-tree'
    Need ((TreeStamp (Get-RecoveryTree)) -ceq $stamp) 'Process tree changed before stop'
    $stage='drain-counts'
    $counts=Get-RunnerDeploymentDrainCounts (FixedJson 'http://127.0.0.1:3350/admin/workload' 'GET' $headers) $false
    Need (@($counts.Values|Where-Object {$_ -ne 0}).Count -eq 0) 'Workload drain no longer proven'
    $stage='drain-source'
    $again=@(& $exe -I -B (Join-Path $code 'verify_boot_source.py') $source)
    Need ($LASTEXITCODE -eq 0 -and $again.Count -eq 1 -and $again[0] -ceq $sourceResult[0]) 'Original source changed during drain'
    $stage='drain-final-tree'
    Need ((TreeStamp (Get-RecoveryTree)) -ceq $stamp) 'Process tree changed after source verification'
    $stage='drain-final-ops'
    Assert-OpsIdle
    $stage='drain-final-counts'
    $counts=Get-RunnerDeploymentDrainCounts (FixedJson 'http://127.0.0.1:3350/admin/workload' 'GET' $headers) $false
    Need (@($counts.Values|Where-Object {$_ -ne 0}).Count -eq 0) 'Final drain no longer proven'
    Need ($clock.Elapsed.TotalSeconds -lt 600) 'Maintenance too old for stop'
    Write-Output 'RUNNER4273_RECOVERY_DRAIN=PASS'
    $stage='exact-stop'
    $stopAttempted=$true
    # Same retained-handle stop primitive as the reviewed normal deployment.
    # No process tree kill, PID-only adoption or new stop authority.
    $handles[2].Kill()
    Need ($handles[2].WaitForExit(15000)) 'Exact listener exit not proven'
    Need ($handles[1].WaitForExit(15000)) 'Exact launcher exit not proven'
    Need (@(Get-PortOwners 3350).Count -eq 0 -and @(Get-PortOwners 3351).Count -eq 1 -and (Get-PortOwners 3351) -eq $tree[0].ProcessId) 'Replacement or missing supervisor listener'
    Assert-OriginalStatus
    $handles[0].Kill()
    Need ($handles[0].WaitForExit(15000)) 'Exact old supervisor exit not proven'
    Assert-EmptyPorts
    Disable-ScheduledTask -TaskName $taskName -TaskPath '\'|Out-Null
    Need ((Get-ScheduledTask -TaskName $taskName -TaskPath '\').State -eq 'Disabled') 'Task not disabled for code replacement'
    Write-Output 'RUNNER4273_RECOVERY_EXACT_STOP=PASS'
    $stage='restore-verified-prior-intent'
    $null=Assert-OldIntent
    Assert-EmptyPorts
    # Deployment failed before installing any source. Confirm the complete
    # prior inventory and deployment receipt again while both ports are empty.
    $again=@(& $exe -I -B (Join-Path $code 'verify_boot_source.py') $source)
    Need ($LASTEXITCODE -eq 0 -and $again.Count -eq 1 -and $again[0] -ceq $sourceResult[0]) 'Original source changed during drain'
    # Atomic rollback of the interrupted intent, not adoption of a live child.
    # Preserve the exact pending journal and existing ACL; do not edit the
    # marker, supervisor binary, task principal, or Runner source.
    $item=Get-Item -LiteralPath $journalPath -Force
    Need (-not $item.PSIsContainer -and -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) 'Journal file identity unverified'
    $oldBytes=[IO.File]::ReadAllBytes($journalPath)
    $oldAcl=(Get-Acl -LiteralPath $journalPath).Sddl
    $temp=$journalPath+'.restore-'+[guid]::NewGuid().ToString('N')+'.tmp'
    $backup=$journalPath+'.pre-deploy-4273-'+[guid]::NewGuid().ToString('N')+'.bak'
    $clean=@{schema=1;source=$source;pending=$false}|ConvertTo-Json -Compress
    [IO.File]::WriteAllText($temp,$clean,[Text.Encoding]::ASCII)
    $null=Assert-OldIntent
    Assert-EmptyPorts
    Need ((BlobHash ([IO.File]::ReadAllBytes($journalPath))) -ceq (BlobHash $oldBytes)) 'Pending journal changed'
    [IO.File]::Replace($temp,$journalPath,$backup)
    Need ((BlobHash ([IO.File]::ReadAllBytes($backup))) -ceq (BlobHash $oldBytes) -and (Get-Acl -LiteralPath $journalPath).Sddl -ceq $oldAcl) 'Journal rollback backup or ACL unverified'
    Assert-EmptyPorts
    Assert-LegacyFenced
    Need ($clock.Elapsed.TotalSeconds -lt 900) 'Maintenance window too old to start'
    Enable-ScheduledTask -TaskName $taskName -TaskPath '\'|Out-Null
    try{$null=Assert-RunnerSupervisorTask;Assert-EmptyPorts}catch{
        if((Get-ScheduledTask -TaskName $taskName -TaskPath '\').State -eq 'Ready'){Disable-ScheduledTask -TaskName $taskName -TaskPath '\'|Out-Null}
        throw
    }
    $stage='new-owned-start'
    Start-ScheduledTask -TaskName $taskName -TaskPath '\'
    $deadline=[DateTime]::UtcNow.AddSeconds(240)
    do{
        Start-Sleep -Seconds 3
        if(@(Get-PortOwners 3351).Count -eq 1){break}
    }while([DateTime]::UtcNow -lt $deadline)
    Need (@(Get-PortOwners 3351).Count -eq 1) 'New supervisor listener not confirmed'
    $null=Assert-RunnerSupervisorTask -RequireRunning
    $new=Invoke-RunnerSupervisorControl -Operation status
    Need ($new.state -eq 'running' -and $new.source -ceq $source -and $new.deployment_fenced -eq $false -and $new.owned_listener.session -eq 0 -and $new.owned_listener.inventory_digest -ceq $identity.digest) 'New retained ownership not proven; do not retry'
    $newTree=Get-RecoveryTree -AllowAdditionalChildren
    Need ($new.owned_listener.supervisor_pid -eq $newTree[0].ProcessId -and $new.owned_listener.launcher_pid -eq $newTree[1].ProcessId -and $new.owned_listener.listener_pid -eq $newTree[2].ProcessId) 'Owned listener/port identity mismatch'
    $journal=Get-Content -LiteralPath $journalPath -Raw|ConvertFrom-Json
    Need ($journal.schema -eq 1 -and $journal.source -ceq $source -and $journal.pending -eq $false) 'Lifecycle journal not committed'
    Need ((BlobHash ([IO.File]::ReadAllBytes($backup))) -ceq (BlobHash $oldBytes)) 'Interrupted journal backup not proven'
    Assert-Health (FixedJson 'http://127.0.0.1:3350/health') $identity.version
    Assert-Health (FixedJson 'https://pipeline.chicagoshining.com/health') $identity.version
    $counts=Get-RunnerDeploymentDrainCounts (FixedJson 'http://127.0.0.1:3350/admin/workload' 'GET' $headers) $false
    Need (@($counts.Values|Where-Object {$_ -ne 0}).Count -eq 0 -and $clock.Elapsed.TotalSeconds -lt 1500) 'Post-start maintenance not proven'
    $null=Assert-RunnerSupervisorTask -RequireRunning
    $verified=$true
    $stage='release-owned-maintenance'
    $end=FixedJson 'http://127.0.0.1:3350/admin/workload/smv1-maintenance' 'POST' $headers @{action='end';token=$token}
    Need ($end.ok -eq $true) 'Own maintenance release not acknowledged'
    $leased=$false
    $snapshot=FixedJson 'http://127.0.0.1:3350/admin/workload' 'GET' $headers
    Need ($snapshot.smv1_maintenance_active -eq $false) 'Admission release readback not confirmed'
    Write-Output "RUNNER4273_RECOVERY_ACCEPTANCE=PASS supervisor_commit=$prior runner_source=$source journal_pending=false owned_session=0"
}catch{
    # No automatic retry or rollback after a potentially accepted stop/start.
    # Never release someone else's token or delete a pending journal/marker.
    $failure=$_
    $failureCode=Get-RecoveryFailureCode $failure
    $failureLine=$failure.InvocationInfo.ScriptLineNumber
    # An HTTP response can be lost after the begin transaction commits. Our
    # exact token can release only our lease, never a different owner's.
    if($leaseAttempted -and -not $stopAttempted){
        try{
            Confirm-RecoveryMaintenanceReleased $stamp $token
        }catch{Write-Warning ('RUNNER4273_MAINTENANCE_RELEASE=UNCONFIRMED reason='+(Get-RecoveryFailureCode $_))}
    }
    if($stage -eq 'preflight'){
        # All explicit guard messages are fixed text; raw exception details may
        # contain local paths or credentials. Show only safe fixed diagnostics.
        throw "RUNNER4273_RECOVERY_PREFLIGHT=REFUSED reason=$failureCode line=$failureLine exception=$($failure.Exception.GetType().Name); no service mutation"
    }
    throw "RUNNER4273_RECOVERY_UNCONFIRMED stage=$stage stop_attempted=$stopAttempted verified=$verified reason=$failureCode line=$failureLine exception=$($failure.Exception.GetType().Name); do not retry blindly"
}finally{
    foreach($handle in $handles){$handle.Dispose()}
}
 -and $identity.version -ceq '2026-12-12-city-island-format-recovery-4522') 'Original inventory changed'
Assert-Health (FixedJson 'http://127.0.0.1:3350/health') $identity.version
Assert-Health (FixedJson 'https://pipeline.chicagoshining.com/health') $identity.version
$lines=@(Get-Content -LiteralPath (Join-Path $runtime '.env')|Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
Need ($lines.Count -eq 1) 'Runner authentication unavailable'
$secret=($lines[0] -split '=',2)[1].Trim().Trim('"').Trim([char]39)
Need ($secret.Length -ge 24) 'Runner authentication invalid'
$headers=@{'X-Pipeline-Secret'=$secret}
$opsLines=@(Get-Content -LiteralPath (Join-Path $base 'Services\ops-dashboard\.env')|Where-Object {$_ -match '^\s*DASHBOARD_TOKEN\s*='})
Need ($opsLines.Count -eq 1) 'Ops authentication unavailable'
$opsKey=($opsLines[0] -split '=',2)[1].Trim().Trim('"').Trim([char]39)
Need ($opsKey.Length -gt 0) 'Ops authentication invalid'
$opsHeaders=@{Authorization=('Bearer '+$opsKey)}
Wait-RecoveryOpsIdle
$snapshot=FixedJson 'http://127.0.0.1:3350/admin/workload' 'GET' $headers
Need ($snapshot.smv1_maintenance_active -is [bool] -and $snapshot.smv1_maintenance_active -eq $false) 'Another maintenance owner or unavailable state; no change'
# Before acquiring any lease, prove the exact current counter contracts.
# Bootstrap=true is observation only: the mutation path below always uses false.
$initialCounts=Get-RunnerDeploymentDrainCounts $snapshot $true
$initialRendererCounts=Get-RecoveryRendererCounts
$token=[guid]::NewGuid().ToString('N')
$leaseAttempted=$false;$leased=$false;$stopAttempted=$false;$verified=$false;$handles=@();$stage='preflight'
try{
    foreach($p in $tree){
        $proc=Get-Process -Id $p.ProcessId -ErrorAction Stop
        $handles+=@($proc)
        $null=$proc.Handle
        Need (-not $proc.HasExited -and $proc.SessionId -eq 0 -and [Math]::Abs(($proc.StartTime.ToUniversalTime()-$p.CreationDate.ToUniversalTime()).TotalMilliseconds) -lt 1) 'Retained process identity changed'
    }
    Need ((TreeStamp (Get-RecoveryTree -AllowAdditionalChildren)) -ceq $stamp) 'Process tree changed before drain'
    Write-Output ('RUNNER4273_RECOVERY_PREFLIGHT=PASS active_jobs='+$initialCounts.active_jobs+' renderer_active='+$initialRendererCounts.remotionActiveRenders+' maintenance_active=false')
    if($PreflightOnly){
        Write-Output 'RUNNER4273_RECOVERY_READ_ONLY=COMPLETE no_lease=true no_stop=true no_install=true'
        return
    }
    $stage='lease-begin'
    Wait-RecoveryOpsIdle
    $clock=[Diagnostics.Stopwatch]::StartNew()
    $leaseAttempted=$true
    $gate=FixedJson 'http://127.0.0.1:3350/admin/workload/smv1-maintenance' 'POST' $headers @{action='begin';token=$token}
    Need ($gate.ok -is [bool] -and $gate.ok -eq $true) 'Maintenance ownership not confirmed'
    $leased=$true
    Write-Host 'RUNNER4273_MAINTENANCE_ACQUIRED=PASS'
    $stage='drain-wait'
    Wait-RecoveryDrain $clock $stamp
    $stage='drain-renderer'
    Assert-RendererIdle
    $stage='drain-ops'
    Assert-OpsIdle
    $stage='drain-task'
    $null=Assert-RunnerSupervisorTask -RequireRunning
    $null=Assert-OldIntent
    Assert-OriginalStatus
    Assert-LegacyFenced
    $stage='drain-process-tree'
    Need ((TreeStamp (Get-RecoveryTree)) -ceq $stamp) 'Process tree changed before stop'
    $stage='drain-counts'
    $counts=Get-RunnerDeploymentDrainCounts (FixedJson 'http://127.0.0.1:3350/admin/workload' 'GET' $headers) $false
    Need (@($counts.Values|Where-Object {$_ -ne 0}).Count -eq 0) 'Workload drain no longer proven'
    $stage='drain-source'
    $again=@(& $exe -I -B (Join-Path $code 'verify_boot_source.py') $source)
    Need ($LASTEXITCODE -eq 0 -and $again.Count -eq 1 -and $again[0] -ceq $sourceResult[0]) 'Original source changed during drain'
    $stage='drain-final-tree'
    Need ((TreeStamp (Get-RecoveryTree)) -ceq $stamp) 'Process tree changed after source verification'
    $stage='drain-final-ops'
    Assert-OpsIdle
    $stage='drain-final-counts'
    $counts=Get-RunnerDeploymentDrainCounts (FixedJson 'http://127.0.0.1:3350/admin/workload' 'GET' $headers) $false
    Need (@($counts.Values|Where-Object {$_ -ne 0}).Count -eq 0) 'Final drain no longer proven'
    Need ($clock.Elapsed.TotalSeconds -lt 600) 'Maintenance too old for stop'
    Write-Output 'RUNNER4273_RECOVERY_DRAIN=PASS'
    $stage='exact-stop'
    $stopAttempted=$true
    # Same retained-handle stop primitive as the reviewed normal deployment.
    # No process tree kill, PID-only adoption or new stop authority.
    $handles[2].Kill()
    Need ($handles[2].WaitForExit(15000)) 'Exact listener exit not proven'
    Need ($handles[1].WaitForExit(15000)) 'Exact launcher exit not proven'
    Need (@(Get-PortOwners 3350).Count -eq 0 -and @(Get-PortOwners 3351).Count -eq 1 -and (Get-PortOwners 3351) -eq $tree[0].ProcessId) 'Replacement or missing supervisor listener'
    Assert-OriginalStatus
    $handles[0].Kill()
    Need ($handles[0].WaitForExit(15000)) 'Exact old supervisor exit not proven'
    Assert-EmptyPorts
    Disable-ScheduledTask -TaskName $taskName -TaskPath '\'|Out-Null
    Need ((Get-ScheduledTask -TaskName $taskName -TaskPath '\').State -eq 'Disabled') 'Task not disabled for code replacement'
    Write-Output 'RUNNER4273_RECOVERY_EXACT_STOP=PASS'
    $stage='protected-install'
    $null=Assert-OldIntent
    Assert-EmptyPorts
    foreach($file in $files){Replace-Protected (Join-Path $code $file) ([byte[]]$approved[$file])}
    $nonce=[guid]::NewGuid().ToString('N')
    $expires=[DateTimeOffset]::UtcNow.AddMinutes(5).ToUnixTimeSeconds()
    $marker=@{schema=1;supervisor_commit=$Commit;initial_runner_commit=$source;inventory_digest=$identity.digest;initial_activation_recovery=@{prior_supervisor=$prior;source=$source;nonce=$nonce;expires_utc=$expires}}|ConvertTo-Json -Compress
    Replace-Protected $active ([Text.Encoding]::ASCII.GetBytes($marker))
    # Journal remains pending until new supervisor owns and verifies its child.
    $journal=Get-Content -LiteralPath $journalPath -Raw|ConvertFrom-Json
    Need ($journal.source -ceq $source -and $journal.pending -eq $true) 'Pending intent changed during installation'
    Assert-EmptyPorts
    Assert-LegacyFenced
    Need ($clock.Elapsed.TotalSeconds -lt 900) 'Maintenance window too old to start'
    Enable-ScheduledTask -TaskName $taskName -TaskPath '\'|Out-Null
    try{$null=Assert-RunnerSupervisorTask;Assert-EmptyPorts}catch{
        if((Get-ScheduledTask -TaskName $taskName -TaskPath '\').State -eq 'Ready'){Disable-ScheduledTask -TaskName $taskName -TaskPath '\'|Out-Null}
        throw
    }
    $stage='new-owned-start'
    Start-ScheduledTask -TaskName $taskName -TaskPath '\'
    $deadline=[DateTime]::UtcNow.AddSeconds(240)
    do{
        Start-Sleep -Seconds 3
        if(@(Get-PortOwners 3351).Count -eq 1){break}
    }while([DateTime]::UtcNow -lt $deadline)
    Need (@(Get-PortOwners 3351).Count -eq 1) 'New supervisor listener not confirmed'
    $null=Assert-RunnerSupervisorTask -RequireRunning
    $new=Invoke-RunnerSupervisorControl -Operation status
    Need ($new.state -eq 'running' -and $new.source -ceq $source -and $new.deployment_fenced -eq $false -and $new.owned_listener.session -eq 0 -and $new.owned_listener.inventory_digest -ceq $identity.digest) 'New retained ownership not proven; do not retry'
    $newTree=Get-RecoveryTree -AllowAdditionalChildren
    Need ($new.owned_listener.supervisor_pid -eq $newTree[0].ProcessId -and $new.owned_listener.launcher_pid -eq $newTree[1].ProcessId -and $new.owned_listener.listener_pid -eq $newTree[2].ProcessId) 'Owned listener/port identity mismatch'
    $journal=Get-Content -LiteralPath $journalPath -Raw|ConvertFrom-Json
    Need ($journal.schema -eq 1 -and $journal.source -ceq $source -and $journal.pending -eq $false) 'Lifecycle journal not committed'
    Need ((Get-Content -LiteralPath (Join-Path $state 'initial-activation-recovery.used') -Raw).Trim() -ceq $nonce) 'One-time consumption not proven'
    Assert-Health (FixedJson 'http://127.0.0.1:3350/health') $identity.version
    Assert-Health (FixedJson 'https://pipeline.chicagoshining.com/health') $identity.version
    $counts=Get-RunnerDeploymentDrainCounts (FixedJson 'http://127.0.0.1:3350/admin/workload' 'GET' $headers) $false
    Need (@($counts.Values|Where-Object {$_ -ne 0}).Count -eq 0 -and $clock.Elapsed.TotalSeconds -lt 1500) 'Post-start maintenance not proven'
    # Revoke the now-consumed permit. Preserve the activation marker and source.
    $clean=@{schema=1;supervisor_commit=$Commit;initial_runner_commit=$source;inventory_digest=$identity.digest}|ConvertTo-Json -Compress
    Replace-Protected $active ([Text.Encoding]::ASCII.GetBytes($clean))
    $null=Assert-RunnerSupervisorTask -RequireRunning
    $verified=$true
    $stage='release-owned-maintenance'
    $end=FixedJson 'http://127.0.0.1:3350/admin/workload/smv1-maintenance' 'POST' $headers @{action='end';token=$token}
    Need ($end.ok -eq $true) 'Own maintenance release not acknowledged'
    $leased=$false
    $snapshot=FixedJson 'http://127.0.0.1:3350/admin/workload' 'GET' $headers
    Need ($snapshot.smv1_maintenance_active -eq $false) 'Admission release readback not confirmed'
    Write-Output "RUNNER4273_RECOVERY_ACCEPTANCE=PASS supervisor_commit=$Commit runner_source=$source journal_pending=false owned_session=0"
}catch{
    # No automatic retry or rollback after a potentially accepted stop/start.
    # Never release someone else's token or delete a pending journal/marker.
    $failure=$_
    $failureCode=Get-RecoveryFailureCode $failure
    $failureLine=$failure.InvocationInfo.ScriptLineNumber
    # An HTTP response can be lost after the begin transaction commits. Our
    # exact token can release only our lease, never a different owner's.
    if($leaseAttempted -and -not $stopAttempted){
        try{
            Confirm-RecoveryMaintenanceReleased $stamp $token
        }catch{Write-Warning ('RUNNER4273_MAINTENANCE_RELEASE=UNCONFIRMED reason='+(Get-RecoveryFailureCode $_))}
    }
    if($stage -eq 'preflight'){
        # All explicit guard messages are fixed text; raw exception details may
        # contain local paths or credentials. Show only safe fixed diagnostics.
        throw "RUNNER4273_RECOVERY_PREFLIGHT=REFUSED reason=$failureCode line=$failureLine exception=$($failure.Exception.GetType().Name); no service mutation"
    }
    throw "RUNNER4273_RECOVERY_UNCONFIRMED stage=$stage stop_attempted=$stopAttempted verified=$verified reason=$failureCode line=$failureLine exception=$($failure.Exception.GetType().Name); do not retry blindly"
}finally{
    foreach($handle in $handles){$handle.Dispose()}
}
