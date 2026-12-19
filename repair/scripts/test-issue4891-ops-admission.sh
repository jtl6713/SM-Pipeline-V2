#!/usr/bin/env bash
set -euo pipefail
source repair/scripts/issue4891-ops-admission.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fixture_id=12345678-1234-1234-9234-123456789abc
counter="$tmp/count"
response="$tmp/response"
sleep(){ [[ "$1" == 30 ]]; }
curl(){
  local out='' num mode="$SCENARIO"
  while (($#)); do
    case "$1" in
      -o) out="$2"; shift 2;;
      *) shift;;
    esac
  done
  num=$(cat "$counter"); num=$((num+1)); echo "$num" > "$counter"
  if [[ "$mode" == timeout ]]; then printf '409'; return 28; fi
  if [[ "$mode" == different ]]; then printf '{"ok":false,"error":"unverified conflict","jobId":"%s"}' "$fixture_id" > "$out"; printf '409'; return; fi
  if [[ "$mode" == malformed ]]; then printf '{"job":{}}' > "$out"; printf '202'; return; fi
  if [[ "$mode" == unauthorized ]]; then printf '{}' > "$out"; printf '403'; return; fi
  if [[ "$mode" == busy ]] || { [[ "$mode" == busy_then_success ]] && ((num<=2)); }; then
    printf '{"ok":false,"error":"Another Ops job is still running. Wait or Unlock actions first.","jobId":"%s"}' "$fixture_id" > "$out"
    printf '409'; return
  fi
  printf '{"job":{"id":"%s"}}' "$fixture_id" > "$out"; printf '202'
}
for SCENARIO in direct busy_then_success timeout different malformed unauthorized busy; do
  echo 0 > "$counter"
  if result=$(issue4891_admit_once_when_available 'https://example.invalid' 'synthetic' "$response"); then
    [[ "$result" == "$fixture_id" ]]
    if [[ "$SCENARIO" == direct ]]; then [[ $(cat "$counter") == 1 ]]
    else [[ "$SCENARIO" == busy_then_success && $(cat "$counter") == 3 ]]; fi
  else
    if [[ "$SCENARIO" == busy ]]; then [[ $(cat "$counter") == 13 ]]
    else [[ "$SCENARIO" =~ ^(timeout|different|malformed|unauthorized)$ && $(cat "$counter") == 1 ]]; fi
  fi
done
echo 'Exact admission: accepted once, confirmed busy wait bounded, timeout/conflict/invalid receipt/authorization never replayed'
