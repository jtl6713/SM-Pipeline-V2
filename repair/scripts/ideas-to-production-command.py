"""Build the one Operations command that runs ideas-to-production.mjs.

The Runner host holds the database key, so the key never leaves it. The command
downloads this exact commit to a temporary folder, runs it and deletes it.
"""
import json
import re
import sys
from pathlib import Path

COMMAND = r"""
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$sha = '__SHA__'
$health = Invoke-RestMethod -Uri 'http://127.0.0.1:3350/health' -TimeoutSec 15
if ($health.ok -ne $true -or $health.service -ne 'pipeline-runner' -or $health.studio_write_source -ne 'supabase') { throw 'runner_not_verified' }
$settings = @{}
Get-Content (Join-Path (Get-Location) 'Services\pipeline-runner\service\.env') | ForEach-Object {
  if ($_ -match '^\s*(SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY)\s*=(.*)$') { $settings[$Matches[1]] = $Matches[2].Trim().Trim('"', "'") }
}
if (-not $settings['SUPABASE_URL'] -or -not $settings['SUPABASE_SERVICE_ROLE_KEY']) { throw 'database_key_missing' }
$dir = Join-Path $env:TEMP ('ideas-to-production-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $dir | Out-Null
try {
  $archive = Join-Path $dir 'source.tar.gz'
  Invoke-WebRequest -Uri "https://codeload.github.com/jtl6713/SM-Pipeline-V2/tar.gz/$sha" -OutFile $archive -UseBasicParsing -TimeoutSec 150
  $root = "SM-Pipeline-V2-$sha"
  & "$env:SystemRoot\System32\tar.exe" -xzf $archive -C $dir "$root/package.json" "$root/apps/studio-api" "$root/repair/scripts/ideas-to-production.mjs" "$root/deploy/ideas-to-production.json"
  if ($LASTEXITCODE -ne 0) { throw 'source_not_extracted' }
  $env:SUPABASE_URL = $settings['SUPABASE_URL']
  $env:SUPABASE_SERVICE_ROLE_KEY = $settings['SUPABASE_SERVICE_ROLE_KEY']
  & node (Join-Path $dir "$root\repair\scripts\ideas-to-production.mjs")
  if ($LASTEXITCODE -ne 0) { throw 'batch_stopped' }
} finally {
  Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
}
"""

sha, out = sys.argv[1], Path(sys.argv[2])
if not re.fullmatch(r"[0-9a-f]{40}", sha):
    raise SystemExit("commit id required")
command = COMMAND.replace("__SHA__", sha).strip()
if len(command) > 8000:
    raise SystemExit("command too long for Operations")
out.write_text(json.dumps({"command": command, "confirm": True}))
