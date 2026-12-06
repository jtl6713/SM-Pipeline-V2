$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Snap($id){$r=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=publish_status,published_at,platform_post_url,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];$n=@{};foreach($k in @('IG_Story_Post_ID','IG_Story_Status','Studio_Publish_Dispatch_Note','Platform_Post_ID','FB_Slideshow_Status','IG_Carousel_Status')){if($r.error_messages.$k){$n[$k]=[string]$r.error_messages.$k}};@{ps=$r.publish_status;pub=$r.published_at;url=$r.platform_post_url;notes=$n}}
function Patch($id,$body){$null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Method Patch -Body ($body|ConvertTo-Json -Compress -Depth 14) -TimeoutSec 45}
function Pulse($stage,$id){$req=Join-Path $env:TEMP ("r-$stage-$id.json");$resp=Join-Path $env:TEMP ("rr-$stage-$id.json");Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline;$c=curl.exe -sS --max-time 200 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$stage) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req);$b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''};@{stage=$stage;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value}}
$out=@()
foreach($t in @(@{n=5918;id='recP9H8cD7hmat9tF'},@{n=1892;id='rec2lajCkeOIsSw67'})){
 $out+=@{n=$t.n;phase='before';snap=(Snap $t.id)}
 $bag=Bag @(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$t.id+'&select=error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0]
 $bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Studio_Publish_Dispatch_Note='igs-resume: poll existing container';$bag.Publish_Next_Retry_At=''
 Patch $t.id @{publish_status='Ready to Publish';updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}
 $out+=@{n=$t.n;pulse=(Pulse 'ap1_igs_poll' $t.id)};Start-Sleep 5
 $out+=@{n=$t.n;phase='after';snap=(Snap $t.id)}
}
$id='recGfkBzE2eLXdSnn'
$out+=@{n=6967;phase='before';snap=(Snap $id)}
$bag=Bag @(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0]
$bag.Studio_Publish_Dispatch_Note='fb-story-retry-c698';$bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Publish_Attempt_Count=0
Patch $id @{publish_status='Ready to Publish';scheduled_post_date=(Get-Date).ToUniversalTime().AddMinutes(-5).ToString('o');updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}
$out+=@{n=6967;pulse=(Pulse 'publish_fb' $id)};Start-Sleep 8
$out+=@{n=6967;phase='after';snap=(Snap $id)}
$id='rec0WdtiYvbuTXOve'
$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=publish_status,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0]
$out+=@{n=5403;phase='before';snap=(Snap $id)}
if([string]$row.error_messages.FB_Slideshow_Status -match 'Processing'){
 $out+=@{n=5403;pulse=(Pulse 'fbs4' $id)}
}elseif($row.publish_status -ne 'Published'){
 $out+=@{n=5403;pulse=(Pulse 'fbs3' $id)}
}
Start-Sleep 5;$out+=@{n=5403;phase='after';snap=(Snap $id)}
foreach($t in @(@{n=8306;id='rechudovE5tJr3ZHn'},@{n=10222;id='rec1slPuoathaIJM4'})){
 $out+=@{n=$t.n;phase='before';snap=(Snap $t.id)}
 $bag=Bag @(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$t.id+'&select=error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0]
 $bag.IG_Carousel_Status='Ready for Asset Prep';$bag.Publish_Error_Stage='';$bag.Publish_Error_Message=''
 Patch $t.id @{updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}
 $p1=Pulse 'ap0c' $t.id;Start-Sleep 3;$p2=Pulse 'ap1c' $t.id
 $out+=@{n=$t.n;pulses=@($p1,$p2)};Start-Sleep 3
 $out+=@{n=$t.n;phase='after';snap=(Snap $t.id)}
}
Write-Output ('HOME_PASTDUE_REMAIN_20261206='+((@{ok=$true;rows=$out}|ConvertTo-Json -Compress -Depth 12)|Out-String).Trim())