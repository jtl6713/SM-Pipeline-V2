# #3096 reusable owner-scoped provider-history audit, adapted from protected #3159.
param([Parameter(Mandatory=$true)][string]$CohortJson)
$ErrorActionPreference='Stop'
$manifest=$CohortJson|ConvertFrom-Json
$cohort=@($manifest.targets)
if($manifest.schema -ne '3096-provider-cohort-v1' -or $cohort.Count -lt 1 -or $cohort.Count -gt 400){throw 'invalid_bounded_cohort'}
$byNumber=@{};$seenRecord=@{}
foreach($c in $cohort){
  $n=[int]$c.output
  if($n -le 0 -or $byNumber.ContainsKey($n) -or $seenRecord.ContainsKey([string]$c.record_id) -or
    [string]$c.record_id -notmatch '^rec[A-Za-z0-9]{14}$' -or [string]$c.profile_id -notmatch '^rec[A-Za-z0-9]{14}$' -or
    $c.platform -notin @('Facebook','Instagram','YouTube','TikTok') -or $c.cohort -notin @('remote_publication_unconfirmed','approved_due_without_dispatch')){
    throw 'invalid_or_duplicate_cohort_identity'
  }
  $byNumber[$n]=$c;$seenRecord[[string]$c.record_id]=$true
}
function Verify-ExactCohortRow($o,$profileIds){
  $c=$byNumber[[int]$o.output_number]
  if(-not $c -or [string]$o.airtable_record_id -ne [string]$c.record_id -or
      [string]$o.platform -ne [string]$c.platform -or
      [string]$profileIds[[string]$o.content_profile_id] -ne [string]$c.profile_id -or
      [string]$o.test_run_id){throw 'exact_output_or_profile_identity_changed'}
}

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
$utc=[DateTimeOffset]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
$select='output_number,airtable_record_id,content_profile_id,platform,platform_output_type,output_status,review_status,publish_status,scheduled_post_date,published_at,platform_post_url,output_caption,output_hashtags,output_title,test_run_id,do_not_publish,auto_publish_enabled,publish_retry_eligible,error_messages'
$targetNumbers=@($cohort|Where-Object{$_.platform -in @('Facebook','Instagram')}|ForEach-Object{[int]$_.output})
$source=@()
for($i=0;$i -lt $targetNumbers.Count;$i+=50){
  $batch=@($targetNumbers[$i..([Math]::Min($i+49,$targetNumbers.Count-1))])
  $page=@(Supa ('/rest/v1/platform_outputs?select='+$select+'&output_number=in.('+($batch -join ',')+')&limit=51'))
  if($page.Count -eq 1 -and $page[0] -is [array]){$page=@($page[0])}
  if($page.Count -ne $batch.Count){throw 'incomplete_cohort_batch'}
  $source+=$page
}
if($source.Count -eq 1 -and $source[0] -is [array]){$source=@($source[0])}
if($source.Count -ge 1000){throw 'cohort_pagination_incomplete'}
$targets=@($source | Where-Object {-not [string]$_.test_run_id -and $_.platform -in @('Facebook','Instagram')})
if($targets.Count -ne $targetNumbers.Count -or @($targets|Where-Object{$_.output_number -notin $targetNumbers}).Count -gt 0){throw 'cohort_identity_changed'}
$distinct=@($targets | Select-Object -ExpandProperty airtable_record_id -Unique)
if($distinct.Count -ne $targets.Count -or @($targets.output_number|Sort-Object -Unique).Count -ne $targetNumbers.Count){throw 'duplicated_output_identity'}
$profiles=@(Supa '/rest/v1/content_profiles?select=id,market_name,airtable_record_id&limit=20')
if($profiles.Count -eq 1 -and $profiles[0] -is [array]){$profiles=@($profiles[0])}
$market=@{};$owners=@{};$profileIds=@{}
foreach($p in $profiles){$market[[string]$p.id]=[string]$p.market_name;$profileIds[[string]$p.id]=[string]$p.airtable_record_id}
foreach($o in $targets){Verify-ExactCohortRow $o $profileIds}
$prefixes=@{'Chicago'='';'Los Angeles'='LA_';'Miami'='MIAMI_';'New York City'='NYC_'}
foreach($o in $targets){
  $city=[string]$market[[string]$o.content_profile_id]
  if(-not $prefixes.ContainsKey($city)){throw 'output_profile_owner_missing'}
  if(-not $owners.ContainsKey($city)){$owners[$city]=[string]$o.content_profile_id}
  if($owners[$city] -ne [string]$o.content_profile_id){throw 'multiple_profiles_in_market'}
}
$settings=@(Supa '/rest/v1/engagement_settings?select=payload&limit=500')
if($settings.Count -eq 1 -and $settings[0] -is [array]){$settings=@($settings[0])}
if($settings.Count -ge 500){throw 'incomplete_setting_scan'}
$v=@{}
foreach($s in $settings){
  $x=$s.payload
  if($null -eq $x -or [string]$x.source -ne 'pipeline' -or [string]$x.Active -ne 'True'){continue}
  $name=[string]$x.Setting_Name
  if($name -match '^(META_GRAPH_API_VERSION|FACEBOOK_GRAPH_API_VERSION|(LA_|MIAMI_|NYC_)?(META_GRAPH_API_ACCESS_TOKEN|INSTAGRAM_BUSINESS_ACCOUNT_ID|FACEBOOK_PAGE_ID|FACEBOOK_PAGE_ACCESS_TOKEN))$'){
    if($v.ContainsKey($name)){throw 'duplicate_active_provider_setting'}
    $v[$name]=[string]$x.Setting_Value
  }
}
$igver=[string]$v['META_GRAPH_API_VERSION']
$fbver=[string]$v['FACEBOOK_GRAPH_API_VERSION']
if($igver -notmatch '^v\d{1,2}\.\d$'){$igver='v26.0'}
if($fbver -notmatch '^v\d{1,2}\.\d$'){$fbver='v26.0'}
$script:graphCalls=0
function GraphGet([string]$url,[string]$token){
  $parsed=$null
  try{$parsed=[uri]$url}catch{throw 'graph_url_invalid'}
  if($parsed.Scheme -ne 'https' -or $parsed.Host -ne 'graph.facebook.com' -or -not $token){throw 'graph_host_or_auth_invalid'}
  $script:graphCalls++
  if($script:graphCalls -gt 100){throw 'bounded_graph_budget_exhausted'}
  try{
    $obj=Invoke-RestMethod $url -Headers @{Authorization=('Bearer '+$token);Accept='application/json'} -Method Get -MaximumRedirection 0 -TimeoutSec 35
    return @{ok=$true;status=200;data=$obj}
  }catch{
    $status=0
    try{$status=[int]$_.Exception.Response.StatusCode}catch{}
    return @{ok=$false;status=$status;data=$null}
  }
}
function Norm([string]$txt){
  if(-not $txt){return ''}
  return ([regex]::Replace(($txt -replace '\u200B','' -replace '\u00a0',' ').ToLowerInvariant(),'\s+',' ').Trim())
}
# Caption similarity across a Reel and a Story proves neither story delivery
# nor carousel publication. Only the SAME provider-native format can advance
# to even a candidate receipt, and every candidate still needs final GET proof.
function SameProviderFormat([string]$outputType,$remotePost){
  $edge=[string]$remotePost.edge
  $url=[string]$remotePost.url
  $kind=[string]$remotePost.kind
  $product=[string]$remotePost.product
  switch($outputType){
    'Instagram Story' {return ($edge -eq 'stories' -and $product -eq 'STORY')}
    'Instagram Carousel' {return ($edge -eq 'media' -and $kind -eq 'CAROUSEL_ALBUM' -and $url -match '/p/')}
    'Instagram Reel' {return ($edge -eq 'media' -and $kind -eq 'VIDEO' -and ($product -eq 'REELS' -or $url -match '/reel/'))}
    'Facebook Story' {return ($edge -eq 'stories')}
    'Facebook Reel' {return ($edge -eq 'video_reels')}
    'Facebook Photo Set' {return ($edge -eq 'published_posts')}
    default {return $false}
  }
}
$remote=@{};$coverage=@()
foreach($city in @('Chicago','Los Angeles','Miami','New York City')){
  $pr=$prefixes[$city]
  foreach($kind in @('Instagram','Facebook')){
    $typePrefix=if($kind -eq 'Instagram'){'IG'}else{'FB'}
    $idKey=if($kind -eq 'Instagram'){$pr+'INSTAGRAM_BUSINESS_ACCOUNT_ID'}else{$pr+'FACEBOOK_PAGE_ID'}
    $tokenKey=if($kind -eq 'Instagram'){$pr+'META_GRAPH_API_ACCESS_TOKEN'}else{$pr+'FACEBOOK_PAGE_ACCESS_TOKEN'}
    $id=[string]$v[$idKey];$token=[string]$v[$tokenKey]
    $scope=$city+'|'+$kind
    $remote[$scope]=@()
    if($id -notmatch '^\d{6,30}$' -or -not $token){
      $coverage+=@{scope=$scope;status='credential_absent';pages=0;posts=0}
      continue
    }
    $ver=if($kind -eq 'Instagram'){$igver}else{$fbver}
    $identity=GraphGet ('https://graph.facebook.com/'+$ver+'/'+$id+'?fields=id') $token
    if(-not $identity.ok -or [string]$identity.data.id -ne $id){
      $coverage+=@{scope=$scope;status='owner_account_get_failed';pages=0;posts=0}
      continue
    }
    $edges=if($kind -eq 'Instagram'){@('media')}else{@('feed','published_posts','video_reels')}
    foreach($edge in $edges){
      $fields=if($edge -eq 'media'){'id,caption,permalink,timestamp,media_type,media_product_type'}elseif($edge -eq 'video_reels'){'id,description,updated_time'}else{'id,message,created_time'}
      $next='https://graph.facebook.com/'+$ver+'/'+$id+'/'+$edge+'?fields='+$fields+'&limit=100'
      $pages=0;$posts=0;$status='complete'
      while($next -and $pages -lt 6){
        $g=GraphGet $next $token
        if(-not $g.ok -or $null -eq $g.data.data){
          $status='provider_edge_get_unavailable';break
        }
        $entries=@($g.data.data)
        foreach($m in $entries){
          $remote[$scope]+=@{
            id=[string]$m.id
            text=Norm ([string]$(if($m.caption){$m.caption}elseif($m.description){$m.description}else{$m.message}))
            url=[string]$m.permalink
            timestamp=[string]$(if($m.timestamp){$m.timestamp}elseif($m.created_time){$m.created_time}else{$m.updated_time})
            kind=[string]$m.media_type
            product=[string]$m.media_product_type
            edge=$edge
          }
        }
        $pages++;$posts+=$entries.Count
        $next=[string]$g.data.paging.next
      }
      if($next -and $status -eq 'complete'){$status='pagination_capped_inconclusive'}
      $coverage+=@{scope=$scope;edge=$edge;status=$status;pages=$pages;posts=$posts}
    }
  }
}
# Provider-history captions are only matching candidates. No provider update,
# Supabase PATCH, retry release, schedule change or Published transition here.
$results=@()
foreach($o in $targets){
  $city=[string]$market[[string]$o.content_profile_id]
  $scope=$city+'|'+[string]$o.platform
  $body=Norm ([string]$o.output_caption)
  $tags=Norm ([string]$o.output_hashtags)
  $expected=Norm ($body+' '+$tags)
  $needles=@()
  if($body.Length -ge 85){$needles+= $body.Substring(0,[Math]::Min(115,$body.Length))}
  if($expected.Length -ge 85){$needles+= $expected.Substring(0,[Math]::Min(115,$expected.Length))}
  $candidates=@();$wrongFormat=0
  if($remote.ContainsKey($scope) -and $needles.Count -gt 0){
    foreach($m in @($remote[$scope])){
      if(-not $m.text -or $m.text.Length -lt 85){continue}
      $match=($m.text -eq $body -or $m.text -eq $expected)
      if(-not $match){foreach($needle in $needles){if($m.text.StartsWith($needle)){$match=$true;break}}}
      if($match){
        if(SameProviderFormat ([string]$o.platform_output_type) $m){
          $candidates+=@{remote_id=$m.id;permalink=$m.url;timestamp=$m.timestamp;edge=$m.edge;media_type=$m.kind}
        }else{$wrongFormat++}
      }
    }
  }
  # A remote post can occur on multiple Facebook edges. De-duplicate IDs.
  $seen=@{};$uniq=@()
  foreach($c in $candidates){if(-not $seen.ContainsKey($c.remote_id)){$seen[$c.remote_id]=$true;$uniq+=$c}}
  $status='unsupported_provider_needs_separate_api'
  if($o.platform -in @('Instagram','Facebook')){
    $edges=@($coverage|Where-Object{$_.scope -eq $scope -and $_.edge})
    if($edges.Count -eq 0){$status='account_history_not_available'}
    elseif($uniq.Count -gt 1){$status='multiple_provider_candidates_manual_identity'}
    elseif($uniq.Count -eq 1){$status='single_public_text_candidate_needs_exact_receipt'}
    elseif($o.platform_output_type -eq 'Instagram Story'){$status='story_ephemeral_no_negative_proof'}
    elseif(@($edges|Where-Object{$_.status -ne 'complete'}).Count -gt 0){$status='provider_scan_incomplete_no_negative_proof'}
    elseif($needles.Count -eq 0){$status='caption_too_short_no_safe_match'}
    else{$status='no_text_match_in_recent_history_no_negative_proof'}
  }
  $results+=@{
    output=[int]$o.output_number;profile=$city;platform=[string]$o.platform;record_id=[string]$o.airtable_record_id;cohort=[string]$byNumber[[int]$o.output_number].cohort
    type=[string]$o.platform_output_type;status=$status
    candidate_count=$uniq.Count;candidates=$uniq;cross_format_caption_hits=$wrongFormat
    held=($o.do_not_publish -eq $true);retry_enabled=($o.publish_retry_eligible -eq $true)
  }
}
$unique=@($results|Where-Object{$_.candidate_count -eq 1})
$collisionIds=@{}
foreach($r in $unique){$id=[string]$r.candidates[0].remote_id;$key=$r.profile+'|'+$r.platform+'|'+$id;if(-not $collisionIds.ContainsKey($key)){$collisionIds[$key]=0};$collisionIds[$key]++}
foreach($r in $unique){
  $id=[string]$r.candidates[0].remote_id;$key=$r.profile+'|'+$r.platform+'|'+$id
  if($collisionIds[$key] -gt 1){$r.status='shared_provider_candidate_not_safe_for_receipt'}
}
$counts=@{}
foreach($r in $results){if(-not $counts.ContainsKey($r.status)){$counts[$r.status]=0};$counts[$r.status]++}
$crossFormat=@($results|Where-Object{$_.cross_format_caption_hits -gt 0}|ForEach-Object{@{output=$_.output;profile=$_.profile;platform=$_.platform;type=$_.type;other_format_caption_hits=$_.cross_format_caption_hits}})
$public=@($results|Where-Object{$_.candidate_count -gt 0}|ForEach-Object{
  @{output=$_.output;profile=$_.profile;platform=$_.platform;type=$_.type;status=$_.status;candidates=$_.candidates}
})
$report=@{
  version='issue3096_meta_cohort_v1'
  source='production_supabase';read_only=$true;output_writes=0;provider_writes=0;publish_calls=0
  scan_at=$utc;targets=$targets.Count;graph_get_calls=$script:graphCalls;retry_authorized=$false;nonpublication_proved=$false
  provider_coverage=$coverage;counts=$counts
  provider_candidates=$public;cross_format_caption_reuse=$crossFormat;all_output_dispositions=@($results|ForEach-Object{
    @{output=$_.output;record_id=$_.record_id;cohort=$_.cohort;profile=$_.profile;platform=$_.platform;type=$_.type;status=$_.status;candidate_count=$_.candidate_count;cross_format_caption_hits=$_.cross_format_caption_hits;held=$_.held}
  })
}
# Do not print source captions, tokens, raw settings, worker auth or API URLs.
Write-EvidenceFrame 'ISSUE3096_META_AUDIT=' $report

}
& {
# Issue #3096: original YouTube uploader and TikTok owner-status audit.
# All source/provider requests are GET only. A missing job, video or status
# NEVER proves nonpublication or permits retry, approval or scheduling.
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$health=Invoke-RestMethod 'http://127.0.0.1:3350/health' -Method Get -TimeoutSec 20
if($health.ok -ne $true -or $health.studio_write_source -ne 'supabase' -or $health.studio_runner_output_read_source -ne 'supabase'){throw 'supabase_authority_unverified'}
$envfile=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'
if(-not(Test-Path $envfile)){throw 'runner_env_absent'}
function EnvVal([string]$name) {
  $line=@(Get-Content $envfile|Where-Object{$_ -match ('^\s*'+[regex]::Escape($name)+'\s*=')}|Select-Object -Last 1)
  if($line.Count -ne 1){throw 'missing_source_config'}
  return ([string]$line[0] -split '=',2)[1].Trim().Trim('"',"'")
}
$su=(EnvVal 'SUPABASE_URL').TrimEnd('/')
$key=EnvVal 'SUPABASE_SERVICE_ROLE_KEY'
if($su -ne 'https://vkwvscgisqsbuwagdvtb.supabase.co' -or -not $key){throw 'wrong_supabase_project_or_credentials'}
$headers=@{apikey=$key;Authorization=('Bearer '+$key)}
function Supa([string]$path) {
  if($path -notmatch '^/rest/v1/(platform_outputs|content_profiles|engagement_settings)\?'){throw 'disallowed_source_read'}
  return Invoke-RestMethod ($su+$path) -Headers $headers -Method Get -TimeoutSec 45
}
$utc=[DateTimeOffset]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
$cols='output_number,airtable_record_id,content_profile_id,platform,platform_output_type,output_status,review_status,publish_status,scheduled_post_date,published_at,platform_post_url,test_run_id,output_title,output_caption,final_file_url,studio_preview_url,do_not_publish,auto_publish_enabled,publish_retry_eligible,error_messages'
# Immutable Home exact drilldown census 2026-11-25 22:24Z, job 139551234719.
$targetNumbers=@($cohort|Where-Object{$_.platform -in @('YouTube','TikTok')}|ForEach-Object{[int]$_.output})
$source=@()
for($i=0;$i -lt $targetNumbers.Count;$i+=50){
  $batch=@($targetNumbers[$i..([Math]::Min($i+49,$targetNumbers.Count-1))])
  $page=@(Supa ('/rest/v1/platform_outputs?select='+$cols+'&output_number=in.('+($batch -join ',')+')&limit=51'))
  if($page.Count -eq 1 -and $page[0] -is [array]){$page=@($page[0])}
  if($page.Count -ne $batch.Count){throw 'incomplete_cohort_batch'}
  $source+=$page
}
if($source.Count -eq 1 -and $source[0] -is [array]){$source=@($source[0])}
if($source.Count -ne $targetNumbers.Count -or @($source.output_number|Sort-Object -Unique).Count -ne $targetNumbers.Count){throw 'cohort_changed_requires_new_admission'}
$targets=@($source|Where-Object {$_.platform -in @('YouTube','TikTok') -and -not [string]$_.test_run_id})
if($targets.Count -ne $targetNumbers.Count){throw 'unexpected_platform_split'}
$profileRows=@(Supa '/rest/v1/content_profiles?select=id,market_name,airtable_record_id&limit=20')
if($profileRows.Count -eq 1 -and $profileRows[0] -is [array]){$profileRows=@($profileRows[0])}
$market=@{};$profileIds=@{}
foreach($p in $profileRows){$market[[string]$p.id]=[string]$p.market_name;$profileIds[[string]$p.id]=[string]$p.airtable_record_id}
foreach($o in $targets){Verify-ExactCohortRow $o $profileIds}
$prefix=@{'Chicago'='';'Los Angeles'='LA_';'Miami'='MIAMI_';'New York City'='NYC_'}
foreach($o in $targets){if(-not $prefix.ContainsKey([string]$market[[string]$o.content_profile_id])){throw 'output_owner_not_verified'}}
$settings=@(Supa '/rest/v1/engagement_settings?select=payload&limit=500')
if($settings.Count -eq 1 -and $settings[0] -is [array]){$settings=@($settings[0])}
if($settings.Count -ge 500){throw 'incomplete_provider_settings'}
$vals=@{}
foreach($s in $settings) {
  $f=$s.payload
  if($null -eq $f -or [string]$f.source -ne 'pipeline' -or [string]$f.Active -ne 'True'){continue}
  $name=[string]$f.Setting_Name
  if($name -match '^((LA_|MIAMI_|NYC_)?(YOUTUBE_CHANNEL_ID|YOUTUBE_UPLOAD_SERVICE_URL|YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET|TIKTOK_HANDLE))$'){
    if($vals.ContainsKey($name)){throw 'duplicate_active_setting'}
    $vals[$name]=[string]$f.Setting_Value
  }
}
$script:httpGets=0
function SafeGet([string]$url,$h=@{}) {
  $u=$null
  try{$u=[uri]$url}catch{throw 'unsafe_url'}
  if($u.Scheme -ne 'https' -or $u.Host -notmatch '(^|\.)chicagoshining\.com$' -or $u.Port -ne 443 -or
     $u.UserInfo -or $u.Fragment){throw 'unauthorized_diagnostic_host'}
  $script:httpGets++
  if($script:httpGets -gt 8){throw 'get_budget_exceeded'}
  try {
    $d=Invoke-RestMethod $url -Headers $h -Method Get -MaximumRedirection 0 -TimeoutSec 90
    return @{ok=$true;http=200;data=$d}
  } catch {
    $code=0;try{$code=[int]$_.Exception.Response.StatusCode}catch{}
    return @{ok=$false;http=$code;data=$null}
  }
}
function Norm([string]$s){return ([regex]::Replace($s.ToLowerInvariant(),'[^a-z0-9]+',' ')).Trim()}
# Read-only local original uploader idempotency ledger. Absence is INCONCLUSIVE
# when a jobstore may be on another machine or has retention limits.
$root=(Get-Location).Path
$service=Join-Path $root 'Services\youtube-uploader\service'
$paths=@((Join-Path $service 'data\youtube-jobs.json'),(Join-Path $service 'youtube-jobs.json'),(Join-Path $root 'services\youtube-uploader\data\youtube-jobs.json'))
$youtubeEnv=Join-Path $service '.env'
if(Test-Path $youtubeEnv){
  $j=@(Get-Content $youtubeEnv|Where-Object{$_ -match '^YOUTUBE_JOB_STORE='}|Select-Object -Last 1)
  if($j.Count -eq 1){
    $v=([string]$j[0] -split '=',2)[1].Trim().Trim('"',"'")
    if($v){
      $f=if([IO.Path]::IsPathRooted($v)){$v}else{Join-Path $service $v}
      if([IO.Path]::GetFullPath($f).StartsWith([IO.Path]::GetFullPath($root)+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){$paths=@($f)+$paths}
    }
  }
}
$jobs=@{};$jobSources=@()
foreach($file in @($paths|Select-Object -Unique)){
  if(-not (Test-Path $file)){continue}
  try {
    $data=@(Get-Content -Raw $file|ConvertFrom-Json)
    if($data.Count -gt 100000){throw 'jobstore_too_large'}
    foreach($j in $data) {
      $id=[string]$j.id
      if(-not $id){continue}
      if(-not $jobs.ContainsKey($id)){$jobs[$id]=$j}
    }
    $jobSources+=@{available=$true;rows=$data.Count}
  } catch {$jobSources+=@{available=$false;reason='unreadable_original_jobstore'}}
}
# Owner-bound source-of-truth YouTube uploads inventory; video listing GET
# validates uploaded channel through the uploader itself. This endpoint uses
# the existing OAuth configuration; it does not upload or modify videos.
$ytOwner=@{};$ttOwner=@{}
foreach($city in @('Chicago','Los Angeles','Miami','New York City')) {
  $pr=$prefix[$city]
  $base=[string]$vals[$pr+'YOUTUBE_UPLOAD_SERVICE_URL']
  $chan=[string]$vals[$pr+'YOUTUBE_CHANNEL_ID']
  $secret=[string]$vals[$pr+'YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET']
  if(-not $secret){$secret=[string]$vals['YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET']}
  $owner=@{ok=$false;state='youtube_uploader_unavailable';videos=@();complete=$false;pages=0;ids=0}
  if($chan -match '^UC[A-Za-z0-9_-]{22}$' -and $base -and $secret){
    $url=$base.TrimEnd('/')+'/youtube/channel/uploads?expected_channel_id='+$chan
    $response=SafeGet $url @{'X-SM-Pipeline-Key'=$secret;Accept='application/json'}
    if($response.ok -and $response.data.read_only -eq $true -and
       [string]$response.data.channel_id -eq $chan -and $response.data.provider_media_writes -eq 0 -and
       $response.data.output_writes -eq 0){
      $owner.ok=$true
      $owner.state='owner_authenticated_inventory'
      $owner.videos=@($response.data.videos)
      $owner.complete=($response.data.complete -eq $true)
      $owner.pages=[int]$response.data.playlist_pages_scanned
      $owner.ids=[int]$response.data.video_ids_seen
      $owner.missing_details=[int]$response.data.missing_video_details
    }else{$owner.state='uploader_get_failed_or_owner_mismatch';$owner.http=$response.http}
  }else{$owner.state='incomplete_uploader_account_config'}
  $ytOwner[$city]=$owner
  $ttHosts=@{'Chicago'='auth.chicagoshining.com';'Los Angeles'='auth-la.chicagoshining.com';'Miami'='auth-miami.chicagoshining.com';'New York City'='auth-nyc.chicagoshining.com'}
  $statusHost=[string]$ttHosts[$city]
  if(-not $statusHost){throw 'unknown_tiktok_status_owner'}
  $tt=SafeGet ('https://'+$statusHost+'/tiktok/status') @{Accept='application/json'}
  $expected=([string]$vals[$pr+'TIKTOK_HANDLE']).ToLowerInvariant().TrimStart('@')
  $actual=([string]$tt.data.creator_username).ToLowerInvariant().TrimStart('@')
  $ttOwner[$city]=@{
    state=if(-not $tt.ok){'oauth_status_get_unavailable'}elseif($tt.data.ok -ne $true -or $tt.data.authorized -ne $true){'tiktok_oauth_not_confirmed'}elseif($expected -and $expected -ne $actual){'tiktok_account_handle_mismatch'}elseif(-not $expected){'expected_creator_not_configured'}else{'tiktok_connected_creator_confirmed'}
    get_http=$tt.http
    oauth_authorized=($tt.ok -and $tt.data.authorized -eq $true)
    scopes_granted=($tt.ok -and $tt.data.required_scopes_granted -eq $true)
    expected_handle_present=([bool]$expected)
  }
}
$results=@()
foreach($o in $targets) {
  $n=[int]$o.output_number;$city=[string]$market[[string]$o.content_profile_id]
  $f=$o.error_messages;$state='unverified'
  $result=@{
    output=$n;record_id=[string]$o.airtable_record_id;cohort=[string]$byNumber[$n].cohort;profile=$city;platform=[string]$o.platform;type=[string]$o.platform_output_type
    published_verified=$false;retry_authorized=$false
    previous_dispatch=([int]$f.Studio_Publish_Dispatch_Count -gt 0 -or [int]$f.Publish_Attempt_Count -gt 0)
    original_hold=($o.do_not_publish -eq $true)
    has_final=([bool]([string]$o.final_file_url))
    has_preview=([bool]([string]$o.studio_preview_url))
  }
  if($o.platform -eq 'TikTok'){
    $owner=$ttOwner[$city]
    $draft=[string]$f.TikTok_Draft_Publish_ID
    $state=if($draft){'saved_inbox_draft_not_publication_receipt'}elseif([string]$o.publish_status -eq 'Published'){'published_label_without_receipt'}else{'no_public_receipt_tiktok_status_only'}
    $result.oauth_state=$owner.state
    $result.oauth_authorized=$owner.oauth_authorized
    $result.required_scopes_granted=$owner.scopes_granted
    $result.saved_inbox_draft=([bool]$draft)
    $result.attempt_count=[int]$f.Publish_Attempt_Count
    $result.dispatch_count=[int]$f.Studio_Publish_Dispatch_Count
  }else{
    $owner=$ytOwner[$city]
    $savedId=[string]$f.YouTube_Video_ID
    $matchedJobs=@($jobs.Values|Where-Object{[string]$_.outputRecordId -eq [string]$o.airtable_record_id})
    $jobIds=@($matchedJobs|Where-Object{[string]$_.videoId}|ForEach-Object{[string]$_.videoId}|Sort-Object -Unique)
    $remote=@($owner.videos|Where-Object{[string]$_.id -eq $savedId -and $savedId} )
    $title=Norm ([string]$o.output_title)
    $titleHits=@($owner.videos|Where-Object{$title.Length -ge 24 -and (Norm ([string]$_.title)) -eq $title})
    # Inventory and exact original job linkage are evidence only. No title-only receipt or no-match conclusion.
    $result.source_already_has_receipt=([bool]([string]$o.published_at) -or [bool]([string]$o.platform_post_url))
    $result.started_at=[string]$f.Publish_Started_At
    $result.last_attempt_at=[string]$f.Last_Publish_Attempt_At
    $state=if(-not $owner.ok){'youtube_owner_inventory_unavailable_no_negative_proof'}elseif($savedId -and $remote.Count -eq 1){'saved_video_id_found_in_owner_uploads'}elseif($jobIds.Count -gt 0){'original_jobstore_video_id_needs_exact_get'}elseif($titleHits.Count -gt 0){'same_owner_title_candidate_needs_asset_and_time_review'}else{'no_exact_youtube_proof_no_negative_delivery_claim'}
    $result.owner_inventory_state=$owner.state
    $result.owner_inventory_complete=$owner.complete
    $result.owner_video_ids_scanned=$owner.ids
    $result.original_jobstore_scanned=($jobSources.Count -gt 0)
    $result.matching_original_job_count=$matchedJobs.Count
    $result.matching_job_video_ids=$jobIds
    $result.saved_video_id_present=([bool]$savedId)
    $result.saved_video_in_owner_uploads=($remote.Count -eq 1)
    $result.saved_video_id=if($savedId){$savedId}else{$null}
    $result.same_owner_title_candidates=@($titleHits|ForEach-Object{@{id=[string]$_.id;privacy=[string]$_.privacy_status;published_at=[string]$_.published_at}})
    if($remote.Count -eq 1){$result.remote_privacy=[string]$remote[0].privacy_status;$result.remote_published_at=[string]$remote[0].published_at}
  }
  $result.state=$state
  $results+=$result
}
$counts=@{}
foreach($row in $results){if(-not $counts.ContainsKey($row.state)){$counts[$row.state]=0};$counts[$row.state]++}
$ownerSummary=@()
foreach($city in @('Chicago','Los Angeles','Miami','New York City')) {
  $o=$ytOwner[$city];$t=$ttOwner[$city]
  $ownerSummary+=@{profile=$city;youtube_owner_state=$o.state;youtube_owner_inventory_complete=$o.complete;youtube_ids_seen=$o.ids;youtube_pages_scanned=$o.pages;tiktok_oauth_state=$t.state;tiktok_scopes_granted=$t.scopes_granted}
}
$jobstoreRows=0
foreach($source in $jobSources){if($source.available -eq $true -and $null -ne $source.rows){$jobstoreRows += [int]$source.rows}}
$report=@{
  version='issue3096_native_cohort_v1';scan_at=$utc;source='production_supabase'
  read_only=$true;provider_media_writes=0;output_writes=0;publish_calls=0;airtable_operations=0
  nonpublication_proved=$false;retry_authorized=$false;targets=$targets.Count
  youtube_targets=@($targets|Where-Object{$_.platform -eq 'YouTube'}).Count;tiktok_targets=@($targets|Where-Object{$_.platform -eq 'TikTok'}).Count;http_get_calls=$script:httpGets
  jobstores_seen=$jobSources.Count;jobstore_rows=$jobstoreRows
  provider_owner_coverage=$ownerSummary;counts=$counts;all_output_dispositions=$results
}
Write-EvidenceFrame 'ISSUE3096_YT_TT_OWNER_AUDIT=' $report

# Independent exact cohort readback; never provider confirmation.
$fresh=@()
$allNumbers=@($cohort|ForEach-Object{[int]$_.output})
for($i=0;$i -lt $allNumbers.Count;$i+=50){
  $batch=@($allNumbers[$i..([Math]::Min($i+49,$allNumbers.Count-1))])
  $page=@(Supa ('/rest/v1/platform_outputs?select=output_number,airtable_record_id,content_profile_id,platform,platform_output_type,published_at,platform_post_url,output_status,scheduled_post_date,test_run_id&output_number=in.('+($batch -join ',')+')&limit=51'))
  if($page.Count -eq 1 -and $page[0] -is [array]){$page=@($page[0])}
  if($page.Count -ne $batch.Count){throw 'publication_readback_incomplete'}
  $fresh+=$page
}
if($fresh.Count -ne $cohort.Count -or @($fresh.output_number|Sort-Object -Unique).Count -ne $cohort.Count){throw 'publication_readback_incomplete'}
foreach($o in $fresh){Verify-ExactCohortRow $o $profileIds}
$pub=@($fresh|ForEach-Object{@{output=[int]$_.output_number;record_id=[string]$_.airtable_record_id;platform=[string]$_.platform;type=[string]$_.platform_output_type;published_at=[string]$_.published_at;has_post_url=([bool]([string]$_.platform_post_url));status=[string]$_.output_status;scheduled_at=[string]$_.scheduled_post_date}})
Write-EvidenceFrame 'ISSUE3096_PUBLICATION_READBACK=' @{read_only=$true;provider_verified=$false;canonical_count=$fresh.Count;outputs=$pub}
}
