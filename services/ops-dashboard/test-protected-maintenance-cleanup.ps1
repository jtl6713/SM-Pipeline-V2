# Hermetic test of the actual cleanup script: no files, processes, network or database are touched.
$ErrorActionPreference='Stop'
$helper=Join-Path $PSScriptRoot 'protected-maintenance-cleanup.ps1'
$env:SMV2_PROTECTED_MAINTENANCE_JOB='d0000000-1234-4abc-8abc-123456789abc'
$env:SMV2_PROTECTED_OWNER='a'*32
$env:SMV2_PROTECTED_RENDERER_OWNER='b'*32
$env:SMV2_PROTECTED_EXPECTED_COMMIT='c'*40
$env:SMV2_PROTECTED_EXPECTED_CAP='3'
$env:SMV2_PROTECTED_EXPECTED_ADAPTIVE='true'
$env:SMV2_PROTECTED_CLEANUP_PHASE='preflight'
# Mock only the exact paths and endpoints called by cleanup; fail on any other request.
function Get-Content {
  param([string]$LiteralPath,[switch]$Raw)
  if($LiteralPath.EndsWith('.env.remotion-housekeeping')){return (@{version=1;admission=('d'*64);cleanup=('e'*64)}|ConvertTo-Json -Compress)}
  if($LiteralPath.EndsWith('.env')){return ('PIPELINE_RUNNER_SHARED_SECRET='+('f'*32))}
  if($LiteralPath.EndsWith('.smv2-deployment.json')){return (@{deployed_commit=$global:SMV2Fixturemanifest}|ConvertTo-Json -Compress)}
  throw 'unexpected file access'
}
function Get-Item {
  param([string]$LiteralPath)
  if(-not $LiteralPath.EndsWith('.env.remotion-housekeeping')){throw 'unexpected item'}
  return @{PSIsContainer=$false;Length=200;Attributes=[IO.FileAttributes]::Normal}
}
function Invoke-RestMethod {
  param([string]$Uri,[string]$Method,[hashtable]$Headers,[string]$ContentType,[string]$Body,[int]$TimeoutSec)
  if($Uri -ceq 'http://127.0.0.1:3333/health'){
    return @{ok=$true;remotionMaxConcurrent=3;remotionExecutionCapacity=@{enabled=$true;configured=3};admissionFence=@{version=1;admissionClosed=$global:SMV2Fixturelocal;activeAcceptedOperations=0};cleanup=@{privateRenderTempV1=$true;cleanupAuthorizationConfigured=$true};remotionActiveRenders=$global:SMV2Fixtureactive;remotionInFlightJobs=0;remotionPreparingJobs=0;remotionQueuedRenders=0}
  }
  if($Uri -ceq 'http://127.0.0.1:3350/admin/workload'){
    if($Headers['X-Pipeline-Secret'] -cne ('f'*32)){throw 'wrong auth'}
    return @{ok=$true;enabled=$true;smv1_maintenance_active=$global:SMV2Fixturerunner}
  }
  if($Uri -ceq 'http://127.0.0.1:3333/admin/admission-fence'){
    $global:SMV2Fixturecalls.Add('local')
    $b=$Body|ConvertFrom-Json
    if($Method -ne 'POST' -or $Headers.Authorization -cne ('Bearer '+('d'*64)) -or $b.action -cne 'end' -or $b.owner -cne ('b'*32) -or $global:SMV2Fixturescenario -eq 'foreign-local'){throw 'CAS refusal'}
    if($global:SMV2Fixturescenario -ne 'local-readback'){$global:SMV2Fixturelocal=$false}
    if($global:SMV2Fixturescenario -eq 'local-response-lost'){throw [Net.WebException]::new('fixture timeout',[Net.WebExceptionStatus]::Timeout)}
    return @{ok=$true;admissionClosed=$false}
  }
  if($Uri -ceq 'http://127.0.0.1:3350/admin/workload/smv1-maintenance'){
    $global:SMV2Fixturecalls.Add('runner')
    $b=$Body|ConvertFrom-Json
    if($Method -ne 'POST' -or $Headers['X-Pipeline-Secret'] -cne ('f'*32) -or $b.action -cne 'end' -or $b.token -cne ('a'*32) -or $global:SMV2Fixturescenario -eq 'foreign-runner'){throw 'CAS refusal'}
    if($global:SMV2Fixturescenario -ne 'runner-readback'){$global:SMV2Fixturerunner=$false}
    if($global:SMV2Fixturescenario -eq 'runner-response-lost'){throw [Net.WebException]::new('fixture timeout',[Net.WebExceptionStatus]::Timeout)}
    return @{ok=$true}
  }
  throw 'unexpected request'
}
function Test-Cleanup([string]$Scenario,[bool]$Success,[string]$ExpectedCalls){
  $global:SMV2Fixturescenario=$Scenario;$global:SMV2Fixturecalls=[Collections.Generic.List[string]]::new()
  $global:SMV2Fixturemanifest=if($Scenario -eq 'wrong-manifest'){'9'*40}else{'c'*40}
  $global:SMV2Fixturelocal=$Scenario -ne 'already-open';$global:SMV2Fixturerunner=$Scenario -ne 'already-open'
  $global:SMV2Fixtureactive=if($Scenario -eq 'busy'){1}else{0}
  $result=@(& $helper)
  $code=$LASTEXITCODE
  if(($code -eq 0) -ne $Success -or ($result -contains 'PROTECTED_MAINTENANCE_CLEANUP_PASS') -ne $Success -or ($global:SMV2Fixturecalls -join ',') -cne $ExpectedCalls){
    throw ('cleanup fixture failed: '+$Scenario+' code='+$code+' calls='+($global:SMV2Fixturecalls -join ','))
  }
}
Test-Cleanup 'success' $true 'local,runner'
Test-Cleanup 'already-open' $true ''
Test-Cleanup 'foreign-local' $false 'local'
Test-Cleanup 'foreign-runner' $false 'local,runner'
Test-Cleanup 'wrong-manifest' $false ''
Test-Cleanup 'busy' $false ''
Test-Cleanup 'local-readback' $false 'local'
Test-Cleanup 'runner-readback' $false 'local,runner'
Test-Cleanup 'local-response-lost' $true 'local,runner'
Test-Cleanup 'runner-response-lost' $true 'local,runner'
Write-Output 'PROTECTED_MAINTENANCE_CLEANUP_10_PASS'
