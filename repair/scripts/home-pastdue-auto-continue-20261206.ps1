$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Emit($o){Write-Output ('HOME_PD_CONT='+((($o|ConvertTo-Json -Compress -Depth 6)|Out-String).Trim()))}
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
function Pulse($s,$id){
 $req=Join-Path $env:TEMP ('pdc-'+$s+'.json');$resp=Join-Path $env:TEMP ('pdcr-'+$s+'.json')
 Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline
 $c=curl.exe -sS --max-time 240 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$s) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req)
 $b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''}
 @{stage=$s;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value}
}
function Car($id){(SupaGet ('/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=ig_carousel_status,error_messages&limit=1'))[0]}
$out=New-Object System.Collections.Generic.List[object];$due=(Get-Date).ToUniversalTime().ToString('o')
$yt=@(SupaGet ('/rest/v1/platform_outputs?test_run_id=is.null&published_at=is.null&platform_output_type=eq.YouTube%20Short&scheduled_post_date=lt.'+[uri]::EscapeDataString($due)+'&publish_status=in.(Publishing,Ready%20to%20Publish,Ready%20to%20Schedule)&order=scheduled_post_date.asc&limit=6&select=output_number,airtable_record_id,error_messages'))
foreach($row in $yt){
 $id=[string]$row.airtable_record_id;$n=[int]$row.output_number;$bag=Bag $row
 $ytid=[string]$bag.YouTube_Video_ID;if($ytid -notmatch '^[A-Za-z0-9_-]{6,}$'){$ytid=[string]$bag.Platform_Post_ID}
 if($ytid -notmatch '^[A-Za-z0-9_-]{6,}$'){continue}
 $bag.Platform_Post_ID=$ytid;$bag.Platform_Post_URL=('https://youtube.com/shorts/'+$ytid)
 $bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Studio_Publish_Dispatch_Note='home-pd-cont:yt-id-present'
 $now=(Get-Date).ToUniversalTime().ToString('o')
 try{PatchJson $id @{publish_status='Published';output_status='Published';published_at=$now;platform_post_url=$bag.Platform_Post_URL;auto_publish_enabled=$false;updated_at=$now;error_messages=$bag};[void]$out.Add(@{n=$n;action='yt_stamp';ytid=$ytid})}catch{[void]$out.Add(@{n=$n;err=[string]$_.Exception.Message})}
}
$cars=@(SupaGet ('/rest/v1/platform_outputs?test_run_id=is.null&do_not_publish=eq.false&published_at=is.null&platform_output_type=eq.Instagram%20Carousel&scheduled_post_date=lt.'+[uri]::EscapeDataString($due)+'&publish_status=in.(Ready%20to%20Publish,Publishing)&order=scheduled_post_date.asc&limit=2&select=output_number,airtable_record_id,ig_carousel_status,selected_assets,error_messages'))
foreach($row in $cars){
 $id=[string]$row.airtable_record_id;$n=[int]$row.output_number
 try{
  $sa=$row.selected_assets;$clips=@();if($sa -and $sa.selected_clips){$clips=@($sa.selected_clips)}
  $bag0=Bag $row;$err=[string]$bag0.IG_Carousel_Error_Message;$st0=[string]$row.ig_carousel_status
  # NYC 10904: Speakeasy raw AP0C fails "no C9 final slides" while lettered CDN
  # clips already sit on selected_assets. Rearm for Worker pulseAp0cSlides.
  if($clips.Count -ge 2 -and ($err -match 'no C9 final slides' -or ($st0 -eq 'Retry Pending' -and $err -match 'AP0C'))){
   $i=1;foreach($c in $clips){$u=[string]$c.url;if(-not $u){$u=[string]$c.src};if($u){$bag0.("Selected_Clip_${i}_URL")=$u;$bag0.("Clip_${i}_URL")=$u;if($c.media_asset_record_id){$bag0.("Selected_Clip_${i}_Media_Asset_ID")=[string]$c.media_asset_record_id};$i++}}
   $bag0.IG_Carousel_Error_Message='';$bag0.IG_Carousel_Error_Stage='';$bag0.Publish_Error_Message='';$bag0.Publish_Error_Stage=''
   $bag0.Studio_Publish_Dispatch_Note='home-pd-cont:rearm-ap0c-c9';$bag0.Publish_Method='Automated';$bag0.Publish_Attempt_Count=0
   PatchJson $id @{ig_carousel_status='Ready for Asset Prep';publish_status='Ready to Publish';auto_publish_enabled=$true;publish_method='Automated';publish_retry_eligible=$true;publish_next_retry_at=$null;do_not_publish=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag0}
   [void]$out.Add(@{n=$n;action='rearm_ap0c_c9'});[void]$out.Add((Pulse 'ap0c' $id));Start-Sleep 4
  }
  elseif($clips.Count -ge 2 -and $err -match 'native_ig_gallery_manifest_incomplete|native_ig_gallery_original_source_mismatch'){
   $fb=[pscustomobject]@{authority='home-pd-legacy-lettered-fallback';source='pastdue-auto-continue';version=1}
   $bag=Bag $row;$bag.Selected_Assets_JSON=(($fb|ConvertTo-Json -Compress)|Out-String).Trim()
   $bag.IG_Carousel_Error_Message='';$bag.IG_Carousel_Error_Stage='';$bag.Publish_Error_Message='';$bag.Publish_Error_Stage=''
   $bag.Studio_Publish_Dispatch_Note='home-pd-cont:legacy-fallthrough';$bag.Publish_Method='Automated';$bag.Publish_Attempt_Count=0
   PatchJson $id @{selected_assets=$fb;ig_carousel_status='Assets Ready';publish_status='Ready to Publish';auto_publish_enabled=$true;publish_method='Automated';publish_retry_eligible=$true;do_not_publish=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}
   [void]$out.Add(@{n=$n;action='legacy_fallthrough'});[void]$out.Add((Pulse 'ap0c' $id));Start-Sleep 4;[void]$out.Add((Pulse 'ap1c' $id));Start-Sleep 6
  }
  $st=[string](Car $id).ig_carousel_status
  if($st -eq 'Children Processing' -or $st -eq 'Creating Children'){[void]$out.Add(@{n=$n;p2=(Pulse 'ap2c' $id)});Start-Sleep 8;$st=[string](Car $id).ig_carousel_status}
  if($st -eq 'Children Ready'){[void]$out.Add(@{n=$n;p3=(Pulse 'ap3c' $id)});Start-Sleep 3;$st=[string](Car $id).ig_carousel_status}
  if($st -eq 'Parent Processing'){[void]$out.Add(@{n=$n;p3p=(Pulse 'ap3p' $id)});Start-Sleep 4;$st=[string](Car $id).ig_carousel_status}
  if($st -eq 'Parent Ready'){[void]$out.Add(@{n=$n;p4=(Pulse 'ap4c' $id)});Start-Sleep 3;$st=[string](Car $id).ig_carousel_status}
  if($st -eq 'Publishing'){[void]$out.Add(@{n=$n;p5=(Pulse 'ap5c' $id)})}
  $after=(SupaGet ('/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=publish_status,published_at,ig_carousel_status,platform_post_url,error_messages&limit=1'))[0]
  [void]$out.Add(@{n=$n;after=@{ps=$after.publish_status;pub=$after.published_at;car=$after.ig_carousel_status;url=[string]$after.platform_post_url;post=[string]$after.error_messages.Platform_Post_ID}})
 }catch{[void]$out.Add(@{n=$n;err=[string]$_.Exception.Message})}
}
Emit @{ok=$true;count=$out.Count;results=@($out.ToArray())}
