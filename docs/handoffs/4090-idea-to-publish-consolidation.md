# #4090 Idea-to-Publish consolidation — inventory checkpoint 1

Status: initial source inventory and first code increment; NOT a complete architecture inventory, rollout or acceptance. Immediate Geneva #2523 recovery belongs exclusively to #3334/#4089.

## Current state (source trace; confirmed-photo branch)

```mermaid
flowchart TD
 A[Studio Ideas Manage] --> B[Supabase idea_candidates payload]
 B --> C[Selected VO pending intent + minute cron]
 C --> D[Runner shared workload governor]
 D --> E[Worker exact photo catalog + narration writer]
 E --> F[Supabase production_requests draft / notes]
 F --> G[All-or-nothing master attachment / Drive watermark]
 G --> H[Idea acceptance CAS]
 H --> I[R2 Ready Production queue keyed by idea]
 I --> J[Worker cron / Runner / render]
 J --> K[Factory review and explicit approval]
 K --> L[Schedule / provider dispatch and reconciliation]
 Q[Quality Agent / Becky recovery] -.-> I
 Q -.-> K
```

Evidence: selected-voiceover-pending.mjs (canonical payload CAS, minute cron, pending intent UUID and actor); selected-voiceover-intake.mjs (candidateMediaIds, exact set, draft marker and acceptance checks); worker-functions-02.mjs selected-photo automatic route (catalog, script, open-request lookup, createDraftForIdea, all-or-nothing master attach, acceptance CAS, readyProductionEnqueue); worker-functions-03.mjs applyLibraryAssetsToProductionRequest (requireAll discards local appended array on skip; thrown transport error also prevents persistence); worker-functions-04.mjs studioReadyProductionCronResume (R2 scan cursor, enqueue and discovery); worker-functions-01.mjs item4UpdateRequestState (state PATCH without explicit row-version guard at this call site). #4085 establishes a real token-fenced recovery checkpoint, not synthetic jobs. #4089 is separate repair.

| Surface | Current evidence / remaining inventory |
|---|---|
| Selection | idea-candidate-media.mjs candidateMediaIds merges notes and matched IDs; pending intent repeats selected IDs; draft marker repeats IDs; timeline checks membership rather than order, manifest checks timeline order. Audit all writers and explicit order UX before switching authority. |
| Logical ownership | Pending intent UUID, Production Request ID and R2 queue keyed by Idea; need map exact identity, durable acceptance and requeue races before cutover. |
| Source authority | Supabase retirement closeout documents Worker/Runner primary reads/writes. Compatibility names airtableFetch / airtable_record_id do not establish actual Airtable transport. Verify current production flags, exact source code, peripheral retirements #2569 and QA runtime before changes. Historical QA implementation doc predates retirement; do not restore Airtable. Drive remains media authority. |
| Workload | worker-shared-admission.mjs, Runner studio_produce/workload_governor.py, #2670/#3159/#4085. Audit competing claims, cooldown/fairness and bounded age. |
| Formats | dedicated-production-routes.mjs, automatic-ez-intake.mjs, story-first-automatic-handoff.mjs, vibe-dedicated-intake.mjs, az-finished-video.mjs, visual-timeline.mjs and #3094 handoff inventory. Trace each full call path and current deployment; filenames alone are not verified ownership. |
| Render / QA | Runner studio_produce, Remotion and media quality, Worker quality-factory-handoff and cron, exception recovery, Factory batch/correction/approval modules. Trace actual claims, retries, receipts, gates and cleanup #3498. |
| Scheduling / providers | approved-publish-flow.mjs, factory-supabase-approval.mjs, Runner publish_queue.py and stages/publish_*.py; inventory atomic MAE writers and remote receipt reconciliation (#3096/#4056), including TikTok draft handoff. No schedule or provider change in increment 1. |
| QA Test Center | docs/qa-test-center/catalog.v1.json and apps/studio-api/qa-catalog.mjs; inspect current source and generator before extending both. No fabricated QA run. |

## Target state (proposed; no new orchestrator)

```mermaid
flowchart TD
 A[Confirm ordered selection + creative revision] --> B[One canonical logical job]
 B --> C[Validate / prepare source receipts]
 C --> D[Script / narration / output plan]
 D --> E[Render / validate]
 E --> F[Approval Factory]
 F -->|Genuine approval| G[Schedule]
 G --> H[Publish / reconcile receipts]
 B -.-> V[Ideas / Production / Factory / Pipeline projections]
 R[Existing execution and recovery owners] --> B
 E -.-> R
 H -.-> R
```

Contract candidate: use existing Supabase Idea/Production linkage and existing Runner/Worker mechanisms; no second orchestrator, no new physical queue in checkpoint 1. Determine existing canonical unique constraints and transaction RPCs before assigning job storage. Job identity = tenant/profile/Idea + immutable authorized revision, not a timestamp or retry token. Separate selection revision (ordered IDs plus provenance and creative config) from transport lease and checkpoint versions. Source receipts bind revision, source ID and verified source identity/version, prepared derivative identity/hash and processing configuration. Retain successful receipts even when another asset fails; invalidate only dependent receipts when approved selection/config changes. Never infer source rights or brand compliance from a stale derivative. Final manifest derives in confirmed order; any editorial reordering requires an explicit versioned creative decision, not a silent second selection.

Atomic claims: compare expected revision and ownership fence; recheck hold and authorization at each consequential transition; record exact completed receipt before releasing ownership. Persist outbox/dispatch receipt or reconcile existing external state before uncertain retry. Existing R2 work becomes a delivery mechanism/projection, not another lifecycle authority; do not remove it until single-writer cutover and in-flight reconciliation are proven. Approval binds output/version and genuine actor; no internal Idea Approved marker authorizes public publishing. Preserve existing MAE windows, horizon and output-specific schedule rules. Retry transient errors with bounded backoff and safe idempotency; classify permanent defects/auth/rights/creative decisions separately. Hold wins over retry. Recovery roles use same checkpoint ownership. Existing intentional manual and dedicated routes retain their boundaries.

## Prioritized consolidation and retirement plan

1. Preserve already completed narration in existing draft (this PR), then persist per-source preparation receipts in existing canonical ownership before declaring complete manifest. Verify source revalidation, atomic writes and retry readback. No partial manifest may reach Factory as ready.
2. Consolidate ordered selection, eliminate notes/matched-ID union as independent authority after auditing all writers; legacy notes become compatibility projection only. Introduce revision CAS and canonical request/job uniqueness after in-flight collision inventory.
3. Consolidate pending-to-ready handoff; keep existing governor, Runner and R2 delivery until canonical claim/receipt migration passes; remove redundant poller or status writers only after shadow parity and cutover.
4. Integrate exact recovery classification and shared claims for Becky/Quality Agent; replace duplicate recovery handlers by proven shared mechanism. Retire only with no active callers, documented rollback and measured parity.
5. Migrate other formats sequentially, then approval/publish reconciliation and cleanup integrations; don't change genuine approval or schedule policy.

## First implementation increment

The existing route computed a valid timeline, created a draft with only the selection marker, attached all photos, then wrote the timeline. A late failure lost the completed narration and could invoke the writer again. Persist the timeline in initial draft creation alongside the existing marker and script; read back exact timeline/script before media preparation; reuse valid saved timeline on retry. Existing draft records are not backfilled; no production write, route activation or deployment is performed by this PR. No change to watermark policy, selected IDs, Factory approval or publication. The regression tests cover serialization and route ordering, not a real database outage or live render. Full per-asset checkpoint/resume and canonical job migration remain open. This increment must not be described as fixing Geneva or completing the selected-photo path.

## QA and measurement gates

Each format (photo reels, narrated slideshows, carousel, photo set, Story, Script a Short, Vibe Cut/uploaded video, automatic/manual) across Chicago, LA, Miami, NYC: exact ordered sources, partial prep resume, Worker/Runner interruption, DB outage/half-open, full capacity eventual admission, duplicate/concurrent submission, selection edit/revoked permission/hold, voice/timing, invalid master, render retry, verified Factory assets, explicit approval before schedule/publish, provider reconciliation without duplicate post, temp cleanup. Add registered QA cases and evidence-backed executions, not synthetic passes. Nonpublishing canaries stop at Factory; approved live output required for provider acceptance. Establish baseline cohort and compare median/p95 admission and Factory time, successful work reused, manual interventions/job, duplicate writes and recovery times; inventory count of independently owned queues and redundant handlers before and after. All measurements pending.

## Release gates / owners

Architecture lead: source map and schema/claim contract; Worker/Runner: selected-photo checkpoints and safe migrations; Quality Agent/Becky: shared recovery and cleanup; QA: four-profile evidence; release operator: exact-head tests, independent review, protected deployment, runtime identity and real canary outcome. These are roles, not claimed agent assignments. Coordinate #3334/#4089, #3094, #2670/#3159, #3096, #3498, #4056 and #2569. No closure until all formats, actual deployment, verified user outcome, retirement and measured improvement.

## Checkpoint 2 — ordered selected-photo revision (implementation under review)

#4091 merged cd31ea41; protected release #4093 merged 36806e2e; deployment run 47605667743 succeeded (active source, live Supabase bindings, authenticated Studio verification, QA ledger read and evidence artifact). This is deployment evidence, not a live selected-photo Factory receipt.

New selected-photo jobs without existing drafts use the existing persisted pending-intent UUID as the selection revision, not a new queue or new ID generator. The pending CAS verifies the revision. Draft notes carry the same immutable revision marker and the existing ordered selection marker; accepted receipt carries the same revision. Reopening a blocked revision-owned draft can only reuse its exact prior revision/actor/ordered selection; never assign a second owner to that draft. Existing unversioned in-flight drafts retain legacy compatibility, and a missing revision cannot downgrade a revision-marked draft to legacy. New narrations request the exact persisted source order; out-of-order output fails closed with bounded service retries instead of silently reordering/substituting photos. Downstream readiness verifies matching revision, exact scene order and prepared manifest order. Candidate order still comes from the existing notes/matched-ID compatibility read; removal of that union and creative/source fingerprint versioning require a later migration and full writer inventory. No backfill, change to existing Geneva records, publication, or activation flag. Tests cover exact order, missing/foreign/duplicate revision, changed selection, legacy compatibility, and CAS readback; actual new four-profile selected-photo canaries and interrupted preparation remain pending. Individual durable prepared-asset receipts, single logical job ownership through R2 handoff, shared recovery and retirement are still outstanding. Do not treat this increment as completion of canonical authority or retry architecture.


## Checkpoint 3 — resumable per-photo preparation

Checkpoint 2 #4095 merged d27e631; protected #4096 merged 528206b4; deployment 47606900933 succeeded, including active source, live Supabase binding and authenticated runtime. Actual user outcome remains separate.

For revision-bound selected-photo work only, the existing pending intent owns a bounded ordered prefix of prepared master receipts, tied to the same draft and selection UUID. Each completed asset is independently reread from canonical media and its Drive identity, source lineage, MIME, size and description verified before intent CAS. Retry rechecks rights, profile, eligibility, source provenance and authorization before reusing a saved master; no preparation for already verified assets. First policy block stops progression. All receipts must match the complete ordered manifest before the existing final manifest write; partial receipts do not create masters, Ready, an approval or a second queue. Explicit reauthorization of the same owned revision preserves receipts. Existing shared Runner admission and bounded retries remain. No Geneva mutations or migration of old unversioned drafts.

Limitations: source identity uses existing catalog/Drive metadata, not a new immutable byte hash; final Production request write still uses the existing request update helper (not a new transactional request+Idea CAS). There remains a narrow race between final guard and existing request write, and between derivative creation and receipt persistence. Pending intent is removed upon acceptance; complete manifest remains the downstream authority. Per-asset failure reason UI, cross-stage single job identity, more granular retry classification and real restart/canary tests are outstanding. Mocked CAS and route regression tests are not live acceptance. No new scheduler or approval bypass.


## Checkpoint 4 — exact downstream delivery identity

Checkpoint 3 #4098 merged 7766d5a9, 24 exact-head checks and 8 main workflows passed. Combined protected #4099 release aaf95ae5 included #4098; run 47608200807 completed successfully, including active source, binding contract, authenticated session and production status. Live interrupted selected-photo outcome remains unverified.

Canonical accepted selected-photo revision and request ID now accompany the existing R2 Idea-key delivery, never a new key/queue. Existing unbound active deliveries can bind under their real live CAS owner only after canonical acceptance and exact request verification; dormant unbound deliveries may adopt only the exact compatible request/profile without stealing active owners. Bound deliveries reject conflicting revisions/requests and outcomes, preserve identity across retry, and cannot be revived/relabelled by legacy discovery. Canonical FK discovery for revision-bound accepted work requires one exact active request; promoted monitoring checks exact revision/draft markers without treating promotion as new authorization. Before new work the existing selected-photo acceptance, ordered timeline and manifest gates remain mandatory. Other formats retain the existing queue. No Geneva mutation or publication.

Limitations: R2 is still a delivery/lease store, not replacement authority. Existing production jobs, Runner/Remotion execution identity, explicit authorized rework revision migration, recovery classification, transactional manifest write, full per-format migration, QA evidence and legacy retirement remain outstanding. Tests exercise fake R2 CAS and identity guards, not actual end-to-end acceptance.


## Checkpoint 5 — bounded selected-photo service recovery and honest diagnostics

Checkpoint 4 #4101 merged 05c37f63, 25 pre-merge checks and seven main workflows passed. Release #4104 merged 0e2bac6d; protected Worker deploy 47610359466 succeeded, including active source, binding contract, authenticated Studio verification and production deployment status. Live selected-photo Factory outcome is still unverified.

Versioned selected-photo intents now persist bounded retry cooldowns in the same canonical receipt, with due-only discovery rather than allowing a sleeping candidate to occupy the dispatch head. Known temporary dependency HTTP statuses, broker transport failures and lost shared lease get at most six attempts with 1/2/4/8/16-minute delay; unknown failure retains three attempts. Capacity, pause and unconfirmed half-open checkpoint do not consume retries. Revoked authorization, changed selection or genuine request/policy conflict still stop. Exhausted service recovery has an explicit technical reason, not a creative or photo-review instruction. Stale completion compares current retry outcome and authorization timestamp before CAS, preserving prepared checkpoints. Existing legacy unversioned intents retain their prior retry limit and conflict behavior. No new queue, synthetic capacity claim, or approval bypass. Existing Idea UI shows retry time and saved preparation count and distinguishes technical exhaustion; version 0.6.1143-selected-photo-recovery follows current main UI 0.6.1142. Protected Pages deployment must independently verify newness and active cache key. No live data change.

Remaining: actual PostgREST due-query integration and dependency outage/restart canaries, owner-specific technical escalation and recovery beyond the bounded budget, transactional manifest fencing, downstream Runner/Remotion identity, broader format migration, QA Test Center acceptance and legacy retirement. Existing service retries are not yet the complete shared autonomous recovery architecture.
