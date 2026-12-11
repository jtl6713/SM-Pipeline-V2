#!/usr/bin/env bash
# Protected main-only read-only QA transport; temporary unique bridge.
set -euo pipefail
umask 077
test "$GITHUB_REPOSITORY" = jtl6713/SM-Pipeline-V2
test "$GITHUB_REF" = refs/heads/main
test "$GITHUB_EVENT_NAME" != pull_request
test -n "$CLOUDFLARE_API_TOKEN" && test -n "$CLOUDFLARE_ACCOUNT_ID"
bridge="chicago-qa-2593-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
root="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID"
auth="Authorization: Bearer $CLOUDFLARE_API_TOKEN"
tmp=$(mktemp -d)
cleanup() {
  local status=$?
  trap - EXIT
  local code
  code=$(curl -sS --max-time 25 -o "$tmp/delete.json" -w '%{http_code}' -H "$auth" -X DELETE "$root/workers/scripts/$bridge" || true)
  if [[ "$code" != 404 ]] && { [[ "$code" != 200 ]] || ! jq -e '.success==true' "$tmp/delete.json" >/dev/null; }; then
    echo '2593 temporary bridge cleanup unverified; token expires automatically' >&2
    status=1
  fi
  rm -rf -- "$tmp"
  exit "$status"
}
trap cleanup EXIT
token=$(openssl rand -hex 32)
echo "::add-mask::$token"
expires=$(python -c 'import time; print(int(time.time()*1000)+900000)')
# Reuse the fixed protected identity already verified by the production
# service-binding workflow. Never accept arbitrary identity input.
actor=$(python - <<'PY'
import re
from pathlib import Path
s=Path('.github/workflows/deploy-cloudflare-worker-production.yml').read_text()
matches=set(re.findall(r'"Cf-Access-Authenticated-User-Email":"([^"]+)"',s))
assert len(matches)==1
print(matches.pop())
PY
)
curl -fsS --max-time 20 -H "$auth" "$root/workers/subdomain" -o "$tmp/subdomain.json"
subdomain=$(jq -er '.result.subdomain|select(test("^[a-z0-9-]+$"))' "$tmp/subdomain.json")
base="https://$bridge.$subdomain.workers.dev"
jq -n --arg token "$token" --arg expires "$expires" --arg actor "$actor" \
  '{main_module:"worker.js",compatibility_date:"2026-08-02",bindings:[{type:"service",name:"STUDIO_API",service:"chicagoshining-studio-api"},{type:"secret_text",name:"QA_TOKEN",text:$token},{type:"plain_text",name:"QA_EXPIRES",text:$expires},{type:"plain_text",name:"QA_ACTOR",text:$actor}]}' > "$tmp/metadata.json"
curl -fsS --max-time 40 -H "$auth" -X PUT "$root/workers/scripts/$bridge/content" \
  -F "metadata=@$tmp/metadata.json;type=application/json" \
  -F "worker.js=@.github/scripts/issue2593-qa-bridge.mjs;type=application/javascript+module;filename=worker.js" -o "$tmp/upload.json"
jq -e '.success==true' "$tmp/upload.json" >/dev/null
curl -fsS --max-time 20 -H "$auth" -X POST "$root/workers/scripts/$bridge/subdomain" -H 'Content-Type: application/json' \
  --data '{"enabled":true,"previews_enabled":false}' -o "$tmp/enable.json"
jq -e '.success==true and .result.enabled==true' "$tmp/enable.json" >/dev/null
ready=false
for attempt in 1 2 3 4 5 6; do
  code=$(curl -sS --max-time 15 -o "$tmp/denied.json" -w '%{http_code}' "$base/api/factory/desk" || true)
  if [[ "$code" == 403 ]] && jq -e '.reason=="protected_bridge_denied"' "$tmp/denied.json" >/dev/null 2>&1; then ready=true;break;fi
  sleep 3
done
test "$ready" = true
command -v ffmpeg >/dev/null
command -v ffprobe >/dev/null
export QA_BASE="$base" QA_TOKEN="$token"
bash .github/scripts/issue2593-media-probe.sh
