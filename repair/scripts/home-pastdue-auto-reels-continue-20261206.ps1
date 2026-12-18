$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Emit($o){Write-Output ('HOME_PD_REELS='+((($o|ConvertTo-Json -Compress -Depth 6)|Out-String).Trim()))}
function SupaGet($path){
 $tmp=Join-Path $env:TEMP ('sb-'+[guid]::NewGuid().ToString('n')+'.json')
 $code=curl.exe -sS --max-time 60 -o $tmp -w '%{http_code}' -H ('apikey: '+$k) -H ('Authorization: Bearer '+$k) ($sb+$path)
 if([int]$code -lt 200 -or [int]$code -ge 300){throw ('sb_'+$code)}
 $txt=[string](Get-Content $tmp -Raw);Remove-Item $tmp -Force -EA SilentlyContinue
 if(-not $txt){return @()};$d=$txt|ConvertFrom-Json;if($d -is [System.Array]){return @($d)};return @($d)
}
function PatchJson($id,$obj){
 $tmp=Join-Path $env:TEMP ('p-'+[guid]::NewGuid().ToString('n')+'.json');[IO.File]::WriteAllText($tmp,($obj|ConvertTo-Json -Compress -Depth 20))
 $code=curl.exe -sS --max-time 45 -o NUL -w '%{http_code}' -X PATCH ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -H ('apikey: '+$k) -H ('Authorization: Bearer '+$k) -H 'Content-Type: application/json' -H 'Prefer: return=minimal' --data-binary ('@'+$tmp)
 Remove-Item $tmp -Force -EA SilentlyContinue;if([int]$code -lt 200 -or [int]$code -ge 300){throw ('patch_'+$code)}
}
function Pulse($s,$id){
 $req=Join-Path $env:TEMP ('r-'+$s+'.json');$resp=Join-Path $env:TEMP ('rr-'+$s+'.json')
 Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline
 $c=curl.exe -sS --max-time 240 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$s) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req)
 $b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''}
 @{stage=$s;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value}
}
$out=New-Object System.Collections.Generic.List[object];$due=(Get-Date).ToUniversalTime().ToString('o')
# FB Reels: poll processing + re-arm Video Ready when CDN present
$fb=@(SupaGet ('/rest/v1/platform_outputs?test_run_id=is.null&do_not_publish=eq.false&published_at=is.null&platform_output_type=eq.Facebook%20Reel&scheduled_post_date=lt.'+[uri]::EscapeDataString($due)+'&publish_status=in.(Ready%20to%20Publish,Publishing)&order=scheduled_post_date.asc&limit=4&select=output_number,airtable_record_id,publish_asset_url,final_file_url,publish_hold_reason,error_messages'))
foreach($row in $fb){
 $id=[string]$row.airtable_record_id;$n=[int]$row.output_number;$bag=Bag $row
 if([string]$row.publish_hold_reason){[void]$out.Add(@{n=$n;skip='hold'});continue}
 try{
  $ss=[string]$bag.FB_Slideshow_Status;$vid=[string]$bag.FB_Slideshow_Meta_Video_ID;if(-not $vid){$vid=[string]$bag.Platform_Post_ID}
  $asset=[string]$row.publish_asset_url;if(-not $asset){$asset=[string]$row.final_file_url};if(-not $asset){$asset=[string]$bag.FB_Slideshow_Public_URL}
  if($vid){[void]$out.Add(@{n=$n;p=(Pulse 'fbs4' $id)})}
  elseif($asset -match '^https://media\.chicagoshining\.com/'){
   $bag.FB_Slideshow_Status='Video Ready';$bag.FB_Slideshow_Public_URL=$asset;$bag.Publish_Asset_URL=$asset
   $bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Studio_Publish_Dispatch_Note='home-pd-reels:fbs3'
   PatchJson $id @{publish_status='Ready to Publish';publish_asset_url=$asset;auto_publish_enabled=$true;publish_retry_eligible=$true;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}
   [void]$out.Add(@{n=$n;p=(Pulse 'fbs3' $id)});Start-Sleep 6;[void]$out.Add(@{n=$n;p4=(Pulse 'fbs4' $id)})
  }
 }catch{[void]$out.Add(@{n=$n;err=[string]$_.Exception.Message})}
}
# IG Reels stuck Ready to Publish
$ig=@(SupaGet ('/rest/v1/platform_outputs?test_run_id=is.null&do_not_publish=eq.false&published_at=is.null&platform_output_type=eq.Instagram%20Reel&scheduled_post_date=lt.'+[uri]::EscapeDataString($due)+'&publish_status=in.(Ready%20to%20Publish,Publishing)&order=scheduled_post_date.asc&limit=3&select=output_number,airtable_record_id,publish_hold_reason,error_messages'))
foreach($row in $ig){
 $id=[string]$row.airtable_record_id;$n=[int]$row.output_number;$bag=Bag $row
 if([string]$row.publish_hold_reason){[void]$out.Add(@{n=$n;skip='hold'});continue}
 try{[void]$out.Add(@{n=$n;p=(Pulse 'ap1_ig' $id)})}catch{[void]$out.Add(@{n=$n;err=[string]$_.Exception.Message})}
}
# TikTok: continue poll/email after ttd0
$tt=@(SupaGet ('/rest/v1/platform_outputs?test_run_id=is.null&do_not_publish=eq.false&published_at=is.null&platform_output_type=eq.TikTok%20Video&scheduled_post_date=lt.'+[uri]::EscapeDataString($due)+'&publish_status=in.(Ready%20to%20Publish,Publishing)&order=scheduled_post_date.asc&limit=4&select=output_number,airtable_record_id,publish_hold_reason,error_messages,tiktok_draft_status'))
foreach($row in $tt){
 $id=[string]$row.airtable_record_id;$n=[int]$row.output_number;$bag=Bag $row
 if([string]$row.publish_hold_reason -or [string]$bag.TikTok_Draft_Email_Sent_At -or ([string]$row.tiktok_draft_status -match 'Draft Delivered' -and [string]$bag.TikTok_Draft_Publish_ID)){[void]$out.Add(@{n=$n;skip='hold'});continue}
 try{
  [void]$out.Add(@{n=$n;p1=(Pulse 'ttd1' $id)});Start-Sleep 3
  [void]$out.Add(@{n=$n;p2=(Pulse 'ttd2' $id)});Start-Sleep 4
  [void]$out.Add(@{n=$n;p3=(Pulse 'ttd3' $id)})
 }catch{[void]$out.Add(@{n=$n;err=[string]$_.Exception.Message})}
}
Emit @{ok=$true;count=$out.Count;results=@($out.ToArray())}
