$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Emit($o){Write-Output ('HOME_PD_PULSE='+((($o|ConvertTo-Json -Compress -Depth 6)|Out-String).Trim()))}
function SupaGet($path){
 $tmp=Join-Path $env:TEMP ('sb-'+[guid]::NewGuid().ToString('n')+'.json')
 $code=curl.exe -sS --max-time 30 -o $tmp -w '%{http_code}' -H ('apikey: '+$k) -H ('Authorization: Bearer '+$k) -H 'Accept: application/json' ($sb+$path)
 if([int]$code -lt 200 -or [int]$code -ge 300){throw ('sb_'+$code)}
 $txt=[string](Get-Content -LiteralPath $tmp -Raw);Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
 if(-not $txt){return @()};$d=$txt|ConvertFrom-Json;if($null -eq $d){return @()};if($d -is [System.Array]){return @($d)};return @($d)
}
function PatchJson($id,$obj){
 $tmp=Join-Path $env:TEMP ('patch-'+[guid]::NewGuid().ToString('n')+'.json')
 [IO.File]::WriteAllText($tmp,($obj|ConvertTo-Json -Compress -Depth 20))
 $code=curl.exe -sS --max-time 45 -o (Join-Path $env:TEMP 'patch-out.json') -w '%{http_code}' -X PATCH ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -H ('apikey: '+$k) -H ('Authorization: Bearer '+$k) -H 'Content-Type: application/json' -H 'Prefer: return=minimal' --data-binary ('@'+$tmp)
 Remove-Item $tmp -Force -ErrorAction SilentlyContinue
 if([int]$code -lt 200 -or [int]$code -ge 300){throw ('patch_'+$code)}
}
function Pulse($s,$id){
 $req=Join-Path $env:TEMP ('pd-'+$s+'.json');$resp=Join-Path $env:TEMP ('pdr-'+$s+'.json')
 Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline
 $c=curl.exe -sS --max-time 220 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$s) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req)
 $b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''}
 @{stage=$s;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value}
}
function Arm($id,$note,$extra){
 $row=(SupaGet ('/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=error_messages,publish_asset_url,final_file_url&limit=1'))[0]
 $bag=Bag $row;$asset=[string]$row.publish_asset_url;if(-not $asset){$asset=[string]$row.final_file_url};
 $bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Publish_Attempt_Count=0
 $bag.Studio_Publish_Dispatch_Note=$note;$bag.Publish_Method='Automated'
 if($asset -match '^https://media\.chicagoshining\.com/'){$bag.Publish_Asset_URL=$asset}
 if($extra){foreach($p in $extra.GetEnumerator()){$bag[$p.Key]=$p.Value}}
 $body=@{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_method='Automated';publish_retry_eligible=$true;do_not_publish=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}
 if($asset){$body.publish_asset_url=$asset}
 PatchJson $id $body
}
$due=(Get-Date).ToUniversalTime().ToString('o')
$types='Instagram%20Story,YouTube%20Short,TikTok%20Video,Instagram%20Carousel,Instagram%20Reel,Facebook%20Reel,Facebook%20Photo%20Set'
$q='/rest/v1/platform_outputs?test_run_id=is.null&do_not_publish=eq.false&published_at=is.null&platform_post_url=is.null&output_status=eq.Approved%20for%20Publishing&review_status=eq.Approved&publish_hold_reason=is.null&scheduled_post_date=lt.'+[uri]::EscapeDataString($due)+'&publish_status=not.in.(Published,Failed)&platform_output_type=in.('+$types+')&order=scheduled_post_date.asc&limit=10&select=output_number,airtable_record_id,platform_output_type,publish_status,tiktok_draft_status,error_messages,publish_asset_url,final_file_url'
$rows=@(SupaGet $q);$out=[Collections.Generic.List[object]]::new()
foreach($row in $rows){
 $id=[string]$row.airtable_record_id;$n=[int]$row.output_number;$type=[string]$row.platform_output_type
 if(-not $id){continue}
 $bag=Bag $row;$ytid=[string]$bag.YouTube_Video_ID;$em=[string]$bag.Publish_Error_Message
 $stage=[string]$bag.Publish_Error_Stage;$ytjob=[string]$bag.YouTube_Upload_Job_ID;if(-not $ytjob){$ytjob=[string]$bag.YT_Upload_Job_ID}
 $arm=if($bag.Studio_Past_Due_Proactive_Arm_Heal_v1){[string]$bag.Studio_Past_Due_Proactive_Arm_Heal_v1.arm}else{''}
 if($stage -match '^(ASSET_DURATION|TIKTOK_9X16_REQUIRED|FB_STORY_NO_MEDIA|AP1_IGS_PUBLISHED_UNVERIFIED|RESCUE_SKIP)$' -or $em -match 'reports PUBLISHED[\s\S]*not confirmed|skipped:' -or $arm -match 'safety_hold|still_only|asset_hold' -or ($type -eq 'TikTok Video' -and [string]$row.tiktok_draft_status -match 'Draft Delivered')){[void]$out.Add(@{n=$n;skip='hold'});continue}
 if($type -eq 'YouTube Short' -and $ytjob){[void]$out.Add(@{n=$n;skip='yt_job'});continue}
 if($type -eq 'YouTube Short' -and $ytid -match '^[A-Za-z0-9_-]{6,}$'){
  $bag.Platform_Post_ID=$ytid;$bag.Platform_Post_URL=('https://youtube.com/shorts/'+$ytid)
  $bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Studio_Publish_Dispatch_Note='pd:yt-id'
  $now=(Get-Date).ToUniversalTime().ToString('o')
  PatchJson $id @{publish_status='Published';output_status='Published';published_at=$now;platform_post_url=$bag.Platform_Post_URL;auto_publish_enabled=$false;updated_at=$now;error_messages=$bag}
  [void]$out.Add(@{n=$n;action='yt_stamp';ytid=$ytid});continue
 }
 try{
  if($type -eq 'Facebook Reel'){
   $asset=[string]$row.publish_asset_url;if(-not $asset){$asset=[string]$row.final_file_url};if(-not $asset){$asset=[string]$bag.FB_Slideshow_Public_URL}
   Arm $id ('pd:'+$type) @{FB_Slideshow_Status='Video Ready';FB_Slideshow_Public_URL=$asset}
   [void]$out.Add(@{n=$n;pulse=(Pulse 'fbs3' $id)})
  }elseif($type -eq 'Instagram Reel'){
   Arm $id ('pd:'+$type) $null;[void]$out.Add(@{n=$n;pulse=(Pulse 'ap1_ig' $id)})
  }elseif($type -eq 'Instagram Story'){
   Arm $id ('pd:'+$type) $null;$cid=[string]$bag.IG_Story_Container_ID
   if($cid){[void]$out.Add(@{n=$n;pulse=(Pulse 'ap1_igs_poll' $id)})}else{[void]$out.Add(@{n=$n;pulse=(Pulse 'ap1_igs' $id)})}
  }elseif($type -eq 'YouTube Short'){
   Arm $id ('pd:'+$type) $null;[void]$out.Add(@{n=$n;pulse=(Pulse 'yt0' $id)})
  }elseif($type -eq 'TikTok Video'){
   Arm $id ('pd:'+$type) $null
   $draft=[string]$row.tiktok_draft_status;$inbox=[string]$bag.TikTok_Draft_Publish_ID
   $st=if($draft -match 'Processing' -and $inbox){'ttd2'}elseif($draft -match 'Ready for Delivery|Initializing'){'ttd1'}else{'ttd0'}
   [void]$out.Add(@{n=$n;pulse=(Pulse $st $id)})
  }elseif($type -eq 'Facebook Photo Set'){
   $pids=[string]$bag.FB_Photo_IDs_JSON;if(-not $pids){$pids=[string]$bag.FB_Photo_IDs}
   if($pids -match '\d{10,}'){Arm $id ('pd:fb2') @{Image_Output_Selected=$true;FB_Publish_Status='Photo Media Ready';FB_Photo_IDs_JSON=$pids};[void]$out.Add(@{n=$n;pulse=(Pulse 'fb2' $id)})}
   else{Arm $id ('pd:fb0') @{Image_Output_Selected=$true;FB_Publish_Status='Ready for Assets'};[void]$out.Add(@{n=$n;pulse=(Pulse 'fb0' $id)})}
  }elseif($type -eq 'Instagram Carousel'){
   Arm $id ('pd:'+$type) $null;[void]$out.Add(@{n=$n;p0=(Pulse 'ap0c' $id)});sleep 5;[void]$out.Add(@{n=$n;p1=(Pulse 'ap1c' $id)})
  }
 }catch{[void]$out.Add(@{n=$n;err=[string]$_.Exception.Message})}
 sleep 2
}
Emit @{ok=$true;count=$out.Count;results=@($out.ToArray())}
