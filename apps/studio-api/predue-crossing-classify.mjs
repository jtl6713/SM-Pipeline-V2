/**
 * #4038: classify unresolved deadline crossings into root-cause classes and
 * desk-ticket them within one predue cycle — before Home Past Due is the only signal.
 */
export const CROSSING_ROOT_CLASSES = Object.freeze({
  existing_hold: "existing_hold",
  tiktok_handoff: "tiktok_inbox_draft",
  schedule_clock_mismatch: "clock_drift_at_crossing",
  provider_attempt_unresolved: "stale_provider_scratch",
  calendar_tip_without_live_send: "due_without_publish",
});

const RECORD = /^rec[A-Za-z0-9]{14}$/;

export function classifyDeadlineCrossing(item = {}) {
  if (item.held === true) {
    return { class: "existing_hold", root: CROSSING_ROOT_CLASSES.existing_hold };
  }
  const manual = String(item.manual_status || "").toLowerCase();
  if (item.platform === "TikTok" && (manual === "required" || item.tiktok_draft_status)) {
    return { class: "tiktok_handoff", root: CROSSING_ROOT_CLASSES.tiktok_handoff };
  }
  if (item.clock_matches === false) {
    return { class: "schedule_clock_mismatch", root: CROSSING_ROOT_CLASSES.schedule_clock_mismatch };
  }
  const attempts = Number(item.attempt_count || 0);
  if (Number.isFinite(attempts) && attempts > 0) {
    return { class: "provider_attempt_unresolved", root: CROSSING_ROOT_CLASSES.provider_attempt_unresolved };
  }
  return {
    class: "calendar_tip_without_live_send",
    root: CROSSING_ROOT_CLASSES.calendar_tip_without_live_send,
  };
}

export function crossingDeskFingerprint(item, classified) {
  const id = RECORD.test(String(item?.id || "")) ? item.id : "unknown";
  const due = String(item?.due || "unknown").replace(/[^0-9TZ:.-]/g, "").slice(0, 32) || "unknown";
  const kind = classified?.class || "unclassified";
  return `predue_crossing:${id}:${kind}:${due}`;
}

export function crossingDeskPayload(item, classified, { nowMs = Date.now() } = {}) {
  const cls = classified || classifyDeadlineCrossing(item);
  return {
    task_id: 1,
    agent_id: 3,
    type: "desk_incident",
    payload: {
      status: "open",
      fingerprint: crossingDeskFingerprint(item, cls),
      class: "transient",
      kind: "predue_crossing",
      record_id: RECORD.test(String(item?.id || "")) ? item.id : "unknown",
      diagnosis: "#4038 unresolved deadline crossing classified before/at Home tip. "
        + `output=${item?.output || "?"} platform=${item?.platform || "?"} due=${item?.due || "?"} `
        + `class=${cls.class} root=${cls.root} held=${item?.held === true} clock_matches=${item?.clock_matches === true} `
        + `attempts=${Number(item?.attempt_count || 0)} observed=${new Date(nowMs).toISOString()}. `
        + "Do not fingerprint-allowlist by default; repair the class or park with alert.",
    },
  };
}

export async function postCrossingDeskIncident(env, item, classified, {
  fetchImpl = fetch,
  nowMs = Date.now(),
} = {}) {
  const endpoint = String(env?.TASKS_ACTIVITY_URL || "https://tasks.chicagoshining.com/agent-activity/log-event").replace(/\/$/, "");
  const body = crossingDeskPayload(item, classified, { nowMs });
  try {
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return { ok: !!res?.ok, status: res?.status || 0, fingerprint: body.payload.fingerprint };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      fingerprint: body.payload.fingerprint,
      error: String(error?.message || error).slice(0, 160),
    };
  }
}

/** Classify + desk each crossing item. Dedupes fingerprints within this batch. */
export async function runPreDueCrossingClassify(env, crossing, {
  now = Date.now,
  ticket = (item, classified, opts) => postCrossingDeskIncident(env, item, classified, opts),
} = {}) {
  if (!crossing || crossing.status === "unavailable") {
    return { status: "unavailable", reason: crossing?.reason || "crossing_required", ticketed: [] };
  }
  const items = Array.isArray(crossing.items) ? crossing.items : [];
  if (!items.length) {
    return {
      status: "no_crossings",
      observed_unresolved_crossings: 0,
      ticketed: [],
      classes: {},
    };
  }
  const nowMs = now();
  const seen = new Set();
  const ticketed = [];
  const classes = {};
  for (const item of items) {
    const classified = classifyDeadlineCrossing(item);
    classes[classified.class] = (classes[classified.class] || 0) + 1;
    const fingerprint = crossingDeskFingerprint(item, classified);
    if (seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    const desk = await ticket(item, classified, { nowMs });
    ticketed.push({
      id: item.id,
      class: classified.class,
      root: classified.root,
      fingerprint: desk.fingerprint,
      ok: desk.ok,
    });
  }
  return {
    status: "classified",
    observed_unresolved_crossings: items.length,
    ticketed,
    classes,
    publication_authorized: false,
    output_writes: 0,
    provider_writes: 0,
  };
}
