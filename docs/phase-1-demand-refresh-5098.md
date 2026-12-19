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
