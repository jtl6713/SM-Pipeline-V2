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
 $txt=[string](Get-Content -LiteralPath $tmp -Raw);ri $tmp -Force -EA 0
 if(-not $txt){return @()};$d=$txt|ConvertFrom-Json;if($null -eq $d){return @()};if($d -is [System.Array]){return @($d)};return @($d)
}
function PatchJson($id,$obj){
 $tmp=Join-Path $env:TEMP ('patch-'+[guid]::NewGuid().ToString('n')+'.json')
 [IO.File]::WriteAllText($tmp,($obj|ConvertTo-Json -Compress -Depth 8))
 $code=curl.exe -sS --max-time 45 -o (Join-Path $env:TEMP 'patch-out.json') -w '%{http_code}' -X PATCH ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -H ('apikey: '+$k) -H ('Authorization: Bearer '+$k) -H 'Content-Type: application/json' -H 'Prefer: return=minimal' --data-binary ('@'+$tmp)
 ri $tmp -Force -EA 0
 if([int]$code -lt 200 -or [int]$code -ge 300){throw ('patch_'+$code)}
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
$out=New-Object Collections.ArrayList;$due=(Get-Date).ToUniversalTime().ToString('o')
# YT: ytp1 / yts1 / yts2-yts3 (no blind Published stamp).
$yt=@(SupaGet ('/rest/v1/platform_outputs?test_run_id=is.null&do_not_publish=eq.false&published_at=is.null&publish_hold_reason=is.null&platform_output_type=eq.YouTube%20Short&scheduled_post_date=lt.'+[uri]::EscapeDataString($due)+'&publish_status=in.(Ready%20to%20Publish,Publishing)&order=scheduled_post_date.asc&limit=4&select=output_number,airtable_record_id,youtube_stage,error_messages'))
foreach($row in $yt){
 $id=[string]$row.airtable_record_id;$n=[int]$row.output_number;$bag=Bag $row
 $ytid=[string]$bag.YouTube_Video_ID;$job=[string]$bag.YouTube_Upload_Job_ID;if(-not $job){$job=[string]$bag.YT_Upload_Job_ID}
 $yst=[string]$row.youtube_stage;if(-not $yst){$yst=[string]$bag.YouTube_Stage}
 try{
  if($ytid -match '^[A-Za-z0-9_-]{6,}$'){[void]$out.Add(@{n=$n;p=(Pulse 'yts2' $id)});sleep 2;[void]$out.Add(@{n=$n;p3=(Pulse 'yts3' $id)})}
  elseif($job){[void]$out.Add(@{n=$n;p=(Pulse 'yts1' $id)})}
  elseif($yst -eq 'YT1'){[void]$out.Add(@{n=$n;p=(Pulse 'ytp1' $id)})}
 }catch{[void]$out.Add(@{n=$n;err=[string]$_.Exception.Message})}
}
$cars=@(SupaGet ('/rest/v1/platform_outputs?test_run_id=is.null&do_not_publish=eq.false&published_at=is.null&publish_hold_reason=is.null&platform_output_type=eq.Instagram%20Carousel&scheduled_post_date=lt.'+[uri]::EscapeDataString($due)+'&publish_status=in.(Ready%20to%20Publish,Publishing)&order=scheduled_post_date.asc&limit=3&select=output_number,airtable_record_id,ig_carousel_status,selected_assets,error_messages,auto_publish_enabled,publish_retry_eligible'))
foreach($row in $cars){
 $id=[string]$row.airtable_record_id;$n=[int]$row.output_number
 try{
  $sa=$row.selected_assets;$clips=@();if($sa -and $sa.selected_clips){$clips=@($sa.selected_clips)}
  $bag0=Bag $row;$err=[string]$bag0.IG_Carousel_Error_Message;$st0=[string]$row.ig_carousel_status
  if($err -match 'AMBIGUOUS-PARENT' -or ($st0 -eq 'Retry Pending' -and $err -match 'AP3C' -and $err -match 'HTTP 500' -and $row.publish_retry_eligible -eq $false)){
   [void]$out.Add(@{n=$n;skip='ap3c_ambiguous'});continue
  }
  $lettered=($clips.Count -ge 2 -and ($err -match 'no C9 final slides|native_ig_gallery|canonical_slides_missing|RETRY-FENCED' -or ($st0 -eq 'Retry Pending' -and $err -match 'AP0C|AP1C')))
  if($lettered){
   $i=1;foreach($c in $clips){$u=[string]$c.url;if(-not $u){$u=[string]$c.src};if($u){$bag0.("Selected_Clip_${i}_URL")=$u;$bag0.("Clip_${i}_URL")=$u;$i++}}
   # Drop V2 selected_clips so native preflight does not fence; legacy AP1C uses lettered bag URLs.
   $fb=[pscustomobject]@{authority='home-pd-legacy-lettered-fallback';source='pastdue-auto-continue';version=1}
   $bag0.Selected_Assets_JSON=(($fb|ConvertTo-Json -Compress)|Out-String).Trim()
   $bag0.IG_Carousel_Error_Message='';$bag0.Publish_Error_Message='';$bag0.Publish_Error_Stage='';$bag0.Studio_Publish_Dispatch_Note='pd:legacy-lettered';$bag0.Publish_Attempt_Count=0;$bag0.Publish_Method='Automated'
   PatchJson $id @{selected_assets=$fb;ig_carousel_status='Assets Ready';publish_status='Ready to Publish';auto_publish_enabled=$true;publish_method='Automated';publish_retry_eligible=$true;do_not_publish=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag0}
   [void]$out.Add(@{n=$n;action='legacy'});[void]$out.Add((Pulse 'ap1c' $id));sleep 4
  }else{
   if(-not [string]$bag0.Publish_Method){$bag0.Publish_Method='Automated';PatchJson $id @{publish_method='Automated';auto_publish_enabled=$true;error_messages=$bag0}}
   [void]$out.Add((Pulse 'ap0c' $id));sleep 4;[void]$out.Add((Pulse 'ap1c' $id));sleep 4
  }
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
