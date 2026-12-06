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
$out=New-Object System.Collections.Generic.List[object];$due=(Get-Date).ToUniversalTime().ToString('o')
# Stamp past-due YT shorts that already have a video id
$yt=@(SupaGet ('/rest/v1/platform_outputs?test_run_id=is.null&published_at=is.null&platform_output_type=eq.YouTube%20Short&scheduled_post_date=lt.'+[uri]::EscapeDataString($due)+'&publish_status=in.(Publishing,Ready%20to%20Publish,Ready%20to%20Schedule)&order=scheduled_post_date.asc&limit=6&select=output_number,airtable_record_id,error_messages'))
foreach($row in $yt){
 $id=[string]$row.airtable_record_id;$n=[int]$row.output_number;$bag=Bag $row;$ytid=[string]$bag.YouTube_Video_ID
 if($ytid -notmatch '^[A-Za-z0-9_-]{6,}$'){continue}
 $bag.Platform_Post_ID=$ytid;$bag.Platform_Post_URL=('https://youtube.com/shorts/'+$ytid)
 $bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Studio_Publish_Dispatch_Note='home-pd-cont:yt-id-present'
 $now=(Get-Date).ToUniversalTime().ToString('o')
 try{PatchJson $id @{publish_status='Published';output_status='Published';published_at=$now;platform_post_url=$bag.Platform_Post_URL;auto_publish_enabled=$false;updated_at=$now;error_messages=$bag};[void]$out.Add(@{n=$n;action='yt_stamp';ytid=$ytid})}catch{[void]$out.Add(@{n=$n;err=[string]$_.Exception.Message})}
}
# Continue past-due IG carousels through AP2C-AP4C
$cars=@(SupaGet ('/rest/v1/platform_outputs?test_run_id=is.null&published_at=is.null&platform_output_type=eq.Instagram%20Carousel&scheduled_post_date=lt.'+[uri]::EscapeDataString($due)+'&publish_status=in.(Ready%20to%20Publish,Publishing)&order=scheduled_post_date.asc&limit=2&select=output_number,airtable_record_id,ig_carousel_status,error_messages'))
foreach($row in $cars){
 $id=[string]$row.airtable_record_id;$n=[int]$row.output_number
 $st=[string]$row.ig_carousel_status;if(-not $st){$st=[string](Bag $row).IG_Carousel_Status}
 try{
  if($st -eq 'Children Ready'){$bag=Bag $row;$bag.IG_Carousel_Status='Parent Processing';PatchJson $id @{ig_carousel_status='Parent Processing';updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag};$st='Parent Processing'}
  if($st -ne 'Published'){
   [void]$out.Add(@{n=$n;p2=(Pulse 'ap2c' $id)});Start-Sleep 6
   $row=(SupaGet ('/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=ig_carousel_status,error_messages&limit=1'))[0]
   $st=[string]$row.ig_carousel_status
   if($st -eq 'Children Ready'){$bag=Bag $row;$bag.IG_Carousel_Status='Parent Processing';PatchJson $id @{ig_carousel_status='Parent Processing';updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}}
   [void]$out.Add(@{n=$n;p3=(Pulse 'ap3c' $id)});Start-Sleep 2;[void]$out.Add(@{n=$n;p3p=(Pulse 'ap3p' $id)});Start-Sleep 3;[void]$out.Add(@{n=$n;p4=(Pulse 'ap4c' $id)})
  }
  $after=(SupaGet ('/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=publish_status,published_at,ig_carousel_status,error_messages&limit=1'))[0]
  [void]$out.Add(@{n=$n;after=@{ps=$after.publish_status;pub=$after.published_at;car=$after.ig_carousel_status;post=[string]$after.error_messages.Platform_Post_ID}})
 }catch{[void]$out.Add(@{n=$n;err=[string]$_.Exception.Message})}
}
Emit @{ok=$true;count=$out.Count;results=@($out.ToArray())}
