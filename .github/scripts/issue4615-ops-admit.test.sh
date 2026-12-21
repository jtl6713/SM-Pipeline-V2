#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export PATH="$tmp:$PATH" BASE=https://example.invalid OPS_TOKEN=fixture
export REQUEST_FILE="$tmp/request.json" RESPONSE_FILE="$tmp/response.json" COUNTER="$tmp/count"
printf '{}' >"$REQUEST_FILE"
cat >"$tmp/curl" <<'CURL'
#!/usr/bin/env bash
set -euo pipefail
n=$(cat "$COUNTER"); n=$((n+1)); echo "$n" >"$COUNTER"
case "$SCENARIO:$n" in
  busy:1|busy:2|always:*)
    printf '{"ok":false,"error":"Another Ops job is still running. Wait or Unlock actions first.","jobId":"11111111-1111-4111-8111-111111111111"}' >"$RESPONSE_FILE"; printf 409;;
  busy:3|accepted:1)
    printf '{"ok":true,"job":{"id":"accepted"}}' >"$RESPONSE_FILE"; printf 202;;
  unknown:1) printf '{"ok":false,"error":"different conflict"}' >"$RESPONSE_FILE"; printf 409;;
  malformed:1) printf '{}' >"$RESPONSE_FILE"; printf 202;;
  transport:1) exit 28;;
  server:1) printf 503;;
  *) exit 99;;
esac
CURL
printf '#!/bin/bash\nexit 0\n' >"$tmp/sleep"
chmod +x "$tmp/curl" "$tmp/sleep"
for scenario in busy accepted unknown malformed transport server always; do
  echo 0 >"$COUNTER"
  export SCENARIO="$scenario"
  if bash .github/scripts/issue4615-ops-admit.sh >"$tmp/log" 2>&1; then
    [[ "$scenario" == busy || "$scenario" == accepted ]]
  else
    [[ "$scenario" != busy && "$scenario" != accepted ]]
  fi
  case "$scenario" in busy) expected=3;; always) expected=25;; *) expected=1;; esac
  [[ "$(cat "$COUNTER")" == "$expected" ]]
done
echo 'narration4615_admission_contract=PASS'
