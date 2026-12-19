#!/usr/bin/env bash
# Only a fully acknowledged server busy rejection can be retried. No routine
# DB access, no unlock, no replay after accepted/ambiguous response or timeout.
issue4891_admit_once_when_available() {
  local base="$1" token="$2" response="$3" code id i
  local uuid='^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  for ((i=1;i<=13;i++)); do
    : > "$response"
    if ! code=$(curl -sS --max-time 25 -o "$response" -w '%{http_code}' -X POST "$base/api/shell" -H "Authorization: Bearer $token" -H 'Content-Type: application/json' --data-binary @/tmp/issue4891-request.json); then
      echo 'exact_ops_admission_ambiguous_transport_no_retry' >&2
      return 1
    fi
    echo "exact_ops_admission_http=$code attempt=$i" >&2
    if [[ "$code" == 202 ]]; then
      # Never repeat an accepted POST, even if its receipt cannot be parsed.
      if ! id=$(jq -er '.job.id|strings' "$response" 2>/dev/null) || [[ ! "$id" =~ $uuid ]]; then
        echo 'exact_ops_accepted_receipt_unverified_no_retry' >&2
        return 1
      fi
      printf '%s\n' "$id"
      return 0
    fi
    if [[ "$code" != 409 ]] || ! jq -e --arg uuid "$uuid"       '.ok==false and .error=="Another Ops job is still running. Wait or Unlock actions first." and (.jobId|strings|test($uuid))'       "$response" >/dev/null 2>&1; then
      echo 'exact_ops_admission_not_confirmed_busy_no_retry' >&2
      return 1
    fi
    if ((i==13)); then
      echo 'exact_ops_busy_wait_exhausted' >&2
      return 1
    fi
    # Explicit pre-admission rejections only. Never read competing job logs.
    sleep 30
  done
}
