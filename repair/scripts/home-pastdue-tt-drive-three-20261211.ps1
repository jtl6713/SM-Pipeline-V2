$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Pulse($s,$id,$n){
  $req=Join-Path $env:TEMP ("pd3-$n-$s.json");$resp=Join-Path $env:TEMP ("pd3r-$n-$s.json")
  Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline
  $c=curl.exe -sS --max-time 220 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$s) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req)
  $b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''}
  @{n=$n;stage=$s;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value;processed=([regex]::Match($b,'"processed"\s*:\s*(true|false)')).Groups[1].Value}
}
function Snap($id){
  $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=output_number,publish_status,published_at,platform_post_url,tiktok_draft_status,tiktok_draft_type,youtube_stage,auto_publish_enabled,publish_asset_url,final_file_url,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0]
  @{n=$row.output_number;ps=$row.publish_status;pub=$row.published_at;url=$row.platform_post_url;tt=$row.tiktok_draft_status;ttdt=$row.tiktok_draft_type;yt=$row.youtube_stage;ap=$row.auto_publish_enabled;asset=[string]$row.publish_asset_url;final=[string]$row.final_file_url;media=[string]$row.error_messages.Platform_Media_ID;ytid=[string]$row.error_messages.YouTube_Video_ID;note=[string]$row.error_messages.Studio_Publish_Dispatch_Note}
}
function PatchBag($id,$fields,$bagExtra){
  $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0]
  $bag=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$bag[$p.Name]=$p.Value}}
  if($bagExtra){foreach($p in $bagExtra.GetEnumerator()){$bag[$p.Key]=$p.Value}}
  $body=$fields.Clone();$body.error_messages=$bag;$body.updated_at=(Get-Date).ToUniversalTime().ToString('o')
  $null=Invoke-RestMethod -Method Patch -Uri ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Body ($body|ConvertTo-Json -Compress -Depth 20) -TimeoutSec 45
}
$tips=@(
  @{n=7564;id='recsLG9gV7AMJsYuI';kind='yt0'},
  @{n=8317;id='recFM3hDBCLfSQ0ik';kind='ig_poll'},
  @{n=10841;id='recM51TruD5yq6Wtr';kind='tt_drive'}
)
$out=New-Object System.Collections.Generic.List[object]
foreach($t in $tips){
  [void]$out.Add(@{n=$t.n;before=(Snap $t.id)})
  $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$t.id+'&select=published_at,platform_post_url,publish_status,tiktok_draft_status,final_file_url,publish_asset_url,studio_preview_url,error_messages&limit=1') -Headers $hr -TimeoutSec 20)[0]
  if($row.published_at -or $row.platform_post_url){[void]$out.Add(@{n=$t.n;skip='already_live'});continue}
  try{
    if($t.kind -eq 'yt0'){
      PatchBag $t.id @{publish_status='Ready to Publish';publish_retry_eligible=$true;auto_publish_enabled=$true;publish_method='Automated'} @{YouTube_Stage='YT0';YouTube_Video_ID='';Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-three: YT package → YT0'}
      [void]$out.Add((Pulse 'yt0' $t.id $t.n))
    }elseif($t.kind -eq 'ig_poll'){
      # Already Publishing + Platform_Media_ID — poll only; do not recreate.
      PatchBag $t.id @{publish_status='Publishing';publish_retry_eligible=$true;publish_next_retry_at=$null} @{Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-three: IG Reel media_id poll'}
      [void]$out.Add((Pulse 'ap1_ig' $t.id $t.n))
    }elseif($t.kind -eq 'tt_drive'){
      $drive=[string]$row.final_file_url;if(-not $drive){$drive=[string]$row.error_messages.Output_URL}
      $fid=[string]$row.error_messages.Final_File_ID
      $extra=@{TikTok_Draft_Type='Video';TikTok_Draft_Status='Ready for Assets';Publish_Error_Stage='';Publish_Error_Message='';Studio_Publish_Dispatch_Note='home-pd-three: TT Waiting+Drive → Ready for Assets';Publish_Asset_URL=$drive}
      if($fid){$extra.Final_File_ID=$fid}
      PatchBag $t.id @{publish_status='Ready to Publish';tiktok_draft_status='Ready for Assets';tiktok_draft_type='Video';publish_retry_eligible=$true;auto_publish_enabled=$true;publish_asset_url=$drive} $extra
      [void]$out.Add((Pulse 'ttd0' $t.id $t.n));Start-Sleep -Seconds 4
      [void]$out.Add((Pulse 'ttd1' $t.id $t.n))
    }
  }catch{[void]$out.Add(@{n=$t.n;err=[string]$_.Exception.Message})}
  Start-Sleep -Seconds 3
  [void]$out.Add(@{n=$t.n;after=(Snap $t.id)})
}
Write-Output ('HOME_PD_TT_DRIVE_THREE='+((@{ok=$true;results=@($out.ToArray())}|ConvertTo-Json -Compress -Depth 8)|Out-String).Trim())
