$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'issue5098-runner-egress-tail.ps1') -LibraryOnly
function Assert-True($Value,[string]$Message){if(-not $Value){throw $Message}}
$now=1800000060L
function Line([long]$minute,[string]$purpose,[long]$bytes,[string]$endpoint='platform_outputs'){
  $doc=@{schema=1;runtime='pipeline-runner';minute_start_unix=$minute;groups=@(@{endpoint=$endpoint;purpose=$purpose;completed_responses=4;decoded_response_bytes=$bytes;unknown_decoded_bytes=1;http_error_responses=0;large_responses=0})}
  return 'prefix SUPABASE_EGRESS_LANE_SUMMARY_5098 '+($doc|ConvertTo-Json -Depth 5 -Compress)
}
$raw=@(
  (Line ($now-60) 'receipt_merge_read' 9000),
  (Line ($now-120) 'receipt_merge_read' 1000),
  (Line ($now-60) 'hold_preservation' 10),
  (Line ($now-3660) 'mutation' 999999),
  (Line $now 'mutation' 999999),
  (Line ($now-60) 'secret-token-test' 999999),
  'governor request-metrics update failed confidential error details',
  'prefix SUPABASE_EGRESS_SAMPLE_2670 raw secret material',
  'unrelated raw confidential text'
)-join "`n"
$report=Get-RunnerEgress5098 $raw $now
Assert-True ($report.known_decoded_bytes -eq 10010) 'wrong sum'
Assert-True ($report.completed_responses -eq 12) 'wrong calls'
Assert-True ($report.unknown_decoded_responses -eq 3) 'unknown response count'
Assert-True ($report.minutes_seen -eq 2 -and $report.summary_records -eq 3 -and $report.invalid_records -eq 1) 'wrong window/invalid count'
Assert-True ($report.marker_lines -eq 6 -and $report.older_marker_lines -eq 1 -and $report.current_or_future_marker_lines -eq 1 -and $report.metric_error_lines -eq 1 -and $report.sample_marker_lines -eq 1) 'marker diagnostics wrong'
Assert-True ($report.top_groups[0].purpose -eq 'receipt_merge_read') 'wrong ranking'
Assert-True (($report|ConvertTo-Json -Depth 6) -notmatch 'secret-token-test|confidential|secret material') 'raw leak'
$empty=Get-RunnerEgress5098 '' $now
Assert-True ($empty.minutes_seen -eq 0 -and $empty.coverage -eq 'partial_local_stream_not_billed_egress') 'empty is not complete'
$path=[IO.Path]::GetTempFileName()
try{
  [IO.File]::WriteAllText($path,('x'*200)+[char]10+'kept'+[char]10+'partial',[Text.UTF8Encoding]::new($false))
  $tail=Read-RunnerEgressTail5098 $path 25
  Assert-True ($tail.truncated -and $tail.read_bytes -eq 25 -and $tail.text -eq ('kept'+[char]10)) 'tail bounds or partial record'
}finally{Remove-Item -LiteralPath $path -Force}
$cfg=Get-RunnerEgressConfig5098 @('SUPABASE_SERVICE_ROLE_KEY=secret-never-emit','LOG_LEVEL=WARNING','STUDIO_SUPABASE_EGRESS_SAMPLE_ENABLED="false"')
Assert-True ($cfg.file_info_suppressed -and $cfg.file_sample_disabled -and ($cfg|ConvertTo-Json) -notmatch 'secret-never-emit') 'file config privacy or classification failure'
$cfg=Get-RunnerEgressConfig5098 @('LOG_LEVEL=INFO')
Assert-True (-not $cfg.file_info_suppressed -and -not $cfg.file_sample_disabled) 'file config defaults'
$sup=@(Get-RunnerEgressStreams5098 $true);$legacy=@(Get-RunnerEgressStreams5098 $false)
Assert-True ($sup.Count -eq 1 -and $sup[0].stream -eq 'supervised' -and $sup[0].file -eq 'supervised-runner.log') 'supervised route must read combined stream only'
Assert-True ($legacy.Count -eq 2 -and $legacy[0].file -eq 'hidden-pipeline-runner.out.log' -and $legacy[1].file -eq 'hidden-pipeline-runner.err.log') 'legacy route'
Write-Output 'runner_egress_5098_synthetic=PASS'
