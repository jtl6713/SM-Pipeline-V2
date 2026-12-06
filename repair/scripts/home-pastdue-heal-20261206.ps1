$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Pulse($s,$id){$req=Join-Path $env:TEMP ("h-$id-$s.json");$resp=Join-Path $env:TEMP ("hr-$id-$s.json");Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline;$c=curl.exe -sS --max-time 220 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$s) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req);$b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''};@{stage=$s;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value}}
function Snap($id){
  $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=publish_status,published_at,platform_post_url,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0]
  $bag=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){if($p.Name -match '^(IG_Story_Post_ID|IG_Story_Status|Studio_Publish_Dispatch_Note|Platform_Post_ID|Publish_Error)'){$bag[$p.Name]=[string]$p.Value}}}
  @{publish_status=$row.publish_status;published_at=$row.published_at;platform_post_url=$row.platform_post_url;notes=$bag}
}
function PatchBag($id,[scriptblock]$mut){
  $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=error_messages,published_at,platform_post_url&limit=1') -Headers $hr -TimeoutSec 30)[0]
  if($row.published_at -or $row.platform_post_url){return @{skip='already_live'}}
  $bag=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$bag[$p.Name]=$p.Value}}
  & $mut $bag
  $body=@{publish_retry_eligible=$true;do_not_publish=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}
  $null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Method Patch -Body ($body|ConvertTo-Json -Compress -Depth 16) -TimeoutSec 45
  @{ok=$true}
}
$out=New-Object System.Collections.Generic.List[object]
# 5403 FB Reel
$id='rec0WdtiYvbuTXOve'
[void]$out.Add(@{n=5403;before=(Snap $id)})
PatchBag $id { param($b) $b.Studio_Publish_Dispatch_Note='';$b.Studio_Publish_Dispatch_Count=0;$b.Publish_Error_Stage='';$b.Publish_Error_Message='';$b.Publish_Attempt_Count=0;$b.FB_Slideshow_Status='Video Ready' }
$null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Method Patch -Body (@{publish_status='Ready to Publish';publish_method='Automated';updated_at=(Get-Date).ToUniversalTime().ToString('o')}|ConvertTo-Json -Compress) -TimeoutSec 45
[void]$out.Add(@{n=5403;pulse=(Pulse 'fbs3' $id)});Start-Sleep -Seconds 3
[void]$out.Add(@{n=5403;after=(Snap $id)})
# 5918 + 1892 IG Story poll
foreach($t in @(@{n=5918;id='recP9H8cD7hmat9tF'},@{n=1892;id='rec2lajCkeOIsSw67'})){
 [void]$out.Add(@{n=$t.n;before=(Snap $t.id)})
 PatchBag $t.id { param($b) $b.Studio_Publish_Dispatch_Note='';$b.Publish_Error_Stage='';$b.Publish_Error_Message='';$b.Publish_Attempt_Count=0;$b.Publish_Locked_At='';$b.Publish_Locked_By='';$b.Publish_Method='Automated' }
 $null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$t.id+'&published_at=is.null') -Headers $hr -Method Patch -Body (@{publish_status='Ready to Publish';publish_error_stage=$null;publish_error_message=$null;updated_at=(Get-Date).ToUniversalTime().ToString('o')}|ConvertTo-Json -Compress) -TimeoutSec 45
 [void]$out.Add(@{n=$t.n;pulse=(Pulse 'ap1_igs_poll' $t.id)});Start-Sleep -Seconds 6
 [void]$out.Add(@{n=$t.n;after=(Snap $t.id)})
}
# 6967 FB Story
$id='recGfkBzE2eLXdSnn'
[void]$out.Add(@{n=6967;before=(Snap $id)})
PatchBag $id { param($b) $b.Studio_Publish_Dispatch_Note='';$b.Publish_Attempt_Count=0;$b.Publish_Error_Stage='';$b.Publish_Error_Message='';$b.FB_Story_Status='Ready' }
$null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Method Patch -Body (@{publish_status='Ready to Publish';scheduled_post_date=(Get-Date).ToUniversalTime().AddMinutes(-5).ToString('o');updated_at=(Get-Date).ToUniversalTime().ToString('o')}|ConvertTo-Json -Compress) -TimeoutSec 45
[void]$out.Add(@{n=6967;pulse=(Pulse 'publish_fb' $id)});Start-Sleep -Seconds 8
[void]$out.Add(@{n=6967;after=(Snap $id)})
# TikTok 7629 + 7257
foreach($t in @(@{n=7629;id='recPbQG4ljTvMl4qE'},@{n=7257;id='recthszfmWHGUbsBm'})){
 [void]$out.Add(@{n=$t.n;before=(Snap $t.id)})
 PatchBag $t.id { param($b) $b.Studio_Publish_Dispatch_Note='';$b.Publish_Attempt_Count=0;$b.Publish_Error_Stage='';$b.Publish_Error_Message='';$b.TikTok_Draft_Type='Video';if(-not $b.TikTok_Draft_Status){$b.TikTok_Draft_Status='Ready for Assets'} }
 $null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$t.id+'&published_at=is.null') -Headers $hr -Method Patch -Body (@{publish_status='Ready to Publish';scheduled_post_date=(Get-Date).ToUniversalTime().AddMinutes(-5).ToString('o');updated_at=(Get-Date).ToUniversalTime().ToString('o')}|ConvertTo-Json -Compress) -TimeoutSec 45
 [void]$out.Add(@{n=$t.n;pulse=(Pulse 'ttd0' $t.id)});Start-Sleep -Seconds 4
 [void]$out.Add(@{n=$t.n;after=(Snap $t.id)})
}
# Carousels 8306 + 10222
foreach($t in @(@{n=8306;id='rechudovE5tJr3ZHn'},@{n=10222;id='rec1slPuoathaIJM4'})){
 [void]$out.Add(@{n=$t.n;before=(Snap $t.id)})
 PatchBag $t.id { param($b) $b.IG_Carousel_Status='Ready for Asset Prep';$b.Publish_Error_Stage='';$b.Publish_Error_Message='' }
 [void]$out.Add(@{n=$t.n;pulse_ap0c=(Pulse 'ap0c' $t.id)});Start-Sleep -Seconds 3
 [void]$out.Add(@{n=$t.n;pulse_ap1c=(Pulse 'ap1c' $t.id)});Start-Sleep -Seconds 3
 [void]$out.Add(@{n=$t.n;after=(Snap $t.id)})
}
Write-Output ('HOME_PASTDUE_HEAL_20261206='+((@{ok=$true;results=@($out.ToArray())}|ConvertTo-Json -Compress -Depth 10)|Out-String).Trim())