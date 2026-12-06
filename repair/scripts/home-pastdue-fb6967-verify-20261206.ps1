$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Emit($obj){$j=(($obj|ConvertTo-Json -Compress -Depth 6)|Out-String).Trim();Write-Output ('HOME_FB6967='+$j)}
function IsActive($a){if($a -eq $true){return $true};$t=[string]$a;return ($t -eq 'True' -or $t -eq 'true' -or $t -eq '1')}
function Pay($raw){if($null -eq $raw){return $null};if($raw -is [string]){try{return ($raw|ConvertFrom-Json)}catch{return $null}};return $raw}
$id='recGfkBzE2eLXdSnn'
$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=error_messages,published_at&limit=1') -Headers $hr -Method Get -TimeoutSec 30)[0]
if($row.published_at){Emit @{ok=$true;already=$true};exit 0}
$bag=Bag $row;$media=[string]$bag.Platform_Media_ID
$wanted=@('MIAMI_FACEBOOK_PAGE_ID','MIAMI_FACEBOOK_PAGE_ACCESS_TOKEN','FACEBOOK_GRAPH_API_VERSION','META_GRAPH_API_VERSION')
$cfg=@{};$diagHits=0;$diagNames=New-Object System.Collections.Generic.List[string];$payloadKind='none';$settings=@();$loadPath='none'
try{
 $or=($wanted|%{ 'payload->>Setting_Name.eq.'+$_ }) -join ','
 $q=$sb+'/rest/v1/engagement_settings?select=payload&payload->>source=eq.pipeline&or=('+$or+')&limit=20'
 $settings=@(Invoke-RestMethod $q -Headers $hr -Method Get -TimeoutSec 30);$loadPath='filtered'
}catch{$settings=@();$loadPath='filtered_fail'}
foreach($s in $settings){
 $f=Pay $s.payload;if(-not $f){continue}
 if($payloadKind -eq 'none'){$payloadKind=$f.GetType().Name}
 $n=[string]$f.Setting_Name;if(-not $n){$n=[string]$f.setting_name}
 if($wanted -notcontains $n){continue}
 if(-not (IsActive $f.Active)){if(-not (IsActive $f.active)){continue}}
 $diagHits++;if(-not $diagNames.Contains($n)){[void]$diagNames.Add($n)}
 $val=[string]$f.Setting_Value;if(-not $val){$val=[string]$f.setting_value}
 if(-not $cfg.ContainsKey($n) -and $val){$cfg[$n]=$val.Trim()}
}
# Fallback: full scan, no Active/source gate (name match only)
if(-not $cfg.ContainsKey('MIAMI_FACEBOOK_PAGE_ID') -or -not $cfg.ContainsKey('MIAMI_FACEBOOK_PAGE_ACCESS_TOKEN')){
 $all=@(Invoke-RestMethod ($sb+'/rest/v1/engagement_settings?select=payload&limit=500') -Headers $hr -Method Get -TimeoutSec 30)
 $loadPath=$loadPath+'+scan500';$settings=$all
 foreach($s in $all){
  $f=Pay $s.payload;if(-not $f){continue}
  if($payloadKind -eq 'none'){$payloadKind=$f.GetType().Name}
  $n=[string]$f.Setting_Name;if(-not $n){$n=[string]$f.setting_name}
  if($wanted -notcontains $n){continue}
  $val=[string]$f.Setting_Value;if(-not $val){$val=[string]$f.setting_value}
  if($val -and -not $cfg.ContainsKey($n)){$cfg[$n]=$val.Trim();$diagHits++;if(-not $diagNames.Contains($n)){[void]$diagNames.Add($n)}}
 }
}
$page=$cfg['MIAMI_FACEBOOK_PAGE_ID'];$token=$cfg['MIAMI_FACEBOOK_PAGE_ACCESS_TOKEN']
$ver=$cfg['FACEBOOK_GRAPH_API_VERSION'];if(-not $ver){$ver=$cfg['META_GRAPH_API_VERSION']};if(-not $ver){$ver='v25.0'}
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
 $bag.Studio_Publish_Dispatch_Note='QA-AUTOVERIFY-RECOVERED: miami settings exact media_id; no duplicate Graph send'
 $patch=@{publish_status='Published';output_status='Published';fb_publish_status='Published';auto_publish_enabled=$false;publish_retry_eligible=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}
 if($evidence.url){$patch.platform_post_url=$evidence.url}
 if($evidence.published_at){$patch.published_at=$evidence.published_at}else{$patch.published_at=(Get-Date).ToUniversalTime().ToString('o')}
 $null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Method Patch -Body ($patch|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
 Emit @{ok=$true;action='verified';post=$evidence.post_id;status=$evidence.remote_status}
}else{
 $bag.Publish_Error_Stage='FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING'
 $bag.Publish_Error_Message='Exact Meta Story media ID requires remote verification; no duplicate create allowed.'
 $bag.Studio_Publish_Dispatch_Note=('fb-story-arm-remote-verify:'+$reason)
 $null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Method Patch -Body (@{publish_status='Failed';publish_retry_eligible=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
 Emit @{ok=$true;action='armed';media=$media;reason=$reason;has_page=[bool]$page;has_token=[bool]$token;settings_n=@($settings).Count;hits=$diagHits;names=($diagNames -join ',');payload_kind=$payloadKind;load=$loadPath}
}
