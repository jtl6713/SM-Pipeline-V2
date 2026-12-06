$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Bag($row){$b=@{};if($row.error_messages){foreach($p in $row.error_messages.PSObject.Properties){$b[$p.Name]=$p.Value}};$b}
function Patch($id,$body){$null=Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&published_at=is.null') -Headers $hr -Method Patch -Body ($body|ConvertTo-Json -Compress -Depth 14) -TimeoutSec 45}
function Pulse($s,$id){$req=Join-Path $env:TEMP ("c-$s-$id.json");$resp=Join-Path $env:TEMP ("cr-$s-$id.json");Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline;$c=curl.exe -sS --max-time 240 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$s) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req);$b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''};@{stage=$s;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value}}
function Snap($id){$r=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=publish_status,published_at,platform_post_url,ig_carousel_status,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];@{ps=$r.publish_status;pub=$r.published_at;url=$r.platform_post_url;car=$r.ig_carousel_status;igerr=$r.error_messages.IG_Carousel_Error_Message}}
$out=New-Object System.Collections.Generic.List[object]
foreach($t in @(@{n=10222;id='rec1slPuoathaIJM4'},@{n=8306;id='rechudovE5tJr3ZHn'})){
 [void]$out.Add(@{n=$t.n;before=(Snap $t.id)})
 $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$t.id+'&select=published_at,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0]
 if($row.published_at){[void]$out.Add(@{n=$t.n;already=$true});continue}
 $bag=Bag $row;$bag.IG_Carousel_Status='Ready for Asset Prep';$bag.IG_Carousel_Error_Stage='';$bag.IG_Carousel_Error_Message='';$bag.Publish_Locked_At='';$bag.Publish_Locked_By=''
 Patch $t.id @{ig_carousel_status='Ready for Asset Prep';ig_carousel_children_ready_count=0;publish_retry_eligible=$true;do_not_publish=$false;updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}
 [void]$out.Add((Pulse 'ap0c' $t.id));Start-Sleep 6
 for($i=1;$i -le 6;$i++){$st=[string](@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$t.id+'&select=ig_carousel_status&limit=1') -Headers $hr -TimeoutSec 30)[0].ig_carousel_status);if($st -eq 'Assets Ready'){[void]$out.Add((Pulse 'ap1c' $t.id));break};[void]$out.Add(@{n=$t.n;wait=$i;st=$st});Start-Sleep 8}
 Start-Sleep 4;$r=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$t.id+'&select=ig_carousel_status,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];$st=[string]$r.ig_carousel_status
 if($st -eq 'Children Processing'){[void]$out.Add((Pulse 'ap2c' $t.id));Start-Sleep 4;$r=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$t.id+'&select=ig_carousel_status,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];$st=[string]$r.ig_carousel_status}
 if($st -eq 'Children Ready' -or $st -eq 'Parent Processing'){if($st -eq 'Children Ready'){$bag=Bag $r;$bag.IG_Carousel_Status='Parent Processing';Patch $t.id @{ig_carousel_status='Parent Processing';updated_at=(Get-Date).ToUniversalTime().ToString('o');error_messages=$bag}};[void]$out.Add((Pulse 'ap3c' $t.id));Start-Sleep 2;[void]$out.Add((Pulse 'ap3p' $t.id));Start-Sleep 3;[void]$out.Add((Pulse 'ap4c' $t.id))}
 [void]$out.Add(@{n=$t.n;after=(Snap $t.id)})
}
Write-Output ('HOME_CAR_PULSE='+((@{ok=$true;results=@($out.ToArray())}|ConvertTo-Json -Compress -Depth 8)|Out-String).Trim())
