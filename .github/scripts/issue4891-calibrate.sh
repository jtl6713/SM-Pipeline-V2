#!/usr/bin/env bash
set -euo pipefail
umask 077
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
base=https://ops.chicagoshining.com
selected=''
for candidate in "$OPS_TOKEN_A" "$OPS_TOKEN_B" "$OPS_TOKEN_C"; do
  [[ -n "$candidate" ]] || continue
  code=$(curl -sS --max-time 15 -o "$tmp/catalog.json" -w '%{http_code}' -H "Authorization: Bearer $candidate" "$base/api/catalog" || true)
  if [[ "$code" == 200 ]] && jq -e '.ok==true' "$tmp/catalog.json" >/dev/null; then selected="$candidate"; break; fi
done
test -n "$selected"
python3 - "$tmp/request.json" <<'PY'
import base64,gzip,json,pathlib,sys
p=pathlib.Path('.github/scripts/issue4891-calibrate.ps1').read_text()
payload={k:pathlib.Path(path).read_text(encoding='utf-8') for k,path in [
    ('module','repair/scripts/issue4891_copy_alignment.py'),('driver','repair/scripts/issue4891_calibrate.py')]}
encoded=base64.b64encode(gzip.compress(json.dumps(payload,separators=(',',':')).encode(),mtime=0)).decode('ascii')
p=p.replace('__PAYLOAD_B64__',encoded)
if len(p)>8000:raise SystemExit('calibration command exceeds Ops limit')
pathlib.Path(sys.argv[1]).write_text(json.dumps({'command':p,'confirm':True}))
PY
job=''
for attempt in $(seq 1 24); do
  curl -fsS --max-time 15 -H "Authorization: Bearer $selected" "$base/api/status" >"$tmp/status.json"
  if ! jq -e '.ok==true and has("activeJobId") and .activeJobId==null' "$tmp/status.json" >/dev/null; then sleep 10; continue; fi
  code=$(curl -sS --max-time 20 -o "$tmp/start.json" -w '%{http_code}' -X POST "$base/api/shell" -H "Authorization: Bearer $selected" -H 'Content-Type: application/json' --data-binary @"$tmp/request.json")
  if [[ "$code" == 202 ]]; then job=$(jq -er '.job.id' "$tmp/start.json"); break; fi
  [[ "$code" == 409 ]] || { echo "calibration_start_http=$code"; exit 1; }
  sleep 10
done
[[ "$job" =~ ^[a-f0-9-]{36}$ ]]
echo "copy_calibration_job=$job"
for attempt in $(seq 1 120); do
  curl -fsS --max-time 15 -H "Authorization: Bearer $selected" "$base/api/jobs/$job" >"$tmp/job.json"
  state=$(jq -r '.job.status' "$tmp/job.json")
  [[ "$state" == ok || "$state" == failed ]] && break
  sleep 3
done
jq -r '.job.log // ""' "$tmp/job.json" | tr -d '\r' | grep '^COPY4891_PROVIDER_ERROR=' | sort -u || true
jq -r '.job.log // ""' "$tmp/job.json" | tr -d '\r' | grep '^COPY4891_CALIBRATION=' >"$tmp/result.txt" || true
cat "$tmp/result.txt"
python3 - "$tmp/job.json" "$tmp/result.txt" "$job" <<'PY'
import json,pathlib,sys
job=json.loads(pathlib.Path(sys.argv[1]).read_text()).get('job',{})
if job.get('id')!=sys.argv[3] or job.get('status')!='ok': raise SystemExit('calibration execution failed or incomplete')
lines=pathlib.Path(sys.argv[2]).read_text().splitlines()
if len(lines)!=1:raise SystemExit('calibration receipt missing or ambiguous')
r=json.loads(lines[0].split('=',1)[1])
if r.get('mode')!='live' or r.get('pass') is not True or r.get('false_or_missed')!=0 or len(r.get('cases',[]))!=16:
    raise SystemExit('calibration detected a mismatch or unavailable reviewer')
PY
echo 'COPY4891_CALIBRATION_VERIFIED=true'
