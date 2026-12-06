$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Pulse($stage,$id){$req=Join-Path $env:TEMP ("c-$stage-$id.json");$resp=Join-Path $env:TEMP ("cr-$stage-$id.json");Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline;$c=curl.exe -sS --max-time 240 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$stage) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req);$b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''};@{stage=$stage;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value;body=$b.Substring(0,[Math]::Min(180,$b.Length))}}
function Snap($id){$r=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=publish_status,ig_carousel_status,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];@{ps=$r.publish_status;car=$r.ig_carousel_status;bag=$r.error_messages.IG_Carousel_Status}}
$out=@()
foreach($t in @(@{n=8306;id='rechudovE5tJr3ZHn'},@{n=10222;id='rec1slPuoathaIJM4'})){
 $out+=@{n=$t.n;before=(Snap $t.id)}
 $p0=Pulse 'ap0c' $t.id;Start-Sleep 3;$p1=Pulse 'ap1c' $t.id;Start-Sleep 3
 $out+=@{n=$t.n;pulses=@($p0,$p1);after=(Snap $t.id)}
}
Write-Output ('HOME_CAROUSEL_AP0C='+((@{ok=$true;rows=$out}|ConvertTo-Json -Compress -Depth 10)|Out-String).Trim())