$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hp=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Emit($obj){$j=(($obj|ConvertTo-Json -Compress -Depth 6)|Out-String).Trim();Write-Output ('HOME_FB6967='+$j)}
# curl.exe avoids Speakeasy Invoke-WebRequest NRE and IRM 1-row Object[] payload quirk
function SupaGet($path){
 $tmp=Join-Path $env:TEMP ('sb-'+[guid]::NewGuid().ToString('n')+'.json')
 $code=curl.exe -sS --max-time 30 -o $tmp -w '%{http_code}' -H ('apikey: '+$k) -H ('Authorization: Bearer '+$k) -H 'Accept: application/json' ($sb+$path)
 if([int]$code -lt 200 -or [int]$code -ge 300){throw ('supabase_get_'+$code+'_'+$path)}
 $txt=[string](Get-Content -LiteralPath $tmp -Raw);Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
 if(-not $txt){return @()}
 $data=$txt|ConvertFrom-Json
 if($null -eq $data){return @()}
 if($data -is [System.Array]){return @($data)}
 return @($data)
}
function SettingVal($name){
 $rows=SupaGet ('/rest/v1/engagement_settings?select=payload&payload->>Setting_Name=eq.'+[uri]::EscapeDataString($name)+'&payload->>source=eq.pipeline&limit=5')
 foreach($row in $rows){
  $f=$row.payload
  if($f -is [string]){try{$f=$f|ConvertFrom-Json}catch{continue}}
  if($f -is [System.Array]){
   foreach($item in $f){if([string]$item.Setting_Name -eq $name -or [string]$item.setting_name -eq $name){$f=$item;break}}
   if($f -is [System.Array]){continue}
  }
  if(-not $f){continue}
  $act=$f.Active;if($null -eq $act){$act=$f.active}
  $ok=($act -eq $true -or [string]$act -eq 'True' -or [string]$act -eq 'true' -or [string]$act -eq '1')
  if(-not $ok){continue}
  $v=[string]$f.Setting_Value;if(-not $v){$v=[string]$f.setting_value}
  if($v){return $v.Trim()}
 }
 return ''
}
$id='recGfkBzE2eLXdSnn'
$row=(SupaGet ('/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=error_messages,published_at&limit=1'))[0]
if($row.published_at){Emit @{ok=$true;already=$true};exit 0}
$bag=Bag $row;$media=[string]$bag.Platform_Media_ID
$page=SettingVal 'MIAMI_FACEBOOK_PAGE_ID';$token=SettingVal 'MIAMI_FACEBOOK_PAGE_ACCESS_TOKEN'
$ver=SettingVal 'FACEBOOK_GRAPH_API_VERSION';if(-not $ver){$ver=SettingVal 'META_GRAPH_API_VERSION'};if(-not $ver){$ver='v25.0'}
$verified=$false;$evidence=$null;$reason='no_match'
if(-not $media){$reason='missing_media'}elseif(-not $page -or -not $token){$reason='missing_miami_settings'}else{
 try{
  $after='';$pages=0;$unique=$null
  while($pages -lt 4){
   $u='https://graph.facebook.com/'+$ver+'/'+$page+'/stories?fields=post_id,media_id,status,url,creation_time&limit=100'
   if($after){$u=$u+'&after='+[uri]::EscapeDataString($after)}
   $stories=Invoke-RestMethod $u -Headers @{Authorization=('Bearer '+$token);Accept='application/json'} -TimeoutSec 20
   $pages++
   $hits=@($stories.data|?{[string]$_.media_id -eq $media})
   if($hits.Count -gt 1 -or ($hits.Count -eq 1 -and $unique)){$reason='ambiguous_remote_story';$unique=$null;break}
   if($hits.Count -eq 1){
    $h=$hits[0];$st=([string]$h.status).ToUpper()
    if(@('PUBLISHED','ARCHIVED') -notcontains $st){$reason='remote_story_not_confirmed_published';$unique=$null;break}
    $post=[string]$h.post_id;if($post -notmatch '^\d{6,30}$'){$reason='remote_story_not_confirmed_published';$unique=$null;break}
    $url=[string]$h.url;if($url -notmatch '^https://(?:www\.)?facebook\.com/'){$url=$null}
    $publishedAt=$null;if($h.creation_time){try{$publishedAt=[DateTimeOffset]::FromUnixTimeSeconds([int64]$h.creation_time).UtcDateTime.ToString('o')}catch{}}
    $unique=@{post_id=$post;url=$url;published_at=$publishedAt;remote_status=$st}
   }
   $after=[string]$stories.paging.cursors.after;if(-not $after){break}
  }
  if($unique){$evidence=$unique;$verified=$true;$reason='verified_published'}elseif($reason -eq 'no_match'){$reason='no_published_story_evidence'}
 }catch{$reason='meta_read_unavailable'}
}
if($verified){
 $bag.Platform_Post_ID=$evidence.post_id;if($evidence.url){$bag.Platform_Post_URL=$evidence.url}
 $bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.FB_Publish_Status='Published';$bag.Auto_Publish_Enabled=$false
 $bag.Studio_Publish_Dispatch_Note='QA-AUTOVERIFY-RECOVERED: curl miami settings exact media_id; no duplicate Graph send'
 $patch=@{publish_status='Published';output_status='Published';fb_publish_status='Published';auto_publish_enabled=$false;publish_retry_eligible=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}
 if($evidence.url){$patch.platform_post_url=$evidence.url}
 if($evidence.published_at){$patch.published_at=$evidence.published_at}else{$patch.published_at=(Get-Date).ToUniversalTime().ToString('o')}
 $null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hp -Method Patch -Body ($patch|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
 Emit @{ok=$true;action='verified';post=$evidence.post_id;status=$evidence.remote_status}
}else{
 $bag.Publish_Error_Stage='FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING'
 $bag.Publish_Error_Message='Exact Meta Story media ID requires remote verification; no duplicate create allowed.'
 $bag.Studio_Publish_Dispatch_Note=('fb-story-arm-remote-verify:'+$reason)
 $null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hp -Method Patch -Body (@{publish_status='Failed';publish_retry_eligible=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
 Emit @{ok=$true;action='armed';media=$media;reason=$reason;has_page=[bool]$page;has_token=[bool]$token;page_len=$page.Length;token_len=$token.Length;ver=$ver;sb_host=([uri]$sb).Host}
}
