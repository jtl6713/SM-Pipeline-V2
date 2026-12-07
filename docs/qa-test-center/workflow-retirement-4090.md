# #4090 workflow retirement register — wave 1

Baseline repository commit `a9e06bebab08db63077ea539c066256e1ef6b132`, 2026-12-07. Owner directive: replace parallel orchestrators, not production safety; retire only after replacement proof. No duplicate-photo quality gate.

## State definitions
- **Keep:** reviewed known protected or currently needed workflow.
- **Proposed disabled:** exact redundant historical source-patch Actions replaced by no-op stubs in this PR; only become disabled on main after merge. Historical source remains in Git history. This is not a claim that Make/Python runtime was deactivated.
- **Review:** file inventoried, caller, latest runs, in-flight dependencies and replacement not yet proven. Retain until reviewed.
- **Historical archive:** repository documented an earlier Make migration; current remote state is NOT inferred. Request the existing read-only inventory and independently reconcile exact IDs, active state, schedules, and pending executions.

## Production stages and remote Make scenarios (62 exact IDs)
| Stage | Make scenario ID | Replacement / candidate | Evidence and action |
|---|---:|---|---|
| SMV1 | 5894885 | /stages/smv1 | Historical archive manifest; confirm current state |
| R2 | 5569495 | /stages/r2 | Historical archive manifest; confirm current state |
| R3 | 5557966 | /stages/r3 | Historical archive manifest; confirm current state |
| R4 | 5556716 | /stages/r4 | Historical archive manifest; confirm current state |
| R5 | 5565333 | /stages/r5 | Historical archive manifest; confirm current state |
| RR1 | 5576363 | /stages/rr1 | Historical archive manifest; confirm current state |
| P1 | 5528742 | /stages/p1 | Historical archive manifest; confirm current state |
| M1 | 5569896 | /stages/m1 | Historical archive manifest; confirm current state |
| P2 | 5530955 | /stages/p2 | Historical archive manifest; confirm current state |
| I1 | 5514334 | /stages/i1 | Historical archive manifest; confirm current state |
| I2 | 5516968 | /stages/i2 | Historical archive manifest; confirm current state |
| I3 | 5517182 | /stages/i3 | Historical archive manifest; confirm current state |
| I4 | 5524092 | /stages/i4 | Historical archive manifest; confirm current state |
| A0 | 5602193 | Python internal chain | Historical archive manifest; confirm current state |
| A2 | 5531974 | /stages/a2 | Historical archive manifest; confirm current state |
| A2B | 5568863 | /stages/a2b | Historical archive manifest; confirm current state |
| A3 | 5569035 | /stages/a3 | Historical archive manifest; confirm current state |
| A4 | 5578180 | /stages/a4 | Historical archive manifest; confirm current state |
| A1P | 5715500 | /hooks/a1p/<A1P_WEBHOOK_TOKEN> | Historical archive manifest; confirm current state |
| A1S | 5715530 | /stages/a1s | Historical archive manifest; confirm current state |
| A1M | 5764543 | /stages/a1m | Historical archive manifest; confirm current state |
| AP0 | 5612096 | /stages/ap0 | Historical archive manifest; confirm current state |
| AP1-IG | 5862882 | /stages/ap1_ig | Historical archive manifest; confirm current state |
| AP1-IGS | 5612664 | /stages/ap1_igs | Historical archive manifest; confirm current state |
| AP1-IGS-POLL | 5845193 | /stages/ap1_igs_poll | Historical archive manifest; confirm current state |
| P020-2 | 5893683 | POST /stages/p0202 | Historical archive README; confirm current state |
| IG-PUB-ORCH | 5864632 | POST /stages/publish_igrs | Historical archive README; confirm current state |
| PUB1 | 5576757 | Studio Operations ready-to-schedule queue | Historical archive README; confirm current state |
| PUB2 | 5576753 | Studio Operations ready-to-publish queue | Historical archive README; confirm current state |
| PUB3 | 5580354 | Studio Operations mark-published | Historical archive README; confirm current state |
| FBS1 | 5816409 | POST /stages/fbs1 | Historical archive README; confirm current state |
| FBS2 | 5816495 | POST /stages/fbs2 | Historical archive README; confirm current state |
| FBS3 | 5816502 | POST /stages/fbs3 | Historical archive README; confirm current state |
| FBS4 | 5816520 | POST /stages/fbs4 | Historical archive README; confirm current state |
| YT0 | 5823572 | POST /stages/yt0 | Historical archive README; confirm current state |
| YTP1 | 5830810 | POST /stages/ytp1 | Historical archive README; confirm current state |
| YTS1 | 5830609 | POST /stages/yts1 | Historical archive README; confirm current state |
| YTS2 | 5830616 | POST /stages/yts2 | Historical archive README; confirm current state |
| YTS3 | 5830623 | POST /stages/yts3 | Historical archive README; confirm current state |
| TTD0 | 5806658 | POST /stages/ttd0 | Historical archive README; confirm current state |
| TTD1 | 5806644 | POST /stages/ttd1 | Historical archive README; confirm current state |
| TTD2 | 5806597 | POST /stages/ttd2 | Historical archive README; confirm current state |
| TTD3 | 5806570 | POST /stages/ttd3 | Historical archive README; confirm current state |
| TTD4 | 5806518 | GET/POST /hooks/ttd4 | Historical archive README; confirm current state |
| FB0 | 5813436 | POST /stages/fb0 | Historical archive README; confirm current state |
| FB1 | 5813463 | POST /stages/fb1 | Historical archive README; confirm current state |
| FB2 | 5813487 | POST /stages/fb2 | Historical archive README; confirm current state |
| FB2R | 5813511 | POST /stages/fb2r | Historical archive README; confirm current state |
| FB3 | 5813534 | POST /stages/fb3 | Historical archive README; confirm current state |
| AP0C | 5786899 | /stages/ap0c | Historical archive README/WAVE_ASSET; confirm current state |
| AP1C | 5790745 | Python gallery chain | Historical archive README/WAVE_ASSET; confirm current state |
| AP2C | 5791231 | Python gallery chain | Historical archive README/WAVE_ASSET; confirm current state |
| AP3C | 5791273 | Python gallery chain | Historical archive README/WAVE_ASSET; confirm current state |
| AP3P | 5791336 | Python gallery chain | Historical archive README/WAVE_ASSET; confirm current state |
| AP4C | 5791356 | Python gallery chain | Historical archive README/WAVE_ASSET; confirm current state |
| AP4R | 5791396 | Python gallery chain | Historical archive README/WAVE_ASSET; confirm current state |
| AP5C | 5791424 | Python gallery chain | Historical archive README/WAVE_ASSET; confirm current state |
| TTD-ORCH | 5806668 | publish_tt | Historical archive README/WAVE_ASSET; confirm current state |
| YT-ORCH | 5823581 | publish_yt | Historical archive README/WAVE_ASSET; confirm current state |
| FB-ORCH | 5813561 | publish_fb | Historical archive README/WAVE_ASSET; confirm current state |
| AP-CAR-ORCH | 5791537 | publish_ig | Historical archive README/WAVE_ASSET; confirm current state |
| P3 | 5531703 | Verify current Python stage and caller | Historical guide noted scaffold; no retirement claim |

The archived Make blueprints are not deleted. Existing protected inventory workflow is triggered by the read-only marker in this PR. If unavailable, record blocked; never reactivate a retired Make stage to test it. Confirm current owner, direct and scheduled caller routes, no active work, rollback method and actual replacement evidence before disabling an active scenario.

## First retirement wave (4 redundant GitHub source-rewrite workflows)

These are historical push-marker patchers, not runtime processing lanes. Each original directly commits to main rather than following the current protected release lane. The corresponding R4 marker is already present in the current source. Removing their triggers/credential/write steps prevents old patch replay while preserving R4 Runner functionality, existing runtime guards and all approved deployments. Rollback via a reviewed revert of this PR only; do not restore a legacy Make/Airtable data writer.

| Exact file | Replacement and rationale |
|---|---|
| apply-worker-r4-scheduled-selector-pulse.yml | Legacy direct-to-main patch; current Worker already contains its marker; R4 Python and protected current Worker release replace source rewrite. |
| apply-worker-r4-scheduled-selector-poll-budget.yml | Legacy direct-to-main polling-budget patch for same retired selector proof; current guarded R4 path and protected release replace source rewrite. |
| apply-worker-r4-token-exact-control.yml | Legacy direct-to-main token exact-control patch; current Worker already contains its marker; protected Worker source and R4 Runner own changes. |
| apply-worker-r4-exact-entry-control.yml | Legacy direct-to-main exact-entry patch; current Worker already contains its marker; protected Worker source and R4 Runner own changes. |

## Current GitHub Actions file inventory (949 paths)

Every file below was read from the exact baseline tree; individual content and usage are NOT yet certified unless explicitly marked Keep or Proposed disabled. Do not confuse this inventory with a completed dependency audit. Names alone are not retirement evidence.

| File in .github/workflows/ | Disposition | Evidence / next action |
|---|---|---|
| adler-1503-pinned-crops.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| adler-9664-v2-existing-job-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| adler-9664-v2-existing-job-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| adler-9664-v2-postlaunch-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| adler-v2-dispatch-config-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| airtable-egress-coverage-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| airtable-exact-429-reconciliation-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-item6-ambiguous-retry-guards.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-item6-transaction-addressing.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-studio-0517-compact-home.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-studio-idea-count-entry.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-studio-manual-idea-progress.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-studio-manual-ideas.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-worker-make-blueprint-history-inspector.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-worker-make-execution-inspector-ci82-20260821.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-worker-make-inspector.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-worker-make-scenario-inventory.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-worker-module19-repair-control.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-worker-p1-test-pulse.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-worker-phase6-exact-pulse-isolation.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-worker-r4-direct-input-pulse.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-worker-r4-exact-entry-control.yml | Proposed disabled | Legacy direct-to-main exact-entry patch; current Worker already contains its marker; protected Worker source and R4 Runner own changes. |
| apply-worker-r4-scheduled-selector-poll-budget.yml | Proposed disabled | Legacy direct-to-main polling-budget patch for same retired selector proof; current guarded R4 path and protected release replace source rewrite. |
| apply-worker-r4-scheduled-selector-pulse.yml | Proposed disabled | Legacy direct-to-main patch; current Worker already contains its marker; R4 Python and protected current Worker release replace source rewrite. |
| apply-worker-r4-token-exact-control.yml | Proposed disabled | Legacy direct-to-main token exact-control patch; current Worker already contains its marker; protected Worker source and R4 Runner own changes. |
| apply-worker-start-scenario-probe-output-fix.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| apply-worker-start-scenario-probe.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| archive-final-factory-review-heads-20261105.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| archive-final-reviewed-branches-20261122.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| archive-prune-superseded-20261025.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| archive-retire-superseded-20261105.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| archive-reviewed-branches-20261103.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| archive-stale-unowned-branches-20261122.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| asset-aware-proposal-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| asset-third-party-overlay-screen.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| asset-upload-progress.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| audio-seven-mae-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| audit-la-tiktok-connected-account.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| audit-schedule-reservation-activation-readiness.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| audit-studio-supabase-target-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| backfill-airtable-closeout.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| backlog-asset-prep-3526-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| backlog-asset-prep-b2-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| backlog-asset-prep-b3-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| backlog-expired-ig3220-after-asset-prep-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| backlog-ig-asset-9664-after-b3-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| backlog-publish-wave1-four-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| bethesda-2303-bounded-repair.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| bethesda-2303-narrated-reels-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| bethesda-2303-recovery-fence-diagnostic.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| buckingham-c2324-music-duration.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| capture-cloudflare-baseline.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| capture-make-admin-direct-runner-ci82-20260821.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| capture-make-execution-ci82-20260821.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| check-item7-render-job.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| check-r4-proof-render-terminal.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| check-studio-worker-syntax.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| check-studio-worker-wrangler.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| check-tiktok-pipeline-secret-sources.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| check-tiktok-public-status.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| checkpoint-item6-ledger.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| checkpoint-item7-r2-l6-failure.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-8447-bind-verified-audio-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-8447-clear-stale-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-art-rain-r4-20261116.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-art-rain-tiktok-r4-20261116.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-art-rain-voiceover-20261116.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-production-recovery-2086.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-8447-audio-qa-bind-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-8447-factory-handoff-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-8447-preflight-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-8447-reconcile-existing-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-8447-remotion-scene-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-8447-schedule-lane.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-8447-v2-existing-job-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-8447-v2-reconcile-authorized-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-8447-v2-status-diagnostic.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-8447-v2-status-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-8447-video-playback-verify-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-exact-readiness.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-mvp-activate.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-producer-transport-diagnostic.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-route-preflight.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-runner-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-v2-8447-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-worker-auth-probe-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| chicago-review-worker-claim-403-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| ci82-p2-bounded-pulse-20260821.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cleanup-item7-r2-l11.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cleanup-item7-r3-l13.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cleanup-studio-media-intake.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| close-item6-ledger-20260817.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| close-item7-r4-l15.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| close-item7-rr1-l17.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| close-item7-rr1-l18.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cloudflare-beta-version-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cloudflare-binding-inherit-test.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cloudflare-connection-check.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cloudflare-preview-ping-diagnostic.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cloudflare-production-bindings-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cloudflare-production-safe-rollout.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cloudflare-promote-safety-with-envelope.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cloudflare-safe-update-current-worker.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cloudflare-service-binding-diagnostic.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cloudflare-source-validation.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cloudflare-worker-ping-diagnostic.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cloudflare-worker-routing-diagnostic.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cloudflare-worker-write-diagnostic.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| cloudflare-wrangler-preservation-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| coney-exact-p2-voiceover-20261117.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| configure-ops-dashboard-hostname.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| configure-pipeline-runner-production.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| configure-tasks-hostname.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| configure-youtube-upload-miami-hostname.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| consolidate-stale-branches-20261029.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| conversational-producer-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| creative-render-recovery-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| densify-studio-assets-media.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-cloudflare-pages-production.yml | Keep | Protected Pages release |
| deploy-cloudflare-worker-production.yml | Keep | Protected Worker release |
| deploy-explore-from-website-repo.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-factory-retry-ui-hotfix.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-issue2374-supabase-only-factory-worker.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-item6-studio-controller.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-item7-exact-execution-stop.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-item7-exact-stage-pulse.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-item7-explicit-run-stop-recovery.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-item7-fresh-cleanup-v5.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-item7-r3-canonical-maxrecords-v7.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-item7-r4-exact-entry-drift-v8.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-item7-r5-canonical-maxrecords-v8.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-item7-rr1-canonical-maxrecords-v9.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-item7-selector-recovery-v6.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-item7-subrequest-reserve.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-ops-dashboard-via-ops.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-pipeline-runner-via-ops.yml | Keep | Protected Runner release |
| deploy-r2-upload-worker-production.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-remotion-via-ops.yml | Keep | Protected Remotion release |
| deploy-repair-control-bridge.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-studio-pages-production.yml | Review | Known legacy parallel deployment; preserve pending dependency and rollback review |
| deploy-studio-variant-fill-crop-v2.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-tiktok-auth-chicago-production.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-tiktok-auth-la-production.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-tiktok-auth-miami-production.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-tiktok-auth-nyc-production.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| deploy-timing-engine-via-ops.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diag-item7-l13-lease-action.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-3129-preview.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-bethesda-2303-preview.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-exact-lease-query.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-item6-acquire-data.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-item6-runtime-tail.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-item6-service-binding-depth.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-la-tiktok-delivery.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-michigan-hold-readonly-20261101.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-nyc-assets.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-preprod-ai-route.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-repair-control-bridge.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-repair-lease-airtable-write-scope.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-runner-cloudflare-access.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-studio-pages-custom-domain.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-studio-pages-domain.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-studio-worker-version-activation.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-tiktok-photo-media.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-wabash-production-open.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| diagnose-youtube-uploader-oauth.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| direct-recover-item7-r2-after-l11.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| drifter-six-recovery.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| e2e-make-control.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| e2e-studio-api-control-v2.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| e2e-studio-api-control.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| e2e-studio-native-photo-seed.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| e2e-studio-scenario-seed.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| emergency-stop-r4-selector-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| enable-review-auto-dispatch-v1.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| exact-two-la-resume.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| exception-recovery-foundation-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| exception-recovery-production-readonly-verify.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| exception-recovery-production-verification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| facebook-held-spam-reschedule-20261025.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| factory-batch-acceptance.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| factory-batch-approval-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| factory-batch-http-staging.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| factory-batch-remote-r2.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| factory-claims-production-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| factory-live-batch-progress-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| factory-live-record-ui-staging.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| factory-nyc-timing-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| factory-server-preflight.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| factory-server-root-cause.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| factory-submit-diagnostic.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| factory-submit-individual-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| fb0-10748-mae-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| fb0-disabled-mae-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| five-carousel-future-mae-20261029.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| fix-preprod-ai-method-allowlist.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| gallery-10014-mae-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| gallery-expired-mae-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| gallery-four-mae-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| gallery-seven-mae-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| historical-backlog-atomic-mae-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| home-approval-ui-release.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| home-approved-past-due-live-inventory-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| home-dashboard-v2-live-verification-3289.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| home-pastdue-autonomous-sweep-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| i1-durable-runner-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| i1-durable-storage-provision.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| i1-durable-worker-enable.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| i1-nyc-verified-shortfall-recovery.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| i1-partial-batch-recovery-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| idea-mode-transition-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| ig-stories-home-overdue-three-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| ig-story-1868-2859-exact-owner-getonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| ig-story-2393-safe-recovery-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| ig401-five-mae-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-a3-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-a3-diagnostics.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-admit-only.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-bethesda-eight.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-bethesda-postlease-audio.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-cap-two.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-consumer-readonly-preflight.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-crosshost-runtime-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-enable-governed-i1.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-external-root-windows.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-first-native-publish-5685.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-load-evidence.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-media-stage-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-miami-ig-credentials-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-native-gallery-review-restore.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-producer-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-producers-all.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-qa-indexed-rest-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-readonly-governor-consumer-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-restore-governed-publishing.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-review-idle-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-runner-safety.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-supabase-metrics-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-windows-preflight-parser-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2670-windows-runtime-preflight.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2853-bryant-python-probe.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2853-echo-park-provider-history.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2853-exact-five-story-resume.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2853-probe-readonly-receipt.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2853-story-audio-read-tests.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2853-story-factory-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2853-story-provider-history.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2853-story-r2-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2853-story-storage-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-2853-watchdog-live-readback.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-3159-cap-three.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-3159-history-exact-failure-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-3159-narration-quality-readback.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-3159-paused-render-inventory.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-3159-prelogin-startup-dependencies.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-3159-remaining-story-history.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-3159-remotion-smoke.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| incident-3159-windows-startup-inventory.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| inspect-ap0-exact-entry.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| inspect-ap0-module-index.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| inspect-ap1c-input-pattern.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| inspect-i1-core.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| inspect-idea-generator.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| inspect-item7-r2-blueprint.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| inspect-item7-r2-l9-postflight.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| inspect-item7-r3-baseline.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| inspect-item7-r3-preflight.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| inspect-item7-r4-baseline.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| inspect-make-exact-runner-patterns.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| inspect-r4-exact-seam.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| inspect-r4-full-module-map.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| install-studio-elevenlabs-video-reviewed-price.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| invoke-make-admin-module19-repair-v2.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| invoke-make-admin-module19-repair.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| invoke-r4-exact-entry-repair.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue-2876-closeup-direction-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue-2965-buckingham-remaining.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue-2965-exact-smv1-recovery.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue-2965-smv1-fenced-recovery.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue-2965-smv1-lease-evidence.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2294-creative-contact-sheets.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2294-fb0-canonical-preflight-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2294-ig-canonical-preflight-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2294-nyc-native-photo-geometry.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2294-protected-gallery-cdn-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2371-10855-live-factory-presence-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2371-eight-nyc-gallery-r2-stage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2371-meta-15-originals-getonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2371-nyc8-live-factory-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2371-seven-exact-r2-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2371-seven-original-meta-deep-getonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2371-shared-small-watermark-r2-stage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2374-all-profiles-provider-batch-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2374-exact-provider-ids-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2374-factory-rework-visibility-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2374-fb-gallery-http-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2374-ig-carousels-owner-auth-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2374-ig-gallery-http-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2374-overdue-evidence-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2374-seven-original-ig-preview.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2374-supabase-worker-release-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2374-ten-new-media-original-preview.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2374-youtube-tiktok-owner-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2464-five-ambiguous-ap3c-owner-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2464-original-24-ig-children-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2464-original-media-geometry.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2489-nyc-six-provider-queues-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2490-coney-dumbo-r2-cleanup.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2556-candidate-url-preflight.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2556-ops-recovery-probe.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2556-stage-echo-park-media.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2563-live-factory-census.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2593-ferry-r2-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2593-r2-bridge-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2846-remotion-release-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2846-remotion-retry-cutover.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2846-unattended-remotion-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2853-gantry-11399-source-recovery.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2853-gantry-becky-terminal-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2853-gantry-render-diagnostic.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2853-highline-11405-terminal-retry.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2853-highline-governed-resume.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2853-reserved-story-preflight.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2873-bryant-gallery-byte-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2888-factory-private-video-probe.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2888-private-cache-stage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2888-protected-service-binding-preview.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2888-runner-google-oauth-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2890-chicago-gallery-r2-stage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2915-exact-factory-intent-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2915-held-approval-generation-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2915-la-asset-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2915-live-handoff-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2915-native-variant-stage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2915-story-audio-stage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2915-story-owner-getonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2915-vizcaya-story-audio-candidate.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2959-exact-19-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2959-getty-timing-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2959-live-19-preflight.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2970-encoded-stem-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2970-exact-render-queue-diagnostic.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2970-remaining-preview-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2970-riverwalk-audio-stage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue2970-riverwalk-preview-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3030-asset-preview-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3030-private-photo-safety.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3093-exact-factory-drain.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3093-runner-tunnel-health-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3093-zoo2340-governed-rerender.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3093-zoo2340-preview-harvest.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3093-zoo2340-scene-revision-drain.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10152-slide-candidate.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10204-slide-provenance.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10430-source-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10557-original-yt0.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10648-original-story-metadata.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10648-story-lane-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10676-approved-archive.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10676-companion-candidate.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10676-companion-review-candidate.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10711-approved-slide-archive.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10711-bound-package.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10711-candidate.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10711-provider-cohort.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10748-original-media.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10857-approved-photo-storage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-10857-ordinary-tiktok-observation.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-11194-sibling-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-11195-duration-candidate.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-11195-review-file.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-13-fb-gallery-cdn.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-5947-story-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-7851-duration-candidate.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-7869-duration-candidate.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-9697-approved-archive.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-9697-existing-job-readback.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-9698-story-candidate.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-approved-four-fence-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-archive-owner-getonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-archived-hold-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-audio-seven-music-probe.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-brickell-owner-accepted-archive.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-brickell-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-brickell-reviewed-fence-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-brickell-shared-audio-candidate.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-calle-ocho-approved-revision-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-canary-provider-readback.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-carousel-preflight-batch.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-chicago-five-gallery-original-drive.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-chicago-six-provider-cohort.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-chicago-tiktok-lane-activation.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-cleared-hold-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-dec3-touched-provider-readback.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-echo-park-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-echo-park-short-stem-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-eight-legacy-gallery-lineage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-eight-legacy-gallery-metadata.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-eleven-batch-reservation-readback.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-exact-fence-lane-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-expired-carousel-media-fences.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-ferry-two-story-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-final-chicago-live-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-final-lane-fence-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-five-ig-container-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-five-nyc-gallery-fence-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-five-nyc-gallery-original-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-five-output-exception-preflight.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-five-yt0-media-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-five-yt0-owner-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-four-chicago-story-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-four-duration-batch.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-four-exact-fence-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-four-gallery-manifest-batch.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-four-home-missing-link-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-four-music-source-probes.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-gallery-candidate-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-gallery-family-lane-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-gallery-fence-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-historical-bulk-plan.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-historical-durable-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-historical-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-home-gallery-batch-renewal-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-home13-reservation-renewal-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-la-meta-lane-activations.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-la-recovery-readback.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-la-youtube-only.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-lettered-slide-original-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-mae-joined-read-live.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-media-exceptions.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-media-review-candidates.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-meta-lettered-original-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-meta-original-package-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-native-preparation-fence-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-native-tiktok-scheduled-admission-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-next-ten-short-story-stem-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-nyc-approved-archive.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-nyc-final-approved-archive.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-nyc-three-duration-candidates.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-nyc-two-live-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-ordinary-tiktok-10857-fence-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-owner-approved-archive.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-owner-approved-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-provider-cohort-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-qualification-failure-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-reel-11194-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-released-music-hold-near-term.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-remaining-eleven-audio-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-remaining-gallery-bytes.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-repaired-media-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-restored-tiktok-qualification-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-rolling-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-selective-risk-policy-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-seven-gallery-renewal-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-seven-gallery-storage-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-seven-nyc-gallery-original-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-seven-remaining-fence-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-seven-target-runtime-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-six-audio-postcommit-home.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-six-audio-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-six-chicago-gallery-crop-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-six-native-gallery-cdn.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-six-stale-audio-fence-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-six-stale-audio-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-source-identity-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-staged-gallery-observation.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-story-10648-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-story-and-yt0-fence-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-ten-final-audio-probes.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-ten-gallery-original-drive.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-ten-native-original-media.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-ten-native-provider-cohort.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-three-accepted-archives.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-three-corrected-lane-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-three-creative-correction-candidates.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-three-distinct-native-fence-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-three-distinct-native-original-package.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-three-fb-original-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-three-ig-container-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-three-miami-released-holds-fence-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-three-miami-released-holds-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-three-reviewed-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-three-verified-provider-cohort.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-tiktok-original-package-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-tiktok-restored-package-guard.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-twelve-audio-source-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-twelve-audio-url-identity.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-twelve-gallery-original-drive.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-two-approved-reel-lane-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-two-owner-accepted-reel-archive.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-two-reel-duration-candidate.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-two-story-media-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-video-11223-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-video-6777-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-vizcaya-original-music-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-vizcaya-qualification.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-youtube-103-owner-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-youtube-12-clock-source-fence.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-youtube-3-identity-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-youtube-6-rebook-lineage-fence.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-youtube-lane-activations.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-youtube-tiktok-owner-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3096-youtube-yt0-fence-media.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-10427-facebook-owner-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-8357-instagram-owner-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-chinatown-story-source-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-combined-p0-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-completed-story-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-cron-containment.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-cron-release-regression.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-echo-park-accepted-diagnosis.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-echo-park-reconciliation.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-eight-tiktok-status-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-factory-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-factory-schedule-evidence.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-final-three-gallery-byte-gate.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-four-protected-lane-activations.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-held-media-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-live-maintenance-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-live-outage-readback.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-live-schedule-authority.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-local-qualification-catchup.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-local-watchdog-readback.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-minute-cron-activation.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-nyc-story-source-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-outage-overdue-fence-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-p0-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-predue-evidence.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-predue-photo-repair.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-predue-readiness.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-predue-schedule-authority.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-provider-readback.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-retire-owner-cancelled-queue.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-stage4-cron-activation.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-story-storage-readback.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-story11196-governed-probe.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-story11202-pair-probe.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-story11234-pair-probe.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-story11316-11317-media-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-story11334-governed-probe.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-story11340-11341-media-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-story11346-governed-probe.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-ten-minute-recovery.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-two-additional-miami-lanes.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3159-two-gallery-byte-gate.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3334-geneva-exact-recovery.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3334-geneva-history-recovery.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3334-geneva-narration-recovery.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3334-geneva-original-narration.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3334-ideas-live-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3334-ideas-live-watch.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3334-live-browser.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3373-intake-recovery.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3437-classification-recovery.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3462-a3-receipt-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3462-a3-receipt-commit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3466-11261-approved-final-music.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3466-7830-approved-image.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3466-chicago-la-photo-package-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3466-creative-source-attribution.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3466-direct-due-draft-recovery.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3466-five-future-music-holds.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3466-grand-central-private-preview-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3466-la-draft-worker-regression.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3466-metromover-approved-promotion.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3466-metromover-private-corrected-render.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3466-next-24h-reservation-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3466-private-cache-and-historical-fence.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3466-remaining-reservation-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3466-tiktok-owner-readback.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3466-two-creative-media-revisions.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-cutover-readiness.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-drive-approved-trash.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-drive-cohort-trash.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-drive-inventory.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-housekeeping-config-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-housekeeping-config-readback.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-local-artifact-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-onedrive-inventory.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-private-frame-bootstrap.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-private-frame-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-private-frame-supervisor.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-r2-inventory.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-r2-large-quarantine-stage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-r2-quarantine-stage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-r2-worker-inventory.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-r2-writer-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-reference-fence-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-remotion-admission.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-remotion-cutover.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-remotion-http-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-remotion-private-temp-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-renderer-final-drain.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-runner-process-identity.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-runner-stop-readback.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-seven-day-storage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-stage-housekeeping-credentials.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3498-studio-r2-inventory.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3743-four-galleries-stage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3743-nyc-two-media-stage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3743-tiktok-cover.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue3743-two-nyc-factory-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-11011-facebook-finish-only.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-11011-facebook-session-proof.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-ap1c-422-body-diag.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-ap1c-422-curl-diag.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-ap1c-422-curl2-diag.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-ap1c-desk-not-ilike-pulse-1152.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-ap1c-pgrst201-pulse-after-embed.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-apc-1076-8128-continue-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-apc-1076-ap3p-bridge-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-apc-1076-parent-publish-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-apc-children-ready-8128-10206.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-apc-continue-live-runner-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-apc-restage-continue-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-five-tip-arm-poll-1128.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-five-tip-arm-poll-1129.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-five-tip-arm-poll-1131.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-five-tip-arm-poll-1132.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-five-tip-diag-rearm.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-heal-10007-fb0-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-ig-6889-expired-reset-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-ig-reel-resume-5378-2485-6889-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-la-arm-poll-after-1126.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-la-gate-diag.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-la-immediate-publish-retry.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-la-publish-poll.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-nyc-ap1c-continue-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-nyc-carousel-slide-seed-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-nyc-children-ready-ap3c-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-nyc-parent-ap4c-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-past-due-fleet-arm-poll-1130.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-pastdue-12-arm-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-pastdue-chicago-two-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-pastdue-cont12-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-pastdue-miami-6967-graph-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-pastdue-remain-heal-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-pastdue-remain-three-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4038-pastdue-six-harden-heal-975a.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4056-live-saved-finish-heartbeat.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4208-exact-reservation-readback.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| issue4208-finished-video-cron-evidence.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| item1-abandoned-lease-acceptance.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| item7-inspect-render-stages.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| item7-readonly-make-scenario-inventory.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| kick-az-navy-pier.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| la-factory-batch-duplicate-audit-20261030.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| la-factory-batch-supersede-20261030.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| legacy-yt0-mae-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| list-make-scenarios-compact.yml | Keep | Read-only live Make inventory |
| live-home-count-verification-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| live-scoped-schedule-reservation-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| live-synthetic-schedule-reservation-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| log-ci-parts.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| log.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| mae-profile-wave-trial-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| main-only-branch-closeout-20261117.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| main-pr-safety-gate.yml | Keep | Branch safety |
| match-nyc-jazz-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| meta-fb-recovery-canary-20261119.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| meta-final-brand-canaries-20261119.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| meta-four-reel-recovery-20261119.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| meta-ig-recovery-canary-20261119.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| native-gallery-companions-2873.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| native-prep-mae-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| non-vibe-native-gallery-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| nyc-final-two-r2-v3-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| nyc-final-two-r2-v4-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| nyc-handoff-r2-binding-audit-20261121.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| nyc-handoff-r2-receipts-audit-20261121.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| one-branch-consolidation-20261022.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| one-carousel-8221-future-mae-20261029.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| one-shot-airtable-egress-table-kind-tail.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| one-shot-audit-la-factory-20261030.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| one-shot-cleanup-duplicate-la-factory-20261030.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| one-shot-factory-flood-failure-reconcile-20261114.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| one-shot-la-museum-mile-2212-resume.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| one-shot-la-tt10733-asset-check-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| one-shot-la-tt10733-fixed-slide-upload-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| one-shot-la-tt10733-ops-media-upload-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| one-shot-la-ttd1-10733-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| outage-mae-body-cas-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| overdue-ig-recovery-after-fb-wave-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| overdue-photo-sets-nyc-miami-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| overdue-wave2-eight-fb-reels-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p0-2340-factory-atomic-schedule-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p0-ready-production-r2-diagnostic.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-approved-publish-flow-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-eight-stories-create.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-eight-stories-poll.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-facebook-video-reels-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-fb-9777-original-photos.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-la-nyc-ig-reels-public-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-la-youtube-inventory-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-meta-page-token-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-miami-ig-reels-public-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-miami-past-due-ig-reels-public-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-miami-youtube-inventory-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-nyc-10065-ap4c-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-nyc-10065-parent-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-nyc-10065-parent-get.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-nyc-9855-ap4c-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-nyc-9855-parent-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-nyc-9890-ap4c-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-nyc-9890-parent-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-nyc-9890-parent-get.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-nyc-carousel-batch-get.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-nyc-carousel-child-get.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-nyc-carousel-public-preflight.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-nyc-three-fresh-stories.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-nyc2627-story-getonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-nyc4785-public-post-getonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-nyc4785-tiktok-status.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-six-new-stories-owned-media-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-story-3522-fresh-approved-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-ten-approved-stories.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-three-stories-create.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-three-stories-poll.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-youtube-jobstore-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| p1-2340-youtube-owned-inventory-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| patch-az-navy-pier-title.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| patch-i1-manual-generator.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| patch-item6-clean-deploy-dir.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| patch-item6-cleanup-evidence.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| patch-item6-replace-controller.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| patch-repair-service-url.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| patch-studio-durable-test-run-identity.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| patch-studio-smv1-exact-test-pulse-v2.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| patch-studio-smv1-exact-test-pulse.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| patch-studio-smv1-test-identity.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| patch-studio-test-run-propagation.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| pipeline-photo-preview.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| post-insights-public-health.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| probe-make-start-scenario-schema.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-ap0-revision-restage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-item13-facebook-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-item15-tiktok-overlay.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-item17-studio-title-edit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-item18-upload-preview.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-item20-diagnostics.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-item6-output167-cleanup-v2.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-item6-output167-cleanup-v3.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-item6-output167-cleanup.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-module19-bounded-live-run-v2.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-module19-bounded-live-run-v3.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-module19-bounded-live-run-v4.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-module19-bounded-live-run.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-module19-stable-bridge.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-r4-exact-input.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-r4-scheduled-selector.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prove-smv1-testmode-isolation.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prune-audited-branches-20261020.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prune-superseded-branches-20261022.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prune-verified-ancestor-branches-20261022.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| prune-verified-merged-branches-907.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| publication-recovery-bounded-deploy.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| publication-recovery-readonly-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| pulse-calle-ocho-classify.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| pulse-p2-ci82-20260821.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| pulse-speakeasy-classify.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| pulse-studio-library-intake.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| put-studio-api-elevenlabs-secret.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| put-studio-api-elevenlabs-video-secret.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| qa-delete-7894-r2-derivatives.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| qa-factory-7932-7934-reconcile.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| qa-five-output-recovery-audit.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| qa-story-terminal-retry-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| qa-test-center-contract.yml | Keep | QA contract CI |
| qa1050-ig1076-cover-final.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| quality-native-media-rebuild-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-ap0-filter-raw.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-ap0-latest-execution-detail.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-ap0-live-topology.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-ap0-recent-executions.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-ap0-recent-logs.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-ap0-revision-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-apcar-r3-contracts.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-apcar-worker-entrances.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-c3b-flow-shape.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-fb-public-live.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-fb-public-through-worker.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-i3-i4-live-contracts.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-item2-stage-contracts.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-item5-controller-context.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-item5-p1-controller-functions.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-item5-p1-live-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-item5-p1-write-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-item5-stage-contracts.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-item6-publisher-stage-contracts.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-item6-stage-route-structure.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-item7-r2-l9-execution-path.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-live-make-filter-operators.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-live-top5-make-blueprints.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-make-blueprint-update-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-make-blueprint-update-patterns.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-make-map-expression-patterns.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-p4-p5-write-contracts.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-p4-webhook-schema.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-phase6-pulse-function.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-publisher-active-states.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-publishing-orchestrator-contracts.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-publishing-orchestrator-selectors.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-r2-r3-p4-test-handoff.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-r4-module-runtime-shape.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-r4-post-selector-filter.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-r4-recent-execution-logs.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-r5-entry-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-r5-live-topology-direct.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-r5-live-topology.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-studio-r5-control-path.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-testmode-final-gap-contracts.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| read-tiktok-worker-contracts.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| real-remotion-audio-regression.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| reconcile-studio-media-assets.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| recover-item7-r2-after-l11.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| recover-la-deck-r4-exact-20261117.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| recover-la-miami-stalled-reels-20261117.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| recover-video-compressor-once-20261030.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| recover-youtube-output151.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| regression-functional.yml | Keep | Functional CI |
| regression-suite.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| remotion-bounded-retry-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| rendering-review-phase0-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| rendering-review-phase1-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| rendering-review-producer-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| rendering-review-publish-guards-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-ap0-revision-safe-restage.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-ap1c-historical-hook-binding.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-apcar-orch-production-guards.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-c3-pub3-testmode-sideeffect-gates.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-c3b-premutation-test-identity.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-control-command-v2.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-control-command-v3.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-control-command.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-force-exact-voiceover-authority.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-i4-exact-promotion-target.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-i4-test-run-propagation.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-item2-carousel-finalize-test-isolation-v2.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-item2-carousel-finalize-test-isolation-v3.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-item2-carousel-finalize-test-isolation.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-item2-exact-handoff-test-isolation.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-item5-carousel-test-identity.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-item6-acquire-sweep-scope.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-item6-exact-lease-followup.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-item7-r2-module9-review-html.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-item7-r4-exact-entry.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-item8-smv1-fill-crop-v2.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-item9-native-covers.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-lease-watchdog-v2.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-lease-watchdog.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-make-admin-module19.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-miami-tiktok-pipeline-secret.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-p4-p5-test-mode-identity.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-production-photo-wait-visibility.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-production-selector-test-exclusion-v2.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-production-selector-test-exclusion.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-safety-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-smv1-production-test-exclusion.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-ttd-orch-production-guards.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| repair-unlimited-slide-count.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| restore-r4-scheduled-ready-selector.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| retire-pr-1024-951-branches-20261022.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| review-graphic-fit-provenance-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| review-original-narration-reuse-ci.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| reviewed-repair-mae-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| run-autonomous-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| run-item7-r4-l15.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| run-item7-r5-l16.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| run-item7-rr1-l17.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| runner-release-receipt-regression.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| selected-photo-acceptance-cas-4090.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| selected-photo-finalization-artifact-proof-4090.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| selected-photo-finalization-terminal-proof-4090.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| selected-photo-job-cas-4090.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| selected-photo-manifest-cas-4090.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| selected-photo-r4-launch-cas-4090.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| selected-photo-r5-artifact-reservation-cas-4090.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| selected-photo-r5-outcome-cas-4090.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| selected-photo-render-admission-4090.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| selected-photo-render-finalization-cas-4090.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| selected-photo-shared-render-cas-4090.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| selected-photo-terminal-journal-4090.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| shadow-profile-summary-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| shadow-profile-summary-hourly-evidence.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| stable-repair-control-command.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| stable-repair-lease-sweep.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| stage1-native-gallery-readiness.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| stage3-cf-settings-patch-sandbox.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| stage3-la-atomic-move-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| stage3-la-mae-reservation-preflight.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| story-first-studio-regression.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| story-r4-cron-tail-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| story-r4-live-cron-schedule-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| story-r4-p0-priority-once.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| story-r4-slot-readonly-1542.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| studio-ame-compression-regression.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| studio-pages-release-version-regression.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| studio-qa-agent.yml | Keep | QA evidence write lane; acceptance pending |
| studio-replace-covers-1857-1858-20261030.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| supabase-migration-gate-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| supabase-only-crud-regression.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| switch-tunnel-origin.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| terminal-yt0-mae-contract.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| test-miami-idea-create.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| test-nyc-idea-create.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| test-video-compressor.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| update-21-ledger-20260816-ap0.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| update-item7-ledger-after-r3.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| update-item7-ledger-completion.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| update-item7-r2-ledger.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| update-ledger-durable-test-mode.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| update-ledger-item1-complete.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| update-ledger-item3-complete.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| update-ledger-item3-prepared.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| update-ledger-item5-final-seams.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| update-ledger-items2-5-closure.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| update-ledger-p4-p5-youtube-delta.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| validate-complete-profiles-overview.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| validate-music-beat-fix.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| validate-studio-worker-split.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-approved-past-due-existing-ids.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-elevenlabs-video-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-factory-8447-worker-preview.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-factory-producer-live-ui.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-golden-hour-storyboard-handoff.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-item7-r4-exact-entry.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-live-chicago-watermark-local-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-manual-idea-live-deploy.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-openai-preference.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-overview-force-refresh.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-review-auto-dispatch-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-scheduled-overview-queue.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-studio-elevenlabs-video-canary-preflight.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-studio-idea-count-entry.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-studio-worker-runner-egress-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| verify-supabase-production-readonly.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| vibe-cut-p1-regression.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| vibe-upload-reliability.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| video-compressor-exact-test.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| visual-voiceover-canary-discovery.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| visual-voiceover-production-canary.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| weekly-issue-closure-review.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| wynwood-pair-future-mae-20261029.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| youtube-10544-repair.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| youtube-first-frame.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| yt0-10581-native-package-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| yt0-failed-six-dry-run-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| yt0-five-native-package-only-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |
| ytp1-10581-single-upload-start-20261120.yml | Review | Inspect triggers, callers, replacement, in-flight work and rollback before any change |

## Runtime retirement sequence

1. Complete original C2468/C2482/C2470 destinations and record actual artifacts. #4290 repairs the idle half-open governor; preserve pending jobs and original authorization.
2. Compare active Make inventory with table above and current Worker/Runner backend config. Flag any unexpectedly active legacy scenario; inspect actual pending executions before proposing a stop.
3. For materially distinct modes (automatic selected photos, carousel/photo set, Script a Short, Vibe, finished upload, manual), prefer actual existing evidence; validate only gaps. Do not create new test posts or restart in-flight jobs simply to generate evidence.
4. One production owner per stage; no new legacy admission after proven replacement. Keep existing publisher, schedule, approval, governor, housekeeping and recovery safeguards. Drain or migrate in-flight jobs, then measure and remove dead handlers only when independent evidence supports it.

No publication, content changes or direct database row writes authorized by this retirement wave.

## Wave 2 — decommissioned Make integration (2026-12-07)

Issue #2569 explicitly confirms owner-decommissioned Make, and measured core six-hour zero-Airtable traffic run 45016708137. Current Worker phase6MakeApiConfig throws HTTP 410 (Make retired); current Runner config strips retired Make webhook URLs. The wave 1 attempted inventory run 47824379454 returned 401 from the retired bridge. That does not indicate active Make production or require repairing Make; do not restart or reauthenticate the retired bridge. Historical provider-side account state remains separately unverified for #2569 credential retirement. Do not revoke credentials or claim provider-wide inactive proof here.

These five repository-only entrypoints are obsolete; four directly rewrite main with old Make inspector code, and one invokes the decommissioned inventory bridge. Disable as no-op stubs; no live Make invocation, no runtime/publishing/approval change, no active jobs killed. Preserve historical evidence and blueprints.

- `.github/workflows/list-make-scenarios-compact.yml`
- `.github/workflows/apply-worker-make-blueprint-history-inspector.yml`
- `.github/workflows/apply-worker-make-execution-inspector-ci82-20260821.yml`
- `.github/workflows/apply-worker-make-inspector.yml`
- `.github/workflows/apply-worker-make-scenario-inventory.yml`

Retirement register inventory is exact at its recorded baseline, not a claim of all 949 reviewed. Current stage replacements must still prove the production handoff before retiring Python runtime queues. Protected current Worker, Runner and Pages releases remain active.
