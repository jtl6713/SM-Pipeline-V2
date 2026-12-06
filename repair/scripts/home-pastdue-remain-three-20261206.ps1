$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
function EOpt($n){try{E $n}catch{''}}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function PatchPo($id,$body){$null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Method Patch -Body ($body|ConvertTo-Json -Compress -Depth 20) -TimeoutSec 60}
function PatchSlide($sid,$fields){$row=@(Invoke-RestMethod ($sb+'/rest/v1/carousel_slides?airtable_record_id=eq.'+$sid+'&select=fields&limit=1') -Headers $hr -TimeoutSec 30)[0];$f=@{};if($row.fields){foreach($p in $row.fields.PSObject.Properties){$f[$p.Name]=$p.Value}};foreach($p in $fields.GetEnumerator()){$f[$p.Key]=$p.Value};$null=Invoke-RestMethod ($sb+'/rest/v1/carousel_slides?airtable_record_id=eq.'+$sid) -Headers $hr -Method Patch -Body (@{fields=$f;updated_at=(Get-Date).ToUniversalTime().ToString('o')}|ConvertTo-Json -Compress -Depth 20) -TimeoutSec 45}
function Pulse($stage,$id){$req=Join-Path $env:TEMP ("r3-$stage-$id.json");$resp=Join-Path $env:TEMP ("r3r-$stage-$id.json");Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline;$c=curl.exe -sS --max-time 240 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$stage) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req);$b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''};@{stage=$stage;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value;body=$b.Substring(0,[Math]::Min(160,$b.Length))}}
function Snap($id){$r=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=publish_status,published_at,platform_post_url,ig_carousel_status,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];@{ps=$r.publish_status;pub=$r.published_at;url=$r.platform_post_url;car=$r.ig_carousel_status;stage=$r.error_messages.Publish_Error_Stage;note=$r.error_messages.Studio_Publish_Dispatch_Note;igerr=$r.error_messages.IG_Carousel_Error_Message;post=$r.error_messages.Platform_Post_ID;media=$r.error_messages.Platform_Media_ID}}
$out=New-Object System.Collections.Generic.List[object]

# --- 6967 Miami FB Story: arm remote verification (media_id present; no duplicate Graph create) ---
$id='recGfkBzE2eLXdSnn'
[void]$out.Add(@{n=6967;phase='before';snap=(Snap $id)})
$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=error_messages,publish_status,published_at&limit=1') -Headers $hr -TimeoutSec 30)[0]
if(-not $row.published_at){
  $bag=Bag $row
  $media=[string]$bag.Platform_Media_ID
  $page=EOpt 'FACEBOOK_PAGE_ID';if(-not $page){$page=EOpt 'MIAMI_FACEBOOK_PAGE_ID'}
  $token=EOpt 'FACEBOOK_PAGE_ACCESS_TOKEN';if(-not $token){$token=EOpt 'MIAMI_FACEBOOK_PAGE_ACCESS_TOKEN'}
  $ver='v25.0';$verified=$false;$evidence=$null
  if($media -and $page -and $token){
    try{
      $stories=Invoke-RestMethod ('https://graph.facebook.com/'+$ver+'/'+$page+'/stories?fields=post_id,media_id,status,url,creation_time&limit=100') -Headers @{Authorization=('Bearer '+$token);Accept='application/json'} -TimeoutSec 20
      $hits=@($stories.data|?{[string]$_.media_id -eq $media -and @('PUBLISHED','ARCHIVED') -contains ([string]$_.status).ToUpper()})
      if($hits.Count -eq 1){
        $h=$hits[0];$u=[string]$h.url;if($u -notmatch '^https://(?:www\.)?facebook\.com/'){$u=$null}
        $publishedAt=$null;if($h.creation_time){try{$publishedAt=[DateTimeOffset]::FromUnixTimeSeconds([int64]$h.creation_time).UtcDateTime.ToString('o')}catch{}}
        $evidence=@{post_id=[string]$h.post_id;url=$u;published_at=$publishedAt;remote_status=[string]$h.status}
        $verified=$true
      }
    }catch{[void]$out.Add(@{n=6967;graph_err=$_.Exception.Message})}
  }
  if($verified){
    $bag.Platform_Post_ID=$evidence.post_id
    if($evidence.url){$bag.Platform_Post_URL=$evidence.url}
    $bag.Publish_Error_Stage='';$bag.Publish_Error_Message=''
    $bag.FB_Publish_Status='Published';$bag.Auto_Publish_Enabled=$false
    $note=([string]$bag.Studio_Publish_Dispatch_Note+' | QA-AUTOVERIFY-RECOVERED:'+(Get-Date).ToUniversalTime().ToString('o')+' exact Meta media_id; no duplicate Graph send')
    if($note.Length -gt 900){$note=$note.Substring(0,900)}
    $bag.Studio_Publish_Dispatch_Note=$note
    $patch=@{publish_status='Published';output_status='Published';fb_publish_status='Published';platform_post_id=$evidence.post_id;auto_publish_enabled=$false;publish_retry_eligible=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}
    if($evidence.url){$patch.platform_post_url=$evidence.url}
    if($evidence.published_at){$patch.published_at=$evidence.published_at}else{$patch.published_at=(Get-Date).ToUniversalTime().ToString('o')}
    PatchPo $id $patch
    [void]$out.Add(@{n=6967;action='verified_published';post=$evidence.post_id})
  }else{
    $bag.Publish_Error_Stage='FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING'
    $bag.Publish_Error_Message='Exact Meta Story media ID requires remote verification; no duplicate create allowed.'
    $bag.Studio_Publish_Dispatch_Note='fb-story-arm-remote-verify:'+(Get-Date).ToUniversalTime().ToString('o')
    $bag.Publish_Retry_Eligible=$false
    PatchPo $id @{publish_status='Failed';updated_at=(Get-Date).ToUniversalTime().ToString('o');publish_retry_eligible=$false;error_messages=$bag}
    [void]$out.Add(@{n=6967;action='armed_remote_verification';media=$media;has_token=[bool]$token;has_page=[bool]$page})
  }
}
[void]$out.Add(@{n=6967;phase='after';snap=(Snap $id)})

# --- 10222 LA carousel: stamp Drive/family/Approved For Final from selected_clips, then AP0C→AP4C ---
$id='rec1slPuoathaIJM4'
[void]$out.Add(@{n=10222;phase='before';snap=(Snap $id)})
$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=published_at,selected_assets,error_messages,ig_carousel_status&limit=1') -Headers $hr -TimeoutSec 30)[0]
if(-not $row.published_at){
  $clips=@($row.selected_assets.selected_clips)
  $slideMap=@{
    1=@{sid='recazPdjdCOtoHsH7'};2=@{sid='recDuVeviwTztenFE'};3=@{sid='recX3WuVooYzDo8Nh'};4=@{sid='recWcbfxYZ4OSTOpI'}
  }
  foreach($c in $clips){
    $o=[int]$c.order;$sid=$slideMap[$o].sid
    $u=[string]$c.url;if(-not $u){$u=[string]$c.src}
    $d=[string]$c.google_drive_file_id;if(-not $d){$d=[string]$c.googleDriveFileId}
    $m=[string]$c.media_asset_record_id;if(-not $m){$m=[string]$c.mediaAssetRecordId}
    if(-not $sid -or -not $u -or -not $d){throw ('10222_clip_incomplete_'+$o)}
    PatchSlide $sid @{
      'Google Drive File ID'=$d;'Asset_Family_Key'=$(if($m){$m}else{$d});
      'Approved For Final'=$true;'Review Status'='Final Approved';'Shared_Asset_Approved'=$true;
      'Asset_4x5_Public_URL'=$u;'Asset_4x5_Public_Status'='Ready';
      'IG_Public_Asset_URL'=$u;'IG_Public_Asset_Status'='Ready';
      'Current Image URL'=$u;'Final Image URL'=$u;'Watermarked Image URL'=$u;
      'Is Cover'=($o -eq 1);'Deleted From Carousel'=$false;'Current Order'=$o;'Slide Number'=$o
    }
  }
  $bag=Bag $row
  $bag.IG_Carousel_Status='Ready for Asset Prep';$bag.IG_Carousel_Error_Stage='';$bag.IG_Carousel_Error_Message=''
  $bag.Publish_Locked_At='';$bag.Publish_Locked_By='';$bag.Publish_Retry_Eligible=$true
  PatchPo $id @{ig_carousel_status='Ready for Asset Prep';ig_carousel_children_ready_count=0;publish_retry_eligible=$true;do_not_publish=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}
  [void]$out.Add((Pulse 'ap0c' $id));Start-Sleep 6
  for($i=1;$i -le 6;$i++){
    $st=[string](@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=ig_carousel_status&limit=1') -Headers $hr -TimeoutSec 30)[0].ig_carousel_status)
    if($st -eq 'Assets Ready'){[void]$out.Add((Pulse 'ap1c' $id));break}
    [void]$out.Add(@{n=10222;wait=$i;st=$st});Start-Sleep 8
  }
  Start-Sleep 4
  $r=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=ig_carousel_status,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];$st=[string]$r.ig_carousel_status
  if($st -eq 'Children Processing'){[void]$out.Add((Pulse 'ap2c' $id));Start-Sleep 4;$r=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=ig_carousel_status,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];$st=[string]$r.ig_carousel_status}
  if($st -eq 'Children Ready' -or $st -eq 'Parent Processing'){
    if($st -eq 'Children Ready'){$bag=Bag $r;$bag.IG_Carousel_Status='Parent Processing';PatchPo $id @{ig_carousel_status='Parent Processing';updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}}
    [void]$out.Add((Pulse 'ap3c' $id));Start-Sleep 2;[void]$out.Add((Pulse 'ap3p' $id));Start-Sleep 3;[void]$out.Add((Pulse 'ap4c' $id))
  }
}
[void]$out.Add(@{n=10222;phase='after';snap=(Snap $id)})

# --- 8306 NYC carousel: demote broken soft-V2 (3 clips/no Drive) to legacy; unique lettered slides; AP0C→AP4C ---
$id='rechudovE5tJr3ZHn';$cid='reczG9JrgmvT8ZGRy'
[void]$out.Add(@{n=8306;phase='before';snap=(Snap $id)})
$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=published_at,error_messages,ig_carousel_status&limit=1') -Headers $hr -TimeoutSec 30)[0]
if(-not $row.published_at){
  $slides=@(
    @{sid='recCFbVfti2OSf2Hw';o=1;u='https://media.chicagoshining.com/studio/previews/lettered/rechudovE5tJr3ZHn/0.jpg'},
    @{sid='recNjomlehFjGaxjY';o=2;u='https://media.chicagoshining.com/studio/previews/lettered/rechudovE5tJr3ZHn/1.jpg'},
    @{sid='recOjBuJqldAWQUTF';o=3;u='https://media.chicagoshining.com/studio/previews/lettered/rechudovE5tJr3ZHn/2.jpg'},
    @{sid='recTW9VUewuzUIHQw';o=4;u='https://media.chicagoshining.com/studio/previews/lettered/rechudovE5tJr3ZHn/3.jpg'}
  )
  foreach($s in $slides){
    PatchSlide $s.sid @{
      'Approved For Final'=$true;'Review Status'='Final Approved';'Shared_Asset_Approved'=$true;
      'Asset_4x5_Public_URL'=$s.u;'Asset_4x5_Public_Status'='Ready';
      'IG_Public_Asset_URL'=$s.u;'IG_Public_Asset_Status'='Ready';
      'Current Image URL'=$s.u;'Final Image URL'=$s.u;'Watermarked Image URL'=$s.u;
      'Is Cover'=($s.o -eq 1);'Deleted From Carousel'=$false;'Current Order'=$s.o;'Slide Number'=$s.o;
      'Platform Output'=@($id);'PO_Output_ID'=@(8306);'Content Item'=@($cid);Platform='Instagram'
    }
  }
  $bag=Bag $row
  $bag.IG_Carousel_Status='Ready for Asset Prep';$bag.IG_Carousel_Error_Stage='';$bag.IG_Carousel_Error_Message=''
  $bag.Publish_Locked_At='';$bag.Publish_Locked_By='';$bag.Publish_Retry_Eligible=$true
  $bag.IG_Carousel_Child_Count=4;$bag.Image_Count=4
  # Strip selected_clips so native V2 preflight falls through to legacy AP1C.
  $sa=@{source='legacy_heal_strip_broken_v2';version=1}
  $rcl=@($slides|%{@{src=$_.u;url=$_.u;order=$_.o;slide_id=$_.sid}})
  PatchPo $id @{
    selected_assets=$sa;selected_assets_text=($sa|ConvertTo-Json -Compress -Depth 5);
    render_clip_list=$rcl;render_clip_list_text=($rcl|ConvertTo-Json -Compress -Depth 8);
    selected_clip_count=4;ig_carousel_status='Ready for Asset Prep';ig_carousel_child_count=4;
    ig_carousel_children_ready_count=0;publish_retry_eligible=$true;do_not_publish=$false;
    updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag
  }
  [void]$out.Add(@{n=8306;action='legacy_demote';slides=4})
  [void]$out.Add((Pulse 'ap0c' $id));Start-Sleep 6
  for($i=1;$i -le 6;$i++){
    $st=[string](@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=ig_carousel_status&limit=1') -Headers $hr -TimeoutSec 30)[0].ig_carousel_status)
    if($st -eq 'Assets Ready'){[void]$out.Add((Pulse 'ap1c' $id));break}
    [void]$out.Add(@{n=8306;wait=$i;st=$st});Start-Sleep 8
  }
  Start-Sleep 4
  $r=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=ig_carousel_status,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];$st=[string]$r.ig_carousel_status
  if($st -eq 'Children Processing'){[void]$out.Add((Pulse 'ap2c' $id));Start-Sleep 4;$r=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=ig_carousel_status,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];$st=[string]$r.ig_carousel_status}
  if($st -eq 'Children Ready' -or $st -eq 'Parent Processing'){
    if($st -eq 'Children Ready'){$bag=Bag $r;$bag.IG_Carousel_Status='Parent Processing';PatchPo $id @{ig_carousel_status='Parent Processing';updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}}
    [void]$out.Add((Pulse 'ap3c' $id));Start-Sleep 2;[void]$out.Add((Pulse 'ap3p' $id));Start-Sleep 3;[void]$out.Add((Pulse 'ap4c' $id))
  }
}
[void]$out.Add(@{n=8306;phase='after';snap=(Snap $id)})

$j=((@{ok=$true;results=@($out.ToArray())}|ConvertTo-Json -Compress -Depth 10)|Out-String).Trim()
Write-Output ('HOME_PASTDUE_REMAIN_THREE='+$j)
