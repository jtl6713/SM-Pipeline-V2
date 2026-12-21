// #5098: hourly self-reported Supabase egress, so savings can be measured
// without owner log exports or provider log queries.
//
// Each isolate already flushes one SUPABASE_WORKER_EGRESS_SUMMARY_5098 entry
// per observed minute. Those entries are also merged here, in memory, per UTC
// hour. The minute cron persists this isolate's pending totals as one small R2
// object (raw/<hour>/...), and at minute 10 of each hour compacts the previous
// hour into hours/<hour>.json and deletes its raw objects. No database reads,
// no log queries. Telemetry only: every failure is swallowed and never alters
// request, cron or canonical behavior. Totals are a lower bound (an isolate
// that vanishes before persisting is unknown, not zero).
export const EGRESS_ROLLUP_PREFIX = "studio/state/egress-rollup-5098/v1/";
const PERSIST_EVERY_MS = 55 * 1000;
const MAX_GROUPS = 200;
const pending = new Map(); // hour -> {minutes:Set, summaries, groups:Map}
let lastPersist = 0, seq = 0;
const isolateId = Math.random().toString(36).slice(2, 10);

const groupKey = (g) => [g.lane, g.endpoint, g.method, g.projection, g.status].join("|");

function mergeGroup(groups, g) {
  const key = groups.has(groupKey(g)) || groups.size < MAX_GROUPS ? groupKey(g) : "overflow";
  const into = groups.get(key) || { lane: key === "overflow" ? "overflow" : g.lane, endpoint: key === "overflow" ? "other" : g.endpoint,
    method: key === "overflow" ? "other" : g.method, projection: key === "overflow" ? "other" : g.projection, status: key === "overflow" ? "unknown" : g.status,
    completed_responses: 0, returned_array_rows: 0, decoded_utf8_lower_bound: 0, projection_fields: null, max_limit: null };
  into.completed_responses += Number(g.completed_responses) || 0;
  into.returned_array_rows += Number(g.returned_array_rows) || 0;
  into.decoded_utf8_lower_bound += Number(g.decoded_utf8_lower_bound) || 0;
  if (key !== "overflow") {
    if (Number.isInteger(g.projection_fields)) into.projection_fields = g.projection_fields;
    if (Number.isInteger(g.max_limit) && (into.max_limit === null || g.max_limit > into.max_limit)) into.max_limit = g.max_limit;
  }
  groups.set(key, into);
}

/** Merge one flushed per-minute summary entry. Never throws. */
export function addEgressSummary(entry, store = pending) {
  try {
    const slot = Number(entry?.minute_slot);
    if (!Number.isInteger(slot) || slot < 0 || !Array.isArray(entry.groups)) return;
    const hour = Math.floor(slot / 60);
    const bucket = store.get(hour) || { minutes: new Set(), summaries: 0, groups: new Map() };
    bucket.minutes.add(slot); bucket.summaries++;
    for (const g of entry.groups) if (g && typeof g === "object") mergeGroup(bucket.groups, g);
    store.set(hour, bucket);
  } catch { /* telemetry only */ }
}

const serialize = (hour, b) => ({ schema: 1, hour, minutes: [...b.minutes].sort((x, y) => x - y), summaries: b.summaries, groups: [...b.groups.values()] });

/** Persist this isolate's pending hours (at most once per ~minute). */
export async function persistEgressRollup(env, { now = Date.now(), force = false, store = pending } = {}) {
  const r2 = env?.STUDIO_MEDIA;
  if (!r2?.put || env?.STUDIO_EGRESS_ROLLUP_ENABLED === "false" || !store.size) return 0;
  if (!force && now - lastPersist < PERSIST_EVERY_MS) return 0;
  lastPersist = now;
  const snapshot = [...store.entries()];
  store.clear();
  let written = 0;
  for (const [hour, b] of snapshot) {
    try {
      await r2.put(EGRESS_ROLLUP_PREFIX + "raw/" + hour + "/" + now + "-" + isolateId + "-" + (seq++) + ".json",
        JSON.stringify(serialize(hour, b)), { httpMetadata: { contentType: "application/json" } });
      written++;
    } catch { /* lost, never retried into a double count */ }
  }
  return written;
}

/** Compact a finished hour once: hours/<hour>.json, then delete its raw objects. */
export async function compactEgressRollupHour(env, hour) {
  const r2 = env?.STUDIO_MEDIA;
  if (!r2?.list || !r2?.get || !r2?.put || env?.STUDIO_EGRESS_ROLLUP_ENABLED === "false" || !Number.isInteger(hour)) return null;
  const target = EGRESS_ROLLUP_PREFIX + "hours/" + hour + ".json";
  if (await r2.head?.(target) ?? await r2.get(target)) return null;
  const keys = [];
  let cursor;
  for (let page = 0; page < 10; page++) {
    const listed = await r2.list({ prefix: EGRESS_ROLLUP_PREFIX + "raw/" + hour + "/", cursor, limit: 1000 });
    keys.push(...listed.objects.map((o) => o.key));
    if (!listed.truncated) break;
    cursor = listed.cursor;
  }
  const merged = { minutes: new Set(), summaries: 0, groups: new Map() };
  let objects = 0;
  for (const key of keys) {
    try {
      const raw = JSON.parse(await (await r2.get(key)).text());
      if (raw?.schema !== 1 || raw.hour !== hour) continue;
      objects++; merged.summaries += Number(raw.summaries) || 0;
      for (const m of raw.minutes || []) merged.minutes.add(m);
      for (const g of raw.groups || []) mergeGroup(merged.groups, g);
    } catch { /* skip unreadable object */ }
  }
  const groups = [...merged.groups.values()].sort((a, b) => b.decoded_utf8_lower_bound - a.decoded_utf8_lower_bound);
  const total = groups.reduce((s, g) => s + g.decoded_utf8_lower_bound, 0);
  const report = {
    schema: 1, hour, start: new Date(hour * 3600000).toISOString(), compacted_at: new Date().toISOString(),
    raw_objects: objects, summaries: merged.summaries, minutes_observed: merged.minutes.size,
    decoded_utf8_lower_bound: total, mb_per_minute: Math.round(total / 60 / 1e4) / 100,
    scope: "worker_supabase_rest_lower_bound_all_isolates_persisted", provider_billed_bytes: null, groups,
  };
  await r2.put(target, JSON.stringify(report), { httpMetadata: { contentType: "application/json" } });
  for (let i = 0; i < keys.length; i += 1000) await r2.delete(keys.slice(i, i + 1000)).catch(() => {});
  return report;
}
