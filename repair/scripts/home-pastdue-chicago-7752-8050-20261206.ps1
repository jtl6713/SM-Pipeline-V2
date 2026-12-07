$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hp=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Emit($obj){$j=(($obj|ConvertTo-Json -Compress -Depth 6)|Out-String).Trim();Write-Output ('HOME_CHI_TWO='+$j)}
function SupaGet($path){
 $tmp=Join-Path $env:TEMP ('sb-'+[guid]::NewGuid().ToString('n')+'.json')
 $code=curl.exe -sS --max-time 30 -o $tmp -w '%{http_code}' -H ('apikey: '+$k) -H ('Authorization: Bearer '+$k) -H 'Accept: application/json' ($sb+$path)
 if([int]$code -lt 200 -or [int]$code -ge 300){throw ('supabase_get_'+$code)}
 $txt=[string](Get-Content -LiteralPath $tmp -Raw);Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
 if(-not $txt){return @()};$data=$txt|ConvertFrom-Json;if($null -eq $data){return @()};if($data -is [System.Array]){return @($data)};return @($data)
}
function SettingVal($name){
 $rows=SupaGet ('/rest/v1/engagement_settings?select=payload&payload->>Setting_Name=eq.'+[uri]::EscapeDataString($name)+'&payload->>source=eq.pipeline&limit=5')
 foreach($row in $rows){
  $f=$row.payload;if($f -is [string]){try{$f=$f|ConvertFrom-Json}catch{continue}}
  if($f -is [System.Array]){foreach($item in $f){if([string]$item.Setting_Name -eq $name){$f=$item;break}};if($f -is [System.Array]){continue}}
  if(-not $f){continue}
  $act=$f.Active;if($null -eq $act){$act=$f.active}
  if(-not($act -eq $true -or [string]$act -eq 'True' -or [string]$act -eq 'true' -or [string]$act -eq '1')){continue}
  $v=[string]$f.Setting_Value;if(-not $v){$v=[string]$f.setting_value};if($v){return $v.Trim()}
 }
 return ''
}
# 8050 already Published — confirm only (no youtube_video_id column)
$id8050='recTFcLr1K7LP5M3r'
$row8050=(SupaGet ('/rest/v1/platform_outputs?airtable_record_id=eq.'+$id8050+'&select=publish_status,published_at,platform_post_url,error_messages&limit=1'))[0]
$yid8050=[string]$row8050.error_messages.Platform_Post_ID
# Chicago FB Story 7752 — runner fb_story_graph is 501; publish via Graph like Worker
$id='recg5QWjVBt5167aX';$n=7752
$row=(SupaGet ('/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=publish_status,published_at,platform_post_url,publish_asset_url,studio_preview_url,final_file_url,error_messages&limit=1'))[0]
if($row.published_at -or $row.platform_post_url -or $row.publish_status -eq 'Published'){
 Emit @{ok=$true;n=$n;already=$true;y8050=$row8050.publish_status;yid=$yid8050};exit 0
}
$bag=Bag $row
$preview=[string]$row.publish_asset_url;if(-not $preview){$preview=[string]$row.studio_preview_url};if(-not $preview){$preview=[string]$bag.Publish_Asset_URL}
if($preview -notmatch '^https://media\.chicagoshining\.com/'){throw '7752_missing_cdn'}
$page=SettingVal 'FACEBOOK_PAGE_ID';$token=SettingVal 'FACEBOOK_PAGE_ACCESS_TOKEN'
$ver=SettingVal 'FACEBOOK_GRAPH_API_VERSION';if(-not $ver){$ver=SettingVal 'META_GRAPH_API_VERSION'};if(-not $ver){$ver='v25.0'}
if(-not $page -or -not $token){throw 'missing_chicago_facebook_settings'}
$prevMedia=[string]$bag.Platform_Media_ID
if($prevMedia){
 # Never duplicate-create; leave pending for evidence review
 $bag.Publish_Error_Stage='FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING'
 $bag.Publish_Error_Message='Exact Meta Story media ID requires remote verification; no duplicate create allowed.'
 $bag.Studio_Publish_Dispatch_Note='chi-7752-skip-existing-media'
 $null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hp -Method Patch -Body (@{publish_status='Failed';publish_retry_eligible=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
 Emit @{ok=$true;n=$n;action='skip_existing_media';media=$prevMedia;y8050=$row8050.publish_status;yid=$yid8050};exit 0
}
$storiesUrl='https://graph.facebook.com/'+$ver+'/'+$page+'/video_stories'
$start=Invoke-RestMethod $storiesUrl -Method Post -Body @{upload_phase='start';access_token=$token} -TimeoutSec 60
$videoId=[string]$start.video_id;$uploadUrl=[string]$start.upload_url
if(-not $videoId -or -not $uploadUrl){throw 'story_start_failed'}
$bag.Platform_Media_ID=$videoId
$bag.Publish_Error_Stage='';$bag.Publish_Error_Message=''
$bag.Studio_Publish_Dispatch_Note='chi-pastdue-7752-graph-start'
$bag.Studio_Publish_Dispatch_Count=([int]([string]$bag.Studio_Publish_Dispatch_Count)+1)
$bag.Studio_Publish_Dispatch_At=(Get-Date).ToUniversalTime().ToString('o')
$bag.Publish_Asset_URL=$preview;$bag.FB_Slideshow_Public_URL=$preview;$bag.FB_Slideshow_Status='Video Ready'
$null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hp -Method Patch -Body (@{publish_status='Publishing';auto_publish_enabled=$true;publish_asset_url=$preview;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
$mp4=Join-Path $env:TEMP ('chi7752-'+[guid]::NewGuid().ToString('n')+'.mp4')
$dl=curl.exe -sS --max-time 180 -L -o $mp4 -w '%{http_code}' -A 'chicagoshining-studio-api/publish-dispatch' $preview
if([int]$dl -lt 200 -or [int]$dl -ge 300 -or -not(Test-Path $mp4)){throw ('cdn_'+$dl)}
$bytes=(Get-Item -LiteralPath $mp4).Length
$up=curl.exe -sS --max-time 240 -o (Join-Path $env:TEMP 'chi7752-up.json') -w '%{http_code}' -X POST $uploadUrl -H ('Authorization: OAuth '+$token) -H 'offset: 0' -H ('file_size: '+$bytes) -H 'Content-Type: application/octet-stream' --data-binary ('@'+$mp4)
Remove-Item -LiteralPath $mp4 -Force -ErrorAction SilentlyContinue
if([int]$up -lt 200 -or [int]$up -ge 300){throw ('upload_'+$up)}
$finish=Invoke-RestMethod $storiesUrl -Method Post -Body @{upload_phase='finish';video_id=$videoId;access_token=$token} -TimeoutSec 90
$postId=[string]$finish.post_id
if($finish.success -ne $true -or $postId -notmatch '^\d{6,30}$'){throw ('finish_fail_'+[string]$finish.error.message)}
$bag.Platform_Post_ID=$postId;$bag.Platform_Media_ID=$videoId;$bag.FB_Publish_Status='Published'
$bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Auto_Publish_Enabled=$false
$bag.Studio_Publish_Dispatch_Note='chi-pastdue-7752-graph-published'
$now=(Get-Date).ToUniversalTime().ToString('o')
$null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hp -Method Patch -Body (@{publish_status='Published';output_status='Published';fb_publish_status='Published';published_at=$now;auto_publish_enabled=$false;publish_retry_eligible=$false;updated_at=$now;error_messages=$bag}|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
Emit @{ok=$true;n=$n;action='published';post=$postId;media=$videoId;y8050=$row8050.publish_status;yid=$yid8050}
