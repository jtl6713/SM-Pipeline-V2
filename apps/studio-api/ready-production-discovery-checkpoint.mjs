// #5098: R2-backed, scope-specific CAS checkpoint. No production call sites.
// R2 strong consistency and conditional writes are required; no KV fallback.
import {
  completeReadyDiscoveryPass, readyDiscoveryDecision,
} from "./ready-production-discovery-events.mjs";

const scopeKey = scope => typeof scope === "string" && /^[a-zA-Z0-9:_-]{1,160}$/.test(scope);
const key = scope => "ready-production/discovery-checkpoint/v1/" + encodeURIComponent(scope) + ".json";
const MAX_CHECKPOINT_BYTES = 2048;
const tick = v => Number.isSafeInteger(v) && v >= 0;
const valid = (c, scope) => c?.schema === "studio.ready-discovery-checkpoint.1" &&
  c.scope === scope && scopeKey(c.epoch) && scopeKey(c.selector_version) &&
  c.time_coverage_complete === true && tick(c.acknowledged_head) &&
  tick(c.completed_at_ms) && tick(c.next_reconcile_ms) &&
  c.next_reconcile_ms <= c.completed_at_ms + 300000;

// A handle is process-private and one-shot for writes. Read once before discovery.
// No listing, retries, or new DB reads. Do not turn errors into an absent object.
export function createReadyDiscoveryCheckpointStore(bucket) {
  const handles = new WeakSet();
  async function begin(scope) {
    if (!scopeKey(scope)) return null;
    try {
      const object = await bucket.get(key(scope));
      if (object === null) {
        const handle = Object.freeze({scope, etag:null, checkpoint:null});
        handles.add(handle);
        return handle;
      }
      if (!object || typeof object.httpEtag !== "string" || !/^"[^"\r\n]+"$/.test(object.httpEtag) ||
          !tick(object.size) || object.size > MAX_CHECKPOINT_BYTES) return null;
      const parsed = await object.json();
      if (!valid(parsed, scope)) return null;
      const handle = Object.freeze({scope, etag:object.httpEtag, checkpoint:Object.freeze(parsed)});
      handles.add(handle);
      return handle;
    } catch {
      return null;
    }
  }

  function decide(handle, {scope, feed, timeCoverageComplete, nowMs}) {
    return readyDiscoveryDecision({
      scope, feed, timeCoverageComplete, nowMs,
      checkpoint: handles.has(handle) && handle.scope === scope ? handle.checkpoint : null,
    });
  }

  async function acknowledge(handle, {feedBefore, startedMs, completedMs, laneResults, timeCoverageComplete, nextTimeDueMs}) {
    if (!handles.has(handle)) return {saved:false, reason:"missing_read"};
    handles.delete(handle); // No reuse or retry, even after an ambiguous write.
    const checkpoint = completeReadyDiscoveryPass(
      feedBefore, handle.scope, startedMs, completedMs, laneResults,
      {timeCoverageComplete, nextTimeDueMs},
    );
    if (!valid(checkpoint, handle.scope)) return {saved:false, reason:"incomplete_pass"};
    const previous = handle.checkpoint;
    if (previous && (startedMs < previous.completed_at_ms || completedMs <= previous.completed_at_ms ||
      (checkpoint.epoch === previous.epoch &&
       checkpoint.selector_version === previous.selector_version &&
       checkpoint.acknowledged_head < previous.acknowledged_head))) {
      return {saved:false, reason:"stale_pass"};
    }
    try {
      // The ETag always comes from the pre-discovery read, not from a new read
      // after discovery. Null from R2 means conditional failure.
      const onlyIf = new Headers(handle.etag === null ? {"If-None-Match":"*"} : {"If-Match":handle.etag});
      const result = await bucket.put(key(handle.scope), JSON.stringify(checkpoint), {
        onlyIf, httpMetadata:{contentType:"application/json"},
      });
      return result ? {saved:true, reason:"saved"} : {saved:false, reason:"cas_conflict"};
    } catch {
      return {saved:false, reason:"write_unknown"};
    }
  }
  return Object.freeze({begin, decide, acknowledge});
}
