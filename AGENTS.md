# SM Pipeline V2 — Agent execution rules

These rules apply to every change made in this repository, including handoff/resumption chats.

## Non-negotiable canonical persistence rule (owner reaffirmed 2026-12-07)

**Supabase is the sole system of record and transaction authority. Airtable and Make are retired from production.** All new reads, writes, reconciliation, scheduling, lifecycle changes, QA and acceptance evidence must use canonical Supabase data and the protected transaction/authorization paths. Never query the retired archive to establish production truth, introduce direct legacy API calls, dual-write, restore synchronization or use a legacy provider as a fallback. Historical `rec...` IDs, column names and adapter identifiers are compatibility contracts, not an external dependency; prefer explicitly named canonical Supabase interfaces in new code. Preserve existing identity mappings until a reviewed migration replaces them. A missing or uncommitted Supabase operation must fail closed. Treat historical documentation describing Supabase as a mirror as superseded. See #2569 and #4296.

## Non-negotiable Studio Pages release version rule

**Every production Studio UI deploy containing a changed UI runtime asset MUST use a new, strictly higher UI release version than both the current `main` baseline and the actual deployed custom-domain version.** Do not consider a PR, merge, or feature complete if the UI release cannot deploy. This has repeatedly caused preventable deployment failures.

Before merging a change to `apps/studio-web/index.html` or any JavaScript/CSS runtime asset under `apps/studio-web/assets/`:

1. Inspect the current `main` UI version and, when releasing, the deployed `https://studio.chicagoshining.com` UI version using the existing protected GitHub Actions deployment checks. Pick a new **strictly higher** `X.Y.Z` version; do not reuse the previous version even if only one asset changes.
2. In `apps/studio-web/index.html`, update `<span id="uiBuildLabel">UI build X.Y.Z</span>` and the **shared** `?v=X.Y.Z-<release-suffix>` cache key on ALL versioned JavaScript/CSS asset references.
3. In `apps/studio-web/assets/app-item4-1008.js`, update `BUILD_ID` to `item4-X.Y.Z-<release-suffix>`, **exactly matching** the shared cache key.
4. Run `node apps/studio-web/ui-release-contract.mjs` and `node --test apps/studio-web/ui-release-contract.test.mjs apps/studio-web/pages-production-deploy-contract.test.mjs` before merging. The Studio Pages Release Version Regression GitHub PR workflow also checks that changed UI runtime assets have a **higher version than the PR's base branch**, not merely matching versions within the PR.
5. Trigger Studio Pages deployment **through GitHub** by updating `deploy/cloudflare-pages-production.txt` only after the release version is bumped. Inspect the GitHub Actions result and confirm production custom-domain `BUILD_ID`/asset version matches. If deployment fails, fix and redeploy; never report the pilot as user-test-ready on a merge alone.

No same-version exception for changed UI runtime assets. Do not "fix" a version failure by disabling or weakening the production deployment guard. This step is mandatory, not optional hardening, and should be completed in the SAME implementation PR as the UI changes.

## Deployment and pilot completion

Cloudflare Workers and Pages are deployed through GitHub workflows. Do not claim Cloudflare access is unavailable merely because a direct Cloudflare connector is not present. Distinguish code merged, deployed, runtime flags enabled, and user-test-ready; those are separate statuses. A user-test MVP is finished only when the actual user can perform the intended workflow; producing a test render on the user's behalf is not a prerequisite when the user explicitly wants to test the rendering themselves.

Preserve publisher authorization, exact-output pilot scoping, durable media source ownership, and existing scheduling/publication safeguards.

## Autonomous release operations — owner direction 2026-11-24 (#2972)

Routine authorized engineering releases are the agent's responsibility, not the owner's. Use the authenticated GitHub integration to inspect the exact PR head, conflict status and all relevant checks, merge a reviewed in-scope PR with the expected head SHA when the checks pass and GitHub permits it, then inspect the actual production deployment workflow. Do not ask the owner to click Merge, run PowerShell, restart services, supply secrets, or relay logs when an existing protected path can do the work. Never bypass branch protections, reviewer requirements, failed checks, deployment safeguards or publisher authorization. If a genuine access/approval blocker persists, record the exact attempted operation and failure instead of assuming a missing capability.

- Runner, Timing Engine, Remotion and Ops Dashboard releases use their existing GitHub-to-Ops deployment workflows. Cloudflare services use their existing protected release workflows. Verify the actual release identity and runtime evidence, not just workflow success or an unchanged version label.
- For an authorized bounded production recovery, prefer an existing exact allowlisted action or protected workflow over owner-local scripts. Keep credentials within the existing trusted execution environment. If an exact recovery workflow is necessary, require reviewed fixed scope, read-only identity and governor checks, no publishing/approval/schedule side effects, immutable action evidence and no retry after ambiguous or accepted mutation. Run the SAME hermetic preflight on the PR, without Ops secrets or production access; only execute the protected step after merge on main.
- Check other agents' active PRs and production jobs before merging or dispatching. Do not duplicate or supersede their work silently. Keep the main deployment and recovery workflow serialized as appropriate.
- A failed or skipped gate is not a successful release. Investigate test failures without weakening assertions or removing safety checks. A successful merge is not evidence of deployment, and deployment is not evidence of actual user functionality. Require the end-to-end evidence defined by #2972; pending validation must be labeled pending. Preserve deliberate silence and creative-only advisories, human Factory approval, and all workload/publishing safety constraints.

## YouTube Shorts music claim prevention (owner directive 2027-01-01)

Read and apply the **YouTube Shorts music rights and duration** section of [PROJECT_RULES.md](PROJECT_RULES.md) for all profiles, music selection, Production, completed-video Publish Now, QA/Factory and publishing work. The four affected tracks and rightsholders are recorded under [#6177](https://github.com/jtl6713/SM-Pipeline-V2/issues/6177). Known-risk or uncleared audio is excluded from Shorts over 60 seconds; for a rights-cleared shorter edit of a listed recording use an owner-approved whole-video maximum of 59 seconds. A short duration is not music clearance. Use exact soundtrack identity, effective encoded duration, and approved revision; fail closed on unresolved rights/evidence; never silently change a selected video or bypass approval. Automated enforcement/acceptance must be verified separately from this policy.

## Non-negotiable Supabase workload efficiency (owner directive 2026-12-18)

Every human/agent contributor and scheduled job must follow the **Mandatory Supabase workload efficiency and availability** section of [PROJECT_RULES.md](PROJECT_RULES.md) before any database-backed work or release. Read it at task start. Use durable events/receipts first; no routine historical scans, unbounded queries or duplicated polling. For external observer jobs, default to zero reads when unchanged; no more than two indexed, projected reads of at most 25 rows per invocation when new evidence requires them. Keep production throughput under its existing governor and a documented workload-specific budget rather than applying the observer limit to production queues. Stop/back off on database pressure; never widen a failed query. Require plan/index, workload-budget, telemetry and regression evidence for relevant PRs; do not merge nonconforming work. Document any owner-approved exception and expiry. Preserve the canonical authority, genuine safety holds and independent downstream acceptance.

## Non-negotiable Supabase egress efficiency (owner directive 2026-12-18)

Read and enforce the **Mandatory Supabase egress efficiency and cost control** section in [PROJECT_RULES.md](PROJECT_RULES.md) before any database-backed work. Minimize payload bytes as well as query counts, use exact projections and minimal mutation responses, avoid repeated transfers and wide JSON/media payloads, preserve canonical authorization and receipts, and document per-lane call/row/byte budgets and monthly quota impact. Every material PR requires measured or explicitly pending byte-reduction evidence and idle/eligible-case regression coverage. Provider usage is authoritative for billed egress; request count alone is not byte attribution. Do not increase paid capacity or disable spend caps without the owner's explicit approval.

## Owner directive: unattended Pipeline Refresh only (#6242, 2027-01-01)

Apply the Pipeline Refresh rule in PROJECT_RULES.md to every existing or future autonomous pipeline-target replenishment lane (including Studio Next target 400). Never generate Explore/New or Blend/Balanced sourcing for an unattended refill; require enough eligible existing profile photos or stop with a truthful shortfall. No real-profile write-producing tests unless Joseph explicitly requests them. Explicit customer-triggered idea generation and separate Key Dates authority remain unchanged.
