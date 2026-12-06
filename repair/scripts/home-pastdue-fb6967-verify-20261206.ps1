$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
function EOpt($n){try{E $n}catch{''}}
$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
$id='recGfkBzE2eLXdSnn'
$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=error_messages,published_at&limit=1') -Headers $hr -TimeoutSec 30)[0]
if($row.published_at){$j=((@{ok=$true;already=$true}|ConvertTo-Json -Compress)|Out-String).Trim();Write-Output ('HOME_FB6967='+$j);exit 0}
$bag=Bag $row;$media=[string]$bag.Platform_Media_ID
$page=EOpt 'FACEBOOK_PAGE_ID';if(-not $page){$page=EOpt 'MIAMI_FACEBOOK_PAGE_ID'}
$token=EOpt 'FACEBOOK_PAGE_ACCESS_TOKEN';if(-not $token){$token=EOpt 'MIAMI_FACEBOOK_PAGE_ACCESS_TOKEN'}
$verified=$false;$evidence=$null
if($media -and $page -and $token){
 try{
  $stories=Invoke-RestMethod ('https://graph.facebook.com/v25.0/'+$page+'/stories?fields=post_id,media_id,status,url,creation_time&limit=100') -Headers @{Authorization=('Bearer '+$token);Accept='application/json'} -TimeoutSec 20
  $hits=@($stories.data|?{[string]$_.media_id -eq $media -and @('PUBLISHED','ARCHIVED') -contains ([string]$_.status).ToUpper()})
  if($hits.Count -eq 1){
   $h=$hits[0];$u=[string]$h.url;if($u -notmatch '^https://(?:www\.)?facebook\.com/'){$u=$null}
   $publishedAt=$null;if($h.creation_time){try{$publishedAt=[DateTimeOffset]::FromUnixTimeSeconds([int64]$h.creation_time).UtcDateTime.ToString('o')}catch{}}
   $evidence=@{post_id=[string]$h.post_id;url=$u;published_at=$publishedAt};$verified=$true
  }
 }catch{}
}
if($verified){
 $bag.Platform_Post_ID=$evidence.post_id;if($evidence.url){$bag.Platform_Post_URL=$evidence.url}
 $bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.FB_Publish_Status='Published';$bag.Auto_Publish_Enabled=$false
 $bag.Studio_Publish_Dispatch_Note='QA-AUTOVERIFY-RECOVERED media_id'
 $patch=@{publish_status='Published';output_status='Published';fb_publish_status='Published';auto_publish_enabled=$false;publish_retry_eligible=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}
 if($evidence.url){$patch.platform_post_url=$evidence.url}
 if($evidence.published_at){$patch.published_at=$evidence.published_at}else{$patch.published_at=(Get-Date).ToUniversalTime().ToString('o')}
 $null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Method Patch -Body ($patch|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
 $j=((@{ok=$true;action='verified';post=$evidence.post_id}|ConvertTo-Json -Compress)|Out-String).Trim();Write-Output ('HOME_FB6967='+$j)
}else{
 $bag.Publish_Error_Stage='FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING'
 $bag.Publish_Error_Message='Exact Meta Story media ID requires remote verification; no duplicate create allowed.'
 $bag.Studio_Publish_Dispatch_Note='fb-story-arm-remote-verify'
 $null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Method Patch -Body (@{publish_status='Failed';publish_retry_eligible=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
 $j=((@{ok=$true;action='armed';media=$media;has_token=[bool]$token;has_page=[bool]$page}|ConvertTo-Json -Compress)|Out-String).Trim();Write-Output ('HOME_FB6967='+$j)
}
