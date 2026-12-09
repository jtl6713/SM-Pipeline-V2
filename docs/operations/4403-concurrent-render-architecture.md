# #4403 concurrent render implementation workspace

## Verified source findings (main 51660e434)
- Worker `studioRemotionRenderBusy` checks canonical Rendering rows first, returning busy for any row, then checks renderer health. Unavailable health currently falls back to idle. `studioAdmitRenderQueue` tries R5 reconciliation and returns after one confirmed start. Existing fair order and shared-group collapse are valuable and must be retained.
- R4 Python reads health in `RemotionClient.slot_busy` and currently treats failed health as idle. Ordinary R4 checks then launches before writing its job identity; selected-photo R4 has a separate CAS and authenticated durable renderer claim. Extend rather than replace that protocol.
- Renderer accepts before localizing media; its in-memory frame-slot holders omit accepted preparing jobs. The drain fence tracks accepted operations including localization. Completion callback already exists, but terminal journal ordering matters.
- Existing workload governor is local SQLite for resource admission, not Supabase production authority. Preserve its #2670 DB protection, and make claims canonical without duplicating queue selection.
- Render server subprocess does not set an explicit frame concurrency flag. Benchmark before choosing job/frame combinations. Existing private temp and artifact lifecycle must remain intact.

## This commit
Authenticated loopback-only read-only capacity endpoint (CPU interval delta, logical processors, free/total RAM and volume space, accepted/active/preparing/queued, bounded process-lifetime timings). Advisory slot and frame budget, conservative provisional thresholds, fail closed on stale telemetry. No public host resource exposure, no extra DB requests, no scheduling or cap changes. Tests and dedicated CI. Host measurement requires a protected deployment and authenticated local probe; results in the issue must distinguish actual host from CI simulation.

## Remaining implementation in this same workstream
1. Map all launch paths, extend canonical Supabase claim protocol across regular and selected-photo/shared/review/story/FFmpeg work, integrate existing governor; use a fenced attempt token, atomic capacity reservation, heartbeat, terminal CAS and recovery reconciliation. No additional scheduling queue.
2. Replace Worker binary admission with budgeted fill and one minute fallback; coalesce completion callbacks; preserve fairness and priority. Separate canonical stale label from verified execution claim. Don't release a running PID because an expiry passed. Runner and renderer must enforce the same claim; no fail-open health.
3. Add protected configurable two/three cap with resource pressure hysteresis, per-job frame/FFmpeg budget and isolated workspaces. Add dashboard, Becky and QA evidence, and QA Test Center cases. Stage baseline and canaries; no production activation or merge claim yet.

## Execution-capacity guard (second commit)
Added synchronous per-job reservation before durable renderer acceptance and localization; exact prior receipt replay is exempt. Reservations persist through preparation, subprocess retry and terminal journal settlement. Release is owner-fenced and idempotent. Frame concurrency is bounded against configured maximum rather than available slots. Health exposes only summarized execution capacity; detailed host measurements remain authenticated. Trial flag REMOTION_RESOURCE_CAPACITY_TRIAL defaults off, deliberately not a production cutover. This is a host-local safety backstop, not canonical admission authority. Cross-process restart, universal Supabase claims, Worker refill, governed FFmpeg and independent QA are still required before enabling it.

## Capacity contract and fail-closed admission preflight
Worker and Runner now parse a strict versioned host slot count (including invalid/stale availability rejection). Runner legacy fallback remains one slot and counts accepted/preparing work. Worker retains the canonical active-row fence until the universal claim protocol replaces it. Unreachable health cannot be interpreted as idle. Capacity observer deducts existing reservations from sample-based memory/disk headroom to avoid spending it twice. Added CI for both consumers and resource accounting.

## Completion-driven and minute refill
One R2 CAS wake lease coalesces competing Worker invocations; it is not a second queue or a render ownership record. Bounded sequential refill rechecks live capacity and fair ordering after every saved R4 receipt, stops on ambiguous results, and preserves the shared-group holds. Callback is emitted after terminal journal settlement and physical reservation release; existing minute cron is the fallback. STUDIO_CONCURRENT_RENDER_TRIAL remains unset/off pending universal canonical claim integration. No production deployment or cap change.
