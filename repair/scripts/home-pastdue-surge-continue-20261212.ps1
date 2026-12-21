$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Snap($id){$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=output_number,publish_status,published_at,platform_post_url,tiktok_draft_status,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];@{n=$row.output_number;ps=$row.publish_status;pub=$row.published_at;url=$row.platform_post_url;tt=$row.tiktok_draft_status;media=[string]$row.error_messages.Platform_Media_ID;ytid=[string]$row.error_messages.YouTube_Video_ID;igs=[string]$row.error_messages.IG_Story_Container_ID;note=[string]$row.error_messages.Studio_Publish_Dispatch_Note}}
function PatchBag($id,$fields,$extra){
  $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0]
  $bag=Bag $row;if($extra){foreach($p in $extra.GetEnumerator()){if($null -eq $p.Value){[void]$bag.Remove($p.Key)}else{$bag[$p.Key]=$p.Value}}}
  $body=@{};foreach($p in $fields.GetEnumerator()){$body[$p.Key]=$p.Value};$body['error_messages']=$bag;$body['updated_at']=(Get-Date).ToUniversalTime().ToString('o')
  $json=$body|ConvertTo-Json -Compress -Depth 22
  $tmp=Join-Path $env:TEMP ('pdsc-patch-'+$id+'.json');Set-Content -LiteralPath $tmp -Value $json -Encoding utf8
  $c=curl.exe -sS --max-time 45 -o (Join-Path $env:TEMP 'pdsc-patch-out.json') -w '%{http_code}' -X PATCH ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -H ('apikey: '+$k) -H ('Authorization: Bearer '+$k) -H 'Content-Type: application/json' -H 'Prefer: return=minimal' --data-binary ('@'+$tmp)
  if([int]$c -lt 200 -or [int]$c -ge 300){throw ('patch_'+$c)}
}
function Pulse($s,$id,$n){$req=Join-Path $env:TEMP ("pdsc-$n-$s.json");$resp=Join-Path $env:TEMP ("pdscr-$n-$s.json");Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline;$c=curl.exe -sS --max-time 240 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$s) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req);$b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''};@{n=$n;stage=$s;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value}}
function Cdn($row,$bag){foreach($u in @([string]$row.publish_asset_url,[string]$row.studio_preview_url,[string]$bag.Publish_Asset_URL,[string]$bag.Studio_Preview_URL,[string]$bag.Selected_Clip_1_URL)){if($u -match '^https://media\.chicagoshining\.com/'){return $u}};return ''}
$tips=@(
  @{n=11786;id='recSznfOeRStlv1gX';kind='igs_poll'},
  @{n=11438;id='recGAA4VLKEwSzUOh';kind='igs_poll'},
  @{n=7207;id='recX5A63p3Wy4bqud';kind='igs_poll'},
  @{n=8312;id='rec03OMjZAECT0vVD';kind='igs_poll'},
  @{n=9889;id='reccouoKE4lkxSMVK';kind='igs_poll'},
  @{n=11661;id='recMJTPQSfpMG5exw';kind='igs_poll'},
  @{n=11148;id='recIcVOvE8t1vDCLp';kind='igs'},
  @{n=11713;id='receQztYUxzHd6ie7';kind='tt'},
  @{n=11448;id='rec7xXtqyjJ8ddQRK';kind='tt'},
  @{n=8755;id='recLzmW6bd8dsxEeS';kind='tt_cont'},
  @{n=6658;id='recjqZsM6538Z1RPn';kind='yts'},
  @{n=7499;id='rec6nqSvLmD2pkrVU';kind='yts'},
  @{n=8963;id='rec90CSWQQdQqnYIU';kind='yt0'},
  @{n=10908;id='recyJeY3p1mvzwAkc';kind='ap1c'},
  @{n=10923;id='recTvRYm3dqAmGBmV';kind='ap1c'},
  @{n=11099;id='recwNe5yigJMjJGGF';kind='ap1c'},
  @{n=11281;id='recIPUcKbblldktuo';kind='ig_ambiguous'},
  @{n=11614;id='recyyvHzwr7DyYfxx';kind='ig_ambiguous'},
  @{n=6836;id='recV35BgP7mGHiTki';kind='fbs3'}
)
$out=New-Object System.Collections.Generic.List[object]
foreach($t in $tips){
  [void]$out.Add(@{n=$t.n;before=(Snap $t.id)})
  $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$t.id+'&select=published_at,platform_post_url,publish_status,publish_asset_url,studio_preview_url,final_file_url,tiktok_draft_status,error_messages&limit=1') -Headers $hr -TimeoutSec 25)[0]
  if($row.published_at -or $row.platform_post_url){[void]$out.Add(@{n=$t.n;skip='already_live'});continue}
  try{
    $bag=Bag $row;$cdn=Cdn $row $bag
    if($t.kind -eq 'igs_poll'){
      [void]$out.Add((Pulse 'ap1_igs' $t.id $t.n))
    }elseif($t.kind -eq 'igs'){
      if(-not $cdn){$cdn=[string]$bag.Selected_Clip_1_URL}
      if($cdn){PatchBag $t.id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;publish_asset_url=$cdn} @{Publish_Asset_URL=$cdn;Studio_Publish_Dispatch_Note='home-pd-surge2: AP1-IGS create'}}
      [void]$out.Add((Pulse 'ap1_igs' $t.id $t.n))
    }elseif($t.kind -eq 'tt'){
      if(-not $cdn){$cdn=[string]$row.studio_preview_url}
      PatchBag $t.id @{publish_status='Ready to Publish';tiktok_draft_status='Ready for Assets';tiktok_draft_type='Video';auto_publish_enabled=$true;publish_retry_eligible=$true;publish_asset_url=$cdn} @{TikTok_Draft_Type='Video';TikTok_Draft_Status='Ready for Assets';Publish_Asset_URL=$cdn;Studio_Publish_Dispatch_Note='home-pd-surge2: TTD0 (no premature Published)'}
      [void]$out.Add((Pulse 'ttd0' $t.id $t.n));Start-Sleep 3;[void]$out.Add((Pulse 'ttd1' $t.id $t.n))
    }elseif($t.kind -eq 'tt_cont'){
      [void]$out.Add((Pulse 'ttd2' $t.id $t.n));Start-Sleep 3;[void]$out.Add((Pulse 'ttd3' $t.id $t.n))
    }elseif($t.kind -eq 'yts'){
      $yt=[string]$bag.YouTube_Video_ID
      if($yt){[void]$out.Add((Pulse 'yts2' $t.id $t.n));Start-Sleep 2;[void]$out.Add((Pulse 'yts3' $t.id $t.n))}
      else{PatchBag $t.id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;publish_asset_url=$cdn} @{YouTube_Stage='YT0';Publish_Asset_URL=$cdn;Studio_Publish_Dispatch_Note='home-pd-surge2: YT0'};[void]$out.Add((Pulse 'yt0' $t.id $t.n))}
    }elseif($t.kind -eq 'yt0'){
      if(-not $cdn){$cdn=[string]$row.studio_preview_url}
      PatchBag $t.id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;publish_asset_url=$cdn} @{YouTube_Stage='YT0';YouTube_Video_ID='';Publish_Asset_URL=$cdn;Studio_Publish_Dispatch_Note='home-pd-surge2: YT0'}
      [void]$out.Add((Pulse 'yt0' $t.id $t.n))
    }elseif($t.kind -eq 'ap1c'){
      PatchBag $t.id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;ig_carousel_next_retry_at=$null} @{IG_Carousel_Next_Retry_At=$null;Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-surge2: AP1C'}
      [void]$out.Add((Pulse 'ap1c' $t.id $t.n))
    }elseif($t.kind -eq 'fbs3'){
      if(-not $cdn){$cdn=[string]$row.studio_preview_url}
      PatchBag $t.id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;publish_asset_url=$cdn} @{FB_Slideshow_Status='Video Ready';FB_Slideshow_Public_URL=$cdn;Publish_Asset_URL=$cdn;Studio_Publish_Dispatch_Note='home-pd-surge2: FBS3'}
      [void]$out.Add((Pulse 'fbs3' $t.id $t.n))
    }elseif($t.kind -eq 'ig_ambiguous'){
      $media=[string]$bag.Platform_Media_ID
      $note=[string]$bag.Studio_Publish_Dispatch_Note
      if($media -and ($note -notmatch 'IG_REEL_AMBIGUOUS_REQUEUE')){
        if($note -notmatch 'IG_REEL_AMBIGUOUS_RECONCILE'){
          PatchBag $t.id @{publish_status='Publishing';publish_retry_eligible=$true;auto_publish_enabled=$true} @{Platform_Media_ID=$media;Manual_Fallback_Required=$false;Publish_Error_Message='';Studio_Publish_Dispatch_Note='IG_REEL_AMBIGUOUS_RECONCILE: poll existing media_id (no Graph create)'}
          [void]$out.Add((Pulse 'ap1_ig' $t.id $t.n));Start-Sleep 4
          $afterPoll=Snap $t.id
          if($afterPoll.pub -or $afterPoll.url -or $afterPoll.ps -eq 'Published'){[void]$out.Add(@{n=$t.n;action='reconciled_live'});[void]$out.Add(@{n=$t.n;after=$afterPoll});continue}
        } else {
          [void]$out.Add((Pulse 'ap1_ig' $t.id $t.n));Start-Sleep 4
          $afterPoll=Snap $t.id
          if($afterPoll.pub -or $afterPoll.url -or $afterPoll.ps -eq 'Published'){[void]$out.Add(@{n=$t.n;action='reconciled_live'});[void]$out.Add(@{n=$t.n;after=$afterPoll});continue}
        }
      }
      if(-not $cdn){$cdn=[string]$row.studio_preview_url}
      PatchBag $t.id @{publish_status='Ready to Publish';publish_retry_eligible=$true;auto_publish_enabled=$true;publish_asset_url=$cdn} @{Platform_Media_ID='';Manual_Fallback_Required=$false;Publish_Error_Stage='';Publish_Error_Message='';Publish_Asset_URL=$cdn;Studio_Publish_Dispatch_Note='IG_REEL_AMBIGUOUS_REQUEUE: cleared ERROR media_id; one CDN create'}
      [void]$out.Add((Pulse 'ap1_ig' $t.id $t.n))
    }
  }catch{[void]$out.Add(@{n=$t.n;err=[string]$_.Exception.Message})}
  Start-Sleep 2
  [void]$out.Add(@{n=$t.n;after=(Snap $t.id)})
}
Write-Output ('HOME_PD_SURGE_CONT='+((@{ok=$true;results=@($out.ToArray())}|ConvertTo-Json -Compress -Depth 8)|Out-String).Trim())
