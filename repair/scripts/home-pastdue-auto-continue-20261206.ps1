$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET'
$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Emit($o){Write-Output ('HOME_PD_CONT='+((($o|ConvertTo-Json -Compress -Depth 6)|Out-String).Trim()))}
function SupaGet($path){
 $tmp=Join-Path $env:TEMP ('sb-'+[guid]::NewGuid().ToString('n')+'.json')
 $code=curl.exe -sS --max-time 30 -o $tmp -w '%{http_code}' -H ('apikey: '+$k) -H ('Authorization: Bearer '+$k) -H 'Accept: application/json' ($sb+$path)
 if([int]$code -lt 200 -or [int]$code -ge 300){throw ('sb_'+$code)}
 $txt=[string](Get-Content -LiteralPath $tmp -Raw);ri $tmp -Force -EA 0
 if(-not $txt){return @()};$d=$txt|ConvertFrom-Json;if($null -eq $d){return @()};if($d -is [System.Array]){return @($d)};return @($d)
}
function PatchJson($id,$obj){
 $tmp=Join-Path $env:TEMP ('patch-'+[guid]::NewGuid().ToString('n')+'.json')
 [IO.File]::WriteAllText($tmp,($obj|ConvertTo-Json -Compress -Depth 8))
 $code=curl.exe -sS --max-time 45 -o (Join-Path $env:TEMP 'patch-out.json') -w '%{http_code}' -X PATCH ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id) -H ('apikey: '+$k) -H ('Authorization: Bearer '+$k) -H 'Content-Type: application/json' -H 'Prefer: return=minimal' --data-binary ('@'+$tmp)
 ri $tmp -Force -EA 0;if([int]$code -lt 200 -or [int]$code -ge 300){throw ('patch_'+$code)}
}
function Pulse($s,$id){
 $req=Join-Path $env:TEMP ('pdc-'+$s+'.json');$resp=Join-Path $env:TEMP ('pdcr-'+$s+'.json')
 Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline
 $c=curl.exe -sS --max-time 240 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$s) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req)
 $b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''}
 $st=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value
 $rs=([regex]::Match($b,'"reason"\s*:\s*"([a-z0-9_]{3,80})"')).Groups[1].Value
 if(-not $rs){$rs=([regex]::Match($b,'\(([a-z0-9_]{3,80})\)')).Groups[1].Value}
 @{stage=$s;http=[int]$c;status=$st;reason=$rs}
}
function Car($id){(SupaGet ('/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=ig_carousel_status,error_messages&limit=1'))[0]}
$out=New-Object Collections.ArrayList;$due=(Get-Date).ToUniversalTime().ToString('o');$now=(Get-Date).ToUniversalTime().ToString('o')
# Live IG Reel URL → Published (receipt present).
$reels=@(SupaGet ('/rest/v1/platform_outputs?test_run_id=is.null&platform_output_type=eq.Instagram%20Reel&platform_post_url=not.is.null&publish_status=neq.Published&limit=4&select=output_number,airtable_record_id,platform_post_url,error_messages'))
foreach($row in $reels){
 $id=[string]$row.airtable_record_id;$n=[int]$row.output_number;$url=[string]$row.platform_post_url;$bag=Bag $row
 if($url -notmatch 'instagram\.com/reel/'){continue}
 try{$bag.Publish_Error_Message='';$bag.Publish_Error_Stage='';$bag.Studio_Publish_Dispatch_Note='pd:ig-live';$bag.Platform_Post_URL=$url
  PatchJson $id @{publish_status='Published';output_status='Published';published_at=$now;auto_publish_enabled=$false;publish_retry_eligible=$false;updated_at=$now;error_messages=$bag}
  [void]$out.Add(@{n=$n;action='ig_stamp';url=$url})
 }catch{[void]$out.Add(@{n=$n;err=[string]$_.Exception.Message})}
}
$cars=@(SupaGet ('/rest/v1/platform_outputs?test_run_id=is.null&do_not_publish=eq.false&published_at=is.null&publish_hold_reason=is.null&platform_output_type=eq.Instagram%20Carousel&scheduled_post_date=lt.'+[uri]::EscapeDataString($due)+'&publish_status=in.(Ready%20to%20Publish,Publishing)&order=scheduled_post_date.asc&limit=3&select=output_number,airtable_record_id,ig_carousel_status,selected_assets,error_messages,publish_retry_eligible'))
foreach($row in $cars){
 $id=[string]$row.airtable_record_id;$n=[int]$row.output_number
 try{
  $sa=$row.selected_assets;$clips=@();if($sa -and $sa.selected_clips){$clips=@($sa.selected_clips)}
  $bag0=Bag $row;$err=[string]$bag0.IG_Carousel_Error_Message;$st0=[string]$row.ig_carousel_status
  if($err -match 'AMBIGUOUS-PARENT' -or ($st0 -eq 'Retry Pending' -and $err -match 'AP3C' -and $err -match 'HTTP 500' -and $row.publish_retry_eligible -eq $false)){[void]$out.Add(@{n=$n;skip='ap3c_ambiguous'});continue}
  if($clips.Count -lt 2){$rb=@();for($i=1;$i -le 10;$i++){$u=[string]$bag0.("Selected_Clip_${i}_URL");if(-not $u){$u=[string]$bag0.("Clip_${i}_URL")};if($u -match '^https://media\.chicagoshining\.com/'){$rb+=@{order=$i;url=$u;src=$u;aspect_ratio='4:5'}}};if($rb.Count -ge 2){$clips=$rb}}
  $auth=[string]$sa.authority;$lettered=($auth -eq 'home-pd-legacy-lettered-fallback' -or ([string]$bag0.Selected_Clip_1_URL -match '/lettered/'))
  if($lettered -and $clips.Count -ge 2 -and $err -match 'incomplete_slide_set|RETRY-FENCED|canonical_slides_missing|no C9 final slides'){
   $i=1;foreach($c in $clips){$u=[string]$c.url;if(-not $u){$u=[string]$c.src};if($u){$bag0.("Selected_Clip_${i}_URL")=$u;$i++}}
   $bag0.IG_Carousel_Error_Message='';$bag0.Studio_Publish_Dispatch_Note='pd:c9-hold';$bag0.Publish_Method='Automated'
   $hold='QA-IG-AP1C: C9 slides missing for lettered CDN — Worker pulseAp0cSlides before publish'
   PatchJson $id @{selected_assets=@{selected_clips=@($clips)};ig_carousel_status='Ready for Asset Prep';publish_hold_reason=$hold;auto_publish_enabled=$false;publish_retry_eligible=$false;updated_at=$now;error_messages=$bag0}
   [void]$out.Add(@{n=$n;action='c9_hold';clips=$clips.Count});continue
  }
  if(-not [string]$bag0.Publish_Method){$bag0.Publish_Method='Automated'}
  # Studio "Preparing Assets" is not an AP0C-eligible carousel status.
  if($st0 -eq 'Preparing Assets' -or $st0 -eq 'Not Selected' -or -not $st0){$bag0.Studio_Publish_Dispatch_Note='pd:ap0c-rearm';PatchJson $id @{ig_carousel_status='Ready for Asset Prep';publish_method='Automated';auto_publish_enabled=$true;publish_retry_eligible=$true;error_messages=$bag0};[void]$out.Add(@{n=$n;action='ap0c_rearm'})}elseif(-not [string]$bag0.Publish_Method -or $bag0.Publish_Method -ne 'Automated'){PatchJson $id @{publish_method='Automated';auto_publish_enabled=$true;error_messages=$bag0}}
  [void]$out.Add((Pulse 'ap0c' $id));sleep 4;[void]$out.Add((Pulse 'ap1c' $id));sleep 4
  $st=[string](Car $id).ig_carousel_status
  if($st -match 'Children Processing|Creating Children'){[void]$out.Add(@{n=$n;p2=(Pulse 'ap2c' $id)});sleep 8;$st=[string](Car $id).ig_carousel_status}
  if($st -eq 'Children Ready'){[void]$out.Add(@{n=$n;p3=(Pulse 'ap3c' $id)});sleep 4;$st=[string](Car $id).ig_carousel_status}
  if($st -match 'Parent Processing|Creating Parent'){[void]$out.Add(@{n=$n;p3p=(Pulse 'ap3p' $id)});sleep 4;$st=[string](Car $id).ig_carousel_status}
  if($st -eq 'Parent Ready'){[void]$out.Add(@{n=$n;p4=(Pulse 'ap4c' $id)});sleep 3;$st=[string](Car $id).ig_carousel_status}
  if($st -eq 'Publishing'){[void]$out.Add(@{n=$n;p5=(Pulse 'ap5c' $id)})}
  $a=(SupaGet ('/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=publish_status,published_at,ig_carousel_status,platform_post_url&limit=1'))[0]
  [void]$out.Add(@{n=$n;after=@{ps=$a.publish_status;pub=$a.published_at;car=$a.ig_carousel_status;url=[string]$a.platform_post_url}})
 }catch{[void]$out.Add(@{n=$n;err=[string]$_.Exception.Message})}
}
Emit @{ok=$true;count=$out.Count;results=@($out.ToArray())}
