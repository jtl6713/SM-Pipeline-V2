$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Snap($id){$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=output_number,publish_status,published_at,platform_post_url,tiktok_draft_status,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];@{n=$row.output_number;ps=$row.publish_status;pub=$row.published_at;url=$row.platform_post_url;tt=$row.tiktok_draft_status;cid=[string]$row.error_messages.IG_Story_Container_ID;post=[string]$row.error_messages.IG_Story_Post_ID;media=[string]$row.error_messages.Platform_Media_ID;note=[string]$row.error_messages.Studio_Publish_Dispatch_Note}}
function PatchBag($id,$fields,$extra){$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];$bag=Bag $row;if($extra){foreach($p in $extra.GetEnumerator()){$bag[$p.Key]=$p.Value}};$body=$fields.Clone();$body.error_messages=$bag;$body.updated_at=(Get-Date).ToUniversalTime().ToString('o');$null=Invoke-RestMethod -Method Patch -Uri ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Body ($body|ConvertTo-Json -Compress -Depth 20) -TimeoutSec 45}
function Pulse($s,$id,$n){$req=Join-Path $env:TEMP ("pdig-$n-$s.json");$resp=Join-Path $env:TEMP ("pdigr-$n-$s.json");Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline;$c=curl.exe -sS --max-time 220 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$s) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req);$b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''};@{n=$n;stage=$s;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value}}
$out=New-Object System.Collections.Generic.List[object]
# 9777 FB Photo Set FB0/FB1
$id='recmd8mSZlqbRBh8K';$n=9777
[void]$out.Add(@{n=$n;before=(Snap $id)})
$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=published_at,platform_post_url,publish_asset_url,studio_preview_url,error_messages,fb_publish_status&limit=1') -Headers $hr -TimeoutSec 20)[0]
if(-not($row.published_at -or $row.platform_post_url)){
  $bag=Bag $row;$cdn=[string]$row.publish_asset_url;if($cdn -notmatch '^https://media\.chicagoshining\.com/'){$cdn=[string]$row.studio_preview_url}
  PatchBag $id @{publish_status='Ready to Publish';auto_publish_enabled=$true;publish_retry_eligible=$true;fb_publish_status='Ready for Assets';image_output_selected=$true;publish_asset_url=$cdn} @{Image_Output_Selected=$true;FB_Publish_Status='Ready for Assets';Publish_Asset_URL=$cdn;Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-igs: FB0 retry'}
  [void]$out.Add((Pulse 'fb0' $id $n));Start-Sleep 5;[void]$out.Add((Pulse 'fb1' $id $n));Start-Sleep 3;[void]$out.Add((Pulse 'fb0' $id $n))
}
[void]$out.Add(@{n=$n;after=(Snap $id)})
# 10880 TT draft poll — never stamp Published
$id='recM8DiLomkgseDiX';$n=10880
[void]$out.Add(@{n=$n;before=(Snap $id)})
$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=published_at,platform_post_url,error_messages,tiktok_draft_status&limit=1') -Headers $hr -TimeoutSec 20)[0]
if(-not($row.published_at -or $row.platform_post_url)){
  $bag=Bag $row;$draftId=[string]$bag.TikTok_Draft_Publish_ID
  if($draftId){
    PatchBag $id @{publish_status='Publishing';tiktok_draft_status='Processing';publish_retry_eligible=$true;auto_publish_enabled=$true} @{TikTok_Draft_Status='Processing';Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-igs: TTD2 poll existing draft'}
    [void]$out.Add((Pulse 'ttd2' $id $n));Start-Sleep 5;[void]$out.Add((Pulse 'ttd3' $id $n))
  }
}
[void]$out.Add(@{n=$n;after=(Snap $id)})
# 11758 IG Reel poll finish
$id='rec3zliJET11xSamX';$n=11758
[void]$out.Add(@{n=$n;before=(Snap $id)})
$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=published_at,platform_post_url,error_messages&limit=1') -Headers $hr -TimeoutSec 15)[0]
if(-not($row.published_at -or $row.platform_post_url)){
  $bag=Bag $row;$mid=[string]$bag.Platform_Media_ID
  if($mid){
    PatchBag $id @{publish_status='Publishing';publish_retry_eligible=$true;publish_next_retry_at=$null} @{Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-igs: AP1-IG poll'}
    [void]$out.Add((Pulse 'ap1_ig' $id $n))
  } else {
    [void]$out.Add((Pulse 'ap1_ig' $id $n))
  }
}
[void]$out.Add(@{n=$n;after=(Snap $id)})
# 11761 YT continue
$id='rec2izCkMS2AFl4JY';$n=11761
[void]$out.Add(@{n=$n;before=(Snap $id)})
$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=published_at,platform_post_url&limit=1') -Headers $hr -TimeoutSec 15)[0]
if(-not($row.published_at -or $row.platform_post_url)){
  [void]$out.Add((Pulse 'yt0' $id $n));Start-Sleep 3;[void]$out.Add((Pulse 'yts1' $id $n))
}
[void]$out.Add(@{n=$n;after=(Snap $id)})
# 11743 TT emailed → Manual Needed only (no Published)
$id='recf2VfrDqdbcmZGp';$n=11743
[void]$out.Add(@{n=$n;before=(Snap $id)})
$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=published_at,platform_post_url,tiktok_draft_status&limit=1') -Headers $hr -TimeoutSec 15)[0]
if(-not($row.published_at -or $row.platform_post_url)){
  if([string]$row.tiktok_draft_status -match 'Draft Delivered'){
    PatchBag $id @{publish_status='Manual Publish Required';auto_publish_enabled=$false} @{Studio_Publish_Dispatch_Note='home-pd-igs: TT emailed Draft Delivered → Manual Needed (await URL; never premature Published)'}
  }
}
[void]$out.Add(@{n=$n;after=(Snap $id)})
Write-Output ('HOME_PD_IGS_FB0='+((@{ok=$true;results=@($out.ToArray())}|ConvertTo-Json -Compress -Depth 8)|Out-String).Trim())
