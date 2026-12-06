"""Build and verify the exact scoped Ops command; omit only hermetic test code."""
import ast
import base64
import json
import lzma
import re
from pathlib import Path

source = Path("repair/scripts/issue3334-geneva-history-recovery.py").read_text(encoding="utf-8")
tree = ast.parse(source)
body = []
for node in tree.body:
    if isinstance(node, ast.Expr) and isinstance(getattr(node, "value", None), ast.Constant) and isinstance(node.value.value, str):
        continue
    if isinstance(node, ast.FunctionDef) and node.name == "self_test":
        continue
    if isinstance(node, ast.If):
        continue
    body.append(node)
main = ast.parse(
    """
if __name__==\"__main__\":
    try:
        main()
    except Exception as exc:
        msg=str(exc)
        print(\"geneva_history_recovery_failed=\"+(msg if re.fullmatch(r\"[a-z_]+\",msg) else type(exc).__name__),flush=True)
        raise SystemExit(1)
"""
)
body.extend(main.body)
tree.body = body
runtime = re.sub(r"\n{3,}", "\n\n", ast.unparse(tree))
assert "self_test" not in runtime
assert "resolve_history_audio" in runtime and "quiet_retry_first_not_quiet" in runtime
compile(runtime, "geneva_history_recovery.py", "exec")
payload = base64.b64encode(lzma.compress(runtime.encode("utf-8"), preset=9 | lzma.PRESET_EXTREME)).decode()
assert lzma.decompress(base64.b64decode(payload)).decode() == runtime
command = (
    "$ErrorActionPreference='Stop';"
    "$r='D:\\Content Creation\\ChicagoShining Pipeline\\Services\\pipeline-runner\\service';"
    "$h=Invoke-RestMethod http://127.0.0.1:3350/health -TimeoutSec 15;"
    "if(!($h.ok -and !$h.recovery_read_only -and $h.workload_governor_enabled -and $h.studio_write_source -eq 'supabase'))"
    "{throw 'runner_health_gate_failed'};"
    "$env:PORT='3350';$env:PYTHONPATH=$r;$env:PYTHONDONTWRITEBYTECODE='1';Set-Location $r;"
    "&(\"$r\\.venv\\Scripts\\python.exe\") -c \"import base64,lzma;exec(compile(lzma.decompress(base64.b64decode('@@PACKED@@')),'geneva_history_recovery.py','exec'))\";"
    "if($LASTEXITCODE){throw 'exact_repair_failed'}"
).replace("@@PACKED@@", payload)
assert len(command) < 8000, f"Ops command size {len(command)}"
print(json.dumps({"command": command, "confirm": True}))
