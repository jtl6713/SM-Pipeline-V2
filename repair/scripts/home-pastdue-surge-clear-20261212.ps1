$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET'
$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Snap($id){
  $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=output_number,publish_status,published_at,platform_post_url,tiktok_draft_status,fb_publish_status,ig_carousel_status,scheduled_post_date,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0]
  @{n=$row.output_number;ps=$row.publish_status;pub=$row.published_at;url=$row.platform_post_url;tt=$row.tiktok_draft_status;fb=$row.fb_publish_status;igc=$row.ig_carousel_status;due=$row.scheduled_post_date;media=[string]$row.error_messages.Platform_Media_ID;ytid=[string]$row.error_messages.YouTube_Video_ID;note=[string]$row.error_messages.Studio_Publish_Dispatch_Note;err=[string]$row.error_messages.Publish_Error_Message}
}
function PatchBag($id,$fields,$extra){
  $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0]
  $bag=Bag $row;if($extra){foreach($p in $extra.GetEnumerator()){if($null -eq $p.Value){$bag.Remove($p.Key)}else{$bag[$p.Key]=$p.Value}}}
  $body=$fields.Clone();$body.error_messages=$bag;$body.updated_at=(Get-Date).ToUniversalTime().ToString('o')
  $null=Invoke-RestMethod -Method Patch -Uri ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Body ($body|ConvertTo-Json -Compress -Depth 22) -TimeoutSec 45
}
function Pulse($s,$id,$n){
  $req=Join-Path $env:TEMP ("pdsurge-$n-$s.json");$resp=Join-Path $env:TEMP ("pdsurger-$n-$s.json")
  Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline
  $c=curl.exe -sS --max-time 240 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$s) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req)
  $b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''}
  @{n=$n;stage=$s;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value}
}
function Cdn($row,$bag){
  foreach($u in @([string]$row.publish_asset_url,[string]$row.studio_preview_url,[string]$bag.Publish_Asset_URL,[string]$bag.Studio_Preview_URL,[string]$bag.Selected_Clip_1_URL,[string]$bag.FB_Slideshow_Public_URL)){
    if($u -match '^https://media\.chicagoshining\.com/'){return $u}
  }
  return ''
}
function SettingVal($name){
  $rows=@(Invoke-RestMethod ($sb+'/rest/v1/engagement_settings?select=v:payload->>Setting_Value&payload->>Setting_Name=eq.'+[uri]::EscapeDataString($name)+'&payload->>source=eq.pipeline&payload->Active=eq.true&limit=3') -Headers $hr -TimeoutSec 20)
  foreach($r in $rows){$v=[string]$r.v;if($v){return $v.Trim()}};return ''
}
function FbStoryGraph($id,$n,$px){
  $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=publish_status,published_at,platform_post_url,publish_asset_url,studio_preview_url,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0]
  if($row.published_at -or $row.platform_post_url){return @{n=$n;skip='already_live'}}
  $bag=Bag $row;$cdn=Cdn $row $bag;if(-not $cdn){return @{n=$n;err='no_cdn'}}
  if([string]$bag.Platform_Media_ID -match '^\d{6,}$'){return @{n=$n;skip='has_media';media=[string]$bag.Platform_Media_ID}}
  $page=SettingVal ($px+'FACEBOOK_PAGE_ID');$token=SettingVal ($px+'FACEBOOK_PAGE_ACCESS_TOKEN')
  if(-not $page -or -not $token){$page=SettingVal 'FACEBOOK_PAGE_ID';$token=SettingVal 'FACEBOOK_PAGE_ACCESS_TOKEN'}
  $ver=SettingVal 'FACEBOOK_GRAPH_API_VERSION';if(-not $ver){$ver='v25.0'}
  if(-not $page -or -not $token){return @{n=$n;err='no_fb_settings';px=$px}}
  $su='https://graph.facebook.com/'+$ver+'/'+$page+'/video_stories'
  $start=Invoke-RestMethod $su -Method Post -Body @{upload_phase='start';access_token=$token} -TimeoutSec 60
  $vid=[string]$start.video_id;$uurl=[string]$start.upload_url;if(-not $vid -or -not $uurl){return @{n=$n;err='start_fail'}}
  $bag.Platform_Media_ID=$vid;$bag.Publish_Asset_URL=$cdn;$bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Studio_Publish_Dispatch_Note='home-pd-surge: FB-STORY-GRAPH start'
  PatchBag $id @{publish_status='Publishing';auto_publish_enabled=$true;publish_asset_url=$cdn} $bag
  $mp4=Join-Path $env:TEMP ('pdsurge-story-'+$n+'.mp4')
  $dl=curl.exe -sS --max-time 180 -L -o $mp4 -w '%{http_code}' -A 'chicagoshining-studio-api/publish-dispatch' $cdn
  if([int]$dl -lt 200 -or [int]$dl -ge 300){return @{n=$n;err=('cdn_'+$dl);media=$vid}}
  $up=curl.exe -sS --max-time 240 -o (Join-Path $env:TEMP 'pdsurge-up.json') -w '%{http_code}' -X POST $uurl -H ('Authorization: OAuth '+$token) -H 'offset: 0' -H ('file_size: '+((Get-Item $mp4).Length)) -H 'Content-Type: application/octet-stream' --data-binary ('@'+$mp4)
  Remove-Item $mp4 -Force -ErrorAction SilentlyContinue
  if([int]$up -lt 200 -or [int]$up -ge 300){return @{n=$n;err=('up_'+$up);media=$vid}}
  $fin=Invoke-RestMethod $su -Method Post -Body @{upload_phase='finish';video_id=$vid;access_token=$token} -TimeoutSec 90
  $post=[string]$fin.post_id;if($fin.success -ne $true -or $post -notmatch '^\d{6,30}$'){return @{n=$n;err='finish';media=$vid}}
  $bag.Platform_Post_ID=$post;$bag.Platform_Media_ID=$vid;$bag.FB_Publish_Status='Published';$bag.Auto_Publish_Enabled=$false;$bag.Studio_Publish_Dispatch_Note='home-pd-surge: FB-STORY-GRAPH published'
  $now=(Get-Date).ToUniversalTime().ToString('o')
  PatchBag $id @{publish_status='Published';output_status='Published';fb_publish_status='Published';published_at=$now;auto_publish_enabled=$false;publish_retry_eligible=$false} $bag
  @{n=$n;action='published';post=$post;media=$vid}
}
function Rebook24($id,$n,$stage,$msg){
  $due=(Get-Date).ToUniversalTime().AddHours(24).ToString('o')
  PatchBag $id @{publish_status='Ready to Schedule';publish_retry_eligible=$false;scheduled_post_date=$due;studio_scheduled_at=$due} @{Publish_Error_Stage=$stage;Publish_Error_Message=$msg;Studio_Publish_Dispatch_Note='home-pd-surge: asset hold rebook +24h'}
  @{n=$n;action='rebook_24h';due=$due}
}
# Inventory snapshot 2026-12-12 ~30 Home Past Due + Failed 11281.
$tips=@(
  @{n=11055;id='recJewzDmRXvvG6NV';kind='fb3'},
  @{n=11786;id='recSznfOeRStlv1gX';kind='igs_poll'},
  @{n=11713;id='receQztYUxzHd6ie7';kind='tt'},
  @{n=10923;id='recTvRYm3dqAmGBmV';kind='ap0c'},
  @{n=11438;id='recGAA4VLKEwSzUOh';kind='igs_poll'},
  @{n=11615;id='reckAOGKOZmkyI6KB';kind='tt_manual'},
  @{n=11281;id='recIPUcKbblldktuo';kind='ig_ambiguous'},
  @{n=11448;id='rec7xXtqyjJ8ddQRK';kind='tt'},
  @{n=6658;id='recjqZsM6538Z1RPn';kind='yt0'},
  @{n=10908;id='recyJeY3p1mvzwAkc';kind='ap0c'},
  @{n=10927;id='recWp8jNCzQJwqwtv';kind='fb0'},
  @{n=10913;id='rec1BewHcybr0BJan';kind='fb3'},
  @{n=11623;id='recjQC1GhhrCIWSV3';kind='fb_story';px=''},
  @{n=11661;id='recMJTPQSfpMG5exw';kind='igs'},
  @{n=7499;id='rec6nqSvLmD2pkrVU';kind='yt0'},
  @{n=8755;id='recLzmW6bd8dsxEeS';kind='tt'},
  @{n=7207;id='recX5A63p3Wy4bqud';kind='igs_poll'},
  @{n=8312;id='rec03OMjZAECT0vVD';kind='igs'},
  @{n=5395;id='recnNoZEqleSxcbTj';kind='fb_story';px=''},
  @{n=8963;id='rec90CSWQQdQqnYIU';kind='yt0'},
  @{n=9889;id='reccouoKE4lkxSMVK';kind='igs'},
  @{n=8475;id='recig0wUpCDJa2UrH';kind='fb_story';px=''},
  @{n=11148;id='recIcVOvE8t1vDCLp';kind='igs'},
  @{n=10933;id='recpNgk759lcSXktf';kind='rebook';stage='approved_manifest_source_invalid';msg='FB0 approved_manifest_source_invalid; rebook +24h'},
  @{n=11614;id='recyyvHzwr7DyYfxx';kind='ig_poll'},
  @{n=10052;id='rectj0ibQWFZZ5p8n';kind='rebook';stage='native_ig_gallery_manifest_incomplete';msg='IG Carousel native_ig_gallery_manifest_incomplete; rebook +24h'},
  @{n=11047;id='recc8scTqx6IurOL6';kind='rebook';stage='native_ig_gallery_manifest_incomplete';msg='IG Carousel native_ig_gallery_manifest_incomplete; rebook +24h'},
  @{n=6836;id='recV35BgP7mGHiTki';kind='fb_reel'},
  @{n=11099;id='recwNe5yigJMjJGGF';kind='ap0c'},
  @{n=6840;id='recgKmPqyK2ifCvLV';kind='fb_story';px=''}
)
$out=New-Object System.Collections.Generic.List[object]
foreach($t in $tips){
  [void]$out.Add(@{n=$t.n;before=(Snap $t.id)})
  $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$t.id+'&select=published_at,platform_post_url,publish_status,publish_asset_url,studio_preview_url,final_file_url,tiktok_draft_status,fb_publish_status,error_messages&limit=1') -Headers $hr -TimeoutSec 25)[0]
  if($row.published_at -or $row.platform_post_url){[void]$out.Add(@{n=$t.n;skip='already_live'});continue}
  try{
    $bag=Bag $row;$cdn=Cdn $row $bag
    if($t.kind -eq 'rebook'){
      [void]$out.Add((Rebook24 $t.id $t.n $t.stage $t.msg))
    }elseif($t.kind -eq 'tt_manual'){
      # NEVER stamp Published before inbox URL entry.
      $email=[string]$bag.TikTok_Draft_Email_Sent_At;if(-not $email){$email=(Get-Date).ToUniversalTime().ToString('o')}
      PatchBag $t.id @{publish_status='Manual Publish Required';tiktok_draft_status='Draft Delivered - Manual Action Required';publish_retry_eligible=$false} @{TikTok_Draft_Email_Sent_At=$email;TikTok_Draft_Status='Draft Delivered - Manual Action Required';Manual_Completion_Status='Required';Studio_Publish_Dispatch_Note='home-pd-surge: TT Draft Delivered -> Manual Publish Required (await URL)'}
      [void]$out.Add(@{n=$t.n;action='tt_manual_park'})
    }elseif($t.kind -eq 'ig_ambiguous'){
      # Poll existing media_id first - do not Graph-create a duplicate.
      $media=[string]$bag.Platform_Media_ID
      if($media -and ([string]$bag.Studio_Publish_Dispatch_Note -notmatch 'IG_REEL_AMBIGUOUS_RECONCILE')){
        if(-not $cdn){$cdn=[string]$row.studio_preview_url}
        PatchBag $t.id @{publish_status='Publishing';publish_retry_eligible=$true;publish_next_retry_at=$null;auto_publish_enabled=$true} @{Platform_Media_ID=$media;Manual_Fallback_Required=$false;Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='IG_REEL_AMBIGUOUS_RECONCILE: poll existing media_id (no Graph create)'}
        [void]$out.Add((Pulse 'ap1_ig' $t.id $t.n))
        Start-Sleep -Seconds 4
        $afterPoll=Snap $t.id
        if($afterPoll.pub -or $afterPoll.url -or $afterPoll.ps -eq 'Published'){[void]$out.Add(@{n=$t.n;action='reconciled_live';after=$afterPoll});[void]$out.Add(@{n=$t.n;after=$afterPoll});continue}
      }
      # Confirmed ERROR path: clear media once, arm CDN, one create.
      if(-not $cdn){$cdn=[string]$row.studio_preview_url}
      PatchBag $t.id @{publish_status='Ready to Publish';publish_retry_eligible=$true;auto_publish_enabled=$true;publish_asset_url=$cdn} @{Platform_Media_ID='';Manual_Fallback_Required=$false;Publish_Error_Stage='';Publish_Error_Message='';Publish_Asset_URL=$cdn;Studio_Publish_Dispatch_Note='IG_REEL_AMBIGUOUS_REQUEUE: cleared ERROR media_id; one CDN create'}
      [void]$out.Add((Pulse 'ap1_ig' $t.id $t.n))
    }elseif($t.kind -eq 'ig_poll'){
      PatchBag $t.id @{publish_status='Publishing';publish_retry_eligible=$true;publish_next_retry_at=$null} @{Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-surge: IG Reel media_id poll'}
      [void]$out.Add((Pulse 'ap1_ig' $t.id $t.n))
    }elseif($t.kind -eq 'igs_poll'){
      PatchBag $t.id @{publish_status='Publishing';publish_retry_eligible=$true} @{IG_Story_Status='Publishing';Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-surge: AP1-IGS-POLL'}
      [void]$out.Add((Pulse 'ap1_igs' $t.id $t.n))
    }elseif($t.kind -eq 'igs'){
      if(-not $cdn){$cdn=[string]$bag.Selected_Clip_1_URL}
      if($cdn){PatchBag $t.id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;publish_asset_url=$cdn} @{Publish_Asset_URL=$cdn;IG_Story_Status='';Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-surge: AP1-IGS create'}}
      [void]$out.Add((Pulse 'ap1_igs' $t.id $t.n))
    }elseif($t.kind -eq 'ap0c'){
      PatchBag $t.id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;ig_carousel_status='Ready for Asset Prep';ig_carousel_children_ready_count=0;ig_carousel_next_retry_at=$null} @{IG_Carousel_Status='Ready for Asset Prep';Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-surge: AP0C'}
      [void]$out.Add((Pulse 'ap0c' $t.id $t.n))
    }elseif($t.kind -eq 'fb0'){
      PatchBag $t.id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;fb_publish_status='Ready for Assets';image_output_selected=$true} @{Image_Output_Selected=$true;FB_Publish_Status='Ready for Assets';Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-surge: FB0'}
      [void]$out.Add((Pulse 'fb0' $t.id $t.n))
    }elseif($t.kind -eq 'fb3'){
      PatchBag $t.id @{publish_status='Publishing';publish_retry_eligible=$true;fb_publish_status='Published Pending Finalize'} @{FB_Publish_Status='Published Pending Finalize';Studio_Publish_Dispatch_Note='home-pd-surge: FB3 finalize'}
      [void]$out.Add((Pulse 'fb3' $t.id $t.n))
    }elseif($t.kind -eq 'fb_reel'){
      if(-not $cdn){$cdn=[string]$row.final_file_url}
      PatchBag $t.id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;publish_method='Automated';publish_asset_url=$cdn} @{FB_Slideshow_Status='Video Ready';FB_Slideshow_Public_URL=$cdn;Publish_Asset_URL=$cdn;Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-surge: FBS3'}
      [void]$out.Add((Pulse 'fbs3' $t.id $t.n))
    }elseif($t.kind -eq 'fb_story'){
      [void]$out.Add((FbStoryGraph $t.id $t.n ([string]$t.px)))
    }elseif($t.kind -eq 'yt0'){
      if(-not $cdn){$cdn=[string]$row.studio_preview_url};if(-not $cdn){$cdn=[string]$row.final_file_url}
      PatchBag $t.id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;publish_method='Automated';publish_asset_url=$cdn} @{YouTube_Stage='YT0';YouTube_Video_ID='';Publish_Asset_URL=$cdn;Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-surge: YT0'}
      [void]$out.Add((Pulse 'yt0' $t.id $t.n))
    }elseif($t.kind -eq 'tt'){
      if(-not $cdn){$cdn=[string]$row.studio_preview_url}
      # NEVER stamp Published before inbox URL entry.
      PatchBag $t.id @{publish_status='Ready to Publish';tiktok_draft_status='Ready for Assets';tiktok_draft_type='Video';auto_publish_enabled=$true;publish_retry_eligible=$true;publish_asset_url=$cdn} @{TikTok_Draft_Type='Video';TikTok_Draft_Status='Ready for Assets';Publish_Asset_URL=$cdn;Publish_Error_Stage='';Publish_Error_Message='';Manual_Fallback_Required=$false;Studio_Publish_Dispatch_Note='home-pd-surge: TTD0 (no premature Published)'}
      [void]$out.Add((Pulse 'ttd0' $t.id $t.n));Start-Sleep -Seconds 3;[void]$out.Add((Pulse 'ttd1' $t.id $t.n))
    }
  }catch{[void]$out.Add(@{n=$t.n;err=[string]$_.Exception.Message})}
  Start-Sleep -Seconds 2
  [void]$out.Add(@{n=$t.n;after=(Snap $t.id)})
}
Write-Output ('HOME_PD_SURGE_CLEAR='+((@{ok=$true;results=@($out.ToArray())}|ConvertTo-Json -Compress -Depth 8)|Out-String).Trim())
