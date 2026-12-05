# #3096 Historical Backlog Recovery Policy

Owner authorization: https://github.com/jtl6713/SM-Pipeline-V2/issues/3096#issuecomment-7264651050 (2026-11-29).
This supersedes the five-output exception limit, not the publisher safety controls. It applies to historical approved overdue outputs in all four profiles. The owner accepts residual historical duplicate risk after bounded reconciliation; a missing receipt is not evidence that publication did not occur.

## Work queues and execution contract

1. Freeze a complete Supabase census; verify exact Home/QA IDs, excluding explicit retired outputs. Re-read the canonical state before every decision. Batch discovery and technical verification in groups of 25–50, with account-level provider inventory reused across outputs.
2. Preserve confirmed publications, owner holds, explicit automation/retry disables, active/ambiguous provider operations, unresolved saved remote identities and quarantined reservation lanes. A historical attempt counter alone is not a publication receipt or an active operation.
3. Preserve original human approval, caption, selected media and complete historical attempt bag. Technical verification must use the original approved revision. Check native gallery ownership, ordered final slide associations and actual image bytes; video decode, aspect, duration, required audio and known quality defects. Do not demand historical narration regeneration solely because new-production provenance is missing (#3088 owner scope change); do not claim missing provenance is proof of correct voice or clear independent quality holds. No guessed approval, proof, source association, provider ID or status.
4. Treat stale/incomplete provider history with no known success or active operation as a residual business risk, not proof of nonpublication. Do not repeat expensive inconclusive history scans per output. In-flight or unresolved positive matches go to reconciliation, not a new submission.
5. Separate discovery from mutation. Only a reviewed existing atomic MAE transaction owner may schedule, with exact current output and lane state, original media revision and history, authoritative occupancy, provider limits, one durable recovery operation per output, bounded execution, no immediate publish. Persist explicit policy provenance and reservation/commit evidence. No direct timestamp edits, counter resets, generic owner-hold release, or new unguarded provider calls. Preserve existing global tick, profile/output leases, fencing and rollback behavior. Never replay after ambiguous commits.
6. A read-only plan is not permission to schedule. Count a recovery exit only after independent canonical and reservation readback, and verify actual delivery separately. Backlog counts must not be reduced by relabeling, hiding, deletion, or manufacturing published_at.
7. Becky/Quality Agent own bounded cohort routing, stuck-stage diagnosis, evidence refresh and preventive alerting. New production retains strict voice and media provenance, idempotent provider receipts, stage fencing, atomic MAE and due-slot monitoring. Measure missed slots and recurrence over three normal MAE cycles; don't use historical exception policy for ordinary new publications.

## Initial frozen inventory

Protected production census run 46320104084: 235 exact overdue IDs, 233 missing remote identity/preflight lane, 2 in-flight lane; Home and Quality Agent exact parity. The inventory file pins these identities for read-only work planning; it is not a permanent allowlist or admission ledger. A subsequent census may add or remove IDs. No fixed output count authorizes a mutation.

The planner in this change is intentionally read-only. Full execution requires the existing scheduler/publisher integration and independently verified live transactions. No runtime flag or publication guard is changed by this policy document.
