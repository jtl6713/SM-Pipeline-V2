$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Snap($id){$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=output_number,publish_status,published_at,platform_post_url,tiktok_draft_status,fb_publish_status,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];@{n=$row.output_number;ps=$row.publish_status;pub=$row.published_at;url=$row.platform_post_url;tt=$row.tiktok_draft_status;media=[string]$row.error_messages.Platform_Media_ID;ytid=[string]$row.error_messages.YouTube_Video_ID;note=[string]$row.error_messages.Studio_Publish_Dispatch_Note}}
function PatchBag($id,$fields,$extra){$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];$bag=Bag $row;if($extra){foreach($p in $extra.GetEnumerator()){$bag[$p.Key]=$p.Value}};$body=$fields.Clone();$body.error_messages=$bag;$body.updated_at=(Get-Date).ToUniversalTime().ToString('o');$null=Invoke-RestMethod -Method Patch -Uri ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Body ($body|ConvertTo-Json -Compress -Depth 20) -TimeoutSec 45}
function Pulse($s,$id,$n){$req=Join-Path $env:TEMP ("pdw-$n-$s.json");$resp=Join-Path $env:TEMP ("pdwr-$n-$s.json");Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline;$c=curl.exe -sS --max-time 220 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$s) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req);$b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''};@{n=$n;stage=$s;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value}}
function Cdn($row,$bag){$u=[string]$row.publish_asset_url;if($u -match '^https://media\.chicagoshining\.com/'){return $u};$u=[string]$row.studio_preview_url;if($u -match '^https://media\.chicagoshining\.com/'){return $u};$u=[string]$bag.Publish_Asset_URL;if($u -match '^https://media\.chicagoshining\.com/'){return $u};return ''}
function SettingVal($name){$rows=@(Invoke-RestMethod ($sb+'/rest/v1/engagement_settings?select=v:payload->>Setting_Value&payload->>Setting_Name=eq.'+[uri]::EscapeDataString($name)+'&payload->>source=eq.pipeline&payload->Active=eq.true&limit=3') -Headers $hr -TimeoutSec 20);foreach($r in $rows){$v=[string]$r.v;if($v){return $v.Trim()}};return ''}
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
  $bag.Platform_Media_ID=$vid;$bag.Publish_Asset_URL=$cdn;$bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Studio_Publish_Dispatch_Note='home-pd-arm-clear: FB-STORY-GRAPH start'
  PatchBag $id @{publish_status='Publishing';auto_publish_enabled=$true;publish_asset_url=$cdn} $bag
  $mp4=Join-Path $env:TEMP ('pdstory-'+$n+'.mp4')
  $dl=curl.exe -sS --max-time 180 -L -o $mp4 -w '%{http_code}' -A 'chicagoshining-studio-api/publish-dispatch' $cdn
  if([int]$dl -lt 200 -or [int]$dl -ge 300){return @{n=$n;err=('cdn_'+$dl);media=$vid}}
  $up=curl.exe -sS --max-time 240 -o (Join-Path $env:TEMP 'pdstory-up.json') -w '%{http_code}' -X POST $uurl -H ('Authorization: OAuth '+$token) -H 'offset: 0' -H ('file_size: '+((Get-Item $mp4).Length)) -H 'Content-Type: application/octet-stream' --data-binary ('@'+$mp4)
  Remove-Item $mp4 -Force -ErrorAction SilentlyContinue
  if([int]$up -lt 200 -or [int]$up -ge 300){return @{n=$n;err=('up_'+$up);media=$vid}}
  $fin=Invoke-RestMethod $su -Method Post -Body @{upload_phase='finish';video_id=$vid;access_token=$token} -TimeoutSec 90
  $post=[string]$fin.post_id;if($fin.success -ne $true -or $post -notmatch '^\d{6,30}$'){return @{n=$n;err='finish';media=$vid}}
  $bag.Platform_Post_ID=$post;$bag.Platform_Media_ID=$vid;$bag.FB_Publish_Status='Published';$bag.Auto_Publish_Enabled=$false;$bag.Studio_Publish_Dispatch_Note='home-pd-arm-clear: FB-STORY-GRAPH published'
  $now=(Get-Date).ToUniversalTime().ToString('o')
  PatchBag $id @{publish_status='Published';output_status='Published';fb_publish_status='Published';published_at=$now;auto_publish_enabled=$false;publish_retry_eligible=$false} $bag
  @{n=$n;action='published';post=$post;media=$vid}
}
$tips=@(
  @{n=11716;id='recKcagKHsfBqaEiA';kind='ig_poll'},
  @{n=11668;id='recqfiKBSXxC2Ay1P';kind='ig_poll'},
  @{n=11683;id='recAZI45RHW9TGrgA';kind='fb_reel'},
  @{n=7516;id='rec6pNCv3oSxBaiFS';kind='yt0'},
  @{n=11772;id='rec8otxhR4nhjXBWH';kind='tt'},
  @{n=8269;id='rec6olJ73wLmA3VKP';kind='igs'},
  @{n=11775;id='recSWHF424JVnrfiC';kind='fb_story';px=''},
  @{n=7961;id='recyDXTOMsWOxbOkm';kind='fb_reel'},
  @{n=5679;id='recWK5pzxqVwkDzES';kind='fb_reel'},
  @{n=9777;id='recmd8mSZlqbRBh8K';kind='fb0'},
  @{n=10622;id='rec2k6jxVzghVsKPs';kind='igs'},
  @{n=10880;id='recM8DiLomkgseDiX';kind='tt_rearm'},
  @{n=11778;id='rec6a2pVzjfnJDcF4';kind='yt0'},
  @{n=11761;id='rec2izCkMS2AFl4JY';kind='yt0'},
  @{n=11603;id='rec3LaIb9JJzTX22y';kind='fb_reel'},
  @{n=11743;id='recf2VfrDqdbcmZGp';kind='tt'},
  @{n=11758;id='rec3zliJET11xSamX';kind='ig_create'}
)
$out=New-Object System.Collections.Generic.List[object]
foreach($t in $tips){
  [void]$out.Add(@{n=$t.n;before=(Snap $t.id)})
  $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$t.id+'&select=published_at,platform_post_url,publish_status,publish_asset_url,studio_preview_url,final_file_url,tiktok_draft_status,error_messages&limit=1') -Headers $hr -TimeoutSec 20)[0]
  if($row.published_at -or $row.platform_post_url){[void]$out.Add(@{n=$t.n;skip='already_live'});continue}
  try{
    $bag=Bag $row;$cdn=Cdn $row $bag
    if($t.kind -eq 'ig_poll'){
      PatchBag $t.id @{publish_status='Publishing';publish_retry_eligible=$true;publish_next_retry_at=$null} @{Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-arm-clear: IG Reel media_id poll'}
      [void]$out.Add((Pulse 'ap1_ig' $t.id $t.n))
    }elseif($t.kind -eq 'ig_create'){
      if($cdn){PatchBag $t.id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;publish_asset_url=$cdn} @{Publish_Asset_URL=$cdn;Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-arm-clear: IG Reel create'}}
      [void]$out.Add((Pulse 'ap1_ig' $t.id $t.n))
    }elseif($t.kind -eq 'igs'){
      if($cdn){PatchBag $t.id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;publish_asset_url=$cdn} @{Publish_Asset_URL=$cdn;Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-arm-clear: AP1-IGS'}}
      [void]$out.Add((Pulse 'ap1_igs' $t.id $t.n))
    }elseif($t.kind -eq 'fb_reel'){
      if(-not $cdn){$cdn=[string]$row.final_file_url}
      PatchBag $t.id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;publish_method='Automated';publish_asset_url=$cdn} @{FB_Slideshow_Status='Video Ready';FB_Slideshow_Public_URL=$cdn;Publish_Asset_URL=$cdn;Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-arm-clear: FBS3'}
      [void]$out.Add((Pulse 'fbs3' $t.id $t.n))
    }elseif($t.kind -eq 'yt0'){
      if(-not $cdn){$cdn=[string]$row.studio_preview_url};if(-not $cdn){$cdn=[string]$row.final_file_url}
      PatchBag $t.id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;publish_method='Automated';publish_asset_url=$cdn} @{YouTube_Stage='YT0';YouTube_Video_ID='';Publish_Asset_URL=$cdn;Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-arm-clear: YT0'}
      [void]$out.Add((Pulse 'yt0' $t.id $t.n))
    }elseif($t.kind -eq 'tt' -or $t.kind -eq 'tt_rearm'){
      if(-not $cdn){$cdn=[string]$row.studio_preview_url}
      # NEVER stamp Published before inbox URL entry.
      PatchBag $t.id @{publish_status='Ready to Publish';tiktok_draft_status='Ready for Assets';tiktok_draft_type='Video';auto_publish_enabled=$true;publish_retry_eligible=$true;publish_asset_url=$cdn} @{TikTok_Draft_Type='Video';TikTok_Draft_Status='Ready for Assets';Publish_Asset_URL=$cdn;Publish_Error_Stage='';Publish_Error_Message='';Manual_Fallback_Required=$false;Studio_Publish_Dispatch_Note='home-pd-arm-clear: TTD0 (no premature Published)'}
      [void]$out.Add((Pulse 'ttd0' $t.id $t.n));Start-Sleep -Seconds 3;[void]$out.Add((Pulse 'ttd1' $t.id $t.n))
    }elseif($t.kind -eq 'fb0'){
      PatchBag $t.id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;fb_publish_status='Ready for Assets';image_output_selected=$true} @{Image_Output_Selected=$true;FB_Publish_Status='Ready for Assets';Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-arm-clear: FB0'}
      [void]$out.Add((Pulse 'fb0' $t.id $t.n))
    }elseif($t.kind -eq 'fb_story'){
      [void]$out.Add((FbStoryGraph $t.id $t.n ([string]$t.px)))
    }
  }catch{[void]$out.Add(@{n=$t.n;err=[string]$_.Exception.Message})}
  Start-Sleep -Seconds 2
  [void]$out.Add(@{n=$t.n;after=(Snap $t.id)})
}
Write-Output ('HOME_PD_ARM_CLEAR='+((@{ok=$true;results=@($out.ToArray())}|ConvertTo-Json -Compress -Depth 8)|Out-String).Trim())
