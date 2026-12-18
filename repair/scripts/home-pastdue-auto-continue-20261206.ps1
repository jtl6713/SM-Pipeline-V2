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
$out=New-Object Collections.ArrayList;$due=(Get-Date).ToUniversalTime().ToString('o');$now=(Get-Date).ToUniversalTime().ToString('o')
# Live IG Reel URL → Published.
$reels=@(SupaGet ('/rest/v1/platform_outputs?test_run_id=is.null&platform_output_type=eq.Instagram%20Reel&platform_post_url=not.is.null&publish_status=neq.Published&limit=4&select=output_number,airtable_record_id,platform_post_url,error_messages'))
foreach($row in $reels){
 $id=[string]$row.airtable_record_id;$n=[int]$row.output_number;$url=[string]$row.platform_post_url;$bag=Bag $row
 if($url -notmatch 'instagram\.com/reel/'){continue}
 try{$bag.Publish_Error_Message='';$bag.Publish_Error_Stage='';$bag.Studio_Publish_Dispatch_Note='pd:ig-live';$bag.Platform_Post_URL=$url
  PatchJson $id @{publish_status='Published';output_status='Published';published_at=$now;auto_publish_enabled=$false;publish_retry_eligible=$false;updated_at=$now;error_messages=$bag}
  [void]$out.Add(@{n=$n;action='ig_stamp';url=$url})
 }catch{[void]$out.Add(@{n=$n;err=[string]$_.Exception.Message})}
}
# YT continue: YT1→ytp1, YT2/job→yts1, id→yts2+yts3.
$yt=@(SupaGet ('/rest/v1/platform_outputs?test_run_id=is.null&do_not_publish=eq.false&published_at=is.null&publish_hold_reason=is.null&platform_output_type=eq.YouTube%20Short&scheduled_post_date=lt.'+[uri]::EscapeDataString($due)+'&publish_status=in.(Ready%20to%20Publish,Publishing)&order=scheduled_post_date.asc&limit=4&select=output_number,airtable_record_id,youtube_stage,error_messages'))
foreach($row in $yt){
 $id=[string]$row.airtable_record_id;$n=[int]$row.output_number;$bag=Bag $row
 $ytid=[string]$bag.YouTube_Video_ID;$job=[string]$bag.YouTube_Upload_Job_ID;if(-not $job){$job=[string]$bag.YT_Upload_Job_ID}
 $yst=[string]$row.youtube_stage;if(-not $yst){$yst=[string]$bag.YouTube_Stage}
 try{if($ytid -match '^[A-Za-z0-9_-]{6,}$'){[void]$out.Add(@{n=$n;p=(Pulse 'yts2' $id)});sleep 2;[void]$out.Add(@{n=$n;p3=(Pulse 'yts3' $id)})}elseif($yst -eq 'YT2' -or $job){[void]$out.Add(@{n=$n;p=(Pulse 'yts1' $id)})}elseif($yst -eq 'YT1'){[void]$out.Add(@{n=$n;p=(Pulse 'ytp1' $id)})}}catch{[void]$out.Add(@{n=$n;err=[string]$_.Exception.Message})}
}
Emit @{ok=$true;count=$out.Count;results=@($out.ToArray())}
