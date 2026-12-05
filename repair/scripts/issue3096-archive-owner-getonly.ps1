# Issue #3096 exact owner GET-only for archived scheduling recovery.
# Ops retains only a bounded console tail. Emit lossless gzip/base64 frames
# directly to stdout rather than large PowerShell pipeline JSON strings.
function Write-EvidenceFrame([string]$prefix,$value) {
  $json=ConvertTo-Json -InputObject $value -Compress -Depth 12
  $bytes=[Text.Encoding]::UTF8.GetBytes($json)
  $stream=New-Object IO.MemoryStream
  $gzip=New-Object IO.Compression.GZipStream($stream,[IO.Compression.CompressionMode]::Compress,$true)
  try {$gzip.Write($bytes,0,$bytes.Length)} finally {$gzip.Dispose()}
  $encoded=[Convert]::ToBase64String($stream.ToArray())
  $stream.Dispose()
  if($encoded.Length -gt 90000){throw 'evidence_frame_budget_exceeded'}
  [Console]::WriteLine('')
  [Console]::WriteLine($prefix+$encoded)
}
& {
# Issue #2374: bounded, GET-only public provider-history reconciliation for the
# entire CURRENT overdue Supabase cohort. A positive caption match is a candidate,
# never a permission to mark Published or retry; scan absence is not nonpublication.
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$health=Invoke-RestMethod 'http://127.0.0.1:3350/health' -Method Get -TimeoutSec 20
if($health.ok -ne $true -or $health.studio_write_source -ne 'supabase' -or $health.studio_runner_output_read_source -ne 'supabase'){throw 'supabase_authority_unverified'}
$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'
if(-not(Test-Path $ef)){throw 'runner_env_absent'}
function EnvValue([string]$name){
  $line=@(Get-Content $ef | Where-Object {$_ -match ('^\s*'+[regex]::Escape($name)+'\s*=')} | Select-Object -Last 1)
  if($line.Count -ne 1){throw 'runner_config_missing'}
  return ([string]$line[0] -split '=',2)[1].Trim().Trim('"',"'")
}
$su=(EnvValue 'SUPABASE_URL').TrimEnd('/')
$sk=EnvValue 'SUPABASE_SERVICE_ROLE_KEY'
if($su -ne 'https://vkwvscgisqsbuwagdvtb.supabase.co' -or -not $sk){throw 'wrong_supabase_project_or_credentials'}
$sh=@{apikey=$sk;Authorization=('Bearer '+$sk)}
function Supa([string]$path){
  if($path -notmatch '^/rest/v1/[a-z_]+\?'){throw 'disallowed_supabase_read'}
  return Invoke-RestMethod ($su+$path) -Headers $sh -Method Get -TimeoutSec 45
}

$expected=@('recF7UAn0LkMZZrWZ','recT2rbKX3MF7cVFU','recpNlNn6U6eq0M9r','recgtK8Z7eNADNtVy')
$rows=@(Supa '/rest/v1/content_profiles?select=id,airtable_record_id,market_name&limit=20')
if($rows.Count -eq 1 -and $rows[0] -is [array]){$rows=@($rows[0])}
$targets=@($rows|Where-Object{$_.airtable_record_id -in $expected})
if($targets.Count -ne 4 -or @($targets.airtable_record_id|Select-Object -Unique).Count -ne 4){throw 'profile_identity_unverified'}
$prefix=@{'Chicago'='';'Los Angeles'='LA_';'Miami'='MIAMI_';'New York City'='NYC_'}
$ttHosts=@{'Chicago'='auth.chicagoshining.com';'Los Angeles'='auth-la.chicagoshining.com';'Miami'='auth-miami.chicagoshining.com';'New York City'='auth-nyc.chicagoshining.com'}
$settings=@(Supa '/rest/v1/engagement_settings?select=payload&limit=500')
if($settings.Count -eq 1 -and $settings[0] -is [array]){$settings=@($settings[0])}
if($settings.Count -ge 500){throw 'incomplete_provider_settings'}
$v=@{}
foreach($s in $settings){
  $x=$s.payload
  if($null -eq $x -or [string]$x.source -ne 'pipeline' -or [string]$x.Active -ne 'True'){continue}
  $name=[string]$x.Setting_Name
  if($name -match '^((LA_|MIAMI_|NYC_)?(META_GRAPH_API_ACCESS_TOKEN|META_GRAPH_API_VERSION|FACEBOOK_GRAPH_API_VERSION|INSTAGRAM_BUSINESS_ACCOUNT_ID|FACEBOOK_PAGE_ID|FACEBOOK_PAGE_ACCESS_TOKEN|TIKTOK_HANDLE))$'){
    if($v.ContainsKey($name)){throw 'duplicate_active_provider_setting'}
    $v[$name]=[string]$x.Setting_Value
  }
}
$script:gets=0
function ReadOwner([string]$url,$headers){
  $u=[uri]$url
  if($u.Scheme -ne 'https' -or $u.Host -notin @('graph.facebook.com','auth.chicagoshining.com','auth-la.chicagoshining.com','auth-miami.chicagoshining.com','auth-nyc.chicagoshining.com') -or $u.Port -ne 443 -or $u.UserInfo -or $u.Fragment){throw 'owner_host_invalid'}
  $script:gets++
  if($script:gets -gt 12){throw 'owner_read_budget_exceeded'}
  try{return @{ok=$true;data=(Invoke-RestMethod $url -Headers $headers -Method Get -MaximumRedirection 0 -TimeoutSec 25)}}catch{return @{ok=$false}}
}
$result=@()
foreach($p in $targets){
  $city=[string]$p.market_name
  if(-not $prefix.ContainsKey($city)){throw 'market_unverified'}
  $pr=$prefix[$city]
  foreach($kind in @('Facebook','Instagram')){
    $idKey=if($kind -eq 'Facebook'){'FACEBOOK_PAGE_ID'}else{'INSTAGRAM_BUSINESS_ACCOUNT_ID'}
    $tokenKey=if($kind -eq 'Facebook'){'FACEBOOK_PAGE_ACCESS_TOKEN'}else{'META_GRAPH_API_ACCESS_TOKEN'}
    $id=[string]$v[$pr+$idKey];$token=[string]$v[$pr+$tokenKey]
    if($kind -eq 'Instagram' -and -not $token){$token=[string]$v[$pr+'FACEBOOK_PAGE_ACCESS_TOKEN']}
    $ver=[string]$v[$pr+'FACEBOOK_GRAPH_API_VERSION']
    if(-not $ver){$ver=[string]$v['FACEBOOK_GRAPH_API_VERSION']}
    if(-not $ver -and $kind -eq 'Instagram'){$ver=[string]$v['META_GRAPH_API_VERSION']}
    if($ver -notmatch '^v\d{1,2}\.\d$'){$ver='v26.0'}
    $ok=$false
    if($id -match '^\d{6,35}$' -and $token){
      $endpoint=if($kind -eq 'Facebook'){'me'}else{$id}
      $g=ReadOwner ('https://graph.facebook.com/'+$ver+'/'+$endpoint+'?fields=id') @{Authorization=('Bearer '+$token);Accept='application/json'}
      $ok=($g.ok -eq $true -and [string]$g.data.id -eq $id)
    }
    $result+=@{profile=[string]$p.airtable_record_id;platform=$kind;owner_verified=$ok}
  }
  $tt=ReadOwner ('https://'+$ttHosts[$city]+'/tiktok/status') @{Accept='application/json'}
  $expectedHandle=([string]$v[$pr+'TIKTOK_HANDLE']).ToLowerInvariant().TrimStart('@')
  $actualHandle=([string]$tt.data.creator_username).ToLowerInvariant().TrimStart('@')
  $ok=($tt.ok -eq $true -and $tt.data.ok -eq $true -and $tt.data.authorized -eq $true -and $tt.data.required_scopes_granted -eq $true -and $expectedHandle -and $actualHandle -eq $expectedHandle)
  $result+=@{profile=[string]$p.airtable_record_id;platform='TikTok';owner_verified=[bool]$ok}
}
if($result.Count -ne 12){throw 'owner_disposition_count'}
Write-EvidenceFrame 'ISSUE3096_OWNERS=' @{read_only=$true;provider_writes=0;output_writes=0;publish_calls=0;gets=$script:gets;rows=$result}
}
