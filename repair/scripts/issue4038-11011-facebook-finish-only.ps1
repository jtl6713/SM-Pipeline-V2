#4038 exact previously approved NYC Reel: one finish on existing upload, no create or upload.
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$proofStep='runner_health'
$r=[ordered]@{output=11011;read_only=$false;owner_verified=$false;provider_get_calls=0;provider_writes=0;output_writes=0;retry_authorized=$false;claim_acquired=$false;published_verified=$false;finish_accepted=$false;video_id='1195650126128785';video_status='';upload_phase='';processing_phase='';publishing_phase='';has_permalink=$false;reason='unverified'}
function Read-EnvValue([string]$name){
  $line=@(Get-Content -LiteralPath $envfile|Where-Object{$_ -match ('^\s*'+[regex]::Escape($name)+'\s*=')}|Select-Object -Last 1)
  # Preserve the complete selected string even when PowerShell unwraps pipeline output.
  $parts=([string]$line -split '=',2)
  if($parts.Count -ne 2){throw 'missing_runner_config'}
  if($line.Count -ne 1){throw 'missing_runner_config'}
  return $parts[1].Trim().Trim('"',"'")
}
function Resolve-NycFacebookSettings($settings){
  $flat=@($settings | ForEach-Object { $_ })
  if($flat.Count -eq 0 -or $flat.Count -ge 500){throw 'settings_incomplete'}
  $cfg=@{}
  foreach($s in $flat){
    $f=$s.payload
    if($null -eq $f -or $f -is [array]){throw 'settings_shape_invalid'}
    $n=[string]$f.Setting_Name
    if([string]$f.source -eq 'pipeline' -and [string]$f.Active -eq 'true' -and $n -in @('NYC_FACEBOOK_PAGE_ID','NYC_FACEBOOK_PAGE_ACCESS_TOKEN','NYC_FACEBOOK_GRAPH_API_VERSION','FACEBOOK_GRAPH_API_VERSION')){
      if($cfg.ContainsKey($n)){throw 'duplicate_setting'}
      $cfg[$n]=([string]$f.Setting_Value).Trim()
    }
  }
  return $cfg
}
function GraphGet([string]$path,[hashtable]$params){
  $r.provider_get_calls++
  if($r.provider_get_calls -gt 9){throw 'read_budget_exceeded'}
  if($path -ne 'me' -and $path -ne '1195650126128785'){throw 'unexpected_graph_path'}
  $query=($params.Keys|Sort-Object|ForEach-Object{[uri]::EscapeDataString([string]$_)+'='+[uri]::EscapeDataString([string]$params[$_])}) -join '&'
  return Invoke-RestMethod ('https://graph.facebook.com/'+$version+'/'+$path+'?'+$query) -Method Get -Headers @{Authorization=('Bearer '+$secret);Accept='application/json'} -TimeoutSec 30 -MaximumRedirection 0
}
function PendingFinish($data){
  return ([string]$data.id -eq '1195650126128785' -and [string]$data.status.video_status -eq 'upload_complete' -and [string]$data.status.uploading_phase.status -eq 'complete' -and [string]$data.status.processing_phase.status -eq 'not_started' -and [string]$data.status.publishing_phase.status -eq 'not_started')
}
function VerifiedPublished($data){
  return ([string]$data.id -eq '1195650126128785' -and [string]$data.status.publishing_phase.status -eq 'complete' -and [bool]$data.permalink_url)
}
function CasPatch($row,[hashtable]$patch){
  if($r.output_writes -ge 3){throw 'output_write_budget'}
  $stamp=[uri]::EscapeDataString(([DateTimeOffset]::Parse([string]$row.updated_at)).ToString('o'))
  $uri=$url+'/rest/v1/platform_outputs?output_number=eq.11011&airtable_record_id=eq.recxN5xY70EiEsiNN&updated_at=eq.'+$stamp+'&select=output_number,updated_at,publish_status,platform_post_url,published_at,error_messages'
  $wh=@{apikey=$key;Authorization=('Bearer '+$key);Prefer='return=representation'}
  $r.output_writes++
  $result=Invoke-RestMethod $uri -Method Patch -Headers $wh -ContentType 'application/json' -Body ($patch|ConvertTo-Json -Compress -Depth 100) -TimeoutSec 25
  $items=@($result | ForEach-Object {$_})
  if($items.Count -ne 1 -or $items[0].output_number -ne 11011){throw 'cas_not_confirmed'}
  return $items[0]
}
function Bag($row){
  $bag=@{}
  foreach($prop in $row.error_messages.PSObject.Properties){$bag[$prop.Name]=$prop.Value}
  return $bag
}
try {
  $health=Invoke-RestMethod 'http://127.0.0.1:3350/health' -Method Get -TimeoutSec 20
  if($health.ok -ne $true -or $health.studio_write_source -ne 'supabase' -or $health.supabase_pipeline_writes -ne $true -or $health.studio_runner_output_read_source -ne 'supabase' -or $health.recovery_read_only -ne $false){throw 'source_unverified'}
  $proofStep='runner_env'
  $envfile=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'
  $url=(Read-EnvValue 'SUPABASE_URL').TrimEnd('/');$key=Read-EnvValue 'SUPABASE_SERVICE_ROLE_KEY'
  if($url -ne 'https://vkwvscgisqsbuwagdvtb.supabase.co' -or -not $key){throw 'source_unverified'}
  $proofStep='output_read'
  $h=@{apikey=$key;Authorization=('Bearer '+$key)}
  $q='/rest/v1/platform_outputs?output_number=eq.11011&select=output_number,airtable_record_id,content_profile_id,platform,platform_output_type,output_title,updated_at,publish_method,test_run_id,publish_hold_set_at,publish_hold_reason,publish_hold_released_at,studio_scheduled_at,publish_asset_url,render_status,publish_retry_eligible,output_caption,output_hashtags,review_status,output_status,publish_status,auto_publish_enabled,do_not_publish,published_at,platform_post_url,scheduled_post_date,error_messages&limit=2'
  $rows=@(Invoke-RestMethod ($url+$q) -Headers $h -Method Get -TimeoutSec 20)
  if($rows.Count -ne 1){throw 'row_identity'}
  $o=$rows[0]
  if($o.airtable_record_id -ne 'recxN5xY70EiEsiNN' -or $o.platform -ne 'Facebook' -or $o.platform_output_type -ne 'Facebook Reel' -or $o.output_title -ne 'Washington Square Arch Symbols' -or $o.render_status -ne 'Rendered' -or $o.publish_retry_eligible -ne $true -or $o.review_status -ne 'Approved' -or $o.output_status -ne 'Approved for Publishing' -or $o.publish_status -ne 'Failed' -or $o.do_not_publish -ne $false -or $o.auto_publish_enabled -ne $true -or $o.published_at -or $o.platform_post_url -or $o.error_messages.FB_Slideshow_Meta_Video_ID -ne '1195650126128785' -or $o.error_messages.Publish_Error_Stage -ne 'FBS3_FINISH' -or $o.error_messages.FB_Slideshow_Attempt_Count -ne 1 -or $o.error_messages.Publish_Locked_By){throw 'row_drift'}
  if($o.test_run_id -or $o.publish_method -ne 'Automated' -or $o.publish_hold_set_at -or $o.publish_hold_reason -or $o.error_messages.Publish_Locked_At -or $o.error_messages.Publish_Started_At -or $o.error_messages.Platform_Post_ID -or $o.error_messages.Platform_Media_ID -or $o.error_messages.Studio_Render_Review_Hold_Active -or $o.error_messages.Studio_Render_Review_Hold_ID -or $o.error_messages.Studio_Review_Hold_ID -or $o.error_messages.Studio_Review_Hold_Owner -or $o.error_messages.Studio_Render_Review_Hold_Owner -or $o.error_messages.QA_11011_Finish_Only_v1 -or $o.error_messages.FB_Slideshow_Status -ne 'Retry Pending' -or $o.error_messages.Publish_Attempt_Count -ne 1 -or $o.error_messages.Studio_Publish_Dispatch_Count -ne 1 -or $o.publish_asset_url -ne 'https://media.chicagoshining.com/publish/platform-output-11011/10-KuSibjESLTpfyfRdldMFLL3D0HOTHm.mp4'){throw 'approval_or_hold_drift'}
  $approval=$o.error_messages.SM_Factory_Supabase_Approval_Receipt
  if($approval.authority -ne 'supabase' -or $approval.request_id -ne '52f7e0a2-67a6-45a7-921f-5351435c9ab1' -or $approval.output_number -ne 11011 -or $approval.profile_record_id -ne 'recgtK8Z7eNADNtVy' -or $approval.output_record_id -ne 'recxN5xY70EiEsiNN' -or $approval.scheduled -ne $true -or $approval.published -ne $false -or [DateTimeOffset]::Parse([string]$o.scheduled_post_date) -ne [DateTimeOffset]::Parse('2026-12-05T13:35:00Z') -or [DateTimeOffset]::Parse([string]$o.studio_scheduled_at) -ne [DateTimeOffset]::Parse([string]$o.scheduled_post_date) -or [DateTimeOffset]::UtcNow -lt [DateTimeOffset]::Parse([string]$o.scheduled_post_date)){throw 'approval_receipt_drift'}
  $proofStep='profile_read'
  $p=@(Invoke-RestMethod ($url+'/rest/v1/content_profiles?id=eq.'+$o.content_profile_id+'&select=airtable_record_id,market_name,active&limit=2') -Headers $h -Method Get -TimeoutSec 20)
  if($p.Count -ne 1 -or $p[0].airtable_record_id -ne 'recgtK8Z7eNADNtVy' -or $p[0].market_name -ne 'New York City' -or $p[0].active -ne $true){throw 'profile_drift'}
  $proofStep='settings_read'
  $settings=Invoke-RestMethod ($url+'/rest/v1/engagement_settings?select=payload&limit=500') -Headers $h -Method Get -TimeoutSec 20
  if($settings.Count -ge 500){throw 'settings_incomplete'}
  $cfg=Resolve-NycFacebookSettings $settings
  $proofStep='settings_identity'
  $page=$cfg['NYC_FACEBOOK_PAGE_ID'];$secret=$cfg['NYC_FACEBOOK_PAGE_ACCESS_TOKEN']
  $version=$cfg['NYC_FACEBOOK_GRAPH_API_VERSION'];if(-not $version){$version=$cfg['FACEBOOK_GRAPH_API_VERSION']}
  if($page -notmatch '^\d{5,25}$' -or -not $secret -or $version -notmatch '^v\d+\.\d+$'){throw 'owner_config_unavailable'}
  $proofStep='owner_get'
  $me=GraphGet 'me' @{fields='id'}
  if([string]$me.id -ne $page){throw 'owner_identity_unverified'}
  $r.owner_verified=$true
  $proofStep='video_get'
  $remote=GraphGet '1195650126128785' @{fields='id,status,permalink_url,created_time'}
  if([string]$remote.id -ne '1195650126128785' -or -not $remote.status){throw 'remote_identity_unverified'}
  $proofStep='exact_provider_precondition'
  if(-not (PendingFinish $remote)){throw 'provider_phase_changed_no_write'}
  $desc=([string]$o.output_caption).Trim()
  $tags=([string]$o.output_hashtags).Trim()
  if($tags){$desc=($desc+"`n`n"+$tags).Trim()}
  if(-not $desc -or $desc.Length -gt 4952){throw 'caption_invalid'}
  # Verify no other output owns this saved session.
  $dupeQuery='/rest/v1/platform_outputs?platform=eq.Facebook&output_number=neq.11011&or=(error_messages-%3E%3EFB_Slideshow_Meta_Video_ID.eq.1195650126128785,error_messages-%3E%3EPlatform_Post_ID.eq.1195650126128785)&select=output_number&limit=1'
  $dupes=Invoke-RestMethod ($url+$dupeQuery) -Headers $h -Method Get -TimeoutSec 20
  if(@($dupes | ForEach-Object {$_}).Count -ne 0){throw 'duplicate_session_owner'}
  # One exact durable compare-and-set claim; old retry selector cannot take this row.
  $nonce=[guid]::NewGuid().ToString()
  $bag=Bag $o
  $bag['QA_11011_Finish_Only_v1']=@{nonce=$nonce;state='claimed_no_replay';claimed_at=[DateTimeOffset]::UtcNow.ToString('o');video_id='1195650126128785';prior_stage=$bag.Publish_Error_Stage;prior_error=$bag.Publish_Error_Message;prior_response=$bag.FB_Slideshow_Response_JSON;proof_run=47572729283}
  $bag['Publish_Locked_By']='FBS3-11011-FINISH-ONLY'
  $bag['Publish_Locked_At']=[DateTimeOffset]::UtcNow.ToString('o')
  $bag['FB_Slideshow_Status']='Initializing Reel'
  $bag['FB_Slideshow_Attempt_Count']=2
  $bag['Publish_Attempt_Count']=2
  $bag['Studio_Publish_Dispatch_Count']=2
  $proofStep='atomic_claim'
  $claimed=CasPatch $o @{error_messages=$bag;publish_retry_eligible=$false;updated_at=[DateTimeOffset]::UtcNow.ToString('o')}
  if($claimed.error_messages.QA_11011_Finish_Only_v1.nonce -ne $nonce){throw 'claim_receipt_missing'}
  $r.claim_acquired=$true
  $proofStep='post_claim_recheck'
  $healthAgain=Invoke-RestMethod 'http://127.0.0.1:3350/health' -Method Get -TimeoutSec 20
  if($healthAgain.recovery_read_only -ne $false){throw 'runner_fenced_after_claim'}
  $remote=GraphGet '1195650126128785' @{fields='id,status,permalink_url,created_time'}
  if(-not (PendingFinish $remote)){throw 'provider_phase_changed_no_write'}
  $current=Invoke-RestMethod ($url+$q) -Headers $h -Method Get -TimeoutSec 20
  $current=@($current | ForEach-Object {$_})
  if($current.Count -ne 1 -or $current[0].error_messages.QA_11011_Finish_Only_v1.nonce -ne $nonce -or [DateTimeOffset]::Parse([string]$current[0].updated_at) -ne [DateTimeOffset]::Parse([string]$claimed.updated_at) -or $current[0].do_not_publish -ne $false -or $current[0].auto_publish_enabled -ne $true -or $current[0].publish_hold_set_at -or $current[0].publish_hold_reason -or $current[0].review_status -ne 'Approved' -or $current[0].published_at -or $current[0].platform_post_url){throw 'claim_or_hold_changed'}
  $params=@{upload_phase='finish';video_id='1195650126128785';video_state='PUBLISHED';title='Washington Square Arch Symbols';description=$desc}
  $query=($params.Keys|Sort-Object|ForEach-Object{[uri]::EscapeDataString([string]$_)+'='+[uri]::EscapeDataString([string]$params[$_])}) -join '&'
  $proofStep='single_finish'
  if($r.provider_writes -ne 0 -or -not $r.claim_acquired -or -not $r.owner_verified){throw 'finish_budget'}
  $r.provider_writes=1
  try{
    $finish=Invoke-RestMethod ('https://graph.facebook.com/'+$version+'/'+$page+'/video_reels?'+$query) -Method Post -Headers @{Authorization=('Bearer '+$secret);Accept='application/json'} -TimeoutSec 45 -MaximumRedirection 0
    $r.finish_accepted=($finish.success -eq $true)
  }catch{
    $r['finish_error_type']=$_.Exception.GetType().Name
    # Never replay an uncertain or rejected request. Only status reads follow.
  }
  $bag=Bag $claimed
  $bag['QA_11011_Finish_Only_v1']=@{nonce=$nonce;state='finish_attempted_no_replay';video_id='1195650126128785';at=[DateTimeOffset]::UtcNow.ToString('o');accepted=$r.finish_accepted;prior=$bag.QA_11011_Finish_Only_v1}
  $bag['Publish_Error_Stage']='FBS3_FINISH_VERIFY_ONLY'
  $bag['Publish_Error_Message']='Exact existing-session finish attempted; do not retry or create another video until independent publication proof.'
  $bag['FB_Slideshow_Status']='Failed'
  $bag['Publish_Locked_By']=''
  $bag['Publish_Locked_At']=$null
  $proofStep='finish_receipt'
  $receipt=CasPatch $claimed @{error_messages=$bag;publish_retry_eligible=$false;publish_next_retry_at=$null;updated_at=[DateTimeOffset]::UtcNow.ToString('o')}
  $proofStep='bounded_provider_readback'
  for($i=0;$i -lt 6;$i++){
    if($i -gt 0){Start-Sleep -Seconds 12}
    $remote=GraphGet '1195650126128785' @{fields='id,status,permalink_url,created_time'}
    $r.video_status=[string]$remote.status.video_status
    $r.upload_phase=[string]$remote.status.uploading_phase.status
    $r.processing_phase=[string]$remote.status.processing_phase.status
    $r.publishing_phase=[string]$remote.status.publishing_phase.status
    $r.has_permalink=[bool]$remote.permalink_url
    if(VerifiedPublished $remote){$r.published_verified=$true;break}
  }
  if(-not $r.published_verified){throw 'publication_not_yet_verified_no_replay'}
  $proofStep='verified_finalize'
  $bag=Bag $receipt
  $bag['QA_11011_Finish_Only_v1']=@{nonce=$nonce;state='provider_publishing_complete';verified_at=[DateTimeOffset]::UtcNow.ToString('o');video_id='1195650126128785';proof=$bag.QA_11011_Finish_Only_v1;publication_phase='complete';cover_followup='native_cover_reconciler'}
  $bag['Platform_Post_ID']='1195650126128785'
  $bag['FB_Slideshow_Status']='Published'
  $bag['Publish_Error_Stage']=''
  $bag['Publish_Error_Message']=''
  $bag['FB_Slideshow_Error_Message']=''
  $bag['FB_Slideshow_Response_JSON']='Independent exact video GET: publishing_phase complete; permalink present.'
  $bag['Publish_Started_At']=$null
  $bag['Manual_Fallback_Required']=$false
  $bag['FB_Slideshow_Last_Checked_At']=[DateTimeOffset]::UtcNow.ToString('o')
  $final=CasPatch $receipt @{error_messages=$bag;publish_status='Published';output_status='Published';fb_publish_status='Published';published_at=[DateTimeOffset]::UtcNow.ToString('o');platform_post_url='https://www.facebook.com/reel/1195650126128785/';publish_retry_eligible=$false;updated_at=[DateTimeOffset]::UtcNow.ToString('o')}
  if($final.publish_status -ne 'Published' -or -not $final.published_at -or -not $final.platform_post_url){throw 'canonical_finalize_unverified'}
  $r.reason='published_verified_and_finalized'
}catch{
  $r.reason='failed_closed_no_replay'
  $r['failed_step']=$proofStep
  $r['error_type']=$_.Exception.GetType().Name
}
Write-Output ('FB11011_FINISH='+($r|ConvertTo-Json -Compress -Depth 8))
