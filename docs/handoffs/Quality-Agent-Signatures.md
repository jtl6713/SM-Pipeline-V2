# Quality Agent Signature Catalog

## QA-FB-REEL-FINISH-SESSION-4056 — Existing upload after title rejection

- Incident #11011, NYC, Dec 5: Meta 100/1363143 at FBS3 finish, blank title and long caption fallback; rescue skip overwrote FBS3_FINISH. Exact saved-video GET proved upload complete, processing/publishing not_started despite permalink. Protected run 47575988645 confirmed one finish on original video, all phases complete, no duplicate, canonical Published and zero unresolved failures. Do not replay the exact incident workflow against other records.
- Detect pre-due blank/oversize title and bound outgoing title to a conservative 80 UTF-8 bytes, not a documented Meta maximum; never truncate approved description to repair title. Preserve FBS3/FBS4 stage, diagnostic, retry authorization and cooldown on rescue skip. A permalink with a structured incomplete provider phase is not publication proof.
- On saved session, verify exact destination, video identity and remote phase; reconcile already-published only with positive proof. A completed upload is not a new upload requirement. Only the governed, durable, bounded finish-only path may resume a verified not-started session after checking approval, hold, schedule, retry/cooldown, lock and owner. Unavailable or ambiguous evidence, rate limits or conflicting identity remain actionable exceptions; do not create a replacement or bypass an explicit hold.
- Implementation tracking: #4874 (owner-closed parent; #4056 historical workflow/signature only, closed as duplicate). Title/receipt/poll safeguards first; generic durable claim, saved-session finish-only admission, cron observability and protected deployment remain separate acceptance gates. Do not count a merged PR as live recovery proof.

### Owner-directed independent acceptance handoff — December 31, 2026

Joseph paused the standalone hourly ChatGPT Autonomous Recovery Watch and assigned its remaining verification responsibility to the existing independent Quality Agent routine. At the existing Quality Agent cadence, incorporate the checks below into its normal health/recovery evidence review; do not create a new scheduler or transfer mutation/publisher ownership. The existing native production recovery owners, admission fences, renderer, publisher and schedules remain unchanged.

- Reuse the actual durable scheduled-source R2 receipt and existing read-only workflow 443422370 evidence (#5890/#5893/#5894). Validate freshness using the source `checked_at` (not GitHub invocation time); deduplicate identical receipt identities and source clocks. Natural schedule and protected deployment fallback have passed validation. Last independently verified source was 2026-12-31 14:26:54.708Z ([run 52981906956](https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/52981906956/job/164042968997)). The same-source timestamp is not a second heartbeat; missed observation is not a source outage. The six-hour threshold is an observation threshold, not a production-health SLA.
- Use existing logs/receipts first; no Supabase read or log query for heartbeat. If source evidence exceeds six hours and no current in-flight observer or successful fallback exists, check workflow 443422370 history and, only if authorized and no prior attempt in that missed window, dispatch the existing read-only observer on main at most once per window; never invoke a production publisher/source cron, change capacity/schedule or rerun blindly. If dispatch access is unavailable, record the specific visibility blocker and reuse next eligible natural/deployment evidence.
- Remaining acceptance: consistent natural scheduled observer delivery; real naturally admitted autonomous saved-session finish; independently verified fenced ownership handoff under #4874. For a new genuine receipt `QA_FBS3_Saved_Finish_v1`, verify exact output/profile, claim ID and original provider video identity, approved revision/destination, actual completed provider publishing phases, canonical Published timestamp/URL, and no new upload/session. Distinguish already-published reconciliation from genuine finish recovery; manual #11011 is not autonomous proof. Preserve and escalate stale claims and `needs_review_no_replay`, never release holds, submit a test publication or infer zero from missing evidence.
- Record new material findings and the eventual verified acceptance in #4874, keeping its owner-closed state. Deduplicate by source/claim/output ID; do not repeat alerts on unchanged state. Cite the actual provider and canonical evidence, distinguish unique outputs from attempts, and retain outstanding gates until independently verified. Owner handoff receipt: [#4874 comment](https://github.com/jtl6713/SM-Pipeline-V2/issues/4874#issuecomment-8258709050).
- Reuse existing receipt feeds; in the absence of a new signal or known unresolved claim, perform zero Supabase reads. For fresh decision-critical output evidence only, use exact IDs or verified indexed incremental predicates and minimal columns, at most two reads of 25 rows and 512 KiB combined per observer-equivalent invocation; stop on query pressure, unverified index or denied access. No historical census or unbounded JSON scans, no log queries by default, no extra polling. Log scope, count, rows, bytes and latency when used. Preserve all canonical authorization and producer protections. This transfer establishes operational responsibility; it does not by itself prove runtime consumption or live autonomous recovery.


## QA-HISTORICAL-COMMITTED-DUE-DISPATCH-3096 — Valid historical MAE booking missed despite retained prior count

**Production verified December 3, 2026:** #3829 and protected #3830 (merge 81e3e5db660d933613f6e397751c264222b0da50, deployment 47211086792) restored the existing staged admission for independently qualified non-TikTok historical video. Canonical readback at 22:21:12Z verified nine Published rows #6298, #6544, #6896, #7674, #7735, #6530, #6296, #6932, #6931 with new publication timestamps and provider IDs, four public Reel URLs and five ephemeral Stories. This is not an independent provider GET audit. Three other #6695/#6886/#7720 were booked into future MAE slots, not published. See #3096 comment 7394103425.

- Detect before due: committed Studio_3096_Historical_MAE_Receipt with matching original proof, scheduled_post_date and studio_scheduled_at; preserved prior dispatch count is expected, not itself an active operation. Monitor exact upcoming records and after the slot, measure actual publication receipt or precise deferral.
- Run the existing bounded staged non-TikTok video route with exact canonical qualification, original approved revision, exact ledger reservation, destination owner checks, output lease and immutable first-send/tick fences. Same-Chicago-day catchup is bounded; no new schedule or counter reset. Never admit a pending/changed receipt, active/ambiguous operation, independent hold, saved remote identity or cooldown. Do not bypass ordinary TikTok handoff or native gallery guards.
- Distinguish a new historical qualification, committed future booking, provider dispatch, canonical Published with provider ID, and independently verified provider publication. Do not close an exception solely because its date changed.
- If prior count admission is blocked again on an exact otherwise eligible committed row, report the precise gate and source commit, repair the shared route through protected CI/deployment, and prove real same-slot publication. Do not hide missed slots in Home.
- Regression: historical-backlog-mae.test.mjs exercises the real staged dispatcher with valid committed proof, exact reservation, changed media, disabled late catchup and cross-tick replay refusal. Quality Agent and Becky should use this signature in recurring scans; automated catalog consumption and live independent provider receipt verification remain separate acceptance gates.

## QA-NATIVE-GALLERY-MISSING-APPROVED-MANIFEST-3096 — Approved native gallery has no canonical render/selection manifest

**Verified recovery (Dec 2, 2026):** #9332, #9930, #9939, #9940, NYC; protected original-media proof run 46899669686 verified all 16 approved linked images. PR #3769 (23/23 CI) and release #3770 deployed via 46902430163, active Worker bundle verified. At 08:31:46 Chicago time all four had 4 restored manifest entries, matching future typed schedule clocks and committed MAE receipts (generations 104, 93, 94, 105). No new creative approval or provider POST was performed. See #3096 comment 7348752922. Not yet public publication.

### Detect before due; repair in batches

- Detect approved Instagram Carousel / Facebook Photo Set with contiguous Final Approved linked slides, but absent selected_assets/render_clip_list or missing original source linkage. Inspect near-term approved inventory before schedule expires. Group by defect, owner/profile and platform; keep one active writer/lease per output. Distinguish incomplete counts, stale crop holds, missing configured Facebook mode and prior provider attempts as separate signatures, not automatic equivalents.
- Verify original approval and exact slide count, order, final approved URL and SHA-256, full image decode and required aspect ratio; resolve unique active Available owned canonical media asset and exact Drive ID under the same profile. Require verified immutable source lineage and current revision. Preserve original approved creative and order. Missing identity, conflicting source, missing slide or changed creative needs source recovery or genuine Factory review, not guessed replacement. Do not approve a new package on owner's behalf.
- Use the protected native package validator and existing Quality/Factory repair adapter. Atomic CAS must preserve original approval and unrelated metadata, archive prior state and require exact slide identities. Check live first-send fence, lock, provider receipts and current reservation ledger before any MAE transaction. Prior ambiguous provider attempts need account-scoped GET reconciliation; no blind provider POST. Do not override independent holds or disable states. The deployed gallery-four recovery is an exact historical allowlist, not generic permission to mutate another cohort.
- For Facebook, require configured approved native collage mode in canonical read; #3769 fixed omitted fb_image_publish_mode projection. #10993 original promoted eight-photo plan and authenticated Factory approval supported an exact mode-only correction (#3771); preserve resolved mode for normal FB0, never guess or convert to a Reel, and reconcile old reservation before rebooking.
- Where exact evidence permits, use normal atomic MAE scheduling with current capacity, lane and output locks, retry inhibition until durable commit, and canonical readback. Count recovery only after validated package + genuine committed receipt + matching future typed clocks, or independently verified publication. Track actual exits, arrivals and outstanding exceptions; no cosmetic status changes. Monitor newly scheduled delivery and pre-due readiness, not merely successful PRs.

**Implementation status:** Four exact-output recovery path deployed and production-verified. Generalized pre-due signature/detector and autonomous repair adapter for future qualifying galleries still require implementation and live regression acceptance; documentation alone does not establish automatic execution. Existing guardrails remain mandatory.


This file is the machine-readable/text companion to `docs/handoffs/Quality-Agent.docx`. Quality Agent checks should consult this catalog when scanning failed, retry-pending, or soon-to-publish outputs.

## QA-PRODUCTION-STALLED-PENDING-CROPS-v1 — Originals saved; platform crops never attempted (#2873)

**Exact evidence:** Pilsen Mural Stroll, Chicago, production request `recWBnwtDCy49LTxv`, Nov 24, 2026. All 19 originals have both Drive and Media Asset IDs; master and plan Ready; variants Preparing; 10 of 38 crops Ready, 28 Pending, zero attempts on pending rows since Nov 22 12:48 UTC. No linked platform outputs yet. A newly generated manifest timestamp does not establish crop progress.

### Detection and recovery

1. Read the exact canonical Supabase parent, active plan revision, original manifest and unique linked SMV1 transfers. A complete save is not an incomplete upload. Match when all originals are confirmed, the plan is Ready, required crop count exceeds ready count, all missing crops are still Pending with zero attempts, and their latest genuine transfer update is at least 30 minutes old (initial conservative threshold, configurable after operational validation). Do not confuse test, cancelled, in-flight, stale Processing or attempted Error rows with this exact signature.
2. Distinguish dispatcher/selector failure, governor capacity or circuit denial, runner transport/auth and actual crop failure. Read the current runner workload and transfer leases; do not infer cause from a stale count or from HTTP 200 alone. No direct SQL updates, queue resets, duplicate transfer creation, reupload, or circuit override.
3. If exact ownership, current plan, source authority and no active/ambiguous claim are proven and admission permits, invoke the existing authenticated `/stages/smv1/drain` path with the exact production request ID, one photo worker and bounded follow-up; use the processor's normal durable claims. The stage may drain multiple existing crops; it is not the one governed producer probe that can clear the half-open circuit. Do not retry ambiguous requests; re-read actual receipts and transfer states first. Never trigger a global drain to heal this single request.
4. Verify all required ratios and actual Drive/media receipts, rebuild/reconcile the canonical variant manifest through the existing Studio path, and confirm crop readiness. Preserve the selected source assets and order. For a Draft, stop at the normal Production authorization boundary unless the owner authorized this exact submission; for an already authorized production, continue through the ordinary governed producer and verify the actual Factory preview/selectability. Stop at human Factory approval. No provider publish, schedule, approval or independent hold release.
5. Surface truthful stages: originals saved N/N, crops ready M/T, pending/failed counts and real last progress timestamp, exact reason and actionable in-page retry/Quality Agent repair. Use bounded periodic detection and idempotent repair; retain distinct immutable evidence of unsuccessful admission and verified success. Do not count attempted dispatch as progress.

Implementation status: pure detector and regression fixtures in `services/pipeline-runner/quality_agent/signatures.py`. Live detector wiring, automatic recovery adapter, UI recheck/dead-end remediation and production acceptance still require implementation/verification. Related #2853, #2670, #2874.

## QA-CREATIVE-IMAGE-ADVISORY-v1 — Potential incorrect images, warning only

**Owner policy Nov 24, 2026:** Subjective or suspected creative image issues (location, season, relevance, repetition, visual quality, composition) must NEVER by themselves block Production, Factory visibility, selection or ordinary human approval. This policy supersedes older creative-only hold recommendations in the catalog. Do not silently substitute, remove, regenerate or reorder an owner's images just to eliminate a warning.

- Create a revision-scoped, nonblocking advisory with a yellow warning icon at the Factory content header, title **Potential incorrect images identified**, and concrete evidence in each affected output's details (e.g., exact slide/asset name, expected subject and observed mismatch, confidence if known).
- Provide **Return to Production for refinement** through the existing exact content revision workflow, with the warning notes available to the producer. Keep ordinary Approve/selection available if technical readiness and other legitimate guards permit. The human may accept as-is; the advisory does not imply approval and must not set a publishing or review hold.
- Separate missing or unreadable required media, invalid ownership, rights/copyright restrictions and existing independent safety/provider holds from aesthetic/creative concerns. Do not misrepresent an unrendered package as reviewable, release existing holds without verified authority, or automatically publish. An earlier creative-only hold requires exact reason/owner reconciliation and normal human approval, not a blanket release.
- Acceptance: a flagged but technically ready output is selectable in Needs Eyes individually and in batch, displays header and exact output notes, can be accepted normally or returned to Production, and preserves unrelated safety gates. Pilsen example: several selected images are labeled Wicker Park Murals and one shows a skyline; these are advisory evidence, not a reason to prevent crop completion or Factory delivery.

Implementation status: pure warning contract and regression fixture only in this PR. Factory projection/persistence, warning header/detail UI, return action wiring, and migration of legacy creative-only holds remain to be implemented and tested.

## QA-TT-DUPLICATE-SLIDES — TikTok duplicate carousel slide links

**First observed:** Platform Output 997, Content 226, October 5, 2026.

### Signature

Recognize this signature when all of the following are true:

- Platform is **TikTok** and the publish route is a native photo / photo-carousel draft.
- `Image_Count = N` for an approved nonzero count.
- The linked **Carousel Slides** table contains exactly **2 × N** rows where `Asset_9x16_Public_Status = Ready` and `Asset_9x16_Public_URL` is nonblank.
- The already stamped `Render_Clip_List_JSON` contains exactly **N** ordered public image URLs.
- Typical failed state, when it reaches TTD0 before being healed:
  - `Publish_Status = Failed`
  - `TikTok_Draft_Status = Retry Pending`
  - `Publish_Error_Stage = TTD0_ASSETS`
  - error text matches: `TTD0 aggregated <2N> ready 9:16 slide(s); expected <N>.`

The Quality Agent should also run this check **proactively before TTD0 fails**. A failure record is not required if the 2× count plus authoritative N-image stamped manifest is already present.

### Root cause pattern

A prior/replayed carousel preparation pass can create a second Carousel Slide record for each logical TikTok slide while both sets remain linked to the same Platform Output. TTD0 then counts both sets and sees twice the approved image count even though the Platform Output itself still has the correct N-image stamped package.

### Safe automatic repair

1. Treat the ordered `Render_Clip_List_JSON` as authoritative only when it contains exactly **N** valid public image URLs.
2. Rebuild `TikTok_Draft_Assets_JSON` from those N URLs in stamped order.
3. Keep `Image_Count = N` and the draft type as Photo Carousel (or Single Photo for N=1).
4. Clear `Publish_Error_Stage` and `Publish_Error_Message`; clear publish locks/retry time.
5. Set `Publish_Status = Ready to Publish` and `TikTok_Draft_Status = Ready for Delivery`.
6. Resume the normal TTD1 draft-initialization path.
7. **Do not delete physical media assets.** If duplicate Carousel Slide rows are cleaned up, detach only the provably duplicate links after a canonical 1..N set has been established.

### Do not auto-repair / escalate instead

Escalate when any of these are true:

- the stamped manifest is missing, has a different count, or contains non-public/blank URLs;
- a TikTok draft publish ID or public post ID already exists and a second initialization could duplicate a post;
- the ready-slide count is not the exact 2× signature and the underlying mismatch is ambiguous;
- slide ordering cannot be proven;
- the output is already Published or manually completed.

### Runtime implementation

- Detector: `services/pipeline-runner/quality_agent/signatures.py`
- Publishing recovery: `services/pipeline-runner/ttd/ttd0.py`
- Signature ID: `QA-TT-DUPLICATE-SLIDES`

TTD0 also has a conservative stamped-manifest fallback for other slide-table count mismatches when the authoritative manifest exactly matches the approved image count. The explicit Quality Agent signature above remains the exact 2× duplicate-link pattern.


## QA-ENGAGEMENT-* — Social Engagement Automation failures

**First observed:** Engagement module Stage A/B, October 8, 2026.

### Signatures

Recognize these `kind` values from Engagement Action `classification.kind` / Worker ledger:

| Kind | Meaning | Recovery |
|---|---|---|
| `engagement_duplicate` | Idempotency key already published/queued | Do not retry; open Engagement history |
| `engagement_repeated_comment` | Near-identical comment text | Edit or skip |
| `engagement_unsupported` | Official API cannot perform the action | Open Post only; never mark automated success |
| `engagement_permission` | OAuth/permission expired | Re-authorize profile; suspend platform until fixed |
| `engagement_quota` | Provider quota / rate limit | Back off until reset; do not raise Studio limits to bypass spam rules |
| `engagement_failed_comment` | Provider hard failure | Inspect error; never blind-retry |
| `engagement_wrong_profile` | Profile isolation mismatch | Switch to the correct brand profile |
| `engagement_irrelevant_ai` | Suggestion failed safety/relevance | Skip or regenerate |
| `engagement_post_deleted` | Target post 404 / deleted | Mark target Expired |
| `engagement_ambiguous` | Unclear whether comment exists | Verify via provider before any retry |

### Rules

- Never blind-retry failed external engagement actions.
- Ambiguous comment publishes must check existing comments first (YouTube uploader idempotency path).
- Unsupported platforms must remain Open Post / manual.

### Runtime implementation

- Classifier helpers: `apps/studio-api/engagement.mjs` → `classifyEngagementFailure`
- Catalog: `apps/studio-api/quality-checks.mjs`
- Signature family: `QA-ENGAGEMENT-*`


## QA-IG-AP1C-MISSING-CHILD — Instagram carousel child creation partially committed

**Observed:** Instagram Platform Output 3420 on 2026-10-16 (five linked slides, four child IDs, AP1C retry count 83).

### Detection

- Platform = Instagram; output type = Carousel; native-photo render route.
- Ordered, linked Carousel Slides count matches approved `Image_Count = N`, and all N public 4:5/IG source asset URLs are Ready.
- `IG_Carousel_Error_Stage = AP1C Child Creation` and `IG_Carousel_Error_Message` matches `AP1C child-ID verification mismatch. Created/retained: M; expected: N.` where `0 < M < N`.
- At least one ordered slide has a blank `IG_Child_Container_ID` while other slides have IDs. For output 3420: slide 1 has no child ID; slides 2–5 have IDs marked IN_PROGRESS.
- A high repeated `IG_Carousel_Retry_Count` (83 on 3420) demonstrates that simply rerunning the same parent stage without slide-level diagnosis is ineffective.

### Root-cause class

**Partial AP1C child creation or partial persistence**: some Instagram child containers were created and retained but at least one was not, preventing the parent from reaching its required N children. The missing slide's Meta API response/transport logs are required to distinguish child-creation failure from persistence failure; do not claim an exact upstream Meta error from the count alone.

### Required Quality Agent repair

1. **Never re-publish when `Platform_Post_ID`, `IG_Carousel_Published_Media_ID` or a verified public permalink exists.** Reconcile status only. Outputs 2352 and 2605 were already Published, and 1702 was Rendered on the 2026-10-16 audit.
2. Obtain a per-slide ledger sorted by `Slide Number` with public asset readiness, `IG_Child_Container_ID`, child status and error/response JSON. Verify exactly N unique numbered linked slides and prevent duplicate logical links.
3. For each nonblank child container ID, query Meta for that specific ID; retain only valid, attributable IDs for the current output and revision. Treat IN_PROGRESS as an asynchronous poll state, not proof of a failure.
4. For blank child IDs only, attempt creation **once under an output+revision+slide idempotency lease**, after confirming no previously created child is recoverable from saved response/attempt log. Record the returned child ID durably on its original slide before verifying aggregate completeness. Never recreate all N children for a single missing ID.
5. Recount N unique valid child IDs, poll each to FINISHED or an explicit terminal error, and only then advance AP2C/AP3C through the existing dispatch guard. Never fabricate child IDs or mark a missing child Ready.
6. If a missing child cannot be safely attributed or created, record its precise slide number and provider response, cap the automatic retry count, use bounded exponential backoff, and raise actionable Needs Eyes. Do not spin 83 retries.
7. On verified Published state, clear historical failed-facing attention indicators by reconciling canonical publication state; never trigger a new publish from a stale failure badge.

### Acceptance checks

- Output 3420 has exactly five distinct Meta child IDs, one for each ordered slide, all verified before any parent publish attempt. State advances beyond AP1C without a repeat 4-of-5 mismatch.
- No duplicate Instagram media is created and published outputs remain terminal.
- Quality Agent reports the missing slide number and actionable recovery step, not only a generic `render_failed` retry.
- Distinguish native-photo carousel children from Remotion MP4 rendering: `Render_Status = Native Photo Route` is expected, **not** a render failure.

**Existing check mapping:** `apps/studio-api/quality-checks.mjs` check `ig_carousel_child_verification_race` / `verify_children_then_advance`. This document refines that signature; runtime implementation and real Meta verification must be confirmed separately.


## QA-SCHEDULE-* — Atomic scheduling reservation authority

**Introduced:** October 17, 2026.

These signatures apply only when the atomic reservation authority feature is enabled. The reservation lane is Content Profile ID + Platform; output type remains a sequencing dimension but does not create an independent wall-clock lock.

### Signatures

| Signature | Detection | Safe response |
|---|---|---|
| `QA-SCHEDULE-LOCK-HUNG` | Owner lease expired or lane entered Recovery Required/quarantine | Fence the prior owner. If no external write was possible, resume safely. If Airtable may have been written, reconcile authoritative state before releasing. A stale heartbeat with a still-valid lease is contention/slow progress, not a hung lock. |
| `QA-SCHEDULE-LOCK-CONTENTION` | A request waits 30 seconds or more on the lane | Record contention and inspect owner progress. Never bypass the lock. |
| `QA-SCHEDULE-RESERVATION-DRIFT` | Durable committed reservation and authoritative Platform Output schedule differ | For unpublished outputs, adopt the authoritative schedule under the same lane lock without moving the post. Published drift requires operator review. |
| `QA-SCHEDULE-COLLISION` | Two committed outputs on one profile/platform violate the platform separation policy | Urgent Needs Eyes. Do not silently move approved schedules. The documented Story companion main +10 exception is not considered a collision with its own main. |
| `QA-SCHEDULE-QUEUE-STALLED` | Oldest waiter exceeds two minutes or quarantine prevents queue progress | Reconcile/recover the blocking lane, then allow normal retries to resume. |

### Recovery contract

A `Verifying` reservation means an Airtable schedule write may be in flight. Lease expiry must quarantine the lane; elapsed time alone never clears it.

Recovery reads the current fencing generation, active reservation, and authoritative Platform Output schedule. The previous owner is fenced before reconciliation. If Airtable matches the selected reservation, preserve it as committed. If Airtable still matches the previous schedule (or remains blank for a first reservation), automatic abandonment requires the configured ambiguity settle period and two stable authoritative observations. Any third state is ambiguous and remains Needs Eyes.

Durable Object alarms perform immediate lease-expiry fencing. The Worker Quality Agent scans the sanitized R2 lane index on its normal cadence for reconciliation, contention, queue, collision, and drift findings.

### Runtime implementation

- Authority: `apps/studio-api/schedule-reservation-authority.mjs`
- Quality classifiers: `apps/studio-api/schedule-reservation-quality.mjs`
- Runtime sweep: Studio API Worker scheduled handler (only after the feature is enabled)
- Durable lane index: `studio/state/schedule-reservation-lanes/v1/`
- Latest Quality Agent report: `studio/state/schedule-reservation-quality/v1/latest.json`


## October 21, 2026: AP1C/AP3C carousel and Factory approval failures (outputs 7932, 7934, 7894, 6934, 7856, 7043)

This incident was investigated against the production Airtable Platform Outputs,
Carousel Slides, and Production Request Outputs tables. Failure diagnosis is
**per-stage**; an approved parent Output can have an unresolved downstream
Instagram task. The Production Request Output may separately remain Draft even
when its routed Platform Output is approved; never rewrite those statuses as a
shortcut. Airtable remains the write source of truth.

### QA-FACTORY-APPROVAL-SOURCE-NOT-FOUND — 7932 and 7934

Both were reported as failing **inside Factory approval**, before Instagram
publishing. Neither numeric Output_ID resolves in production Airtable. An
independent **complete scan of 7,361 Platform Outputs** documented in
[issue #1027](https://github.com/jtl6713/SM-Pipeline-V2/issues/1027)
found the entire neighboring cohort **7931–7936** missing, and a complete
1,372-Content-Item scan found their likely parent **Content 1446** missing.
That strongly suggests a deleted/superseded cohort left behind stale R2
Factory approval items, but does **not** establish whether deletion was
intentional or reveal each Factory item's exact exception text.

Before assigning a precise deletion/retry root cause, read the exact Factory R2
`studio/state/factory-approvals/v2/jobs/{profile_id}/{request_id}.json`
ledger, and for a global submit inspect its corresponding `groups` parent.
Match the stored `item.output_id`, `item.id`, `item.status`, `item.error`,
`item.total_attempts` and timestamped `timeline` to a fresh Airtable
record lookup by **record ID**, not display number alone.

- If the item ledger says approved and the authoritative record is confirmed
  approved, reconcile the ledger only; never resubmit approval.
- If the item failed transiently and the authoritative record remains
  unapproved, retry **only that item**, under the existing profile/approval
  lease and bounded backoff. First recheck whether scheduling or output changes
  partially committed.
- If the output record is absent, its identity is ambiguous, or the approval
  may have written schedule/dispatch state before an exception, **quarantine
  the item and escalate Needs Eyes** with the exact ledger error. Do not
  recreate the content or approve a guessed substitute.
- The Quality Agent must scan Factory batch failures independently from
  Platform Output Failed flags; otherwise precommit failures will disappear.

This signature is an **evidence-pending** classification for 7932/7934 until
the R2 ledger is inspected; it is not a claim that both have the same root cause.

### QA-IG-AP1C-DUPLICATE-SLIDE-SETS — 7856 and 7043

The Instagram AP1C child-creation stage reported
`AP1C slide-set mismatch: final view 8, public-ready 8, expected 4`.
Both Airtable parents have exactly eight linked slide rows (two separate
slide-number groups 1..4), four approved images in the ordered
`Render_Clip_List_JSON`/`Selected_Assets_JSON`, and **no created Instagram
child IDs**. Retry counts were **31** (7856) and **42** (7043).

The two sets have different saved source URL/order combinations: a doubled
count does **not** by itself prove that four rows are interchangeable.
A follow-up read of both outputs established a stronger pattern: for each
logical order, the two slide records share the same approved Google Drive file
ID, **but their saved IG public URLs are shifted**. The authoritative four
approved previews are numbered `0.jpg, 1.jpg, 2.jpg, 3.jpg`; for **order 2**,
neither duplicate row points to `1.jpg` (one points to `2.jpg`, the other
to `3.jpg`). Thus, merely unlinking four rows would still publish a
misaddressed image. Resolve source URL identity and verify the actual public
object before considering the records interchangeable.
Safe remediation:

1. Acquire an exact output + approved media revision lease and ensure the
   output is unpublished, not currently producing, and not held.
2. Read **all** linked slide records, final public URLs, source/asset identities,
   slide numbers, revision stamps, and the authoritative ordered stamped media
   manifest. Verify exactly four unique intended logical media assets.
3. Only if there is an unambiguous 1:1 match for each approved manifest entry,
   detach demonstrably noncanonical *links*, preserving every physical image
   and revision; verify the remaining order and readiness after rereading
   authoritative records. Never arbitrarily select the first four rows.
4. Resume AP1C once under the idempotency fence, ensure four distinct saved
   child IDs and advance through AP2C. If source selection is ambiguous,
   escalate with the conflicting slide IDs and URLs without any mutation.

The pipeline's AP1C failure handler now fences exact doubled mismatch rows
in `IG_Carousel_Status=Retry Pending`, `Publish_Retry_Eligible=false`,
rather than endlessly returning them to Assets Ready. This is an automatic
**containment** action, not an unconditional auto-detach; the latter remains
unsafe without strict manifest matching and an atomic repair lease.

### QA-IG-AP3C-AMBIGUOUS-PARENT — 7894

AP1C/AP2C have finished: four distinct child containers and four children
ready. AP3C parent creation returns **HTTP 500**, Meta OAuthException
`code=2, is_transient=true`; the saved error has a Graph trace ID but no
acknowledged parent container ID. `IG_Carousel_Retry_Count=62`.

An HTTP 500 on a state-creating call is **ambiguous**, not proof that Meta
created nothing. The automated safe action is to quarantine additional AP3C
creates, preserve the complete saved Graph response, and investigate whether
a parent was actually committed. Only a verified existing parent may be
reused; otherwise require a confirmed negative provider outcome before one
bounded re-create. Retain children, media, and schedule. Do not call
`media_publish` as part of the recovery probe. AP3C now quarantines ambiguous
HTTP5xx/unknown outcomes and caps nonambiguous retries.

### QA-IG-EXPIRED-CHILD-STATE-DRIFT — 6934

Airtable parent still reports `IG_Carousel_Status=Children Processing`,
`IG_Carousel_Children_Ready_Count=0`, but all four linked child rows retain
unique provider IDs marked `FINISHED`. The saved parent response contains
Meta OAuthException `error_subcode=2207020`, `Expired Media`:
`The media you are trying to access has expired. Please try to upload again.`
The parent retry count was 2.

The *historical* FINISHED row status cannot override a newer provider error.
AP2C already polls every saved child ID and, **if Meta confirms** all four
FINISHED and current, recomputes the ready count and moves to Children Ready.
If any ID expired, do not promote the stale count: recreate only expired
child containers from the four approved public images with a revision lease,
verify all N, then attempt parent creation **once**. Never regenerate or
reorder source assets merely to clear a stale counter.

### QA-IG-RETRY-STORM — cross-cutting guard

Stop deterministic or ambiguous stage retries after detection, and cap
otherwise transient retries at five across the carousel attempt counter
until a repaired revision is explicitly rearmed. Keep the actual last error,
Stage, Retry Count, Graph trace/response, next eligibility and linked output ID
visible. A retry limit must not be reset by merely clicking the Factory
"Retry Failed" control; only a verified source repair/new content revision
can reset a fenced Instagram publishing stage.

### Autonomous review / recovery lifecycle

- Scan paginated Platform Output failures **and** downstream Instagram stage
  errors without relying only on `Output_Status=Failed`; for child-drift also
  inspect `IG_Carousel_Status=Children Processing` with a saved parent
  response. Scan Factory R2 failed items as a separate surface.
- Report the specific stable signature in the Quality Agent checks catalog
  with the exact output, stage, evidence, action, and whether it was
  automatically contained, repaired, or escalated.
- Always guard by Airtable's authoritative current approval, publish evidence
  (Platform_Post_ID, post URL, Published_At, IG media IDs), active lock,
  cooldown, approved media revision, and original schedule.
- The only unconditional automatic action for ambiguous Meta writes or
  conflicting media sets is **quarantine + actionable escalation**.
  Performing potentially duplicate creates, deleting media, guessing an
  ordering, or forcing a publish is forbidden.
- Reuse the existing AP2C child polling/reconciliation for provably
  verified, safe state drift. Repair only exact, uniquely attributable
  assets or children and verify postconditions before resuming publishing.

**Code:** `services/pipeline-runner/apc/ap1c.py`,
`services/pipeline-runner/apc/ap2c.py`,
`services/pipeline-runner/apc/ap3c.py`,
`apps/studio-api/failed-output-monitor.mjs`,
`apps/studio-api/worker-functions-04.mjs`, and
`apps/studio-api/quality-checks.mjs`.


## QA-FB0-DOUBLE-SLIDE-SETS — Facebook photo output mislabeled Manual Action (2026-10-21)

**Known affected outputs:** Miami #6982 (`recEgbTPeXyX2r2ai`, four expected/eight ready), Chicago #7040 (`receQBUf5jqZtpy99`, four/eight), New York #7060 (`rectIfOlgbmCETdD8`, one/two). All were FB0 stage `FB0_ASSETS`, `FB_Publish_Status=Manual Fallback Required`, `Manual_Fallback_Required=true`; unlike a TikTok draft, **the user cannot complete these manually**. For Chicago and NYC the `Publish_Error_Message` can be blank, so Quality Agent census must explicitly include `Manual_Fallback_Required`.

**Signature:** Every ordered Facebook `Carousel Slides` row is duplicated, yielding exactly `2 × Image_Count` eligible 4:5 assets. Each duplicate pair shares one original Google Drive file ID and `Asset_Family_Key`, but some rows' `Asset_4x5_Public_URL` resolve to a **different ordered image**. FB0 counts all rows, exhausts its three retries, and incorrectly escalates to manual action. Do not just clear the manual flag or choose arbitrary rows.

**Native autonomous recovery:** At FB0, only if there are exactly two rows per manifest order and every row belongs solely to the same Platform Output, has the original approved Drive ID, expected asset-family record, Ready public asset and Shared_Asset_Approved=true: select one row per order using the canonical public URL `https://media.chicagoshining.com/studio/previews/lettered/{output_record_id}/{order-1}.jpg`. Repair any mismapped public URL on that kept row; mark only redundant slide row(s) `Deleted From Carousel=true` and remove their `Platform Output` link, preserving original source Drive/media assets and their other platform variants. **Re-read** after changing links: proceed only when exactly N canonical approved slides remain. Otherwise, quarantine and raise Needs Eyes with per-order details. This signature can be automatically classified as `healer_eligible` by Desk/Factory; it is **not** a user-facing Manual Action.

**For pre-existing held outputs:** Quality Agent may rearm only after an approved, not-published, unlocked and exact-manifest preflight; set `FB_Publish_Status=Ready for Assets`, `Manual_Fallback_Required=false`, restore bounded stage retry state, clear FB0 error fields, and leave approved content and publishing schedule intact. Native FB0 will perform the same guarded reconciliation before any Graph publishing. **Never** rearm after an existing Facebook Post ID / Published_At / active lock. Continue to honor scheduled and rate-limit windows, and do not replay already published output.


## QA-FB-STORY-368-RETRY-PENDING — Facebook Story approved but anti-spam held (2026-10-21)

**Known example:** Chicago Facebook Story output **4112**, "City Or County?"
(`recA52Uk9eLyFOEdi`). Airtable preserves `Review_Status=Approved`,
`Output_Status=Approved for Publishing`, `Publish_Status=Ready to Schedule`,
`Publish_Error_Stage=FACEBOOK_STORY_RATE_LIMIT_368`,
`Publish_Next_Retry_At=2026-10-23T21:47:40.627Z`, and
`Scheduled_Post_Date=2026-10-24T23:40:00.000Z`. The authoritative
`Studio_Publish_Dispatch_Note` contains Facebook's "We limit how often you can
post" refusal. No `Platform_Post_ID`, `Published_At`, or public post URL
is recorded. The Story has an approved public CDN MP4.

**Root cause:** The Facebook Graph Story send path parks a rate-limited Story
without necessarily changing `Publish_Status` to Failed. The older automated
`studioHealFacebookRateLimitRearm` detects only Reel error stages
`FBS3_RATE_LIMIT` and `FB_GRAPH_RATE_LIMIT` with Failed publish state, so a
Ready to Schedule Story never gets rearmed. The quality failed-output census
also ignored approved/non-Failed Story error stages.

**Autonomous detection:** Scan `FACEBOOK_STORY_RATE_LIMIT_368` explicitly
alongside the existing failed census and classify it separately from Reel/FBS3
rate limiting, regardless of whether Publish_Status is Failed or Ready to
Schedule. Treat it as a reversible cooldown hold, not an editorial rejection or
a missing-media/render failure.

**Guarded recovery:** Retain the original approved content, immutable
`Scheduled_Post_Date`, and all attempt history. Never send during cooldown.
After the saved retry time, allow the existing Worker continuation to rearm a
Story **only if** final approval, public CDN media, recorded schedule, no
Do_Not_Publish, no test identity, no publication evidence, no active lock, and
both publish/dispatch counters below their original safety threshold. Clear
only the expired retry/error flags and restore the Ready to Schedule/Ready to
Publish state. The normal due-time dispatcher, not the QA healer, initiates
the eventual Facebook send at the *original schedule*.

**Separate exhausted-attempt state:** Los Angeles Story outputs **2036, 4064,
1133, 2116, 4058, 4004, 1151, 4022, 4034** share the same error stage,
a saved retry time and **8 dispatch attempts** without a verified Facebook
post ID. These are **not permanently irrecoverable** but are *not safe for blind
automatic reposting*. Before any new attempt, reconcile Facebook's publication
state and confirm provider restrictions are lifted. The QA card must say
`remote_verification_required` rather than suggesting a generic retry or a
fresh Approve click. Preserve all counters, refrain from forced reposting,
and escalate Needs Eyes when remote verification is inconclusive. In
particular, a Story disappearing from Facebook after 24 hours is **not**
reliable proof that an earlier create failed. Do not reset an eight-attempt
limit to bypass platform rate controls.

**Related but distinct:** Facebook Reel output 2457 has
`FBS3_RATE_LIMIT` and one attempt, and uses the established Reel rearm.
Instagram AP1C child/parent failures 1023/8221/1076 are unrelated to 368
and must never be handled by this signature.

**Tests:** `apps/studio-api/failed-output-monitor.test.mjs`,
`apps/studio-api/facebook-story-rate-limit-quality.test.mjs`.

## QA-AUTOVERIFY-1050 — autonomous verification recovery and accounting

Extends QA-FB-STORY-368-RETRY-PENDING from merged PR #1045. The Quality Agent
no longer labels exhausted Story-368 retries as "Needs you" simply because
the original attempt counter reached 8. They stay in **pending verification**
with a read-only retry window; no Graph create or historical counter reset is
authorized without trustworthy publication evidence.

**Outcomes:** `publication_evidence` means existing remote identifier,
URL or published timestamp is present; reconcile published status without
posting again. `cooldown_waiting` means no send before the saved retry time.
`pending_verification` means attempt cap blocks a repeat and recorded
evidence is inconclusive. `human_action_required` applies only to an
explicit Meta security checkpoint; display the concrete checkpoint action.
`safety_blocked` honors explicit publication holds. `guarded_rearm`
continues to invoke the original #1045 Worker gate with approval, media, lock,
schedule and attempt ceilings.

**Evidence limitation:** A missing Facebook Story ID or Graph 368 response is
not proof that none of several previous creates succeeded. Until a trustworthy
remote lookup and reconciliation receipts cover the attempts, exhausted Story
holds cannot be safely rearmed; do not tell operations that they were recovered.
This version autonomously reconciles records that ALREADY contain a platform
publication ID/URL/timestamp, and rearms low-attempt cooldowns through the
original publisher. It does not bypass Meta spam protection or auto-reset the
eight-dispatch cases.

**Metrics:** Factory Quality API `output_failures.verification_recovery`, and
Desk Quality API `verification_recovery`, expose unique-output counts for
`recovered_automatically`, `human_action_required`,
`pending_verification`, `cooldown_waiting`, and `safety_blocked`,
with profile breakouts and timestamps. Recoveries are counted from successful
Worker actions tagged `QA-AUTOVERIFY-RECOVERED:<UTC timestamp>` in the
Airtable Studio Publish Dispatch Note, within a rolling seven-day period.
These are observed recoveries only; overwritten historical notes may
undercount. A missing recovery-audit scan reports `partial`, not a false
zero. The failed census remains paginated across every profile.

**Deployment:** Cloudflare Worker version
`0.10.673-autonomous-verification-recovery`, release tested with
`autonomous-verification-recovery.test.mjs`. Airtable remains write
authoritative. No Supabase Phase 6 changes. To roll back, deploy previous
Worker; existing historical attempt counters are never reset.

## QA-FB-STORY-REMOTE-IDENTITY — read-only Meta publication reconciliation (Issue #1050)

**Verifier:** `GET /{page-id}/stories?fields=post_id,media_id,status,url,creation_time`,
using the Page token and current profile's Facebook destination configuration.
Bounded pagination uses the returned `paging.cursors.after` but never follows
an arbitrary `paging.next` URL. No user-access token appears in the query string
or logs. Only an **exact saved numeric `Platform_Media_ID`** matching a Graph
`media_id` with published/archived status and a valid numeric `post_id` is
positive proof. Use Meta's `url` field only if on facebook.com, never compose
an unverified Story URL.

**Source repair:** The native `studioPublishFacebookPageStory` must write the
Graph `start.video_id` to Airtable **before uploading bytes or submitting
finish**. If this write fails, do not send. A later attempt with a saved
media identity performs read-only verification and either reconciles the
confirmed published Story or parks in
`FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING`. No new Graph upload session
may be created while that identity is unresolved. A legacy Graph-368 retry
whose dispatch receipt proves an attempted Story but lacks media identity
also parks rather than posting blindly.

**Autonomous continuation:** The existing Worker Quality Agent cron paginates
all Facebook Story Graph-368 and explicit remote-verification pending records
with a saved media ID, uses profile-scoped Meta settings, re-reads the Airtable
record to validate media identity/lock/status, and reconciles only exact
positive matches. Set Published and the verified post ID (plus URL and source
creation time when available), clear stale rate-limit flags, disable repeated
publishing, and stamp the existing `QA-AUTOVERIFY-RECOVERED` recovery marker
for Factory/Desk counts.

**Negative evidence is unavailable:** An empty Story listing (especially
after 24 hours), revoked token, Graph 368/429, incomplete pagination, missing
media identity, or lookup timeout is **never** proof that no prior Story
was posted. Existing exhausted-attempt outputs without saved media ID cannot
be safely reposted automatically from the evidence available. They remain
pending verification with a specific reason, not a misleading successful
recovery or a generic manual-action demand. A future provider-supported
idempotency/authoritative send ledger is required for any verified-not-published
retry path; no counter reset or override is provided here.

**Safety/rollback:** Airtable remains write authority, and all existing
approval, asset, lock, schedule, cooldown and retry limits remain intact.
The new Graph client performs only GETs, never POSTs. If errors increase, roll
back Worker source and keep saved media IDs and held publication states; never
erase them to make retries proceed.

## QA-ASSET-LOCATION-MISMATCH — Scripted-short location-constrained library media

**First observed:** Battery Park City history proposal, New York Shining profile,
October 21, 2026. The prompt expressly required uploaded Battery Park images;
the proposal incorrectly claimed successful library matches for Lincoln Park
Boardwalk, North Pond, and North Avenue Beach (Chicago).

**Signature:** A scripted-short prompt requires uploaded imagery from a named
place and any scene references a missing media asset, a different content
profile, or an asset whose library name, Location, Topic and Asset_Description
contain no evidence of the requested place. A valid Airtable media ID is **not**
evidence of geographic relevance. Scope applies to Chicago, New York, Los
Angeles and Miami profiles.

**Prevent / repair:** The Proposal Engine extracts an explicit location/media
constraint before searching. Filter discovered candidates to the profile and
place before passing the catalog to the writer. The independent Quality Agent
checks the finished timeline; if a mismatch is detected, replace only with an
unused, eligible library file. If no verified replacement exists, leave that
scene unassigned, explain what imagery is missing and report suggestion_count
rather than a false success. If zero eligible files exist, stop proposal
creation with a clear 409. Proposal acceptance re-fetches the exact media
records from authoritative Airtable and runs the same independent check
*before* any idea or Production Request writes.

**Safeguards:** Preserve original voiceover and scene ordering; no automatic
external-image ingestion, public publishing, synthetic geographic metadata,
cross-profile substitutions or Drive media mutations. An unscoped asset needs
direct location evidence. The UI may display all-library success only when
the validation reports no mismatch and zero unassigned scenes.

**Observability:** Proposal payload reports asset_policy and
asset_validation with verified/unassigned/recovered/unresolved counts,
signature and mismatches. Escalate incomplete imagery to the proposal editor;
do not rerun indefinitely. Regression tests use the original Battery Park
prompt plus Chicago, New York, Los Angeles and Miami fixtures.

**Rollback:** Revert the Worker asset-policy integration and its catalog entry;
no Airtable schema migration or mutation is required.

## QA-SCRIPTED-SHORT-PRODUCER-CONSTRAINTS — Durable brief and production-plan fence

**Signature:** A Script-a-Short draft reaches Production without its structured
Producer Plan, crosses content profiles, loses a required uploaded Media Asset,
replaces a scene's required asset without an explicit revision, leaves a scene
unassigned, or selects media whose saved name/location/topic/description does
not support the requested place or topic.

**Prevent / repair:** Proposal and Accept independently validate authoritative
Media Asset rows. Accept stores the exact original brief on the linked Idea and
a structured Producer Plan on the Production Request. Production bridge
preflight and Approve validate the saved plan again against the authoritative
master manifest and timed scene order. A missing asset stays blocked with a
scene-specific remediation message. Restore the required upload, select a
verified match, or make an explicit Producer/Factory revision; never silently
substitute unrelated media.

**Factory connection:** Producer Plan notes remain attached while the existing
Factory Request Changes workflow creates a revision job, holds publishing,
rerenders, and runs independent post-render evidence checks. A revision cannot
erase or bypass the initial constraints implicitly. Fresh human review remains
required after a completed revision.

## QA-AUTOVERIFY-LEDGER — durable reconciled publication metrics (Issue #1050)

**Production Airtable schema:** `Quality Agent Recovery Ledger` in the existing
ChicagoShining AI Content Creator base. Fields: `Event_Key` (deterministic),
`Output_Record_ID`, `Output_ID`, `Profile_ID`, `Platform`, `Output_Type`,
`Outcome`, `Evidence_Source`, `Media_ID`, `Post_ID`, `Verified_At`,
`Reconciled_At`, `Actor`, `Details_JSON`. Times are UTC ISO-8601 strings.
No sensitive tokens, session URLs or credentials are stored.

A recovered output counts only if the Quality Agent reconciled it from
**positive** publication evidence, reread authoritative Airtable as
`Publish_Status=Published` and `Output_Status=Published` with a matching remote
post ID, and appended an event with `Outcome=reconciled_published`. A cached
scan or retry attempt is not a recovery. Event keys are deterministic per
output/outcome, dashboard counts are deduplicated by output record ID and
reported for a bounded 7-day period. Concurrent repeated inserts are harmless
to reported counts but should be audited for duplicate event rows.

The valid evidence sources are `meta_page_stories_exact_media_id` (exact
Graph Story GET match; NO Graph create) and
`airtable_existing_publication_receipt` (both recorded remote post ID and
publication timestamp already exist; reconcile stale Studio status only).
If ledger reads fail, Factory/Desk mark recovery metrics **partial/unknown**;
never silently translate an unavailable ledger to zero.
The deployment's read-only Factory canary now requires a healthy production
ledger query to pass before release is considered safe.

**Exhausted Story classification:** Dispatch cap takes precedence over
`Publish_Next_Retry_At`; a 48-hour Meta cooldown does not authorize a ninth
Story send. Twelve October 2026 LA eight-dispatch Stories remain
`pending_verification` + `safety_blocked` until authoritative proof is
available, even if shown with a future cooldown date. No reset, speculative
repost or bypass of original approved schedule/locks.

**Operational canary:** Once the code deploys, observe an existing
receipt-positive Facebook Story with an inconsistent Studio publication state
transition to Published *without any new Meta Graph POST*. Verify exactly
one ledger event for that output, a matching post ID, and Factory/Desk count
increase by one. Also verify the 12 exhausted LA Story records retain
dispatch_count=8 and have no new Meta upload identity. A mocked-Graph GET-only
test is NOT a substitute for live readback. Previous `QA-AUTOVERIFY-RECOVERED:`
notes are reconciled into the durable ledger when original positive
publication fields remain present; overwritten notes cannot establish
historical completeness. Airtable remains authoritative. No Supabase
Phase 6 write cutover.


## QA-IDEA-PHOTO-SLA — automatic matching / production handoff

- **Detect:** On bounded five-minute Worker scans, classify eligible unpromoted non-held Ideas older than two hours with (a) no photo-matching attempt, (b) Waiting and last attempt older than two hours, or (c) Ready with no linked Production Request. Classifier: `ideaPhotoMatchingSlaFinding` in `apps/studio-api/idea-photo-wait.mjs`.
- **Evidence:** `studio/state/quality/idea-photo-matching/latest.json` in the Worker `STUDIO_MEDIA` R2 binding; records the scan timestamp, finding counts, exact Idea record IDs, and profile IDs.
- **Safe recovery:** Only the existing bounded automatic listener, photo matcher, and idempotent ready-production queue may mutate eligible Ideas. Respect manually paused/held/rejected/promoted Ideas and preserve manually selected photo deletions.
- **Escalate:** Repeat offenders that remain stale after the next successful, non-cooldown match attempt, or any result lacking authoritative profile-scoped media. Never create platform posts, bypass final human approval, or repeatedly manufacture a Production Request to clear this signature.


## QA-IG-STALE-UPLOAD — Instagram Reel orphaned AP1-IG publishing lock

**First identified:** 2026-11-02, 68 orphaned AP1-IG locks across NYC (23), Chicago (17), LA (16), Miami (12). A further NYC Reel #9098 had saved provider identifiers and requires separate receipt reconciliation.

### Detection contract (30-minute default)

- Approved, automated Instagram Reel with Publish_Status=Publishing and Publish_Locked_By=AP1-IG.
- Publish_Locked_At and Last_Publish_Attempt_At both older than 30 minutes. The default threshold is configurable; do not treat the UI 85% bar as proof of ongoing activity.
- Independently check runner instance heartbeat and lease-expiration/fencing token. A fresh heartbeat or valid lease forbids recovery; missing observations must be reported explicitly.
- No test identity, review hold, Do_Not_Publish, publication receipt, active provider cooldown or replacement transaction.
- A saved Platform_Media_ID / Platform_Post_ID / URL requires provider reconciliation, **not** another Graph create.
- A missing saved provider ID is not proof that the provider request never committed.

### Guarded recovery contract

1. Read authoritative Airtable output immediately before claiming the exact output. Compare current owner, lock generation, attempt timestamps, approval, holds, cooldown and identity with the detected snapshot.
2. Independently query runner heartbeat/lease state and fence the prior generation. If lease state is unknown or a remote create may have succeeded, escalate or reconcile before any new dispatch.
3. Query Instagram for saved container, post and permalink. For a confirmed live post, persist the receipt only after identity proof. For a processing container, resume **that exact container**. If provider state remains ambiguous, mark Needs Eyes rather than claiming a safe retry.
4. Only when remote identity is conclusively absent and old owner fenced, release Publish_Locked_By / Publish_Locked_At / Publish_Started_At, preserve attempts and historical notes, and reschedule via the **atomic MAE reservation authority** (profile-local time, configured horizon, 90-minute separation, priority windows then balanced overflow, blackout and lane contention). Do not directly stamp calendar dates without reservation reconciliation.
5. Append an auditable attempt event with signature, output and profile IDs, source/stage, prior lock owner/generation, heartbeat and remote check result, old/new reservation, actor, UTC timestamps, and outcome. Make replay idempotent. Airtable is authoritative; Supabase is only a mirror.
6. Publish only when the new scheduled time is due and a fresh attempt has acquired its own lease. Respect provider limits and holds. Accepting duplicate risk is not permission to bypass the review/publish safety gates.

### Regression coverage

- Crash after lock but before Graph create; after Graph create but before container ID write; after publish but before Airtable receipt; after Airtable schedule write but before reservation commit.
- Fresh heartbeat, valid lease, changed generation, hold, replacement, existing provider ID, cooldown, insufficient media/caption and exhausted attempt controls.
- NYC, Chicago, LA and Miami time zones, DST, full priority windows and balanced overflow; rescan idempotence, independent authoritative readback and audit write failures.
- Render a stalled/Needs Eyes status rather than an indefinitely frozen 85% Uploading bar.

**Implementation status (PR #1531, code integration):** Studio's bounded half-hour Quality Agent scanner uses a durable R2 pagination cursor, authoritative Airtable second reads, scoped read-only Meta post/container verification, and idempotent Quality Agent Recovery Ledger write/readback. Python AP1-IG has a default-off HTTPS client to the Worker's protected per-output R2 compare-and-swap lease. The runner claims before the Airtable publish lock, heartbeats after exact lock readback, and must record **irreversible Graph intent** through a Worker CAS before calling Meta Graph create. A lost/timed-out Graph reply cannot be treated as noncreation: once intent is recorded, the lease can never be auto-fenced for another upload. Unknown legacy attempts and missing remote IDs without positive *pre-Graph* proof remain Needs Eyes. Safe unattended recovery is limited to a verified, expired, 30-minute-stale **pre_remote** lease, fenced through R2 CAS, followed by the existing Durable Object atomic MAE transaction, configured horizon, 90-minute Instagram lane separation, authoritative schedule/lock readback, Supabase mirror attempt and a separate audited recovery-outcome record. Tests cover fencing, timeout, legacy unknown, hold, provider identity and persisted audit. Code is **default-off** until runtime opt-in and an independently verified exclusive Python publisher. Do not confuse the code's presence or CI success with deployment, operational exclusivity or a live canary.

### November 4 release-guard evidence: lock-released historical candidates

- A new authoritative Airtable inventory found 40 Reel records in `Publish_Status=Publishing`: 14 NYC, 10 Miami, 8 LA, 8 Chicago. Another NYC record #5246 subsequently completed a verified saved publication receipt after the UTC lock guard fix (#1620/#1625), showing future attempts can succeed.
- Of the initial 40, 27 had an explicit `QA-IG-STALE-UPLOAD: AP1-IG review guard refused continuation (publication_lock_changed)` entry followed by blank `Publish_Locked_By/At/Started_At`. The old scanner only covered held `AP1-IG` locks and therefore did not audit those 27.
- New read-only `released_legacy` selection requires a stale last-attempt timestamp, blank lock owner/timestamps, and either the exact refusal marker or a saved provider identity. This **never** proves an older attempt made zero Graph requests. `released_legacy_needs_eyes` is a finding, not a recovery.
- Existing retained locks remain separately scanned and can enter automatic recovery **only with independently verified, expired pre-Graph R2 CAS proof**, never by age or absence of a saved ID alone.
- NYC #9098 has both saved Instagram IDs, a permalink, and `Output_Status=Published` / `Publish_Status=Publishing`. Its already-saved `Published_At` must not hide this status drift from GET-only investigation. Any future status-only correction requires an authenticated, account-owned *exact post ID* proof and a new Airtable readback. The saved container ID and response text disagree, so never infer identity from either alone.
- One-time protected production canary probes precisely #9098 and successfully completed #5246 via the existing authenticated Worker GET-only receipt adapter. Do not create, delete or republish Instagram content as part of that canary.

### Controlled activation and negative production canaries

1. Ship Worker and Windows Python Runner from the same tested PR head. Verify runner/Worker revisions independently; disable competing Make/legacy Instagram Reel creation routes and confirm the Python runner alone can issue AP1-IG Graph creates for all four Content Profiles.
2. Provision one strong matching secret in managed Worker and Runner environments, never in this document. Set Worker `STUDIO_IG_PUBLISH_LEASE_ENABLED=true`, `STUDIO_IG_PUBLISH_LEASE_EXCLUSIVE_VERIFIED=true`, and Runner `IG_PUBLISH_LEASE_REQUIRED=true` (with HTTPS `STUDIO_IG_PUBLISH_LEASE_WORKER_URL`). Check that every new Graph create is denied if lease claim/heartbeat/intent fails. Legacy Chicago-only claim must not be enabled concurrently on the same output.
3. Confirm `STUDIO_SCHEDULE_RESERVATION_AUTHORITY_ENABLED=true` for all four Instagram lanes, an operational Durable Object binding and complete Airtable occupancy read. Honor `STUDIO_SCHEDULE_HORIZON_DAYS` as configured (including 90 when set to 90); never hardcode 30/60.
4. With `STUDIO_IG_STALE_UPLOAD_AUTO_RECOVERY_ENABLED=false`, exercise one isolated, protected **nonpublic** test per profile with an intentionally expired pre-Graph lease, then a missing saved-ID `remote_intent`, fresh heartbeat, changed lease generation, provider container, Do_Not_Publish and review hold. Require 0 Graph creates for every negative case.
5. Only after all negative controls and end-to-end receipt audits pass, opt in `STUDIO_IG_STALE_UPLOAD_AUTO_RECOVERY_ENABLED=true`. Confirm a pre-Graph synthetic candidate CAS-fences, writes a new MAE reservation atomically, clears only its exact stale lock, preserves approval history, advances lease to recovered and records the exact recovery-outcome audit. Verify Supabase mirror asynchronously against Airtable. A remote-intent or unknown legacy attempt must stay Needs Eyes indefinitely unless an exact public receipt can be verified.
6. Re-run across NYC, Chicago, Los Angeles and Miami, check daylight saving/blackout and 90-minute spacing, inspect logs for lease contention and monitor real account posts for duplicate IDs. Disable the auto-recovery flag immediately for any unverifiable output. Publishing is not authorized as part of QA validation.

**Rollout is not complete until these runtime flags, deployment and live negative canaries are independently verified.** The older 68 directly rescheduled records do not retroactively acquire lease provenance; they must not be considered proof of successful unattended recovery.


## QA-NATIVE-GALLERY-LEGACY-DRAFT-INCOMPLETE-v1 — completed production with existing unverified review slides (#2873, #2294)

Bryant Park Winter Basics, Content 2233, request `recbD8PLtJpez8Oz0`, outputs #10853 Facebook Photo Set and #10854 Instagram Carousel. Exact read-only production audit on Nov 24: 4/4 crops Ready; parent job spj-7807a7691bb6 done; both outputs Ready for Review / Native Photo Route / review status null / Not Ready; typed aspect ratio null while selected clips specify 4:5; empty output captions with AI-decides directives. Each output has four existing active #2294 draft slide rows, all unapproved; ordered selected/render URLs, Drive and media IDs require exact reconciliation. The old receipt says verification not yet completed; the four source media records now say Owned and Available, but the eight legacy slide receipts do not certify bytes, geometry, or branding.

Detection: use `scanExactLegacyNativeDraft` / `assessLegacyNativeDraft` in `apps/studio-api/quality-factory-handoff.mjs` for an exact existing parent and bounded output/slide read, including old requests outside the recent sampler. Match only current exact original owner-uploaded selection, ordered unique unapproved slide links and legacy proof, no provider/schedule/approval evidence or independent hold. This is a read-only classifier, not an authorization or recovery executor.

Recovery contract:
1. Verify current request/content/profile and each source/target media relationship, current Owned rights, actual CDN image bytes, dimensions, branding and ordered manifest; reconcile the existing #2294 draft receipt rather than create duplicates. Existing modern producer intentionally refuses different slide revision IDs, so do not blindly resume the terminal parent.
2. Generate genuine output captions from verified NYC story and owner directives using the existing AI caption route. Never fall back to the title alone. Avoid falsely claiming these specific photos depict the winter rink or booths; source names New York Autumn 15/14/12/11 suggest a possible seasonal/subject mismatch, not a proven visual fact.
3. Fill the missing typed aspect ratio only when all existing sources/render/slides independently agree. Record the technical verification receipt on the exact revision; reconcile the outdated #2294 preflight state only when its actual condition is satisfied. Preserve independent holds, original sources/order and any historical evidence. Use normal governed operations, revision CAS, no direct production SQL updates.
4. Run fresh pre-Factory review handoff; verify both outputs appear in actual authenticated Needs Eyes and swipeable gallery previews are selectable. Stop before human final slide or Factory approval. No schedule or provider action. A genuine creative concern is advisory-only per owner policy; yellow header/output notes and optional Return to Production are separate from technical/rights gates.

Implementation status: exact read-only diagnostic and regression fixtures in this PR. Runtime canary invocation, authenticated byte verification, caption generation, safe existing-slide reconciliation, advisory UI, actual Factory acceptance and general autonomous execution remain outstanding. Do not mark the specific repair or #2873 complete based on this detector alone.


## QA-PUBLISH-3096 — qualified historical MAE recovery and pending receipts

Scope: only historical approved outputs in the four owner-authorized profiles, policy comment 7264651050, original slots before 2026-11-29 23:00 UTC. The broader policy accepts residual historical duplicates; absence of a receipt is never proof of nonpublication. Ordinary new production retains its existing strict admission and outage recovery.

Becky/Quality Agent routing:
- Unqualified media: run the reviewed protected qualification worklist in bounded serial batches. Preserve all explicit holds, disabled automation/retry, confirmed publications, positive provider identities, active operations, native child evidence and independent quality defects. Do not regenerate solely for missing historical narrator provenance.
- Qualified overdue outputs: the existing runOutageMaeRebookCron is the single recovery owner, sharing its immutable tick, profile/output leases, authoritative occupancy, MAE algorithm and durable lane. At most eight serial transactions; no producer concurrency increase.
- A pending historical receipt is not permission to submit again. finalizeHistoricalPendingMae may only complete its receipt after exact canonical and durable reservation/operation/generation readback, unchanged original media/history and absence of the initial publishing fence. Unknown/ambiguous commits remain visible for reconciliation; no rebooking, counter reset or replay.
- Committed schedules are rescheduled, not published. Existing staged publisher verifies the exact committed reservation and retains provider, due-window, media, ownership and initial publication fencing. Verify actual platform outcomes separately; TikTok inbox delivery is not public posting.
- New missed approvals continue through the ordinary authenticated outage MAE lane. Scan retained reasons and successful/pending receipts; observe three normal MAE cycles before claiming prevention closure.

Production activation is controlled by deploy/historical-mae-3096.json, initially disabled. Apply the reviewed migration and complete qualification/release/readback before enabling. Native TikTok qualification remains blocked until its existing native package guard can certify the approved ordered 9:16 package; do not substitute a 4:5 gallery assertion. No quality failure may be hidden to reach zero.

## QA-TT-MAE-MILESTONES-3466 — Separate missed draft delivery from manual publication

The TikTok MAE automation ends at provider-confirmed inbox delivery and the Ready in Inbox email, not public posting. A past scheduled date with a valid draft ID, delivery timestamp and subsequent email send receipt is manual publication pending, never a missed automatic delivery. Email send stamps are not proof of Gmail receipt; verify actual recipient inbox acceptance independently.

Every five minutes the existing ordinary scheduler reports a bounded, read-only canonical milestone scan (up to 100 records; explicit partial/unavailable state). Distinguish overdue undelivered, existing provider operation pending, delivery confirmed but email pending, inconsistent receipt, held/not enabled, and Published status without public receipt. Do not report a complete zero from a partial/unavailable scan. Only exact unheld approved outputs belong to missed automatic delivery. Surface each actionable output ID and reason in existing scheduler logs; Becky and Quality Agent should inspect the report, preserve owner holds, reconcile any ambiguous historical operation before initial send, poll known IDs without reinitializing, and use the existing guarded TTD3 path for confirmed unemailed drafts. No public posting or new authorization is granted by this signature.

Runtime implementation: `apps/studio-api/scheduled-tiktok-health.mjs` and ordinary minute scheduler integration in `staged-fresh-video-publish.mjs`. Regression fixtures cover video/slideshow, manual completion, missing draft, notification, receipt inconsistency, held and unverified Published status. Protected deployment, real runtime report and operational escalation acceptance must be verified separately.

### QA-TT-MAE-TTD3-CONTINUATION-3466

A confirmed TikTok inbox draft with a missing email receipt and a due TTD3 Retry Pending state is an email continuation, never a new provider initiation. Select these records independently of TTD2 polling and first-send inventory, including Manual Completion Received only when the existing exact manual-required guard permits it. Re-read exact canonical identity, provider ID, confirmed delivery, retry timestamp, owner, hold and both email stamps before the existing TTD3 pulse. Preserve the per-output approval lease and native mail idempotency. Do not clear counters or fences, force email after an uncertain send, or infer Gmail receipt from a local email stamp. Regression fixtures cover both TikTok formats, transient email retry, backoff, holds and completed notification. Runtime acceptance requires protected deploy and actual scheduled email/draft evidence.
### QA-TT-MAE actionable scan starvation guard

Keep an independent bounded scan of eligible due records with missing provider/delivery/email evidence, regardless of how many completed draft-plus-email handoffs await manual publication. Surface partial or unavailable scans, not a successful zero. The existing guarded scheduler owns native TTD2/TTD3 continuation; no new provider-init authority is granted by this monitor. Multi-tick simulated tests exercise known-ID poll, transient email failure, retry backoff, successful email receipt and no further sends for both formats. Real recovery acceptance remains separate from simulated tests.


## QA-REMOTION-ATTEMPT-RETRY-v1 — same admitted job, bounded process retry (#2853)

For a conclusively exited Remotion child, retry an unclassified nonzero exit or transient transport/browser failure using the same admitted job ID, unchanged localized media/props and existing narration receipt. Default three total process attempts, with 15s and 45s backoffs; release the render slot between attempts and preserve the admission claim. No new output, TTS claim, approval, schedule or provider action. During backoff the job is preparing, never falsely terminal. Only a proven success or exhausted/permanent failure sends a terminal callback. Cancelled/force-released jobs must not restart.

QA owns exhausted attempts and specific deterministic failures (asset or storage size, memory, invalid media/props, inaccessible assets, unverifiable process termination). Read exact job/status and canonical revision, then repair the identified prerequisite or escalate to Becky; never retry the same deterministic input blindly. This process-level retry is not a durable cross-restart terminal-job recovery adapter. The separate QA-RENDER-TERMINAL-RETRY-v1 path and live #11399 remain governed by #2853; avoid competing attempts and preserve the verified Gantry source and narration. Upload failures after completed rendering use existing R5 harvest, not another render.

Verify protected deployment, synthetic retry/negative fixtures and a controlled nonpublishing canary through actual preview before closure.

## QA-PRODUCTION-PHOTO-REVIEW-2873 — Saved media but review is blocked

**First observed:** 2026-11-23; New York Content #2233, Platform Outputs #10853 (Facebook Photo Set) and #10854 (Instagram Carousel). Related incident #2873.

### Detection / do not conflate these states

- A progress label such as `4 of 4 saved so far` can confirm persisted Google Drive + Media Asset IDs **without** proving that the complete output is ready for human review. Derive counts from the exact per-request master manifest; distinguish chosen files, server-confirmed IDs, aggregate `Studio_Master_Asset_Status`, platform plan and variant readiness.
- Evaluate photo-count requirements **from each selected platform/output type** (actual output plan and provider mapping). Do **not** assume `5` photos: both verified #2233 native-photo plans contain exactly **four**, with four selected clips.
- When `Output_Status=Ready for Review` but `Output_Caption` is blank, or the canonical review package validator reports missing cover, preview, slides or source manifest, label the item `Review blocked` with the **exact missing requirements**. It belongs in Factory Repair/Needs Attention, **never an approvable Needs Eyes row**, unless an independently authorized creative-review-only held state applies.
- **Independently verify source context.** #2233's content/voiceover concerns Bryant Park Winter Village ice skating, while its selected masters `New York Autumn 15/14/12/11` describe Central Park autumn imagery. This is a confirmed location/season mismatch, even though all four assets are stored and the Production job says done. If explicit source metadata contradicts the parent place or season, do not fabricate matching copy or call it ready.
- A previous production job's recovered `No Platform Outputs found` error is not proof of current absence. Read current canonical `production_request_outputs` and `platform_outputs` first.

### Safe automatic response

1. Read the exact canonical **Supabase** Production Request, four master asset IDs, output plan, variant manifest and downstream output IDs. Do not use the retired Airtable authority or infer linkage by title alone.
2. If all Drive/media IDs exist but the aggregate status lags, display `N of N saved · verifying Production readiness` with read-only Recheck and durable bounded retry. Do not silently reupload media or reset a completed job.
3. If the required caption/cover/preview/selection is missing, surface a per-field blocker and an exact-output `Fix / Make Ready` action. Allow the Producer to prepare a caption **only after** content/place/season and selected media have been verified. Do not shift `Review_Status` to Approved merely to clear the queue.
4. If the source-content mismatch is explicit, preserve original media and order and escalate a **creative correction**, with two safe choices: source verified media for the stated Bryant Park winter topic, or explicitly revise the content brief to accurately describe the original Central Park autumn sequence. Rebuild variants/outputs and revalidate media and captions through the normal revision workflow.
5. After correcting the actual blockers, re-evaluate the canonical review-package gate and show verified outputs in Factory for **separate operator-controlled approval**. Report before/after exact IDs and evidence. Do not auto-schedule, publish, remove Do_Not_Publish holds or bypass pending review.

### Escalate / no autonomous mutation

- At initial incident diagnosis, no verified Winter Village source images existed in the searched active library; ordinary summer Bryant Park photos are **not automatically equivalent**.
- Source attribution, image rights, parent media associations, actual provider minimums or final creative intent are ambiguous.
- Existing approval, provider attempt, publication receipt, protected review hold or schedule must remain unchanged until independently reconciled.

**Implementation tracking:** #2873 / PR #2874 introduces truthful upload state and Factory Repair visibility. The catalog entry is a governance signature; it is **not evidence that the live Quality Agent detector, creative repair, deployment or end-to-end Factory UI verification is complete**.


Historical incident update: #2873 comments 7148848434 and 7150157528 record subsequent governed recovery and authenticated human approvals for #10853/#10854. The general upload UX and detection contract remain separate.

## QA-FB-STORY-OWNER-RESEND: one-time owner exception (2026-12-24)

The owner approved one more send for a frozen list of 464 Facebook Stories that
were dispatched once or twice between 2026-10-18 and 2026-11-19 without a saved
Meta media ID, accepting that some viewers may see a repeat. This is a policy
exception for those exact IDs. It is not proof that the first dispatch failed,
and it does not change QA-FB-STORY-REMOTE-IDENTITY for any other Story.

- Code: `fb-story-owner-resend.mjs`, list: `fb-story-owner-resend-cohort.mjs`.
- One-time guarantee: row receipt `Studio_FB_Story_Owner_Resend_20261224`, which
  also keeps the original dispatch count, time, note and error stage.
- Pacing: `studio/state/fb-story-owner-resend-20261224/v1.json` in R2.
- Do not add IDs, clear receipts or reset counters to retry a later failure.
- Excluded: Stories on hold, with eight attempts, or without a ready video.

## QA-TT-OWNER-HANDOFF: delivered drafts belong to the owner (2026-12-24)

A TikTok draft that reached the owner's inbox is finished automated work. It is
shown only under Manual action, never Past Due, Failed or On hold, and agents
must not retry, reschedule, re-arm, repair or list it as outstanding work. Test
with `isTikTokEmailedManualHandoff`; skip parked rows with
`tiktokOwnerHandoffSettled`. Only the owner completes it by posting in TikTok
and entering the public URL.

## QA-STORY-SHORT-VERSION-APPROVAL: the owner approves a shortened Story first (2026-12-24)

Shortened copies of #11088 and #11148 were posted before the owner saw them. He
directed that #10740, #10825 and #10727 stay on hold until he approves a short
version of each.

- Do not attach, stage or post a shortened video for these three before his approval.
- Do not lift their hold. The owner releases it in Administration > Publishing holds.

## QA-OWNER-PHOTO-HOLD: #10096 and #9823 wait for new photos (2026-12-24)

The owner held both. #10096 needs DUMBO street photos or a new title and caption.
#9823 needs a new cover, a New York photo for slide 7 and a rights check on slide
2. Do not post, rebook or lift the hold until he approves the changes.


## QA-FACTORY-NATIVE-GALLERY-COUNT — Verified final-slide readiness counter drift

- Incident: Rainy Day: Frost Science, Facebook Photo Set #10694. Canonical record had 9 selected clips, image_count 9, assets_ready_count 8, Ready for Review, no schedule or recorded publication attempt. Exact bounded read confirmed nine active final-approved slides, distinct order 1–9. A count is not a media proof.
- Detect the exact terminal Factory error "Native gallery readiness count disagrees with verified final slides". Existing bounded R2 Factory terminal probe (maximum four exact failures per minute, at most one preferential count-repair slot without starving recent outages) owns recovery; no new scheduler or Supabase discovery. Existing parent discovery may surface the same ledger; deduplicate by profile/request and claim. New approvals prevent drift by reconciling only nonnegative integer counters in the existing exact approval CAS after all final-slide order, identity, provenance, public review image and provider/hold/revision gates pass.
- Quality may queue one exact retry of the original authenticated request only, with unchanged output revision, no schedule/publish evidence, correct identity/profile, and no prior manual/auto retry. Under the existing output approval lock, reverify approved final slide revisions predate the original click, exact present source/media and all existing approval gates. The existing bounded slide read projects one extra updated_at scalar per slide only for repair retries (limit 12); no new idle SQL or polling, no rendering or provider call. If any evidence is ambiguous, changed, held or progressed, require fresh review. Do not reset retry counts.
- Factory Repair & Retry uses the same existing original approval request and exact count-failed subset. Do not retry successful or unrelated failed siblings. Persist SM_Quality_Native_Gallery_Count_Reconciliation_v1 and verify the exact canonical approval, counts and schedule readback before marking success; queueing is not recovery. Preserve original actor/request, error history, all media and existing provider gates. Independently verify #10694 after release; never claim source PR or queued retry is closure.


## QA-SCHEDULE-FAR-FACTORY — Unnecessarily distant original Factory booking

Owner authorization: January 1, 2027, extend #10694's verified correction to other ordinary bookings. The root cause was the pre-0.10.1601 horizon-wide opening-first MAE ordering. This is a new finite policy, not the frozen #10694 exception generalized. An initial projected aggregate found 2,203 distant authenticated receipts, 633 untouched exact schedule/approval revisions (Chicago 222; Los Angeles 151; Miami 97; NYC 163); neither figure is proven defective. A safe future booking and true lack of earlier MAE capacity are not failures.

- Scope: four existing profile IDs, four platform lanes, pre-fix approval revision before 2027-01-01 06:58:30 UTC, original booking in indexed Jan 8–Apr 3 range; at least seven days in the future when examined and a verified MAE edge at least 24h earlier. Preserve original authenticated approval/request, review/creative state, provider/retry policy, all media and other bookings. Do not move a changed revision, explicit date/season, other reservation repair, unknown source/profile ownership, progressed provider operation, hold or unavailable atomic lane. YouTube's paired clock moves in the same CAS; TikTok inbox delivery is not public publication. No provider calls or renderer/Runner changes.
- Single owner: existing Factory recovery cron shares normal profile cap, existing profile and exact output R2 leases, and existing atomic profile/platform Durable Object reservation. Fixed cohort key `studio/state/factory-approvals/v2/quality/mae-pre1601-sweep-v1.json` stores round-robin lane cursor, pending IDs, in-flight fence, unique candidate/settlement counts and separate attempts. One admitted candidate per >=60s; at most two explicitly pre-acquire busy retries; no automatic replay after ambiguous mutation or CAS. No SQL after completion/expiry (2027-01-04 07:00 UTC), no new cron/polling service; 16 scoped lanes with disabled/incomplete lanes separately retained. The exact prior #10694 one-shot is no longer invoked.
- Budget: one 4-row profile projection at campaign initialization; at most one 25-row indexed range/keyset discovery page per invocation (maximum 1,000 inspected rows per lane), projected scalar and receipt properties only. Exact eligible move: one joined exact row (no selected assets or video manifests), optional one source Key Date lookup, one existing setting read, sequential 14-day compact occupancy windows with at most nine 500-row keyset requests / 1500 total returned rows; one conditional ID-only PATCH, one exact projected readback. No occupancy reread across the earlier window; typical one window. Maximum 15 requests including discovery; 128KiB exact bag guard; estimated typical <=80KiB decoded per candidate, one-time 633 x 80KiB <50MiB plus compact discovery (~0.02% of 250GB quota); actual billed bytes pending, existing Supabase egress sampling measures request/response attribution. Prioritize active approvals, stop on limits, pause five minutes on uncertain errors/pressure; no expanded query or fallback. The indexed selector uses platform_outputs_scheduled_range_idx (content_profile_id,scheduled_post_date WHERE scheduled_post_date IS NOT NULL).
- Verification: exact canonical dual schedule and optional YouTube clock match, unchanged original receipt and scalar approval/readiness/provider flags, new `SM_Quality_Factory_MAE_Advance_v2` with durable atomic reservation ID and generation; verify before DO commit, retain independent per-output R2 outcome. Count only committed plus verified moves; no earlier capacity, retained, unavailable, and ambiguous are distinct dispositions. Independent bounded exact production witness after deployment; publication remains separate. New normal approvals already use day-first MAE; never convert this sweep into a perpetual rescheduling census.
