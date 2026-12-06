$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hp=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Emit($o){Write-Output ('HOME_FB6967='+((($o|ConvertTo-Json -Compress -Depth 5)|Out-String).Trim()))}
function SupaGet($path){
 $tmp=Join-Path $env:TEMP ('sb-'+[guid]::NewGuid().ToString('n')+'.json')
 $code=curl.exe -sS --max-time 30 -o $tmp -w '%{http_code}' -H ('apikey: '+$k) -H ('Authorization: Bearer '+$k) -H 'Accept: application/json' ($sb+$path)
 if([int]$code -lt 200 -or [int]$code -ge 300){throw ('sb_'+$code)}
 $txt=[string](Get-Content -LiteralPath $tmp -Raw);Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
 if(-not $txt){return @()};$d=$txt|ConvertFrom-Json;if($null -eq $d){return @()};if($d -is [System.Array]){return @($d)};return @($d)
}
function SV($name){
 foreach($row in (SupaGet ('/rest/v1/engagement_settings?select=payload&payload->>Setting_Name=eq.'+[uri]::EscapeDataString($name)+'&payload->>source=eq.pipeline&limit=5'))){
  $f=$row.payload;if($f -is [string]){try{$f=$f|ConvertFrom-Json}catch{continue}}
  if($f -is [System.Array]){foreach($i in $f){if([string]$i.Setting_Name -eq $name){$f=$i;break}};if($f -is [System.Array]){continue}}
  if(-not $f){continue};$a=$f.Active;if($null -eq $a){$a=$f.active}
  if(-not($a -eq $true -or [string]$a -in @('True','true','1'))){continue}
  $v=[string]$f.Setting_Value;if(-not $v){$v=[string]$f.setting_value};if($v){return $v.Trim()}
 };return ''
}
$id='recGfkBzE2eLXdSnn'
$row=(SupaGet ('/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=publish_status,published_at,platform_post_url,publish_asset_url,studio_preview_url,error_messages&limit=1'))[0]
if($row.published_at -or $row.platform_post_url -or $row.publish_status -eq 'Published'){Emit @{ok=$true;already=$true};exit 0}
$bag=Bag $row
$preview=[string]$row.publish_asset_url;if(-not $preview){$preview=[string]$row.studio_preview_url};if(-not $preview){$preview=[string]$bag.Publish_Asset_URL}
if($preview -notmatch '^https://media\.chicagoshining\.com/'){throw 'no_cdn'}
$page=SV 'MIAMI_FACEBOOK_PAGE_ID';$token=SV 'MIAMI_FACEBOOK_PAGE_ACCESS_TOKEN'
$ver=SV 'FACEBOOK_GRAPH_API_VERSION';if(-not $ver){$ver=SV 'META_GRAPH_API_VERSION'};if(-not $ver){$ver='v25.0'}
if(-not $page -or -not $token){throw 'no_miami_settings'}
$prev=[string]$bag.Platform_Media_ID;$cleared=$false
if($prev){
 $after='';$matched=$false
 for($i=0;$i -lt 3;$i++){
  $u='https://graph.facebook.com/'+$ver+'/'+$page+'/stories?fields=post_id,media_id,status,url&limit=100'
  if($after){$u=$u+'&after='+[uri]::EscapeDataString($after)}
  $st=Invoke-RestMethod $u -Headers @{Authorization=('Bearer '+$token)} -TimeoutSec 20
  $hit=@($st.data|?{[string]$_.media_id -eq $prev})[0]
  if($hit){
   $status=([string]$hit.status).ToUpper();$post=[string]$hit.post_id
   if(@('PUBLISHED','ARCHIVED') -contains $status -and $post -match '^\d{6,30}$'){
    $bag.Platform_Post_ID=$post;$bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.FB_Publish_Status='Published';$bag.Auto_Publish_Enabled=$false
    $bag.Studio_Publish_Dispatch_Note='QA-AUTOVERIFY-RECOVERED: miami media_id'
    $now=(Get-Date).ToUniversalTime().ToString('o')
    $null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hp -Method Patch -Body (@{publish_status='Published';output_status='Published';fb_publish_status='Published';published_at=$now;auto_publish_enabled=$false;publish_retry_eligible=$false;updated_at=$now;error_messages=$bag}|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
    Emit @{ok=$true;action='verified';post=$post};exit 0
   }
   $matched=$true;break
  }
  $after=[string]$st.paging.cursors.after;if(-not $after){break}
 }
 if($matched){throw 'story_unconfirmed'}
 $bag.Platform_Media_ID='';$bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Studio_Publish_Dispatch_Note='miami-6967-clear-orphan'
 $null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hp -Method Patch -Body (@{publish_status='Ready to Publish';auto_publish_enabled=$true;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
 $cleared=$true
}
$su='https://graph.facebook.com/'+$ver+'/'+$page+'/video_stories'
$start=Invoke-RestMethod $su -Method Post -Body @{upload_phase='start';access_token=$token} -TimeoutSec 60
$vid=[string]$start.video_id;$uurl=[string]$start.upload_url
if(-not $vid -or -not $uurl){throw 'start_fail'}
$bag.Platform_Media_ID=$vid;$bag.Publish_Error_Stage='';$bag.Publish_Error_Message=''
$bag.Studio_Publish_Dispatch_Note='miami-6967-graph-start'
$bag.Studio_Publish_Dispatch_Count=([int]([string]$bag.Studio_Publish_Dispatch_Count)+1)
$bag.Studio_Publish_Dispatch_At=(Get-Date).ToUniversalTime().ToString('o')
$bag.Publish_Asset_URL=$preview;$bag.FB_Slideshow_Public_URL=$preview;$bag.FB_Slideshow_Status='Video Ready'
$null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hp -Method Patch -Body (@{publish_status='Publishing';auto_publish_enabled=$true;publish_asset_url=$preview;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
$mp4=Join-Path $env:TEMP ('m6967.mp4')
$dl=curl.exe -sS --max-time 180 -L -o $mp4 -w '%{http_code}' -A 'chicagoshining-studio-api/publish-dispatch' $preview
if([int]$dl -lt 200 -or [int]$dl -ge 300 -or -not(Test-Path $mp4)){throw ('cdn_'+$dl)}
$up=curl.exe -sS --max-time 240 -o (Join-Path $env:TEMP 'm6967u.json') -w '%{http_code}' -X POST $uurl -H ('Authorization: OAuth '+$token) -H 'offset: 0' -H ('file_size: '+((Get-Item $mp4).Length)) -H 'Content-Type: application/octet-stream' --data-binary ('@'+$mp4)
Remove-Item $mp4 -Force -ErrorAction SilentlyContinue
if([int]$up -lt 200 -or [int]$up -ge 300){throw ('up_'+$up)}
$fin=Invoke-RestMethod $su -Method Post -Body @{upload_phase='finish';video_id=$vid;access_token=$token} -TimeoutSec 90
$post=[string]$fin.post_id
if($fin.success -ne $true -or $post -notmatch '^\d{6,30}$'){throw ('fin_'+[string]$fin.error.message)}
$bag.Platform_Post_ID=$post;$bag.Platform_Media_ID=$vid;$bag.FB_Publish_Status='Published'
$bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Auto_Publish_Enabled=$false;$bag.Studio_Publish_Dispatch_Note='miami-6967-graph-published'
$now=(Get-Date).ToUniversalTime().ToString('o')
$null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hp -Method Patch -Body (@{publish_status='Published';output_status='Published';fb_publish_status='Published';published_at=$now;auto_publish_enabled=$false;publish_retry_eligible=$false;updated_at=$now;error_messages=$bag}|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
Emit @{ok=$true;action='published';post=$post;media=$vid;cleared=$cleared}
