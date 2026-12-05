# #4038 exact saved Facebook Reel session. GET only; no new upload or retry authorization.
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$proofStep='runner_health'
$r=[ordered]@{output=11011;read_only=$true;owner_verified=$false;provider_get_calls=0;provider_writes=0;output_writes=0;retry_authorized=$false;video_id='1195650126128785';video_status='';upload_phase='';processing_phase='';publishing_phase='';has_permalink=$false;reason='unverified'}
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
  if($r.provider_get_calls -gt 2){throw 'read_budget_exceeded'}
  if($path -ne 'me' -and $path -ne '1195650126128785'){throw 'unexpected_graph_path'}
  $query=($params.Keys|Sort-Object|ForEach-Object{[uri]::EscapeDataString([string]$_)+'='+[uri]::EscapeDataString([string]$params[$_])}) -join '&'
  return Invoke-RestMethod ('https://graph.facebook.com/'+$version+'/'+$path+'?'+$query) -Method Get -Headers @{Authorization=('Bearer '+$secret);Accept='application/json'} -TimeoutSec 30 -MaximumRedirection 0
}
try {
  $health=Invoke-RestMethod 'http://127.0.0.1:3350/health' -Method Get -TimeoutSec 20
  if($health.ok -ne $true -or $health.studio_write_source -ne 'supabase' -or $health.supabase_pipeline_writes -ne $true){throw 'source_unverified'}
  $proofStep='runner_env'
  $envfile=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'
  $url=(Read-EnvValue 'SUPABASE_URL').TrimEnd('/');$key=Read-EnvValue 'SUPABASE_SERVICE_ROLE_KEY'
  if($url -ne 'https://vkwvscgisqsbuwagdvtb.supabase.co' -or -not $key){throw 'source_unverified'}
  $proofStep='output_read'
  $h=@{apikey=$key;Authorization=('Bearer '+$key)}
  $q='/rest/v1/platform_outputs?output_number=eq.11011&select=output_number,airtable_record_id,content_profile_id,platform,platform_output_type,output_title,render_status,publish_retry_eligible,output_caption,output_hashtags,review_status,output_status,publish_status,auto_publish_enabled,do_not_publish,published_at,platform_post_url,scheduled_post_date,error_messages&limit=2'
  $rows=@(Invoke-RestMethod ($url+$q) -Headers $h -Method Get -TimeoutSec 20)
  if($rows.Count -ne 1){throw 'row_identity'}
  $o=$rows[0]
  if($o.airtable_record_id -ne 'recxN5xY70EiEsiNN' -or $o.platform -ne 'Facebook' -or $o.platform_output_type -ne 'Facebook Reel' -or $o.output_title -ne 'Washington Square Arch Symbols' -or $o.render_status -ne 'Rendered' -or $o.publish_retry_eligible -ne $true -or $o.review_status -ne 'Approved' -or $o.output_status -ne 'Approved for Publishing' -or $o.publish_status -ne 'Failed' -or $o.do_not_publish -ne $false -or $o.auto_publish_enabled -ne $true -or $o.published_at -or $o.platform_post_url -or $o.error_messages.FB_Slideshow_Meta_Video_ID -ne '1195650126128785' -or $o.error_messages.Publish_Error_Stage -ne 'FBS3_FINISH' -or $o.error_messages.FB_Slideshow_Attempt_Count -ne 1 -or $o.error_messages.Publish_Locked_By){throw 'row_drift'}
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
  $r.video_status=[string]$remote.status.video_status
  $r.upload_phase=[string]$remote.status.uploading_phase.status
  $r.processing_phase=[string]$remote.status.processing_phase.status
  $r.publishing_phase=[string]$remote.status.publishing_phase.status
  $r.has_permalink=[bool]$remote.permalink_url
  $r.reason=if($r.publishing_phase -eq 'complete'){'existing_session_published_reconcile_only'}elseif($r.publishing_phase -in @('not_started','error') -and -not $r.has_permalink){'existing_session_requires_reviewed_resume'}else{'provider_outcome_unresolved_no_retry'}
}catch{
  $r.reason='owner_or_session_unavailable_no_retry'
  $r['failed_step']=$proofStep
  $r['error_type']=$_.Exception.GetType().Name
  $known=@('source_unverified','missing_runner_config','row_identity','row_drift','profile_drift','settings_incomplete','settings_shape_invalid','duplicate_setting','owner_config_unavailable','owner_identity_unverified','remote_identity_unverified','read_budget_exceeded','unexpected_graph_path')
  $r['failure_code']=if($_.Exception.Message -in $known){$_.Exception.Message}else{'transport_or_runtime_failure'}
}
Write-Output ('FB11011_STATUS='+($r|ConvertTo-Json -Compress -Depth 5))
