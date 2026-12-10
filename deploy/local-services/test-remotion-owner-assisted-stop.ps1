# Non-destructive tests: extract pure request validator, never execute the helper.
$ErrorActionPreference='Stop'
$path=Join-Path $PSScriptRoot 'Confirm-RemotionOwnerAssistedStop.ps1'
$t=$null;$e=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile($path,[ref]$t,[ref]$e)
if($e.Count){throw 'owner stop helper parse failed'}
$fn=$ast.Find({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Assert-Request'},$true)
if(-not $fn){throw 'request validator missing'}
. ([scriptblock]::Create($fn.Extent.Text))
$Commit='a'*40
function Fixture {
    [pscustomobject]@{schema=1;commit=$Commit;pid=1234;created_utc='2026-12-09T00:00:00Z';issued_utc=[DateTimeOffset]::UtcNow.AddSeconds(-1).ToString('o');expires_utc=[DateTimeOffset]::UtcNow.AddSeconds(90).ToString('o');archive_sha256=('b'*64)}
}
function Expect-Block($r){
    $blocked=$false
    try {Assert-Request $r}catch{$blocked=$true}
    if(-not $blocked){throw 'unsafe request accepted'}
}
Assert-Request (Fixture)
$r=Fixture;$r.commit='c'*40;Expect-Block $r
$r=Fixture;$r.pid=-1;Expect-Block $r
$r=Fixture;$r.pid='1234';Expect-Block $r
$r=Fixture;$r.archive_sha256='bad';Expect-Block $r
$r=Fixture;$r.expires_utc=[DateTimeOffset]::UtcNow.AddSeconds(-1).ToString('o');Expect-Block $r
$r=Fixture;$r.expires_utc=[DateTimeOffset]::UtcNow.AddSeconds(5).ToString('o');Expect-Block $r
$r=Fixture;$r.issued_utc=[DateTimeOffset]::UtcNow.AddSeconds(20).ToString('o');Expect-Block $r
$r=Fixture;$r.expires_utc=[DateTimeOffset]::UtcNow.AddMinutes(10).ToString('o');Expect-Block $r
Write-Output 'REMOTION4403_OWNER_REQUEST_TESTS=9_PASS'
