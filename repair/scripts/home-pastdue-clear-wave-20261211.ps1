$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json';Prefer='return=representation';'Content-Type'='application/json'}
function Pulse($s,$id,$n){
  $req=Join-Path $env:TEMP ("pdw-$n-$s.json");$resp=Join-Path $env:TEMP ("pdwr-$n-$s.json")
  Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline
  $c=curl.exe -sS --max-time 220 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$s) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req)
  $b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''}
  @{n=$n;stage=$s;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value}
}
function Snap($id){
  $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=output_number,publish_status,published_at,platform_post_url,tiktok_draft_status,ig_carousel_status,fb_publish_status,youtube_stage,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0]
  @{n=$row.output_number;ps=$row.publish_status;pub=$row.published_at;url=$row.platform_post_url;tt=$row.tiktok_draft_status;igc=$row.ig_carousel_status;fb=$row.fb_publish_status;yt=$row.youtube_stage;media=[string]$row.error_messages.Platform_Media_ID;ytid=[string]$row.error_messages.YouTube_Video_ID;note=[string]$row.error_messages.Studio_Publish_Dispatch_Note}
}
$tips=@(
  @{n=10054;id='rec0BRnWwfgt4bHhM';stages=@('fb0')},
  @{n=10933;id='recpNgk759lcSXktf';stages=@('fb0')},
  @{n=11206;id='recWjPqeJtfVVuFrb';stages=@('ttd0','ttd1')},
  @{n=8410;id='recqbhyTy8bo1rZNK';stages=@('ttd0','ttd1')},
  @{n=8025;id='rec0JJm4jPaDYN4jW';stages=@('publish_fb')},
  @{n=11614;id='recyyvHzwr7DyYfxx';stages=@('ap1_ig')},
  @{n=11207;id='recMLyumAm8bElV2b';stages=@('yt0')},
  @{n=7570;id='recO0D9zZuDj78hlF';stages=@('yt0')},
  @{n=10052;id='rectj0ibQWFZZ5p8n';stages=@('ap0c','ap1c')},
  @{n=11047;id='recc8scTqx6IurOL6';stages=@('ap0c','ap1c')}
)
$out=New-Object System.Collections.Generic.List[object]
foreach($t in $tips){
  [void]$out.Add(@{n=$t.n;before=(Snap $t.id)})
  $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$t.id+'&select=published_at,platform_post_url&limit=1') -Headers $hr -TimeoutSec 20)[0]
  if($row.published_at -or $row.platform_post_url){[void]$out.Add(@{n=$t.n;skip='already_live'});continue}
  foreach($s in $t.stages){
    try{[void]$out.Add((Pulse $s $t.id $t.n))}catch{[void]$out.Add(@{n=$t.n;stage=$s;err=[string]$_.Exception.Message})}
    Start-Sleep -Seconds 3
  }
  [void]$out.Add(@{n=$t.n;after=(Snap $t.id)})
}
Write-Output ('HOME_PD_CLEAR_WAVE='+((@{ok=$true;results=@($out.ToArray())}|ConvertTo-Json -Compress -Depth 8)|Out-String).Trim())
