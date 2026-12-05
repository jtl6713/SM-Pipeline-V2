/**
 * Ordinary authenticated first-sends can be approved onto a calendar date
 * without a committed schedule reservation. The publisher then refuses the
 * empty ring and the date expires. This path books the next verified future
 * slot and commits that reservation. It never calls a provider.
 */
import { freshVideoEntryGate } from "./staged-fresh-video-policy.mjs";
import { maeNormalizeTimeZone, maeScheduleNextSlot, MAE_SUGGEST_HORIZON_DAYS, MAE_SUGGEST_LEAD_MS } from "./mae-schedule.mjs";
import { runAtomicScheduleTransaction } from "./schedule-reservation-transaction.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i;
const RECORD = /^rec[A-Za-z0-9]{14}$/;

export function ordinaryMissingReservationEligible(entry, lane, nowMs = Date.now()) {
  const gate = freshVideoEntryGate(entry, nowMs);
  if (!gate.ok || gate.ordinaryVideo !== true) return { ok: false, reason: "not_ordinary_first_send" };
  const row = entry?.row;
  if (!row || !UUID.test(String(row.id || "")) || !RECORD.test(String(row.airtable_record_id || "")))
    return { ok: false, reason: "identity_unverified" };
  if (!UUID.test(String(entry.profileUuid || "")) || !RECORD.test(String(entry.profileId || "")))
    return { ok: false, reason: "identity_unverified" };
  if (!row.updated_at || !Number.isFinite(Date.parse(String(row.scheduled_post_date || ""))))
    return { ok: false, reason: "identity_unverified" };
  if (!lane || lane.ok !== true || lane.bypass || lane.quarantine || lane.lock)
    return { ok: false, reason: "reservation_lane_unverified" };
  if (lane.lane?.content_profile_id !== entry.profileId || lane.lane?.platform !== String(row.platform || "").toLowerCase())
    return { ok: false, reason: "reservation_lane_unverified" };
  if (!Array.isArray(lane.recent_reservations)) return { ok: false, reason: "reservation_lane_unverified" };
  if (lane.recent_reservations.some(item => item?.platform_output_record_id === row.airtable_record_id))
    return { ok: false, reason: "reservation_present" };
  return { ok: true, due: gate.due };
}

async function futureOccupancy(rest, entry, nowMs) {
  const until = new Date(nowMs + (MAE_SUGGEST_HORIZON_DAYS + 2) * 86400000).toISOString();
  const occupancy = [];
  const pageSize = 500;
  for (let offset = 0; offset < 3000; offset += pageSize) {
    const query = "platform_outputs?content_profile_id=eq." + encodeURIComponent(entry.profileUuid)
      + "&platform=eq." + encodeURIComponent(entry.row.platform)
      + "&scheduled_post_date=gt." + encodeURIComponent(new Date(nowMs).toISOString())
      + "&scheduled_post_date=lt." + encodeURIComponent(until)
      + "&select=airtable_record_id,scheduled_post_date&order=scheduled_post_date.asc&limit=" + pageSize + "&offset=" + offset;
    const existing = await rest(query);
    if (!Array.isArray(existing)) throw new Error("ordinary_missing_reservation_occupancy_unverified");
    for (const other of existing) {
      if (other.airtable_record_id === entry.row.airtable_record_id) continue;
      const at = Date.parse(String(other.scheduled_post_date || ""));
      if (Number.isFinite(at)) occupancy.push(at);
    }
    if (existing.length < pageSize) return occupancy;
  }
  throw new Error("ordinary_missing_reservation_occupancy_unverified");
}

function nextSlot(entry, nowMs, occupied, timeZone) {
  const slot = maeScheduleNextSlot({
    timeZone, now: new Date(nowMs), horizonDays: MAE_SUGGEST_HORIZON_DAYS,
    laneOccupiedMs: occupied, platformOccupiedMs: occupied, leadMs: MAE_SUGGEST_LEAD_MS,
  });
  const at = Date.parse(String(slot.iso || ""));
  if (!slot.ok || !Number.isFinite(at) || at <= nowMs + MAE_SUGGEST_LEAD_MS)
    throw new Error("ordinary_missing_reservation_no_slot");
  return new Date(at).toISOString();
}

export async function commitOrdinaryMissingReservation(env, entry, lane, {
  nowMs = Date.now(), rest, atomic = runAtomicScheduleTransaction, timeZone,
} = {}) {
  const eligible = ordinaryMissingReservationEligible(entry, lane, nowMs);
  if (!eligible.ok || typeof rest !== "function" || typeof atomic !== "function")
    return { ok: false, reason: eligible.reason || "reservation_commit_unverified", provider_calls: 0, writes: 0 };
  const row = entry.row;
  const zone = maeNormalizeTimeZone(timeZone || entry.profileTimeZone);
  const receipt = row.error_messages?.SM_Factory_Supabase_Approval_Receipt;
  if (!receipt || typeof receipt !== "object")
    return { ok: false, reason: "not_ordinary_first_send", provider_calls: 0, writes: 0 };
  let selected = "";
  try {
    const result = await atomic(env, {
      content_profile_id: entry.profileId,
      platform: row.platform,
      output_type: row.platform_output_type,
      platform_output_record_id: row.airtable_record_id,
      content_item_id: row.content_item_airtable_id || null,
      operation_id: "ordinary-missing-reservation:" + row.airtable_record_id,
    }, {
      legacy() { throw new Error("ordinary_missing_reservation_lane_required"); },
      async plan({ occupied_reservations = [] }) {
        const occupied = await futureOccupancy(rest, entry, nowMs);
        for (const reservation of occupied_reservations) {
          const at = Date.parse(String(reservation?.scheduled_iso || ""));
          if (Number.isFinite(at)) occupied.push(at);
        }
        selected = nextSlot(entry, nowMs, occupied, zone);
        if (Date.parse(selected) === eligible.due) throw new Error("ordinary_missing_reservation_no_slot");
        return {
          action: "move", previousIso: String(row.scheduled_post_date), selectedIso: selected,
        };
      },
      async write(plan, { signal } = {}) {
        const bag = {
          ...(row.error_messages && typeof row.error_messages === "object" && !Array.isArray(row.error_messages) ? row.error_messages : {}),
          SM_Factory_Supabase_Approval_Receipt: {
            ...receipt, scheduled_for: plan.selectedIso, scheduled_timezone: zone,
          },
        };
        const body = {
          scheduled_post_date: plan.selectedIso,
          studio_scheduled_at: plan.selectedIso,
          updated_at: new Date().toISOString(),
          error_messages: bag,
          ...(row.platform === "YouTube" ? { youtube_scheduled_publish_at: plan.selectedIso } : {}),
        };
        const selector = "platform_outputs?id=eq." + encodeURIComponent(row.id)
          + "&airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id)
          + "&updated_at=eq." + encodeURIComponent(row.updated_at)
          + "&scheduled_post_date=eq." + encodeURIComponent(row.scheduled_post_date)
          + "&published_at=is.null&platform_post_url=is.null&do_not_publish=eq.false"
          + "&auto_publish_enabled=eq.true&publish_method=eq.Automated"
          + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
          + "&publish_hold_set_at=is.null&test_run_id=is.null";
        const updated = await rest(selector, {
          method: "PATCH", body, signal, headers: { Prefer: "return=representation" },
        });
        if (!Array.isArray(updated) || updated.length !== 1) throw new Error("ordinary_missing_reservation_cas_miss");
        return updated[0];
      },
      async verify(written, plan) {
        const fresh = await rest("platform_outputs?id=eq." + encodeURIComponent(row.id)
          + "&select=id,airtable_record_id,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at,platform_post_url,error_messages&limit=1");
        const saved = Array.isArray(fresh) ? fresh[0] : null;
        const source = saved?.airtable_record_id === row.airtable_record_id ? saved : written;
        if (source?.airtable_record_id !== row.airtable_record_id) throw new Error("ordinary_missing_reservation_readback_identity");
        if (Date.parse(source.scheduled_post_date) !== Date.parse(plan.selectedIso)) throw new Error("ordinary_missing_reservation_readback_date");
        if (Date.parse(source.studio_scheduled_at) !== Date.parse(plan.selectedIso)) throw new Error("ordinary_missing_reservation_readback_date");
        if (row.platform === "YouTube" && Date.parse(source.youtube_scheduled_publish_at) !== Date.parse(plan.selectedIso))
          throw new Error("ordinary_missing_reservation_readback_date");
        if (source.published_at || source.platform_post_url) throw new Error("ordinary_missing_reservation_provider_evidence");
        const savedReceipt = source.error_messages?.SM_Factory_Supabase_Approval_Receipt;
        if (Date.parse(savedReceipt?.scheduled_for) !== Date.parse(plan.selectedIso)) throw new Error("ordinary_missing_reservation_readback_receipt");
        if (savedReceipt.approval_actor_record_id !== receipt.approval_actor_record_id) throw new Error("ordinary_missing_reservation_actor_changed");
        const bag = source.error_messages || {};
        if (Number(bag.Studio_Publish_Dispatch_Count || 0) !== 0 || String(bag.Studio_Publish_Dispatch_Note || "").trim())
          throw new Error("ordinary_missing_reservation_provider_evidence");
        return new Date(Date.parse(source.scheduled_post_date)).toISOString();
      },
    });
    if (result?.already_committed) {
      const iso = Date.parse(String(result.reservation?.scheduled_iso || result.reservation?.authoritative_iso || ""));
      if (iso > nowMs) return { ok: true, scheduled_for: new Date(iso).toISOString(), provider_calls: 0, writes: 0, already_committed: true };
      return { ok: false, reason: "reservation_commit_unverified", provider_calls: 0, writes: 0 };
    }
    if (!selected || Date.parse(selected) <= nowMs) return { ok: false, reason: "reservation_commit_unverified", provider_calls: 0, writes: 0 };
    return { ok: true, scheduled_for: selected, provider_calls: 0, writes: 1 };
  } catch {
    return { ok: false, reason: "reservation_commit_unverified", provider_calls: 0, writes: 0 };
  }
}
