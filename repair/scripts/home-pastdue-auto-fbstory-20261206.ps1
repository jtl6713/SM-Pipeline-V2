$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Emit($o){Write-Output ('HOME_PD_FB='+((($o|ConvertTo-Json -Compress -Depth 5)|Out-String).Trim()))}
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
$due=(Get-Date).ToUniversalTime().ToString('o')
$q='/rest/v1/platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&published_at=is.null&platform_post_url=is.null&output_status=eq.Approved%20for%20Publishing&review_status=eq.Approved&platform_output_type=eq.Facebook%20Story&scheduled_post_date=lt.'+[uri]::EscapeDataString($due)+'&publish_status=in.(Ready%20to%20Schedule,Ready%20to%20Publish,Publishing)&order=scheduled_post_date.asc&limit=3&select=output_number,airtable_record_id,publish_asset_url,studio_preview_url,content_item_airtable_id,publish_hold_reason,error_messages'
$rows=@(SupaGet $q);$out=New-Object System.Collections.Generic.List[object]
foreach($row in $rows){
 $id=[string]$row.airtable_record_id;$n=[int]$row.output_number;if(-not $id){continue}
 if([string]$row.publish_hold_reason){[void]$out.Add(@{n=$n;skip='hold'});continue}
 $bag=Bag $row;$prev=[string]$bag.Platform_Media_ID
 # has_media: finish-only via home-pastdue-fbstory-finish-media (no duplicate Graph start)
 if($prev -match '^\d{6,}$'){[void]$out.Add(@{n=$n;skip='has_media';media=$prev});continue}
 $preview=[string]$row.publish_asset_url;if(-not $preview){$preview=[string]$row.studio_preview_url};if(-not $preview){$preview=[string]$bag.Publish_Asset_URL}
 if($preview -notmatch '^https://media\.chicagoshining\.com/'){[void]$out.Add(@{n=$n;skip='no_cdn'});continue}
 $ci=[string]$row.content_item_airtable_id;$pname=''
 if($ci){$cir=(SupaGet ('/rest/v1/content_items?airtable_record_id=eq.'+$ci+'&select=content_profile_id&limit=1'))[0];if($cir.content_profile_id){$pr=(SupaGet ('/rest/v1/content_profiles?id=eq.'+$cir.content_profile_id+'&select=profile_name&limit=1'))[0];$pname=[string]$pr.profile_name}}
 $px=Prefix $pname;$page=SettingVal ($px+'FACEBOOK_PAGE_ID');$token=SettingVal ($px+'FACEBOOK_PAGE_ACCESS_TOKEN')
 if(-not $page -or -not $token){$page=SettingVal 'FACEBOOK_PAGE_ID';$token=SettingVal 'FACEBOOK_PAGE_ACCESS_TOKEN'}
 $ver=SettingVal 'FACEBOOK_GRAPH_API_VERSION';if(-not $ver){$ver='v25.0'}
 if(-not $page -or -not $token){[void]$out.Add(@{n=$n;skip='no_settings';px=$px;pname=$pname});continue}
 try{
  $su='https://graph.facebook.com/'+$ver+'/'+$page+'/video_stories'
  $start=Invoke-RestMethod $su -Method Post -Body @{upload_phase='start';access_token=$token} -TimeoutSec 60
  $vid=[string]$start.video_id;$uurl=[string]$start.upload_url
  if(-not $vid -or -not $uurl){[void]$out.Add(@{n=$n;skip='start_fail'});continue}
  $bag.Platform_Media_ID=$vid;$bag.Publish_Error_Stage='';$bag.Publish_Error_Message=''
  $bag.Studio_Publish_Dispatch_Note='home-pd-auto-fb-start';$bag.Publish_Asset_URL=$preview
  $bag.Studio_Publish_Dispatch_Count=([int]([string]$bag.Studio_Publish_Dispatch_Count)+1)
  PatchJson $id @{publish_status='Publishing';publish_asset_url=$preview;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}
  $mp4=Join-Path $env:TEMP ('pdfb.mp4')
  $dl=curl.exe -sS --max-time 180 -L -o $mp4 -w '%{http_code}' -A 'chicagoshining-studio-api/publish-dispatch' $preview
  if([int]$dl -lt 200 -or [int]$dl -ge 300){[void]$out.Add(@{n=$n;skip=('cdn_'+$dl)});continue}
  $up=curl.exe -sS --max-time 240 -o (Join-Path $env:TEMP 'pdfbu.json') -w '%{http_code}' -X POST $uurl -H ('Authorization: OAuth '+$token) -H 'offset: 0' -H ('file_size: '+((Get-Item $mp4).Length)) -H 'Content-Type: application/octet-stream' --data-binary ('@'+$mp4)
  Remove-Item $mp4 -Force -ErrorAction SilentlyContinue
  if([int]$up -lt 200 -or [int]$up -ge 300){[void]$out.Add(@{n=$n;skip=('up_'+$up);media=$vid});continue}
  $fin=Invoke-RestMethod $su -Method Post -Body @{upload_phase='finish';video_id=$vid;access_token=$token} -TimeoutSec 90
  $post=[string]$fin.post_id
  if($fin.success -ne $true -or $post -notmatch '^\d{6,30}$'){[void]$out.Add(@{n=$n;skip='finish';media=$vid});continue}
  $bag.Platform_Post_ID=$post;$bag.Platform_Media_ID=$vid;$bag.FB_Publish_Status='Published'
  $bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Auto_Publish_Enabled=$false;$bag.Studio_Publish_Dispatch_Note='home-pd-auto-fb-published'
  $now=(Get-Date).ToUniversalTime().ToString('o')
  PatchJson $id @{publish_status='Published';output_status='Published';fb_publish_status='Published';published_at=$now;auto_publish_enabled=$false;publish_retry_eligible=$false;updated_at=$now;error_messages=$bag}
  [void]$out.Add(@{n=$n;action='published';post=$post;media=$vid;px=$px})
 }catch{[void]$out.Add(@{n=$n;err=[string]$_.Exception.Message})}
}
Emit @{ok=$true;count=$out.Count;results=@($out.ToArray())}
