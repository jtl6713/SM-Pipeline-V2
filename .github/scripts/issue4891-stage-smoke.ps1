$ErrorActionPreference='Stop'
$root='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service'
$lines=@(Get-Content -LiteralPath (Join-Path $root '.env'))
$secretLines=@($lines | Where-Object {$_ -match '^\s*PIPELINE_RUNNER_SHARED_SECRET\s*='})
if($secretLines.Count -ne 1){throw 'runner_secret_unavailable'}
$secret=([string]($secretLines[0] -split '=',2)[1]).Trim().Trim('"').Trim([char]39)
if($secret.Length -lt 24){throw 'runner_secret_invalid'}
$api='http://127.0.0.1:3350'
$health=Invoke-RestMethod -Uri "$api/health" -TimeoutSec 15
if($health.ok -ne $true -or $health.version -ne '2026-12-17-inherited-copy-alignment-4891' -or $health.studio_write_source -ne 'supabase'){throw 'runner_identity_unverified'}
$body=@{source='studio-factory-copy-alignment';market='Los Angeles';title='Chicago vs Los Angeles';caption='Chicago and Los Angeles have distinct theater districts.';assets=@(@{location='Los Angeles'})} | ConvertTo-Json -Depth 5 -Compress
$result=Invoke-RestMethod -Uri "$api/stages/sai1" -Method Post -Headers @{'X-Pipeline-Secret'=$secret} -ContentType 'application/json' -Body $body -TimeoutSec 20
if($result.status -ne 'ok' -or $result.details.copy_alignment.status -ne 'clear_or_uncertain' -or $result.details.copy_alignment.reason -ne 'explicit_city_comparison'){throw 'stage_result_unverified'}
Write-Output 'COPY4891_STAGE_SMOKE=PASS'
