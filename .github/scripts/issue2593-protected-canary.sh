#!/usr/bin/env bash
# Protected main-only exact one-output corrective transport; temporary unique bridge.
set -euo pipefail
umask 077
phase=authority
trap 'echo "2593_BOOTSTRAP_FAILURE phase=$phase line=$LINENO" >&2' ERR
test "$GITHUB_REPOSITORY" = jtl6713/SM-Pipeline-V2
test "$GITHUB_REF" = refs/heads/main
test "$GITHUB_EVENT_NAME" != pull_request
test -n "$CLOUDFLARE_API_TOKEN" && test -n "$CLOUDFLARE_ACCOUNT_ID"
bridge="chicago-correction-2593-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
root="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID"
auth="Authorization: Bearer $CLOUDFLARE_API_TOKEN"
tmp=$(mktemp -d)
cleanup() {
  local status=$?
  trap - EXIT
  if [[ "$status" != 0 ]]; then echo "2593_BOOTSTRAP_EXIT phase=$phase status=$status" >&2; fi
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
phase=nonce
token=$(openssl rand -hex 32)
echo "::add-mask::$token"
expires=$(python -c 'import time; print(int(time.time()*1000)+900000)')
# Reuse the fixed protected identity already verified by the production
# service-binding workflow. Never accept arbitrary identity input.
phase=reviewed_actor
actor=$(python - <<'PY'
import re
from pathlib import Path
s=Path('.github/workflows/deploy-cloudflare-worker-production.yml').read_text()
matches=set(re.findall(r'"Cf-Access-Authenticated-User-Email":"([^"]+)"',s))
assert len(matches)==1
print(matches.pop())
PY
)
phase=account_subdomain
curl -fsS --max-time 20 -H "$auth" "$root/workers/subdomain" -o "$tmp/subdomain.json"
subdomain=$(jq -er '.result.subdomain|select(test("^[a-z0-9-]+$"))' "$tmp/subdomain.json")
base="https://$bridge.$subdomain.workers.dev"
phase=bridge_metadata
jq -n --arg token "$token" --arg expires "$expires" --arg actor "$actor" \
  '{main_module:"worker.js",compatibility_date:"2026-08-02",bindings:[{type:"service",name:"STUDIO_API",service:"chicagoshining-studio-api"},{type:"secret_text",name:"QA_TOKEN",text:$token},{type:"plain_text",name:"QA_EXPIRES",text:$expires},{type:"plain_text",name:"QA_ACTOR",text:$actor}]}' > "$tmp/metadata.json"
phase=bridge_upload
curl -fsS --max-time 40 -H "$auth" -X PUT "$root/workers/scripts/$bridge/content" \
  -F "metadata=@$tmp/metadata.json;type=application/json" \
  -F "worker.js=@.github/scripts/issue2593-corrective-canary-bridge.mjs;type=application/javascript+module;filename=worker.js" -o "$tmp/upload.json"
jq -e '.success==true' "$tmp/upload.json" >/dev/null
phase=bridge_enable
curl -fsS --max-time 20 -H "$auth" -X POST "$root/workers/scripts/$bridge/subdomain" -H 'Content-Type: application/json' \
  --data '{"enabled":true,"previews_enabled":false}' -o "$tmp/enable.json"
jq -e '.success==true' "$tmp/enable.json" >/dev/null
# Cloudflare response shapes vary. Independently require exact live deny response
# from this unique bridge before sending the short-lived token.
phase=bridge_live_denial
ready=false
for attempt in 1 2 3 4 5 6; do
  code=$(curl -sS --max-time 15 -o "$tmp/denied.json" -w '%{http_code}' "$base/preflight" || true)
  echo "2593_BRIDGE_DENIAL_HTTP=$code"
  if [[ "$code" == 403 ]] && jq -e '.reason=="protected_bridge_denied"' "$tmp/denied.json" >/dev/null 2>&1; then ready=true;break;fi
  sleep 3
done
test "$ready" = true
export QA_BASE="$base" QA_TOKEN="$token"
phase=authenticated_corrective_preflight
echo '2593_BOOTSTRAP=verified'
mkdir -p evidence-2593-canary
curl --fail --silent --show-error --max-time 150 -H "Authorization: Bearer $QA_TOKEN" "$QA_BASE/preflight" -o "$tmp/plan.json"
# Only redacted fixed-output plan results are persisted. Require the exact
# canary plan or prior durable receipt. Sibling plans are diagnostic only.
jq -e '.ok==true and (.results|length==3) and ([.results[]|select(.output==11035 and (.plan_verified==true or .existing==true))]|length==1) and all(.results[]; .publication_authorized==false or .plan_verified==false)' "$tmp/plan.json" >/dev/null
jq -c . "$tmp/plan.json" | tee evidence-2593-canary/preflight.json
phase=exact_accept_once
# No curl retry, no payload, no caller-controlled output ID. An ambiguous
# result is a failure, not authority to create a replacement revision.
code=$(curl --silent --show-error --max-time 120 -H "Authorization: Bearer $QA_TOKEN" -H "Content-Length: 0" -X POST "$QA_BASE/accept" -o "$tmp/receipt.json" -w '%{http_code}')
if [[ "$code" != 200 ]]; then
  echo "2593_ACCEPT_HTTP=$code"
  jq -c '{ok,reason}' "$tmp/receipt.json" || true
  exit 1
fi
jq -e '.ok==true and .output==11035 and .revision_id=="95e073e5-08bc-4c4a-a46c-110350002593" and .publication_authorized==false and (.state|IN("accepted","claimed","attached","completed","needs_attention"))' "$tmp/receipt.json" >/dev/null
jq -c . "$tmp/receipt.json" | tee evidence-2593-canary/receipt.json
