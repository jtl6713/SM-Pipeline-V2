/**
 * #4038 occupancy observability — measure MAE horizon exhaustion without
 * auto-rebook or fingerprint allowlists. Schedule-miss / pre-due rebook that
 * fails with no open slot writes an R2 receipt and a desk incident so stranded
 * capacity is visible before it becomes a weekly Past Due chore.
 */
import { MAE_SUGGEST_HORIZON_DAYS } from "./mae-schedule.mjs";

export const MAE_CAPACITY_RECEIPT_PREFIX = "studio/state/4038-mae-capacity/v1/";
export const MAE_CAPACITY_KIND = "mae_capacity_exhausted";

const RECORD = /^rec[A-Za-z0-9]{14}$/;
const PLATFORM = /^(Facebook|Instagram|YouTube|TikTok)$/;

export function maeCapacityReceiptKey(profileId, platform) {
  const profile = RECORD.test(String(profileId || "")) ? profileId : "unknown";
  const name = PLATFORM.test(String(platform || "")) ? platform : "unknown";
  return MAE_CAPACITY_RECEIPT_PREFIX + profile + "_" + name + ".json";
}

export function maeCapacityDeskFingerprint(profileId, platform) {
  const profile = RECORD.test(String(profileId || "")) ? profileId : "unknown";
  const name = PLATFORM.test(String(platform || "")) ? platform : "unknown";
  return MAE_CAPACITY_KIND + ":" + profile + ":" + name;
}

export function maeCapacityDeskPayload({
  profileId = "",
  platform = "",
  outputRecordId = "",
  horizonDays = MAE_SUGGEST_HORIZON_DAYS,
  occupiedCount = null,
  source = "schedule_miss",
  nowMs = Date.now(),
} = {}) {
  const fingerprint = maeCapacityDeskFingerprint(profileId, platform);
  return {
    task_id: 1,
    agent_id: 3,
    type: "desk_incident",
    payload: {
      status: "open",
      fingerprint,
      class: "transient",
      kind: MAE_CAPACITY_KIND,
      record_id: RECORD.test(String(outputRecordId || "")) ? outputRecordId : String(profileId || "unknown"),
      diagnosis: "#4038 MAE horizon capacity exhausted during "
        + String(source || "schedule_miss")
        + " (measure-only). profile=" + String(profileId || "?")
        + " platform=" + String(platform || "?")
        + " output=" + String(outputRecordId || "?")
        + " horizonDays=" + String(horizonDays)
        + " occupiedCount=" + (Number.isFinite(occupiedCount) ? occupiedCount : "?")
        + " observed=" + new Date(nowMs).toISOString()
        + ". Do not fingerprint-allowlist; inspect occupancy density / 30-vs-settings horizon asymmetry before widening rebook.",
    },
  };
}

export async function postMaeCapacityDeskIncident(env, event, { fetchImpl = fetch } = {}) {
  const endpoint = String(env?.TASKS_ACTIVITY_URL || "https://tasks.chicagoshining.com/agent-activity/log-event").replace(/\/$/, "");
  const body = maeCapacityDeskPayload(event);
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

/** Persist latest exhaustion sample per profile×platform and desk-ticket once. */
export async function recordMaeCapacityExhaustion(env, {
  profileId,
  platform,
  outputRecordId = "",
  horizonDays = MAE_SUGGEST_HORIZON_DAYS,
  occupiedCount = null,
  source = "schedule_miss",
  nowMs = Date.now(),
  ticket = (event) => postMaeCapacityDeskIncident(env, event),
} = {}) {
  const bucket = env?.STUDIO_MEDIA;
  if (!bucket?.put) return { status: "unavailable", reason: "bucket_required" };
  const key = maeCapacityReceiptKey(profileId, platform);
  const receipt = {
    version: 1,
    kind: MAE_CAPACITY_KIND,
    profile_record_id: profileId || null,
    platform: platform || null,
    output_record_id: RECORD.test(String(outputRecordId || "")) ? outputRecordId : null,
    horizon_days: Number.isInteger(horizonDays) ? horizonDays : MAE_SUGGEST_HORIZON_DAYS,
    occupied_count: Number.isFinite(occupiedCount) ? occupiedCount : null,
    source: String(source || "schedule_miss").slice(0, 80),
    observed_at: new Date(nowMs).toISOString(),
    owner_directive: "issue_4038_occupancy_audit_measure_only",
  };
  const saved = await bucket.put(key, JSON.stringify(receipt), {
    httpMetadata: { contentType: "application/json", cacheControl: "private, no-store" },
  });
  if (!saved) return { status: "receipt_not_persisted", receipt };
  const desk = await ticket({
    profileId,
    platform,
    outputRecordId,
    horizonDays: receipt.horizon_days,
    occupiedCount: receipt.occupied_count,
    source: receipt.source,
    nowMs,
  });
  return { status: "recorded", receipt, desk };
}
