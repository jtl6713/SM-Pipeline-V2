param(
    [ValidateSet('frame-extractor','remotion-renderer','watermark','voiceover-normalizer','youtube-uploader','youtube-uploader-la','youtube-uploader-nyc','youtube-uploader-miami','pipeline-runner','timing-engine','ops-dashboard')]
    [string]$Service,

    [string]$Commit = '',

    [switch]$PlanOnly,

    [switch]$RollbackLatest,

    [switch]$Yes,
    [switch]$RemotionControlledBootstrap,
    [switch]$RemotionOwnerAssistedStop,
    [switch]$RemotionAdaptiveTwoTrial,
    [switch]$RemotionAdaptiveThreeTrial,
    [switch]$RemotionInitialCredentialBootstrap,
    [string]$RemotionTerminalHandoffScript = '',

    [string]$PipelineRoot = 'D:\Content Creation\ChicagoShining Pipeline',

    [string]$RepoRoot = ''
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$script:RemotionAdaptiveTwoLaunch=$false
if($RemotionAdaptiveThreeTrial){
    if($RemotionAdaptiveTwoTrial -or $RemotionOwnerAssistedStop -or $Service -ne 'remotion-renderer'){throw 'adaptive three requires exclusive verified Ops stop mode'}
    $RemotionAdaptiveTwoTrial=$true
}
$adaptivePriorCap=if($RemotionAdaptiveThreeTrial){2}else{1}
$adaptivePriorEnabled=[bool]$RemotionAdaptiveThreeTrial
$adaptiveNextCap=if($RemotionAdaptiveThreeTrial){3}else{2}
$adaptivePriorCommit=if($RemotionAdaptiveThreeTrial){'92089794a6a2d6d9dfdf43a984c3e991e185ed59'}else{'107ad3bae4af918f1269f2888d2233cb25f1da63'}
$FrameworkVersion = '1.0.2-keep-dirty-checkout'

if ([string]::IsNullOrWhiteSpace($RepoRoot)) {
    $RepoRoot = Join-Path $PipelineRoot 'Source Control\SM-Pipeline-V2'
}

$ToolsRoot = Join-Path $PipelineRoot 'Source Control\Production-Start-Stop-Verify-Services'
$BackupBase = Join-Path $PipelineRoot 'Deployment Backups\Local Services'
$LogBase = Join-Path $PipelineRoot 'Deployment Logs\Local Services'
$HelperBase = Join-Path $ToolsRoot '_deployment_helpers'

$ServiceMap = @{
    'frame-extractor' = @{
        DisplayName = 'Frame Extractor'
        RepoPath = 'services\frame-extractor'
        RuntimePath = 'Services\Frame_Extractor'
        Port = 3334
        PublicUrl = 'https://frames.chicagoshining.com'
        WindowTitle = '1 LOC Frame Extractor :3334'
        StartKind = 'batch'
        StartFile = 'start-frame-extractor.bat'
        DependencyKind = 'python'
        RuntimeDirs = @('.venv','venv','__pycache__','work','public\frames','extractor-private-scratch-v1')
    }
    'remotion-renderer' = @{
        DisplayName = 'Remotion Renderer'
        RepoPath = 'services\remotion-renderer'
        RuntimePath = 'Services\Remotion_Renderer'
        Port = 3333
        PublicUrl = 'https://render.chicagoshining.com'
        WindowTitle = '2 LOC Remotion Renderer :3333'
        StartKind = 'node'
        StartFile = 'render-server.js'
        DependencyKind = 'node'
        # Exclude multi-GB runtime trees from New-SourceBackup / Get-SafeLiveFiles.
        # Top-level render-assets alone is not enough: live boxes still hold
        # public\render-assets (legacy), job-assets (current), and public-empty.
        # Recursing those during step 4/8 hangs the Ops deploy for hours.
        RuntimeDirs = @(
            'node_modules',
            '.cache',
            'out',
            'dist',
            'build',
            'public',
            'public\render-assets',
            'job-assets',
            'public-empty',
            'render-assets',
            'render-props',
            'artifact-release-receipts-v1',
            'selected-photo-render-admission-v1',
            'selected-photo-terminal-journal-v1',
            'managed-render-temp-v1',
            'managed-render-temp-ledger-v1',
            'renders',
            'output',
            'outputs',
            'tmp',
            'temp',
            'logs'
        )
    }
    'watermark' = @{
        DisplayName = 'Watermark'
        RepoPath = 'services\watermark'
        RuntimePath = 'Services\Watermark'
        Port = 3011
        PublicUrl = 'https://watermark.chicagoshining.com'
        WindowTitle = '3 LOC Watermark :3011'
        StartKind = 'node'
        StartFile = 'server.js'
        DependencyKind = 'node'
        RuntimeDirs = @('node_modules','tmp','temp','logs')
    }
    'voiceover-normalizer' = @{
        DisplayName = 'Voiceover Normalizer'
        RepoPath = 'services\voiceover-normalizer'
        RuntimePath = 'Services\voiceover-normalizer\service'
        Port = 3012
        PublicUrl = 'https://voiceover.chicagoshining.com'
        WindowTitle = '4 LOC Voiceover Normalizer :3012'
        StartKind = 'batch'
        StartFile = 'start-voiceover-normalizer.bat'
        DependencyKind = 'none'
        RuntimeDirs = @('tmp','temp','logs','output','outputs')
    }
    'youtube-uploader' = @{
        DisplayName = 'YouTube Uploader'
        RepoPath = 'services\youtube-uploader'
        RuntimePath = 'Services\youtube-uploader\service'
        Port = 3340
        PublicUrl = 'https://youtube-upload.chicagoshining.com'
        WindowTitle = '5 LOC YouTube Uploader :3340'
        StartKind = 'node'
        StartFile = 'youtube-upload-service.js'
        DependencyKind = 'node'
        RuntimeDirs = @('node_modules','data','tmp','temp','logs','uploads','downloads')
    }
    'youtube-uploader-la' = @{
        DisplayName = 'YouTube Uploader LA'
        RepoPath = 'services\youtube-uploader'
        RuntimePath = 'Services\youtube-uploader-la\service'
        Port = 3341
        PublicUrl = 'https://youtube-upload-la.chicagoshining.com'
        WindowTitle = '5a LOC YouTube Uploader LA :3341'
        StartKind = 'node'
        StartFile = 'youtube-upload-service.js'
        DependencyKind = 'node'
        RuntimeDirs = @('node_modules','data','tmp','temp','logs','uploads','downloads')
    }
    'youtube-uploader-nyc' = @{
        DisplayName = 'YouTube Uploader NYC'
        RepoPath = 'services\youtube-uploader'
        RuntimePath = 'Services\youtube-uploader-nyc\service'
        Port = 3342
        PublicUrl = 'https://youtube-upload-nyc.chicagoshining.com'
        WindowTitle = '5b LOC YouTube Uploader NYC :3342'
        StartKind = 'node'
        StartFile = 'youtube-upload-service.js'
        DependencyKind = 'node'
        RuntimeDirs = @('node_modules','data','tmp','temp','logs','uploads','downloads')
    }
    'youtube-uploader-miami' = @{
        DisplayName = 'YouTube Uploader Miami'
        RepoPath = 'services\youtube-uploader'
        RuntimePath = 'Services\youtube-uploader-miami\service'
        Port = 3343
        PublicUrl = 'https://youtube-upload-miami.chicagoshining.com'
        WindowTitle = '5c LOC YouTube Uploader Miami :3343'
        StartKind = 'node'
        StartFile = 'youtube-upload-service.js'
        DependencyKind = 'node'
        RuntimeDirs = @('node_modules','data','tmp','temp','logs','uploads','downloads')
    }
    'pipeline-runner' = @{
        DisplayName = 'Pipeline Runner'
        RepoPath = 'services\pipeline-runner'
        RuntimePath = 'Services\pipeline-runner\service'
        Port = 3350
        PublicUrl = 'https://pipeline.chicagoshining.com'
        WindowTitle = '6 LOC Pipeline Runner :3350'
        StartKind = 'batch'
        StartFile = 'start-pipeline-runner.bat'
        DependencyKind = 'python'
        RuntimeDirs = @('.venv','venv','__pycache__','logs','tmp','temp')
    }
    'timing-engine' = @{
        DisplayName = 'Timing Engine'
        RepoPath = 'services\timing-engine'
        RuntimePath = 'Services\timing-engine\service'
        Port = 3336
        PublicUrl = 'https://timing.chicagoshining.com'
        WindowTitle = '8 LOC Timing Engine :3336'
        StartKind = 'batch'
        StartFile = 'start-timing-engine.bat'
        DependencyKind = 'python'
        PublicHealthRequired = $false
        RuntimeDirs = @('.venv','venv','__pycache__','work','logs','tmp','temp')
    }
    'ops-dashboard' = @{
        DisplayName = 'Ops Dashboard'
        RepoPath = 'services\ops-dashboard'
        RuntimePath = 'Services\ops-dashboard'
        Port = 3361
        PublicUrl = 'https://ops.chicagoshining.com'
        WindowTitle = '10 LOC Ops Dashboard :3361'
        StartKind = 'node'
        StartFile = 'server.js'
        DependencyKind = 'none'
        PublicHealthRequired = $false
        RuntimeDirs = @('logs','tmp','temp')
    }
}

function Write-Step([string]$Text) {
    Write-Host ''
    Write-Host $Text -ForegroundColor Cyan
}

function Invoke-Native {
    param(
        [Parameter(Mandatory=$true)][string]$FilePath,
        [Parameter(Mandatory=$true)][string[]]$NativeArgs,
        [string]$WorkingDirectory = '',
        [switch]$AllowFailure
    )

    $display = $FilePath + ' ' + (($NativeArgs | ForEach-Object {
        if ($_ -match '\s') { '"' + $_ + '"' } else { $_ }
    }) -join ' ')
    Write-Host "  $display" -ForegroundColor DarkGray

    $oldPreference = $ErrorActionPreference
    $code = 999
    try {
        $ErrorActionPreference = 'Continue'
        if (-not [string]::IsNullOrWhiteSpace($WorkingDirectory)) {
            Push-Location $WorkingDirectory
        }
        try {
            & $FilePath @NativeArgs 2>&1 | ForEach-Object { Write-Host "$_" }
            $code = $LASTEXITCODE
        }
        finally {
            if (-not [string]::IsNullOrWhiteSpace($WorkingDirectory)) {
                Pop-Location
            }
        }
    }
    finally {
        $ErrorActionPreference = $oldPreference
    }

    if ($code -ne 0 -and -not $AllowFailure) {
        throw "$display failed with exit code $code"
    }
    return $code
}

function Select-Service {
    Write-Host ''
    Write-Host 'Select local service:' -ForegroundColor Cyan
    Write-Host '  1  Frame Extractor'
    Write-Host '  2  Remotion Renderer'
    Write-Host '  3  Watermark'
    Write-Host '  4  Voiceover Normalizer'
    Write-Host '  5  YouTube Uploader (Chicago)'
    Write-Host '  5l YouTube Uploader LA'
    Write-Host '  5n YouTube Uploader NYC'
    Write-Host '  5m YouTube Uploader Miami'
    Write-Host '  6  Pipeline Runner'
    Write-Host '  7  Timing Engine'
    Write-Host '  10 Ops Dashboard'
    Write-Host ''
    $choice = Read-Host 'Enter 1-7, 5l, 5n, 5m, or 10'
    switch ($choice) {
        '1' { return 'frame-extractor' }
        '2' { return 'remotion-renderer' }
        '3' { return 'watermark' }
        '4' { return 'voiceover-normalizer' }
        '5' { return 'youtube-uploader' }
        '5l' { return 'youtube-uploader-la' }
        '5n' { return 'youtube-uploader-nyc' }
        '5m' { return 'youtube-uploader-miami' }
        '6' { return 'pipeline-runner' }
        '7' { return 'timing-engine' }
        '10' { return 'ops-dashboard' }
        default { throw "Invalid service selection: $choice" }
    }
}

function Assert-PipelineRunnerHealthVersion {
    param(
        [Parameter(Mandatory = $true)][string]$RuntimeRoot,
        [Parameter(Mandatory = $true)][string]$PublicUrl
    )
    $configPath = Join-Path $RuntimeRoot 'config.py'
    if (-not (Test-Path -LiteralPath $configPath -PathType Leaf)) {
        throw 'pipeline-runner runtime config.py missing after deploy'
    }
    $configText = Get-Content -LiteralPath $configPath -Raw
    $match = [regex]::Match($configText, 'PIPELINE_RUNNER_CODE_VERSION\s*=\s*"([^"]+)"')
    if (-not $match.Success) {
        throw 'pipeline-runner runtime missing PIPELINE_RUNNER_CODE_VERSION'
    }
    $expected = $match.Groups[1].Value.Trim()
    $healthUrl = $PublicUrl.TrimEnd('/') + '/health'
    $deadline = (Get-Date).AddSeconds(60)
    $body = $null
    do {
        try {
            $resp = Invoke-WebRequest -Uri $healthUrl -UseBasicParsing -TimeoutSec 8
            if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 300) {
                $body = $resp.Content
                $json = $body | ConvertFrom-Json
                if ([string]$json.version -eq $expected) {
                    Write-Host "PASS public health version=$expected" -ForegroundColor Green
                    return
                }
            }
        }
        catch {}
        Start-Sleep -Seconds 3
    } while ((Get-Date) -lt $deadline)
    throw "pipeline-runner public health version mismatch. expected=$expected body=$body"
}

function Sync-PipelineRunnerServiceVersionPin {
    param(
        [Parameter(Mandatory = $true)][string]$SourceRoot,
        [Parameter(Mandatory = $true)][string]$RuntimeRoot
    )
    $configPath = Join-Path $SourceRoot 'config.py'
    if (-not (Test-Path -LiteralPath $configPath -PathType Leaf)) {
        Write-Host 'WARN pipeline-runner config.py missing; cannot sync SERVICE_VERSION pin.' -ForegroundColor Yellow
        return
    }
    $configText = Get-Content -LiteralPath $configPath -Raw
    $match = [regex]::Match($configText, 'PIPELINE_RUNNER_CODE_VERSION\s*=\s*"([^"]+)"')
    if (-not $match.Success) {
        $match = [regex]::Match($configText, 'SERVICE_VERSION",\s*"([^"]+)"')
    }
    if (-not $match.Success) {
        Write-Host 'WARN could not parse pipeline-runner code version from config.py' -ForegroundColor Yellow
        return
    }
    $version = $match.Groups[1].Value.Trim()
    if (-not $version) { return }
    $envPath = Join-Path $RuntimeRoot '.env'
    $lines = @()
    if (Test-Path -LiteralPath $envPath -PathType Leaf) {
        $lines = @(Get-Content -LiteralPath $envPath)
    }
    $written = $false
    $next = New-Object System.Collections.Generic.List[string]
    foreach ($line in $lines) {
        if ($line -match '^\s*SERVICE_VERSION\s*=') {
            $next.Add("SERVICE_VERSION=$version")
            $written = $true
        }
        else {
            $next.Add($line)
        }
    }
    if (-not $written) { $next.Add("SERVICE_VERSION=$version") }
    Set-Content -LiteralPath $envPath -Value $next -Encoding UTF8
    Write-Host "Synced runtime SERVICE_VERSION=$version" -ForegroundColor Green
}

function Test-IsSecretFile([System.IO.FileInfo]$File) {
    $name = $File.Name.ToLowerInvariant()
    $ext = $File.Extension.ToLowerInvariant()

    if ($name -eq '.env' -or ($name.StartsWith('.env.') -and $name -ne '.env.example')) { return $true }
    if ($name -match '^(client[_-]?secret|credentials|oauth[_-]?credentials|oauth[_-]?token|token|refresh[_-]?token).*\.json$') { return $true }
    if ($ext -in @('.pem','.key','.pfx','.p12','.crt','.cer')) { return $true }
    return $false
}

function Test-IsSourceControlOnly([System.IO.FileInfo]$File) {
    $name = $File.Name.ToLowerInvariant()
    if ($name -eq '.gitignore' -or $name -eq '.env.example') { return $true }
    if ($name -eq 'readme.md') { return $true }
    return $false
}

function Test-IsRuntimePath {
    param(
        [string]$RelativePath,
        [string[]]$RuntimeDirs
    )

    $normalized = $RelativePath.Replace('/','\').TrimStart('\')
    foreach ($runtimeDir in $RuntimeDirs) {
        $candidate = $runtimeDir.Replace('/','\').Trim('\')
        if ($normalized.Equals($candidate,[System.StringComparison]::OrdinalIgnoreCase)) { return $true }
        if ($normalized.StartsWith($candidate + '\',[System.StringComparison]::OrdinalIgnoreCase)) { return $true }
    }
    return $false
}

function Get-SafeLiveFiles {
    param(
        [string]$Root,
        [string[]]$RuntimeDirs
    )

    if (-not (Test-Path -LiteralPath $Root -PathType Container)) { return @() }

    $result = New-Object System.Collections.Generic.List[object]
    foreach ($file in @(Get-ChildItem -LiteralPath $Root -Recurse -File -Force -ErrorAction Stop)) {
        $relative = $file.FullName.Substring($Root.Length).TrimStart('\')
        if (Test-IsRuntimePath -RelativePath $relative -RuntimeDirs $RuntimeDirs) { continue }
        if (Test-IsSecretFile $file) { continue }
        if ($file.Name -eq '.smv2-deployment.json') { continue }
        $result.Add([PSCustomObject]@{
            File = $file
            Relative = $relative
        })
    }
    return $result.ToArray()
}

function Get-DeployableSourceFiles {
    param(
        [string]$Root,
        [string[]]$RuntimeDirs
    )

    $result = New-Object System.Collections.Generic.List[object]
    foreach ($file in @(Get-ChildItem -LiteralPath $Root -Recurse -File -Force -ErrorAction Stop)) {
        $relative = $file.FullName.Substring($Root.Length).TrimStart('\')
        if (Test-IsRuntimePath -RelativePath $relative -RuntimeDirs $RuntimeDirs) { continue }
        if (Test-IsSecretFile $file) {
            throw "Secret-bearing file unexpectedly exists in Git deployment source: $relative"
        }
        if (Test-IsSourceControlOnly $file) { continue }
        $result.Add([PSCustomObject]@{
            File = $file
            Relative = $relative
        })
    }
    return $result.ToArray()
}

function Get-FileHashOrEmpty([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return '' }
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Test-HttpHealth {
    param(
        [string]$Url,
        [int]$TimeoutSeconds = 8,
        [switch]$ReturnBoolean
    )

    try {
        $r = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec $TimeoutSeconds
        $ok = ($r.StatusCode -ge 200 -and $r.StatusCode -lt 300)
    }
    catch {
        $ok = $false
    }

    if ($ReturnBoolean) { return $ok }
    if (-not $ok) { throw "Health check failed: $Url" }
}

function Wait-ServiceHealth {
    param(
        [hashtable]$Config,
        [int]$Seconds = 90
    )

    # Prefer 127.0.0.1 over localhost — Windows can prefer ::1 and hang when the
    # service only listens on IPv4 (0.0.0.0).
    $localUrl = "http://127.0.0.1:$($Config.Port)/health"
    $publicUrl = $Config.PublicUrl.TrimEnd('/') + '/health'

    $deadline = (Get-Date).AddSeconds($Seconds)
    $localOk = $false
    do {
        if (Test-HttpHealth -Url $localUrl -TimeoutSeconds 4 -ReturnBoolean) {
            $localOk = $true
            break
        }
        Start-Sleep -Seconds 2
    } while ((Get-Date) -lt $deadline)

    if (-not $localOk) {
        throw "Local service did not become healthy within $Seconds seconds: $localUrl"
    }

    $requirePublic = $true
    if ($Config.ContainsKey('PublicHealthRequired') -and -not [bool]$Config.PublicHealthRequired) {
        $requirePublic = $false
    }

    $publicDeadline = (Get-Date).AddSeconds(45)
    $publicOk = $false
    do {
        if (Test-HttpHealth -Url $publicUrl -TimeoutSeconds 6 -ReturnBoolean) {
            $publicOk = $true
            break
        }
        Start-Sleep -Seconds 2
    } while ((Get-Date) -lt $publicDeadline)

    if (-not $publicOk) {
        if ($requirePublic) {
            throw "Permanent public service route did not become healthy: $publicUrl"
        }
        Write-Host "WARN public health not required yet: $publicUrl" -ForegroundColor Yellow
    }

    Write-Host "PASS local health:  $localUrl" -ForegroundColor Green
    if ($publicOk) {
        Write-Host "PASS public health: $publicUrl" -ForegroundColor Green
    }
}

$script:Smv1Maintenance = $null

function Exit-Smv1DeploymentMaintenance {
    if (-not $script:Smv1Maintenance) { return }
    $m=$script:Smv1Maintenance
    $script:Smv1Maintenance=$null
    try {
        $body=@{action='end';token=$m.Token}|ConvertTo-Json -Compress
        $r=Invoke-RestMethod -Method POST -Uri 'http://127.0.0.1:3350/admin/workload/smv1-maintenance' -Headers $m.Headers -ContentType 'application/json' -Body $body -TimeoutSec 15
        if ($r.ok -ne $true) { throw 'maintenance release not acknowledged' }
        Write-Host 'SMV1 maintenance released.'
    } catch { Write-Warning 'SMV1 maintenance release not confirmed; bounded gate expires automatically.' }
}

# Deployment telemetry is deliberately counts-only: never print a token,
# request identifier, job payload, or the complete authenticated snapshot.
function Get-RunnerDeploymentDrainCounts($Snapshot, [bool]$Bootstrap) {
    if ($Snapshot.ok -ne $true -or $Snapshot.enabled -ne $true -or
        (!$Bootstrap -and $Snapshot.smv1_maintenance_active -ne $true)) {
        throw 'runner quiescence unverifiable'
    }
    $counts=[ordered]@{active_jobs=$Snapshot.active_jobs}
    $slots=$Snapshot.active_resource_slots
    foreach ($scope in @('worker_heavy','smv1_drain','photo_group','transfer','ratio','supabase_read','supabase_write','library_image_upload','library_image_classify')) {
        if ($null -eq $slots -or $null -eq $slots.PSObject.Properties[$scope]) {
            throw 'runner quiescence counters missing or invalid'
        }
        $counts[$scope]=$slots.PSObject.Properties[$scope].Value
    }
    # A future additive slot must not silently escape the drain check.
    foreach ($property in $slots.PSObject.Properties) {
        if ($property.Name -eq 'active_jobs') { throw 'runner quiescence counter collision' }
        if (-not $counts.Contains($property.Name)) { $counts[$property.Name]=$property.Value }
    }
    foreach ($key in @($counts.Keys)) {
        $value=$counts[$key]
        if (($value -isnot [int] -and $value -isnot [long]) -or $value -lt 0) {
            throw 'runner quiescence counters missing or invalid'
        }
    }
    return $counts
}

function Clear-OrphanedRunnerMaintenance {
    param([string]$Root)
    # The process that held the maintenance token is gone, and the token left
    # with it. The row would block claims for the rest of its 30-minute lease.
    $envFile = Join-Path $Root '.env'
    if (-not (Test-Path -LiteralPath $envFile)) {
        Write-Host 'runner_orphaned_maintenance_cleared=unconfigured'
        return
    }
    $lines = @(Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^\s*STUDIO_GOVERNOR_DB_PATH\s*=' })
    if ($lines.Count -ne 1) {
        Write-Host 'runner_orphaned_maintenance_cleared=unconfigured'
        return
    }
    $db = ([string]($lines[0] -split '=', 2)[1]).Trim().Trim('"').Trim([char]39)
    if ([string]::IsNullOrWhiteSpace($db) -or -not [IO.Path]::IsPathRooted($db) -or -not (Test-Path -LiteralPath $db)) {
        Write-Host 'runner_orphaned_maintenance_cleared=0'
        return
    }
    $py = Join-Path $Root '.venv\Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $py)) {
        Write-Host 'runner_orphaned_maintenance_cleared=failed'
        return
    }
    $tmp = Join-Path $env:TEMP ('smv2-maint-clear-' + [guid]::NewGuid().ToString('N') + '.py')
    @'
import sqlite3, sys
con = sqlite3.connect(sys.argv[1], timeout=5)
try:
    cur = con.execute("DELETE FROM smv1_maintenance WHERE singleton=1")
    con.commit()
    sys.stdout.write(str(int(cur.rowcount)))
except sqlite3.OperationalError:
    sys.stdout.write("0")
finally:
    con.close()
'@ | Set-Content -LiteralPath $tmp -Encoding ASCII
    try {
        $out = & $py $tmp $db
        if ($LASTEXITCODE -ne 0) { throw 'clear failed' }
        $n = 0
        if ($out) { $n = [int]("$out".Trim()) }
        Write-Host ("runner_orphaned_maintenance_cleared={0}" -f $n)
    } catch {
        Write-Host 'runner_orphaned_maintenance_cleared=failed'
    } finally {
        Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
    }
}

function Enter-Smv1DeploymentMaintenance([string]$Root) {
    $script:RunnerDrainProven = $false
    if ($script:RunnerSupervisorEnabled) {
        if ($script:RunnerSupervisorLease) { throw 'Runner supervisor deployment already fenced' }
        $script:RunnerLaunchUncertain=$true
        $result=Invoke-RunnerSupervisorControl -Operation begin
        $script:RunnerSupervisorLease=$result.token
        $script:RunnerLaunchUncertain=$false
        Write-Host 'Runner supervisor exclusive deployment fence acquired.'
        return
    }
    $listening = $false
    try {
        $listening = @(Get-NetTCPConnection -LocalPort 3350 -State Listen -ErrorAction Stop).Count -gt 0
    } catch {
        if ($_.Exception.Message -notmatch 'No matching') { throw }
    }
    if (-not $listening) {
        Clear-OrphanedRunnerMaintenance -Root $Root
        return
    }
    $lines=@(Get-Content -LiteralPath (Join-Path $Root '.env') | Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
    if ($lines.Count -ne 1) { throw 'runner maintenance authentication unavailable' }
    $secret=([string]($lines[0] -split '=',2)[1]).Trim().Trim('"').Trim([char]39)
    if ($secret.Length -lt 24) { throw 'runner maintenance authentication invalid' }
    $header=@{'X-Pipeline-Secret'=$secret}
    $token=[guid]::NewGuid().ToString('N')
    $body=@{action='begin';token=$token}|ConvertTo-Json -Compress
    $bootstrap=$false
    try {
        $gate=Invoke-RestMethod -Method POST -Uri 'http://127.0.0.1:3350/admin/workload/smv1-maintenance' -Headers $header -ContentType 'application/json' -Body $body -TimeoutSec 15
        if ($gate.ok -ne $true) { throw 'runner maintenance not acknowledged' }
        $script:Smv1Maintenance=@{Token=$token;Headers=$header}
    } catch {
        # One-time compatibility bootstrap ONLY from the exact pre-gate build.
        # That version cannot atomically fence arrivals. Require positive idle
        # evidence immediately before stopping; no broad fallback on errors.
        $status=$null
        if ($_.Exception.Response) { $status=[int]$_.Exception.Response.StatusCode }
        if ($status -ne 404) { throw 'runner maintenance gate unavailable; deployment deferred' }
        $h=Invoke-RestMethod -Uri 'http://127.0.0.1:3350/health' -TimeoutSec 15
        if ($h.version -ne '2026-11-23-2888-private-factory-source-v1') { throw 'unexpected ungated runner; deployment deferred' }
        $bootstrap=$true
        Write-Warning 'One-time #2965 bootstrap: legacy runner cannot atomically fence new crop arrivals.'
    }
    try {
        # The maintenance token expires after 30 minutes. Eight minutes of
        # drain time remains bounded well within that lease and the Ops job
        # deadline, while allowing real production jobs to finish naturally.
        $drainClock=[System.Diagnostics.Stopwatch]::StartNew()
        $lastCounts=''
        $lastReport=-30
        do {
            $g=Invoke-RestMethod -Uri 'http://127.0.0.1:3350/admin/workload' -Headers $header -TimeoutSec 15
            $counts=Get-RunnerDeploymentDrainCounts $g $bootstrap
            $elapsed=[int]$drainClock.Elapsed.TotalSeconds
            $signature=$counts|ConvertTo-Json -Compress
            if ($signature -ne $lastCounts -or ($elapsed-$lastReport) -ge 30) {
                Write-Host "runner_drain_elapsed_seconds=$elapsed runner_drain_counts=$signature"
                $lastCounts=$signature
                $lastReport=$elapsed
            }
            if (@($counts.Values|Where-Object {$_ -ne 0}).Count -eq 0) {
                Write-Host 'SMV1 deployment quiescence verified; no active crop or producer claims.'
                $script:RunnerDrainProven = $true
                return
            }
            if ($bootstrap) { throw 'legacy runner busy; defer bootstrap without interrupting jobs' }
            Start-Sleep -Seconds 3
        } while ($drainClock.Elapsed.TotalSeconds -lt 480)
        throw 'runner still processing; deployment deferred without stopping service'
    } catch {
        Exit-Smv1DeploymentMaintenance
        throw
    }
}

function Assert-RemotionDeploymentDrain {
    if (-not $RemotionControlledBootstrap) { throw 'Remotion deployment requires controlled admission and consumer checks' }
    if ($RemotionAdaptiveTwoTrial -and (-not $RemotionTerminalHandoffScript -or $RollbackLatest -or $RemotionInitialCredentialBootstrap)) { throw 'adaptive trial requires exact protected handoff' }
    # The orchestrator has already fenced the exact public render path;
    # recheck after potentially lengthy backup, just before stop.
    $gateCode=$null
    try { $g=Invoke-WebRequest -Uri ('https://render.chicagoshining.com/render?cutover='+[guid]::NewGuid().ToString('N')) -Method Get -UseBasicParsing -TimeoutSec 10 -Headers @{'Cache-Control'='no-cache'}; $gateCode=[int]$g.StatusCode }
    catch { if ($_.Exception.Response) { $gateCode=[int]$_.Exception.Response.StatusCode } }
    if ($gateCode -ne 503) { throw 'public renderer admission fence not verified' }
    $h=Invoke-RestMethod -Uri 'http://127.0.0.1:3333/health' -TimeoutSec 10
    $allowedCurrent=($RemotionAdaptiveTwoTrial -and $h.version -ceq '2026-12-09-4403-concurrent-memory-v1' -and $h.remotionMaxConcurrent -eq $adaptivePriorCap -and $h.remotionExecutionCapacity.enabled -eq $adaptivePriorEnabled)
    if ($h.ok -ne $true -or (-not $allowedCurrent -and $h.version -notin @('2026-10-28-3129-visual-integrity-guard','2026-11-30-3498-render-artifact-fence-v1','2026-12-02-3498-private-housekeeping-v1','2026-12-04-2853-render-retry-v2','2026-12-06-4090-render-admission-v1','2026-12-06-4090-terminal-journal-v1','2026-12-06-4090-terminal-proof-v1','2026-12-06-4090-interrupted-recovery-v1')) -or $null -eq $h.remotionJobs) { throw 'unexpected renderer runtime' }
    if ($RemotionInitialCredentialBootstrap) {
        # One-time compatibility path for the exact previously controlled
        # pre-credential renderer. Never applies to a later release or rollback.
        # Both upstream gates and all final drain checks remain mandatory.
        if ($RollbackLatest -or $h.version -ne '2026-11-30-3498-render-artifact-fence-v1' -or
            $h.cleanup.privateRenderTempV1 -eq $true -or $h.cleanup.cleanupAuthorizationConfigured -eq $true -or
            $h.admissionFence.version -ne 1 -or $h.admissionFence.admissionClosed -ne $false -or
            $null -eq $h.admissionFence.activeAcceptedOperations -or $h.admissionFence.activeAcceptedOperations -ne 0) { throw 'initial credential bootstrap runtime not verified' }
        $rendererRoot=Join-Path $PipelineRoot 'Services\Remotion_Renderer'
        $old=Get-Content -LiteralPath (Join-Path $rendererRoot '.smv2-deployment.json') -Raw | ConvertFrom-Json
        if ($old.deployed_commit -ne '06239743feef92055b58f58752ebbc75c97f417f') { throw 'initial credential bootstrap manifest not verified' }
        $credentialPath=Join-Path $PipelineRoot 'Services\pipeline-runner\service\.env.remotion-housekeeping'
        if ((Get-Item -LiteralPath $credentialPath).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'initial credential bootstrap credential identity not verified' }
        $cred=Get-Content -LiteralPath $credentialPath -Raw | ConvertFrom-Json
        if ($cred.version -ne 1 -or $cred.admission -cnotmatch '\A[a-f0-9]{64}\z' -or $cred.cleanup -cnotmatch '\A[a-f0-9]{64}\z' -or $cred.admission -ceq $cred.cleanup) { throw 'initial credential bootstrap credentials not verified' }
        # Direct network consumers are not covered by the public ingress gate.
        # Fail closed on any observed remote connection.
        $direct=@(Get-NetTCPConnection -ErrorAction Stop | Where-Object {$_.LocalPort -eq 3333 -and $_.State -eq 'Established' -and $_.RemoteAddress -notin @('127.0.0.1','::1','::ffff:127.0.0.1')})
        if ($direct.Count -ne 0) { throw 'initial credential bootstrap remote consumer present' }
    } elseif ($h.version -ne '2026-10-28-3129-visual-integrity-guard') {
        if ($h.admissionFence.version -ne 1 -or $h.admissionFence.admissionClosed -ne $true -or
            $h.admissionFence.admittedOperationsDrained -ne $true -or $h.admissionFence.activeAcceptedOperations -ne 0 -or
            $h.admissionFence.remainingMs -lt 30000) { throw 'local renderer admission fence not verified' }
    }
    foreach ($k in @('remotionActiveRenders','remotionInFlightJobs','remotionPreparingJobs','remotionQueuedRenders')) {
        $n=$h.$k
        if (($n -isnot [int] -and $n -isnot [long]) -or $n -ne 0) { throw 'legacy renderer not idle' }
    }
    if ($RemotionAdaptiveTwoTrial -and -not $allowedCurrent) { throw 'exact current inactive renderer required' }
    if($RemotionAdaptiveTwoTrial){
        $priorManifest=Get-Content -LiteralPath (Join-Path (Join-Path $PipelineRoot $Config.RuntimePath) '.smv2-deployment.json') -Raw|ConvertFrom-Json
        if($priorManifest.deployed_commit -cne $adaptivePriorCommit){throw 'adaptive prior manifest unverified'}
        if($RemotionAdaptiveThreeTrial){
            $cred=Get-Content -LiteralPath (Join-Path $PipelineRoot 'Services\pipeline-runner\service\.env.remotion-housekeeping') -Raw|ConvertFrom-Json
            if($cred.version -ne 1 -or $cred.admission -cnotmatch '\A[a-f0-9]{64}\z'){throw 'adaptive three credential identity unverified'}
            $capacity=Invoke-RestMethod -Uri 'http://127.0.0.1:3333/internal/render-capacity' -Headers @{Authorization=('Bearer '+$cred.admission)} -TimeoutSec 10
            $sample=$capacity.sample
            if($capacity.ok -ne $true -or $null -eq $sample -or $null -eq $sample.sampledAtUtc -or $null -eq $sample.cpuBusy -or $null -eq $sample.freeMemory -or $null -eq $sample.freeDisk -or $capacity.memory.cooldownActive -ne $false){throw 'adaptive three telemetry unverified'}
            $age=([DateTimeOffset]::UtcNow-([DateTimeOffset]$sample.sampledAtUtc).ToUniversalTime()).TotalSeconds
            if($age -lt 0 -or $age -gt 15 -or $sample.logicalCpu -lt 6 -or $sample.cpuBusy -lt 0 -or $sample.cpuBusy -ge 0.8 -or $sample.freeMemory -lt 10GB -or $sample.freeDisk -lt 35GB -or @(Get-CimInstance Win32_Process -Filter "Name='ffmpeg.exe' OR Name='ffprobe.exe'" -ErrorAction Stop).Count -ne 0){throw 'adaptive three resource floor unverified'}
        }
    }
    if ($RemotionTerminalHandoffScript) {
        if ($RollbackLatest -or $RemotionInitialCredentialBootstrap -or (-not $allowedCurrent -and $h.version -notin @('2026-12-02-3498-private-housekeeping-v1','2026-12-04-2853-render-retry-v2','2026-12-06-4090-render-admission-v1','2026-12-06-4090-terminal-journal-v1','2026-12-06-4090-terminal-proof-v1','2026-12-06-4090-interrupted-recovery-v1')) -or -not (Test-Path -LiteralPath $RemotionTerminalHandoffScript -PathType Leaf)) { throw 'terminal handoff scope invalid' }
        $rendererRoot=Join-Path $PipelineRoot 'Services\Remotion_Renderer'
        $handoffRunner=Join-Path $PipelineRoot 'Services\pipeline-runner\service'
        $handoffArgs=@('verify','--renderer',$rendererRoot,'--runner',$handoffRunner)
        if($RemotionAdaptiveTwoTrial){$handoffArgs+='--current-release'}
        & python $RemotionTerminalHandoffScript @handoffArgs
        if ($LASTEXITCODE -ne 0) { throw 'durable terminal handoff not verified before stop' }
    } elseif (@($h.remotionJobs).Count -ne 0) { throw 'legacy in-memory consumer jobs remain; preserve listener' }
    # Parent wrapper holds the runner lease; confirm it has not expired.
    $runnerRoot=Join-Path $PipelineRoot 'Services\pipeline-runner\service'
    $lines=@(Get-Content -LiteralPath (Join-Path $runnerRoot '.env') | Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
    if ($lines.Count -ne 1) { throw 'runner gate authentication unavailable' }
    $key=([string]($lines[0] -split '=',2)[1]).Trim().Trim('"').Trim([char]39)
    $snapshot=Invoke-RestMethod -Uri 'http://127.0.0.1:3350/admin/workload' -Headers @{'X-Pipeline-Secret'=$key} -TimeoutSec 10
    $counts=Get-RunnerDeploymentDrainCounts $snapshot $false
    if (@($counts.Values | Where-Object {$_ -ne 0}).Count -ne 0) { throw 'runner workloads not drained' }
    if ($RemotionTerminalHandoffScript) { Write-Host 'REMOTION2846_PRESTOP_PASS=terminal_handoff_verified' } else { Write-Host 'REMOTION3498_PRESTOP_PASS=public_admission_fenced_runner_drained_empty_job_map' }
}

# Remotion can be launched by the unattended S4U boot task in Session 0.
# Never guess its owner, terminate a parent shell, or swallow access errors.
function Get-VerifiedRemotionListener {
    param([hashtable]$Config)
    if ([int]$Config.Port -ne 3333 -or $Config.StartFile -ne 'render-server.js') {
        throw 'remotion stop scope invalid'
    }
    $owners = @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $_.LocalPort -eq 3333 } | Select-Object -ExpandProperty OwningProcess -Unique)
    if ($owners.Count -eq 0) { return $null }
    if ($owners.Count -ne 1) { throw 'multiple remotion listener owners; stop deferred' }
    $listenerPid = [int]$owners[0]
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$listenerPid" -ErrorAction Stop
    if (-not $proc -or -not $proc.ExecutablePath -or -not $proc.CommandLine -or -not $proc.CreationDate) {
        throw 'remotion listener metadata inaccessible; stop deferred'
    }
    $node = (Get-Command node.exe -ErrorAction Stop).Source
    $runtime = Join-Path $PipelineRoot $Config.RuntimePath
    $expectedScript = Join-Path $runtime 'render-server.js'
    $nodeArg = '(?:"' + [regex]::Escape($node) + '"|' + [regex]::Escape($node) + '|node(?:\.exe)?)'
    $scriptArg = '(?:"' + [regex]::Escape($expectedScript) + '"|' + [regex]::Escape($expectedScript) + '|"render-server\.js"|render-server\.js)'
    $commandPattern = '^\s*' + $nodeArg + '\s+' + $scriptArg + '\s*$'
    $cmd = [string]$proc.CommandLine
    if ($proc.Name -ne 'node.exe' -or $proc.ExecutablePath -ne $node -or $cmd -notmatch $commandPattern) {
        throw 'remotion listener runtime identity unverified; stop deferred'
    }
    $owner = Invoke-CimMethod -InputObject $proc -MethodName GetOwner -ErrorAction Stop
    if ($null -eq $owner -or $owner.ReturnValue -ne 0) {
        throw 'remotion listener owner inaccessible; stop deferred'
    }
    if($RemotionAdaptiveTwoTrial -and ($proc.SessionId -ne [System.Diagnostics.Process]::GetCurrentProcess().SessionId -or ($owner.Domain+'\'+$owner.User) -ine [Security.Principal.WindowsIdentity]::GetCurrent().Name)){throw 'adaptive same-session owner unverified; stop deferred'}
    return $proc
}

# #4403: one-time owner-assisted release. The Ops process remains non-elevated.
# An explicitly consenting local operator stops only the proven listener.
$script:RemotionOwnerStopConsumed = $false
function Wait-RemotionOwnerAssistedStop {
    param([hashtable]$Config)
    if ($Service -ne 'remotion-renderer' -or -not $RemotionControlledBootstrap -or
        $RollbackLatest -or $RemotionInitialCredentialBootstrap -or -not $RemotionTerminalHandoffScript -or
        $Commit -cnotmatch '^[a-f0-9]{40}$' -or [int]$Config.Port -ne 3333) { throw 'owner assisted stop scope invalid' }
    $root = Join-Path $PipelineRoot $Config.RuntimePath
    $manifest = Get-Content -LiteralPath (Join-Path $root '.smv2-deployment.json') -Raw | ConvertFrom-Json
    $prior=if($RemotionAdaptiveTwoTrial){'107ad3bae4af918f1269f2888d2233cb25f1da63'}else{'747fbfdec8b68a195004b82d6e59f251a88213c2'}
    if ($manifest.deployed_commit -ne $prior) { throw 'owner stop prior commit unverified' }
    $ids = @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object {$_.LocalPort -eq 3333} | Select-Object -ExpandProperty OwningProcess -Unique)
    if ($ids.Count -ne 1) { throw 'owner stop incumbent unverified' }
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($ids[0])" -ErrorAction Stop
    if (-not $proc -or $proc.Name -ne 'node.exe' -or $proc.SessionId -ne 0 -or -not $proc.CreationDate) { throw 'owner stop incumbent unverified' }
    $h = Invoke-RestMethod -Uri 'http://127.0.0.1:3333/health' -TimeoutSec 10
    $expectedVersion=if($RemotionAdaptiveTwoTrial){'2026-12-09-4403-concurrent-memory-v1'}else{'2026-12-06-4090-interrupted-recovery-v1'}
    if ($h.version -ne $expectedVersion -or ($RemotionAdaptiveTwoTrial -and ($h.remotionMaxConcurrent -ne 1 -or $h.remotionExecutionCapacity.enabled -ne $false)) -or $h.admissionFence.admissionClosed -ne $true -or
        $h.admissionFence.admittedOperationsDrained -ne $true -or $h.admissionFence.activeAcceptedOperations -ne 0 -or
        $h.admissionFence.remainingMs -lt 65000) { throw 'owner stop fence unverified' }
    $dir = Get-Item -LiteralPath (Join-Path $root 'render-props') -ErrorAction Stop
    if (-not $dir.PSIsContainer -or ($dir.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'owner stop archive directory unverified' }
    $archive = Join-Path $dir.FullName 'terminal-status-handoff-4403.json'
    $archiveItem = Get-Item -LiteralPath $archive -ErrorAction Stop
    if ($archiveItem.PSIsContainer -or ($archiveItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'owner stop archive unverified' }
    $seconds = [Math]::Min(120,[Math]::Floor(($h.admissionFence.remainingMs-40000)/1000))
    $deadline = [DateTime]::UtcNow.AddSeconds($seconds)
    $request = Join-Path $dir.FullName 'owner-assisted-stop-4403.json'
    $mode=if($RemotionAdaptiveTwoTrial){'adaptive_two'}else{'inactive_release'}
    $payload = @{schema=1;mode=$mode;commit=$Commit;pid=[int]$ids[0];created_utc=$proc.CreationDate.ToUniversalTime().ToString('o');
        issued_utc=[DateTime]::UtcNow.ToString('o');expires_utc=$deadline.ToString('o');
        archive_sha256=(Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()}
    $raw = $payload | ConvertTo-Json -Compress
    $bytes = [Text.Encoding]::UTF8.GetBytes($raw)
    $file = [IO.File]::Open($request,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::Read)
    try { $file.Write($bytes,0,$bytes.Length); $file.Flush() } finally { $file.Dispose() }
    Write-Host 'REMOTION2846_OWNER_STOP_READY'
    try {
        do {
            $now = @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object {$_.LocalPort -eq 3333} | Select-Object -ExpandProperty OwningProcess -Unique)
            if ($now.Count -eq 0) {
                $script:RemotionOwnerStopConsumed = $true
                Write-Host 'REMOTION2846_OWNER_STOP_PORT_RELEASED'
                return
            }
            if ($now.Count -ne 1 -or $now[0] -ne $ids[0]) { throw 'owner stop replacement listener; deploy deferred' }
            Start-Sleep -Milliseconds 400
        } while ([DateTime]::UtcNow -lt $deadline)
        throw 'owner assisted stop timed out; preserve incumbent'
    } finally {
        try {
            $item = Get-Item -LiteralPath $request -ErrorAction Stop
            if (-not $item.PSIsContainer -and -not ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -and
                [IO.File]::ReadAllText($request) -ceq $raw) {
                Remove-Item -LiteralPath $request -ErrorAction Stop
            }
        } catch { Write-Warning 'owner stop request cleanup not verified; do not reuse' }
    }
}

# Port 3350 is a Session 0 boot listener. Interactive taskkill returns 255 and
# leaves it running. A one-shot S4U Limited task runs as this same user in
# Session 0 and terminates only the proven listener PID, then the task is removed.
# A same-session listener that still returns Access is denied is elevated above
# this deploy. Stop that one PID from a Highest task, or from a consented
# taskkill that expires if it is not approved in time.
# A refused stop is not automatically uncertain forever. The installed
# supervisor can prove that its pre-termination drain timed out, the same
# retained incumbent survived, and its own maintenance/intent were released.
# Classify only that exact outcome; never retry a mutation in this path.
function Test-RunnerProvenPreStopDeferral {
    param($Before,$After,$Journal,$Receipt,[string]$PriorSource)
    if ($PriorSource -cnotmatch '^[a-f0-9]{40}
    param([hashtable]$Config)

    $port = [int]$Config.Port
    Write-Host "Stopping $($Config.DisplayName) on port $port..." -ForegroundColor Yellow

    if ($Service -eq 'pipeline-runner' -and $script:RunnerSupervisorEnabled) {
        if (-not $script:RunnerSupervisorLease) { throw 'Runner supervisor deployment lease missing' }
        $script:RunnerLaunchUncertain=$true
        $state=Invoke-RunnerSupervisorControl -Operation status
        if ($state.state -eq 'running') {
            $before=$state
            try {
                $state=Invoke-RunnerSupervisorControl -Operation stop -Token $script:RunnerSupervisorLease
            } catch {
                $stopFailure=$_
                # One read-only reconciliation. Do not repeat stop, finish,
                # clear maintenance, or overwrite the supervisor journal.
                $proven=$false
                try {
                    $after=Invoke-RunnerSupervisorControl -Operation status
                    $root=Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'SM-Pipeline-V2-Runner-Supervisor'
                    $journal=Get-Content -LiteralPath (Join-Path $root 'private\state\intent.json') -Raw -ErrorAction Stop|ConvertFrom-Json
                    $receipt=Get-Content -LiteralPath $SourceManifestPath -Raw -ErrorAction Stop|ConvertFrom-Json
                    $proven=Test-RunnerProvenPreStopDeferral $before $after $journal $receipt $PriorCommit
                } catch { $proven=$false }
                if ($proven) {
                    $script:RunnerSupervisorLease=$null
                    $script:RunnerLaunchUncertain=$false
                    $script:RunnerPreStopDeferred=$true
                    Write-Host 'RUNNER3396_PRESTOP_DEFERRED=incumbent_verified_unfenced'
                    throw 'Runner workload drain deferred; original runtime verified, no cutover performed; fresh deployment required'
                }
                throw $stopFailure
            }
        }
        if ($state.state -ne 'stopped' -or $state.deployment_fenced -ne $true) {
            throw 'Runner supervisor stop not proven; runtime unchanged'
        }
        $script:RunnerLaunchUncertain=$false
        Write-Host 'Runner supervisor authenticated drain and owned stop verified.'
        return
    }
    $listeners = @()
    try {
        $listeners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop)
    } catch {
        if ($_.Exception.Message -notmatch 'No matching') { throw }
    }
    if ($Service -eq 'remotion-renderer') {
        if ($RemotionOwnerAssistedStop -and -not $script:RemotionOwnerStopConsumed) {
            Wait-RemotionOwnerAssistedStop -Config $Config
            return
        }
        $proc = Get-VerifiedRemotionListener -Config $Config
        if (-not $proc) { return }
        $listenerPid = [int]$proc.ProcessId
        $now = Get-VerifiedRemotionListener -Config $Config
        if (-not $now -or $now.ProcessId -ne $listenerPid -or $now.CreationDate -ne $proc.CreationDate -or
            $now.ExecutablePath -ne $proc.ExecutablePath -or $now.CommandLine -ne $proc.CommandLine) {
            throw 'remotion listener identity changed; stop deferred'
        }
        # Only the proven listener, not its parent shell or arbitrary Node tree.
        $terminated = Start-Process -FilePath 'taskkill.exe' -ArgumentList @('/PID',"$listenerPid",'/F') -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop
        Write-Host ("REMOTION2846_STOP_RESULT=pid:{0},session:{1},exit:{2}" -f $listenerPid,$proc.SessionId,$terminated.ExitCode)
        if ($terminated.ExitCode -ne 0) { throw 'remotion exact listener termination failed; stop deferred' }
        $deadline = (Get-Date).AddSeconds(20)
        do {
            $remaining = @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $_.LocalPort -eq 3333 })
            if ($remaining.Count -eq 0) { return }
            if (@($remaining | Where-Object { $_.OwningProcess -ne $listenerPid }).Count -ne 0) {
                throw 'remotion listener replaced during stop; deployment deferred'
            }
            Start-Sleep -Milliseconds 500
        } while ((Get-Date) -lt $deadline)
        throw "Port $port is still listening after stop attempt."
    }
    if ($Service -eq 'pipeline-runner') {
        # Windows venv launchers can spawn a separate Python listener, and a
        # hidden watchdog can own the port as pythonw.exe. Resolve and recheck
        # exact identity; do not kill by port alone.
        $owners = @($listeners | Select-Object -ExpandProperty OwningProcess -Unique)
        if ($owners.Count -eq 0) { return }
        if ($owners.Count -ne 1) { throw 'multiple runner listener owners; stop deferred' }
        $listenerPid = [int]$owners[0]
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$listenerPid" -ErrorAction Stop
        $runtime = Join-Path $PipelineRoot $Config.RuntimePath
        $expectedLauncher = Join-Path $runtime '.venv\Scripts\python.exe'
        $expectedLauncherW = Join-Path $runtime '.venv\Scripts\pythonw.exe'
        $expectedApp = Join-Path $runtime 'app.py'
        $appArg = '(^|[\\/\s"])app\.py([\s"]|$)'
        $command = [string]$proc.CommandLine
        $namesApp = $command -match $appArg
        $procIsPython = $proc.Name -eq 'python.exe' -or $proc.Name -eq 'pythonw.exe'
        # CIM ExecutablePath and CommandLine are often blank for this listener.
        # The process image path is the proof that it is the service venv launcher.
        function Resolve-RunnerImagePath([int]$processId, $cimRow) {
            $image = ''
            try {
                $live = Get-Process -Id $processId -ErrorAction Stop
                $image = [string]$live.Path
            } catch {}
            if ([string]::IsNullOrWhiteSpace($image) -and $cimRow) { $image = [string]$cimRow.ExecutablePath }
            if ($image.StartsWith('\\?\')) { $image = $image.Substring(4) }
            return $image
        }
        function Test-RunnerImageTail([string]$path) {
            if ([string]::IsNullOrWhiteSpace($path)) { return 'empty' }
            $parts = $path.TrimEnd('\') -split '\\'
            if ($parts.Count -ge 2) { return ($parts[-2] + '\' + $parts[-1]) }
            return $parts[-1]
        }
        $parent = $null
        if ($proc) {
            $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($proc.ParentProcessId)" -ErrorAction SilentlyContinue
        }
        $procImage = Resolve-RunnerImagePath $listenerPid $proc
        $parentImage = ''
        if ($parent) { $parentImage = Resolve-RunnerImagePath ([int]$parent.ProcessId) $parent }
        $procIsLauncher = $procImage -eq $expectedLauncher -or $procImage -eq $expectedLauncherW
        $parentIsPython = $parent -and ($parent.Name -eq 'python.exe' -or $parent.Name -eq 'pythonw.exe')
        $parentIsLauncher = $parentImage -eq $expectedLauncher -or $parentImage -eq $expectedLauncherW
        $listenerSession = -1
        if ($null -ne $proc -and $null -ne $proc.SessionId) { $listenerSession = [int]$proc.SessionId }
        $parentSession = -1
        if ($null -ne $parent -and $null -ne $parent.SessionId) { $parentSession = [int]$parent.SessionId }
        Write-Host ("runner_listener_identity name={0} app_py={1} cmd_empty={2} image_tail={3} image_launcher={4} parent_name={5} parent_image_tail={6} parent_launcher={7} session={8} parent_session={9}" -f [string]$proc.Name, [int][bool]$namesApp, [int][string]::IsNullOrWhiteSpace($command), (Test-RunnerImageTail $procImage), [int][bool]$procIsLauncher, [string]$parent.Name, (Test-RunnerImageTail $parentImage), [int][bool]$parentIsLauncher, $listenerSession, $parentSession)
        $ownerReadable = 0
        $sameUser = 0
        $callerElevated = 0
        try {
            $callerElevated = [int]([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
            $owner = Invoke-CimMethod -InputObject $proc -MethodName GetOwner -ErrorAction Stop
            if ($owner.ReturnValue -eq 0) {
                $ownerReadable = 1
                $ownerName = [string]$owner.Domain + '\' + [string]$owner.User
                $sameUser = [int]$ownerName.Equals([Security.Principal.WindowsIdentity]::GetCurrent().Name, [StringComparison]::OrdinalIgnoreCase)
            }
        } catch {}
        Write-Host ("runner_listener_owner readable={0} same_user={1} caller_elevated={2}" -f $ownerReadable, $sameUser, $callerElevated)
        # Drain proves workload quiescence, NOT process executable identity.
        # Never elevate a PID-only task or a script from a writable temp folder.
        if (-not $proc -or -not $procIsPython -or -not ($namesApp -or $procIsLauncher -or $parentIsLauncher)) {
            throw 'runner listener process identity unverified; stop deferred; use approved owner-local migration'
        }
        $parentOwned = $parentIsPython -and $parentIsLauncher -and $parent.CreationDate -le $proc.CreationDate
        $childOwned = $procIsLauncher -or $command.IndexOf($expectedApp,[System.StringComparison]::OrdinalIgnoreCase) -ge 0
        if (-not ($childOwned -or $parentOwned)) { throw 'runner runtime identity unverified; stop deferred' }
        $killPid = $listenerPid
        if ($parentOwned) { $killPid = [int]$parent.ProcessId }
        $ownerNow = Get-CimInstance Win32_Process -Filter "ProcessId=$listenerPid" -ErrorAction Stop
        if (-not $ownerNow -or $ownerNow.CreationDate -ne $proc.CreationDate) {
            throw 'runner listener identity changed; stop deferred'
        }
        $ownersNow = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess -Unique)
        if ($ownersNow.Count -ne 1 -or $ownersNow[0] -ne $listenerPid) { throw 'runner port ownership changed; stop deferred' }
        if ($parentOwned) {
            $parentNow = Get-CimInstance Win32_Process -Filter "ProcessId=$killPid" -ErrorAction Stop
            $parentImageNow = Resolve-RunnerImagePath $killPid $parentNow
            $parentStillLauncher = $parentImageNow -eq $expectedLauncher -or $parentImageNow -eq $expectedLauncherW
            if (-not $parentNow -or $parentNow.CreationDate -ne $parent.CreationDate -or -not $parentStillLauncher) {
                throw 'runner launcher identity changed; stop deferred'
            }
        }
        # Hold the proven process handle rather than queueing a PID-only kill.
        # The launcher exits when its listener exits; never terminate an arbitrary tree.
        $target = Get-Process -Id $listenerPid -ErrorAction Stop
        try {
            $null = $target.Handle
            $current = Get-CimInstance Win32_Process -Filter "ProcessId=$listenerPid" -ErrorAction Stop
            $currentOwners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess -Unique)
            if (-not $current -or $current.CreationDate -ne $proc.CreationDate -or
                $current.ParentProcessId -ne $proc.ParentProcessId -or $currentOwners.Count -ne 1 -or $currentOwners[0] -ne $listenerPid) {
                throw 'runner listener identity changed; stop deferred'
            }
            if ($parentOwned) {
                $parentNow = Get-CimInstance Win32_Process -Filter "ProcessId=$killPid" -ErrorAction Stop
                $parentImageNow = Resolve-RunnerImagePath $killPid $parentNow
                if (-not $parentNow -or $parentNow.CreationDate -ne $parent.CreationDate -or
                    ($parentImageNow -ne $expectedLauncher -and $parentImageNow -ne $expectedLauncherW)) {
                    throw 'runner launcher identity changed; stop deferred'
                }
            } else {
                $imageNow = Resolve-RunnerImagePath $listenerPid $current
                if ($imageNow -ne $expectedLauncher -and $imageNow -ne $expectedLauncherW -and
                    ([string]$current.CommandLine).IndexOf($expectedApp,[System.StringComparison]::OrdinalIgnoreCase) -lt 0) {
                    throw 'runner runtime identity unverified; stop deferred'
                }
            }
            $target.Kill()
            if (-not $target.WaitForExit(15000)) { throw 'runner exact process termination failed; stop deferred' }
        } catch { throw "runner exact process termination failed; stop deferred: $($_.Exception.Message)" }
        finally { $target.Dispose() }
        Write-Host ("runner_stop_listener_pid={0} verified_handle_stop=1" -f $listenerPid)
        $listeners = @()
    }
    foreach ($listener in $listeners) {
        $listenerPid = [int]$listener.OwningProcess
        if (-not $listenerPid) { continue }
        $killPid = $listenerPid
        try {
            $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$listenerPid" -ErrorAction Stop
            $parentPid = [int]$proc.ParentProcessId
            if ($parentPid -gt 0) {
                $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$parentPid" -ErrorAction SilentlyContinue
                if ($parent) {
                    $parentName = ([string]$parent.Name).ToLowerInvariant()
                    $parentCmd = [string]$parent.CommandLine
                    if (($parentName -in @('powershell.exe','pwsh.exe','cmd.exe')) -and
                        (
                            $parentCmd.IndexOf('_startup_helpers',[System.StringComparison]::OrdinalIgnoreCase) -ge 0 -or
                            $parentCmd.IndexOf([string]$Config.StartFile,[System.StringComparison]::OrdinalIgnoreCase) -ge 0
                        )) {
                        $killPid = $parentPid
                    }
                }
            }
        }
        catch {}

        if (Get-Process -Id $killPid -ErrorAction SilentlyContinue) {
            try {
                $p = Start-Process -FilePath 'taskkill.exe' `
                    -ArgumentList @('/PID',"$killPid",'/T','/F') `
                    -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop
            }
            catch {}
        }
    }

    $deadline = (Get-Date).AddSeconds(20)
    do {
        $remaining = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
        if ($remaining.Count -eq 0) { return }
        Start-Sleep -Milliseconds 500
    } while ((Get-Date) -lt $deadline)

    throw "Port $port is still listening after stop attempt."
}

# Explicit, process-scoped trial settings. Independent restarts keep safe defaults.
function Get-AdaptiveTwoLaunchEnv([bool]$activate,[ValidateSet(2,3)][int]$target=2){
    if($activate){return @{REMOTION_MAX_CONCURRENT=[string]$target;REMOTION_RESOURCE_CAPACITY_TRIAL='1'}}
    if($target -eq 3){return @{REMOTION_MAX_CONCURRENT='2';REMOTION_RESOURCE_CAPACITY_TRIAL='1'}}
    return @{REMOTION_MAX_CONCURRENT='1';REMOTION_RESOURCE_CAPACITY_TRIAL='0'}
}
# A native synchronous call from ISE may wait on inherited host pipes long
# after the hidden launcher printed health ok. Wait on the wrapper process
# handle only, redirect its streams to files, and never kill its process tree.
$script:RunnerLaunchUncertain=$false
$script:RunnerPreStopDeferred=$false
function Invoke-BoundedRunnerLauncher {
    param([string]$Launcher,[string]$LogDirectory,[int]$TimeoutMilliseconds=120000)
    New-Item -ItemType Directory -Force -Path $LogDirectory | Out-Null
    $prefix=Join-Path $LogDirectory ('runner-launch-wrapper-'+[guid]::NewGuid().ToString('N'))
    $args=@('-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',('"' + $Launcher + '"'),'-Service','pipeline-runner')
    $wrapper=Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList $args -WindowStyle Hidden -RedirectStandardOutput ($prefix+'.out.log') -RedirectStandardError ($prefix+'.err.log') -PassThru
    $script:RunnerLaunchUncertain=$true
    try {
        # Retain the native process handle before waiting. Windows PowerShell
        # Start-Process -PassThru can otherwise expose a null ExitCode after
        # a fast child exits (verified in the isolated launcher fixture).
        $null=$wrapper.Handle
        if(-not $wrapper.WaitForExit($TimeoutMilliseconds)){
            # Process.Kill targets this exact wrapper handle only. Do not use
            # taskkill /T, Stop-LocalService, or attempt rollback on uncertainty.
            try { if(-not $wrapper.HasExited){$wrapper.Kill()} } catch {}
            throw "Runner launcher exceeded bounded wait; runtime may be healthy. No restart or rollback; reconcile receipt. Wrapper logs: $prefix"
        }
        $exitCode=$wrapper.ExitCode
        if($exitCode -ne 0){
            # An exited wrapper can still have launched a live service.
            throw "Runner launcher exited $exitCode; runtime state uncertain. Wrapper logs: $prefix"
        }
        $script:RunnerLaunchUncertain=$false
        Write-Host "PASS Runner launcher returned; checking local/public health. Wrapper logs: $prefix"
    } finally { $wrapper.Dispose() }
}

function Start-LocalService {
    param(
        [string]$ServiceName,
        [hashtable]$Config,
        [string]$RuntimeRoot
    )

    $hidden = Join-Path $RepoRoot 'deploy\local-services\Start-ChicagoShiningHidden.ps1'
    if (-not (Test-Path -LiteralPath $hidden)) {
        throw "Missing hidden launcher: $hidden"
    }
    Write-Host "Starting $($Config.DisplayName) hidden (no extra console window)." -ForegroundColor Yellow
    if($ServiceName -eq 'pipeline-runner'){
        if ($script:RunnerSupervisorEnabled) {
            if (-not $script:RunnerSupervisorLease -or $script:RunnerSupervisorTarget -cnotmatch '^[a-f0-9]{40}$') {
                throw 'Runner supervisor target or lease missing'
            }
            $script:RunnerLaunchUncertain=$true
            $state=Invoke-RunnerSupervisorControl -Operation start -Token $script:RunnerSupervisorLease -Source $script:RunnerSupervisorTarget
            if ($state.state -ne 'running' -or $state.source -cne $script:RunnerSupervisorTarget -or $state.deployment_fenced -ne $true) {
                throw 'Runner supervisor exact owned launch not verified'
            }
            $script:RunnerLaunchUncertain=$false
        } elseif ($script:RunnerLimitedControl) {
            $script:RunnerLaunchUncertain=$true
            & $script:RunnerLimitedControl -Mode Start
            $script:RunnerLaunchUncertain=$false
        } else {
            Invoke-BoundedRunnerLauncher -Launcher $hidden -LogDirectory $LogBase
        }
        return
    }
    if($RemotionAdaptiveTwoTrial -and $ServiceName -eq 'remotion-renderer'){
        $trialEnv=Get-AdaptiveTwoLaunchEnv $script:RemotionAdaptiveTwoLaunch $adaptiveNextCap
        $savedTrialEnv=@{}
        try{
            foreach($key in $trialEnv.Keys){
                $savedTrialEnv[$key]=[Environment]::GetEnvironmentVariable($key,'Process')
                [Environment]::SetEnvironmentVariable($key,$trialEnv[$key],'Process')
            }
            & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $hidden -Service $ServiceName
        }finally{
            foreach($key in $savedTrialEnv.Keys){[Environment]::SetEnvironmentVariable($key,$savedTrialEnv[$key],'Process')}
        }
    }else{
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $hidden -Service $ServiceName
    }
    if ($LASTEXITCODE -ne 0) {
        throw "Hidden start failed for $($Config.DisplayName), exit code $LASTEXITCODE."
    }
}

function Install-Dependencies {
    param(
        [hashtable]$Config,
        [string]$RuntimeRoot,
        [switch]$ForceInstall
    )

    if ($Config.DependencyKind -eq 'none') { return }

    if ($Config.DependencyKind -eq 'python') {
        $requirements = Join-Path $RuntimeRoot 'requirements.txt'
        if (-not (Test-Path -LiteralPath $requirements -PathType Leaf)) { return }

        $python = Join-Path $RuntimeRoot '.venv\Scripts\python.exe'
        if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
            Write-Host 'Creating Python virtual environment...' -ForegroundColor Yellow
            Invoke-Native -FilePath 'python.exe' -NativeArgs @('-m','venv','.venv') -WorkingDirectory $RuntimeRoot | Out-Null
            $ForceInstall = $true
        }

        if ($ForceInstall) {
            Write-Host 'Installing Python requirements...' -ForegroundColor Yellow
            Invoke-Native -FilePath $python -NativeArgs @(
                '-m','pip','install','--disable-pip-version-check','-r','requirements.txt'
            ) -WorkingDirectory $RuntimeRoot | Out-Null
        }
        return
    }

    if ($Config.DependencyKind -eq 'node') {
        $packageJson = Join-Path $RuntimeRoot 'package.json'
        if (-not (Test-Path -LiteralPath $packageJson -PathType Leaf)) { return }

        $package = Get-Content -LiteralPath $packageJson -Raw | ConvertFrom-Json
        $dependencyCount = 0
        if ($package.dependencies) { $dependencyCount += @($package.dependencies.PSObject.Properties).Count }
        if ($package.devDependencies) { $dependencyCount += @($package.devDependencies.PSObject.Properties).Count }

        if ($dependencyCount -eq 0) { return }

        $nodeModules = Join-Path $RuntimeRoot 'node_modules'
        if (-not (Test-Path -LiteralPath $nodeModules -PathType Container)) {
            $ForceInstall = $true
        }

        if ($ForceInstall) {
            Write-Host 'Installing Node dependencies from approved package metadata...' -ForegroundColor Yellow
            if (Test-Path -LiteralPath (Join-Path $RuntimeRoot 'package-lock.json') -PathType Leaf) {
                Invoke-Native -FilePath 'npm.cmd' -NativeArgs @('ci','--no-audit','--no-fund') -WorkingDirectory $RuntimeRoot | Out-Null
            }
            else {
                Invoke-Native -FilePath 'npm.cmd' -NativeArgs @('install','--no-audit','--no-fund') -WorkingDirectory $RuntimeRoot | Out-Null
            }
        }
        return
    }

    throw "Unknown DependencyKind: $($Config.DependencyKind)"
}

function New-SourceBackup {
    param(
        [string]$RuntimeRoot,
        [hashtable]$Config,
        [string]$BackupRoot
    )

    $filesRoot = Join-Path $BackupRoot 'files'
    New-Item -ItemType Directory -Force -Path $filesRoot | Out-Null

    $backed = New-Object System.Collections.Generic.List[string]
    foreach ($item in @(Get-SafeLiveFiles -Root $RuntimeRoot -RuntimeDirs $Config.RuntimeDirs)) {
        $dst = Join-Path $filesRoot $item.Relative
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
        Copy-Item -LiteralPath $item.File.FullName -Destination $dst -Force
        $backed.Add($item.Relative)
    }

    $deploymentManifest = Join-Path $RuntimeRoot '.smv2-deployment.json'
    if (Test-Path -LiteralPath $deploymentManifest -PathType Leaf) {
        Copy-Item -LiteralPath $deploymentManifest -Destination (Join-Path $BackupRoot 'prior-deployment.json') -Force
    }

    return $backed.ToArray()
}

function Restore-SourceBackup {
    param(
        [string]$RuntimeRoot,
        [hashtable]$Config,
        [string]$BackupRoot
    )

    Write-Host 'Restoring pre-deployment source backup...' -ForegroundColor Yellow

    foreach ($item in @(Get-SafeLiveFiles -Root $RuntimeRoot -RuntimeDirs $Config.RuntimeDirs)) {
        Remove-Item -LiteralPath $item.File.FullName -Force -ErrorAction SilentlyContinue
    }

    $filesRoot = Join-Path $BackupRoot 'files'
    if (Test-Path -LiteralPath $filesRoot -PathType Container) {
        foreach ($file in @(Get-ChildItem -LiteralPath $filesRoot -Recurse -File -Force)) {
            $relative = $file.FullName.Substring($filesRoot.Length).TrimStart('\')
            $dst = Join-Path $RuntimeRoot $relative
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
            Copy-Item -LiteralPath $file.FullName -Destination $dst -Force
        }
    }

    $liveManifest = Join-Path $RuntimeRoot '.smv2-deployment.json'
    $priorManifest = Join-Path $BackupRoot 'prior-deployment.json'
    if (Test-Path -LiteralPath $priorManifest -PathType Leaf) {
        Copy-Item -LiteralPath $priorManifest -Destination $liveManifest -Force
    }
    else {
        Remove-Item -LiteralPath $liveManifest -Force -ErrorAction SilentlyContinue
    }
}

function Write-DeploymentHistory {
    param([hashtable]$Record)

    New-Item -ItemType Directory -Force -Path $LogBase | Out-Null
    $history = Join-Path $LogBase 'deployment-history.jsonl'
    $line = ($Record | ConvertTo-Json -Depth 10 -Compress)
    Add-Content -LiteralPath $history -Value $line -Encoding UTF8
}

function Get-LatestBackup([string]$ServiceName) {
    $serviceBackupRoot = Join-Path $BackupBase $ServiceName
    if (-not (Test-Path -LiteralPath $serviceBackupRoot -PathType Container)) { return $null }

    $dirs = @(Get-ChildItem -LiteralPath $serviceBackupRoot -Directory | Sort-Object Name -Descending)
    foreach ($dir in $dirs) {
        if (Test-Path -LiteralPath (Join-Path $dir.FullName 'backup-manifest.json') -PathType Leaf) {
            return $dir.FullName
        }
    }
    return $null
}

if ([string]::IsNullOrWhiteSpace($Service)) {
    $Service = Select-Service
}

$Config = $ServiceMap[$Service]
if (-not $Config) { throw "Unknown service: $Service" }

$RuntimeRoot = Join-Path $PipelineRoot ([string]$Config.RuntimePath)
$RepoServicePath = [string]$Config.RepoPath
$SourceManifestPath = Join-Path $RuntimeRoot '.smv2-deployment.json'

# Provisioned owner-local task is a fixed, least-privilege start path. No
# implicit fallback to elevated child launch after owner migration.
$script:RunnerLimitedControl=$null
$script:RunnerSupervisorEnabled=$false
$script:RunnerSupervisorLease=$null
$script:RunnerSupervisorTarget=$null
function Complete-RunnerSupervisorDeployment {
    if (-not $script:RunnerSupervisorEnabled) { return }
    $script:RunnerLaunchUncertain=$true
    $state=Invoke-RunnerSupervisorControl -Operation finish -Token $script:RunnerSupervisorLease
    if ($state.state -ne 'running' -or $state.source -cne $script:RunnerSupervisorTarget -or $state.deployment_fenced -ne $false) {
        throw 'Runner supervisor final receipt or fence release unverified'
    }
    $script:RunnerSupervisorLease=$null
    $script:RunnerLaunchUncertain=$false
    Write-Host 'RUNNER3396_SUPERVISOR_DEPLOYMENT=PASS'
}
if ($Service -eq 'pipeline-runner' -and -not $PlanOnly) {
    . (Join-Path $PSScriptRoot 'Runner-SupervisorControl.ps1')
    if (Test-RunnerSupervisorActivated) {
        $null=Assert-RunnerSupervisorTask -RequireRunning
        $supervisorState=Invoke-RunnerSupervisorControl -Operation status
        $priorReceipt=Get-Content -LiteralPath $SourceManifestPath -Raw|ConvertFrom-Json
        if ($supervisorState.state -ne 'running' -or $supervisorState.deployment_fenced -ne $false -or
            $supervisorState.source -cne $priorReceipt.deployed_commit) {
            throw 'Runner supervisor or prior receipt not reconciled; no legacy fallback'
        }
        $script:RunnerSupervisorEnabled=$true
    } else {
    $task = Get-ScheduledTask -TaskName 'SM-Pipeline Runner Limited Start' -TaskPath '\' -ErrorAction SilentlyContinue
    $isElevated=([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    if ($task) {
        $script:RunnerLimitedControl=Join-Path $PSScriptRoot 'Runner-LimitedControl.ps1'
        if (-not (Test-Path -LiteralPath $script:RunnerLimitedControl -PathType Leaf)) { throw 'runner limited control helper missing; deployment deferred' }
        & $script:RunnerLimitedControl -Mode Check
    } elseif ($isElevated) {
        throw 'Runner limited start task must be provisioned before elevated deployment; no changes made'
    }
    }
}


Write-Host ''
Write-Host 'SM Pipeline V2 - Controlled Local Service Deployment' -ForegroundColor Cyan
Write-Host "Framework:    $FrameworkVersion" -ForegroundColor DarkGray
Write-Host "Service:      $($Config.DisplayName)"
Write-Host "Runtime:      $RuntimeRoot"
Write-Host "Git checkout: $RepoRoot"
Write-Host ''

$FirstInstall = -not (Test-Path -LiteralPath $RuntimeRoot -PathType Container)
if ($FirstInstall) {
    Write-Host "First install: creating live runtime folder $RuntimeRoot" -ForegroundColor Yellow
    New-Item -ItemType Directory -Force -Path $RuntimeRoot | Out-Null
}
if (-not (Test-Path -LiteralPath (Join-Path $RepoRoot '.git') -PathType Container)) {
    throw "Git checkout not found: $RepoRoot"
}
if (-not (Get-Command git.exe -ErrorAction SilentlyContinue)) {
    throw 'git.exe was not found in PATH.'
}

if ($RollbackLatest) {
    Write-Step 'ROLLBACK - locate latest deployment backup'
    $latest = Get-LatestBackup -ServiceName $Service
    if (-not $latest) { throw "No deployment backup exists for $Service." }

    $backupManifestPath = Join-Path $latest 'backup-manifest.json'
    $backupManifest = Get-Content -LiteralPath $backupManifestPath -Raw | ConvertFrom-Json

    Write-Host "Backup: $latest"
    Write-Host "Created: $($backupManifest.created_at_utc)"
    Write-Host "Before commit: $($backupManifest.prior_deployed_commit)"

    if (-not $Yes) {
        $answer = Read-Host 'Type ROLLBACK to restore this backup'
        if ($answer -ne 'ROLLBACK') { throw 'Rollback cancelled.' }
    }

    try {
        if ($script:RunnerSupervisorEnabled) { $script:RunnerSupervisorTarget=[string]$backupManifest.prior_deployed_commit }
        if ($Service -eq 'pipeline-runner') { Enter-Smv1DeploymentMaintenance $RuntimeRoot }
        if ($Service -eq 'remotion-renderer') { Assert-RemotionDeploymentDrain }
        Stop-LocalService -Config $Config
        Restore-SourceBackup -RuntimeRoot $RuntimeRoot -Config $Config -BackupRoot $latest
        Install-Dependencies -Config $Config -RuntimeRoot $RuntimeRoot -ForceInstall
        Start-LocalService -ServiceName $Service -Config $Config -RuntimeRoot $RuntimeRoot
        Wait-ServiceHealth -Config $Config -Seconds 90
        Complete-RunnerSupervisorDeployment
    } finally {
        Exit-Smv1DeploymentMaintenance
    }

    $record = @{
        action = 'manual_rollback'
        service = $Service
        completed_at_utc = (Get-Date).ToUniversalTime().ToString('o')
        backup = $latest
        result = 'PASS'
    }
    Write-DeploymentHistory -Record $record

    Write-Host ''
    Write-Host 'PASS - rollback completed and verified.' -ForegroundColor Green
    exit 0
}

Write-Step '1/8  Validate and synchronize Git source authority'

Push-Location $RepoRoot
try {
    $origin = (& git remote get-url origin 2>$null | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or $origin -notmatch '(?i)github\.com[/:]jtl6713/SM-Pipeline-V2(?:\.git)?$') {
        throw "Unexpected Git origin: $origin"
    }

    $dirty = @(& git status --porcelain)
    if ($dirty.Count -gt 0) {
        Write-Host 'Checkout has local files that are not on GitHub. Leaving them in place.' -ForegroundColor Yellow
        Write-Host ($dirty -join "`n") -ForegroundColor DarkYellow
        Write-Host 'Deploy still uses an isolated worktree of origin/main, not those files.' -ForegroundColor Yellow
    }

    Invoke-Native -FilePath 'git.exe' -NativeArgs @('fetch','origin') -WorkingDirectory $RepoRoot | Out-Null

    if ([string]::IsNullOrWhiteSpace($Commit)) {
        $ResolvedCommit = (& git rev-parse 'origin/main' | Out-String).Trim()
    }
    else {
        $ResolvedCommit = (& git rev-parse "$Commit^{commit}" 2>$null | Out-String).Trim()
        if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($ResolvedCommit)) {
            throw "Commit/ref could not be resolved: $Commit"
        }

        $ancestorCode = Invoke-Native -FilePath 'git.exe' `
            -NativeArgs @('merge-base','--is-ancestor',$ResolvedCommit,'origin/main') `
            -WorkingDirectory $RepoRoot -AllowFailure

        if ($ancestorCode -ne 0) {
            throw "Refusing to deploy $ResolvedCommit because it is not an ancestor of approved origin/main."
        }
    }
}
finally {
    Pop-Location
}

$ShortCommit = $ResolvedCommit.Substring(0,12)
Write-Host "Approved commit: $ResolvedCommit" -ForegroundColor Green

$TempWorktree = Join-Path $env:TEMP ("SMV2_Deploy_" + $Service + "_" + $ShortCommit + "_" + [guid]::NewGuid().ToString('N').Substring(0,8))
$SourceRoot = Join-Path $TempWorktree $RepoServicePath

try {
    Write-Step '2/8  Materialize exact approved commit in isolated Git worktree'
    Invoke-Native -FilePath 'git.exe' `
        -NativeArgs @('worktree','add','--detach',$TempWorktree,$ResolvedCommit) `
        -WorkingDirectory $RepoRoot | Out-Null

    if (-not (Test-Path -LiteralPath $SourceRoot -PathType Container)) {
        throw "Service source path does not exist at commit $ResolvedCommit`: $RepoServicePath"
    }
    if (-not (Test-Path -LiteralPath (Join-Path $SourceRoot ([string]$Config.StartFile)) -PathType Leaf)) {
        throw "Required service startup file is missing at approved commit: $($Config.StartFile)"
    }

    # Package the exact qualification implementation from this isolated approved
    # commit, rather than downloading scripts at watchdog execution time.
    if ($Service -eq 'pipeline-runner') {
        $QualificationDir = Join-Path $SourceRoot 'qualification_runtime'
        New-Item -ItemType Directory -Force -Path $QualificationDir | Out-Null
        $QualificationHashes = @{}
        foreach ($Name in @('issue3159-predue-evidence.py','issue3096-historical-qualify.py')) {
            $InputFile = Join-Path (Join-Path $TempWorktree 'repair\scripts') $Name
            if (-not (Test-Path -LiteralPath $InputFile -PathType Leaf)) { throw "Missing qualification source: $Name" }
            $OutputFile = Join-Path $QualificationDir $Name
            Copy-Item -LiteralPath $InputFile -Destination $OutputFile -Force
            $QualificationHashes[$Name] = (Get-FileHash -LiteralPath $OutputFile -Algorithm SHA256).Hash.ToLowerInvariant()
        }
        $HeartbeatMarker = Join-Path $TempWorktree 'deploy\3159-predue-durable-heartbeat-enabled.txt'
        $QualificationMarker = Join-Path $TempWorktree 'deploy\3159-predue-qualification-enabled.txt'
        $QualificationEnabled = (Test-Path -LiteralPath $HeartbeatMarker -PathType Leaf) -and (Test-Path -LiteralPath $QualificationMarker -PathType Leaf)
        if ($QualificationEnabled) {
            $QualificationEnabled = ((Get-Content -LiteralPath $HeartbeatMarker -Raw).Trim() -eq '3159-durable-heartbeat-v1') -and ((Get-Content -LiteralPath $QualificationMarker -Raw).Trim() -eq '3159-predue-correction-v1')
        }
        # Separate reviewed opt-in: ordinary heartbeat/qualification releases never
        # implicitly enable the independent Windows consumer.
        $CatchupMarker = Join-Path $TempWorktree 'deploy\3159-local-qualification-catchup-enabled.txt'
        $CatchupEnabled = $false
        if ($QualificationEnabled -and (Test-Path -LiteralPath $CatchupMarker -PathType Leaf)) {
            $CatchupEnabled = ((Get-Content -LiteralPath $CatchupMarker -Raw).Trim() -ceq '3159-local-catchup-v1')
        }
        @{schema_version=1;source_commit=$ResolvedCommit;qualification_enabled=[bool]$QualificationEnabled;local_catchup_enabled=[bool]$CatchupEnabled;sha256=$QualificationHashes} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $QualificationDir 'source-manifest.json') -Encoding UTF8
    }

    $SourceFiles = @(Get-DeployableSourceFiles -Root $SourceRoot -RuntimeDirs $Config.RuntimeDirs)
    if ($SourceFiles.Count -eq 0) { throw 'No deployable source files found.' }

    $PriorManifest = $null
    $PriorManaged = @()
    $PriorCommit = ''
    if (Test-Path -LiteralPath $SourceManifestPath -PathType Leaf) {
        try {
            $PriorManifest = Get-Content -LiteralPath $SourceManifestPath -Raw | ConvertFrom-Json
            $PriorManaged = @($PriorManifest.managed_files)
            $PriorCommit = [string]$PriorManifest.deployed_commit
        }
        catch {
            throw "Existing deployment manifest is invalid: $SourceManifestPath"
        }
    }

    $NewManaged = @($SourceFiles | ForEach-Object { $_.Relative } | Sort-Object -Unique)

    $Changed = New-Object System.Collections.Generic.List[string]
    $Added = New-Object System.Collections.Generic.List[string]
    foreach ($sourceItem in $SourceFiles) {
        $live = Join-Path $RuntimeRoot $sourceItem.Relative
        if (-not (Test-Path -LiteralPath $live -PathType Leaf)) {
            $Added.Add($sourceItem.Relative)
            continue
        }
        $sourceHash = (Get-FileHash -LiteralPath $sourceItem.File.FullName -Algorithm SHA256).Hash
        $liveHash = (Get-FileHash -LiteralPath $live -Algorithm SHA256).Hash
        if ($sourceHash -ne $liveHash) { $Changed.Add($sourceItem.Relative) }
    }

    $Removed = @($PriorManaged | Where-Object { $NewManaged -notcontains $_ } | Sort-Object -Unique)

    Write-Step '3/8  Deployment plan'
    Write-Host "Service:       $($Config.DisplayName)"
    Write-Host "Target commit: $ResolvedCommit"
    Write-Host "Previously recorded commit: $(if ($PriorCommit) {$PriorCommit} else {'<none - first managed deploy>'})"
    Write-Host "Files: $($Added.Count) added, $($Changed.Count) changed, $($Removed.Count) removed"
    if ($Added.Count -gt 0) {
        Write-Host 'Added:' -ForegroundColor DarkGray
        $Added | ForEach-Object { Write-Host "  + $_" -ForegroundColor DarkGray }
    }
    if ($Changed.Count -gt 0) {
        Write-Host 'Changed:' -ForegroundColor DarkGray
        $Changed | ForEach-Object { Write-Host "  ~ $_" -ForegroundColor DarkGray }
    }
    if ($Removed.Count -gt 0) {
        Write-Host 'Removed:' -ForegroundColor DarkGray
        $Removed | ForEach-Object { Write-Host "  - $_" -ForegroundColor DarkGray }
    }

    $localBefore = Test-HttpHealth -Url ("http://127.0.0.1:$($Config.Port)/health") -ReturnBoolean
    $publicBefore = Test-HttpHealth -Url ($Config.PublicUrl.TrimEnd('/') + '/health') -ReturnBoolean
    $requirePublicBaseline = $true
    if ($Config.ContainsKey('PublicHealthRequired') -and -not [bool]$Config.PublicHealthRequired) {
        $requirePublicBaseline = $false
    }
    if ($FirstInstall -or -not $PriorCommit) {
        Write-Host 'First managed deploy: skipping baseline health (service is not live yet).' -ForegroundColor Yellow
    }
    elseif (-not $localBefore) {
        # Already down (e.g. prior deploy timed out mid-restart and left public 502).
        # Refusing forever parks the service; continue as an explicit recovery deploy.
        Write-Host 'WARN baseline local health is down; continuing as recovery deploy.' -ForegroundColor Yellow
        if ($requirePublicBaseline -and -not $publicBefore) {
            Write-Host 'WARN baseline public health is also down.' -ForegroundColor Yellow
        }
    }
    elseif ($requirePublicBaseline -and -not $publicBefore) {
        Write-Host 'WARN baseline public health is down while local is up; continuing deploy.' -ForegroundColor Yellow
    }
    else {
        Write-Host 'PASS baseline local/public health.' -ForegroundColor Green
        if (-not $requirePublicBaseline -and -not $publicBefore) {
            Write-Host 'WARN baseline public health skipped for this service.' -ForegroundColor Yellow
        }
    }

    if ($PlanOnly) {
        Write-Host ''
        Write-Host 'PLAN ONLY - no production files or processes were changed.' -ForegroundColor Green
        exit 0
    }

    if (-not $Yes) {
        Write-Host ''
        $answer = Read-Host 'Type DEPLOY to continue'
        if ($answer -ne 'DEPLOY') { throw 'Deployment cancelled.' }
    }

    # Acquire lifecycle authority before taking a source backup, so a
    # competing supervisor deployment cannot change the backup's baseline.
    if ($script:RunnerSupervisorEnabled) {
        $script:RunnerSupervisorTarget=$ResolvedCommit
        Enter-Smv1DeploymentMaintenance $RuntimeRoot
    }
    $Timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $BackupRoot = Join-Path (Join-Path $BackupBase $Service) ($Timestamp + '-' + $ShortCommit)
    New-Item -ItemType Directory -Force -Path $BackupRoot | Out-Null

    Write-Step '4/8  Back up current live source and deployment state'
    $BackedFiles = @(New-SourceBackup -RuntimeRoot $RuntimeRoot -Config $Config -BackupRoot $BackupRoot)

    $preDependencyHashes = @{
        'package.json' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'package.json')
        'package-lock.json' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'package-lock.json')
        'requirements.txt' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'requirements.txt')
    }

    $backupManifest = @{
        service = $Service
        display_name = $Config.DisplayName
        created_at_utc = (Get-Date).ToUniversalTime().ToString('o')
        target_commit = $ResolvedCommit
        prior_deployed_commit = $PriorCommit
        backed_up_files = $BackedFiles
    }
    $backupManifest | ConvertTo-Json -Depth 10 |
        Set-Content -LiteralPath (Join-Path $BackupRoot 'backup-manifest.json') -Encoding UTF8

    $Stopped = $false
    $Modified = $false

    try {
        Write-Step '5/8  Stop only the selected service'
        if ($script:RunnerSupervisorEnabled) { $script:RunnerSupervisorTarget=$ResolvedCommit }
        if ($Service -eq 'pipeline-runner' -and -not $script:RunnerSupervisorEnabled) { Enter-Smv1DeploymentMaintenance $RuntimeRoot }
        if ($Service -eq 'remotion-renderer') { Assert-RemotionDeploymentDrain }
        Stop-LocalService -Config $Config
        $Stopped = $true

        Write-Step '6/8  Apply approved source; preserve secrets/runtime state'
        foreach ($oldFile in $Removed) {
            $path = Join-Path $RuntimeRoot $oldFile
            if (Test-Path -LiteralPath $path -PathType Leaf) {
                Remove-Item -LiteralPath $path -Force
            }
        }

        foreach ($sourceItem in $SourceFiles) {
            $dst = Join-Path $RuntimeRoot $sourceItem.Relative
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
            Copy-Item -LiteralPath $sourceItem.File.FullName -Destination $dst -Force
        }
        $Modified = $true

        if ($Service -eq 'pipeline-runner') {
            Sync-PipelineRunnerServiceVersionPin -SourceRoot $SourceRoot -RuntimeRoot $RuntimeRoot
        }

        $postDependencyHashes = @{
            'package.json' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'package.json')
            'package-lock.json' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'package-lock.json')
            'requirements.txt' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'requirements.txt')
        }

        $dependenciesChanged = (
            $preDependencyHashes['package.json'] -ne $postDependencyHashes['package.json'] -or
            $preDependencyHashes['package-lock.json'] -ne $postDependencyHashes['package-lock.json'] -or
            $preDependencyHashes['requirements.txt'] -ne $postDependencyHashes['requirements.txt']
        )

        Install-Dependencies -Config $Config -RuntimeRoot $RuntimeRoot -ForceInstall:$dependenciesChanged

        Write-Step '7/8  Restart only selected service and verify local/public health'
        $script:RemotionAdaptiveTwoLaunch=[bool]$RemotionAdaptiveTwoTrial
        Start-LocalService -ServiceName $Service -Config $Config -RuntimeRoot $RuntimeRoot
        $Stopped = $false
        # Remotion cold-starts (bundle + Chromium) regularly exceed 90s on this box.
        $healthSeconds = if ($Service -eq 'remotion-renderer') { 240 } else { 90 }
        Wait-ServiceHealth -Config $Config -Seconds $healthSeconds
        if ($Service -eq 'pipeline-runner') {
            Assert-PipelineRunnerHealthVersion -RuntimeRoot $RuntimeRoot -PublicUrl $Config.PublicUrl
        }
        if ($Service -eq 'remotion-renderer' -and $RemotionInitialCredentialBootstrap) {
            foreach($url in @('http://127.0.0.1:3333/health','https://render.chicagoshining.com/health')){
                $h=Invoke-RestMethod -Uri $url -TimeoutSec 15
                if($h.ok -ne $true -or $h.version -ne '2026-12-02-3498-private-housekeeping-v1' -or
                    $h.cleanup.privateRenderTempV1 -ne $true -or $h.cleanup.privateRenderTempEnabled -ne $true -or
                    $h.cleanup.cleanupAuthorizationConfigured -ne $true -or $h.admissionFence.version -ne 1 -or
                    $h.admissionFence.admissionClosed -ne $true -or $h.admissionFence.activeAcceptedOperations -ne 0){throw 'private housekeeping first boot unverified'}
            }
        }

        if ($Service -eq 'remotion-renderer' -and $RemotionTerminalHandoffScript) {
            $handoffRunner=Join-Path $PipelineRoot 'Services\pipeline-runner\service'
            $handoffArgs=@('readback','--renderer',$RuntimeRoot,'--runner',$handoffRunner)
            if($RemotionAdaptiveTwoTrial){
                $handoffArgs+='--current-release'
                foreach($url in @('http://127.0.0.1:3333/health','https://render.chicagoshining.com/health')){
                    $h=Invoke-RestMethod -Uri $url -TimeoutSec 15
                    if($h.ok -ne $true -or $h.version -ne '2026-12-09-4403-concurrent-memory-v1' -or $h.remotionMaxConcurrent -ne $adaptiveNextCap -or $h.remotionExecutionCapacity.configured -ne $adaptiveNextCap -or $h.remotionExecutionCapacity.enabled -ne $true -or $h.admissionFence.admissionClosed -ne $true -or $h.admissionFence.activeAcceptedOperations -ne 0){throw 'adaptive two first boot unverified'}
                }
            }
            & python $RemotionTerminalHandoffScript @handoffArgs
            if ($LASTEXITCODE -ne 0) { throw 'new runtime terminal status handoff not verified' }
        }

        Write-Step '8/8  Record exact deployed Git commit'
        $deploymentRecord = @{
            schema_version = 1
            service = $Service
            display_name = $Config.DisplayName
            deployed_commit = $ResolvedCommit
            deployed_commit_short = $ShortCommit
            deployed_at_utc = (Get-Date).ToUniversalTime().ToString('o')
            repo_path = $RepoServicePath
            runtime_path = $RuntimeRoot
            backup_path = $BackupRoot
            managed_files = $NewManaged
            local_health = "http://127.0.0.1:$($Config.Port)/health"
            public_health = $Config.PublicUrl.TrimEnd('/') + '/health'
        }
        $deploymentRecord | ConvertTo-Json -Depth 10 |
            Set-Content -LiteralPath $SourceManifestPath -Encoding UTF8
        Complete-RunnerSupervisorDeployment

        Write-DeploymentHistory -Record @{
            action = 'deploy'
            service = $Service
            completed_at_utc = (Get-Date).ToUniversalTime().ToString('o')
            commit = $ResolvedCommit
            prior_commit = $PriorCommit
            backup = $BackupRoot
            result = 'PASS'
        }

        Write-Host ''
        Write-Host 'PASS - controlled deployment completed and verified.' -ForegroundColor Green
        Write-Host "Service: $($Config.DisplayName)" -ForegroundColor Green
        Write-Host "Commit:  $ResolvedCommit" -ForegroundColor Green
        Write-Host "Backup:  $BackupRoot" -ForegroundColor DarkGray
        Write-Host ''
    }
    catch {
        $deploymentFailure = $_
        Write-Host ''
        Write-Host "DEPLOYMENT FAILED: $($deploymentFailure.Exception.Message)" -ForegroundColor Red

        if ($Service -eq 'pipeline-runner' -and $script:RunnerPreStopDeferred -and -not $Modified -and -not $Stopped) {
            Write-DeploymentHistory -Record @{
                action='deployment_pre_stop_deferred';service=$Service;completed_at_utc=(Get-Date).ToUniversalTime().ToString('o');target_commit=$ResolvedCommit;prior_commit=$PriorCommit;backup=$BackupRoot;result='DEFERRED'
            }
            throw $deploymentFailure
        }

        if ($Service -eq 'pipeline-runner' -and $script:RunnerLaunchUncertain) {
            Write-Warning 'Runner launch completion uncertain; preserving installed runtime and prior deployment receipt. Use owner-local reconciliation after verifying service identity, source and health. Maintenance release still runs.'
            Write-DeploymentHistory -Record @{
                action='deployment_launch_unconfirmed';service=$Service;completed_at_utc=(Get-Date).ToUniversalTime().ToString('o');target_commit=$ResolvedCommit;prior_commit=$PriorCommit;backup=$BackupRoot;result='UNCONFIRMED'
            }
            throw $deploymentFailure
        }
        if ($Modified -or $Stopped) {
            $script:RemotionAdaptiveTwoLaunch=$false
            Write-Host 'Automatic rollback starting...' -ForegroundColor Yellow
            try {
                Stop-LocalService -Config $Config
            } catch {
                if ($script:RunnerSupervisorEnabled) {
                    throw 'Supervisor rollback stop unverified; preserving runtime and deployment fence'
                }
            }

            try {
                if ($script:RunnerSupervisorEnabled) { $script:RunnerSupervisorTarget=$PriorCommit }
                Restore-SourceBackup -RuntimeRoot $RuntimeRoot -Config $Config -BackupRoot $BackupRoot
                Install-Dependencies -Config $Config -RuntimeRoot $RuntimeRoot -ForceInstall
                Start-LocalService -ServiceName $Service -Config $Config -RuntimeRoot $RuntimeRoot
                $rollbackHealthSeconds = if ($Service -eq 'remotion-renderer') { 240 } else { 90 }
                Wait-ServiceHealth -Config $Config -Seconds $rollbackHealthSeconds
                if($RemotionAdaptiveTwoTrial){
                    foreach($url in @('http://127.0.0.1:3333/health','https://render.chicagoshining.com/health')){
                        $h=Invoke-RestMethod -Uri $url -TimeoutSec 15
                        if($h.ok -ne $true -or $h.remotionMaxConcurrent -ne $adaptivePriorCap -or $h.remotionExecutionCapacity.configured -ne $adaptivePriorCap -or $h.remotionExecutionCapacity.enabled -ne $adaptivePriorEnabled){throw 'adaptive rollback capacity unverified'}
                    }
                }

                Complete-RunnerSupervisorDeployment
                Write-DeploymentHistory -Record @{
                    action = 'automatic_rollback'
                    service = $Service
                    completed_at_utc = (Get-Date).ToUniversalTime().ToString('o')
                    failed_target_commit = $ResolvedCommit
                    backup = $BackupRoot
                    result = 'PASS'
                }

                Write-Host 'PASS - previous source restored and service health re-verified.' -ForegroundColor Green
            }
            catch {
                Write-Host "ROLLBACK ERROR: $($_.Exception.Message)" -ForegroundColor Red
                Write-Host "Manual backup location: $BackupRoot" -ForegroundColor Yellow
            }
        }

        throw $deploymentFailure
    }
    finally { Exit-Smv1DeploymentMaintenance }
}
finally {
    if (Test-Path -LiteralPath $TempWorktree) {
        try {
            Invoke-Native -FilePath 'git.exe' `
                -NativeArgs @('worktree','remove','--force',$TempWorktree) `
                -WorkingDirectory $RepoRoot -AllowFailure | Out-Null
        }
        catch {}
    }
}
 -or
        $Before.state -cne 'running' -or $Before.deployment_fenced -isnot [bool] -or
        -not $Before.deployment_fenced -or $Before.source -cne $PriorSource -or
        $After.state -cne 'running' -or $After.deployment_fenced -isnot [bool] -or
        $After.deployment_fenced -or $After.source -cne $PriorSource -or
        $After.last_failure.stage -cne 'pre-stop-deferred-incumbent-restored' -or
        $After.last_failure.exception -cne 'PreStopDeferred' -or
        $Journal.schema -ne 1 -or $Journal.pending -isnot [bool] -or
        $Journal.pending -or $Journal.source -cne $PriorSource -or
        $Receipt.service -cne 'pipeline-runner' -or $Receipt.deployed_commit -cne $PriorSource) {
        return $false
    }
    $old=$Before.owned_listener
    $live=$After.owned_listener
    if (-not $old -or -not $live -or $old.session -ne 0 -or $live.session -ne 0 -or
        $old.inventory_digest -cnotmatch '^[a-f0-9]{64}
    param([hashtable]$Config)

    $port = [int]$Config.Port
    Write-Host "Stopping $($Config.DisplayName) on port $port..." -ForegroundColor Yellow

    if ($Service -eq 'pipeline-runner' -and $script:RunnerSupervisorEnabled) {
        if (-not $script:RunnerSupervisorLease) { throw 'Runner supervisor deployment lease missing' }
        $script:RunnerLaunchUncertain=$true
        $state=Invoke-RunnerSupervisorControl -Operation status
        if ($state.state -eq 'running') {
            $state=Invoke-RunnerSupervisorControl -Operation stop -Token $script:RunnerSupervisorLease
        }
        if ($state.state -ne 'stopped' -or $state.deployment_fenced -ne $true) {
            throw 'Runner supervisor stop not proven; runtime unchanged'
        }
        $script:RunnerLaunchUncertain=$false
        Write-Host 'Runner supervisor authenticated drain and owned stop verified.'
        return
    }
    $listeners = @()
    try {
        $listeners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop)
    } catch {
        if ($_.Exception.Message -notmatch 'No matching') { throw }
    }
    if ($Service -eq 'remotion-renderer') {
        if ($RemotionOwnerAssistedStop -and -not $script:RemotionOwnerStopConsumed) {
            Wait-RemotionOwnerAssistedStop -Config $Config
            return
        }
        $proc = Get-VerifiedRemotionListener -Config $Config
        if (-not $proc) { return }
        $listenerPid = [int]$proc.ProcessId
        $now = Get-VerifiedRemotionListener -Config $Config
        if (-not $now -or $now.ProcessId -ne $listenerPid -or $now.CreationDate -ne $proc.CreationDate -or
            $now.ExecutablePath -ne $proc.ExecutablePath -or $now.CommandLine -ne $proc.CommandLine) {
            throw 'remotion listener identity changed; stop deferred'
        }
        # Only the proven listener, not its parent shell or arbitrary Node tree.
        $terminated = Start-Process -FilePath 'taskkill.exe' -ArgumentList @('/PID',"$listenerPid",'/F') -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop
        Write-Host ("REMOTION2846_STOP_RESULT=pid:{0},session:{1},exit:{2}" -f $listenerPid,$proc.SessionId,$terminated.ExitCode)
        if ($terminated.ExitCode -ne 0) { throw 'remotion exact listener termination failed; stop deferred' }
        $deadline = (Get-Date).AddSeconds(20)
        do {
            $remaining = @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $_.LocalPort -eq 3333 })
            if ($remaining.Count -eq 0) { return }
            if (@($remaining | Where-Object { $_.OwningProcess -ne $listenerPid }).Count -ne 0) {
                throw 'remotion listener replaced during stop; deployment deferred'
            }
            Start-Sleep -Milliseconds 500
        } while ((Get-Date) -lt $deadline)
        throw "Port $port is still listening after stop attempt."
    }
    if ($Service -eq 'pipeline-runner') {
        # Windows venv launchers can spawn a separate Python listener, and a
        # hidden watchdog can own the port as pythonw.exe. Resolve and recheck
        # exact identity; do not kill by port alone.
        $owners = @($listeners | Select-Object -ExpandProperty OwningProcess -Unique)
        if ($owners.Count -eq 0) { return }
        if ($owners.Count -ne 1) { throw 'multiple runner listener owners; stop deferred' }
        $listenerPid = [int]$owners[0]
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$listenerPid" -ErrorAction Stop
        $runtime = Join-Path $PipelineRoot $Config.RuntimePath
        $expectedLauncher = Join-Path $runtime '.venv\Scripts\python.exe'
        $expectedLauncherW = Join-Path $runtime '.venv\Scripts\pythonw.exe'
        $expectedApp = Join-Path $runtime 'app.py'
        $appArg = '(^|[\\/\s"])app\.py([\s"]|$)'
        $command = [string]$proc.CommandLine
        $namesApp = $command -match $appArg
        $procIsPython = $proc.Name -eq 'python.exe' -or $proc.Name -eq 'pythonw.exe'
        # CIM ExecutablePath and CommandLine are often blank for this listener.
        # The process image path is the proof that it is the service venv launcher.
        function Resolve-RunnerImagePath([int]$processId, $cimRow) {
            $image = ''
            try {
                $live = Get-Process -Id $processId -ErrorAction Stop
                $image = [string]$live.Path
            } catch {}
            if ([string]::IsNullOrWhiteSpace($image) -and $cimRow) { $image = [string]$cimRow.ExecutablePath }
            if ($image.StartsWith('\\?\')) { $image = $image.Substring(4) }
            return $image
        }
        function Test-RunnerImageTail([string]$path) {
            if ([string]::IsNullOrWhiteSpace($path)) { return 'empty' }
            $parts = $path.TrimEnd('\') -split '\\'
            if ($parts.Count -ge 2) { return ($parts[-2] + '\' + $parts[-1]) }
            return $parts[-1]
        }
        $parent = $null
        if ($proc) {
            $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($proc.ParentProcessId)" -ErrorAction SilentlyContinue
        }
        $procImage = Resolve-RunnerImagePath $listenerPid $proc
        $parentImage = ''
        if ($parent) { $parentImage = Resolve-RunnerImagePath ([int]$parent.ProcessId) $parent }
        $procIsLauncher = $procImage -eq $expectedLauncher -or $procImage -eq $expectedLauncherW
        $parentIsPython = $parent -and ($parent.Name -eq 'python.exe' -or $parent.Name -eq 'pythonw.exe')
        $parentIsLauncher = $parentImage -eq $expectedLauncher -or $parentImage -eq $expectedLauncherW
        $listenerSession = -1
        if ($null -ne $proc -and $null -ne $proc.SessionId) { $listenerSession = [int]$proc.SessionId }
        $parentSession = -1
        if ($null -ne $parent -and $null -ne $parent.SessionId) { $parentSession = [int]$parent.SessionId }
        Write-Host ("runner_listener_identity name={0} app_py={1} cmd_empty={2} image_tail={3} image_launcher={4} parent_name={5} parent_image_tail={6} parent_launcher={7} session={8} parent_session={9}" -f [string]$proc.Name, [int][bool]$namesApp, [int][string]::IsNullOrWhiteSpace($command), (Test-RunnerImageTail $procImage), [int][bool]$procIsLauncher, [string]$parent.Name, (Test-RunnerImageTail $parentImage), [int][bool]$parentIsLauncher, $listenerSession, $parentSession)
        $ownerReadable = 0
        $sameUser = 0
        $callerElevated = 0
        try {
            $callerElevated = [int]([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
            $owner = Invoke-CimMethod -InputObject $proc -MethodName GetOwner -ErrorAction Stop
            if ($owner.ReturnValue -eq 0) {
                $ownerReadable = 1
                $ownerName = [string]$owner.Domain + '\' + [string]$owner.User
                $sameUser = [int]$ownerName.Equals([Security.Principal.WindowsIdentity]::GetCurrent().Name, [StringComparison]::OrdinalIgnoreCase)
            }
        } catch {}
        Write-Host ("runner_listener_owner readable={0} same_user={1} caller_elevated={2}" -f $ownerReadable, $sameUser, $callerElevated)
        # Drain proves workload quiescence, NOT process executable identity.
        # Never elevate a PID-only task or a script from a writable temp folder.
        if (-not $proc -or -not $procIsPython -or -not ($namesApp -or $procIsLauncher -or $parentIsLauncher)) {
            throw 'runner listener process identity unverified; stop deferred; use approved owner-local migration'
        }
        $parentOwned = $parentIsPython -and $parentIsLauncher -and $parent.CreationDate -le $proc.CreationDate
        $childOwned = $procIsLauncher -or $command.IndexOf($expectedApp,[System.StringComparison]::OrdinalIgnoreCase) -ge 0
        if (-not ($childOwned -or $parentOwned)) { throw 'runner runtime identity unverified; stop deferred' }
        $killPid = $listenerPid
        if ($parentOwned) { $killPid = [int]$parent.ProcessId }
        $ownerNow = Get-CimInstance Win32_Process -Filter "ProcessId=$listenerPid" -ErrorAction Stop
        if (-not $ownerNow -or $ownerNow.CreationDate -ne $proc.CreationDate) {
            throw 'runner listener identity changed; stop deferred'
        }
        $ownersNow = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess -Unique)
        if ($ownersNow.Count -ne 1 -or $ownersNow[0] -ne $listenerPid) { throw 'runner port ownership changed; stop deferred' }
        if ($parentOwned) {
            $parentNow = Get-CimInstance Win32_Process -Filter "ProcessId=$killPid" -ErrorAction Stop
            $parentImageNow = Resolve-RunnerImagePath $killPid $parentNow
            $parentStillLauncher = $parentImageNow -eq $expectedLauncher -or $parentImageNow -eq $expectedLauncherW
            if (-not $parentNow -or $parentNow.CreationDate -ne $parent.CreationDate -or -not $parentStillLauncher) {
                throw 'runner launcher identity changed; stop deferred'
            }
        }
        # Hold the proven process handle rather than queueing a PID-only kill.
        # The launcher exits when its listener exits; never terminate an arbitrary tree.
        $target = Get-Process -Id $listenerPid -ErrorAction Stop
        try {
            $null = $target.Handle
            $current = Get-CimInstance Win32_Process -Filter "ProcessId=$listenerPid" -ErrorAction Stop
            $currentOwners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess -Unique)
            if (-not $current -or $current.CreationDate -ne $proc.CreationDate -or
                $current.ParentProcessId -ne $proc.ParentProcessId -or $currentOwners.Count -ne 1 -or $currentOwners[0] -ne $listenerPid) {
                throw 'runner listener identity changed; stop deferred'
            }
            if ($parentOwned) {
                $parentNow = Get-CimInstance Win32_Process -Filter "ProcessId=$killPid" -ErrorAction Stop
                $parentImageNow = Resolve-RunnerImagePath $killPid $parentNow
                if (-not $parentNow -or $parentNow.CreationDate -ne $parent.CreationDate -or
                    ($parentImageNow -ne $expectedLauncher -and $parentImageNow -ne $expectedLauncherW)) {
                    throw 'runner launcher identity changed; stop deferred'
                }
            } else {
                $imageNow = Resolve-RunnerImagePath $listenerPid $current
                if ($imageNow -ne $expectedLauncher -and $imageNow -ne $expectedLauncherW -and
                    ([string]$current.CommandLine).IndexOf($expectedApp,[System.StringComparison]::OrdinalIgnoreCase) -lt 0) {
                    throw 'runner runtime identity unverified; stop deferred'
                }
            }
            $target.Kill()
            if (-not $target.WaitForExit(15000)) { throw 'runner exact process termination failed; stop deferred' }
        } catch { throw "runner exact process termination failed; stop deferred: $($_.Exception.Message)" }
        finally { $target.Dispose() }
        Write-Host ("runner_stop_listener_pid={0} verified_handle_stop=1" -f $listenerPid)
        $listeners = @()
    }
    foreach ($listener in $listeners) {
        $listenerPid = [int]$listener.OwningProcess
        if (-not $listenerPid) { continue }
        $killPid = $listenerPid
        try {
            $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$listenerPid" -ErrorAction Stop
            $parentPid = [int]$proc.ParentProcessId
            if ($parentPid -gt 0) {
                $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$parentPid" -ErrorAction SilentlyContinue
                if ($parent) {
                    $parentName = ([string]$parent.Name).ToLowerInvariant()
                    $parentCmd = [string]$parent.CommandLine
                    if (($parentName -in @('powershell.exe','pwsh.exe','cmd.exe')) -and
                        (
                            $parentCmd.IndexOf('_startup_helpers',[System.StringComparison]::OrdinalIgnoreCase) -ge 0 -or
                            $parentCmd.IndexOf([string]$Config.StartFile,[System.StringComparison]::OrdinalIgnoreCase) -ge 0
                        )) {
                        $killPid = $parentPid
                    }
                }
            }
        }
        catch {}

        if (Get-Process -Id $killPid -ErrorAction SilentlyContinue) {
            try {
                $p = Start-Process -FilePath 'taskkill.exe' `
                    -ArgumentList @('/PID',"$killPid",'/T','/F') `
                    -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop
            }
            catch {}
        }
    }

    $deadline = (Get-Date).AddSeconds(20)
    do {
        $remaining = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
        if ($remaining.Count -eq 0) { return }
        Start-Sleep -Milliseconds 500
    } while ((Get-Date) -lt $deadline)

    throw "Port $port is still listening after stop attempt."
}

# Explicit, process-scoped trial settings. Independent restarts keep safe defaults.
function Get-AdaptiveTwoLaunchEnv([bool]$activate,[ValidateSet(2,3)][int]$target=2){
    if($activate){return @{REMOTION_MAX_CONCURRENT=[string]$target;REMOTION_RESOURCE_CAPACITY_TRIAL='1'}}
    if($target -eq 3){return @{REMOTION_MAX_CONCURRENT='2';REMOTION_RESOURCE_CAPACITY_TRIAL='1'}}
    return @{REMOTION_MAX_CONCURRENT='1';REMOTION_RESOURCE_CAPACITY_TRIAL='0'}
}
# A native synchronous call from ISE may wait on inherited host pipes long
# after the hidden launcher printed health ok. Wait on the wrapper process
# handle only, redirect its streams to files, and never kill its process tree.
$script:RunnerLaunchUncertain=$false
function Invoke-BoundedRunnerLauncher {
    param([string]$Launcher,[string]$LogDirectory,[int]$TimeoutMilliseconds=120000)
    New-Item -ItemType Directory -Force -Path $LogDirectory | Out-Null
    $prefix=Join-Path $LogDirectory ('runner-launch-wrapper-'+[guid]::NewGuid().ToString('N'))
    $args=@('-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',('"' + $Launcher + '"'),'-Service','pipeline-runner')
    $wrapper=Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList $args -WindowStyle Hidden -RedirectStandardOutput ($prefix+'.out.log') -RedirectStandardError ($prefix+'.err.log') -PassThru
    $script:RunnerLaunchUncertain=$true
    try {
        # Retain the native process handle before waiting. Windows PowerShell
        # Start-Process -PassThru can otherwise expose a null ExitCode after
        # a fast child exits (verified in the isolated launcher fixture).
        $null=$wrapper.Handle
        if(-not $wrapper.WaitForExit($TimeoutMilliseconds)){
            # Process.Kill targets this exact wrapper handle only. Do not use
            # taskkill /T, Stop-LocalService, or attempt rollback on uncertainty.
            try { if(-not $wrapper.HasExited){$wrapper.Kill()} } catch {}
            throw "Runner launcher exceeded bounded wait; runtime may be healthy. No restart or rollback; reconcile receipt. Wrapper logs: $prefix"
        }
        $exitCode=$wrapper.ExitCode
        if($exitCode -ne 0){
            # An exited wrapper can still have launched a live service.
            throw "Runner launcher exited $exitCode; runtime state uncertain. Wrapper logs: $prefix"
        }
        $script:RunnerLaunchUncertain=$false
        Write-Host "PASS Runner launcher returned; checking local/public health. Wrapper logs: $prefix"
    } finally { $wrapper.Dispose() }
}

function Start-LocalService {
    param(
        [string]$ServiceName,
        [hashtable]$Config,
        [string]$RuntimeRoot
    )

    $hidden = Join-Path $RepoRoot 'deploy\local-services\Start-ChicagoShiningHidden.ps1'
    if (-not (Test-Path -LiteralPath $hidden)) {
        throw "Missing hidden launcher: $hidden"
    }
    Write-Host "Starting $($Config.DisplayName) hidden (no extra console window)." -ForegroundColor Yellow
    if($ServiceName -eq 'pipeline-runner'){
        if ($script:RunnerSupervisorEnabled) {
            if (-not $script:RunnerSupervisorLease -or $script:RunnerSupervisorTarget -cnotmatch '^[a-f0-9]{40}$') {
                throw 'Runner supervisor target or lease missing'
            }
            $script:RunnerLaunchUncertain=$true
            $state=Invoke-RunnerSupervisorControl -Operation start -Token $script:RunnerSupervisorLease -Source $script:RunnerSupervisorTarget
            if ($state.state -ne 'running' -or $state.source -cne $script:RunnerSupervisorTarget -or $state.deployment_fenced -ne $true) {
                throw 'Runner supervisor exact owned launch not verified'
            }
            $script:RunnerLaunchUncertain=$false
        } elseif ($script:RunnerLimitedControl) {
            $script:RunnerLaunchUncertain=$true
            & $script:RunnerLimitedControl -Mode Start
            $script:RunnerLaunchUncertain=$false
        } else {
            Invoke-BoundedRunnerLauncher -Launcher $hidden -LogDirectory $LogBase
        }
        return
    }
    if($RemotionAdaptiveTwoTrial -and $ServiceName -eq 'remotion-renderer'){
        $trialEnv=Get-AdaptiveTwoLaunchEnv $script:RemotionAdaptiveTwoLaunch $adaptiveNextCap
        $savedTrialEnv=@{}
        try{
            foreach($key in $trialEnv.Keys){
                $savedTrialEnv[$key]=[Environment]::GetEnvironmentVariable($key,'Process')
                [Environment]::SetEnvironmentVariable($key,$trialEnv[$key],'Process')
            }
            & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $hidden -Service $ServiceName
        }finally{
            foreach($key in $savedTrialEnv.Keys){[Environment]::SetEnvironmentVariable($key,$savedTrialEnv[$key],'Process')}
        }
    }else{
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $hidden -Service $ServiceName
    }
    if ($LASTEXITCODE -ne 0) {
        throw "Hidden start failed for $($Config.DisplayName), exit code $LASTEXITCODE."
    }
}

function Install-Dependencies {
    param(
        [hashtable]$Config,
        [string]$RuntimeRoot,
        [switch]$ForceInstall
    )

    if ($Config.DependencyKind -eq 'none') { return }

    if ($Config.DependencyKind -eq 'python') {
        $requirements = Join-Path $RuntimeRoot 'requirements.txt'
        if (-not (Test-Path -LiteralPath $requirements -PathType Leaf)) { return }

        $python = Join-Path $RuntimeRoot '.venv\Scripts\python.exe'
        if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
            Write-Host 'Creating Python virtual environment...' -ForegroundColor Yellow
            Invoke-Native -FilePath 'python.exe' -NativeArgs @('-m','venv','.venv') -WorkingDirectory $RuntimeRoot | Out-Null
            $ForceInstall = $true
        }

        if ($ForceInstall) {
            Write-Host 'Installing Python requirements...' -ForegroundColor Yellow
            Invoke-Native -FilePath $python -NativeArgs @(
                '-m','pip','install','--disable-pip-version-check','-r','requirements.txt'
            ) -WorkingDirectory $RuntimeRoot | Out-Null
        }
        return
    }

    if ($Config.DependencyKind -eq 'node') {
        $packageJson = Join-Path $RuntimeRoot 'package.json'
        if (-not (Test-Path -LiteralPath $packageJson -PathType Leaf)) { return }

        $package = Get-Content -LiteralPath $packageJson -Raw | ConvertFrom-Json
        $dependencyCount = 0
        if ($package.dependencies) { $dependencyCount += @($package.dependencies.PSObject.Properties).Count }
        if ($package.devDependencies) { $dependencyCount += @($package.devDependencies.PSObject.Properties).Count }

        if ($dependencyCount -eq 0) { return }

        $nodeModules = Join-Path $RuntimeRoot 'node_modules'
        if (-not (Test-Path -LiteralPath $nodeModules -PathType Container)) {
            $ForceInstall = $true
        }

        if ($ForceInstall) {
            Write-Host 'Installing Node dependencies from approved package metadata...' -ForegroundColor Yellow
            if (Test-Path -LiteralPath (Join-Path $RuntimeRoot 'package-lock.json') -PathType Leaf) {
                Invoke-Native -FilePath 'npm.cmd' -NativeArgs @('ci','--no-audit','--no-fund') -WorkingDirectory $RuntimeRoot | Out-Null
            }
            else {
                Invoke-Native -FilePath 'npm.cmd' -NativeArgs @('install','--no-audit','--no-fund') -WorkingDirectory $RuntimeRoot | Out-Null
            }
        }
        return
    }

    throw "Unknown DependencyKind: $($Config.DependencyKind)"
}

function New-SourceBackup {
    param(
        [string]$RuntimeRoot,
        [hashtable]$Config,
        [string]$BackupRoot
    )

    $filesRoot = Join-Path $BackupRoot 'files'
    New-Item -ItemType Directory -Force -Path $filesRoot | Out-Null

    $backed = New-Object System.Collections.Generic.List[string]
    foreach ($item in @(Get-SafeLiveFiles -Root $RuntimeRoot -RuntimeDirs $Config.RuntimeDirs)) {
        $dst = Join-Path $filesRoot $item.Relative
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
        Copy-Item -LiteralPath $item.File.FullName -Destination $dst -Force
        $backed.Add($item.Relative)
    }

    $deploymentManifest = Join-Path $RuntimeRoot '.smv2-deployment.json'
    if (Test-Path -LiteralPath $deploymentManifest -PathType Leaf) {
        Copy-Item -LiteralPath $deploymentManifest -Destination (Join-Path $BackupRoot 'prior-deployment.json') -Force
    }

    return $backed.ToArray()
}

function Restore-SourceBackup {
    param(
        [string]$RuntimeRoot,
        [hashtable]$Config,
        [string]$BackupRoot
    )

    Write-Host 'Restoring pre-deployment source backup...' -ForegroundColor Yellow

    foreach ($item in @(Get-SafeLiveFiles -Root $RuntimeRoot -RuntimeDirs $Config.RuntimeDirs)) {
        Remove-Item -LiteralPath $item.File.FullName -Force -ErrorAction SilentlyContinue
    }

    $filesRoot = Join-Path $BackupRoot 'files'
    if (Test-Path -LiteralPath $filesRoot -PathType Container) {
        foreach ($file in @(Get-ChildItem -LiteralPath $filesRoot -Recurse -File -Force)) {
            $relative = $file.FullName.Substring($filesRoot.Length).TrimStart('\')
            $dst = Join-Path $RuntimeRoot $relative
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
            Copy-Item -LiteralPath $file.FullName -Destination $dst -Force
        }
    }

    $liveManifest = Join-Path $RuntimeRoot '.smv2-deployment.json'
    $priorManifest = Join-Path $BackupRoot 'prior-deployment.json'
    if (Test-Path -LiteralPath $priorManifest -PathType Leaf) {
        Copy-Item -LiteralPath $priorManifest -Destination $liveManifest -Force
    }
    else {
        Remove-Item -LiteralPath $liveManifest -Force -ErrorAction SilentlyContinue
    }
}

function Write-DeploymentHistory {
    param([hashtable]$Record)

    New-Item -ItemType Directory -Force -Path $LogBase | Out-Null
    $history = Join-Path $LogBase 'deployment-history.jsonl'
    $line = ($Record | ConvertTo-Json -Depth 10 -Compress)
    Add-Content -LiteralPath $history -Value $line -Encoding UTF8
}

function Get-LatestBackup([string]$ServiceName) {
    $serviceBackupRoot = Join-Path $BackupBase $ServiceName
    if (-not (Test-Path -LiteralPath $serviceBackupRoot -PathType Container)) { return $null }

    $dirs = @(Get-ChildItem -LiteralPath $serviceBackupRoot -Directory | Sort-Object Name -Descending)
    foreach ($dir in $dirs) {
        if (Test-Path -LiteralPath (Join-Path $dir.FullName 'backup-manifest.json') -PathType Leaf) {
            return $dir.FullName
        }
    }
    return $null
}

if ([string]::IsNullOrWhiteSpace($Service)) {
    $Service = Select-Service
}

$Config = $ServiceMap[$Service]
if (-not $Config) { throw "Unknown service: $Service" }

$RuntimeRoot = Join-Path $PipelineRoot ([string]$Config.RuntimePath)
$RepoServicePath = [string]$Config.RepoPath
$SourceManifestPath = Join-Path $RuntimeRoot '.smv2-deployment.json'

# Provisioned owner-local task is a fixed, least-privilege start path. No
# implicit fallback to elevated child launch after owner migration.
$script:RunnerLimitedControl=$null
$script:RunnerSupervisorEnabled=$false
$script:RunnerSupervisorLease=$null
$script:RunnerSupervisorTarget=$null
function Complete-RunnerSupervisorDeployment {
    if (-not $script:RunnerSupervisorEnabled) { return }
    $script:RunnerLaunchUncertain=$true
    $state=Invoke-RunnerSupervisorControl -Operation finish -Token $script:RunnerSupervisorLease
    if ($state.state -ne 'running' -or $state.source -cne $script:RunnerSupervisorTarget -or $state.deployment_fenced -ne $false) {
        throw 'Runner supervisor final receipt or fence release unverified'
    }
    $script:RunnerSupervisorLease=$null
    $script:RunnerLaunchUncertain=$false
    Write-Host 'RUNNER3396_SUPERVISOR_DEPLOYMENT=PASS'
}
if ($Service -eq 'pipeline-runner' -and -not $PlanOnly) {
    . (Join-Path $PSScriptRoot 'Runner-SupervisorControl.ps1')
    if (Test-RunnerSupervisorActivated) {
        $null=Assert-RunnerSupervisorTask -RequireRunning
        $supervisorState=Invoke-RunnerSupervisorControl -Operation status
        $priorReceipt=Get-Content -LiteralPath $SourceManifestPath -Raw|ConvertFrom-Json
        if ($supervisorState.state -ne 'running' -or $supervisorState.deployment_fenced -ne $false -or
            $supervisorState.source -cne $priorReceipt.deployed_commit) {
            throw 'Runner supervisor or prior receipt not reconciled; no legacy fallback'
        }
        $script:RunnerSupervisorEnabled=$true
    } else {
    $task = Get-ScheduledTask -TaskName 'SM-Pipeline Runner Limited Start' -TaskPath '\' -ErrorAction SilentlyContinue
    $isElevated=([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    if ($task) {
        $script:RunnerLimitedControl=Join-Path $PSScriptRoot 'Runner-LimitedControl.ps1'
        if (-not (Test-Path -LiteralPath $script:RunnerLimitedControl -PathType Leaf)) { throw 'runner limited control helper missing; deployment deferred' }
        & $script:RunnerLimitedControl -Mode Check
    } elseif ($isElevated) {
        throw 'Runner limited start task must be provisioned before elevated deployment; no changes made'
    }
    }
}


Write-Host ''
Write-Host 'SM Pipeline V2 - Controlled Local Service Deployment' -ForegroundColor Cyan
Write-Host "Framework:    $FrameworkVersion" -ForegroundColor DarkGray
Write-Host "Service:      $($Config.DisplayName)"
Write-Host "Runtime:      $RuntimeRoot"
Write-Host "Git checkout: $RepoRoot"
Write-Host ''

$FirstInstall = -not (Test-Path -LiteralPath $RuntimeRoot -PathType Container)
if ($FirstInstall) {
    Write-Host "First install: creating live runtime folder $RuntimeRoot" -ForegroundColor Yellow
    New-Item -ItemType Directory -Force -Path $RuntimeRoot | Out-Null
}
if (-not (Test-Path -LiteralPath (Join-Path $RepoRoot '.git') -PathType Container)) {
    throw "Git checkout not found: $RepoRoot"
}
if (-not (Get-Command git.exe -ErrorAction SilentlyContinue)) {
    throw 'git.exe was not found in PATH.'
}

if ($RollbackLatest) {
    Write-Step 'ROLLBACK - locate latest deployment backup'
    $latest = Get-LatestBackup -ServiceName $Service
    if (-not $latest) { throw "No deployment backup exists for $Service." }

    $backupManifestPath = Join-Path $latest 'backup-manifest.json'
    $backupManifest = Get-Content -LiteralPath $backupManifestPath -Raw | ConvertFrom-Json

    Write-Host "Backup: $latest"
    Write-Host "Created: $($backupManifest.created_at_utc)"
    Write-Host "Before commit: $($backupManifest.prior_deployed_commit)"

    if (-not $Yes) {
        $answer = Read-Host 'Type ROLLBACK to restore this backup'
        if ($answer -ne 'ROLLBACK') { throw 'Rollback cancelled.' }
    }

    try {
        if ($script:RunnerSupervisorEnabled) { $script:RunnerSupervisorTarget=[string]$backupManifest.prior_deployed_commit }
        if ($Service -eq 'pipeline-runner') { Enter-Smv1DeploymentMaintenance $RuntimeRoot }
        if ($Service -eq 'remotion-renderer') { Assert-RemotionDeploymentDrain }
        Stop-LocalService -Config $Config
        Restore-SourceBackup -RuntimeRoot $RuntimeRoot -Config $Config -BackupRoot $latest
        Install-Dependencies -Config $Config -RuntimeRoot $RuntimeRoot -ForceInstall
        Start-LocalService -ServiceName $Service -Config $Config -RuntimeRoot $RuntimeRoot
        Wait-ServiceHealth -Config $Config -Seconds 90
        Complete-RunnerSupervisorDeployment
    } finally {
        Exit-Smv1DeploymentMaintenance
    }

    $record = @{
        action = 'manual_rollback'
        service = $Service
        completed_at_utc = (Get-Date).ToUniversalTime().ToString('o')
        backup = $latest
        result = 'PASS'
    }
    Write-DeploymentHistory -Record $record

    Write-Host ''
    Write-Host 'PASS - rollback completed and verified.' -ForegroundColor Green
    exit 0
}

Write-Step '1/8  Validate and synchronize Git source authority'

Push-Location $RepoRoot
try {
    $origin = (& git remote get-url origin 2>$null | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or $origin -notmatch '(?i)github\.com[/:]jtl6713/SM-Pipeline-V2(?:\.git)?$') {
        throw "Unexpected Git origin: $origin"
    }

    $dirty = @(& git status --porcelain)
    if ($dirty.Count -gt 0) {
        Write-Host 'Checkout has local files that are not on GitHub. Leaving them in place.' -ForegroundColor Yellow
        Write-Host ($dirty -join "`n") -ForegroundColor DarkYellow
        Write-Host 'Deploy still uses an isolated worktree of origin/main, not those files.' -ForegroundColor Yellow
    }

    Invoke-Native -FilePath 'git.exe' -NativeArgs @('fetch','origin') -WorkingDirectory $RepoRoot | Out-Null

    if ([string]::IsNullOrWhiteSpace($Commit)) {
        $ResolvedCommit = (& git rev-parse 'origin/main' | Out-String).Trim()
    }
    else {
        $ResolvedCommit = (& git rev-parse "$Commit^{commit}" 2>$null | Out-String).Trim()
        if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($ResolvedCommit)) {
            throw "Commit/ref could not be resolved: $Commit"
        }

        $ancestorCode = Invoke-Native -FilePath 'git.exe' `
            -NativeArgs @('merge-base','--is-ancestor',$ResolvedCommit,'origin/main') `
            -WorkingDirectory $RepoRoot -AllowFailure

        if ($ancestorCode -ne 0) {
            throw "Refusing to deploy $ResolvedCommit because it is not an ancestor of approved origin/main."
        }
    }
}
finally {
    Pop-Location
}

$ShortCommit = $ResolvedCommit.Substring(0,12)
Write-Host "Approved commit: $ResolvedCommit" -ForegroundColor Green

$TempWorktree = Join-Path $env:TEMP ("SMV2_Deploy_" + $Service + "_" + $ShortCommit + "_" + [guid]::NewGuid().ToString('N').Substring(0,8))
$SourceRoot = Join-Path $TempWorktree $RepoServicePath

try {
    Write-Step '2/8  Materialize exact approved commit in isolated Git worktree'
    Invoke-Native -FilePath 'git.exe' `
        -NativeArgs @('worktree','add','--detach',$TempWorktree,$ResolvedCommit) `
        -WorkingDirectory $RepoRoot | Out-Null

    if (-not (Test-Path -LiteralPath $SourceRoot -PathType Container)) {
        throw "Service source path does not exist at commit $ResolvedCommit`: $RepoServicePath"
    }
    if (-not (Test-Path -LiteralPath (Join-Path $SourceRoot ([string]$Config.StartFile)) -PathType Leaf)) {
        throw "Required service startup file is missing at approved commit: $($Config.StartFile)"
    }

    # Package the exact qualification implementation from this isolated approved
    # commit, rather than downloading scripts at watchdog execution time.
    if ($Service -eq 'pipeline-runner') {
        $QualificationDir = Join-Path $SourceRoot 'qualification_runtime'
        New-Item -ItemType Directory -Force -Path $QualificationDir | Out-Null
        $QualificationHashes = @{}
        foreach ($Name in @('issue3159-predue-evidence.py','issue3096-historical-qualify.py')) {
            $InputFile = Join-Path (Join-Path $TempWorktree 'repair\scripts') $Name
            if (-not (Test-Path -LiteralPath $InputFile -PathType Leaf)) { throw "Missing qualification source: $Name" }
            $OutputFile = Join-Path $QualificationDir $Name
            Copy-Item -LiteralPath $InputFile -Destination $OutputFile -Force
            $QualificationHashes[$Name] = (Get-FileHash -LiteralPath $OutputFile -Algorithm SHA256).Hash.ToLowerInvariant()
        }
        $HeartbeatMarker = Join-Path $TempWorktree 'deploy\3159-predue-durable-heartbeat-enabled.txt'
        $QualificationMarker = Join-Path $TempWorktree 'deploy\3159-predue-qualification-enabled.txt'
        $QualificationEnabled = (Test-Path -LiteralPath $HeartbeatMarker -PathType Leaf) -and (Test-Path -LiteralPath $QualificationMarker -PathType Leaf)
        if ($QualificationEnabled) {
            $QualificationEnabled = ((Get-Content -LiteralPath $HeartbeatMarker -Raw).Trim() -eq '3159-durable-heartbeat-v1') -and ((Get-Content -LiteralPath $QualificationMarker -Raw).Trim() -eq '3159-predue-correction-v1')
        }
        # Separate reviewed opt-in: ordinary heartbeat/qualification releases never
        # implicitly enable the independent Windows consumer.
        $CatchupMarker = Join-Path $TempWorktree 'deploy\3159-local-qualification-catchup-enabled.txt'
        $CatchupEnabled = $false
        if ($QualificationEnabled -and (Test-Path -LiteralPath $CatchupMarker -PathType Leaf)) {
            $CatchupEnabled = ((Get-Content -LiteralPath $CatchupMarker -Raw).Trim() -ceq '3159-local-catchup-v1')
        }
        @{schema_version=1;source_commit=$ResolvedCommit;qualification_enabled=[bool]$QualificationEnabled;local_catchup_enabled=[bool]$CatchupEnabled;sha256=$QualificationHashes} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $QualificationDir 'source-manifest.json') -Encoding UTF8
    }

    $SourceFiles = @(Get-DeployableSourceFiles -Root $SourceRoot -RuntimeDirs $Config.RuntimeDirs)
    if ($SourceFiles.Count -eq 0) { throw 'No deployable source files found.' }

    $PriorManifest = $null
    $PriorManaged = @()
    $PriorCommit = ''
    if (Test-Path -LiteralPath $SourceManifestPath -PathType Leaf) {
        try {
            $PriorManifest = Get-Content -LiteralPath $SourceManifestPath -Raw | ConvertFrom-Json
            $PriorManaged = @($PriorManifest.managed_files)
            $PriorCommit = [string]$PriorManifest.deployed_commit
        }
        catch {
            throw "Existing deployment manifest is invalid: $SourceManifestPath"
        }
    }

    $NewManaged = @($SourceFiles | ForEach-Object { $_.Relative } | Sort-Object -Unique)

    $Changed = New-Object System.Collections.Generic.List[string]
    $Added = New-Object System.Collections.Generic.List[string]
    foreach ($sourceItem in $SourceFiles) {
        $live = Join-Path $RuntimeRoot $sourceItem.Relative
        if (-not (Test-Path -LiteralPath $live -PathType Leaf)) {
            $Added.Add($sourceItem.Relative)
            continue
        }
        $sourceHash = (Get-FileHash -LiteralPath $sourceItem.File.FullName -Algorithm SHA256).Hash
        $liveHash = (Get-FileHash -LiteralPath $live -Algorithm SHA256).Hash
        if ($sourceHash -ne $liveHash) { $Changed.Add($sourceItem.Relative) }
    }

    $Removed = @($PriorManaged | Where-Object { $NewManaged -notcontains $_ } | Sort-Object -Unique)

    Write-Step '3/8  Deployment plan'
    Write-Host "Service:       $($Config.DisplayName)"
    Write-Host "Target commit: $ResolvedCommit"
    Write-Host "Previously recorded commit: $(if ($PriorCommit) {$PriorCommit} else {'<none - first managed deploy>'})"
    Write-Host "Files: $($Added.Count) added, $($Changed.Count) changed, $($Removed.Count) removed"
    if ($Added.Count -gt 0) {
        Write-Host 'Added:' -ForegroundColor DarkGray
        $Added | ForEach-Object { Write-Host "  + $_" -ForegroundColor DarkGray }
    }
    if ($Changed.Count -gt 0) {
        Write-Host 'Changed:' -ForegroundColor DarkGray
        $Changed | ForEach-Object { Write-Host "  ~ $_" -ForegroundColor DarkGray }
    }
    if ($Removed.Count -gt 0) {
        Write-Host 'Removed:' -ForegroundColor DarkGray
        $Removed | ForEach-Object { Write-Host "  - $_" -ForegroundColor DarkGray }
    }

    $localBefore = Test-HttpHealth -Url ("http://127.0.0.1:$($Config.Port)/health") -ReturnBoolean
    $publicBefore = Test-HttpHealth -Url ($Config.PublicUrl.TrimEnd('/') + '/health') -ReturnBoolean
    $requirePublicBaseline = $true
    if ($Config.ContainsKey('PublicHealthRequired') -and -not [bool]$Config.PublicHealthRequired) {
        $requirePublicBaseline = $false
    }
    if ($FirstInstall -or -not $PriorCommit) {
        Write-Host 'First managed deploy: skipping baseline health (service is not live yet).' -ForegroundColor Yellow
    }
    elseif (-not $localBefore) {
        # Already down (e.g. prior deploy timed out mid-restart and left public 502).
        # Refusing forever parks the service; continue as an explicit recovery deploy.
        Write-Host 'WARN baseline local health is down; continuing as recovery deploy.' -ForegroundColor Yellow
        if ($requirePublicBaseline -and -not $publicBefore) {
            Write-Host 'WARN baseline public health is also down.' -ForegroundColor Yellow
        }
    }
    elseif ($requirePublicBaseline -and -not $publicBefore) {
        Write-Host 'WARN baseline public health is down while local is up; continuing deploy.' -ForegroundColor Yellow
    }
    else {
        Write-Host 'PASS baseline local/public health.' -ForegroundColor Green
        if (-not $requirePublicBaseline -and -not $publicBefore) {
            Write-Host 'WARN baseline public health skipped for this service.' -ForegroundColor Yellow
        }
    }

    if ($PlanOnly) {
        Write-Host ''
        Write-Host 'PLAN ONLY - no production files or processes were changed.' -ForegroundColor Green
        exit 0
    }

    if (-not $Yes) {
        Write-Host ''
        $answer = Read-Host 'Type DEPLOY to continue'
        if ($answer -ne 'DEPLOY') { throw 'Deployment cancelled.' }
    }

    # Acquire lifecycle authority before taking a source backup, so a
    # competing supervisor deployment cannot change the backup's baseline.
    if ($script:RunnerSupervisorEnabled) {
        $script:RunnerSupervisorTarget=$ResolvedCommit
        Enter-Smv1DeploymentMaintenance $RuntimeRoot
    }
    $Timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $BackupRoot = Join-Path (Join-Path $BackupBase $Service) ($Timestamp + '-' + $ShortCommit)
    New-Item -ItemType Directory -Force -Path $BackupRoot | Out-Null

    Write-Step '4/8  Back up current live source and deployment state'
    $BackedFiles = @(New-SourceBackup -RuntimeRoot $RuntimeRoot -Config $Config -BackupRoot $BackupRoot)

    $preDependencyHashes = @{
        'package.json' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'package.json')
        'package-lock.json' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'package-lock.json')
        'requirements.txt' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'requirements.txt')
    }

    $backupManifest = @{
        service = $Service
        display_name = $Config.DisplayName
        created_at_utc = (Get-Date).ToUniversalTime().ToString('o')
        target_commit = $ResolvedCommit
        prior_deployed_commit = $PriorCommit
        backed_up_files = $BackedFiles
    }
    $backupManifest | ConvertTo-Json -Depth 10 |
        Set-Content -LiteralPath (Join-Path $BackupRoot 'backup-manifest.json') -Encoding UTF8

    $Stopped = $false
    $Modified = $false

    try {
        Write-Step '5/8  Stop only the selected service'
        if ($script:RunnerSupervisorEnabled) { $script:RunnerSupervisorTarget=$ResolvedCommit }
        if ($Service -eq 'pipeline-runner' -and -not $script:RunnerSupervisorEnabled) { Enter-Smv1DeploymentMaintenance $RuntimeRoot }
        if ($Service -eq 'remotion-renderer') { Assert-RemotionDeploymentDrain }
        Stop-LocalService -Config $Config
        $Stopped = $true

        Write-Step '6/8  Apply approved source; preserve secrets/runtime state'
        foreach ($oldFile in $Removed) {
            $path = Join-Path $RuntimeRoot $oldFile
            if (Test-Path -LiteralPath $path -PathType Leaf) {
                Remove-Item -LiteralPath $path -Force
            }
        }

        foreach ($sourceItem in $SourceFiles) {
            $dst = Join-Path $RuntimeRoot $sourceItem.Relative
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
            Copy-Item -LiteralPath $sourceItem.File.FullName -Destination $dst -Force
        }
        $Modified = $true

        if ($Service -eq 'pipeline-runner') {
            Sync-PipelineRunnerServiceVersionPin -SourceRoot $SourceRoot -RuntimeRoot $RuntimeRoot
        }

        $postDependencyHashes = @{
            'package.json' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'package.json')
            'package-lock.json' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'package-lock.json')
            'requirements.txt' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'requirements.txt')
        }

        $dependenciesChanged = (
            $preDependencyHashes['package.json'] -ne $postDependencyHashes['package.json'] -or
            $preDependencyHashes['package-lock.json'] -ne $postDependencyHashes['package-lock.json'] -or
            $preDependencyHashes['requirements.txt'] -ne $postDependencyHashes['requirements.txt']
        )

        Install-Dependencies -Config $Config -RuntimeRoot $RuntimeRoot -ForceInstall:$dependenciesChanged

        Write-Step '7/8  Restart only selected service and verify local/public health'
        $script:RemotionAdaptiveTwoLaunch=[bool]$RemotionAdaptiveTwoTrial
        Start-LocalService -ServiceName $Service -Config $Config -RuntimeRoot $RuntimeRoot
        $Stopped = $false
        # Remotion cold-starts (bundle + Chromium) regularly exceed 90s on this box.
        $healthSeconds = if ($Service -eq 'remotion-renderer') { 240 } else { 90 }
        Wait-ServiceHealth -Config $Config -Seconds $healthSeconds
        if ($Service -eq 'pipeline-runner') {
            Assert-PipelineRunnerHealthVersion -RuntimeRoot $RuntimeRoot -PublicUrl $Config.PublicUrl
        }
        if ($Service -eq 'remotion-renderer' -and $RemotionInitialCredentialBootstrap) {
            foreach($url in @('http://127.0.0.1:3333/health','https://render.chicagoshining.com/health')){
                $h=Invoke-RestMethod -Uri $url -TimeoutSec 15
                if($h.ok -ne $true -or $h.version -ne '2026-12-02-3498-private-housekeeping-v1' -or
                    $h.cleanup.privateRenderTempV1 -ne $true -or $h.cleanup.privateRenderTempEnabled -ne $true -or
                    $h.cleanup.cleanupAuthorizationConfigured -ne $true -or $h.admissionFence.version -ne 1 -or
                    $h.admissionFence.admissionClosed -ne $true -or $h.admissionFence.activeAcceptedOperations -ne 0){throw 'private housekeeping first boot unverified'}
            }
        }

        if ($Service -eq 'remotion-renderer' -and $RemotionTerminalHandoffScript) {
            $handoffRunner=Join-Path $PipelineRoot 'Services\pipeline-runner\service'
            $handoffArgs=@('readback','--renderer',$RuntimeRoot,'--runner',$handoffRunner)
            if($RemotionAdaptiveTwoTrial){
                $handoffArgs+='--current-release'
                foreach($url in @('http://127.0.0.1:3333/health','https://render.chicagoshining.com/health')){
                    $h=Invoke-RestMethod -Uri $url -TimeoutSec 15
                    if($h.ok -ne $true -or $h.version -ne '2026-12-09-4403-concurrent-memory-v1' -or $h.remotionMaxConcurrent -ne $adaptiveNextCap -or $h.remotionExecutionCapacity.configured -ne $adaptiveNextCap -or $h.remotionExecutionCapacity.enabled -ne $true -or $h.admissionFence.admissionClosed -ne $true -or $h.admissionFence.activeAcceptedOperations -ne 0){throw 'adaptive two first boot unverified'}
                }
            }
            & python $RemotionTerminalHandoffScript @handoffArgs
            if ($LASTEXITCODE -ne 0) { throw 'new runtime terminal status handoff not verified' }
        }

        Write-Step '8/8  Record exact deployed Git commit'
        $deploymentRecord = @{
            schema_version = 1
            service = $Service
            display_name = $Config.DisplayName
            deployed_commit = $ResolvedCommit
            deployed_commit_short = $ShortCommit
            deployed_at_utc = (Get-Date).ToUniversalTime().ToString('o')
            repo_path = $RepoServicePath
            runtime_path = $RuntimeRoot
            backup_path = $BackupRoot
            managed_files = $NewManaged
            local_health = "http://127.0.0.1:$($Config.Port)/health"
            public_health = $Config.PublicUrl.TrimEnd('/') + '/health'
        }
        $deploymentRecord | ConvertTo-Json -Depth 10 |
            Set-Content -LiteralPath $SourceManifestPath -Encoding UTF8
        Complete-RunnerSupervisorDeployment

        Write-DeploymentHistory -Record @{
            action = 'deploy'
            service = $Service
            completed_at_utc = (Get-Date).ToUniversalTime().ToString('o')
            commit = $ResolvedCommit
            prior_commit = $PriorCommit
            backup = $BackupRoot
            result = 'PASS'
        }

        Write-Host ''
        Write-Host 'PASS - controlled deployment completed and verified.' -ForegroundColor Green
        Write-Host "Service: $($Config.DisplayName)" -ForegroundColor Green
        Write-Host "Commit:  $ResolvedCommit" -ForegroundColor Green
        Write-Host "Backup:  $BackupRoot" -ForegroundColor DarkGray
        Write-Host ''
    }
    catch {
        $deploymentFailure = $_
        Write-Host ''
        Write-Host "DEPLOYMENT FAILED: $($deploymentFailure.Exception.Message)" -ForegroundColor Red

        if ($Service -eq 'pipeline-runner' -and $script:RunnerLaunchUncertain) {
            Write-Warning 'Runner launch completion uncertain; preserving installed runtime and prior deployment receipt. Use owner-local reconciliation after verifying service identity, source and health. Maintenance release still runs.'
            Write-DeploymentHistory -Record @{
                action='deployment_launch_unconfirmed';service=$Service;completed_at_utc=(Get-Date).ToUniversalTime().ToString('o');target_commit=$ResolvedCommit;prior_commit=$PriorCommit;backup=$BackupRoot;result='UNCONFIRMED'
            }
            throw $deploymentFailure
        }
        if ($Modified -or $Stopped) {
            $script:RemotionAdaptiveTwoLaunch=$false
            Write-Host 'Automatic rollback starting...' -ForegroundColor Yellow
            try {
                Stop-LocalService -Config $Config
            } catch {
                if ($script:RunnerSupervisorEnabled) {
                    throw 'Supervisor rollback stop unverified; preserving runtime and deployment fence'
                }
            }

            try {
                if ($script:RunnerSupervisorEnabled) { $script:RunnerSupervisorTarget=$PriorCommit }
                Restore-SourceBackup -RuntimeRoot $RuntimeRoot -Config $Config -BackupRoot $BackupRoot
                Install-Dependencies -Config $Config -RuntimeRoot $RuntimeRoot -ForceInstall
                Start-LocalService -ServiceName $Service -Config $Config -RuntimeRoot $RuntimeRoot
                $rollbackHealthSeconds = if ($Service -eq 'remotion-renderer') { 240 } else { 90 }
                Wait-ServiceHealth -Config $Config -Seconds $rollbackHealthSeconds
                if($RemotionAdaptiveTwoTrial){
                    foreach($url in @('http://127.0.0.1:3333/health','https://render.chicagoshining.com/health')){
                        $h=Invoke-RestMethod -Uri $url -TimeoutSec 15
                        if($h.ok -ne $true -or $h.remotionMaxConcurrent -ne $adaptivePriorCap -or $h.remotionExecutionCapacity.configured -ne $adaptivePriorCap -or $h.remotionExecutionCapacity.enabled -ne $adaptivePriorEnabled){throw 'adaptive rollback capacity unverified'}
                    }
                }

                Complete-RunnerSupervisorDeployment
                Write-DeploymentHistory -Record @{
                    action = 'automatic_rollback'
                    service = $Service
                    completed_at_utc = (Get-Date).ToUniversalTime().ToString('o')
                    failed_target_commit = $ResolvedCommit
                    backup = $BackupRoot
                    result = 'PASS'
                }

                Write-Host 'PASS - previous source restored and service health re-verified.' -ForegroundColor Green
            }
            catch {
                Write-Host "ROLLBACK ERROR: $($_.Exception.Message)" -ForegroundColor Red
                Write-Host "Manual backup location: $BackupRoot" -ForegroundColor Yellow
            }
        }

        throw $deploymentFailure
    }
    finally { Exit-Smv1DeploymentMaintenance }
}
finally {
    if (Test-Path -LiteralPath $TempWorktree) {
        try {
            Invoke-Native -FilePath 'git.exe' `
                -NativeArgs @('worktree','remove','--force',$TempWorktree) `
                -WorkingDirectory $RepoRoot -AllowFailure | Out-Null
        }
        catch {}
    }
}
 -or
        $old.inventory_digest -cne $live.inventory_digest) { return $false }
    foreach($key in @('listener_pid','launcher_pid','supervisor_pid')) {
        if (($old.$key -isnot [int] -and $old.$key -isnot [long]) -or
            ($live.$key -isnot [int] -and $live.$key -isnot [long]) -or
            $old.$key -le 0 -or $old.$key -ne $live.$key) { return $false }
    }
    return $true
}

function Stop-LocalService {
    param([hashtable]$Config)

    $port = [int]$Config.Port
    Write-Host "Stopping $($Config.DisplayName) on port $port..." -ForegroundColor Yellow

    if ($Service -eq 'pipeline-runner' -and $script:RunnerSupervisorEnabled) {
        if (-not $script:RunnerSupervisorLease) { throw 'Runner supervisor deployment lease missing' }
        $script:RunnerLaunchUncertain=$true
        $state=Invoke-RunnerSupervisorControl -Operation status
        if ($state.state -eq 'running') {
            $state=Invoke-RunnerSupervisorControl -Operation stop -Token $script:RunnerSupervisorLease
        }
        if ($state.state -ne 'stopped' -or $state.deployment_fenced -ne $true) {
            throw 'Runner supervisor stop not proven; runtime unchanged'
        }
        $script:RunnerLaunchUncertain=$false
        Write-Host 'Runner supervisor authenticated drain and owned stop verified.'
        return
    }
    $listeners = @()
    try {
        $listeners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop)
    } catch {
        if ($_.Exception.Message -notmatch 'No matching') { throw }
    }
    if ($Service -eq 'remotion-renderer') {
        if ($RemotionOwnerAssistedStop -and -not $script:RemotionOwnerStopConsumed) {
            Wait-RemotionOwnerAssistedStop -Config $Config
            return
        }
        $proc = Get-VerifiedRemotionListener -Config $Config
        if (-not $proc) { return }
        $listenerPid = [int]$proc.ProcessId
        $now = Get-VerifiedRemotionListener -Config $Config
        if (-not $now -or $now.ProcessId -ne $listenerPid -or $now.CreationDate -ne $proc.CreationDate -or
            $now.ExecutablePath -ne $proc.ExecutablePath -or $now.CommandLine -ne $proc.CommandLine) {
            throw 'remotion listener identity changed; stop deferred'
        }
        # Only the proven listener, not its parent shell or arbitrary Node tree.
        $terminated = Start-Process -FilePath 'taskkill.exe' -ArgumentList @('/PID',"$listenerPid",'/F') -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop
        Write-Host ("REMOTION2846_STOP_RESULT=pid:{0},session:{1},exit:{2}" -f $listenerPid,$proc.SessionId,$terminated.ExitCode)
        if ($terminated.ExitCode -ne 0) { throw 'remotion exact listener termination failed; stop deferred' }
        $deadline = (Get-Date).AddSeconds(20)
        do {
            $remaining = @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $_.LocalPort -eq 3333 })
            if ($remaining.Count -eq 0) { return }
            if (@($remaining | Where-Object { $_.OwningProcess -ne $listenerPid }).Count -ne 0) {
                throw 'remotion listener replaced during stop; deployment deferred'
            }
            Start-Sleep -Milliseconds 500
        } while ((Get-Date) -lt $deadline)
        throw "Port $port is still listening after stop attempt."
    }
    if ($Service -eq 'pipeline-runner') {
        # Windows venv launchers can spawn a separate Python listener, and a
        # hidden watchdog can own the port as pythonw.exe. Resolve and recheck
        # exact identity; do not kill by port alone.
        $owners = @($listeners | Select-Object -ExpandProperty OwningProcess -Unique)
        if ($owners.Count -eq 0) { return }
        if ($owners.Count -ne 1) { throw 'multiple runner listener owners; stop deferred' }
        $listenerPid = [int]$owners[0]
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$listenerPid" -ErrorAction Stop
        $runtime = Join-Path $PipelineRoot $Config.RuntimePath
        $expectedLauncher = Join-Path $runtime '.venv\Scripts\python.exe'
        $expectedLauncherW = Join-Path $runtime '.venv\Scripts\pythonw.exe'
        $expectedApp = Join-Path $runtime 'app.py'
        $appArg = '(^|[\\/\s"])app\.py([\s"]|$)'
        $command = [string]$proc.CommandLine
        $namesApp = $command -match $appArg
        $procIsPython = $proc.Name -eq 'python.exe' -or $proc.Name -eq 'pythonw.exe'
        # CIM ExecutablePath and CommandLine are often blank for this listener.
        # The process image path is the proof that it is the service venv launcher.
        function Resolve-RunnerImagePath([int]$processId, $cimRow) {
            $image = ''
            try {
                $live = Get-Process -Id $processId -ErrorAction Stop
                $image = [string]$live.Path
            } catch {}
            if ([string]::IsNullOrWhiteSpace($image) -and $cimRow) { $image = [string]$cimRow.ExecutablePath }
            if ($image.StartsWith('\\?\')) { $image = $image.Substring(4) }
            return $image
        }
        function Test-RunnerImageTail([string]$path) {
            if ([string]::IsNullOrWhiteSpace($path)) { return 'empty' }
            $parts = $path.TrimEnd('\') -split '\\'
            if ($parts.Count -ge 2) { return ($parts[-2] + '\' + $parts[-1]) }
            return $parts[-1]
        }
        $parent = $null
        if ($proc) {
            $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($proc.ParentProcessId)" -ErrorAction SilentlyContinue
        }
        $procImage = Resolve-RunnerImagePath $listenerPid $proc
        $parentImage = ''
        if ($parent) { $parentImage = Resolve-RunnerImagePath ([int]$parent.ProcessId) $parent }
        $procIsLauncher = $procImage -eq $expectedLauncher -or $procImage -eq $expectedLauncherW
        $parentIsPython = $parent -and ($parent.Name -eq 'python.exe' -or $parent.Name -eq 'pythonw.exe')
        $parentIsLauncher = $parentImage -eq $expectedLauncher -or $parentImage -eq $expectedLauncherW
        $listenerSession = -1
        if ($null -ne $proc -and $null -ne $proc.SessionId) { $listenerSession = [int]$proc.SessionId }
        $parentSession = -1
        if ($null -ne $parent -and $null -ne $parent.SessionId) { $parentSession = [int]$parent.SessionId }
        Write-Host ("runner_listener_identity name={0} app_py={1} cmd_empty={2} image_tail={3} image_launcher={4} parent_name={5} parent_image_tail={6} parent_launcher={7} session={8} parent_session={9}" -f [string]$proc.Name, [int][bool]$namesApp, [int][string]::IsNullOrWhiteSpace($command), (Test-RunnerImageTail $procImage), [int][bool]$procIsLauncher, [string]$parent.Name, (Test-RunnerImageTail $parentImage), [int][bool]$parentIsLauncher, $listenerSession, $parentSession)
        $ownerReadable = 0
        $sameUser = 0
        $callerElevated = 0
        try {
            $callerElevated = [int]([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
            $owner = Invoke-CimMethod -InputObject $proc -MethodName GetOwner -ErrorAction Stop
            if ($owner.ReturnValue -eq 0) {
                $ownerReadable = 1
                $ownerName = [string]$owner.Domain + '\' + [string]$owner.User
                $sameUser = [int]$ownerName.Equals([Security.Principal.WindowsIdentity]::GetCurrent().Name, [StringComparison]::OrdinalIgnoreCase)
            }
        } catch {}
        Write-Host ("runner_listener_owner readable={0} same_user={1} caller_elevated={2}" -f $ownerReadable, $sameUser, $callerElevated)
        # Drain proves workload quiescence, NOT process executable identity.
        # Never elevate a PID-only task or a script from a writable temp folder.
        if (-not $proc -or -not $procIsPython -or -not ($namesApp -or $procIsLauncher -or $parentIsLauncher)) {
            throw 'runner listener process identity unverified; stop deferred; use approved owner-local migration'
        }
        $parentOwned = $parentIsPython -and $parentIsLauncher -and $parent.CreationDate -le $proc.CreationDate
        $childOwned = $procIsLauncher -or $command.IndexOf($expectedApp,[System.StringComparison]::OrdinalIgnoreCase) -ge 0
        if (-not ($childOwned -or $parentOwned)) { throw 'runner runtime identity unverified; stop deferred' }
        $killPid = $listenerPid
        if ($parentOwned) { $killPid = [int]$parent.ProcessId }
        $ownerNow = Get-CimInstance Win32_Process -Filter "ProcessId=$listenerPid" -ErrorAction Stop
        if (-not $ownerNow -or $ownerNow.CreationDate -ne $proc.CreationDate) {
            throw 'runner listener identity changed; stop deferred'
        }
        $ownersNow = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess -Unique)
        if ($ownersNow.Count -ne 1 -or $ownersNow[0] -ne $listenerPid) { throw 'runner port ownership changed; stop deferred' }
        if ($parentOwned) {
            $parentNow = Get-CimInstance Win32_Process -Filter "ProcessId=$killPid" -ErrorAction Stop
            $parentImageNow = Resolve-RunnerImagePath $killPid $parentNow
            $parentStillLauncher = $parentImageNow -eq $expectedLauncher -or $parentImageNow -eq $expectedLauncherW
            if (-not $parentNow -or $parentNow.CreationDate -ne $parent.CreationDate -or -not $parentStillLauncher) {
                throw 'runner launcher identity changed; stop deferred'
            }
        }
        # Hold the proven process handle rather than queueing a PID-only kill.
        # The launcher exits when its listener exits; never terminate an arbitrary tree.
        $target = Get-Process -Id $listenerPid -ErrorAction Stop
        try {
            $null = $target.Handle
            $current = Get-CimInstance Win32_Process -Filter "ProcessId=$listenerPid" -ErrorAction Stop
            $currentOwners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess -Unique)
            if (-not $current -or $current.CreationDate -ne $proc.CreationDate -or
                $current.ParentProcessId -ne $proc.ParentProcessId -or $currentOwners.Count -ne 1 -or $currentOwners[0] -ne $listenerPid) {
                throw 'runner listener identity changed; stop deferred'
            }
            if ($parentOwned) {
                $parentNow = Get-CimInstance Win32_Process -Filter "ProcessId=$killPid" -ErrorAction Stop
                $parentImageNow = Resolve-RunnerImagePath $killPid $parentNow
                if (-not $parentNow -or $parentNow.CreationDate -ne $parent.CreationDate -or
                    ($parentImageNow -ne $expectedLauncher -and $parentImageNow -ne $expectedLauncherW)) {
                    throw 'runner launcher identity changed; stop deferred'
                }
            } else {
                $imageNow = Resolve-RunnerImagePath $listenerPid $current
                if ($imageNow -ne $expectedLauncher -and $imageNow -ne $expectedLauncherW -and
                    ([string]$current.CommandLine).IndexOf($expectedApp,[System.StringComparison]::OrdinalIgnoreCase) -lt 0) {
                    throw 'runner runtime identity unverified; stop deferred'
                }
            }
            $target.Kill()
            if (-not $target.WaitForExit(15000)) { throw 'runner exact process termination failed; stop deferred' }
        } catch { throw "runner exact process termination failed; stop deferred: $($_.Exception.Message)" }
        finally { $target.Dispose() }
        Write-Host ("runner_stop_listener_pid={0} verified_handle_stop=1" -f $listenerPid)
        $listeners = @()
    }
    foreach ($listener in $listeners) {
        $listenerPid = [int]$listener.OwningProcess
        if (-not $listenerPid) { continue }
        $killPid = $listenerPid
        try {
            $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$listenerPid" -ErrorAction Stop
            $parentPid = [int]$proc.ParentProcessId
            if ($parentPid -gt 0) {
                $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$parentPid" -ErrorAction SilentlyContinue
                if ($parent) {
                    $parentName = ([string]$parent.Name).ToLowerInvariant()
                    $parentCmd = [string]$parent.CommandLine
                    if (($parentName -in @('powershell.exe','pwsh.exe','cmd.exe')) -and
                        (
                            $parentCmd.IndexOf('_startup_helpers',[System.StringComparison]::OrdinalIgnoreCase) -ge 0 -or
                            $parentCmd.IndexOf([string]$Config.StartFile,[System.StringComparison]::OrdinalIgnoreCase) -ge 0
                        )) {
                        $killPid = $parentPid
                    }
                }
            }
        }
        catch {}

        if (Get-Process -Id $killPid -ErrorAction SilentlyContinue) {
            try {
                $p = Start-Process -FilePath 'taskkill.exe' `
                    -ArgumentList @('/PID',"$killPid",'/T','/F') `
                    -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop
            }
            catch {}
        }
    }

    $deadline = (Get-Date).AddSeconds(20)
    do {
        $remaining = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
        if ($remaining.Count -eq 0) { return }
        Start-Sleep -Milliseconds 500
    } while ((Get-Date) -lt $deadline)

    throw "Port $port is still listening after stop attempt."
}

# Explicit, process-scoped trial settings. Independent restarts keep safe defaults.
function Get-AdaptiveTwoLaunchEnv([bool]$activate,[ValidateSet(2,3)][int]$target=2){
    if($activate){return @{REMOTION_MAX_CONCURRENT=[string]$target;REMOTION_RESOURCE_CAPACITY_TRIAL='1'}}
    if($target -eq 3){return @{REMOTION_MAX_CONCURRENT='2';REMOTION_RESOURCE_CAPACITY_TRIAL='1'}}
    return @{REMOTION_MAX_CONCURRENT='1';REMOTION_RESOURCE_CAPACITY_TRIAL='0'}
}
# A native synchronous call from ISE may wait on inherited host pipes long
# after the hidden launcher printed health ok. Wait on the wrapper process
# handle only, redirect its streams to files, and never kill its process tree.
$script:RunnerLaunchUncertain=$false
function Invoke-BoundedRunnerLauncher {
    param([string]$Launcher,[string]$LogDirectory,[int]$TimeoutMilliseconds=120000)
    New-Item -ItemType Directory -Force -Path $LogDirectory | Out-Null
    $prefix=Join-Path $LogDirectory ('runner-launch-wrapper-'+[guid]::NewGuid().ToString('N'))
    $args=@('-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',('"' + $Launcher + '"'),'-Service','pipeline-runner')
    $wrapper=Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList $args -WindowStyle Hidden -RedirectStandardOutput ($prefix+'.out.log') -RedirectStandardError ($prefix+'.err.log') -PassThru
    $script:RunnerLaunchUncertain=$true
    try {
        # Retain the native process handle before waiting. Windows PowerShell
        # Start-Process -PassThru can otherwise expose a null ExitCode after
        # a fast child exits (verified in the isolated launcher fixture).
        $null=$wrapper.Handle
        if(-not $wrapper.WaitForExit($TimeoutMilliseconds)){
            # Process.Kill targets this exact wrapper handle only. Do not use
            # taskkill /T, Stop-LocalService, or attempt rollback on uncertainty.
            try { if(-not $wrapper.HasExited){$wrapper.Kill()} } catch {}
            throw "Runner launcher exceeded bounded wait; runtime may be healthy. No restart or rollback; reconcile receipt. Wrapper logs: $prefix"
        }
        $exitCode=$wrapper.ExitCode
        if($exitCode -ne 0){
            # An exited wrapper can still have launched a live service.
            throw "Runner launcher exited $exitCode; runtime state uncertain. Wrapper logs: $prefix"
        }
        $script:RunnerLaunchUncertain=$false
        Write-Host "PASS Runner launcher returned; checking local/public health. Wrapper logs: $prefix"
    } finally { $wrapper.Dispose() }
}

function Start-LocalService {
    param(
        [string]$ServiceName,
        [hashtable]$Config,
        [string]$RuntimeRoot
    )

    $hidden = Join-Path $RepoRoot 'deploy\local-services\Start-ChicagoShiningHidden.ps1'
    if (-not (Test-Path -LiteralPath $hidden)) {
        throw "Missing hidden launcher: $hidden"
    }
    Write-Host "Starting $($Config.DisplayName) hidden (no extra console window)." -ForegroundColor Yellow
    if($ServiceName -eq 'pipeline-runner'){
        if ($script:RunnerSupervisorEnabled) {
            if (-not $script:RunnerSupervisorLease -or $script:RunnerSupervisorTarget -cnotmatch '^[a-f0-9]{40}$') {
                throw 'Runner supervisor target or lease missing'
            }
            $script:RunnerLaunchUncertain=$true
            $state=Invoke-RunnerSupervisorControl -Operation start -Token $script:RunnerSupervisorLease -Source $script:RunnerSupervisorTarget
            if ($state.state -ne 'running' -or $state.source -cne $script:RunnerSupervisorTarget -or $state.deployment_fenced -ne $true) {
                throw 'Runner supervisor exact owned launch not verified'
            }
            $script:RunnerLaunchUncertain=$false
        } elseif ($script:RunnerLimitedControl) {
            $script:RunnerLaunchUncertain=$true
            & $script:RunnerLimitedControl -Mode Start
            $script:RunnerLaunchUncertain=$false
        } else {
            Invoke-BoundedRunnerLauncher -Launcher $hidden -LogDirectory $LogBase
        }
        return
    }
    if($RemotionAdaptiveTwoTrial -and $ServiceName -eq 'remotion-renderer'){
        $trialEnv=Get-AdaptiveTwoLaunchEnv $script:RemotionAdaptiveTwoLaunch $adaptiveNextCap
        $savedTrialEnv=@{}
        try{
            foreach($key in $trialEnv.Keys){
                $savedTrialEnv[$key]=[Environment]::GetEnvironmentVariable($key,'Process')
                [Environment]::SetEnvironmentVariable($key,$trialEnv[$key],'Process')
            }
            & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $hidden -Service $ServiceName
        }finally{
            foreach($key in $savedTrialEnv.Keys){[Environment]::SetEnvironmentVariable($key,$savedTrialEnv[$key],'Process')}
        }
    }else{
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $hidden -Service $ServiceName
    }
    if ($LASTEXITCODE -ne 0) {
        throw "Hidden start failed for $($Config.DisplayName), exit code $LASTEXITCODE."
    }
}

function Install-Dependencies {
    param(
        [hashtable]$Config,
        [string]$RuntimeRoot,
        [switch]$ForceInstall
    )

    if ($Config.DependencyKind -eq 'none') { return }

    if ($Config.DependencyKind -eq 'python') {
        $requirements = Join-Path $RuntimeRoot 'requirements.txt'
        if (-not (Test-Path -LiteralPath $requirements -PathType Leaf)) { return }

        $python = Join-Path $RuntimeRoot '.venv\Scripts\python.exe'
        if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
            Write-Host 'Creating Python virtual environment...' -ForegroundColor Yellow
            Invoke-Native -FilePath 'python.exe' -NativeArgs @('-m','venv','.venv') -WorkingDirectory $RuntimeRoot | Out-Null
            $ForceInstall = $true
        }

        if ($ForceInstall) {
            Write-Host 'Installing Python requirements...' -ForegroundColor Yellow
            Invoke-Native -FilePath $python -NativeArgs @(
                '-m','pip','install','--disable-pip-version-check','-r','requirements.txt'
            ) -WorkingDirectory $RuntimeRoot | Out-Null
        }
        return
    }

    if ($Config.DependencyKind -eq 'node') {
        $packageJson = Join-Path $RuntimeRoot 'package.json'
        if (-not (Test-Path -LiteralPath $packageJson -PathType Leaf)) { return }

        $package = Get-Content -LiteralPath $packageJson -Raw | ConvertFrom-Json
        $dependencyCount = 0
        if ($package.dependencies) { $dependencyCount += @($package.dependencies.PSObject.Properties).Count }
        if ($package.devDependencies) { $dependencyCount += @($package.devDependencies.PSObject.Properties).Count }

        if ($dependencyCount -eq 0) { return }

        $nodeModules = Join-Path $RuntimeRoot 'node_modules'
        if (-not (Test-Path -LiteralPath $nodeModules -PathType Container)) {
            $ForceInstall = $true
        }

        if ($ForceInstall) {
            Write-Host 'Installing Node dependencies from approved package metadata...' -ForegroundColor Yellow
            if (Test-Path -LiteralPath (Join-Path $RuntimeRoot 'package-lock.json') -PathType Leaf) {
                Invoke-Native -FilePath 'npm.cmd' -NativeArgs @('ci','--no-audit','--no-fund') -WorkingDirectory $RuntimeRoot | Out-Null
            }
            else {
                Invoke-Native -FilePath 'npm.cmd' -NativeArgs @('install','--no-audit','--no-fund') -WorkingDirectory $RuntimeRoot | Out-Null
            }
        }
        return
    }

    throw "Unknown DependencyKind: $($Config.DependencyKind)"
}

function New-SourceBackup {
    param(
        [string]$RuntimeRoot,
        [hashtable]$Config,
        [string]$BackupRoot
    )

    $filesRoot = Join-Path $BackupRoot 'files'
    New-Item -ItemType Directory -Force -Path $filesRoot | Out-Null

    $backed = New-Object System.Collections.Generic.List[string]
    foreach ($item in @(Get-SafeLiveFiles -Root $RuntimeRoot -RuntimeDirs $Config.RuntimeDirs)) {
        $dst = Join-Path $filesRoot $item.Relative
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
        Copy-Item -LiteralPath $item.File.FullName -Destination $dst -Force
        $backed.Add($item.Relative)
    }

    $deploymentManifest = Join-Path $RuntimeRoot '.smv2-deployment.json'
    if (Test-Path -LiteralPath $deploymentManifest -PathType Leaf) {
        Copy-Item -LiteralPath $deploymentManifest -Destination (Join-Path $BackupRoot 'prior-deployment.json') -Force
    }

    return $backed.ToArray()
}

function Restore-SourceBackup {
    param(
        [string]$RuntimeRoot,
        [hashtable]$Config,
        [string]$BackupRoot
    )

    Write-Host 'Restoring pre-deployment source backup...' -ForegroundColor Yellow

    foreach ($item in @(Get-SafeLiveFiles -Root $RuntimeRoot -RuntimeDirs $Config.RuntimeDirs)) {
        Remove-Item -LiteralPath $item.File.FullName -Force -ErrorAction SilentlyContinue
    }

    $filesRoot = Join-Path $BackupRoot 'files'
    if (Test-Path -LiteralPath $filesRoot -PathType Container) {
        foreach ($file in @(Get-ChildItem -LiteralPath $filesRoot -Recurse -File -Force)) {
            $relative = $file.FullName.Substring($filesRoot.Length).TrimStart('\')
            $dst = Join-Path $RuntimeRoot $relative
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
            Copy-Item -LiteralPath $file.FullName -Destination $dst -Force
        }
    }

    $liveManifest = Join-Path $RuntimeRoot '.smv2-deployment.json'
    $priorManifest = Join-Path $BackupRoot 'prior-deployment.json'
    if (Test-Path -LiteralPath $priorManifest -PathType Leaf) {
        Copy-Item -LiteralPath $priorManifest -Destination $liveManifest -Force
    }
    else {
        Remove-Item -LiteralPath $liveManifest -Force -ErrorAction SilentlyContinue
    }
}

function Write-DeploymentHistory {
    param([hashtable]$Record)

    New-Item -ItemType Directory -Force -Path $LogBase | Out-Null
    $history = Join-Path $LogBase 'deployment-history.jsonl'
    $line = ($Record | ConvertTo-Json -Depth 10 -Compress)
    Add-Content -LiteralPath $history -Value $line -Encoding UTF8
}

function Get-LatestBackup([string]$ServiceName) {
    $serviceBackupRoot = Join-Path $BackupBase $ServiceName
    if (-not (Test-Path -LiteralPath $serviceBackupRoot -PathType Container)) { return $null }

    $dirs = @(Get-ChildItem -LiteralPath $serviceBackupRoot -Directory | Sort-Object Name -Descending)
    foreach ($dir in $dirs) {
        if (Test-Path -LiteralPath (Join-Path $dir.FullName 'backup-manifest.json') -PathType Leaf) {
            return $dir.FullName
        }
    }
    return $null
}

if ([string]::IsNullOrWhiteSpace($Service)) {
    $Service = Select-Service
}

$Config = $ServiceMap[$Service]
if (-not $Config) { throw "Unknown service: $Service" }

$RuntimeRoot = Join-Path $PipelineRoot ([string]$Config.RuntimePath)
$RepoServicePath = [string]$Config.RepoPath
$SourceManifestPath = Join-Path $RuntimeRoot '.smv2-deployment.json'

# Provisioned owner-local task is a fixed, least-privilege start path. No
# implicit fallback to elevated child launch after owner migration.
$script:RunnerLimitedControl=$null
$script:RunnerSupervisorEnabled=$false
$script:RunnerSupervisorLease=$null
$script:RunnerSupervisorTarget=$null
function Complete-RunnerSupervisorDeployment {
    if (-not $script:RunnerSupervisorEnabled) { return }
    $script:RunnerLaunchUncertain=$true
    $state=Invoke-RunnerSupervisorControl -Operation finish -Token $script:RunnerSupervisorLease
    if ($state.state -ne 'running' -or $state.source -cne $script:RunnerSupervisorTarget -or $state.deployment_fenced -ne $false) {
        throw 'Runner supervisor final receipt or fence release unverified'
    }
    $script:RunnerSupervisorLease=$null
    $script:RunnerLaunchUncertain=$false
    Write-Host 'RUNNER3396_SUPERVISOR_DEPLOYMENT=PASS'
}
if ($Service -eq 'pipeline-runner' -and -not $PlanOnly) {
    . (Join-Path $PSScriptRoot 'Runner-SupervisorControl.ps1')
    if (Test-RunnerSupervisorActivated) {
        $null=Assert-RunnerSupervisorTask -RequireRunning
        $supervisorState=Invoke-RunnerSupervisorControl -Operation status
        $priorReceipt=Get-Content -LiteralPath $SourceManifestPath -Raw|ConvertFrom-Json
        if ($supervisorState.state -ne 'running' -or $supervisorState.deployment_fenced -ne $false -or
            $supervisorState.source -cne $priorReceipt.deployed_commit) {
            throw 'Runner supervisor or prior receipt not reconciled; no legacy fallback'
        }
        $script:RunnerSupervisorEnabled=$true
    } else {
    $task = Get-ScheduledTask -TaskName 'SM-Pipeline Runner Limited Start' -TaskPath '\' -ErrorAction SilentlyContinue
    $isElevated=([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    if ($task) {
        $script:RunnerLimitedControl=Join-Path $PSScriptRoot 'Runner-LimitedControl.ps1'
        if (-not (Test-Path -LiteralPath $script:RunnerLimitedControl -PathType Leaf)) { throw 'runner limited control helper missing; deployment deferred' }
        & $script:RunnerLimitedControl -Mode Check
    } elseif ($isElevated) {
        throw 'Runner limited start task must be provisioned before elevated deployment; no changes made'
    }
    }
}


Write-Host ''
Write-Host 'SM Pipeline V2 - Controlled Local Service Deployment' -ForegroundColor Cyan
Write-Host "Framework:    $FrameworkVersion" -ForegroundColor DarkGray
Write-Host "Service:      $($Config.DisplayName)"
Write-Host "Runtime:      $RuntimeRoot"
Write-Host "Git checkout: $RepoRoot"
Write-Host ''

$FirstInstall = -not (Test-Path -LiteralPath $RuntimeRoot -PathType Container)
if ($FirstInstall) {
    Write-Host "First install: creating live runtime folder $RuntimeRoot" -ForegroundColor Yellow
    New-Item -ItemType Directory -Force -Path $RuntimeRoot | Out-Null
}
if (-not (Test-Path -LiteralPath (Join-Path $RepoRoot '.git') -PathType Container)) {
    throw "Git checkout not found: $RepoRoot"
}
if (-not (Get-Command git.exe -ErrorAction SilentlyContinue)) {
    throw 'git.exe was not found in PATH.'
}

if ($RollbackLatest) {
    Write-Step 'ROLLBACK - locate latest deployment backup'
    $latest = Get-LatestBackup -ServiceName $Service
    if (-not $latest) { throw "No deployment backup exists for $Service." }

    $backupManifestPath = Join-Path $latest 'backup-manifest.json'
    $backupManifest = Get-Content -LiteralPath $backupManifestPath -Raw | ConvertFrom-Json

    Write-Host "Backup: $latest"
    Write-Host "Created: $($backupManifest.created_at_utc)"
    Write-Host "Before commit: $($backupManifest.prior_deployed_commit)"

    if (-not $Yes) {
        $answer = Read-Host 'Type ROLLBACK to restore this backup'
        if ($answer -ne 'ROLLBACK') { throw 'Rollback cancelled.' }
    }

    try {
        if ($script:RunnerSupervisorEnabled) { $script:RunnerSupervisorTarget=[string]$backupManifest.prior_deployed_commit }
        if ($Service -eq 'pipeline-runner') { Enter-Smv1DeploymentMaintenance $RuntimeRoot }
        if ($Service -eq 'remotion-renderer') { Assert-RemotionDeploymentDrain }
        Stop-LocalService -Config $Config
        Restore-SourceBackup -RuntimeRoot $RuntimeRoot -Config $Config -BackupRoot $latest
        Install-Dependencies -Config $Config -RuntimeRoot $RuntimeRoot -ForceInstall
        Start-LocalService -ServiceName $Service -Config $Config -RuntimeRoot $RuntimeRoot
        Wait-ServiceHealth -Config $Config -Seconds 90
        Complete-RunnerSupervisorDeployment
    } finally {
        Exit-Smv1DeploymentMaintenance
    }

    $record = @{
        action = 'manual_rollback'
        service = $Service
        completed_at_utc = (Get-Date).ToUniversalTime().ToString('o')
        backup = $latest
        result = 'PASS'
    }
    Write-DeploymentHistory -Record $record

    Write-Host ''
    Write-Host 'PASS - rollback completed and verified.' -ForegroundColor Green
    exit 0
}

Write-Step '1/8  Validate and synchronize Git source authority'

Push-Location $RepoRoot
try {
    $origin = (& git remote get-url origin 2>$null | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or $origin -notmatch '(?i)github\.com[/:]jtl6713/SM-Pipeline-V2(?:\.git)?$') {
        throw "Unexpected Git origin: $origin"
    }

    $dirty = @(& git status --porcelain)
    if ($dirty.Count -gt 0) {
        Write-Host 'Checkout has local files that are not on GitHub. Leaving them in place.' -ForegroundColor Yellow
        Write-Host ($dirty -join "`n") -ForegroundColor DarkYellow
        Write-Host 'Deploy still uses an isolated worktree of origin/main, not those files.' -ForegroundColor Yellow
    }

    Invoke-Native -FilePath 'git.exe' -NativeArgs @('fetch','origin') -WorkingDirectory $RepoRoot | Out-Null

    if ([string]::IsNullOrWhiteSpace($Commit)) {
        $ResolvedCommit = (& git rev-parse 'origin/main' | Out-String).Trim()
    }
    else {
        $ResolvedCommit = (& git rev-parse "$Commit^{commit}" 2>$null | Out-String).Trim()
        if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($ResolvedCommit)) {
            throw "Commit/ref could not be resolved: $Commit"
        }

        $ancestorCode = Invoke-Native -FilePath 'git.exe' `
            -NativeArgs @('merge-base','--is-ancestor',$ResolvedCommit,'origin/main') `
            -WorkingDirectory $RepoRoot -AllowFailure

        if ($ancestorCode -ne 0) {
            throw "Refusing to deploy $ResolvedCommit because it is not an ancestor of approved origin/main."
        }
    }
}
finally {
    Pop-Location
}

$ShortCommit = $ResolvedCommit.Substring(0,12)
Write-Host "Approved commit: $ResolvedCommit" -ForegroundColor Green

$TempWorktree = Join-Path $env:TEMP ("SMV2_Deploy_" + $Service + "_" + $ShortCommit + "_" + [guid]::NewGuid().ToString('N').Substring(0,8))
$SourceRoot = Join-Path $TempWorktree $RepoServicePath

try {
    Write-Step '2/8  Materialize exact approved commit in isolated Git worktree'
    Invoke-Native -FilePath 'git.exe' `
        -NativeArgs @('worktree','add','--detach',$TempWorktree,$ResolvedCommit) `
        -WorkingDirectory $RepoRoot | Out-Null

    if (-not (Test-Path -LiteralPath $SourceRoot -PathType Container)) {
        throw "Service source path does not exist at commit $ResolvedCommit`: $RepoServicePath"
    }
    if (-not (Test-Path -LiteralPath (Join-Path $SourceRoot ([string]$Config.StartFile)) -PathType Leaf)) {
        throw "Required service startup file is missing at approved commit: $($Config.StartFile)"
    }

    # Package the exact qualification implementation from this isolated approved
    # commit, rather than downloading scripts at watchdog execution time.
    if ($Service -eq 'pipeline-runner') {
        $QualificationDir = Join-Path $SourceRoot 'qualification_runtime'
        New-Item -ItemType Directory -Force -Path $QualificationDir | Out-Null
        $QualificationHashes = @{}
        foreach ($Name in @('issue3159-predue-evidence.py','issue3096-historical-qualify.py')) {
            $InputFile = Join-Path (Join-Path $TempWorktree 'repair\scripts') $Name
            if (-not (Test-Path -LiteralPath $InputFile -PathType Leaf)) { throw "Missing qualification source: $Name" }
            $OutputFile = Join-Path $QualificationDir $Name
            Copy-Item -LiteralPath $InputFile -Destination $OutputFile -Force
            $QualificationHashes[$Name] = (Get-FileHash -LiteralPath $OutputFile -Algorithm SHA256).Hash.ToLowerInvariant()
        }
        $HeartbeatMarker = Join-Path $TempWorktree 'deploy\3159-predue-durable-heartbeat-enabled.txt'
        $QualificationMarker = Join-Path $TempWorktree 'deploy\3159-predue-qualification-enabled.txt'
        $QualificationEnabled = (Test-Path -LiteralPath $HeartbeatMarker -PathType Leaf) -and (Test-Path -LiteralPath $QualificationMarker -PathType Leaf)
        if ($QualificationEnabled) {
            $QualificationEnabled = ((Get-Content -LiteralPath $HeartbeatMarker -Raw).Trim() -eq '3159-durable-heartbeat-v1') -and ((Get-Content -LiteralPath $QualificationMarker -Raw).Trim() -eq '3159-predue-correction-v1')
        }
        # Separate reviewed opt-in: ordinary heartbeat/qualification releases never
        # implicitly enable the independent Windows consumer.
        $CatchupMarker = Join-Path $TempWorktree 'deploy\3159-local-qualification-catchup-enabled.txt'
        $CatchupEnabled = $false
        if ($QualificationEnabled -and (Test-Path -LiteralPath $CatchupMarker -PathType Leaf)) {
            $CatchupEnabled = ((Get-Content -LiteralPath $CatchupMarker -Raw).Trim() -ceq '3159-local-catchup-v1')
        }
        @{schema_version=1;source_commit=$ResolvedCommit;qualification_enabled=[bool]$QualificationEnabled;local_catchup_enabled=[bool]$CatchupEnabled;sha256=$QualificationHashes} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $QualificationDir 'source-manifest.json') -Encoding UTF8
    }

    $SourceFiles = @(Get-DeployableSourceFiles -Root $SourceRoot -RuntimeDirs $Config.RuntimeDirs)
    if ($SourceFiles.Count -eq 0) { throw 'No deployable source files found.' }

    $PriorManifest = $null
    $PriorManaged = @()
    $PriorCommit = ''
    if (Test-Path -LiteralPath $SourceManifestPath -PathType Leaf) {
        try {
            $PriorManifest = Get-Content -LiteralPath $SourceManifestPath -Raw | ConvertFrom-Json
            $PriorManaged = @($PriorManifest.managed_files)
            $PriorCommit = [string]$PriorManifest.deployed_commit
        }
        catch {
            throw "Existing deployment manifest is invalid: $SourceManifestPath"
        }
    }

    $NewManaged = @($SourceFiles | ForEach-Object { $_.Relative } | Sort-Object -Unique)

    $Changed = New-Object System.Collections.Generic.List[string]
    $Added = New-Object System.Collections.Generic.List[string]
    foreach ($sourceItem in $SourceFiles) {
        $live = Join-Path $RuntimeRoot $sourceItem.Relative
        if (-not (Test-Path -LiteralPath $live -PathType Leaf)) {
            $Added.Add($sourceItem.Relative)
            continue
        }
        $sourceHash = (Get-FileHash -LiteralPath $sourceItem.File.FullName -Algorithm SHA256).Hash
        $liveHash = (Get-FileHash -LiteralPath $live -Algorithm SHA256).Hash
        if ($sourceHash -ne $liveHash) { $Changed.Add($sourceItem.Relative) }
    }

    $Removed = @($PriorManaged | Where-Object { $NewManaged -notcontains $_ } | Sort-Object -Unique)

    Write-Step '3/8  Deployment plan'
    Write-Host "Service:       $($Config.DisplayName)"
    Write-Host "Target commit: $ResolvedCommit"
    Write-Host "Previously recorded commit: $(if ($PriorCommit) {$PriorCommit} else {'<none - first managed deploy>'})"
    Write-Host "Files: $($Added.Count) added, $($Changed.Count) changed, $($Removed.Count) removed"
    if ($Added.Count -gt 0) {
        Write-Host 'Added:' -ForegroundColor DarkGray
        $Added | ForEach-Object { Write-Host "  + $_" -ForegroundColor DarkGray }
    }
    if ($Changed.Count -gt 0) {
        Write-Host 'Changed:' -ForegroundColor DarkGray
        $Changed | ForEach-Object { Write-Host "  ~ $_" -ForegroundColor DarkGray }
    }
    if ($Removed.Count -gt 0) {
        Write-Host 'Removed:' -ForegroundColor DarkGray
        $Removed | ForEach-Object { Write-Host "  - $_" -ForegroundColor DarkGray }
    }

    $localBefore = Test-HttpHealth -Url ("http://127.0.0.1:$($Config.Port)/health") -ReturnBoolean
    $publicBefore = Test-HttpHealth -Url ($Config.PublicUrl.TrimEnd('/') + '/health') -ReturnBoolean
    $requirePublicBaseline = $true
    if ($Config.ContainsKey('PublicHealthRequired') -and -not [bool]$Config.PublicHealthRequired) {
        $requirePublicBaseline = $false
    }
    if ($FirstInstall -or -not $PriorCommit) {
        Write-Host 'First managed deploy: skipping baseline health (service is not live yet).' -ForegroundColor Yellow
    }
    elseif (-not $localBefore) {
        # Already down (e.g. prior deploy timed out mid-restart and left public 502).
        # Refusing forever parks the service; continue as an explicit recovery deploy.
        Write-Host 'WARN baseline local health is down; continuing as recovery deploy.' -ForegroundColor Yellow
        if ($requirePublicBaseline -and -not $publicBefore) {
            Write-Host 'WARN baseline public health is also down.' -ForegroundColor Yellow
        }
    }
    elseif ($requirePublicBaseline -and -not $publicBefore) {
        Write-Host 'WARN baseline public health is down while local is up; continuing deploy.' -ForegroundColor Yellow
    }
    else {
        Write-Host 'PASS baseline local/public health.' -ForegroundColor Green
        if (-not $requirePublicBaseline -and -not $publicBefore) {
            Write-Host 'WARN baseline public health skipped for this service.' -ForegroundColor Yellow
        }
    }

    if ($PlanOnly) {
        Write-Host ''
        Write-Host 'PLAN ONLY - no production files or processes were changed.' -ForegroundColor Green
        exit 0
    }

    if (-not $Yes) {
        Write-Host ''
        $answer = Read-Host 'Type DEPLOY to continue'
        if ($answer -ne 'DEPLOY') { throw 'Deployment cancelled.' }
    }

    # Acquire lifecycle authority before taking a source backup, so a
    # competing supervisor deployment cannot change the backup's baseline.
    if ($script:RunnerSupervisorEnabled) {
        $script:RunnerSupervisorTarget=$ResolvedCommit
        Enter-Smv1DeploymentMaintenance $RuntimeRoot
    }
    $Timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $BackupRoot = Join-Path (Join-Path $BackupBase $Service) ($Timestamp + '-' + $ShortCommit)
    New-Item -ItemType Directory -Force -Path $BackupRoot | Out-Null

    Write-Step '4/8  Back up current live source and deployment state'
    $BackedFiles = @(New-SourceBackup -RuntimeRoot $RuntimeRoot -Config $Config -BackupRoot $BackupRoot)

    $preDependencyHashes = @{
        'package.json' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'package.json')
        'package-lock.json' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'package-lock.json')
        'requirements.txt' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'requirements.txt')
    }

    $backupManifest = @{
        service = $Service
        display_name = $Config.DisplayName
        created_at_utc = (Get-Date).ToUniversalTime().ToString('o')
        target_commit = $ResolvedCommit
        prior_deployed_commit = $PriorCommit
        backed_up_files = $BackedFiles
    }
    $backupManifest | ConvertTo-Json -Depth 10 |
        Set-Content -LiteralPath (Join-Path $BackupRoot 'backup-manifest.json') -Encoding UTF8

    $Stopped = $false
    $Modified = $false

    try {
        Write-Step '5/8  Stop only the selected service'
        if ($script:RunnerSupervisorEnabled) { $script:RunnerSupervisorTarget=$ResolvedCommit }
        if ($Service -eq 'pipeline-runner' -and -not $script:RunnerSupervisorEnabled) { Enter-Smv1DeploymentMaintenance $RuntimeRoot }
        if ($Service -eq 'remotion-renderer') { Assert-RemotionDeploymentDrain }
        Stop-LocalService -Config $Config
        $Stopped = $true

        Write-Step '6/8  Apply approved source; preserve secrets/runtime state'
        foreach ($oldFile in $Removed) {
            $path = Join-Path $RuntimeRoot $oldFile
            if (Test-Path -LiteralPath $path -PathType Leaf) {
                Remove-Item -LiteralPath $path -Force
            }
        }

        foreach ($sourceItem in $SourceFiles) {
            $dst = Join-Path $RuntimeRoot $sourceItem.Relative
            New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
            Copy-Item -LiteralPath $sourceItem.File.FullName -Destination $dst -Force
        }
        $Modified = $true

        if ($Service -eq 'pipeline-runner') {
            Sync-PipelineRunnerServiceVersionPin -SourceRoot $SourceRoot -RuntimeRoot $RuntimeRoot
        }

        $postDependencyHashes = @{
            'package.json' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'package.json')
            'package-lock.json' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'package-lock.json')
            'requirements.txt' = Get-FileHashOrEmpty (Join-Path $RuntimeRoot 'requirements.txt')
        }

        $dependenciesChanged = (
            $preDependencyHashes['package.json'] -ne $postDependencyHashes['package.json'] -or
            $preDependencyHashes['package-lock.json'] -ne $postDependencyHashes['package-lock.json'] -or
            $preDependencyHashes['requirements.txt'] -ne $postDependencyHashes['requirements.txt']
        )

        Install-Dependencies -Config $Config -RuntimeRoot $RuntimeRoot -ForceInstall:$dependenciesChanged

        Write-Step '7/8  Restart only selected service and verify local/public health'
        $script:RemotionAdaptiveTwoLaunch=[bool]$RemotionAdaptiveTwoTrial
        Start-LocalService -ServiceName $Service -Config $Config -RuntimeRoot $RuntimeRoot
        $Stopped = $false
        # Remotion cold-starts (bundle + Chromium) regularly exceed 90s on this box.
        $healthSeconds = if ($Service -eq 'remotion-renderer') { 240 } else { 90 }
        Wait-ServiceHealth -Config $Config -Seconds $healthSeconds
        if ($Service -eq 'pipeline-runner') {
            Assert-PipelineRunnerHealthVersion -RuntimeRoot $RuntimeRoot -PublicUrl $Config.PublicUrl
        }
        if ($Service -eq 'remotion-renderer' -and $RemotionInitialCredentialBootstrap) {
            foreach($url in @('http://127.0.0.1:3333/health','https://render.chicagoshining.com/health')){
                $h=Invoke-RestMethod -Uri $url -TimeoutSec 15
                if($h.ok -ne $true -or $h.version -ne '2026-12-02-3498-private-housekeeping-v1' -or
                    $h.cleanup.privateRenderTempV1 -ne $true -or $h.cleanup.privateRenderTempEnabled -ne $true -or
                    $h.cleanup.cleanupAuthorizationConfigured -ne $true -or $h.admissionFence.version -ne 1 -or
                    $h.admissionFence.admissionClosed -ne $true -or $h.admissionFence.activeAcceptedOperations -ne 0){throw 'private housekeeping first boot unverified'}
            }
        }

        if ($Service -eq 'remotion-renderer' -and $RemotionTerminalHandoffScript) {
            $handoffRunner=Join-Path $PipelineRoot 'Services\pipeline-runner\service'
            $handoffArgs=@('readback','--renderer',$RuntimeRoot,'--runner',$handoffRunner)
            if($RemotionAdaptiveTwoTrial){
                $handoffArgs+='--current-release'
                foreach($url in @('http://127.0.0.1:3333/health','https://render.chicagoshining.com/health')){
                    $h=Invoke-RestMethod -Uri $url -TimeoutSec 15
                    if($h.ok -ne $true -or $h.version -ne '2026-12-09-4403-concurrent-memory-v1' -or $h.remotionMaxConcurrent -ne $adaptiveNextCap -or $h.remotionExecutionCapacity.configured -ne $adaptiveNextCap -or $h.remotionExecutionCapacity.enabled -ne $true -or $h.admissionFence.admissionClosed -ne $true -or $h.admissionFence.activeAcceptedOperations -ne 0){throw 'adaptive two first boot unverified'}
                }
            }
            & python $RemotionTerminalHandoffScript @handoffArgs
            if ($LASTEXITCODE -ne 0) { throw 'new runtime terminal status handoff not verified' }
        }

        Write-Step '8/8  Record exact deployed Git commit'
        $deploymentRecord = @{
            schema_version = 1
            service = $Service
            display_name = $Config.DisplayName
            deployed_commit = $ResolvedCommit
            deployed_commit_short = $ShortCommit
            deployed_at_utc = (Get-Date).ToUniversalTime().ToString('o')
            repo_path = $RepoServicePath
            runtime_path = $RuntimeRoot
            backup_path = $BackupRoot
            managed_files = $NewManaged
            local_health = "http://127.0.0.1:$($Config.Port)/health"
            public_health = $Config.PublicUrl.TrimEnd('/') + '/health'
        }
        $deploymentRecord | ConvertTo-Json -Depth 10 |
            Set-Content -LiteralPath $SourceManifestPath -Encoding UTF8
        Complete-RunnerSupervisorDeployment

        Write-DeploymentHistory -Record @{
            action = 'deploy'
            service = $Service
            completed_at_utc = (Get-Date).ToUniversalTime().ToString('o')
            commit = $ResolvedCommit
            prior_commit = $PriorCommit
            backup = $BackupRoot
            result = 'PASS'
        }

        Write-Host ''
        Write-Host 'PASS - controlled deployment completed and verified.' -ForegroundColor Green
        Write-Host "Service: $($Config.DisplayName)" -ForegroundColor Green
        Write-Host "Commit:  $ResolvedCommit" -ForegroundColor Green
        Write-Host "Backup:  $BackupRoot" -ForegroundColor DarkGray
        Write-Host ''
    }
    catch {
        $deploymentFailure = $_
        Write-Host ''
        Write-Host "DEPLOYMENT FAILED: $($deploymentFailure.Exception.Message)" -ForegroundColor Red

        if ($Service -eq 'pipeline-runner' -and $script:RunnerLaunchUncertain) {
            Write-Warning 'Runner launch completion uncertain; preserving installed runtime and prior deployment receipt. Use owner-local reconciliation after verifying service identity, source and health. Maintenance release still runs.'
            Write-DeploymentHistory -Record @{
                action='deployment_launch_unconfirmed';service=$Service;completed_at_utc=(Get-Date).ToUniversalTime().ToString('o');target_commit=$ResolvedCommit;prior_commit=$PriorCommit;backup=$BackupRoot;result='UNCONFIRMED'
            }
            throw $deploymentFailure
        }
        if ($Modified -or $Stopped) {
            $script:RemotionAdaptiveTwoLaunch=$false
            Write-Host 'Automatic rollback starting...' -ForegroundColor Yellow
            try {
                Stop-LocalService -Config $Config
            } catch {
                if ($script:RunnerSupervisorEnabled) {
                    throw 'Supervisor rollback stop unverified; preserving runtime and deployment fence'
                }
            }

            try {
                if ($script:RunnerSupervisorEnabled) { $script:RunnerSupervisorTarget=$PriorCommit }
                Restore-SourceBackup -RuntimeRoot $RuntimeRoot -Config $Config -BackupRoot $BackupRoot
                Install-Dependencies -Config $Config -RuntimeRoot $RuntimeRoot -ForceInstall
                Start-LocalService -ServiceName $Service -Config $Config -RuntimeRoot $RuntimeRoot
                $rollbackHealthSeconds = if ($Service -eq 'remotion-renderer') { 240 } else { 90 }
                Wait-ServiceHealth -Config $Config -Seconds $rollbackHealthSeconds
                if($RemotionAdaptiveTwoTrial){
                    foreach($url in @('http://127.0.0.1:3333/health','https://render.chicagoshining.com/health')){
                        $h=Invoke-RestMethod -Uri $url -TimeoutSec 15
                        if($h.ok -ne $true -or $h.remotionMaxConcurrent -ne $adaptivePriorCap -or $h.remotionExecutionCapacity.configured -ne $adaptivePriorCap -or $h.remotionExecutionCapacity.enabled -ne $adaptivePriorEnabled){throw 'adaptive rollback capacity unverified'}
                    }
                }

                Complete-RunnerSupervisorDeployment
                Write-DeploymentHistory -Record @{
                    action = 'automatic_rollback'
                    service = $Service
                    completed_at_utc = (Get-Date).ToUniversalTime().ToString('o')
                    failed_target_commit = $ResolvedCommit
                    backup = $BackupRoot
                    result = 'PASS'
                }

                Write-Host 'PASS - previous source restored and service health re-verified.' -ForegroundColor Green
            }
            catch {
                Write-Host "ROLLBACK ERROR: $($_.Exception.Message)" -ForegroundColor Red
                Write-Host "Manual backup location: $BackupRoot" -ForegroundColor Yellow
            }
        }

        throw $deploymentFailure
    }
    finally { Exit-Smv1DeploymentMaintenance }
}
finally {
    if (Test-Path -LiteralPath $TempWorktree) {
        try {
            Invoke-Native -FilePath 'git.exe' `
                -NativeArgs @('worktree','remove','--force',$TempWorktree) `
                -WorkingDirectory $RepoRoot -AllowFailure | Out-Null
        }
        catch {}
    }
}
