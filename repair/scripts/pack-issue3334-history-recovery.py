"""Build and verify the exact scoped Ops command; omit only hermetic test code."""
import ast
import base64
import json
import lzma
from pathlib import Path

source=Path("repair/scripts/issue3334-geneva-history-recovery.py").read_text(encoding="utf-8")
tree=ast.parse(source)
test=[node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name=="self_test"]
assert len(test)==1
# The checked-in source still runs its complete hermetic tests. The deployed
# payload contains every production function and guard, without test fixtures.
lines=source.splitlines(keepends=True)
node=test[0]
lines[node.lineno-1:node.end_lineno]=["\n"]*(node.end_lineno-node.lineno+1)
runtime="".join(lines).replace('self_test() if "--self-test" in sys.argv else main()', 'main()')
assert runtime!=source
compile(runtime,"geneva_history_recovery.py","exec")
payload=base64.b64encode(lzma.compress(runtime.encode("utf-8"),preset=9|lzma.PRESET_EXTREME)).decode()
assert lzma.decompress(base64.b64decode(payload)).decode()==runtime
command=r"""$ErrorActionPreference='Stop'
$r='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service'
$h=Invoke-RestMethod http://127.0.0.1:3350/health -TimeoutSec 15
if (!$h.ok -or $h.recovery_read_only -or !$h.workload_governor_enabled -or $h.studio_write_source -ne 'supabase'){throw 'runner_health_gate_failed'}
$env:PORT='3350'
$env:PYTHONPATH=$r
$env:PYTHONDONTWRITEBYTECODE='1'
Set-Location $r
& (Join-Path $r '.venv\Scripts\python.exe') -c "import base64,lzma;exec(compile(lzma.decompress(base64.b64decode('@@PACKED@@')),'geneva_history_recovery.py','exec'))"
if($LASTEXITCODE -ne 0){throw 'exact_repair_failed'}"""
command=command.replace("@@PACKED@@",payload)
assert len(command)<8000, f"Ops command size {len(command)}"
print(json.dumps({"command":command,"confirm":True}))
