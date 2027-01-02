# Exact output #3311: owner-scoped Instagram public-media receipt observation.
# Read only: two narrow Supabase source projections, at most three provider GETs.
# A caption/time match alone is not source-asset proof; never publish or mutate.
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$h=Invoke-RestMethod 'http://127.0.0.1:3350/health' -Method Get -TimeoutSec 20
if ($h.ok -ne $true -or $h.studio_write_source -ne 'supabase' -or $h.studio_runner_output_read_source -ne 'supabase') {throw 'source_authority_not_confirmed'}
$envfile=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'
if (!(Test-Path $envfile)) {throw 'runner_environment_missing'}
function EnvValue([string]$name) {
  $r=@(Get-Content $envfile|Where-Object {$_ -match ('^\s*'+[regex]::Escape($name)+'\s*=')}|Select-Object -Last 1)
  if ($r.Count -ne 1) {throw 'runtime_configuration_missing'}
  return ([string]$r[0] -split '=',2)[1].Trim().Trim('"',"'")
}
$base=(EnvValue 'SUPABASE_URL').TrimEnd('/')
$key=EnvValue 'SUPABASE_SERVICE_ROLE_KEY'
if ($base -ne 'https://vkwvscgisqsbuwagdvtb.supabase.co' -or !$key) {throw 'production_identity_mismatch'}
$script:sourceGets=0;$script:sourceBytes=0;$script:providerGets=0
function SourceGet([string]$path) {
  if ($path -notmatch '^/rest/v1/(platform_outputs|engagement_settings)\?') {throw 'source_path_not_allowed'}
  $script:sourceGets++
  if ($script:sourceGets -gt 2) {throw 'source_read_budget_exceeded'}
  try {
    $response=Invoke-WebRequest -Uri ($base+$path) -Headers @{apikey=$key;Authorization=('Bearer '+$key)} -Method Get -UseBasicParsing -TimeoutSec 40
    $script:sourceBytes += [Text.Encoding]::UTF8.GetByteCount([string]$response.Content)
    if ($script:sourceBytes -gt 524288) {throw 'source_response_budget_exceeded'}
    return (ConvertFrom-Json -InputObject ([string]$response.Content))
  } catch {throw 'source_projection_unavailable'}
}
function OwnerGet([string]$url,[string]$token) {
  $u=[uri]$url
  if ($u.Scheme -ne 'https' -or $u.Host -ne 'graph.facebook.com' -or !$token) {throw 'provider_get_disallowed'}
  $script:providerGets++
  if ($script:providerGets -gt 3) {throw 'provider_get_budget_exceeded'}
  try {
    $data=Invoke-RestMethod -Uri $url -Headers @{Authorization=('Bearer '+$token);Accept='application/json'} -Method Get -TimeoutSec 35
    return @{ok=$true;status=200;data=$data}
  } catch {
    $http=0;try {$http=[int]$_.Exception.Response.StatusCode} catch {}
    return @{ok=$false;status=$http;data=$null}
  }
}
function NormalizeCaption([string]$v) {return [regex]::Replace($v,'\s+',' ').Trim()}
function Time([string]$v) {try {return [DateTimeOffset]::Parse($v,[Globalization.CultureInfo]::InvariantCulture)} catch {return $null}}
function ReelLink([string]$v) {return $v -cmatch '^https://(www\.)?instagram\.com/reel/[A-Za-z0-9_-]+/?$'}
$rid='recb09Sn7tUiMw03j';$profile='63c2e81b-0cd1-423d-a033-11366e69bdee';$legacy='recgtK8Z7eNADNtVy';$container='18142433056783117'
$dispatch=Time '2026-12-31T16:33:07.835Z';$windowEnd=Time '2026-12-31T17:00:00Z'
$select='airtable_record_id,output_number,content_profile_id,content_item_id,platform,platform_output_type,review_status,publish_status,output_status,published_at,platform_post_url,output_caption,output_hashtags,container:error_messages->>Platform_Media_ID,post:error_messages->>Platform_Post_ID,dispatch:error_messages->>Studio_Publish_Dispatch_At,dispatch_count:error_messages->>Studio_Publish_Dispatch_Count,attempt_count:error_messages->>Publish_Attempt_Count,err:error_messages->>Publish_Error_Message,content_profiles(id,airtable_record_id,market_name,account:platform_setup->>Instagram_Business_Account_ID),content_items(id,content_profile_id)'
$rows=@(SourceGet ('/rest/v1/platform_outputs?select='+$select+'&airtable_record_id=eq.'+$rid+'&output_number=eq.3311&content_profile_id=eq.'+$profile+'&test_run_id=is.null&limit=2'))
if ($rows.Count -ne 1) {throw 'exact_output_not_unique'}
$o=$rows[0]
if ($o.airtable_record_id -cne $rid -or $o.output_number -ne 3311 -or $o.content_profile_id -cne $profile -or $o.content_profiles.id -cne $profile -or $o.content_profiles.airtable_record_id -cne $legacy -or $o.content_profiles.market_name -cne 'New York City' -or !$o.content_item_id -or $o.content_items.id -cne $o.content_item_id -or $o.content_items.content_profile_id -cne $profile -or $o.platform -cne 'Instagram' -or $o.platform_output_type -cne 'Instagram Reel' -or $o.review_status -cne 'Approved') {throw 'owner_output_identity_drift'}
if ($o.published_at -or $o.platform_post_url -or $o.post -or $o.publish_status -cne 'Failed' -or $o.container -cne $container -or (Time $o.dispatch) -ne $dispatch -or [int]$o.dispatch_count -ne 1 -or [int]$o.attempt_count -ne 1 -or $o.err -notlike '*status_code: PUBLISHED*') {throw 'original_attempt_state_drift'}
$caption=([string]$o.output_caption).Trim();$hashtags=([string]$o.output_hashtags).Trim()
if ($hashtags -and !$caption.Contains($hashtags)) {$caption=($caption+"`n`n"+$hashtags).Trim()}
$expected=NormalizeCaption $caption
if ($expected.Length -lt 40) {throw 'approved_caption_missing_or_not_distinctive'}
# Resolve current profile-scoped settings with the same precedence as Worker.
# No global Instagram account/token fallback; NYC cannot inherit Chicago.
$prefix='PROFILE_'+$legacy+'_'
$names=@(($prefix+'INSTAGRAM_BUSINESS_ACCOUNT_ID'),($prefix+'META_GRAPH_API_ACCESS_TOKEN'),($prefix+'META_GRAPH_API_VERSION'),'NYC_INSTAGRAM_BUSINESS_ACCOUNT_ID','NYC_META_GRAPH_API_ACCESS_TOKEN','NYC_META_GRAPH_API_VERSION','META_GRAPH_API_VERSION')
# Keep active-state validation local because source stores either boolean or string.
$settings=@(SourceGet ('/rest/v1/engagement_settings?select=name:payload->>Setting_Name,value:payload->>Setting_Value,active:payload->>Active&payload->>source=eq.pipeline&payload->>Setting_Name=in.(' + ($names -join ',') + ')&limit=25'))
if ($settings.Count -ge 25) {throw 'settings_projection_capped'}
$config=@{}
foreach ($s in $settings) {
  if ([string]$s.active -notin @('True','true','1')) {continue}
  if ($names -cnotcontains [string]$s.name -or $config.ContainsKey([string]$s.name)) {throw 'ambiguous_owner_configuration'}
  $config[[string]$s.name]=([string]$s.value).Trim()
}
$id=[string]$config[$prefix+'INSTAGRAM_BUSINESS_ACCOUNT_ID'];$accountSource='profile_scoped_setting'
if (!$id) {$id=[string]$o.content_profiles.account;$accountSource='profile_account_field'}
if (!$id) {$id=[string]$config['NYC_INSTAGRAM_BUSINESS_ACCOUNT_ID'];$accountSource='nyc_scoped_setting'}
$token=[string]$config[$prefix+'META_GRAPH_API_ACCESS_TOKEN'];if (!$token) {$token=[string]$config['NYC_META_GRAPH_API_ACCESS_TOKEN']}
$version=[string]$config[$prefix+'META_GRAPH_API_VERSION'];if (!$version) {$version=[string]$config['NYC_META_GRAPH_API_VERSION']};if (!$version) {$version=[string]$config['META_GRAPH_API_VERSION']};if (!$version) {$version='v26.0'}
if ($id -notmatch '^\d{6,30}$' -or !$token -or $version -notmatch '^v\d{1,2}\.\d$') {throw 'owner_configuration_missing'}
$result=[ordered]@{version='3311-ig-reel-owner-receipt-v1';output=3311;record_id=$rid;profile='New York City';attempt_container=$container;dispatch_at=$dispatch.ToString('o');window_end=$windowEnd.ToString('o');owner_account_source=$accountSource;owner_identity_confirmed=$false;owner_identity_http=0;media_get_http=0;exact_node_http=0;provider_inventory_count=0;inventory_capped=$false;exact_candidate_count=0;candidate=$null;status='owner_identity_unavailable';original_asset_proven=$false;read_only=$true;provider_writes=0;output_writes=0;publish_calls=0;airtable_operations=0}
$owner=OwnerGet ('https://graph.facebook.com/'+$version+'/'+$id+'?fields=id,username') $token
$result.owner_identity_http=$owner.status
if ($owner.ok -and [string]$owner.data.id -ceq $id) {
  $result.owner_identity_confirmed=$true
  $result.status='owner_media_history_unavailable_no_negative_proof'
  $fields='id,caption,permalink,timestamp,media_type,media_product_type'
  $url='https://graph.facebook.com/'+$version+'/'+$id+'/media?fields='+$fields+'&limit=25&since='+$dispatch.ToUnixTimeSeconds()+'&until='+$windowEnd.ToUnixTimeSeconds()
  $listing=OwnerGet $url $token
  $result.media_get_http=$listing.status
  if ($listing.ok -and $null -ne $listing.data.data) {
    $items=@($listing.data.data);$result.provider_inventory_count=$items.Count
    $result.inventory_capped=([bool]$listing.data.paging.next -or $items.Count -ge 25)
    $candidates=@($items|Where-Object {
      $stamp=Time $_.timestamp
      $_.media_type -ceq 'VIDEO' -and $_.media_product_type -ceq 'REELS' -and [string]$_.id -match '^\d{6,30}$' -and [string]$_.id -cne $container -and (ReelLink $_.permalink) -and $null -ne $stamp -and $stamp -ge $dispatch.AddSeconds(-1) -and $stamp -le $windowEnd -and (NormalizeCaption $_.caption) -ceq $expected
    })
    $result.exact_candidate_count=$candidates.Count
    $result.status=if ($result.inventory_capped) {'limited_inventory_no_uniqueness_proof'} else {'no_unique_exact_candidate_not_negative_proof'}
    if ($candidates.Count -eq 1 -and !$result.inventory_capped) {
      $hit=$candidates[0];$remoteId=[string]$hit.id
      $node=OwnerGet ('https://graph.facebook.com/'+$version+'/'+$remoteId+'?fields='+$fields) $token
      $result.exact_node_http=$node.status
      $result.status='candidate_node_unconfirmed'
      if ($node.ok -and [string]$node.data.id -ceq $remoteId -and (Time $node.data.timestamp) -eq (Time $hit.timestamp) -and [string]$node.data.permalink -ceq [string]$hit.permalink -and $node.data.media_type -ceq 'VIDEO' -and $node.data.media_product_type -ceq 'REELS' -and (NormalizeCaption $node.data.caption) -ceq $expected) {
        $result.candidate=@{public_media_id=$remoteId;permalink=[string]$hit.permalink;published_at=(Time $hit.timestamp).ToUniversalTime().ToString('o');owner_membership_verified=$true;exact_caption_match=$true;exact_node_verified=$true;source_asset_linkage_proven=$false}
        $result.status='unique_owned_public_reel_exact_caption_time_candidate_asset_unproven'
      }
    }
  }
}
$result['source_get_calls']=$script:sourceGets;$result['source_response_bytes']=$script:sourceBytes;$result['provider_get_calls']=$script:providerGets
Write-Output ('ISSUE3311_IG_OWNER_RECEIPT='+($result|ConvertTo-Json -Depth 7 -Compress))
