/**
 * Expired "held until" / scheduled-hold notes are not provider attempts.
 * Blank-note native galleries that never got a live reservation are the same
 * class of schedule miss. Exact NYC / Miami / Chicago Past Due allowlisted
 * videos are schedule-only MAE moves under owner chat direction. One due row
 * per tick is moved to the next open slot and any hold/dispatch stamp is
 * cleared. A webhook failure or any other dispatch note is left unchanged.
 */
import {
  commitScheduleMiss,
  scheduleMissClass,
  scheduleMissBypassesInitialPublishFence,
} from "./ordinary-missing-reservation.mjs";
import { factorySupabaseApprovalRows } from "./factory-supabase-approval.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { supabaseRest, studioWriteSource, studioSupabaseConfigured } from "./supabase-pipeline-reads.mjs";
import { readScheduleReservationLane } from "./schedule-reservation-authority.mjs";
import { nycAmbiguousDispatchQuery } from "./nyc-ambiguous-dispatch-mae.mjs";
import { miamiPastDueMaeQuery } from "./miami-past-due-mae.mjs";
import { chicagoPastDueMaeQuery } from "./chicago-past-due-mae.mjs";
import { laMiamiPastDueMaeQuery } from "./la-miami-past-due-mae.mjs";
import {
  calendarPastDueMaeQuery,
  CALENDAR_PAST_DUE_BATCH_LIMIT,
  CALENDAR_PAST_DUE_COMMIT_LIMIT,
  CALENDAR_PAST_DUE_LOOKBACK_MS,
} from "./calendar-past-due-mae.mjs";

const HOLD_TYPES = ["Facebook Reel", "Facebook Story", "Instagram Reel", "Instagram Story", "YouTube Short", "YouTube Longform", "Instagram Carousel", "Facebook Photo Set"];
const GALLERY_TYPES = ["Instagram Carousel", "Facebook Photo Set"];
/** Historical NYC fence objects still block unless the miss is schedule-only. */
const FENCED_INITIAL_PUBLISH_IDS = Object.freeze([
  "recO9rgm7IHHqVVZx", "rec99SXAXwxbqT7Mz", "recNodOWl46u3DttX", "rec2ZkAwEZgbu1OrK",
]);

/** Home V6 dirty targets after a schedule-miss commit (batches + single). */
export function scheduleMissCommittedIds(result) {
  if (result?.status !== "reservation_committed") return [];
  if (Array.isArray(result.batch) && result.batch.length) {
    return [...new Set(result.batch.map((row) => row?.output_record_id).filter((id) => /^rec[A-Za-z0-9]{14}$/.test(String(id || ""))))];
  }
  return /^rec[A-Za-z0-9]{14}$/.test(String(result.output_record_id || ""))
    ? [result.output_record_id]
    : [];
}

export function expiredHoldQuery(nowMs) {
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const types = HOLD_TYPES.map(type => encodeURIComponent(type)).join(",");
  return "platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated"
    + "&published_at=is.null&platform_post_url=is.null&publish_hold_reason=is.null"
    + "&scheduled_post_date=lte." + due
    + "&platform_output_type=in.(" + types + ")"
    + "&or=(error_messages->>Studio_Publish_Dispatch_Note.like." + encodeURIComponent('"held until*"')
    + ",error_messages->>Studio_Publish_Dispatch_Note.like." + encodeURIComponent('"*skipped: scheduled-hold*"') + ")"
    + "&select=airtable_record_id&order=scheduled_post_date.asc&limit=8";
}

export function unreservedGalleryQuery(nowMs) {
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const types = GALLERY_TYPES.map(type => encodeURIComponent(type)).join(",");
  return "platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated"
    + "&published_at=is.null&platform_post_url=is.null&publish_hold_reason=is.null"
    + "&render_status=eq.Native%20Photo%20Route"
    + "&scheduled_post_date=lte." + due
    + "&platform_output_type=in.(" + types + ")"
    + "&or=(error_messages->>Studio_Publish_Dispatch_Count.is.null,error_messages->>Studio_Publish_Dispatch_Count.eq.0,error_messages->>Studio_Publish_Dispatch_Count.eq.)"
    + "&or=(error_messages->>Studio_Publish_Dispatch_Note.is.null,error_messages->>Studio_Publish_Dispatch_Note.eq.)"
    + "&or=(error_messages->>Publish_Attempt_Count.is.null,error_messages->>Publish_Attempt_Count.eq.0,error_messages->>Publish_Attempt_Count.eq.)"
    + "&select=airtable_record_id&order=scheduled_post_date.asc&limit=8";
}

/**
 * #4038 soft-scratch Past Due tips (Stories/YT). Discover attempt/dispatch
 * stamps OR schedule-only notes (`held until` / `youtube_handoff_not_due`).
 * tryBook still fail-closes on remotes/provider evidence.
 */
export function softScratchTipQuery(nowMs) {
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const from = encodeURIComponent(new Date(nowMs - CALENDAR_PAST_DUE_LOOKBACK_MS).toISOString());
  const types = HOLD_TYPES.map(type => encodeURIComponent(type)).join(",");
  return "platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated"
    + "&published_at=is.null&platform_post_url=is.null&publish_hold_reason=is.null"
    + "&scheduled_post_date=gt." + from
    + "&scheduled_post_date=lte." + due
    + "&platform_output_type=in.(" + types + ")"
    + "&or=(error_messages->>Publish_Attempt_Count.gt.0"
    + ",error_messages->>Studio_Publish_Dispatch_Count.gt.0"
    + ",error_messages->>Studio_Publish_Dispatch_Note.like." + encodeURIComponent('"held until*"')
    + ",error_messages->>Studio_Publish_Dispatch_Note.like." + encodeURIComponent('"*youtube_handoff_not_due*"')
    + ")"
    + "&select=airtable_record_id&order=scheduled_post_date.asc&limit=8";
}

async function tryBook(env, id, {
  nowMs, rest, read, lock, reservation, atomic,
}) {
  if (!/^rec[A-Za-z0-9]{14}$/.test(String(id || ""))) return null;
  try {
    return await lock(id, async () => {
      const entry = await read(id);
      if (!entry?.row) return { ok: false, reason: "identity_unverified" };
      const miss = scheduleMissClass(entry, nowMs);
      // Schedule-only MAE must not be blocked by the initial-publish fence
      // (fence exists to stop provider replay, not calendar moves).
      if (!(miss?.ok && scheduleMissBypassesInitialPublishFence(miss.kind))
          && FENCED_INITIAL_PUBLISH_IDS.includes(id)) {
        if (typeof env.STUDIO_MEDIA?.head !== "function"
            || await env.STUDIO_MEDIA.head("studio/state/initial-publish-fence/v1/" + id + ".json")) {
          return { ok: false, reason: "initial_publish_fence_unverified" };
        }
      }
      const lane = await reservation(entry);
      return commitScheduleMiss(env, entry, lane, { nowMs, rest, atomic, timeZone: entry.profileTimeZone });
    });
  } catch {
    return null;
  }
}

export async function runExpiredHoldRebook(env, {
  now = Date.now,
  rest = (query, options) => supabaseRest(env, query, options),
  read = async id => (await factorySupabaseApprovalRows(env, [id])).get(id),
  lock = (id, fn) => withOutputApprovalLock(env.STUDIO_MEDIA, id, fn),
  reservation = entry => readScheduleReservationLane(env, { content_profile_id: entry.profileId, platform: entry.row.platform }),
  atomic,
  sourceOk = () => studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env),
} = {}) {
  if (!sourceOk() || !env?.STUDIO_MEDIA) return { status: "unavailable", reason: "canonical_source_required", provider_calls: 0 };
  const nowMs = now();
  const held = await rest(expiredHoldQuery(nowMs));
  if (!Array.isArray(held) || held.length > 8) return { status: "unavailable", reason: "inventory_unverified", provider_calls: 0 };
  for (const item of held) {
    const booked = await tryBook(env, item?.airtable_record_id, { nowMs, rest, read, lock, reservation, atomic });
    if (booked?.ok) return {
      status: "reservation_committed", output_record_id: item.airtable_record_id, scheduled_for: booked.scheduled_for,
      provider_calls: 0, writes: booked.writes || 0, kind: booked.kind || "expired_hold",
    };
  }
  const chicago = await rest(chicagoPastDueMaeQuery(nowMs));
  if (!Array.isArray(chicago) || chicago.length > 15) return { status: "unavailable", reason: "inventory_unverified", provider_calls: 0 };
  // Owner-directed Chicago Past Due batch: book every exact fingerprint this tick
  // so Home clears in one %5 collector pass instead of staggered slots.
  const chicagoBatch = [];
  for (const item of chicago) {
    const booked = await tryBook(env, item?.airtable_record_id, { nowMs, rest, read, lock, reservation, atomic });
    if (booked?.ok) {
      chicagoBatch.push({
        output_record_id: item.airtable_record_id,
        scheduled_for: booked.scheduled_for,
        writes: booked.writes || 0,
      });
    }
  }
  if (chicagoBatch.length) {
    return {
      status: "reservation_committed",
      output_record_id: chicagoBatch[0].output_record_id,
      scheduled_for: chicagoBatch[0].scheduled_for,
      batch: chicagoBatch,
      provider_calls: 0,
      writes: chicagoBatch.reduce((sum, row) => sum + (row.writes || 0), 0),
      kind: "chicago_past_due_allowlist",
    };
  }
  const miami = await rest(miamiPastDueMaeQuery(nowMs));
  if (!Array.isArray(miami) || miami.length > 5) return { status: "unavailable", reason: "inventory_unverified", provider_calls: 0 };
  // Owner-directed Miami Past Due batch: book every exact fingerprint this tick
  // so Home clears in one %5 collector pass instead of five staggered slots.
  const miamiBatch = [];
  for (const item of miami) {
    const booked = await tryBook(env, item?.airtable_record_id, { nowMs, rest, read, lock, reservation, atomic });
    if (booked?.ok) {
      miamiBatch.push({
        output_record_id: item.airtable_record_id,
        scheduled_for: booked.scheduled_for,
        writes: booked.writes || 0,
      });
    }
  }
  if (miamiBatch.length) {
    return {
      status: "reservation_committed",
      output_record_id: miamiBatch[0].output_record_id,
      scheduled_for: miamiBatch[0].scheduled_for,
      batch: miamiBatch,
      provider_calls: 0,
      writes: miamiBatch.reduce((sum, row) => sum + (row.writes || 0), 0),
      kind: "miami_past_due_allowlist",
    };
  }
  const laMiami = await rest(laMiamiPastDueMaeQuery(nowMs));
  if (!Array.isArray(laMiami) || laMiami.length > 6) return { status: "unavailable", reason: "inventory_unverified", provider_calls: 0 };
  const laMiamiBatch = [];
  for (const item of laMiami) {
    const booked = await tryBook(env, item?.airtable_record_id, { nowMs, rest, read, lock, reservation, atomic });
    if (booked?.ok) {
      laMiamiBatch.push({
        output_record_id: item.airtable_record_id,
        scheduled_for: booked.scheduled_for,
        writes: booked.writes || 0,
      });
    }
  }
  if (laMiamiBatch.length) {
    return {
      status: "reservation_committed",
      output_record_id: laMiamiBatch[0].output_record_id,
      scheduled_for: laMiamiBatch[0].scheduled_for,
      batch: laMiamiBatch,
      provider_calls: 0,
      writes: laMiamiBatch.reduce((sum, row) => sum + (row.writes || 0), 0),
      kind: "la_miami_past_due_allowlist",
    };
  }
  const ambiguous = await rest(nycAmbiguousDispatchQuery(nowMs));
  if (!Array.isArray(ambiguous) || ambiguous.length > 10) return { status: "unavailable", reason: "inventory_unverified", provider_calls: 0 };
  for (const item of ambiguous) {
    const booked = await tryBook(env, item?.airtable_record_id, { nowMs, rest, read, lock, reservation, atomic });
    if (booked?.ok) return {
      status: "reservation_committed", output_record_id: item.airtable_record_id, scheduled_for: booked.scheduled_for,
      provider_calls: 0, writes: booked.writes || 0, kind: booked.kind || "ambiguous_dispatch_allowlist",
    };
  }
  // General calendar Past Due MAE: batch every recent tip without confirmed
  // remotes so Home clears in one %5 pass (virgin Stories, soft galleries,
  // stale error/webhook scratch). Soft-scratch still covers Factory-approved tips.
  const calendar = await rest(calendarPastDueMaeQuery(nowMs));
  if (!Array.isArray(calendar) || calendar.length > CALENDAR_PAST_DUE_BATCH_LIMIT) {
    return { status: "unavailable", reason: "inventory_unverified", provider_calls: 0 };
  }
  const calendarBatch = [];
  for (const item of calendar) {
    if (calendarBatch.length >= CALENDAR_PAST_DUE_COMMIT_LIMIT) break;
    const booked = await tryBook(env, item?.airtable_record_id, { nowMs, rest, read, lock, reservation, atomic });
    // Count only schedule moves. already_committed/writes=0 no-ops must not
    // fill the commit cap or dirty Home for the whole scan.
    if (booked?.ok && Number(booked.writes || 0) > 0 && booked.already_committed !== true) {
      calendarBatch.push({
        output_record_id: item.airtable_record_id,
        scheduled_for: booked.scheduled_for,
        writes: booked.writes || 0,
      });
    }
  }
  if (calendarBatch.length) {
    return {
      status: "reservation_committed",
      output_record_id: calendarBatch[0].output_record_id,
      scheduled_for: calendarBatch[0].scheduled_for,
      batch: calendarBatch,
      provider_calls: 0,
      writes: calendarBatch.reduce((sum, row) => sum + (row.writes || 0), 0),
      kind: "calendar_past_due_allowlist",
      commit_cap: CALENDAR_PAST_DUE_COMMIT_LIMIT,
    };
  }
  // Soft-scratch tips before galleries: attempt/dispatch stamps with no remotes
  // must leave Home Past Due via schedule-only MAE (Miami/NYC Stories + YT).
  const softScratch = await rest(softScratchTipQuery(nowMs));
  if (!Array.isArray(softScratch) || softScratch.length > 8) return { status: "unavailable", reason: "inventory_unverified", provider_calls: 0 };
  const softBatch = [];
  for (const item of softScratch) {
    if (softBatch.length >= CALENDAR_PAST_DUE_COMMIT_LIMIT) break;
    const booked = await tryBook(env, item?.airtable_record_id, { nowMs, rest, read, lock, reservation, atomic });
    if (booked?.ok && Number(booked.writes || 0) > 0 && booked.already_committed !== true) {
      softBatch.push({
        output_record_id: item.airtable_record_id,
        scheduled_for: booked.scheduled_for,
        writes: booked.writes || 0,
      });
    }
  }
  if (softBatch.length) {
    return {
      status: "reservation_committed",
      output_record_id: softBatch[0].output_record_id,
      scheduled_for: softBatch[0].scheduled_for,
      batch: softBatch,
      provider_calls: 0,
      writes: softBatch.reduce((sum, row) => sum + (row.writes || 0), 0),
      kind: "soft_scratch_tip",
      commit_cap: CALENDAR_PAST_DUE_COMMIT_LIMIT,
    };
  }
  const galleries = await rest(unreservedGalleryQuery(nowMs));
  if (!Array.isArray(galleries) || galleries.length > 8) return { status: "unavailable", reason: "inventory_unverified", provider_calls: 0 };
  for (const item of galleries) {
    const booked = await tryBook(env, item?.airtable_record_id, { nowMs, rest, read, lock, reservation, atomic });
    if (booked?.ok) return {
      status: "reservation_committed", output_record_id: item.airtable_record_id, scheduled_for: booked.scheduled_for,
      provider_calls: 0, writes: booked.writes || 0, kind: booked.kind || "unreserved",
    };
  }
  return {
    status: "no_expired_hold",
    inspected: held.length + chicago.length + miami.length + laMiami.length + ambiguous.length
      + calendar.length + softScratch.length + galleries.length,
    held: held.length,
    chicago: chicago.length,
    miami: miami.length,
    la_miami: laMiami.length,
    ambiguous: ambiguous.length,
    calendar: calendar.length,
    soft_scratch: softScratch.length,
    galleries: galleries.length,
    provider_calls: 0,
  };
}
