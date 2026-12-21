# Read-only protected Ops observation. No task, journal, admission, or service writes.
$ErrorActionPreference='Stop'
$scopes=@('worker_heavy','smv1_drain','photo_group','transfer','ratio','supabase_read','supabase_write','library_image_upload','library_image_classify')
function Get-ObservationCounts($snapshot){
    if($snapshot.ok -ne $true -or $snapshot.enabled -ne $true){throw 'Governor unavailable'}
    if($snapshot.smv1_maintenance_active -isnot [bool]){throw 'Maintenance observation invalid'}
    $slots=$snapshot.active_resource_slots
    $counts=[ordered]@{active_jobs=$snapshot.active_jobs}
    foreach($scope in $scopes){
        if($null -eq $slots -or $null -eq $slots.PSObject.Properties[$scope]){throw 'Missing counter'}
        $counts[$scope]=$slots.PSObject.Properties[$scope].Value
    }
    foreach($property in $slots.PSObject.Properties){
        if($property.Name -eq 'active_jobs'){throw 'Counter collision'}
        if(-not $counts.Contains($property.Name)){$counts[$property.Name]=$property.Value}
    }
    foreach($value in $counts.Values){
        if(($value -isnot [int] -and $value -isnot [long]) -or $value -lt 0){throw 'Invalid counter'}
    }
    return $counts
}
if($env:RUNNER3396_OBSERVE_FIXTURE -eq '1'){
    $slots=[ordered]@{}
    foreach($scope in $scopes){$slots[$scope]=0}
    $snapshot=[pscustomobject]@{ok=$true;enabled=$true;smv1_maintenance_active=$true;active_jobs=0;active_resource_slots=[pscustomobject]$slots}
    if((Get-ObservationCounts $snapshot).Count -ne 10){throw 'Fixture count mismatch'}
    foreach($scope in $scopes){
        $snapshot.active_resource_slots.$scope=1
        if((Get-ObservationCounts $snapshot)[$scope] -ne 1){throw 'Busy scope lost'}
        $snapshot.active_resource_slots.$scope=$false
        $refused=$false
        try{Get-ObservationCounts $snapshot|Out-Null}catch{$refused=$true}
        if(-not $refused){throw 'Malformed scope accepted'}
        $snapshot.active_resource_slots.$scope=0
    }
    Write-Output 'RUNNER3396_OBSERVER_FIXTURE=PASS'
    return
}
$root=Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'SM-Pipeline-V2-Runner-Supervisor'
$runtime='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service'
$who=[Security.Principal.WindowsIdentity]::GetCurrent()
$admin=([Security.Principal.WindowsPrincipal]$who).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Write-Output "RUNNER3396_OBSERVER_ELEVATED=$admin"
foreach($entry in @(@('SUPERVISOR','SM-Pipeline Runner Supervisor'),@('LEGACY','SM-Pipeline Runner Limited Start'),@('WATCHDOG','SM-Pipeline Local Service Watchdog'),@('BOOT','SM-Pipeline Boot Startup'),@('AME','SM-Pipeline AME Unattended Test'))){
    try{
        $task=Get-ScheduledTask -TaskName $entry[1] -TaskPath '\' -ErrorAction Stop
        Write-Output ('RUNNER3396_'+$entry[0]+'_TASK='+$task.State)
    }catch{Write-Output ('RUNNER3396_'+$entry[0]+'_TASK=unavailable')}
}
try{
    $marker=Get-Content -LiteralPath (Join-Path $root 'active.json') -Raw|ConvertFrom-Json
    if($marker.schema -ne 1 -or $marker.supervisor_commit -cnotmatch '^[0-9a-f]{40}$' -or $marker.initial_runner_commit -cnotmatch '^[0-9a-f]{40}$' -or $marker.inventory_digest -cnotmatch '^[0-9a-f]{64}$'){throw 'Marker invalid'}
    Write-Output ('RUNNER3396_INSTALLED_SUPERVISOR_COMMIT='+$marker.supervisor_commit)
    Write-Output ('RUNNER3396_INITIAL_RUNNER_COMMIT='+$marker.initial_runner_commit)
    $journal=Get-Content -LiteralPath (Join-Path $root 'private\state\intent.json') -Raw|ConvertFrom-Json
    if($journal.schema -ne 1 -or $journal.source -cnotmatch '^[0-9a-f]{40}$' -or $journal.pending -isnot [bool]){throw 'Journal invalid'}
    Write-Output ('RUNNER3396_JOURNAL_SOURCE='+$journal.source)
    Write-Output ('RUNNER3396_JOURNAL_PENDING='+$journal.pending)
}catch{Write-Output 'RUNNER3396_JOURNAL_OR_MARKER=unavailable'}
try{
    # Use the exact previously approved local read-only client, not a mutable checkout.
    # The Ops API limits commands to 8000 characters; do not enlarge or bypass that limit.
    $repo='D:\Content Creation\ChicagoShining Pipeline\Source Control\SM-Pipeline-V2'
    $commit='0c61c2e64e9dbdc25b75928491341f3c210d5d28'
    $object=$commit+':deploy/local-services/Runner-SupervisorControl.ps1'
    & git.exe -C $repo merge-base --is-ancestor $commit origin/main
    if($LASTEXITCODE -ne 0){throw 'Approved control ancestry unavailable'}
    $blob=@(& git.exe -C $repo rev-parse $object)
    if($LASTEXITCODE -ne 0 -or $blob.Count -ne 1 -or $blob[0] -cne 'c25de3ced98d68373e4395043edd48131d384f3d'){throw 'Approved control blob unavailable'}
    $client=@(& git.exe -C $repo show $object)
    if($LASTEXITCODE -ne 0 -or $client.Count -lt 1){throw 'Approved control source unavailable'}
    . ([scriptblock]::Create(($client -join [Environment]::NewLine)))
    $null=Assert-RunnerSupervisorTask -RequireRunning
    Write-Output 'RUNNER3396_PROTECTED_TASK_INTEGRITY=True'
    $status=Invoke-RunnerSupervisorControl -Operation status
    if($status.state -notin @('running','stopped','uncertain','recovering') -or $status.deployment_fenced -isnot [bool]){throw 'Status invalid'}
    Write-Output ('RUNNER3396_SUPERVISOR_STATE='+$status.state)
    Write-Output ('RUNNER3396_DEPLOYMENT_FENCED='+$status.deployment_fenced)
    Write-Output ('RUNNER3396_RETAINED_OWNED_LISTENER='+[bool]($status.owned_listener -and $status.owned_listener.session -eq 0))
}catch{Write-Output 'RUNNER3396_PROTECTED_TASK_OR_RPC=unavailable'}
try{
    $lines=@(Get-Content -LiteralPath (Join-Path $runtime '.env')|Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
    if($lines.Count -ne 1){throw 'Runner auth unavailable'}
    $secret=($lines[0] -split '=',2)[1].Trim().Trim('"').Trim([char]39)
    if($secret.Length -lt 24){throw 'Runner auth invalid'}
    $request=[Net.HttpWebRequest]::Create('http://127.0.0.1:3350/admin/workload')
    $request.Proxy=$null
    $request.AllowAutoRedirect=$false
    $request.Method='GET'
    $request.Timeout=15000
    $request.ReadWriteTimeout=15000
    $request.Headers.Add('X-Pipeline-Secret',$secret)
    $response=$request.GetResponse()
    try{
        if([int]$response.StatusCode -ne 200){throw 'Workload status invalid'}
        $reader=[IO.StreamReader]::new($response.GetResponseStream())
        try{
            $buffer=New-Object char[] 1048577
            $n=$reader.ReadBlock($buffer,0,$buffer.Length)
            if($n -le 0 -or $n -gt 1048576){throw 'Workload response invalid'}
            $snapshot=(-join $buffer[0..($n-1)])|ConvertFrom-Json
        }finally{$reader.Dispose()}
    }finally{$response.Dispose()}
    $counts=Get-ObservationCounts $snapshot
    Write-Output ('RUNNER3396_MAINTENANCE_ACTIVE='+$snapshot.smv1_maintenance_active)
    Write-Output ('RUNNER3396_ALL_OBSERVED_COUNTS_ZERO='+(@($counts.Values|Where-Object {$_ -ne 0}).Count -eq 0))
    foreach($key in @('active_jobs')+$scopes){Write-Output ('RUNNER3396_COUNT_'+$key.ToUpperInvariant()+'='+$counts[$key])}
    Write-Output ('RUNNER3396_ADDITIONAL_SCOPES='+($counts.Count-10))
}catch{Write-Output 'RUNNER3396_GOVERNOR_OBSERVATION=unavailable'}
try{
    $m=Get-Content -LiteralPath (Join-Path $runtime '.smv2-deployment.json') -Raw|ConvertFrom-Json
    if($m.deployed_commit -cmatch '^[a-f0-9]{40}$'){Write-Output ('RUNNER3396_RECORDED_COMMIT='+$m.deployed_commit)}
}catch{}
foreach($scope in @('LOCAL','PUBLIC')){
    $url=if($scope -eq 'LOCAL'){'http://127.0.0.1:3350/health'}else{'https://pipeline.chicagoshining.com/health'}
    $version='unavailable'
    try{
        $h=Invoke-RestMethod -Uri $url -TimeoutSec 10
        if($h.ok -eq $true -and $h.version -cmatch '^[a-zA-Z0-9_-]{1,120}$'){$version=$h.version}
    }catch{}
    Write-Output ('RUNNER3396_'+$scope+'_HEALTH_VERSION='+$version)
}
Write-Output 'RUNNER3396_OBSERVATION_ONLY=COMPLETE'
