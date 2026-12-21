// #5098: unconnected canonical discovery adapter boundary.
// A single invocation owns one fresh feed observation and at most one CAS
// acknowledgement. It does not manufacture feed or time coverage, and it
// cannot stop durable queue work. No scheduler or production caller yet.
const tick = v => Number.isSafeInteger(v) && v >= 0;

export async function beginReadyDiscoveryInvocation({
  store, scope, observeFeed, timeCoverageComplete = false, now = Date.now,
}) {
  const fallback = reason => Object.freeze({
    decision: Object.freeze({action:"discover", reason}),
    complete: async () => ({saved:false, reason:"unverified_invocation"}),
  });
  let handle;
  try { handle = await store.begin(scope); }
  catch { return fallback("checkpoint_unavailable"); }
  if (!handle) return fallback("checkpoint_unavailable");
  const readStartedMs = now();
  let feed;
  try {
    const observed = await observeFeed(scope);
    if (observed && Array.isArray(observed.lanes))
      feed = Object.freeze({...observed, lanes:Object.freeze([...observed.lanes])});
  } catch { return fallback("feed_unavailable"); }
  const startedMs = now();
  // Preserve the canonical producer timestamp. A cached/pre-pass receipt,
  // unavailable source, clock reversal or future timestamp cannot certify
  // fresh coverage. Never overwrite timestamps with the caller's clock.
  if (!tick(readStartedMs) || !tick(startedMs) || startedMs < readStartedMs ||
      !tick(feed?.observed_at_ms) || feed.observed_at_ms < readStartedMs ||
      feed.observed_at_ms > startedMs) return fallback("feed_not_fresh_for_invocation");
  const decision = Object.freeze(store.decide(handle, {
    scope, feed, timeCoverageComplete, nowMs:startedMs,
  }));
  let completeAttempted = false;
  return Object.freeze({
    decision,
    async complete({laneResults, nextTimeDueMs = null} = {}) {
      if (completeAttempted || decision.action !== "discover")
        return {saved:false, reason:"no_discovery_acknowledgement"};
      completeAttempted = true;
      return store.acknowledge(handle, {
        feedBefore:feed, startedMs, completedMs:now(), laneResults,
        timeCoverageComplete, nextTimeDueMs,
      });
    },
  });
}
