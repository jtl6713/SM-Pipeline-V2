import base64,gzip,hashlib,json
from pathlib import Path
source=Path('repair/scripts/issue4632-tram-harvest-continuation.py').read_bytes()
packed=base64.b64encode(gzip.compress(source,compresslevel=9)).decode()
expected=hashlib.sha256(source).hexdigest()
command=r"""$ErrorActionPreference='Stop'
$root='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service'
$exe=Join-Path $root '.venv\Scripts\python.exe'
if (!(Test-Path $exe)) { Write-Output 'TRAM_R5_TRANSPORT=runner_python_missing'; throw 'runner_python_missing' }
$tmp=Join-Path $env:TEMP ('tram-r5-'+[guid]::NewGuid().ToString('N')+'.py')
$old=$env:PYTHONPATH
$oldByte=$env:PYTHONDONTWRITEBYTECODE
$cwd=Get-Location
try {
  $b=[Convert]::FromBase64String('@@PACKED@@')
  $m=[IO.MemoryStream]::new($b)
  $z=[IO.Compression.GzipStream]::new($m,[IO.Compression.CompressionMode]::Decompress)
  $f=[IO.File]::Create($tmp)
  try { $z.CopyTo($f) } finally { $f.Dispose(); $z.Dispose(); $m.Dispose() }
  if ((Get-FileHash $tmp -Algorithm SHA256).Hash.ToLowerInvariant() -ne '@@HASH@@') { Write-Output 'TRAM_R5_TRANSPORT=source_hash_mismatch'; throw 'source_hash_mismatch' }
  $env:PYTHONPATH=$root
  $env:PYTHONDONTWRITEBYTECODE='1'
  Set-Location $root
  Write-Output 'TRAM_R5_TRANSPORT=source_verified'
  & $exe $tmp
  if ($LASTEXITCODE -ne 0) { Write-Output 'TRAM_R5_TRANSPORT=probe_failed'; throw 'probe_failed' }
} finally {
  Set-Location $cwd
  $env:PYTHONPATH=$old
  $env:PYTHONDONTWRITEBYTECODE=$oldByte
  Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
}"""
command=command.replace("@@PACKED@@",packed).replace("@@HASH@@",expected)
# Verify the exact server limit against the complete decoded command, not an
# approximate limit on the compressed payload. Both CI and execution use this.
import sys
assert len(command)<8000, f"Ops command size {len(command)} exceeds limit"
print(f"tram_r5_command_chars={len(command)} packed_chars={len(packed)} limit=8000")
if "--check" not in sys.argv:
    Path('/tmp/request.json').write_text(json.dumps({'command':command,'confirm':True}))
