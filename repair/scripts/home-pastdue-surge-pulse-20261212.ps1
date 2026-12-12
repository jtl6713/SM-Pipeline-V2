$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$ef='C:\Users\Joseph\Documents\GitHub\sm-pipeline-v2\Services\pipeline-runner\service\.env'
if(-not(Test-Path -LiteralPath $ef)){$ef=Join-Path (Get-Location) 'Services\pipeline-runner\service\.env'}
function E($n){$x=@(Get-Content -LiteralPath $ef|?{$_ -match ('^\s*'+[regex]::Escape($n)+'\s*=')}|Select -Last 1);if(-not $x){throw "missing_$n"};([string]$x -split '=',2)[1].Trim().Trim('"',[char]39)}
$secret=E 'PIPELINE_RUNNER_SHARED_SECRET';$sb=(E 'SUPABASE_URL').TrimEnd('/');$k=E 'SUPABASE_SERVICE_ROLE_KEY'
$hr=@{apikey=$k;Authorization=('Bearer '+$k);Accept='application/json'}
function Snap($id){$row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$id+'&select=output_number,publish_status,published_at,platform_post_url,tiktok_draft_status,error_messages&limit=1') -Headers $hr -TimeoutSec 30)[0];@{n=$row.output_number;ps=$row.publish_status;pub=$row.published_at;url=$row.platform_post_url;tt=$row.tiktok_draft_status;media=[string]$row.error_messages.Platform_Media_ID;ytid=[string]$row.error_messages.YouTube_Video_ID;igs=[string]$row.error_messages.IG_Story_Container_ID;note=[string]$row.error_messages.Studio_Publish_Dispatch_Note}}
function Pulse($s,$id,$n){$req=Join-Path $env:TEMP ("pdsp-$n-$s.json");$resp=Join-Path $env:TEMP ("pdspr-$n-$s.json");Set-Content -LiteralPath $req -Value ('{"output_record_id":"'+$id+'","extra":{}}') -Encoding ascii -NoNewline;$c=curl.exe -sS --max-time 240 -o $resp -w '%{http_code}' -X POST ('http://127.0.0.1:3350/stages/'+$s) -H ('X-Pipeline-Secret: '+$secret) -H 'Content-Type: application/json' --data-binary ('@'+$req);$b=if(Test-Path $resp){[string](Get-Content $resp -Raw)}else{''};@{n=$n;stage=$s;http=[int]$c;status=([regex]::Match($b,'"status"\s*:\s*"([^"]+)"')).Groups[1].Value;reason=([regex]::Match($b,'"reason"\s*:\s*"([^"]+)"')).Groups[1].Value;body=$b.Substring(0,[Math]::Min(180,$b.Length))}
$tips=@(
  @{n=8963;id='rec90CSWQQdQqnYIU';stages=@('yts2','yts3')},
  @{n=11281;id='recIPUcKbblldktuo';stages=@('ap1_ig')},
  @{n=11614;id='recyyvHzwr7DyYfxx';stages=@('ap1_ig')},
  @{n=11713;id='receQztYUxzHd6ie7';stages=@('ttd0','ttd1')},
  @{n=11448;id='rec7xXtqyjJ8ddQRK';stages=@('ttd0','ttd1')},
  @{n=10908;id='recyJeY3p1mvzwAkc';stages=@('ap0c','ap1c')},
  @{n=10923;id='recTvRYm3dqAmGBmV';stages=@('ap0c','ap1c')},
  @{n=11099;id='recwNe5yigJMjJGGF';stages=@('ap0c','ap1c')},
  @{n=11148;id='recIcVOvE8t1vDCLp';stages=@('ap1_igs')},
  @{n=7207;id='recX5A63p3Wy4bqud';stages=@('ap1_igs_poll')},
  @{n=8312;id='rec03OMjZAECT0vVD';stages=@('ap1_igs_poll')},
  @{n=9889;id='reccouoKE4lkxSMVK';stages=@('ap1_igs_poll')},
  @{n=11438;id='recGAA4VLKEwSzUOh';stages=@('ap1_igs_poll')},
  @{n=11661;id='recMJTPQSfpMG5exw';stages=@('ap1_igs_poll')},
  @{n=11786;id='recSznfOeRStlv1gX';stages=@('ap1_igs_poll')}
)
$out=New-Object System.Collections.Generic.List[object]
foreach($t in $tips){
  [void]$out.Add(@{n=$t.n;before=(Snap $t.id)})
  $row=@(Invoke-RestMethod ($sb+'/rest/v1/platform_outputs?airtable_record_id=eq.'+$t.id+'&select=published_at,platform_post_url&limit=1') -Headers $hr -TimeoutSec 20)[0]
  if($row.published_at -or $row.platform_post_url){[void]$out.Add(@{n=$t.n;skip='already_live'});continue}
  try{
    foreach($s in $t.stages){
      [void]$out.Add((Pulse $s $t.id $t.n))
      Start-Sleep 2
      $snap=Snap $t.id
      if($snap.pub -or $snap.url -or $snap.ps -eq 'Published'){break}
    }
  }catch{[void]$out.Add(@{n=$t.n;err=[string]$_.Exception.Message})}
  [void]$out.Add(@{n=$t.n;after=(Snap $t.id)})
}
Write-Output ('HOME_PD_SURGE_PULSE='+((@{ok=$true;results=@($out.ToArray())}|ConvertTo-Json -Compress -Depth 8)|Out-String).Trim())
