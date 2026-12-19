"""Build the one protected #4891 request without network or production access."""
import hashlib,json,os,re
from pathlib import Path
from render.isolated_narration_scope_4891 import exact_request,source_identity
operation,target=os.environ['OPERATION'],os.environ['TARGET']
exact_request({'operation':operation,'target':int(target) if re.fullmatch(r'[0-9]{5}',target) else target})
source=source_identity('services/pipeline-runner')
assert re.fullmatch(r'[a-f0-9]{64}',source or '')
sha=os.environ['GITHUB_SHA'];assert re.fullmatch(r'[a-f0-9]{40}',sha)
run_id=os.environ['GITHUB_RUN_ID'];assert re.fullmatch(r'[0-9]{1,20}',run_id)
path=Path('repair/scripts/issue4891-exact-protected-render.py')
expected=hashlib.sha256(path.read_bytes()).hexdigest()
url=f'https://raw.githubusercontent.com/jtl6713/SM-Pipeline-V2/{sha}/{path.as_posix()}'
command=("$ErrorActionPreference='Stop';"
  "$tmp=Join-Path $env:TEMP ('issue4891-'+[guid]::NewGuid().ToString('N')+'.py');"
  f"Invoke-WebRequest -Uri '{url}' -OutFile $tmp -UseBasicParsing -TimeoutSec 55;"
  f"if((Get-FileHash $tmp -Algorithm SHA256).Hash.ToLowerInvariant() -ne '{expected}'){{throw 'exact_source_hash_mismatch'}};"
  f"try{{& python $tmp --operation '{operation}' --target '{target}' --source '{source}' --run-id '{run_id}';if($LASTEXITCODE -ne 0){{throw 'exact_operation_failed'}}}}finally{{Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue}}")
Path('/tmp/issue4891-request.json').write_text(json.dumps({'command':command,'confirm':True}))
