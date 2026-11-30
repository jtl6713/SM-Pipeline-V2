# Exact four-profile inventory readback. No provider calls, DB writes, or admission.
param([Parameter(Mandatory=$true)][string]$CohortJson)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$m=$CohortJson|ConvertFrom-Json
$targets=@($m.targets)
if($m.schema -ne '3096-historical-backlog-inventory-v1' -or $m.owner_authorization_comment -ne 7264651050 -or $targets.Count -lt 1 -or $targets.Count -gt 1000){throw 'invalid_cohort'}
if(@($targets.output|Sort-Object -Unique).Count -ne $targets.Count -or @($targets.record_id|Sort-Object -Unique).Count -ne $targets.Count){throw 'duplicate_cohort_identity'}
foreach($t in $targets){if([int]$t.output -le 0 -or $t.record_id -notmatch '^rec[A-Za-z0-9]{14}$' -or $t.profile_id -notmatch '^rec[A-Za-z0-9]{14}$'){throw 'invalid_target'}}
$h=Invoke-RestMethod 'http://127.0.0.1:3350/health' -Method Get -TimeoutSec 20
if($h.ok -ne $true -or $h.studio_write_source -ne 'supabase' -or $h.studio_runner_output_read_source -ne 'supabase'){throw 'canonical_runner_unverified'}
$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'
function EnvValue([string]$name){
  $line=@(Get-Content $ef|Where-Object{$_ -match ('^\s*'+[regex]::Escape($name)+'\s*=')}|Select-Object -Last 1)
  if($line.Count -ne 1){throw 'missing_config'}
  return ([string]$line[0] -split '=',2)[1].Trim().Trim('"',"'")
}
$su=(EnvValue 'SUPABASE_URL').TrimEnd('/')
$sk=EnvValue 'SUPABASE_SERVICE_ROLE_KEY'
if($su -ne 'https://vkwvscgisqsbuwagdvtb.supabase.co' -or -not $sk){throw 'wrong_source'}
$headers=@{apikey=$sk;Authorization=('Bearer '+$sk)}
function ReadSource([string]$path){
  if($path -notmatch '^/rest/v1/(platform_outputs|content_profiles)\?'){throw 'unexpected_read_scope'}
  return Invoke-RestMethod ($su+$path) -Headers $headers -Method Get -TimeoutSec 45
}
function Nonempty($v){return $null -ne $v -and [string]$v -ne '' -and [string]$v -ne 'null'}
function ResponsePresent($v){
 if($null -eq $v){return $false}
 if($v -is [string]){return $v.Trim() -notin @('','null','{}','[]')}
 return (ConvertTo-Json -InputObject $v -Compress -Depth 20) -notin @('null','{}','[]')
}
function Write-EvidenceFrame([string]$prefix,$value){
 $json=ConvertTo-Json -InputObject $value -Compress -Depth 8
 $bytes=[Text.Encoding]::UTF8.GetBytes($json);$stream=New-Object IO.MemoryStream
 $gzip=New-Object IO.Compression.GZipStream($stream,[IO.Compression.CompressionMode]::Compress,$true)
 try{$gzip.Write($bytes,0,$bytes.Length)}finally{$gzip.Dispose()}
 $encoded=[Convert]::ToBase64String($stream.ToArray());$stream.Dispose()
 if($encoded.Length -gt 90000){throw 'evidence_budget'}
 [Console]::WriteLine('');[Console]::WriteLine($prefix+$encoded)
}
$profiles=@(ReadSource '/rest/v1/content_profiles?select=id,airtable_record_id&limit=20')
if($profiles.Count -eq 1 -and $profiles[0] -is [array]){$profiles=@($profiles[0])}
$profileMap=@{};foreach($p in $profiles){$profileMap[[string]$p.id]=[string]$p.airtable_record_id}
$byNumber=@{};foreach($t in $targets){$byNumber[[int]$t.output]=$t}
$columns='output_number,airtable_record_id,content_profile_id,platform,platform_output_type,output_status,review_status,publish_status,publish_method,render_status,scheduled_post_date,updated_at,do_not_publish,auto_publish_enabled,publish_retry_eligible,test_run_id,publish_hold_reason,published_at,platform_post_url,publish_next_retry_at,error_messages,publish_asset_url,final_file_url,studio_preview_url,render_clip_list,creative_render_manifest,platform_publish_response,platform_publish_response_text'
$now=[DateTimeOffset]::UtcNow
$rows=@();$seen=@{}
for($i=0;$i -lt $targets.Count;$i+=50){
 $batch=@($targets[$i..([Math]::Min($i+49,$targets.Count-1))])
 $page=@(ReadSource ('/rest/v1/platform_outputs?select='+$columns+'&output_number=in.('+($batch.output -join ',')+')&limit=51'))
 if($page.Count -eq 1 -and $page[0] -is [array]){$page=@($page[0])}
 if($page.Count -ne $batch.Count){throw 'incomplete_canonical_batch'}
 foreach($r in $page){
  $n=[int]$r.output_number;$t=$byNumber[$n];$profileRecordId=$profileMap[[string]$r.content_profile_id]
  if(-not $t -or $n -notin $batch.output -or $seen.ContainsKey($n) -or $r.airtable_record_id -ne $t.record_id -or $profileRecordId -ne $t.profile_id -or $r.platform -ne $t.platform){throw 'canonical_identity_changed'}
  $seen[$n]=$true;$b=$r.error_messages
  $remote=$false
  foreach($k in @('Platform_Post_ID','Platform_Media_ID','YouTube_Video_ID','YouTube_Upload_Job_ID','IG_Carousel_Parent_Container_ID','IG_Carousel_Published_Media_ID','IG_Story_Container_ID','IG_Story_Post_ID','Instagram_Reel_Container_ID','TikTok_Draft_Publish_ID','FB_Slideshow_Meta_Video_ID','FB_Post_ID','FB_Video_ID','Manual_Published_URL')){
   if(ResponsePresent $b.$k){$remote=$true}
  }
  $rows+=@{
   output=$n;record_id=[string]$r.airtable_record_id;profile_id=$profileRecordId;platform=[string]$r.platform;output_type=[string]$r.platform_output_type
   output_status=[string]$r.output_status;review_status=[string]$r.review_status;publish_status=[string]$r.publish_status;publish_method=[string]$r.publish_method;render_status=[string]$r.render_status
   scheduled_post_date=[string]$r.scheduled_post_date;updated_at=[string]$r.updated_at;do_not_publish=$r.do_not_publish;auto_publish_enabled=$r.auto_publish_enabled;publish_retry_eligible=$r.publish_retry_eligible
   is_test=(Nonempty $r.test_run_id);has_hold_reason=(Nonempty $r.publish_hold_reason);has_public_receipt=((Nonempty $r.published_at) -or (Nonempty $r.platform_post_url))
   cooldown=($null -ne $r.publish_next_retry_at -and [DateTimeOffset]::Parse([string]$r.publish_next_retry_at) -gt $now)
   lock_present=((Nonempty $b.Publish_Locked_By) -or (Nonempty $b.Publish_Locked_At));manual_required=([string]$b.Manual_Fallback_Required -eq 'true')
   quality_hold=([string]$b.SM_2618_Creative_QA_Hold.publishing_permitted -eq 'false' -or [string]$b.Studio_Render_Review_Hold_Active -in @('true','1'))
   factory_receipt=($null -ne $b.SM_Factory_Supabase_Approval_Receipt);legacy_approval=(Nonempty $b.Review_Decision_At)
   direct_media=(Nonempty $r.publish_asset_url);final_media=(Nonempty $r.final_file_url);preview_media=(Nonempty $r.studio_preview_url)
   source_manifest=($null -ne $r.render_clip_list -or $null -ne $r.creative_render_manifest);encoded_receipt=($null -ne $b.Studio_Media_Contract_Receipt_JSON)
   saved_remote_identity=$remote;response_present=((ResponsePresent $r.platform_publish_response) -or (ResponsePresent $r.platform_publish_response_text))
  }
 }
}
if($rows.Count -ne $targets.Count){throw 'canonical_readback_incomplete'}
Write-EvidenceFrame 'ISSUE3096_BULK_PLAN_READBACK=' @{read_only=$true;output_writes=0;provider_writes=0;checked_at=$now.ToString('o');rows=$rows}
