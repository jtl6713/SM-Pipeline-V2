#!/usr/bin/env bash
# Admit exactly once. Retry only an explicit, identified rejection from the
# single-job Ops gate. Never unlock a different operation or retry uncertain POSTs.
set -euo pipefail
: "${BASE:?}" "${OPS_TOKEN:?}" "${REQUEST_FILE:?}" "${RESPONSE_FILE:?}"
for attempt in $(seq 1 25); do
  if ! code=$(curl -sS --max-time 20 -o "$RESPONSE_FILE" -w '%{http_code}' -X POST "$BASE/api/shell" -H "Authorization: Bearer $OPS_TOKEN" -H 'Content-Type: application/json' --data-binary "@$REQUEST_FILE"); then
    echo 'narration4615_admission=unconfirmed_transport' >&2
    exit 1
  fi
  case "$code" in
    202)
      jq -e '.ok==true and (.job.id|type=="string" and length>0)' "$RESPONSE_FILE" >/dev/null
      echo 'narration4615_admission=accepted'
      exit 0
      ;;
    409)
      if ! jq -e '.ok==false and .error=="Another Ops job is still running. Wait or Unlock actions first." and (.jobId|type=="string" and test("^[0-9a-fA-F-]{36}$"))' "$RESPONSE_FILE" >/dev/null; then
        echo 'narration4615_admission=unrecognized_conflict' >&2
        exit 1
      fi
      id=$(jq -r '.jobId' "$RESPONSE_FILE")
      echo "narration4615_busy_attempt=$attempt active_job=$id"
      if [[ "$attempt" == 25 ]]; then
        echo 'narration4615_admission=bounded_capacity_wait_exhausted' >&2
        exit 1
      fi
      sleep 12
      ;;
    *) echo "audit_ops_http=$code" >&2; exit 1 ;;
  esac
done
