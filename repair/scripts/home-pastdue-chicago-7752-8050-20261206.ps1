$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Pulse($s,$id,$n){$req=Join-Path $env:TEMP ("chi-$n-$s.json");$resp=Join-Path $env:TEMP ("chir-$n-$s.json");Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline;$c=curl.exe -sS --max-time 220 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$s) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req);$b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''};@{n=$n;stage=$s;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value}}
function Snap($id){$r=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=publish_status,published_at,platform_post_url,error_messages,youtube_scheduled_publish_at&limit=1') -Headers $hr -Method Get -TimeoutSec 30)[0];@{ps=$r.publish_status;pub=$r.published_at;url=$r.platform_post_url;yt=$r.youtube_scheduled_publish_at;stage=[string]$r.error_messages.Publish_Error_Stage;note=[string]$r.error_messages.Studio_Publish_Dispatch_Note;post=[string]$r.error_messages.Platform_Post_ID;media=[string]$r.error_messages.Platform_Media_ID;yid=[string]$r.error_messages.YouTube_Video_ID}}
$out=New-Object System.Collections.Generic.List[object]

# 7752 Chicago FB Story — Ready to Schedule past due; CDN asset present
$id='recg5QWjVBt5167aX';$n=7752
[void]$out.Add(@{n=$n;phase='before';snap=(Snap $id)})
$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=published_at,platform_post_url,publish_status,publish_asset_url,final_file_url,error_messages&limit=1') -Headers $hr -Method Get -TimeoutSec 30)[0]
if($row.published_at -or $row.platform_post_url -or $row.publish_status -eq 'Published'){[void]$out.Add(@{n=$n;already=$true})}
else{
 $bag=Bag $row;$media=[string]$row.publish_asset_url;if(-not $media){$media=[string]$row.final_file_url}
 $bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Publish_Attempt_Count=0
 $bag.Studio_Publish_Dispatch_Note='chicago-pastdue-7752-publish_fb'
 if($media){$bag.Publish_Asset_URL=$media;$bag.FB_Slideshow_Public_URL=$media;$bag.FB_Slideshow_Status='Video Ready'}
 $null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Method Patch -Body (@{publish_status='Ready to Publish';auto_publish_enabled=$true;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
 [void]$out.Add((Pulse 'ap0' $id $n));Start-Sleep 2
 [void]$out.Add((Pulse 'publish_fb' $id $n));Start-Sleep 8
 [void]$out.Add(@{n=$n;phase='after';snap=(Snap $id)})
}

# 8050 Chicago YouTube Short — Ready to Schedule past due
$id='recTFcLr1K7LP5M3r';$n=8050
[void]$out.Add(@{n=$n;phase='before';snap=(Snap $id)})
$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=published_at,platform_post_url,publish_status,publish_asset_url,final_file_url,error_messages&limit=1') -Headers $hr -Method Get -TimeoutSec 30)[0]
if($row.published_at -or $row.platform_post_url -or $row.publish_status -eq 'Published' -or [string]$row.error_messages.YouTube_Video_ID){[void]$out.Add(@{n=$n;already=$true;yid=[string]$row.error_messages.YouTube_Video_ID})}
else{
 $bag=Bag $row
 $bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Publish_Attempt_Count=0
 $bag.Studio_Publish_Dispatch_Note='chicago-pastdue-8050-yt0'
 $null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Method Patch -Body (@{publish_status='Ready to Publish';auto_publish_enabled=$true;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
 [void]$out.Add((Pulse 'yt0' $id $n));Start-Sleep 10
 [void]$out.Add(@{n=$n;phase='after';snap=(Snap $id)})
}

$j=((@{ok=$true;results=@($out.ToArray())}|ConvertTo-Json -Compress -Depth 8)|Out-String).Trim()
Write-Output ('HOME_CHI_TWO='+$j)
