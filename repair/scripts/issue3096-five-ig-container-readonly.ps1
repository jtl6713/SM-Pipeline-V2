# #3096: five exact original Instagram carousel container reconciliations.
# GET only: no source writes, publishing, retries or schedule changes.
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$targets=@(
 @{n=8128;rid='recHQwaHW6hO38tct';profile='recpNlNn6U6eq0M9r';market='Miami';prefix='MIAMI_';stage='Children Processing';parent='';children=@('18117291578139610','18117291599139610','18117291641139610','18117291686139610');slides=@('recqIAbXtiDIGsKcS','recdDImEeekWTzf5n','recFGWuqU822HAfwg','recKtXwQ1rbYNNPWW')},
 @{n=8138;rid='recl1JDd3hoyCOQLM';profile='recgtK8Z7eNADNtVy';market='New York City';prefix='NYC_';stage='Children Processing';parent='';children=@('18134719579783117','18134719600783117','18134719636783117','18134719672783117');slides=@('recbaMnNme4TjKjpo','recBEri5MS94WYAaW','rec3VTM1iqYwZ7maG','recXcbyoTu6yhI7wj')},
 @{n=10204;rid='rec0zq77NEKd3tB6Q';profile='recgtK8Z7eNADNtVy';market='New York City';prefix='NYC_';stage='Parent Ready';parent='18131989315783117';children=@('18131988547783117','18131988574783117','18131988655783117','18131988718783117');slides=@('reclLc5SLc3XbsFCf','reclHoT35DO2c365N','recUtEjj41GjMPtgN','rec37bIjW8ArT9lti')},
 @{n=8357;rid='recSiZREAQuoicqm7';profile='recpNlNn6U6eq0M9r';market='Miami';prefix='MIAMI_';stage='Children Processing';parent='';children=@('18117284342139610','18117284369139610','18117284408139610','18117284441139610','18117284492139610','18117284531139610','18117284567139610','18117284609139610');slides=@('recHF7C3UzISabkGu','recTXdnEUNFmCCDVQ','recEOWJbi2rPwONsq','recDDC5voXbUBK63O','rec5t3ySjQmZkqJtz','recekd3v9FMLPzJ2J','recsgKXsGsISqnW6d','rec6I0tMPIdAhdx16')},
 @{n=8417;rid='recHS9wbhrIEiwNsM';profile='recgtK8Z7eNADNtVy';market='New York City';prefix='NYC_';stage='Children Processing';parent='';children=@('18134716477783117','18134716504783117','18134716543783117','18134716663783117','18134716720783117','18134716780783117','18134716840783117','18134716891783117');slides=@('recRwWOJNUkpJO4jF','recokwP47hk5761DJ','recpeYL31Vutxttih','recjZacmLmOzcjv4g','rectPlhlxcNgNNV11','recGIyES9NViuxG1h','recopBT6iuRAgtiGF','rec0m6ruCPNEzzJMG')}
)
function Assert-Target($t,$o,$p,$slides){
 if($o.output_number -ne $t.n -or $o.airtable_record_id -cne $t.rid -or $o.platform -cne 'Instagram' -or $o.platform_output_type -cne 'Instagram Carousel' -or $o.ig_carousel_status -cne $t.stage -or $o.review_status -cne 'Approved' -or $o.output_status -cne 'Approved for Publishing' -or $o.published_at -or $o.platform_post_url -or $o.do_not_publish -ne $false -or $o.publish_hold_reason -or $o.test_run_id -or [string]$o.error_messages.IG_Carousel_Parent_Container_ID -cne $t.parent){throw 'output_state_drift'}
 if($p.id -ne $o.content_profile_id -or $p.airtable_record_id -cne $t.profile -or $p.market_name -cne $t.market){throw 'profile_ownership_drift'}
 if(@($slides).Count -ne @($t.children).Count){throw 'slide_count_drift'}
 for($i=0;$i -lt @($t.children).Count;$i++){
   $s=$slides[$i]
   if($s.current_order -ne ($i+1) -or $s.airtable_record_id -cne $t.slides[$i] -or $s.ig_child_container_id -cne $t.children[$i] -or [string]$s.fields.'PO_Output_ID'[0] -ne [string]$t.n -or $s.fields.'Review Status' -cne 'Final Approved' -or $s.deleted_from_carousel -eq $true){throw 'slide_identity_or_approval_drift'}
 }
}
# End pure scope/identity fixture prefix.
$stage='health'
try {
 $health=Invoke-RestMethod 'http://127.0.0.1:3350/health' -Method Get -TimeoutSec 20
 if($health.ok -ne $true -or $health.studio_write_source -ne 'supabase' -or $health.studio_runner_output_read_source -ne 'supabase'){throw 'source_authority_unverified'}
 $stage='config'
 $envfile=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'
 if(-not(Test-Path $envfile)){throw 'runner_env_missing'}
 function EnvValue($name){
  $line=@(Get-Content $envfile|Where-Object{$_ -match ('^\s*'+[regex]::Escape($name)+'\s*=')}|Select-Object -Last 1)
  if($line.Count -ne 1){throw 'configuration_missing'}
  return ([string]$line[0] -split '=',2)[1].Trim().Trim('"',"'")
 }
 $base=(EnvValue 'SUPABASE_URL').TrimEnd('/')
 $key=EnvValue 'SUPABASE_SERVICE_ROLE_KEY'
 if($base -ne 'https://vkwvscgisqsbuwagdvtb.supabase.co' -or -not $key){throw 'production_identity_mismatch'}
 $headers=@{apikey=$key;Authorization=('Bearer '+$key)}
 function SourceGet([string]$path){
  if($path -notmatch '^/rest/v1/(platform_outputs|content_profiles|carousel_slides|engagement_settings)\?'){throw 'source_path_not_allowed'}
  return Invoke-RestMethod ($base+$path) -Headers $headers -Method Get -TimeoutSec 30
 }
 $stage='settings'
 $settings=@(SourceGet '/rest/v1/engagement_settings?select=payload&limit=500')
 if($settings.Count -eq 1 -and $settings[0] -is [array]){$settings=@($settings[0])}
 if($settings.Count -ge 500){throw 'settings_pagination_incomplete'}
 $config=@{}
 foreach($s in $settings){
   $v=$s.payload
   if($null -eq $v -or [string]$v.source -ne 'pipeline' -or [string]$v.Active -ne 'True'){continue}
   $name=[string]$v.Setting_Name
   if($name -match '^(MIAMI_|NYC_)(INSTAGRAM_BUSINESS_ACCOUNT_ID|META_GRAPH_API_ACCESS_TOKEN)$' -or $name -eq 'META_GRAPH_API_VERSION'){
    if($config.ContainsKey($name)){throw 'ambiguous_owner_configuration'}
    $config[$name]=[string]$v.Setting_Value
   }
 }
 $stage='version'
 $ver=[string]$config['META_GRAPH_API_VERSION']
 if($ver -notmatch '^v\d{1,2}\.\d$'){throw 'graph_version_unverified'}
 $script:gets=0
 function G([string]$id,[string]$fields,[string]$token){
  if($id -notmatch '^\d{6,30}$' -or $fields -notin @('id','id,status_code') -or -not $token){throw 'provider_identity_or_fields_invalid'}
  $script:gets++
  if($script:gets -gt 31){throw 'provider_get_budget_exceeded'}
  try {
   $res=Invoke-RestMethod ('https://graph.facebook.com/'+$ver+'/'+$id+'?fields='+$fields) -Method Get -Headers @{Authorization=('Bearer '+$token);Accept='application/json'} -TimeoutSec 20
   return @{http=200;exact_id=([string]$res.id -ceq $id);status=[string]$res.status_code}
  } catch {
   $http=0;try{$http=[int]$_.Exception.Response.StatusCode}catch{}
   return @{http=$http;exact_id=$false;status=''}
  }
 }
 # Verify every canonical output and its exact original slides before ANY provider GET.
 $verified=@()
 foreach($t in $targets){
  $stage='output-'+$t.n
  $o=@(SourceGet ('/rest/v1/platform_outputs?output_number=eq.'+$t.n+'&select=output_number,airtable_record_id,content_profile_id,platform,platform_output_type,review_status,output_status,ig_carousel_status,published_at,platform_post_url,publish_hold_reason,do_not_publish,test_run_id,error_messages&limit=2'))
  if($o.Count -eq 1 -and $o[0] -is [array]){$o=@($o[0])}
  if($o.Count -ne 1){throw 'output_count_drift'}
  $stage='profile-'+$t.n
  $p=@(SourceGet ('/rest/v1/content_profiles?id=eq.'+$o[0].content_profile_id+'&select=id,airtable_record_id,market_name&limit=2'))
  if($p.Count -eq 1 -and $p[0] -is [array]){$p=@($p[0])}
  if($p.Count -ne 1){throw 'profile_count_drift'}
  $stage='slides-'+$t.n
  $slides=@(SourceGet ('/rest/v1/carousel_slides?ig_child_container_id=in.('+($t.children -join ',')+')&select=airtable_record_id,ig_child_container_id,current_order,fields,deleted_from_carousel&order=current_order.asc&limit=12'))
  if($slides.Count -eq 1 -and $slides[0] -is [array]){$slides=@($slides[0])}
  $stage='identity-'+$t.n
  Assert-Target $t $o[0] $p[0] $slides
  $verified+= $t
 }
 $owners=@{};$results=@()
 foreach($t in $verified){
  $stage='owner-'+$t.n
  $token=[string]$config[$t.prefix+'META_GRAPH_API_ACCESS_TOKEN']
  $account=[string]$config[$t.prefix+'INSTAGRAM_BUSINESS_ACCOUNT_ID']
  if(-not $owners.ContainsKey($t.prefix)){
   $owner=G $account 'id' $token
   if($owner.http -ne 200 -or -not $owner.exact_id){throw 'owner_get_unverified'}
   $owners[$t.prefix]=$true
  }
  $stage='children-'+$t.n
  $children=@()
  foreach($id in $t.children){
   $response=G $id 'id,status_code' $token
   $children+=@{container_id=$id;http=$response.http;exact_id=$response.exact_id;status=$response.status}
  }
  $stage='parent-'+$t.n
  $parent=$null
  if($t.parent){$response=G $t.parent 'id,status_code' $token;$parent=@{container_id=$t.parent;http=$response.http;exact_id=$response.exact_id;status=$response.status}}
  $results+=@{output=$t.n;record_id=$t.rid;profile_id=$t.profile;owner_verified=$true;children=$children;parent=$parent}
 }
 $stage='report'
 if($results.Count -ne 5 -or $script:gets -ne 31){throw 'incomplete_provider_evidence'}
 $report=@{read_only=$true;provider_writes=0;output_writes=0;publish_calls=0;retry_authorized=$false;nonpublication_proved=$false;graph_gets=$script:gets;outputs=$results}
 $bytes=[Text.Encoding]::UTF8.GetBytes(($report|ConvertTo-Json -Depth 8 -Compress))
 $memory=New-Object IO.MemoryStream
 $gzip=New-Object IO.Compression.GZipStream($memory,[IO.Compression.CompressionMode]::Compress,$true)
 try{$gzip.Write($bytes,0,$bytes.Length)}finally{$gzip.Dispose()}
 try{$encoded=[Convert]::ToBase64String($memory.ToArray())}finally{$memory.Dispose()}
 [Console]::WriteLine('ISSUE3096_FIVE_IG_CONTAINER_FRAME='+$encoded)
} catch {
 # Do not print raw exception text, request headers or credentials.
 $reason=[string]$_.Exception.Message
 $safe=@{'source_authority_unverified'='source';'runner_env_missing'='env';'configuration_missing'='config';'production_identity_mismatch'='project';'settings_pagination_incomplete'='pagination';'ambiguous_owner_configuration'='duplicate-config';'graph_version_unverified'='version';'output_count_drift'='output-count';'profile_count_drift'='profile-count';'output_state_drift'='output-state';'profile_ownership_drift'='owner-state';'slide_count_drift'='slide-count';'slide_identity_or_approval_drift'='slide-state';'owner_get_unverified'='owner-get';'provider_get_budget_exceeded'='budget';'provider_identity_or_fields_invalid'='get-input';'incomplete_provider_evidence'='incomplete'}
 $code='runtime';if($safe.ContainsKey($reason)){$code=$safe[$reason]}
 [Console]::WriteLine('IG_AUDIT_FAIL='+$stage+':'+$code)
 throw 'audit_failed_closed'
}
