param([switch]$LibraryOnly)
$ErrorActionPreference='Stop'
# Fixed local streams only. No SQL, network, provider call, writes, restarts or raw log output.
function Get-RunnerEgress5098([string]$Text,[long]$NowUnix) {
    $end=$NowUnix-($NowUnix%60)
    $start=$end-3600
    $endpoints=@('platform_outputs','production_requests','content_items','content_profiles','idea_candidates','idea_batches','media_assets','engagement_settings','production_request_outputs','studio_media_transfer_queue','studio_media_transfer_targets','rpc','rendering_review_jobs','carousel_slides','studio_side_effect_outbox','other')
    $purposes=@('mutation','hold_preservation','receipt_merge_read','exact_output_authority','management_receipt_list','lean_output_projection','other_output_read','idea_batch_snapshot','idea_identity_check','idea_payload_merge_read','lean_field_projection','other_read','overflow')
    $totals=@{};$minutes=@{};$invalid=0;$records=0;$markers=0;$older=0;$future=0;$metricErrors=0;$samples=0
    foreach($line in ($Text -split "\r?\n")){
      if($line.Contains('governor request-metrics update failed')){$metricErrors++}
      if($line.Contains('SUPABASE_EGRESS_SAMPLE_2670 ')){$samples++}
      $mark='SUPABASE_EGRESS_LANE_SUMMARY_5098 '
      $index=$line.IndexOf($mark,[StringComparison]::Ordinal)
      if($index -lt 0){continue}
      $markers++
      $raw=$line.Substring($index+$mark.Length).Trim()
      if($raw.Length -gt 32768){$invalid++;continue}
      try{$item=$raw|ConvertFrom-Json -ErrorAction Stop}catch{$invalid++;continue}
      if($item.schema -ne 1 -or $item.runtime -cne 'pipeline-runner'){$invalid++;continue}
      $minute=0L
      if(-not [long]::TryParse([string]$item.minute_start_unix,[ref]$minute) -or $minute%60 -ne 0){$invalid++;continue}
      if($minute -lt $start){$older++;continue}
      if($minute -ge $end){$future++;continue}
      $groups=@($item.groups)
      if($groups.Count -lt 1 -or $groups.Count -gt 32){$invalid++;continue}
      $validated=@();$valid=$true;$seen=@{}
      foreach($g in $groups){
        if($endpoints -cnotcontains [string]$g.endpoint -or $purposes -cnotcontains [string]$g.purpose){$valid=$false;break}
        $key=[string]$g.endpoint+'|'+[string]$g.purpose
        if($seen.ContainsKey($key)){$valid=$false;break};$seen[$key]=$true
        $nums=@{}
        foreach($n in @('completed_responses','decoded_response_bytes','unknown_decoded_bytes','http_error_responses','large_responses')){
          $number=0L
          if(-not [long]::TryParse([string]$g.$n,[ref]$number) -or $number -lt 0 -or $number -gt 1000000000000){$valid=$false;break}
          $nums[$n]=$number
        }
        if(-not $valid){break}
        if($nums.unknown_decoded_bytes -gt $nums.completed_responses -or $nums.http_error_responses -gt $nums.completed_responses -or $nums.large_responses -gt $nums.completed_responses){$valid=$false;break}
        $validated+=@(@{key=$key;num=$nums})
      }
      if(-not $valid){$invalid++;continue}
      $minutes[$minute]=$true;$records++
      foreach($g in $validated){
        if(-not $totals.ContainsKey($g.key)){
          $parts=$g.key.Split('|')
          $totals[$g.key]=[ordered]@{endpoint=$parts[0];purpose=$parts[1];completed_responses=0L;decoded_response_bytes=0L;unknown_decoded_bytes=0L;http_error_responses=0L;large_responses=0L}
        }
        foreach($n in $g.num.Keys){$totals[$g.key][$n]+=$g.num[$n]}
      }
    }
    $ranked=@($totals.Values | Sort-Object -Property @{Expression={$_.decoded_response_bytes};Descending=$true},@{Expression={$_.endpoint}},@{Expression={$_.purpose}})
    $sum=0L;$calls=0L;$unknown=0L
    foreach($g in $ranked){$sum+=$g.decoded_response_bytes;$calls+=$g.completed_responses;$unknown+=$g.unknown_decoded_bytes}
    return [ordered]@{window_start_unix=$start;window_end_unix=$end;marker_lines=$markers;older_marker_lines=$older;current_or_future_marker_lines=$future;sample_marker_lines=$samples;metric_error_lines=$metricErrors;summary_records=$records;minutes_seen=$minutes.Count;invalid_records=$invalid;known_decoded_bytes=$sum;completed_responses=$calls;unknown_decoded_responses=$unknown;group_count=$ranked.Count;top_groups=@($ranked|Select-Object -First 12);coverage='partial_local_stream_not_billed_egress'}
}
function Read-RunnerEgressTail5098([string]$Path,[int]$MaxBytes=4194304){
    if(-not [IO.File]::Exists($Path)){return @{found=$false;text='';read_bytes=0;truncated=$false}}
    $fs=[IO.File]::Open($Path,[IO.FileMode]::Open,[IO.FileAccess]::Read,([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
    try{
      $size=$fs.Length;$take=[int][Math]::Min([long]$MaxBytes,$size)
      $offset=$size-$take;$null=$fs.Seek($offset,[IO.SeekOrigin]::Begin)
      $bytes=[byte[]]::new($take)
      $read=0
      while($read -lt $take){$n=$fs.Read($bytes,$read,$take-$read);if($n -eq 0){break};$read+=$n}
      $text=[Text.Encoding]::UTF8.GetString($bytes,0,$read)
      if($offset -gt 0){$first=$text.IndexOf([char]10);if($first -ge 0){$text=$text.Substring($first+1)}else{$text=''}}
      if(-not $text.EndsWith([string][char]10)){$last=$text.LastIndexOf([char]10);if($last -ge 0){$text=$text.Substring(0,$last+1)}else{$text=''}}
      return @{found=$true;text=$text;read_bytes=$read;truncated=($offset -gt 0)}
    }finally{$fs.Dispose()}
}
function Get-RunnerEgressConfig5098($Lines){
  $probe=@{file_sample_disabled=$false;file_info_suppressed=$false}
    foreach($line in $Lines){
      if($line -match '^\s*(?:export\s+)?STUDIO_SUPABASE_EGRESS_SAMPLE_ENABLED\s*=\s*(.*)$'){$probe.file_sample_disabled=($Matches[1].Trim().Trim('"').Trim("'") -ieq 'false')}
      if($line -match '^\s*(?:export\s+)?LOG_LEVEL\s*=\s*(.*)$'){$probe.file_info_suppressed=($Matches[1].Trim().Trim('"').Trim("'") -in @('WARNING','WARN','ERROR','CRITICAL','FATAL'))}
    }
  return $probe
}
if($LibraryOnly){return}
# Fixed local source/config metadata only, never print config or raw log lines.
$runtime='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service'
$probe=[ordered]@{source_marker=$null;file_sample_disabled=$null;file_info_suppressed=$null;listener_python=$null;listener_count=$null;config_scope='file_only_not_effective_process_environment'}
try{
  $source=Join-Path $runtime 'supabase_pipeline.py'
  if((Test-Path $source) -and (Get-Item $source).Length -le 1048576){$probe.source_marker=[IO.File]::ReadAllText($source).Contains('SUPABASE_EGRESS_LANE_SUMMARY_5098 ')}
  $ep=Join-Path $runtime '.env'
  if((Test-Path $ep) -and (Get-Item $ep).Length -le 131072){
    $cfg=Get-RunnerEgressConfig5098 ([IO.File]::ReadLines($ep))
    $probe.file_sample_disabled=$cfg.file_sample_disabled;$probe.file_info_suppressed=$cfg.file_info_suppressed
  }
}catch{}
try{
  $ids=@(Get-NetTCPConnection -LocalPort 3350 -State Listen -ErrorAction Stop|Select-Object -ExpandProperty OwningProcess -Unique)
  $probe.listener_count=$ids.Count
  if($ids.Count -eq 1){$probe.listener_python=(Get-Process -Id $ids[0] -ErrorAction Stop).ProcessName -in @('python','pythonw')}
}catch{}
Write-Output ('RUNNER_EGRESS_PROBE_5098='+($probe|ConvertTo-Json -Compress))
$root='D:\Content Creation\ChicagoShining Pipeline\Deployment Logs\Local Services'
$now=[DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
foreach($stream in @('out','err')){
  $path=Join-Path $root ('hidden-pipeline-runner.'+$stream+'.log')
  try{
    $tail=Read-RunnerEgressTail5098 $path
    $report=Get-RunnerEgress5098 $tail.text $now
    $report['stream']=$stream;$report['found']=$tail.found;$report['read_bytes']=$tail.read_bytes;$report['truncated']=$tail.truncated
    $report['last_write_unix']=if($tail.found){([DateTimeOffset](Get-Item -LiteralPath $path).LastWriteTimeUtc).ToUnixTimeSeconds()}else{$null}
  }catch{
    $report=[ordered]@{stream=$stream;status='unavailable';coverage='unknown'}
  }
  Write-Output ('RUNNER_EGRESS_5098='+($report|ConvertTo-Json -Depth 6 -Compress))
}
