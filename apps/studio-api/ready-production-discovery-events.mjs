// #5098: source-only decision contract, not an event producer or scheduler.
// Do not wire into dispatch until a canonical source proves gap-free coverage.
// An unchanged observation may suppress discovery only; existing durable jobs,
// leases, provider decisions and fresh action authorization are out of scope.
export const DISCOVERY_LANES = Object.freeze(["ready_ideas", "verified_vibe_drafts", "asset_ready_drafts"]);
export const MAX_RECONCILE_MS = 5 * 60 * 1000;
export const MAX_FEED_AGE_MS = 60 * 1000;
const key = v => typeof v === "string" && /^[a-zA-Z0-9:_-]{1,160}$/.test(v);
const tick = v => Number.isSafeInteger(v) && v >= 0;
const exactLanes = lanes => Array.isArray(lanes) && lanes.length === DISCOVERY_LANES.length &&
  DISCOVERY_LANES.every(lane => lanes.includes(lane));

// Only a trusted canonical adapter can supply coverage. This function validates
// the receipt contract; it does NOT establish database event completeness.
function validFeed(feed, scope, nowMs) {
  return tick(nowMs) && key(scope) && feed?.schema === "studio.ready-discovery-feed.1" &&
    feed.scope === scope && key(feed.epoch) && key(feed.selector_version) &&
    feed.coverage_complete === true && feed.contiguous === true && exactLanes(feed.lanes) &&
    tick(feed.head) && tick(feed.observed_at_ms) && feed.observed_at_ms <= nowMs &&
    nowMs - feed.observed_at_ms <= MAX_FEED_AGE_MS;
}
function matching(checkpoint, feed) {
  return checkpoint?.schema === "studio.ready-discovery-checkpoint.1" &&
    checkpoint.scope === feed.scope && checkpoint.epoch === feed.epoch &&
    checkpoint.selector_version === feed.selector_version && checkpoint.time_coverage_complete === true &&
    tick(checkpoint.acknowledged_head) && tick(checkpoint.completed_at_ms) &&
    tick(checkpoint.next_reconcile_ms) &&
    checkpoint.next_reconcile_ms <= checkpoint.completed_at_ms + MAX_RECONCILE_MS;
}

// Capture the feed BEFORE discovery, then acknowledge only that head after
// all lanes have completed (no failed read, cap truncation, unresolved
// continuation or enqueue uncertainty). A later event is never acknowledged
// by the earlier scan. Idle checks never extend the reconciliation deadline.
export function completeReadyDiscoveryPass(feedBefore, scope, startedMs, completedMs, laneResults, {timeCoverageComplete = false, nextTimeDueMs = null} = {}) {
  if (timeCoverageComplete !== true || !validFeed(feedBefore, scope, startedMs) || !tick(completedMs) || completedMs < startedMs ||
      !Array.isArray(laneResults) || !exactLanes(laneResults.map(r => r?.lane)) ||
      laneResults.some(r => r?.complete !== true || r?.durable_enqueue_confirmed !== true) ||
      (nextTimeDueMs !== null && !tick(nextTimeDueMs))) return null;
  // Force reconciliation before any time-dependent candidate can become due.
  // Unknown due-time coverage must prevent suppression at the caller.
  return {
    schema: "studio.ready-discovery-checkpoint.1",
    scope, epoch: feedBefore.epoch, selector_version: feedBefore.selector_version, time_coverage_complete: true,
    acknowledged_head: feedBefore.head, completed_at_ms: completedMs,
    next_reconcile_ms: Math.min(completedMs + MAX_RECONCILE_MS, nextTimeDueMs ?? Number.MAX_SAFE_INTEGER),
  };
}

// "discover" means run existing bounded canonical selectors, not admit work.
// No proof, gaps, regressions, unknown time eligibility, changed selectors,
// stale receipt, incompletely processed pass, and deadline all fall back.
export function readyDiscoveryDecision({scope, feed, checkpoint, timeCoverageComplete = false, nowMs}) {
  if (timeCoverageComplete !== true || !validFeed(feed, scope, nowMs))
    return {action:"discover", reason:"unverified_coverage"};
  if (!matching(checkpoint, feed) || checkpoint.completed_at_ms > nowMs)
    return {action:"discover", reason:"missing_or_incompatible_checkpoint"};
  if (feed.head < checkpoint.acknowledged_head)
    return {action:"discover", reason:"head_regressed"};
  if (feed.head > checkpoint.acknowledged_head)
    return {action:"discover", reason:"material_change"};
  // An observation from before the completed scan cannot prove that no
  // material event arrived during that scan, even inside the maximum age.
  if (feed.observed_at_ms < checkpoint.completed_at_ms)
    return {action:"discover", reason:"pre_checkpoint_observation"};
  if (nowMs >= checkpoint.next_reconcile_ms)
    return {action:"discover", reason:"reconciliation_due"};
  return {action:"skip_discovery_only", reason:"covered_unchanged"};
}
