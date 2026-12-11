#!/usr/bin/env bash
# Narrow owner-local recovery for the exact deployed ca8 generation.
# Called only from reviewed main by the manual Worker release workflow.
set -euo pipefail
umask 077
[[ "$GITHUB_REPOSITORY" == jtl6713/SM-Pipeline-V2 ]]
[[ "$GITHUB_REF" == refs/heads/main && "$GITHUB_EVENT_NAME" == workflow_dispatch && "$GITHUB_RUN_ATTEMPT" == 1 ]]
[[ "$GITHUB_ACTOR" == jtl6713 && "$GITHUB_ACTOR_ID" == 25847363 && "$GITHUB_TRIGGERING_ACTOR" == jtl6713 ]]
[[ "$OWNER_LOCAL_CONFIRMATION" == VERIFY-OWNER-LOCAL-RUNNER ]]
[[ "$BOOTSTRAP_RESERVATION" == false && "$ENABLE_PROFILE_SUMMARY_SHADOW" == false && -z "$ACTIVATE_SCHEDULE_LANE" ]]
[[ -z "$BOOTSTRAP_CONFIRMATION" && -z "$ACTIVATE_SCHEDULE_CONFIRMATION" && -z "$PROFILE_SUMMARY_SHADOW_CONFIRMATION" ]]
test -n "$OWNER_LOCAL_EVIDENCE"
approved=ca8ab4930003d1f439cc1a762ecc23aaf80644c3
# Source equivalence, not a claim that the new main commit was deployed.
if [[ "$(git rev-parse --is-shallow-repository)" == true ]]; then
  git fetch --quiet --no-tags --unshallow origin main
else
  git fetch --quiet --no-tags origin main
fi
test "$(git rev-parse origin/main)" = "$GITHUB_SHA"
git merge-base --is-ancestor "$approved" "$GITHUB_SHA"
git diff --exit-code "$approved" "$GITHUB_SHA" -- \
  services/pipeline-runner \
  deploy/local-services/Deploy-SMService.ps1 \
  deploy/local-services/Start-ChicagoShiningHidden.ps1 \
  repair/scripts/issue3159-predue-evidence.py \
  repair/scripts/issue3096-historical-qualify.py \
  deploy/3159-predue-durable-heartbeat-enabled.txt \
  deploy/3159-predue-qualification-enabled.txt \
  deploy/3159-local-qualification-catchup-enabled.txt \
  .gitattributes
grep -Fq 'version: "0.10.1229-story-remix-4324"' apps/studio-api/worker.js
# Do not re-upload a Worker already verified on this target SHA.
state=$(gh api "repos/$GITHUB_REPOSITORY/commits/$GITHUB_SHA/status" --jq '[.statuses[] | select(.context=="production/studio-api-worker")][0].state // "pending"')
test "$state" != success
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
printf '%s' "${OWNER_LOCAL_EVIDENCE#RUNNER3396_LOCAL_EVIDENCE=}" >"$tmp/local.json"
base=https://ops.chicagoshining.com
selected=''
for candidate in "${OPS_TOKEN_A:-}" "${OPS_TOKEN_B:-}" "${OPS_TOKEN_C:-}"; do
  [[ -n "$candidate" ]] || continue
  code=$(curl -sS --max-time 15 -o "$tmp/catalog.json" -w '%{http_code}' -H "Authorization: Bearer $candidate" "$base/api/catalog" || true)
  if [[ "$code" == 200 ]] && jq -e '.ok==true' "$tmp/catalog.json" >/dev/null; then selected="$candidate"; break; fi
done
test -n "$selected"
curl -fsS --max-time 15 -H "Authorization: Bearer $selected" "$base/api/status" | jq -e '.ok==true and has("activeJobId") and .activeJobId==null' >/dev/null
# Fixed read-only script from reviewed checkout; no owner input enters Ops shell.
jq -Rs '{command:.,confirm:true}' .github/scripts/issue3396-remote-source-observation.ps1 >"$tmp/request.json"
code=$(curl -sS --max-time 20 -o "$tmp/start.json" -w '%{http_code}' -X POST "$base/api/shell" -H "Authorization: Bearer $selected" -H 'Content-Type: application/json' --data-binary @"$tmp/request.json")
test "$code" = 202
job=$(jq -er '.job.id' "$tmp/start.json")
for attempt in $(seq 1 60); do
  curl -fsS --max-time 15 -H "Authorization: Bearer $selected" "$base/api/jobs/$job" >"$tmp/job.json"
  state=$(jq -r '.job.status' "$tmp/job.json")
  if [[ "$state" == ok || "$state" == failed ]]; then break; fi
  sleep 3
done
python3 .github/scripts/verify-3396-remote-source.py "$tmp/job.json" "$job" >"$tmp/remote.json"
python3 .github/scripts/verify-3396-owner-local-pair.py "$tmp/local.json" "$tmp/remote.json"
# Preserve the same cap-two precondition and canonical Runner authority.
curl -fsS --max-time 20 -H 'Cache-Control: no-cache' 'https://pipeline.chicagoshining.com/health' | jq -e '.ok==true and .version=="2026-12-10-4324-story-remix" and .studio_concurrent_render_trial==true and .studio_concurrent_render_claim_protocol==1 and .studio_write_source=="supabase" and .studio_phase6_write_source=="supabase" and .studio_runner_output_read_source=="supabase" and .studio_runner_content_read_source=="supabase" and .supabase_pipeline_writes==true and .workload_governor_enabled==true and .recovery_read_only==false and .recovery_producer_only_enabled==false and .airtable_activity.ok==true and .airtable_activity.any_read==false and .airtable_activity.any_write==false' >/dev/null
curl -fsS --max-time 20 -H 'Cache-Control: no-cache' 'https://render.chicagoshining.com/health' | jq -e '.ok==true and .remotionMaxConcurrent==2 and .remotionExecutionCapacity.enabled==true and .remotionExecutionCapacity.configured==2 and .admissionFence.admissionClosed==false' >/dev/null
echo "owner_local_runner_compatibility_verified=$approved target=$GITHUB_SHA"
