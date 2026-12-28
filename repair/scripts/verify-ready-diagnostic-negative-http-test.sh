#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/verify-ready-diagnostic-negative-http.sh"
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
curl() { local status; status=$(head -n1 "$tmp"); sed -i '1d' "$tmp"; [[ "$status" == "transport" ]] && return 7; printf '%s' "$status"; }
sleep() { :; }
check() {
  local expected=$1 method=$2 outcome=$3 sequence=$4 remaining=$5
  printf '%s\n' "$sequence" > "$tmp"
  if expect_ready_diagnostic_http "$expected" "$method" https://example.invalid/private-probe; then
    [[ "$outcome" == pass ]]
  else
    [[ "$outcome" == fail ]]
  fi
  [[ $(wc -l <"$tmp") == "$remaining" ]]
}
check 400 GET pass $'404\n404\n400' 0
check 405 POST pass $'404\n405' 0
check 404 GET pass $'404\n200' 1
check 400 GET fail $'200\n400' 1
check 405 POST fail $'403\n405' 1
check 400 GET fail $'404\n404\n404\n404\n400' 1
check 400 GET fail $'transport\n400' 1
echo "7 exact negative probe cases passed"
