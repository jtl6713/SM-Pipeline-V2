$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
# Temporary owner-authorized due-only drain, never a public-post operation.
if ([DateTime]::UtcNow -gt [DateTime]::Parse('2026-12-01T06:00:00Z').ToUniversalTime()) { throw 'temporary_window_expired' }
$health = Invoke-RestMethod -Uri 'http://127.0.0.1:3350/health' -TimeoutSec 20
if ($health.ok -ne $true -or $health.studio_write_source -ne 'supabase' -or $health.studio_runner_output_read_source -ne 'supabase' -or $health.supabase_pipeline_writes -ne $true) { throw 'runner_not_supabase_authoritative' }
$envfile = Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'
function EnvValue([string]$key) {
  $line = @(Get-Content $envfile | Where-Object { $_ -match ('^\s*' + [regex]::Escape($key) + '\s*=') }) | Select-Object -Last 1
  if (-not $line) { throw 'runner_env_setting_missing' }
  return ([string]$line -split '=',2)[1].Trim().Trim('"',"'")
}
$secret = EnvValue 'PIPELINE_RUNNER_SHARED_SECRET'
$dburl = EnvValue 'SUPABASE_URL'
$dbkey = EnvValue 'SUPABASE_SERVICE_ROLE_KEY'
if ($dburl.TrimEnd('/') -ne 'https://vkwvscgisqsbuwagdvtb.supabase.co' -or -not $secret -or -not $dbkey) { throw 'canonical_target_unverified' }
$dbheaders = @{ apikey=$dbkey; Authorization=('Bearer '+$dbkey) }
$h = @{ 'X-Pipeline-Secret'=$secret }
$root = $dburl.TrimEnd('/') + '/rest/v1/platform_outputs'
$fields = 'id,airtable_record_id,output_number,content_profile_id,platform,platform_output_type,review_status,output_status,render_status,publish_status,tiktok_draft_status,auto_publish_enabled,do_not_publish,test_run_id,scheduled_post_date,published_at,platform_post_url,publish_hold_reason,error_messages,updated_at'
$owners = @{
  '3d0d5221-9e53-4513-972c-67b70963a97d'=@('https://auth.chicagoshining.com','chicago.shining')
  'aa4b857d-e588-46aa-97ba-77cdd3c25dff'=@('https://auth-la.chicagoshining.com','lashining1')
  '63c2e81b-0cd1-423d-a033-11366e69bdee'=@('https://auth-nyc.chicagoshining.com','nyshining8')
  '65e9071a-d2fd-4898-88a4-111bf8a3bfb5'=@('https://auth-miami.chicagoshining.com','miamishining')
}
$verified=@{}
foreach ($key in $owners.Keys) {
  try {
    $st=Invoke-RestMethod -Uri ($owners[$key][0]+'/tiktok/status') -TimeoutSec 20
    $verified[$key]=($st.ok -eq $true -and $st.authorized -eq $true -and ([string]$st.creator_username).TrimStart('@').ToLowerInvariant() -eq $owners[$key][1])
  } catch { $verified[$key]=$false }
  Write-Output ('exact_tt3466_owner='+$owners[$key][1]+' verified='+$verified[$key])
}
# Windows PowerShell 5.1 Invoke-RestMethod emits a JSON array as one pipeline object.
# Assignment first, then @() on the variable, normalizes both PS5.1 and PS7.
function NormalizeRows([object]$response) {
  foreach($item in $response) {
    if($item -is [array]) { foreach($nested in $item) { if($null -ne $nested) { $nested } } }
    elseif($null -ne $item) { $item }
  }
}
function ReadOne([string]$record) {
  $response=Invoke-RestMethod -Uri ($root+'?airtable_record_id=eq.'+$record+'&select='+$fields) -Headers $dbheaders -TimeoutSec 25
  $rows=@(NormalizeRows $response)
  if($rows.Count -ne 1) { throw 'canonical_read_ambiguous' }
  return $rows[0]
}
function Safe([object]$row) {
  return ($row.platform -eq 'TikTok' -and $owners.ContainsKey([string]$row.content_profile_id) -and $verified[[string]$row.content_profile_id] -eq $true -and $row.platform_output_type -in @('TikTok Video','TikTok Slideshow') -and $row.review_status -eq 'Approved' -and $row.output_status -eq 'Approved for Publishing' -and $row.auto_publish_enabled -eq $true -and $row.do_not_publish -eq $false -and -not $row.test_run_id -and -not $row.published_at -and -not $row.platform_post_url -and -not $row.publish_hold_reason -and $row.publish_status -ne 'Published' -and -not $row.error_messages.Platform_Post_ID -and -not $row.error_messages.Manual_Published_URL -and -not $row.error_messages.Replace_Transaction_ID -and $row.scheduled_post_date -and [DateTimeOffset]::Parse([string]$row.scheduled_post_date).UtcDateTime -le [DateTime]::UtcNow.AddMinutes(15))
}
function StageCall([string]$record,[string]$name,[bool]$dry) {
  if($name -notin @('ap0','ttd0','ttd1','ttd2','ttd3')) { throw 'stage_not_allowed' }
  $b=@{output_record_id=$record;extra=@{dry_run=$dry}} | ConvertTo-Json -Depth 5 -Compress
  return Invoke-RestMethod -Uri ('http://127.0.0.1:3350/stages/'+$name) -Method POST -Headers $h -Body $b -ContentType 'application/json' -TimeoutSec 230
}
function ResultLine([int]$n,[string]$stage,[object]$result) {
  $why=[string]$result.details.run.reason
  if($why -notmatch '^[a-zA-Z0-9_.:-]{0,100}$') { $why='stage_refused_or_failed' }
  Write-Output ('exact_tt3466_output='+$n+' stage='+$stage+' status='+[string]$result.status+' processed='+[string]$result.details.run.processed+' reason='+$why)
}
function Arm([object]$row) {
  if(-not (Safe $row) -or $row.error_messages.TikTok_Draft_Publish_ID -or $row.error_messages.TikTok_Draft_Delivered_At -or $row.error_messages.TikTok_Draft_Email_Sent_At) { throw 'not_initial_draft' }
  if($row.error_messages.Publish_Locked_By) {
    # Never race a currently running stage, but a stale pre-outage
    # lock is not a permanent veto. Owner explicitly accepts draft replay risk.
    if(-not $row.error_messages.Publish_Locked_At -or [DateTimeOffset]::Parse([string]$row.error_messages.Publish_Locked_At).UtcDateTime -gt [DateTime]::UtcNow.AddMinutes(-30)) { throw 'active_stage_lock' }
  }
  $bag=$row.error_messages
  if(-not $bag) { $bag=[pscustomobject]@{} }
  foreach($k in @('Publish_Locked_By','Publish_Locked_At')) { if($bag.PSObject.Properties[$k]) { $bag.PSObject.Properties.Remove($k) } }
  if($bag.PSObject.Properties['TikTok_Draft_Status']) { $bag.TikTok_Draft_Status='Ready for Assets' } else { $bag | Add-Member NoteProperty TikTok_Draft_Status 'Ready for Assets' }
  $body=@{tiktok_draft_status='Ready for Assets';publish_status='Ready to Publish';publish_next_retry_at=$null;error_messages=$bag;updated_at=[DateTime]::UtcNow.ToString('o')} | ConvertTo-Json -Depth 100 -Compress
  $headers=@{apikey=$dbkey;Authorization=('Bearer '+$dbkey);Prefer='return=representation'}
  $url=$root+'?id=eq.'+$row.id+'&updated_at=eq.'+[Uri]::EscapeDataString([string]$row.updated_at)+'&platform=eq.TikTok&output_status=eq.Approved%20for%20Publishing&review_status=eq.Approved&auto_publish_enabled=eq.true&do_not_publish=eq.false&test_run_id=is.null&published_at=is.null&platform_post_url=is.null&publish_hold_reason=is.null&select=id'
  $response=Invoke-RestMethod -Uri $url -Method PATCH -Headers $headers -Body $body -ContentType 'application/json' -TimeoutSec 25
  $res=@(NormalizeRows $response)
  if($res.Count -ne 1 -or $res[0].id -ne $row.id) { throw 'arm_cas_not_committed' }
}
$cut=[Uri]::EscapeDataString([DateTime]::UtcNow.AddMinutes(15).ToString('o'))
$query=$root+'?select='+$fields+'&platform=eq.TikTok&output_status=eq.Approved%20for%20Publishing&review_status=eq.Approved&auto_publish_enabled=eq.true&do_not_publish=eq.false&test_run_id=is.null&published_at=is.null&platform_post_url=is.null&publish_hold_reason=is.null&scheduled_post_date=lte.'+$cut+'&order=scheduled_post_date.desc&limit=60'
$response=Invoke-RestMethod -Uri $query -Headers $dbheaders -TimeoutSec 25
$rows=@(NormalizeRows $response)
Write-Output ('exact_tt3466_candidates='+$rows.Count)
$started=0;$delivered=0;$emailed=0;$seen=0;$pending=@()
foreach($candidate in $rows) {
  if($seen -ge 30 -or [DateTime]::UtcNow -gt [DateTime]::Parse('2026-12-01T06:00:00Z').ToUniversalTime()) { break }
  $n=0
  try {
    $record=[string]$candidate.airtable_record_id
    if(-not [int]::TryParse([string]$candidate.output_number,[ref]$n) -or $record -notmatch '^rec[A-Za-z0-9]{14}
    $row=ReadOne $record
    if(-not (Safe $row)) { continue }
    if($row.error_messages.TikTok_Draft_Email_Sent_At) { continue }
    $seen++
    if($row.error_messages.TikTok_Draft_Publish_ID) { $pending+=@($record); continue }
    if($row.error_messages.TikTok_Draft_Delivered_At) { Write-Output ('exact_tt3466_output='+$n+' reason=delivery_receipt_without_id'); continue }
    if($row.platform_output_type -eq 'TikTok Video' -and $row.render_status -ne 'Rendered') { continue }
    if($row.platform_output_type -eq 'TikTok Slideshow' -and $row.render_status -ne 'Native Photo Route') { continue }
    if($row.tiktok_draft_status -ne 'Ready for Delivery') {
      Arm $row
      if($row.platform_output_type -eq 'TikTok Video') {
        $prep=StageCall $record 'ap0' $false
        ResultLine $n 'ap0' $prep
      }
      $prep=StageCall $record 'ttd0' $false
      ResultLine $n 'ttd0' $prep
    }
    $row=ReadOne $record
    if(-not (Safe $row) -or $row.tiktok_draft_status -ne 'Ready for Delivery' -or $row.error_messages.TikTok_Draft_Publish_ID) { Write-Output ('exact_tt3466_output='+$n+' reason=not_prepared'); continue }
    $init=StageCall $record 'ttd1' $false
    ResultLine $n 'ttd1' $init
    $row=ReadOne $record
    if($row.error_messages.TikTok_Draft_Publish_ID) { $started++; $pending+=@($record) }
    # Do not retry a provider init within the same pass.
  } catch {
    Write-Output ('exact_tt3466_output='+$n+' reason=stage_or_transport_exception type='+$_.Exception.GetType().Name+' line='+$_.InvocationInfo.ScriptLineNumber)
  }
}
foreach($record in ($pending | Select-Object -Unique)) {
  try {
    $row=ReadOne $record
    $n=[int]$row.output_number
    if(-not (Safe $row) -or -not $row.error_messages.TikTok_Draft_Publish_ID) { continue }
    if(-not $row.error_messages.TikTok_Draft_Delivered_At) {
      $poll=StageCall $record 'ttd2' $false
      ResultLine $n 'ttd2' $poll
      $row=ReadOne $record
    }
    if($row.error_messages.TikTok_Draft_Delivered_At) {
      $delivered++
      if(-not $row.error_messages.TikTok_Draft_Email_Sent_At) {
        $email=StageCall $record 'ttd3' $false
        ResultLine $n 'ttd3' $email
        $row=ReadOne $record
      }
      if($row.error_messages.TikTok_Draft_Email_Sent_At) { $emailed++ }
    }
  } catch { Write-Output ('exact_tt3466_record='+$record+' reason=continuation_exception type='+$_.Exception.GetType().Name+' line='+$_.InvocationInfo.ScriptLineNumber) }
}
Write-Output ('exact_tt3466_summary scanned='+$seen+' initialized='+$started+' delivered='+$delivered+' emailed='+$emailed)
) { Write-Output 'exact_tt3466_candidate_invalid'; continue }
    $row=ReadOne $record
    if(-not (Safe $row)) { continue }
    if($row.error_messages.TikTok_Draft_Email_Sent_At) { continue }
    $seen++
    if($row.error_messages.TikTok_Draft_Publish_ID) { $pending+=@($record); continue }
    if($row.error_messages.TikTok_Draft_Delivered_At) { Write-Output ('exact_tt3466_output='+$n+' reason=delivery_receipt_without_id'); continue }
    if($row.platform_output_type -eq 'TikTok Video' -and $row.render_status -ne 'Rendered') { continue }
    if($row.platform_output_type -eq 'TikTok Slideshow' -and $row.render_status -ne 'Native Photo Route') { continue }
    if($row.tiktok_draft_status -ne 'Ready for Delivery') {
      Arm $row
      if($row.platform_output_type -eq 'TikTok Video') {
        $prep=StageCall $record 'ap0' $false
        ResultLine $n 'ap0' $prep
      }
      $prep=StageCall $record 'ttd0' $false
      ResultLine $n 'ttd0' $prep
    }
    $row=ReadOne $record
    if(-not (Safe $row) -or $row.tiktok_draft_status -ne 'Ready for Delivery' -or $row.error_messages.TikTok_Draft_Publish_ID) { Write-Output ('exact_tt3466_output='+$n+' reason=not_prepared'); continue }
    $init=StageCall $record 'ttd1' $false
    ResultLine $n 'ttd1' $init
    $row=ReadOne $record
    if($row.error_messages.TikTok_Draft_Publish_ID) { $started++; $pending+=@($record) }
    # Do not retry a provider init within the same pass.
  } catch {
    Write-Output ('exact_tt3466_output='+$n+' reason=stage_or_transport_exception')
  }
}
foreach($record in ($pending | Select-Object -Unique)) {
  try {
    $row=ReadOne $record
    $n=[int]$row.output_number
    if(-not (Safe $row) -or -not $row.error_messages.TikTok_Draft_Publish_ID) { continue }
    if(-not $row.error_messages.TikTok_Draft_Delivered_At) {
      $poll=StageCall $record 'ttd2' $false
      ResultLine $n 'ttd2' $poll
      $row=ReadOne $record
    }
    if($row.error_messages.TikTok_Draft_Delivered_At) {
      $delivered++
      if(-not $row.error_messages.TikTok_Draft_Email_Sent_At) {
        $email=StageCall $record 'ttd3' $false
        ResultLine $n 'ttd3' $email
        $row=ReadOne $record
      }
      if($row.error_messages.TikTok_Draft_Email_Sent_At) { $emailed++ }
    }
  } catch { Write-Output ('exact_tt3466_record='+$record+' reason=continuation_exception') }
}
Write-Output ('exact_tt3466_summary scanned='+$seen+' initialized='+$started+' delivered='+$delivered+' emailed='+$emailed)
