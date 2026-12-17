$ErrorActionPreference='Stop'
$root='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service'
$paths=@((Join-Path $root '.venv\Scripts\python.exe'),(Join-Path $root 'venv\Scripts\python.exe'),(Join-Path (Split-Path $root -Parent) '.venv\Scripts\python.exe'))
$python=$paths | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
if(-not $python){throw 'calibration_python_unavailable'}
$tmp=Join-Path ([IO.Path]::GetTempPath()) ('copy4891-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
  [IO.File]::WriteAllBytes((Join-Path $tmp 'issue4891_copy_alignment.py'),[Convert]::FromBase64String('__ALIGNMENT_B64__'))
  [IO.File]::WriteAllBytes((Join-Path $tmp 'issue4891_calibrate.py'),[Convert]::FromBase64String('__CALIBRATION_B64__'))
  $env:PYTHONPATH=$root
  Set-Location -LiteralPath $root
  & $python (Join-Path $tmp 'issue4891_calibrate.py')
  if($LASTEXITCODE -ne 0){throw 'calibration_not_passed'}
} finally {
  Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
