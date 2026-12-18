$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Emit($o){Write-Output ('HOME_PD_FB_FIN='+((($o|ConvertTo-Json -Compress -Depth 5)|Out-String).Trim()))}
function SupaGet($path){
 $tmp=Join-Path $env:TEMP ('sb-'+[guid]::NewGuid().ToString('n')+'.json')
 $code=curl.exe -sS --max-time 30 -o $tmp -w '%{http_code}' -H ('apikey: '+$k) -H ('Authorization: Bearer '+$k) -H 'Accept: application/json' ($sb+$path)
 if([int]$code -lt 200 -or [int]$code -ge 300){throw ('sb_'+$code)}
 $txt=[string](Get-Content -LiteralPath $tmp -Raw);Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
 if(-not $txt){return @()};$d=$txt|ConvertFrom-Json;if($null -eq $d){return @()};if($d -is [System.Array]){return @($d)};return @($d)
}
function PatchJson($id,$obj){
 $tmp=Join-Path $env:TEMP ('patch-'+[guid]::NewGuid().ToString('n')+'.json')
 [IO.File]::WriteAllText($tmp,($obj|ConvertTo-Json -Compress -Depth 20))
 $code=curl.exe -sS --max-time 45 -o (Join-Path $env:TEMP 'patch-out.json') -w '%{http_code}' -X PATCH ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -H ('apikey: '+$k) -H ('Authorization: Bearer '+$k) -H 'Content-Type: application/json' -H 'Prefer: return=minimal' --data-binary ('@'+$tmp)
 Remove-Item $tmp -Force -ErrorAction SilentlyContinue
 if([int]$code -lt 200 -or [int]$code -ge 300){throw ('patch_'+$code)}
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
function Prefix($name){if($name -match 'Los Angeles|\bLA\b'){return 'LA_'};if($name -match 'Miami'){return 'MIAMI_'};if($name -match 'New York|\bNYC\b'){return 'NYC_'};return ''}
$tips=@(
 @{n=11611;id='recnf9HqYgEERO6OI'},
 @{n=9014;id='rec1w3EcKKpqwJ20j'}
)
$out=New-Object System.Collections.Generic.List[object]
foreach($t in $tips){
 $id=$t.id;$n=$t.n
 $row=(SupaGet ('/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=published_at,platform_post_url,publish_hold_reason,content_item_airtable_id,error_messages&limit=1'))[0]
 if($row.published_at -or $row.platform_post_url){[void]$out.Add(@{n=$n;skip='live'});continue}
 if([string]$row.publish_hold_reason){[void]$out.Add(@{n=$n;skip='hold'});continue}
 $bag=Bag $row;$vid=[string]$bag.Platform_Media_ID
 if($vid -notmatch '^\d{6,}$'){[void]$out.Add(@{n=$n;skip='no_media'});continue}
 $ci=[string]$row.content_item_airtable_id;$pname=''
 if($ci){$cir=(SupaGet ('/rest/v1/content_items?airtable_record_id=eq.'+$ci+'&select=content_profile_id&limit=1'))[0];if($cir.content_profile_id){$pr=(SupaGet ('/rest/v1/content_profiles?id=eq.'+$cir.content_profile_id+'&select=profile_name&limit=1'))[0];$pname=[string]$pr.profile_name}}
 $px=Prefix $pname;$page=SettingVal ($px+'FACEBOOK_PAGE_ID');$token=SettingVal ($px+'FACEBOOK_PAGE_ACCESS_TOKEN')
 if(-not $page -or -not $token){$page=SettingVal 'FACEBOOK_PAGE_ID';$token=SettingVal 'FACEBOOK_PAGE_ACCESS_TOKEN'}
 $ver=SettingVal 'FACEBOOK_GRAPH_API_VERSION';if(-not $ver){$ver='v25.0'}
 if(-not $page -or -not $token){[void]$out.Add(@{n=$n;skip='no_settings';px=$px});continue}
 try{
  $su='https://graph.facebook.com/'+$ver+'/'+$page+'/video_stories'
  $fin=Invoke-RestMethod $su -Method Post -Body @{upload_phase='finish';video_id=$vid;access_token=$token} -TimeoutSec 90
  $post=[string]$fin.post_id
  if($fin.success -eq $true -and $post -match '^\d{6,30}$'){
   $bag.Platform_Post_ID=$post;$bag.FB_Publish_Status='Published';$bag.Auto_Publish_Enabled=$false
   $bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Studio_Publish_Dispatch_Note='home-pd-fb-finish-existing'
   $now=(Get-Date).ToUniversalTime().ToString('o')
   PatchJson $id @{publish_status='Published';output_status='Published';fb_publish_status='Published';published_at=$now;auto_publish_enabled=$false;publish_retry_eligible=$false;updated_at=$now;error_messages=$bag}
   [void]$out.Add(@{n=$n;action='finished';post=$post;media=$vid;px=$px});continue
  }
  $bag.Publish_Error_Stage='FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING'
  $bag.Publish_Error_Message='Exact Meta Story media ID requires remote verification; no duplicate create allowed.'
  $bag.Studio_Publish_Dispatch_Note='home-pd-fb-remote-verify'
  PatchJson $id @{publish_status='Failed';publish_retry_eligible=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}
  [void]$out.Add(@{n=$n;action='remote_verify';media=$vid})
 }catch{[void]$out.Add(@{n=$n;err=[string]$_.Exception.Message})}
}
Emit @{ok=$true;count=$out.Count;results=@($out.ToArray())}
