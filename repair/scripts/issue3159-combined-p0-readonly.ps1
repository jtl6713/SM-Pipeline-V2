# Issue #3159 exact 527-output GET-only batch; separate scopes.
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
$targetNumbers=@(4669,4673,4899,4949,5655,5659,5729,5730,5770,6000,6008,6088,6092,6112,6116,6118,6122,6124,6128,6142,6146,6160,6164,6172,6176,6190,6194,6196,6200,6202,6206,6208,6212,6214,6218,6226,6268,6272,6274,6278,6280,6286,6290,6292,6296,6298,6302,6310,6314,6358,6362,6370,6374,6376,6380,6394,6400,6404,6406,6410,6418,6422,6430,6434,6436,6440,6485,6489,6513,6521,6525,6527,6531,6533,6537,6539,6543,6545,6552,6554,6558,6560,6564,6566,6570,6578,6608,6612,6644,6648,6656,6660,6681,6685,6699,6703,6705,6709,6717,6721,6735,6739,6817,6821,6823,6827,6829,6834,6884,6888,6890,6894,6896,6900,6924,6928,6930,6932,6942,6944,6948,6953,6959,6963,6965,6967,7021,7023,7238,7242,7254,7262,7266,7598,7602,7622,7626,7634,7638,7646,7650,7652,7656,7658,7662,7664,7668,7670,7674,7694,7698,7706,7710,7760,7764,7766,7770,7772,7776,7825,7827,7835,7836,7846,7848,7869,7870,7914,7918,7920,7924,7927,7928,4789,4793,4800,5654,5658,5719,5724,5727,5761,5769,5773,5779,5940,5957,6017,6087,6091,6171,6175,6195,6199,6201,6205,6207,6211,6225,6229,6267,6271,6273,6277,6279,6283,6285,6289,6291,6295,6297,6301,6303,6307,6309,6313,6315,6319,6321,6325,6357,6361,6369,6387,6391,6393,6397,6411,6423,6427,6429,6433,6435,6439,6441,6453,6457,6484,6508,6512,6514,6518,6520,6524,6526,6530,6532,6536,6538,6542,6544,6551,6553,6557,6559,6563,6565,6569,6571,6575,6589,6593,6595,6599,6680,6684,6698,6702,6704,6708,6710,6714,6716,6728,6732,6750,6754,6816,6820,6822,6826,6828,6832,6883,6887,6889,6893,6895,6899,6923,6927,6929,6931,6941,6943,6947,6951,6952,6955,6958,6962,6964,6966,7261,7265,7645,7649,7651,7655,7663,7667,7669,7673,7693,7697,7705,7709,7723,7727,7735,7739,7741,7745,7747,7751,7753,7757,7759,7763,7765,7769,7771,7775,7781,7784,7817,7820,7824,7826,7841,7844,7845,7847,7849,7852,7913,7917,7925,7926,9697,9698)
$query='/rest/v1/platform_outputs?select='+$select+'&output_number=in.('+($targetNumbers -join ',')+')&limit=352'
$source=@(Supa $query)
if($source.Count -eq 1 -and $source[0] -is [array]){$source=@($source[0])}
if($source.Count -ge 1000){throw 'cohort_pagination_incomplete'}
$targets=@($source | Where-Object {-not [string]$_.test_run_id -and $_.platform -in @('Facebook','Instagram')})
if($targets.Count -ne 351 -or @($targets|Where-Object{$_.platform -eq 'Facebook'}).Count -ne 173 -or @($targets|Where-Object{$_.platform -eq 'Instagram'}).Count -ne 178 -or @($targets|Where-Object{$_.output_number -notin $targetNumbers}).Count -gt 0){throw 'cohort_identity_changed'}
$distinct=@($targets | Select-Object -ExpandProperty airtable_record_id -Unique)
if($distinct.Count -ne $targets.Count){throw 'duplicated_output_identity'}
$profiles=@(Supa '/rest/v1/content_profiles?select=id,market_name&limit=20')
if($profiles.Count -eq 1 -and $profiles[0] -is [array]){$profiles=@($profiles[0])}
$market=@{};$owners=@{}
foreach($p in $profiles){$market[[string]$p.id]=[string]$p.market_name}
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
    output=[int]$o.output_number;profile=$city;platform=[string]$o.platform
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
  version='issue3159_meta_exact_v1'
  source='production_supabase';read_only=$true;output_writes=0;provider_writes=0;publish_calls=0
  scan_at=$utc;targets=$targets.Count;graph_get_calls=$script:graphCalls
  provider_coverage=$coverage;counts=$counts
  provider_candidates=$public;cross_format_caption_reuse=$crossFormat;all_output_dispositions=@($results|ForEach-Object{
    @{output=$_.output;profile=$_.profile;platform=$_.platform;type=$_.type;status=$_.status;candidate_count=$_.candidate_count;cross_format_caption_hits=$_.cross_format_caption_hits;held=$_.held}
  })
}
# Do not print source captions, tokens, raw settings, worker auth or API URLs.
Write-EvidenceFrame 'ISSUE3159_META_AUDIT=' $report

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
$targetNumbers=@(5657,5734,5832,6010,6162,6186,6210,6306,6312,6318,6324,6354,6372,6378,6384,6390,6414,6487,6505,6511,6517,6523,6529,6541,6549,6562,6580,6586,6683,6695,6701,6707,6713,6719,6753,6765,6777,6783,6789,6807,6819,6831,6838,6844,6850,6856,6862,6886,6892,6898,6926,6950,6961,7029,7198,7234,7258,7264,7582,7592,7600,7624,7636,7642,7648,7654,7660,7666,7672,7702,7708,7714,7720,7726,7738,7744,7750,7756,7762,7768,7843,7851,7868,7916,7922,7930,8029,8056,8092,8381,8449,5656,6089,6161,6173,6209,6215,6269,6275,6281,6287,6293,6299,6305,6311,6317,6323,6353,6359,6377,6383,6413,6419,6486,6510,6516,6522,6528,6534,6540,6547,6555,6561,6567,6579,6591,6603,6682,6700,6706,6712,6730,6736,6818,6824,6830,6885,6891,6897,6925,6949,6960,7173,7197,7233,7245,7263,7305,7599,7605,7611,7623,7635,7641,7647,7665,7671,7695,7701,7707,7713,7725,7731,7743,7749,7755,7761,7767,7773,7782,7818,7830,7842,7850,7921,7929)
$source=@(Supa ('/rest/v1/platform_outputs?select='+$cols+'&output_number=in.('+($targetNumbers -join ',')+')&limit=177'))
if($source.Count -eq 1 -and $source[0] -is [array]){$source=@($source[0])}
if($source.Count -ne 176 -or @($source.output_number|Sort-Object -Unique).Count -ne 176){throw 'cohort_changed_requires_new_admission'}
$targets=@($source|Where-Object {$_.platform -in @('YouTube','TikTok') -and -not [string]$_.test_run_id})
if($targets.Count -ne 176 -or @($targets|Where-Object{$_.platform -eq 'YouTube'}).Count -ne 91 -or @($targets|Where-Object{$_.platform -eq 'TikTok'}).Count -ne 85){throw 'unexpected_platform_split'}
$profileRows=@(Supa '/rest/v1/content_profiles?select=id,market_name&limit=20')
if($profileRows.Count -eq 1 -and $profileRows[0] -is [array]){$profileRows=@($profileRows[0])}
$market=@{}
foreach($p in $profileRows){$market[[string]$p.id]=[string]$p.market_name}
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
    output=$n;profile=$city;platform=[string]$o.platform;type=[string]$o.platform_output_type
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
  version='issue3159_youtube_tiktok_owner_exact_v1';scan_at=$utc;source='production_supabase'
  read_only=$true;provider_media_writes=0;output_writes=0;publish_calls=0;airtable_operations=0
  nonpublication_proved=$false;retry_authorized=$false;targets=$targets.Count
  youtube_targets=91;tiktok_targets=85;http_get_calls=$script:httpGets
  jobstores_seen=$jobSources.Count;jobstore_rows=$jobstoreRows
  provider_owner_coverage=$ownerSummary;counts=$counts;all_output_dispositions=$results
}
Write-EvidenceFrame 'ISSUE3159_YT_TT_OWNER_AUDIT=' $report

# Independent canonical readback is not provider confirmation.
$fresh=@(Supa '/rest/v1/platform_outputs?select=output_number,platform,platform_output_type,published_at,platform_post_url,output_status&test_run_id=is.null&published_at=gte.2026-11-29T03:10:00Z&order=published_at.asc&limit=1000')
if($fresh.Count -eq 1 -and $fresh[0] -is [array]){$fresh=@($fresh[0])}
if($fresh.Count -ge 1000){throw 'publication_readback_truncated'}
$pub=@($fresh|ForEach-Object{@{output=[int]$_.output_number;platform=[string]$_.platform;type=[string]$_.platform_output_type;published_at=[string]$_.published_at;has_post_url=([bool]([string]$_.platform_post_url));status=[string]$_.output_status}})
Write-EvidenceFrame 'ISSUE3159_PUBLICATION_READBACK=' @{read_only=$true;provider_verified=$false;canonical_count=$fresh.Count;outputs=$pub}

}
