# Studio Quality Agent service identity

This is the permanent least-privilege QA submission lane for #4090. It uses GitHub Actions OIDC (short-lived signed tokens), not an operator session or copied administrator token. The Worker checks the immutable repo/owner IDs, exact main workflow, issuer, audience, time, signature and trigger. No new user credentials or Supabase grants are necessary. The protected main workflow uses existing Cloudflare deployment secrets only to provision an ephemeral service-binding transport; that transport has no storage or admin identity and is removed after execution. The main branch review process controls the evidence manifests. Never commit credentials.

## Agent workflow
1. Create one new immutable JSON file in `docs/qa-test-center/agent-requests/` on a branch and submit it through normal PR checks/review.
2. Merge after the QA agent Worker code has been deployed and verified. The main push triggers the workflow. Each request may create a run or append to an existing agent-owned run; use a new request filename for new observations. Same request retry is idempotent (same original workflow run).
3. Inspect the workflow logs: exact run ID, event IDs, canonical readback and gate status. The Studio Admin QA Test Center should display the same run and events. Do not interpret workflow success as a test Pass or human release approval.
4. Re-run a reviewed manifest through the original workflow run if transport fails; never edit prior evidence or use a direct database insert.

Example (no automatic publication):
```json
{"request_id":"qa-agent-first-smoke","execute":["QA-CAT-001","QA-AT-001"]}
```

External observed evidence: `results` array with testId, status (Pass/Fail/Blocked), notes and evidence [{kind,reference}]. For existing agent-owned run include its exact run_id. Results are AutomatedObservation, require independent human review for Pass, and cannot be written to another actor's run. No approvals, waivers, release finalization, repair or publishing endpoint is allowed. Safe executions are limited to the existing three registered assertions. Set Worker binding STUDIO_QA_AGENT_DISABLED=true to revoke service access. No direct SQL write is supported. Build attestation currently uses existing QA handler identifiers; replacing historic constants with verified live deployment identity is a separate release-gating concern.

## Activation acceptance
After approved source merge and protected Worker release, submit a smoke request using the normal main PR lane. Verify canonical run, recorded actor, actual evidence, independent review required and negative authorization tests. Until that happens, access is not live-verified.
