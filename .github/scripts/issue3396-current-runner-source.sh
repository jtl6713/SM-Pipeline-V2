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
jq -Rs '{command:.,confirm:true}' .github/scripts/issue3396-current-runner-source.ps1 >"$tmp/request.json"
job=''
for attempt in $(seq 1 24); do
  curl -fsS --max-time 15 -H "Authorization: Bearer $selected" "$base/api/status" >"$tmp/status.json"
  if ! jq -e '.ok==true and has("activeJobId") and .activeJobId==null' "$tmp/status.json" >/dev/null; then sleep 10; continue; fi
  code=$(curl -sS --max-time 20 -o "$tmp/start.json" -w '%{http_code}' -X POST "$base/api/shell" -H "Authorization: Bearer $selected" -H 'Content-Type: application/json' --data-binary @"$tmp/request.json")
  if [[ "$code" == 202 ]]; then job=$(jq -er '.job.id' "$tmp/start.json"); break; fi
  [[ "$code" == 409 ]] || { echo "source_observation_http=$code"; exit 1; }
  sleep 10
done
[[ "$job" =~ ^[a-f0-9-]{36}$ ]]
echo "source_observation_job=$job"
for attempt in $(seq 1 90); do
  curl -fsS --max-time 15 -H "Authorization: Bearer $selected" "$base/api/jobs/$job" >"$tmp/job.json"
  state=$(jq -r '.job.status' "$tmp/job.json")
  [[ "$state" == ok || "$state" == failed ]] && break
  sleep 3
done
# Report only the sanitized, bounded diagnostic phase; never echo full Ops output.
jq -r '.job.log // ""' "$tmp/job.json" | tr -d '\r' | grep -E '^RUNNER3396_CURRENT_SOURCE_ERROR=[a-z_]+$' || true
python3 .github/scripts/verify-3396-current-runner-source.py "$tmp/job.json" "$job"
curl -fsS --max-time 20 -H 'Cache-Control: no-cache' 'https://render.chicagoshining.com/health' | jq -e '.ok==true and .remotionMaxConcurrent==3 and .remotionExecutionCapacity.enabled==true and .remotionExecutionCapacity.configured==3 and .admissionFence.admissionClosed==false' >/dev/null
echo 'RUNNER3396_RENDERER_CAP3=PASS'
echo 'Read-only current source evidence; no deployment or production status authorized.'
