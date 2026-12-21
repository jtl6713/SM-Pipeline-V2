<#
One-time locally authorized stop of the exact unattended Remotion listener.
No remote shell elevation, task registration, new process launch, or config change.
Run interactively as administrator only during the approved protected cutover.
#>
param(
    [Parameter(Mandatory=$true)]
    [ValidatePattern('^[a-f0-9]{40}$')]
    [string]$Commit,
    [switch]$AdaptiveTwoTrial
)
$ErrorActionPreference='Stop'
$principal=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if(-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'Administrator PowerShell required for this one-time stop'}
$root='D:\Content Creation\ChicagoShining Pipeline\Services\Remotion_Renderer'
$runnerRoot='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service'
$dir=Join-Path $root 'render-props'
$request=Join-Path $dir 'owner-assisted-stop-4403.json'
$archive=Join-Path $dir 'terminal-status-handoff-4403.json'
$prior=if($AdaptiveTwoTrial){'107ad3bae4af918f1269f2888d2233cb25f1da63'}else{'747fbfdec8b68a195004b82d6e59f251a88213c2'}
$node='C:\Program Files\nodejs\node.exe'
$legacy=if($AdaptiveTwoTrial){'2026-12-09-4403-concurrent-memory-v1'}else{'2026-12-06-4090-interrupted-recovery-v1'}

function Read-PlainFile([string]$Path,[long]$MaxBytes){
    $item=Get-Item -LiteralPath $Path -ErrorAction Stop
    if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $item.Length -lt 1 -or $item.Length -gt $MaxBytes){throw 'owner stop file identity unverified'}
    [IO.File]::ReadAllText($Path)
}
function Assert-Request($r){
    $now=[DateTimeOffset]::UtcNow
    $expectedMode=if($AdaptiveTwoTrial){'adaptive_two'}else{'inactive_release'}
    $mode=if($null -eq $r.mode){'inactive_release'}else{[string]$r.mode}
    if($mode -cne $expectedMode){throw 'request mode mismatch'}
    if($r.schema -ne 1 -or $r.commit -cne $Commit -or ($r.pid -isnot [int] -and $r.pid -isnot [long]) -or $r.pid -le 0 -or $r.pid -gt [int]::MaxValue -or
       $r.archive_sha256 -cnotmatch '^[a-f0-9]{64}$'){throw 'request identity unverified'}
    $issued=[DateTimeOffset]::Parse([string]$r.issued_utc)
    $expires=[DateTimeOffset]::Parse([string]$r.expires_utc)
    if($issued -gt $now -or $expires -le $now.AddSeconds(15) -or
       ($expires-$issued).TotalSeconds -gt 121 -or ($now-$issued).TotalSeconds -gt 120){throw 'request expired or deadline unverified'}
}
# Windows launchers may preserve horizontal padding around the same two
# arguments. Accept only the exact executable and exact renderer script;
# never allow extra arguments, shell syntax or a different entry point.
function Assert-ExactRendererProcess($p,$r,[string]$node){
    if(-not $p -or $p.ProcessId -ne $r.pid){throw 'renderer PID mismatch'}
    if($p.SessionId -ne 0){throw 'renderer session mismatch'}
    if($p.Name -ine 'node.exe'){throw 'renderer process name mismatch'}
    if([string]$p.ExecutablePath -ine $node){throw 'renderer executable path mismatch'}
    $pattern='\A[ \t]*"'+[regex]::Escape($node)+'"[ \t]+render-server\.js[ \t]*\z'
    if([string]$p.CommandLine -inotmatch $pattern){throw 'renderer exact command arguments mismatch'}
    if(-not $p.CreationDate -or $p.CreationDate.ToUniversalTime().ToString('o') -cne $r.created_utc){throw 'renderer creation timestamp mismatch'}
}
function Assert-FencesAndIdentity($r){
    Assert-Request $r
    if((Read-PlainFile (Join-Path $root '.smv2-deployment.json') 1048576 | ConvertFrom-Json).deployed_commit -cne $prior){throw 'prior release mismatch'}
    $ids=@(Get-NetTCPConnection -State Listen -ErrorAction Stop|Where-Object {$_.LocalPort -eq 3333}|Select-Object -ExpandProperty OwningProcess -Unique)
    if($ids.Count -ne 1 -or $ids[0] -ne $r.pid){throw 'listener changed'}
    $p=Get-CimInstance Win32_Process -Filter "ProcessId=$($r.pid)" -ErrorAction Stop
    Assert-ExactRendererProcess $p $r $node
    $owner=Invoke-CimMethod -InputObject $p -MethodName GetOwner -ErrorAction Stop
    if($owner.ReturnValue -ne 0 -or ($owner.Domain+'\'+$owner.User) -ine [Security.Principal.WindowsIdentity]::GetCurrent().Name){throw 'renderer owner mismatch'}
    $publicCode=$null
    try{$response=Invoke-WebRequest -Uri ('https://render.chicagoshining.com/render?owner-stop='+[guid]::NewGuid().ToString('N')) -Method Get -UseBasicParsing -TimeoutSec 10 -Headers @{'Cache-Control'='no-cache'};$publicCode=[int]$response.StatusCode}
    catch{if($_.Exception.Response){$publicCode=[int]$_.Exception.Response.StatusCode}}
    if($publicCode -ne 503){throw 'public admission fence unverified'}
    $h=Invoke-RestMethod -Uri 'http://127.0.0.1:3333/health' -TimeoutSec 10
    if($h.ok -ne $true -or $h.version -cne $legacy -or $h.remotionMaxConcurrent -ne 1 -or
       ($AdaptiveTwoTrial -and $h.remotionExecutionCapacity.enabled -ne $false) -or
       $h.admissionFence.version -ne 1 -or $h.admissionFence.admissionClosed -ne $true -or
       $h.admissionFence.admittedOperationsDrained -ne $true -or $h.admissionFence.remainingMs -lt 35000){throw 'renderer fence unverified'}
    foreach($n in @($h.remotionActiveRenders,$h.remotionInFlightJobs,$h.remotionPreparingJobs,$h.remotionQueuedRenders,$h.admissionFence.activeAcceptedOperations)){
        if(($n -isnot [int] -and $n -isnot [long]) -or $n -ne 0){throw 'renderer not drained'}
    }
    $lines=@(Get-Content -LiteralPath (Join-Path $runnerRoot '.env')|Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
    if($lines.Count -ne 1){throw 'runner authorization unavailable'}
    $key=([string]($lines[0] -split '=',2)[1]).Trim().Trim('"').Trim([char]39)
    if($key.Length -lt 24){throw 'runner authorization unavailable'}
    try{
        $w=Invoke-RestMethod -Uri 'http://127.0.0.1:3350/admin/workload' -Headers @{'X-Pipeline-Secret'=$key} -TimeoutSec 10
        if($w.ok -ne $true -or $w.enabled -ne $true -or $w.smv1_maintenance_active -ne $true){throw 'runner maintenance not confirmed'}
        foreach($n in @($w.active_jobs,$w.active_resource_slots.worker_heavy,$w.active_resource_slots.smv1_drain,$w.active_resource_slots.photo_group,$w.active_resource_slots.transfer,$w.active_resource_slots.ratio)){
            if(($n -isnot [int] -and $n -isnot [long]) -or $n -ne 0){throw 'runner not drained'}
        }
    }finally{Remove-Variable key,lines -ErrorAction SilentlyContinue}
    $a=Read-PlainFile $archive 33554432|ConvertFrom-Json
    if((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -cne $r.archive_sha256 -or $a.schema -ne 1 -or
       $null -eq $h.remotionJobs -or $null -eq $a.jobs -or @($a.jobs).Count -ne @($h.remotionJobs).Count -or @($a.jobs).Count -gt 512){throw 'terminal archive unverified'}
    $jobs=@{}
    foreach($j in @($a.jobs)){
        if([string]$j.jobId -cnotmatch '^job-[A-Za-z0-9_-]{8,150}$' -or $jobs.ContainsKey($j.jobId) -or $j.status -notin @('completed','failed')){throw 'terminal archive identity unverified'}
        $jobs[$j.jobId]=$j
    }
    foreach($j in @($h.remotionJobs)){
        $saved=$jobs[$j.jobId]
        if(-not $saved -or $j.status -notin @('completed','failed') -or $j.holdsRemotionSlot -ne $false -or
           $saved.status -cne $j.status -or $saved.filename -cne $j.filename -or $saved.createdAt -cne $j.createdAt -or
           $saved.updatedAt -cne $j.updatedAt){throw 'terminal inventory changed'}
        $jobs.Remove($j.jobId)
    }
    if($jobs.Count -ne 0){throw 'terminal inventory changed'}
    Assert-Request $r
    return $p
}

$dirItem=Get-Item -LiteralPath $dir -ErrorAction Stop
if(-not $dirItem.PSIsContainer -or ($dirItem.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'request directory identity unverified'}
Write-Host 'Waiting up to six minutes for the protected cutover to finish its drain and issue the exact stop request.'
$waitUntil=[DateTime]::UtcNow.AddMinutes(6)
while(-not (Test-Path -LiteralPath $request -PathType Leaf)){
    if([DateTime]::UtcNow -ge $waitUntil){throw 'No protected stop request appeared; nothing stopped'}
    Start-Sleep -Seconds 1
}
$raw=Read-PlainFile $request 4096
$r=$raw|ConvertFrom-Json
$p=Assert-FencesAndIdentity $r
Write-Host ("Verified fenced, drained Remotion listener PID {0}; approved target {1}" -f $p.ProcessId,$Commit)
if((Read-Host 'Type STOP REMOTION to authorize stopping only this listener') -cne 'STOP REMOTION'){throw 'operator declined; nothing stopped'}
if((Read-PlainFile $request 4096) -cne $raw){throw 'request changed'}
$p=Assert-FencesAndIdentity $r
$process=Get-Process -Id $p.ProcessId -ErrorAction Stop
try{
    $null=$process.Handle
    if($process.HasExited -or [Math]::Abs(($process.StartTime.ToUniversalTime()-$p.CreationDate.ToUniversalTime()).TotalSeconds) -gt 1){throw 'process identity changed'}
    if((Read-PlainFile $request 4096) -cne $raw){throw 'request changed'}
    $lastIds=@(Get-NetTCPConnection -State Listen -ErrorAction Stop|Where-Object {$_.LocalPort -eq 3333}|Select-Object -ExpandProperty OwningProcess -Unique)
    if($lastIds.Count -ne 1 -or $lastIds[0] -ne $p.ProcessId){throw 'listener changed immediately before stop'}
    $lastHealth=Invoke-RestMethod -Uri 'http://127.0.0.1:3333/health' -TimeoutSec 5
    if($lastHealth.ok -ne $true -or $lastHealth.version -cne $legacy -or ($AdaptiveTwoTrial -and ($lastHealth.remotionMaxConcurrent -ne 1 -or $lastHealth.remotionExecutionCapacity.enabled -ne $false)) -or $lastHealth.admissionFence.admissionClosed -ne $true -or
       $lastHealth.admissionFence.admittedOperationsDrained -ne $true -or $lastHealth.admissionFence.remainingMs -lt 30000){throw 'final renderer fence unverified'}
    foreach($n in @($lastHealth.remotionActiveRenders,$lastHealth.remotionInFlightJobs,$lastHealth.remotionPreparingJobs,$lastHealth.remotionQueuedRenders,$lastHealth.admissionFence.activeAcceptedOperations)){
        if(($n -isnot [int] -and $n -isnot [long]) -or $n -ne 0){throw 'renderer no longer drained'}
    }
    if((Read-PlainFile $request 4096) -cne $raw){throw 'request changed immediately before stop'}
    Assert-Request $r
    $process.Kill()
    if(-not $process.WaitForExit(10000)){throw 'exact renderer exit unverified'}
    Write-Host 'Exact renderer listener stopped. Protected non-elevated deployment owns the restart and final verification.'
}finally{$process.Dispose()}
