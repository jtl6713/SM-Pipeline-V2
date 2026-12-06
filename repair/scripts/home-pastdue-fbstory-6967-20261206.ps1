$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
$id='recGfkBzE2eLXdSnn'
$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=publish_status,published_at,platform_post_url,publish_asset_url,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0]
$bag=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$bag[$p.Name]=$p.Value}}
$bag.Studio_Publish_Dispatch_Note='fb-story-ap0-retry';$bag.Publish_Error_Stage='';$bag.Publish_Error_Message='';$bag.Publish_Attempt_Count=0
$null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Method Patch -Body (@{publish_status='Ready to Publish';updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}|ConvertTo-Json -Compress -Depth 12) -TimeoutSec 45
function Pulse($stage){$req=Join-Path $env:TEMP 'fb6967.json';$resp=Join-Path $env:TEMP 'fb6967r.json';Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline;$c=curl.exe -sS --max-time 220 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$stage) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req);$b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''};@{stage=$stage;http=[int]$c;body=$b.Substring(0,[Math]::Min(240,$b.Length))}}
$before=@{ps=$row.publish_status;pub=$row.published_at;url=$row.platform_post_url;asset=$row.publish_asset_url}
$p0=Pulse 'ap0';Start-Sleep 2;$p1=Pulse 'publish_fb';Start-Sleep 5
$after=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=publish_status,published_at,platform_post_url,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0]
Write-Output ('FB6967='+((@{ok=$true;before=$before;pulses=@($p0,$p1);after=@{ps=$after.publish_status;pub=$after.published_at;url=$after.platform_post_url;note=$after.error_messages.Studio_Publish_Dispatch_Note}}|ConvertTo-Json -Compress -Depth 8)|Out-String).Trim())