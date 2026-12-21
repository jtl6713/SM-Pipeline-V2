# #5098 Phase 1 browser demand refresh (work in progress)

Draft only. Base 1900ddbd4f42a097ae5a7f4c0a8735a8e2395efe; prior verified Pages release 0.6.1211. Do not merge until the remaining Phase 1 lanes, currentness, tests and protected deployment ownership are reconciled. Phase 2 is excluded.

First increment:
- Lane 14, Ideas autonomous handoff banner: remove one 60-second GET loop; use accepted Ideas page load (entry/re-entry, manual refresh and accepted profile reload). One exact profile request per demand, single flight and stale-scope discard; no retry. The server can return a 15-second coalesced last-run view, so the UI labels last checked time and explicitly does NOT certify its currentness. A server freshness contract remains outstanding; never treat clear as live proof.
- Lane 15, AI provider footer: remove global 60-second GET loop; one per boot or explicit footer Refresh, with 6-second timeout, single flight and no retry; keep PATCH and confirmed preference handling, 15-second timeout. Distinguish cached/failed/partial status and confirmed preference from runner status. Existing stale session cache remains display-only; verify actor/organization isolation before release.
- Common controller denies passive trigger reasons, coalesces concurrent same-scope requests, invalidates obsolete results, and never performs timed reads. Local age timer is text only; no data acquisition.

Budget: each isolated lane formerly 60 scheduled browser GETs per hour of continuously visible operation; after 0 scheduled GETs/hour, plus one successful or failed bounded response for each intentional demand. No row/column/selector widening and no changes to backend/indexes/permissions. Both responses are existing scoped JSON projections; byte and underlying row counts remain unmeasured, not zero. No claim of 120 Supabase queries/hour saved: worker coalescing and provider metering differ from browser counts. No new scanner or live database test. Measure fixture response bytes and provider billing separately before acceptance under #2670.

Remaining release acceptance: conditional status exceptions A–I, server freshness evidence, complete browser/mobile and workload regression, current version/serialized release verification and three comparable days of billed reduction. Revert protected Pages release to restore previous behavior if required; never restore an unbounded hidden polling mode.

Second increment: all 13 remaining passive display schedulers converted in source.
- 1 Home legacy overview: no 30s automatic timer, existing scoped entry/manual and last good snapshot. Prior ~120 browser GETs/hour (two reads).
- 2 All Profiles legacy: no 12s automatic or focus/idle requests; explicit refresh operation exact status remains bounded to 120s. Prior ~300 GETs/hour plus followups.
- 3 Chart/compare: on accepted Home entry, scope and manual refresh; coalesce identical concurrent aggregates. Prior ~120 GETs/hour plus retries.
- 4 Home Table/Production inventory: fresh on demand, retain generation membership and bounded pagination; no idle refresh. Prior ~120 GETs/hour plus generation membership pages.
- 5 Ideas: remove 20s whole-list reads; exact selected active Idea progress only (10-minute ceiling, visibility and existing edit guards). Prior ~180 list GETs/hour.
- 6 Production drafts: remove 20s broad reads; explicit demand, retain last same-scope rows with disabled stale controls. Prior ~180 GETs/hour.
- 7 Pipeline/calendar: remove 20s list refresh and automatic error retry; preserve exact approval receipts, schedule mutations, explicit filters, calendar entry and refresh. Prior ~180 GETs/hour plus error retries.
- 8 Factory Desk: remove 180s full desk refresh/visibility reload. Prior ~20 GETs/hour.
- 9 Factory batch activity: no idle history polling; 3s local clock and exact known active/pending receipt reconciliation only; manual entry may discover bounded activity. Prior up to ~240 idle GETs/hour (1200 timer wakes/hour); exact active status not eliminated.
- 10 Factory/Operations QA census: no 180s automatic/visibility/focus reads. Explicit fresh census retains coalescing and canonical QA authority. Prior ~20 GETs/hour.
- 11 Operations intake notice: no 10s idle notice read; retain explicit Refresh, entry and active intake command receipt. Prior ~360 GETs/hour.
- 12 Operations Queue: no 20s list timer, explicit entry/scope/refresh. Prior ~180 GETs/hour.
- 13 Operations QA desk/activity: no 60s refresh, two separate responses only on accepted demand. Prior ~120 GETs/hour.
All figures are isolated browser-request cadence estimates, not additive production database or billing measurements. Idle scheduled broad reads target zero per lane. No Worker changes or production data access; server-side currentness is not yet certified for legacy snapshot endpoints. Existing exact active receipts and transaction fences are retained independently of display refresh. Do not merge or deploy until full exact-head CI, scope/actor isolation, browser/mobile behavioral acceptance, actual server currentness and deployment ownership are reconciled. Three comparable billed days after release are a separate acceptance criterion.

Validation continuation:
- Full GitHub CI on 8b6e61a6 reported 19 distinct failing test cases across four workflows. Updated source-slice boundaries to test the demand implementations rather than removed function names; replaced old cadence expectations with no-idle assertions while preserving exact approval, stale-scope, input and authorization safeguards. Corrected the calendar VM fixture; no Worker runtime changes.
- Profile switch invalidates pending demand flights and removes stale cross-profile list controls. Failed same-scope Ideas reads retain visible non-interactive rows, and failure on first legacy Home read no longer presents zero as an all-clear. Footer retains only same-page preference state and clears it on 401/403; no persisted cross-login data or stale preference toggle.
- Conditional status audit: compression monitoring requires active jobs, not simply oversized inventory. Classification watches use exact accepted or visibly active asset IDs instead of broad page queries; no timer may discover a full inventory. Existing admitted-work receipt behavior stays separate.
- Source validation: Ideas fresh=1 explicitly requests live reads; manual Production uses canonical, authorized, scoped manual-request queries; Pipeline content paging uses canonical authorized Supabase reads. Home v2 aggregate serves generation-pinned R2 snapshots and queues guarded cache refresh when stale/forced; All Profiles similarly returns authoritative saved summary/snapshot timestamps and may enqueue a refresh. These endpoints cannot assert immediate full live reconciliation on entry. Preserve truthful currentness labels rather than force a broad synchronous database scan. Remaining live currentness and actor-scope checks require bounded authenticated acceptance; no live database test or log scan was run.
- New isolated Chromium workflow uses supported Ubuntu 24.04 and pinned Playwright. It intercepts all requests, denies mutations, checks demand entry/reentry, selected scope and idle/focus/visibility behavior at phone/tablet/desktop sizes. Must pass at the exact head; never treat a setup error as successful testing.

- First actual Chromium fixture run after runner pinning exposed one hidden Ideas GET during Home idle (storyboard prefetch). Story-first now resets state on accepted profile change and loads only on accepted Ideas entry/resume, with scope generation and single-flight fencing. Removed the duplicate config fetch interceptor: the existing primary I1 poll still paints generated counts and owns terminal status. Rendering Review has exact active-attempt/QA monitoring only, with explicit Check latest status on idle held reviews. No holds, creative approval, or render admission authority changed.
- Expanded local tests 369/369 green, including real test harness for active/idle held review and retained publication-hold/Producer safeguards. Full exact-head CI and new full-page Chromium gate still required.

### Home source currentness witness — staged follow-up

The existing cache age is not an authority receipt. Legacy profile summary, a
zero-parity witness, and max(updated_at) do not prove coverage of inserts,
deletes, related rows, or in-flight commits. A conservative read-only
PostgreSQL MVCC visibility witness is proposed here instead of introducing
triggers/locks on production tables or a second inventory scanner.

- Migration: `docs/supabase-migration/phase1-demand-refresh/001_home_visibility_fence.sql`.
  It creates one stable, service-role-only scalar RPC on the primary. No
  table query or operational write. Its hash includes database and postmaster
  identity and the transaction visibility snapshot. Any different digest
  (including unrelated transactions or a restart) means not certified, not
  proof that a particular scoped record changed. The existing source builder
  captures it before/after the ordinary canonical reads; only equal witnesses
  with exact scope/observation persist privately alongside the generation.
  Old heads, interrupted builds, missing RPC, timeout, changed digest, and
  frozen audit / mixed legacy summaries are unknown, never verified.
- V2 entry/filter/manual: at most one additional 64-byte scalar GET if an
  eligible generation has a private witness; identical aggregate GETs retain
  browser single-flight. Legacy fresh generation: at most one active-profile
  compact authorization projection (21 rows, only ID and two ACL properties)
  and one scalar GET. No verification on protected snapshot-only probes,
  immutable drilldown pages, missing witness, idle, focus or visibility. Two
  scalar GETs at most on an already-admitted existing source build, including
  manual scope resolution; no new owner, no retries or additional rebuild
  because of a mismatched witness. The existing guarded refresh policy stays
  unchanged. Each additional request has a 1.5-second timeout and existing
  Supabase circuit/telemetry. A legacy scope mismatch is not a certificate.
- Per scalar response estimated 66 decoded bytes plus protocol overhead
  (JSON scalar); legacy ACL response budget conservatively 16 KiB estimated
  at the 21-row ceiling, not a measured cap or billable byte count.
  At 100 eligible user checks/day the scalar lane adds about 0.2 MB/month
  decoded; even 288 already-admitted builds/day add about 1.14 MB/month
  decoded for two scalar replies, exclusive of headers/transport. Legacy
  ACL 100 checks/day at 16 KiB is 49.2 MB/month hypothetical upper estimate.
  Real source-check success rate, indexed plan for the compact active scope,
  ACL byte distribution, provider billed bytes and impact on the quota are
  pending protected acceptance. Do not use broad live queries to measure.
- Scope verification is not a new authorization policy. Check exact actor
  scope against the same canonical organization/brand membership policy; the
  witness is not a substitute for canonical permission checks. Neither the
  witness nor a fresh response authorizes approval, publishing or recovery.
  Database visibility proof is **not a certificate of elapsed-time-driven
  projections or external service health**. Keep the old observation time
  visible; show a distinct source verification time. No TTL-based relabeling.
  High write churn can conservatively invalidate unchanged Home data; measure
  before activation. If the witness is too conservative, design a scoped
  transactionally maintained revision receipt separately (Phase 2) with a
  measured write-path budget; do not weaken the proof or add broad scans.
- Local JS tests plus the isolated PostgreSQL CI job exercise stable snapshot,
  insert/update/delete invalidation, service-role permission, disabled path,
  scope mismatch and timeout. Live acceptance is **not** complete: the
  migration has not been applied, no database query or log scan was run on
  production, and the source-controlled activation is OFF. Validate the
  primary RPC and read-only result in an approved migration, then enable
  `HOME_VISIBILITY_FENCE_5098_ENABLED` in a reviewed versioned Worker release
  after CI and bounded canary; verify source fence coverage, time-based display,
  actual same-scope entry/re-entry/manual, role scope, and protected live
  UI/Worker identity. Do not merge #5218 while the requested authoritative
  freshness validation remains outstanding.
