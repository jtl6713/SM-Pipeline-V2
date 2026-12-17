$ErrorActionPreference='Stop'
$root='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service'
$paths=@((Join-Path $root '.venv\Scripts\python.exe'),(Join-Path $root 'venv\Scripts\python.exe'),(Join-Path (Split-Path $root -Parent) '.venv\Scripts\python.exe'))
$python=$paths | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
if(-not $python){throw 'calibration_python_unavailable'}
$tmp=Join-Path ([IO.Path]::GetTempPath()) ('copy4891-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
  $bytes=[Convert]::FromBase64String('__PAYLOAD_B64__')
  $inputStream=[IO.MemoryStream]::new($bytes)
  $gzip=[IO.Compression.GZipStream]::new($inputStream,[IO.Compression.CompressionMode]::Decompress)
  $reader=[IO.StreamReader]::new($gzip,[Text.Encoding]::UTF8)
  try {$payload=$reader.ReadToEnd() | ConvertFrom-Json} finally {$reader.Dispose();$gzip.Dispose();$inputStream.Dispose()}
  [IO.File]::WriteAllText((Join-Path $tmp 'issue4891_copy_alignment.py'),[string]$payload.module,[Text.UTF8Encoding]::new($false))
  [IO.File]::WriteAllText((Join-Path $tmp 'issue4891_calibrate.py'),[string]$payload.driver,[Text.UTF8Encoding]::new($false))
  # The Ops process can export a nonnumeric PORT; Runner config expects an
  # integer even though this isolated calibration starts no HTTP listener.
  $env:PORT='3350'
  $env:PYTHONPATH=$root
  Set-Location -LiteralPath $root
  & $python (Join-Path $tmp 'issue4891_calibrate.py')
  if($LASTEXITCODE -ne 0){throw 'calibration_not_passed'}
} finally {
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
