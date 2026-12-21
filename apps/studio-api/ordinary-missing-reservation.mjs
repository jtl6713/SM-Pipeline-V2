/**
 * Ordinary authenticated first-sends can be approved onto a calendar date
 * without a committed schedule reservation. The publisher then refuses the
 * empty ring and the date expires. This path books the next verified future
 * slot and commits that reservation. It never calls a provider.
 */
import { freshVideoEntryGate } from "./staged-fresh-video-policy.mjs";
import { exactOriginalScheduledHold } from "./approved-publish-flow.mjs";
import { maeNormalizeTimeZone, maeScheduleNextSlot, maeIsBlackoutLocalTime, maeScheduleConflicts, MAE_SUGGEST_HORIZON_DAYS, MAE_SUGGEST_LEAD_MS } from "./mae-schedule.mjs";
import { runAtomicScheduleTransaction } from "./schedule-reservation-transaction.mjs";
import { HISTORICAL_RECEIPT } from "./historical-backlog-mae.mjs";
import { NYC_AMBIGUOUS_DISPATCH_RECEIPT, nycAmbiguousDispatchEvidence } from "./nyc-ambiguous-dispatch-mae.mjs";
import { MIAMI_PAST_DUE_RECEIPT, miamiPastDueMaeEvidence } from "./miami-past-due-mae.mjs";
import { CHICAGO_PAST_DUE_RECEIPT, chicagoPastDueMaeEvidence } from "./chicago-past-due-mae.mjs";
import { LA_MIAMI_PAST_DUE_IDS, LA_MIAMI_PAST_DUE_RECEIPT, laMiamiPastDueMaeEvidence } from "./la-miami-past-due-mae.mjs";
import {
  CALENDAR_PAST_DUE_RECEIPT,
  CALENDAR_PAST_DUE_HORIZON_DAYS,
  CALENDAR_PAST_DUE_LEAD_MS,
  CALENDAR_PAST_DUE_LOOKBACK_MS,
  CALENDAR_PAST_DUE_IMMEDIATE_OFFSET_MS,
  calendarPastDueMaeEvidence,
  finishedVideoPublishNow,
} from "./calendar-past-due-mae.mjs";
import { recordMaeCapacityExhaustion } from "./mae-capacity-signal.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i;
const RECORD = /^rec[A-Za-z0-9]{14}$/;

export function ordinaryMissingReservationEligible(entry, lane, nowMs = Date.now()) {
  if (finishedVideoPublishNow(entry)) return { ok: false, reason: "finished_publish_now_never_future_mae" };
  const gate = freshVideoEntryGate(entry, nowMs);
  if (!gate.ok || gate.ordinaryVideo !== true) return { ok: false, reason: "not_ordinary_first_send" };
  const row = entry?.row;
  if (!row || !UUID.test(String(row.id || "")) || !RECORD.test(String(row.airtable_record_id || "")))
    return { ok: false, reason: "identity_unverified" };
  if (!UUID.test(String(entry.profileUuid || "")) || !RECORD.test(String(entry.profileId || "")))
    return { ok: false, reason: "identity_unverified" };
  if (!row.updated_at || !Number.isFinite(Date.parse(String(row.scheduled_post_date || ""))))
    return { ok: false, reason: "identity_unverified" };
  if (!lane || lane.ok !== true || lane.bypass || lane.quarantine || lane.lock?.owner_operation_id)
    return { ok: false, reason: "reservation_lane_unverified" };
  if (lane.lane?.content_profile_id !== entry.profileId || lane.lane?.platform !== String(row.platform || "").toLowerCase())
    return { ok: false, reason: "reservation_lane_unverified" };
  if (!Array.isArray(lane.recent_reservations)) return { ok: false, reason: "reservation_lane_unverified" };
  if (lane.recent_reservations.some(item => item?.platform_output_record_id === row.airtable_record_id))
    return { ok: false, reason: "reservation_present" };
  return { ok: true, due: gate.due };
}

const REMOTE_FIELDS = [
  "Platform_Post_ID", "Platform_Media_ID", "YouTube_Video_ID", "YouTube_Upload_Job_ID",
  "IG_Carousel_Parent_Container_ID", "IG_Carousel_Published_Media_ID",
  "IG_Story_Container_ID", "IG_Story_Post_ID", "Instagram_Reel_Container_ID",
  "TikTok_Draft_Publish_ID", "FB_Slideshow_Meta_Video_ID",
];
const HOLD_NOTE = /^(?:(?:overdue-rescue|reconcile):\s*)*(?:held until (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z)|skipped:\s*scheduled-hold\b)/i;
const PROVIDER_NOTE = /webhook\s*=|dispatch failed\b|graph_create_failed|^\s*accepted:|\btarget=/i;
const GALLERY_TYPES = new Set(["Instagram Carousel", "Facebook Photo Set"]);
const VIDEO_TYPES = new Set(["Facebook Reel", "Facebook Story", "Instagram Reel", "Instagram Story", "YouTube Short", "YouTube Longform"]);

function present(value) {
  return value != null && String(value).trim() !== "";
}
function bagOf(entry) {
  const bag = entry?.row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? bag : {};
}
/** Healed Facebook Reels with a public CDN MP4 are FBS3-ready. Demoting
 * Video Ready back to Ready to Render parks Home Past Due (Chicago 9109). */
function facebookReelKeepsLocalVideoReady(entry) {
  const row = entry?.row || {};
  if (String(row.platform_output_type || "") !== "Facebook Reel") return false;
  const bag = bagOf(entry);
  const fields = entry?.record?.fields || {};
  if (present(bag.FB_Slideshow_Meta_Video_ID) || present(fields.FB_Slideshow_Meta_Video_ID)) return false;
  const status = String(fields.FB_Slideshow_Status || bag.FB_Slideshow_Status || "").trim();
  const publicUrl = String(
    fields.FB_Slideshow_Public_URL || bag.FB_Slideshow_Public_URL
    || row.publish_asset_url || fields.Publish_Asset_URL || bag.Publish_Asset_URL || "",
  ).trim();
  return status === "Video Ready" && /^https:\/\/media\.chicagoshining\.com\//i.test(publicUrl);
}
function noteOf(entry) {
  return String(entry?.record?.fields?.Studio_Publish_Dispatch_Note || bagOf(entry).Studio_Publish_Dispatch_Note || "").trim();
}
function countOf(entry, name) {
  const bag = bagOf(entry);
  const fields = entry?.record?.fields || {};
  return Number(fields[name] ?? bag[name] ?? 0) || 0;
}
const LOCK_FIELDS = [
  "Publish_Locked_By", "Publish_Locked_At", "IG_Story_Locked_By", "IG_Story_Locked_At",
];

/** Live/remote/error/lock evidence — never auto-MAE these as soft scratch. */
function hardRemoteEvidence(entry) {
  const row = entry?.row || {};
  const fields = entry?.record?.fields || {};
  const bag = bagOf(entry);
  if (REMOTE_FIELDS.some(name => present(fields[name]) || present(bag[name]))) return true;
  if (row.published_at || row.platform_post_url || fields.Published_At || fields.Platform_Post_URL) return true;
  if (row.platform_publish_response && Object.keys(row.platform_publish_response).length) return true;
  if (present(fields.Publish_Error_Stage) || present(bag.Publish_Error_Stage)) return true;
  if (present(fields.Publish_Error_Message) || present(bag.Publish_Error_Message)) return true;
  if (LOCK_FIELDS.some(name => present(fields[name]) || present(bag[name]))) return true;
  const status = String(row.publish_status || fields.Publish_Status || "");
  if (/published|posted|failed|publishing/i.test(status)) return true;
  return false;
}

function providerEvidence(entry) {
  if (hardRemoteEvidence(entry)) return true;
  if (countOf(entry, "Publish_Attempt_Count") !== 0) return true;
  return false;
}

/** Publisher skip that is schedule-only (not a Graph/webhook attempt). */
const YOUTUBE_HANDOFF_SKIP = /^skipped:\s*youtube_handoff_not_due\b/i;

/**
 * #4038: Past Due tip with soft attempt/dispatch stamps and no remotes.
 * Schedule-only MAE (clears soft scratch) — never provider replay.
 * Proven Home tip set: Miami 7265 Story (`held until` expired) + 7198 YT
 * (`skipped: youtube_handoff_not_due`); NYC 7697 Story + 7702 YT.
 */
export function softScratchTipEvidence(entry, nowMs = Date.now()) {
  const row = entry?.row;
  if (!row || !VIDEO_TYPES.has(row.platform_output_type)) return false;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || !Number.isFinite(nowMs) || due > nowMs) return false;
  // Bound recovery to the calendar Past Due lookback (matches Home MAE query).
  if (nowMs - due > CALENDAR_PAST_DUE_LOOKBACK_MS) return false;
  if (hardRemoteEvidence(entry)) return false;
  const note = noteOf(entry);
  if (PROVIDER_NOTE.test(note)) return false;
  const attempts = countOf(entry, "Publish_Attempt_Count");
  if (attempts < 0 || attempts > 3) return false;
  const dispatchCount = countOf(entry, "Studio_Publish_Dispatch_Count");
  const dispatchAt = entry?.record?.fields?.Studio_Publish_Dispatch_At || bagOf(entry).Studio_Publish_Dispatch_At;
  if (HOLD_NOTE.test(note)) {
    // Open scheduled-hold must stay held. Expired held-until with Publish_Attempt
    // stamps (Stories 7265/7697) is soft-scratch MAE; virgin expired holds
    // (dispatch-count-only helper stamps) stay on the expired_hold path.
    const hold = HOLD_NOTE.exec(note);
    const heldAt = hold?.[1] ? Date.parse(hold[1]) : due;
    if (!Number.isFinite(heldAt) || heldAt > nowMs) return false;
    return attempts > 0;
  }
  if (YOUTUBE_HANDOFF_SKIP.test(note)) return true;
  if (attempts === 0 && dispatchCount === 0 && !note && !present(dispatchAt)) return false;
  return true;
}
function authenticatedReceipt(entry) {
  const receipt = entry?.record?.fields?.SM_Factory_Supabase_Approval_Receipt || bagOf(entry).SM_Factory_Supabase_Approval_Receipt;
  return receipt && typeof receipt === "object" ? receipt : null;
}

/** A prior committed historical MAE booking is not a fabricated approval. */
export function committedHistoricalMaeReceipt(entry) {
  const row = entry?.row;
  const hist = entry?.record?.fields?.[HISTORICAL_RECEIPT] || bagOf(entry)[HISTORICAL_RECEIPT];
  if (!row || !hist || typeof hist !== "object" || hist.state !== "committed") return null;
  if (hist.output_record_id !== row.airtable_record_id || hist.profile_record_id !== entry.profileId) return null;
  if (String(hist.platform || "") !== String(row.platform || "")) return null;
  if (String(hist.output_type || "") !== String(row.platform_output_type || "")) return null;
  if (Date.parse(String(hist.scheduled_for || "")) !== Date.parse(String(row.scheduled_post_date || ""))) return null;
  return hist;
}

function missApproval(entry, { allowHistorical = false } = {}) {
  const factory = authenticatedReceipt(entry);
  if (factory) return { kind: "factory", receipt: factory };
  if (!allowHistorical) return null;
  const historical = committedHistoricalMaeReceipt(entry);
  return historical ? { kind: "historical", receipt: historical } : null;
}

/** A real provider-facing note is not a schedule miss. Resending it can duplicate a post. */
export function scheduleMissClass(entry, nowMs = Date.now()) {
  const row = entry?.row;
  const note = noteOf(entry);
  if (!row || !UUID.test(String(row.id || "")) || !RECORD.test(String(row.airtable_record_id || "")))
    return { ok: false, reason: "identity_unverified" };
  if (!UUID.test(String(entry.profileUuid || "")) || !RECORD.test(String(entry.profileId || "")))
    return { ok: false, reason: "identity_unverified" };
  if (!row.updated_at || !Number.isFinite(Date.parse(String(row.scheduled_post_date || ""))))
    return { ok: false, reason: "identity_unverified" };
  const due = Date.parse(String(row.scheduled_post_date));
  if (!Number.isFinite(nowMs) || due > nowMs) return { ok: false, reason: "not_due" };
  // Explicit finished-video immediate intent takes priority over every future
  // MAE fallback. Only the existing no-remote, healthy calendar proof can rearm.
  if (finishedVideoPublishNow(entry)) {
    const proof = calendarPastDueMaeEvidence(entry, nowMs);
    return proof?.immediate_publish === true
      ? { ok: true, kind: "calendar_past_due_allowlist", due, approval: proof }
      : { ok: false, reason: "finished_publish_now_preserve_native_lifecycle" };
  }
  // Owner-directed exact allowlists run before the generic hold/provider gate so
  // released Metromover authority text, Publishing-stuck Little Havana, the
  // Chicago overdue-rescue skip batch, and exact rate-limit webhook-FAILED
  // fingerprints can MAE-reschedule without provider replay.
  const chicago = chicagoPastDueMaeEvidence(entry, nowMs);
  if (chicago) {
    return { ok: true, kind: "chicago_past_due_allowlist", due, approval: chicago };
  }
  const laMiami = laMiamiPastDueMaeEvidence(entry, nowMs);
  if (laMiami) {
    return { ok: true, kind: "la_miami_past_due_allowlist", due, approval: laMiami };
  }
  const miami = miamiPastDueMaeEvidence(entry, nowMs);
  if (miami) {
    return { ok: true, kind: "miami_past_due_allowlist", due, approval: miami };
  }
  const allowlisted = nycAmbiguousDispatchEvidence(entry, nowMs);
  if (allowlisted) {
    return { ok: true, kind: "ambiguous_dispatch_allowlist", due, approval: allowlisted };
  }
  // #3096: these two expired legacy alias bookings belong exclusively to
  // the audited gallery reconciliation/qualification path — never calendar MAE.
  if (["recbzkRN1wyWoBjOn", "recpycdsTXLBTD5s6"].includes(row.airtable_record_id)
      && GALLERY_TYPES.has(row.platform_output_type)) {
    return { ok: false, reason: "exact_gallery_recovery_owner" };
  }
  // General calendar Past Due MAE: virgin tips, soft galleries, stale error
  // stages / webhook notes with no confirmed remotes. Exact allowlists above
  // keep their fingerprints; this catches the rest without Factory receipts.
  const calendar = calendarPastDueMaeEvidence(entry, nowMs);
  if (calendar) {
    return { ok: true, kind: "calendar_past_due_allowlist", due, approval: calendar };
  }
  // Soft-scratch tips before the hard provider gate: attempt/dispatch stamps
  // alone must not trap Home Past Due when there is no remote/container.
  if (softScratchTipEvidence(entry, nowMs)) {
    if (row.do_not_publish !== false || row.auto_publish_enabled !== true
        || row.publish_method !== "Automated" || row.review_status !== "Approved"
        || row.output_status !== "Approved for Publishing" || row.publish_hold_reason) {
      return { ok: false, reason: "provider_attempt_requires_reconciliation" };
    }
    const approval = missApproval(entry, { allowHistorical: true });
    if (!approval) return { ok: false, reason: "approval_unverified" };
    return { ok: true, kind: "soft_scratch_tip", due, approval };
  }
  if (PROVIDER_NOTE.test(note)) return { ok: false, reason: "provider_attempt_requires_reconciliation" };
  if (providerEvidence(entry) || row.do_not_publish !== false || row.auto_publish_enabled !== true
      || row.publish_method !== "Automated" || row.review_status !== "Approved"
      || row.output_status !== "Approved for Publishing" || row.publish_hold_reason)
    return { ok: false, reason: "provider_attempt_requires_reconciliation" };
  const hold = HOLD_NOTE.exec(note);
  if (hold) {
    if (exactOriginalScheduledHold(entry.record)) return { ok: false, reason: "audited_hold_unchanged" };
    const heldAt = hold[1] ? Date.parse(hold[1]) : due;
    if (!Number.isFinite(heldAt) || heldAt > nowMs) return { ok: false, reason: "hold_still_open" };
    if (countOf(entry, "Studio_Publish_Dispatch_Count") > 1) return { ok: false, reason: "provider_attempt_requires_reconciliation" };
    if (![...VIDEO_TYPES, ...GALLERY_TYPES].includes(row.platform_output_type))
      return { ok: false, reason: "unsupported_output_type" };
    const approval = missApproval(entry, { allowHistorical: true });
    if (!approval) return { ok: false, reason: "approval_unverified" };
    return { ok: true, kind: "expired_hold", due, approval };
  }
  // #3096: these two expired legacy alias bookings belong exclusively to
  // the audited gallery reconciliation/qualification path. The ordinary
  // gallery-unreserved move otherwise repeatedly re-quarantines the lane.
  if (["recbzkRN1wyWoBjOn","recpycdsTXLBTD5s6"].includes(row.airtable_record_id)
      && GALLERY_TYPES.has(row.platform_output_type))
    return { ok: false, reason: "exact_gallery_recovery_owner" };
  if (note || countOf(entry, "Studio_Publish_Dispatch_Count") !== 0)
    return { ok: false, reason: "provider_attempt_requires_reconciliation" };
  if (!GALLERY_TYPES.has(row.platform_output_type) || row.render_status !== "Native Photo Route")
    return { ok: false, reason: "not_gallery_first_send" };
  const approval = missApproval(entry);
  if (!approval) return { ok: false, reason: "approval_unverified" };
  return { ok: true, kind: "gallery_unreserved", due, approval };
}

async function futureOccupancy(rest, entry, nowMs, horizonDays = MAE_SUGGEST_HORIZON_DAYS) {
  const days = Number.isInteger(horizonDays) && horizonDays > 0 ? horizonDays : MAE_SUGGEST_HORIZON_DAYS;
  const until = new Date(nowMs + (days + 2) * 86400000).toISOString();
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

function nextSlot(entry, nowMs, occupied, timeZone, {
  horizonDays = MAE_SUGGEST_HORIZON_DAYS,
  leadMs = MAE_SUGGEST_LEAD_MS,
} = {}) {
  const days = Number.isInteger(horizonDays) && horizonDays > 0 ? horizonDays : MAE_SUGGEST_HORIZON_DAYS;
  const lead = Number.isFinite(leadMs) && leadMs > 0 ? leadMs : MAE_SUGGEST_LEAD_MS;
  const slot = maeScheduleNextSlot({
    timeZone, now: new Date(nowMs), horizonDays: days,
    laneOccupiedMs: occupied, platformOccupiedMs: occupied, leadMs: lead,
  });
  const at = Date.parse(String(slot.iso || ""));
  if (!slot.ok || !Number.isFinite(at) || at <= nowMs + lead) {
    const error = new Error("ordinary_missing_reservation_no_slot");
    error.code = slot.capacity ? "mae_capacity_exhausted" : "ordinary_missing_reservation_no_slot";
    error.capacity = slot.capacity === true;
    error.horizonDays = days;
    error.occupiedCount = Array.isArray(occupied) ? occupied.length : null;
    throw error;
  }
  return new Date(at).toISOString();
}


/** Exact second-miss companion booking; only the validated main is exempt
 * from the normal platform gap. Use fresh occupancy around the main even
 * when it is beyond the ordinary 30-day suggestions window (90-day cap).
 */
export async function planRepeatStoryCompanion(entry, receipt, rest, occupiedReservations, nowMs, zone) {
  const rid="rechL1SjXCqTUQRzT", row=entry.row;
  if (row.airtable_record_id!=="reczrPYhxyLKkip6k" || receipt.companion_record_id!==rid)
    throw new Error("repeat_story_identity_unverified");
  const mainRows=await rest("platform_outputs?airtable_record_id=eq."+rid+"&select=airtable_record_id,content_profile_id,content_item_airtable_id,platform,platform_output_type,scheduled_post_date,studio_scheduled_at,output_status,review_status,publish_status,publish_method,do_not_publish,auto_publish_enabled,published_at,platform_post_url,publish_hold_reason,publish_hold_set_at,error_messages&limit=2");
  const main=Array.isArray(mainRows)&&mainRows.length===1?mainRows[0]:null;
  const proof=main?.error_messages?.Studio_3096_Historical_MAE_Receipt;
  const parentMs=Date.parse(String(main?.scheduled_post_date||"")), candidate=parentMs+600000;
  if (!main||main.airtable_record_id!==rid||main.content_profile_id!==entry.profileUuid||
      main.content_item_airtable_id!==row.content_item_airtable_id||main.platform!=="Instagram"||
      main.platform_output_type!=="Instagram Reel"||main.review_status!=="Approved"||
      main.output_status!=="Approved for Publishing"||main.publish_method!=="Automated"||
      main.auto_publish_enabled!==true||main.do_not_publish!==false||main.publish_hold_reason||main.publish_hold_set_at||
      main.published_at||main.platform_post_url||!["Ready to Schedule","Ready to Publish"].includes(main.publish_status)||
      !Number.isFinite(parentMs)||parentMs!==Date.parse(main.studio_scheduled_at)||
      proof?.state!=="committed"||proof.output_record_id!==rid||proof.profile_record_id!==entry.profileId||
      parentMs!==Date.parse(proof.scheduled_for)||candidate<=nowMs+MAE_SUGGEST_LEAD_MS||
      candidate>nowMs+90*86400000||maeIsBlackoutLocalTime(candidate,zone))
    throw new Error("repeat_story_companion_unverified");
  const min=new Date(candidate-90*60000).toISOString(),max=new Date(candidate+90*60000).toISOString();
  const near=await rest("platform_outputs?content_profile_id=eq."+encodeURIComponent(entry.profileUuid)+
    "&platform=eq.Instagram&scheduled_post_date=gte."+encodeURIComponent(min)+
    "&scheduled_post_date=lte."+encodeURIComponent(max)+"&select=airtable_record_id,scheduled_post_date&limit=500");
  if(!Array.isArray(near)||near.length>=500||!Array.isArray(occupiedReservations))
    throw new Error("repeat_story_occupancy_unverified");
  const busy=[];
  for(const x of near) {
    if(x.airtable_record_id===rid||x.airtable_record_id===row.airtable_record_id)continue;
    const at=Date.parse(x.scheduled_post_date);
    if(!Number.isFinite(at))throw new Error("repeat_story_occupancy_unverified");
    busy.push(at);
  }
  for(const x of occupiedReservations){
    if(x.platform_output_record_id===row.airtable_record_id)continue;
    if(x.platform_output_record_id===rid&&Date.parse(x.scheduled_iso)===parentMs)continue;
    const at=Date.parse(x.scheduled_iso);
    if(Number.isFinite(at))busy.push(at);
  }
  if(maeScheduleConflicts(candidate,busy))throw new Error("repeat_story_companion_conflict");
  return new Date(candidate).toISOString();
}

function laneReady(entry, lane, dueMs, { replaceMine = false } = {}) {
  const row = entry?.row;
  // A released lock object is idle evidence. Only a live owner blocks, matching
  // the other MAE reservation preflights.
  if (!lane || lane.ok !== true || lane.bypass || lane.quarantine || lane.lock?.owner_operation_id)
    return false;
  if (lane.lane?.content_profile_id !== entry.profileId || lane.lane?.platform !== String(row.platform || "").toLowerCase())
    return false;
  if (!Array.isArray(lane.recent_reservations)) return false;
  const mine = lane.recent_reservations.filter(item => item?.platform_output_record_id === row.airtable_record_id);
  // Exact allowlists may replace any prior reservation for this output so a
  // half-committed future orphan cannot park Past Due forever. Ordinary misses
  // still only replace an exact booking for the missed due slot.
  if (replaceMine) return true;
  return mine.every(item => Date.parse(String(item?.scheduled_iso || "")) === dueMs);
}

/**
 * Reservation already committed for an immediate calendar tip, but write() never
 * ran — soft scratch / missing calendar receipt still block assessFresh.
 * Bag-only CAS patch; never moves scheduled_post_date or calls a provider.
 */
async function alignCalendarPastDueAlreadyCommitted(env, entry, {
  scheduledFor, nowMs, rest, zone, receipt, clearStaleRemotes, resetPublishStatus,
}) {
  const row = entry?.row;
  if (!row || typeof rest !== "function" || !RECORD.test(String(row.airtable_record_id || ""))) {
    return { ok: false, writes: 0 };
  }
  const dueMs = Date.parse(String(row.scheduled_post_date || ""));
  const targetMs = Date.parse(String(scheduledFor || ""));
  if (!Number.isFinite(dueMs) || !Number.isFinite(targetMs)) return { ok: false, writes: 0 };
  // Due must already match the committed immediate reservation (± a few seconds).
  if (Math.abs(dueMs - targetMs) > 10_000) return { ok: false, writes: 0 };

  const prior = bagOf(entry)[CALENDAR_PAST_DUE_RECEIPT];
  const priorFactory = bagOf(entry).SM_Factory_Supabase_Approval_Receipt
    || entry?.record?.fields?.SM_Factory_Supabase_Approval_Receipt;
  const soft = hasSoftScratchLocal(entry);
  const receiptAligned = prior?.state === "committed"
    && Date.parse(String(prior.scheduled_for || "")) === dueMs
    && prior.output_record_id === row.airtable_record_id;
  const factoryAligned = !(priorFactory && typeof priorFactory === "object")
    || Date.parse(String(priorFactory.scheduled_for || "")) === dueMs;
  const immediateFinished = finishedVideoPublishNow(entry);
  const statusAligned = !immediateFinished || row.publish_status === "Ready to Publish";
  if (receiptAligned && factoryAligned && !soft && statusAligned) return { ok: true, writes: 0 };

  const bag = {
    ...bagOf(entry),
    [CALENDAR_PAST_DUE_RECEIPT]: {
      ...receipt,
      state: "committed",
      scheduled_for: scheduledFor,
      time_zone: zone,
      planned_at: new Date(nowMs).toISOString(),
      soft_aligned_after_already_committed: true,
    },
    Studio_Publish_Dispatch_Note: "",
    Studio_Publish_Dispatch_Count: 0,
    Studio_Publish_Dispatch_At: "",
    ...(priorFactory && typeof priorFactory === "object"
      ? {
        SM_Factory_Supabase_Approval_Receipt: {
          ...priorFactory,
          scheduled_for: scheduledFor,
          scheduled_timezone: zone,
          scheduled: true,
        },
      }
      : {}),
    ...(clearStaleRemotes ? {
      Platform_Media_ID: "",
      Publish_Error_Stage: "",
      Publish_Error_Message: "",
      Publish_Attempt_Count: 0,
      FB_Photo_IDs_JSON: "",
      FB_Photo_Count: 0,
      FB_Last_Checked_At: "",
      FB_Slideshow_Attempt_Count: 0,
      FB_Slideshow_Error_Message: "",
      ...(row.platform_output_type === "Facebook Reel"
        && !present(bagOf(entry).FB_Slideshow_Meta_Video_ID)
        && !present(entry?.record?.fields?.FB_Slideshow_Meta_Video_ID)
        && !facebookReelKeepsLocalVideoReady(entry)
        ? { FB_Slideshow_Status: "Ready to Render" } : {}),
      IG_Story_Container_ID: "",
      IG_Story_Post_ID: "",
      IG_Story_Status: "",
      IG_Story_Attempt_Count: 0,
      IG_Story_Last_Attempt_At: "",
      IG_Story_Response_JSON: "",
      IG_Story_Locked_At: "",
      IG_Story_Locked_By: "",
      IG_Carousel_Error_Stage: "",
      IG_Carousel_Error_Message: "",
      Publish_Locked_By: "",
      Publish_Locked_At: "",
    } : {}),
  };
  const galleryImmediate = GALLERY_TYPES.has(String(row.platform_output_type || "")) || immediateFinished;
  const body = {
    updated_at: new Date().toISOString(),
    error_messages: bag,
    ...(resetPublishStatus
      ? { publish_status: galleryImmediate ? "Ready to Publish" : "Ready to Schedule" }
      : {}),
    // Match the normal calendar commit for a finished Reel: its stale column
    // must not prevent native dispatch after the already-committed repair.
    ...(immediateFinished && clearStaleRemotes && row.platform_output_type === "Facebook Reel"
      ? { fb_publish_status: "Ready for Assets" } : {}),
  };
  const selector = "platform_outputs?id=eq." + encodeURIComponent(row.id)
    + "&airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id)
    + "&updated_at=eq." + encodeURIComponent(row.updated_at)
    + "&scheduled_post_date=eq." + encodeURIComponent(row.scheduled_post_date)
    + "&published_at=is.null&platform_post_url=is.null&do_not_publish=eq.false"
    + "&auto_publish_enabled=eq.true&publish_method=eq.Automated"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&publish_hold_set_at=is.null&test_run_id=is.null";
  try {
    const updated = await rest(selector, {
      method: "PATCH", body, headers: { Prefer: "return=representation" },
    });
    if (!Array.isArray(updated) || updated.length !== 1) return { ok: false, writes: 0 };
    return { ok: true, writes: 1 };
  } catch {
    return { ok: false, writes: 0 };
  }
}

function hasSoftScratchLocal(entry) {
  const fields = entry?.record?.fields || {};
  const bag = bagOf(entry);
  const softKeys = [
    "Publish_Error_Stage", "Publish_Error_Message",
    "IG_Story_Status", "IG_Story_Response_JSON",
    "IG_Story_Locked_By", "IG_Story_Locked_At",
    "IG_Story_Attempt_Count", "IG_Story_Last_Attempt_At", "IG_Story_Container_ID", "IG_Story_Post_ID",
    "IG_Carousel_Error_Stage", "IG_Carousel_Error_Message",
    "Publish_Locked_By", "Publish_Locked_At",
    "FB_Last_Checked_At", "FB_Slideshow_Attempt_Count", "FB_Slideshow_Error_Message",
    "Platform_Media_ID",
    "Studio_Publish_Dispatch_Note", "Studio_Publish_Dispatch_At",
  ];
  if (softKeys.some((name) => present(fields[name]) || present(bag[name]))) return true;
  if (Number(fields.Publish_Attempt_Count ?? bag.Publish_Attempt_Count ?? 0) > 0) return true;
  if (Number(fields.Studio_Publish_Dispatch_Count ?? bag.Studio_Publish_Dispatch_Count ?? 0) > 0) return true;
  return false;
}

async function bookNextSlot(env, entry, lane, {
  nowMs, rest, atomic, timeZone, dueMs, operationId, clearHold, approval,
  clearSoftScratch = false,
}) {
  const row = entry.row;
  const zone = maeNormalizeTimeZone(timeZone || entry.profileTimeZone);
  const proof = approval?.receipt && (approval.kind === "factory" || approval.kind === "historical"
    || approval.kind === "allowlisted" || approval.kind === "miami_allowlisted"
    || approval.kind === "chicago_allowlisted" || approval.kind === "la_miami_allowlisted"
    || approval.kind === "calendar_allowlisted")
    ? approval
    : null;
  const replaceMine = proof?.kind === "allowlisted" || proof?.kind === "miami_allowlisted"
    || proof?.kind === "chicago_allowlisted" || proof?.kind === "la_miami_allowlisted"
    || proof?.kind === "calendar_allowlisted"
    || clearSoftScratch === true;
  if (!laneReady(entry, lane, dueMs, { replaceMine }) || typeof rest !== "function" || typeof atomic !== "function")
    return { ok: false, reason: "reservation_lane_unverified", provider_calls: 0, writes: 0 };
  if (!proof) return { ok: false, reason: "approval_unverified", provider_calls: 0, writes: 0 };
  const receipt = proof.receipt;
  const clearDispatch = clearHold || proof.kind === "allowlisted" || proof.kind === "miami_allowlisted"
    || proof.kind === "chicago_allowlisted" || proof.kind === "la_miami_allowlisted"
    || proof.kind === "calendar_allowlisted";
  const clearStaleHold = proof.kind === "miami_allowlisted" && proof.clear_stale_hold === true;
  const clearStaleRemotes = ((proof.kind === "chicago_allowlisted" || proof.kind === "la_miami_allowlisted"
    || proof.kind === "calendar_allowlisted")
    && proof.clear_stale_remotes === true) || clearSoftScratch === true;
  const resetPublishStatus = (proof.kind === "miami_allowlisted" || proof.kind === "chicago_allowlisted"
    || proof.kind === "la_miami_allowlisted" || proof.kind === "calendar_allowlisted")
    && proof.reset_publish_status === true;
  const immediatePublish = proof.immediate_publish === true || receipt.immediate_publish === true;
  const immediateFinished = finishedVideoPublishNow(entry);
  if (immediateFinished && (!immediatePublish || proof.kind !== "calendar_allowlisted")) {
    return { ok: false, reason: "finished_publish_now_never_future_mae", provider_calls: 0, writes: 0 };
  }
  const planHorizonDays = Number.isInteger(proof.horizonDays) && proof.horizonDays > 0
    ? proof.horizonDays
    : (proof.kind === "calendar_allowlisted" || proof.kind === "la_miami_allowlisted"
      || proof.kind === "chicago_allowlisted" || proof.kind === "miami_allowlisted"
      ? CALENDAR_PAST_DUE_HORIZON_DAYS
      : MAE_SUGGEST_HORIZON_DAYS);
  const planLeadMs = immediatePublish
    ? 0
    : (Number.isFinite(proof.leadMs) && proof.leadMs > 0
      ? proof.leadMs
      : (proof.kind === "calendar_allowlisted" ? CALENDAR_PAST_DUE_LEAD_MS : MAE_SUGGEST_LEAD_MS));
  let selected = "";
  try {
    const result = await atomic(env, {
      content_profile_id: entry.profileId,
      platform: row.platform,
      output_type: row.platform_output_type,
      platform_output_record_id: row.airtable_record_id,
      content_item_id: row.content_item_airtable_id || null,
      operation_id: operationId,
    }, {
      legacy() { throw new Error("schedule_miss_lane_required"); },
      async plan({ occupied_reservations = [] }) {
        if (proof.repeat_companion === true) {
          selected=await planRepeatStoryCompanion(entry,receipt,rest,occupied_reservations,nowMs,zone);
          return {action:"move",previousIso:String(row.scheduled_post_date),selectedIso:selected};
        }
        // Healthy Past Due tips publish immediately — do not park them months out.
        if (immediatePublish) {
          selected = new Date(nowMs - CALENDAR_PAST_DUE_IMMEDIATE_OFFSET_MS).toISOString();
          if (Date.parse(selected) === dueMs) {
            selected = new Date(nowMs - CALENDAR_PAST_DUE_IMMEDIATE_OFFSET_MS - 1000).toISOString();
          }
          return { action: "move", previousIso: String(row.scheduled_post_date), selectedIso: selected };
        }
        const occupied = await futureOccupancy(rest, entry, nowMs, planHorizonDays);
        for (const reservation of occupied_reservations) {
          const at = Date.parse(String(reservation?.scheduled_iso || ""));
          if (Number.isFinite(at)) occupied.push(at);
        }
        selected = nextSlot(entry, nowMs, occupied, zone, {
          horizonDays: planHorizonDays,
          leadMs: planLeadMs,
        });
        if (Date.parse(selected) === dueMs) throw new Error("schedule_miss_no_slot");
        return { action: "move", previousIso: String(row.scheduled_post_date), selectedIso: selected };
      },
      async write(plan, { signal } = {}) {
        const priorFactory = bagOf(entry).SM_Factory_Supabase_Approval_Receipt
          || entry?.record?.fields?.SM_Factory_Supabase_Approval_Receipt;
        const bag = {
          ...bagOf(entry),
          ...(proof.kind === "factory"
            ? {
              SM_Factory_Supabase_Approval_Receipt: {
                ...receipt, scheduled_for: plan.selectedIso, scheduled_timezone: zone,
              },
            }
            : proof.kind === "historical"
              ? {
                [HISTORICAL_RECEIPT]: {
                  ...receipt, scheduled_for: plan.selectedIso, time_zone: zone,
                  planned_at: new Date(nowMs).toISOString(),
                },
              }
              : proof.kind === "miami_allowlisted"
                ? {
                  [MIAMI_PAST_DUE_RECEIPT]: {
                    ...receipt,
                    state: "committed",
                    scheduled_for: plan.selectedIso,
                    time_zone: zone,
                    planned_at: new Date(nowMs).toISOString(),
                  },
                  ...(priorFactory && typeof priorFactory === "object"
                    ? {
                      SM_Factory_Supabase_Approval_Receipt: {
                        ...priorFactory,
                        scheduled_for: plan.selectedIso,
                        scheduled_timezone: zone,
                      },
                    }
                    : {}),
                }
                : proof.kind === "chicago_allowlisted"
                  ? {
                    [CHICAGO_PAST_DUE_RECEIPT]: {
                      ...receipt,
                      state: "committed",
                      scheduled_for: plan.selectedIso,
                      time_zone: zone,
                      planned_at: new Date(nowMs).toISOString(),
                    },
                    ...(priorFactory && typeof priorFactory === "object"
                      ? {
                        SM_Factory_Supabase_Approval_Receipt: {
                          ...priorFactory,
                          scheduled_for: plan.selectedIso,
                          scheduled_timezone: zone,
                          scheduled: true,
                        },
                      }
                      : {}),
                  }
                : proof.kind === "la_miami_allowlisted"
                  ? {
                    [LA_MIAMI_PAST_DUE_RECEIPT]: {
                      ...receipt,
                      state: "committed",
                      scheduled_for: plan.selectedIso,
                      time_zone: zone,
                      planned_at: new Date(nowMs).toISOString(),
                    },
                  }
                : proof.kind === "calendar_allowlisted"
                  ? {
                    [CALENDAR_PAST_DUE_RECEIPT]: {
                      ...receipt,
                      state: "committed",
                      scheduled_for: plan.selectedIso,
                      time_zone: zone,
                      planned_at: new Date(nowMs).toISOString(),
                      horizon_days: planHorizonDays,
                      lead_ms: planLeadMs,
                    },
                    // Keep Factory scheduled_for aligned with the new due so
                    // fresh-video gate does not fail exact_factory_approval_required
                    // after calendar MAE (Chicago/Miami already did this).
                    ...(priorFactory && typeof priorFactory === "object"
                      ? {
                        SM_Factory_Supabase_Approval_Receipt: {
                          ...priorFactory,
                          scheduled_for: plan.selectedIso,
                          scheduled_timezone: zone,
                          scheduled: true,
                        },
                      }
                      : {}),
                  }
                : {
                  [NYC_AMBIGUOUS_DISPATCH_RECEIPT]: {
                    ...receipt,
                    state: "committed",
                    scheduled_for: plan.selectedIso,
                    time_zone: zone,
                    planned_at: new Date(nowMs).toISOString(),
                  },
                }),
          ...(clearDispatch ? { Studio_Publish_Dispatch_Note: "", Studio_Publish_Dispatch_Count: 0, Studio_Publish_Dispatch_At: "" } : {}),
          ...(clearStaleRemotes ? {
            Platform_Media_ID: "",
            Publish_Error_Stage: "",
            Publish_Error_Message: "",
            Publish_Attempt_Count: 0,
            Publish_Started_At: "",
            Last_Publish_Attempt_At: "",
            FB_Publish_Status: "Ready for Assets",
            FB_Photo_IDs_JSON: "",
            FB_Photo_Count: 0,
            FB_Last_Checked_At: "",
            FB_Slideshow_Attempt_Count: 0,
            FB_Slideshow_Error_Message: "",
            // YT0 prep-only JSON is not a provider create — clear so Longform admits.
            YouTube_Response_JSON: "",
            // FBS3 create admits Video Ready + public CDN. Reset only stale
            // Video Ready that has no Meta id and no public MP4 (9109).
            ...(row.platform_output_type === "Facebook Reel" && !present(bagOf(entry).FB_Slideshow_Meta_Video_ID)
              && !present(entry?.record?.fields?.FB_Slideshow_Meta_Video_ID)
              && !facebookReelKeepsLocalVideoReady(entry)
              ? { FB_Slideshow_Status: "Ready to Render" } : {}),
            IG_Story_Container_ID: "",
            IG_Story_Post_ID: "",
            IG_Story_Status: "",
            IG_Story_Attempt_Count: 0,
            IG_Story_Last_Attempt_At: "",
            IG_Story_Response_JSON: "",
            IG_Story_Locked_At: "",
            IG_Story_Locked_By: "",
            IG_Story_Asset_URL: "",
            IG_Carousel_Error_Stage: "",
            IG_Carousel_Error_Message: "",
            // Stalled Parent Ready / child-creation tips restart APCAR without remotes.
            ...(row.platform_output_type === "Instagram Carousel"
              && !present(bagOf(entry).IG_Carousel_Published_Media_ID)
              && !present(entry?.record?.fields?.IG_Carousel_Published_Media_ID)
              ? {
                IG_Carousel_Status: "Ready for Asset Prep",
                IG_Carousel_Parent_Container_ID: "",
                IG_Carousel_Parent_Status: "Not Created",
                IG_Carousel_Parent_Poll_Attempt_Count: 0,
                IG_Carousel_Publish_Attempt_Count: 0,
              } : {}),
          } : {}),
        };
        // Galleries enter AP0C/FB0 on Ready to Publish. Resetting Past Due
        // carousels to Ready to Schedule left Home tips forever unpulsed
        // (Chicago 1076). Immediate calendar MAE arms the publish lane.
        const galleryImmediate = immediatePublish && (GALLERY_TYPES.has(String(row.platform_output_type || "")) || immediateFinished);
        const resetStatusValue = galleryImmediate ? "Ready to Publish" : "Ready to Schedule";
        const body = {
          scheduled_post_date: plan.selectedIso,
          studio_scheduled_at: plan.selectedIso,
          updated_at: new Date().toISOString(),
          error_messages: bag,
          ...(row.platform === "YouTube" ? { youtube_scheduled_publish_at: plan.selectedIso } : {}),
          ...(resetPublishStatus ? { publish_status: resetStatusValue } : {}),
          ...(clearStaleHold ? { publish_hold_reason: null, publish_hold_set_at: null } : {}),
          // Column-level FB stage (not just bag) blocked Chicago 3519 assessFresh.
          ...(clearStaleRemotes && row.platform === "Facebook"
            ? { fb_publish_status: "Ready for Assets" } : {}),
        };
        const holdCas = clearStaleHold
          ? "&publish_hold_released_at=not.is.null&publish_hold_reason=eq." + encodeURIComponent(String(row.publish_hold_reason || ""))
          : "&publish_hold_set_at=is.null";
        const selector = "platform_outputs?id=eq." + encodeURIComponent(row.id)
          + "&airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id)
          + "&updated_at=eq." + encodeURIComponent(row.updated_at)
          + "&scheduled_post_date=eq." + encodeURIComponent(row.scheduled_post_date)
          + "&published_at=is.null&platform_post_url=is.null&do_not_publish=eq.false"
          + "&auto_publish_enabled=eq.true&publish_method=eq.Automated"
          + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
          + holdCas + "&test_run_id=is.null";
        const updated = await rest(selector, {
          method: "PATCH", body, signal, headers: { Prefer: "return=representation" },
        });
        if (!Array.isArray(updated) || updated.length !== 1) throw new Error("schedule_miss_cas_miss");
        return updated[0];
      },
      async verify(written, plan) {
        const fresh = await rest("platform_outputs?id=eq." + encodeURIComponent(row.id)
          + "&select=id,airtable_record_id,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at,platform_post_url,publish_status,publish_hold_reason,publish_hold_set_at,error_messages&limit=1");
        const saved = Array.isArray(fresh) ? fresh[0] : null;
        const source = saved?.airtable_record_id === row.airtable_record_id ? saved : written;
        if (source?.airtable_record_id !== row.airtable_record_id) throw new Error("schedule_miss_readback_identity");
        if (Date.parse(source.scheduled_post_date) !== Date.parse(plan.selectedIso)) throw new Error("schedule_miss_readback_date");
        if (Date.parse(source.studio_scheduled_at) !== Date.parse(plan.selectedIso)) throw new Error("schedule_miss_readback_date");
        if (row.platform === "YouTube" && Date.parse(source.youtube_scheduled_publish_at) !== Date.parse(plan.selectedIso))
          throw new Error("schedule_miss_readback_date");
        if (source.published_at || source.platform_post_url) throw new Error("schedule_miss_provider_evidence");
        if (proof.kind === "factory") {
          const savedReceipt = source.error_messages?.SM_Factory_Supabase_Approval_Receipt;
          if (Date.parse(savedReceipt?.scheduled_for) !== Date.parse(plan.selectedIso)) throw new Error("schedule_miss_readback_receipt");
          if (savedReceipt.approval_actor_record_id !== receipt.approval_actor_record_id) throw new Error("schedule_miss_actor_changed");
        } else if (proof.kind === "historical") {
          const savedHist = source.error_messages?.[HISTORICAL_RECEIPT];
          if (savedHist?.state !== "committed") throw new Error("schedule_miss_readback_receipt");
          if (Date.parse(savedHist?.scheduled_for) !== Date.parse(plan.selectedIso)) throw new Error("schedule_miss_readback_receipt");
          if (savedHist.output_record_id !== receipt.output_record_id) throw new Error("schedule_miss_actor_changed");
          if (savedHist.reservation_id !== receipt.reservation_id) throw new Error("schedule_miss_actor_changed");
        } else if (proof.kind === "miami_allowlisted") {
          const savedAllow = source.error_messages?.[MIAMI_PAST_DUE_RECEIPT];
          if (savedAllow?.state !== "committed") throw new Error("schedule_miss_readback_receipt");
          if (Date.parse(savedAllow?.scheduled_for) !== Date.parse(plan.selectedIso)) throw new Error("schedule_miss_readback_receipt");
          if (savedAllow.output_record_id !== receipt.output_record_id) throw new Error("schedule_miss_actor_changed");
          if (savedAllow.owner_directive !== receipt.owner_directive) throw new Error("schedule_miss_actor_changed");
          if (receipt.factory_request_id) {
            const savedFactory = source.error_messages?.SM_Factory_Supabase_Approval_Receipt;
            if (savedFactory?.request_id !== receipt.factory_request_id) throw new Error("schedule_miss_actor_changed");
            if (Date.parse(savedFactory?.scheduled_for) !== Date.parse(plan.selectedIso)) throw new Error("schedule_miss_readback_receipt");
          }
          if (clearStaleHold && (source.publish_hold_reason || source.publish_hold_set_at))
            throw new Error("schedule_miss_hold_uncleared");
          if (resetPublishStatus && source.publish_status !== "Ready to Schedule")
            throw new Error("schedule_miss_publish_status");
        } else if (proof.kind === "chicago_allowlisted") {
          const savedAllow = source.error_messages?.[CHICAGO_PAST_DUE_RECEIPT];
          if (savedAllow?.state !== "committed") throw new Error("schedule_miss_readback_receipt");
          if (Date.parse(savedAllow?.scheduled_for) !== Date.parse(plan.selectedIso)) throw new Error("schedule_miss_readback_receipt");
          if (savedAllow.output_record_id !== receipt.output_record_id) throw new Error("schedule_miss_actor_changed");
          if (savedAllow.owner_directive !== receipt.owner_directive) throw new Error("schedule_miss_actor_changed");
          if (receipt.factory_request_id) {
            const savedFactory = source.error_messages?.SM_Factory_Supabase_Approval_Receipt;
            if (savedFactory?.request_id !== receipt.factory_request_id) throw new Error("schedule_miss_actor_changed");
            if (Date.parse(savedFactory?.scheduled_for) !== Date.parse(plan.selectedIso)) throw new Error("schedule_miss_readback_receipt");
          }
          if (resetPublishStatus && source.publish_status !== "Ready to Schedule")
            throw new Error("schedule_miss_publish_status");
          if (clearStaleRemotes) {
            const cleared = source.error_messages || {};
            if (String(cleared.Platform_Media_ID || "").trim()
              || String(cleared.Publish_Error_Stage || "").trim()
              || String(cleared.Publish_Error_Message || "").trim()
              || Number(cleared.Publish_Attempt_Count || 0) !== 0
              || String(cleared.FB_Photo_IDs_JSON || "").trim()
              || Number(cleared.FB_Photo_Count || 0) !== 0
              || String(cleared.FB_Last_Checked_At || "").trim()
              || String(cleared.IG_Story_Container_ID || "").trim()
              || String(cleared.IG_Story_Post_ID || "").trim()
              || String(cleared.IG_Story_Status || "").trim())
              throw new Error("schedule_miss_remote_uncleared");
          }
        } else if (proof.kind === "la_miami_allowlisted") {
          const savedAllow = source.error_messages?.[LA_MIAMI_PAST_DUE_RECEIPT];
          if (savedAllow?.state !== "committed") throw new Error("schedule_miss_readback_receipt");
          if (Date.parse(savedAllow?.scheduled_for) !== Date.parse(plan.selectedIso)) throw new Error("schedule_miss_readback_receipt");
          if (savedAllow.output_record_id !== receipt.output_record_id) throw new Error("schedule_miss_actor_changed");
          if (savedAllow.owner_directive !== receipt.owner_directive) throw new Error("schedule_miss_actor_changed");
          if (resetPublishStatus && source.publish_status !== "Ready to Schedule")
            throw new Error("schedule_miss_publish_status");
          if (clearStaleRemotes) {
            const cleared = source.error_messages || {};
            if (String(cleared.Platform_Media_ID || "").trim()
              || String(cleared.Publish_Error_Stage || "").trim()
              || String(cleared.Publish_Error_Message || "").trim()
              || Number(cleared.Publish_Attempt_Count || 0) !== 0
              || String(cleared.FB_Photo_IDs_JSON || "").trim()
              || Number(cleared.FB_Photo_Count || 0) !== 0
              || String(cleared.FB_Last_Checked_At || "").trim()
              || String(cleared.IG_Story_Container_ID || "").trim()
              || String(cleared.IG_Story_Post_ID || "").trim()
              || String(cleared.IG_Story_Status || "").trim())
              throw new Error("schedule_miss_remote_uncleared");
          }
        } else if (proof.kind === "calendar_allowlisted") {
          const savedAllow = source.error_messages?.[CALENDAR_PAST_DUE_RECEIPT];
          if (savedAllow?.state !== "committed") throw new Error("schedule_miss_readback_receipt");
          if (Date.parse(savedAllow?.scheduled_for) !== Date.parse(plan.selectedIso)) throw new Error("schedule_miss_readback_receipt");
          if (savedAllow.output_record_id !== receipt.output_record_id) throw new Error("schedule_miss_actor_changed");
          if (savedAllow.owner_directive !== receipt.owner_directive) throw new Error("schedule_miss_actor_changed");
          // Only require Factory readback when write stamped a rewrite (same priorFactory source).
          const priorFactoryReadback = bagOf(entry).SM_Factory_Supabase_Approval_Receipt
            || entry?.record?.fields?.SM_Factory_Supabase_Approval_Receipt;
          if (priorFactoryReadback && typeof priorFactoryReadback === "object") {
            const savedFactory = source.error_messages?.SM_Factory_Supabase_Approval_Receipt;
            if (!savedFactory || Date.parse(savedFactory.scheduled_for) !== Date.parse(plan.selectedIso))
              throw new Error("schedule_miss_readback_receipt");
          }
          const expectStatus = (immediatePublish && (GALLERY_TYPES.has(String(row.platform_output_type || "")) || immediateFinished))
            ? "Ready to Publish" : "Ready to Schedule";
          if (resetPublishStatus && source.publish_status !== expectStatus)
            throw new Error("schedule_miss_publish_status");
          if (clearStaleRemotes) {
            const cleared = source.error_messages || {};
            if (String(cleared.Platform_Media_ID || "").trim()
              || String(cleared.Publish_Error_Stage || "").trim()
              || String(cleared.Publish_Error_Message || "").trim()
              || Number(cleared.Publish_Attempt_Count || 0) !== 0
              || String(cleared.FB_Photo_IDs_JSON || "").trim()
              || Number(cleared.FB_Photo_Count || 0) !== 0
              || String(cleared.FB_Last_Checked_At || "").trim()
              || String(cleared.IG_Story_Container_ID || "").trim()
              || String(cleared.IG_Story_Post_ID || "").trim()
              || String(cleared.IG_Story_Status || "").trim()
              || String(cleared.Studio_Publish_Dispatch_Note || "").trim()
              || Number(cleared.Studio_Publish_Dispatch_Count || 0) !== 0)
              throw new Error("schedule_miss_remote_uncleared");
          }
        } else {
          const savedAllow = source.error_messages?.[NYC_AMBIGUOUS_DISPATCH_RECEIPT];
          if (savedAllow?.state !== "committed") throw new Error("schedule_miss_readback_receipt");
          if (Date.parse(savedAllow?.scheduled_for) !== Date.parse(plan.selectedIso)) throw new Error("schedule_miss_readback_receipt");
          if (savedAllow.output_record_id !== receipt.output_record_id) throw new Error("schedule_miss_actor_changed");
          if (savedAllow.owner_directive !== receipt.owner_directive) throw new Error("schedule_miss_actor_changed");
        }
        const savedBag = source.error_messages || {};
        if (Number(savedBag.Studio_Publish_Dispatch_Count || 0) !== 0 || String(savedBag.Studio_Publish_Dispatch_Note || "").trim())
          throw new Error("schedule_miss_provider_evidence");
        return new Date(Date.parse(source.scheduled_post_date)).toISOString();
      },
    });
    if (result?.already_committed) {
      const iso = Date.parse(String(result.reservation?.scheduled_iso || result.reservation?.authoritative_iso || ""));
      // Virgin tips armed once (due=now-90s) then sit >95s while ledger mismatches.
      // Requiring iso inside the rolling 90s window forever-failed with
      // reservation_commit_unverified → virgin_past_due_schedule_unverified
      // (6783/3519/2885 after 1135). Accept the tip's current due slot too.
      if (immediatePublish
        ? (Number.isFinite(iso) && iso <= nowMs && (
          iso >= nowMs - CALENDAR_PAST_DUE_IMMEDIATE_OFFSET_MS - 5000
          || iso === dueMs
        ))
        : iso > nowMs) {
        const scheduledFor = new Date(iso).toISOString();
        // Reservation noop used to skip write() entirely — soft scratch and the
        // calendar/Factory align receipts never landed, so assessFresh stayed
        // blocked and attempt=0 forever. Patch bag-only when still dirty.
        if (proof.kind === "calendar_allowlisted" && immediatePublish) {
          const aligned = await alignCalendarPastDueAlreadyCommitted(env, entry, {
            scheduledFor, nowMs, rest, zone, receipt, clearStaleRemotes, resetPublishStatus,
          });
          if (aligned?.ok && Number(aligned.writes || 0) > 0) {
            // Keep already_committed so scheduleMissMoved is false and the
            // virgin/immediate path can continue to fence/dispatch same tick
            // (due did not move — only bag/receipt soft-align).
            return {
              ok: true, scheduled_for: scheduledFor, provider_calls: 0, writes: aligned.writes,
              kind: "calendar_past_due_allowlist", soft_aligned: true, already_committed: true,
            };
          }
        }
        return { ok: true, scheduled_for: scheduledFor, provider_calls: 0, writes: 0, already_committed: true };
      }
      return { ok: false, reason: "reservation_commit_unverified", provider_calls: 0, writes: 0 };
    }
    // Immediate healthy retries intentionally land slightly in the past so the
    // guarded fresh-video due window can publish on the next minute tick.
    if (!selected || !Number.isFinite(Date.parse(selected))) {
      return { ok: false, reason: "reservation_commit_unverified", provider_calls: 0, writes: 0 };
    }
    if (immediatePublish) {
      const at = Date.parse(selected);
      if (at > nowMs || at < nowMs - CALENDAR_PAST_DUE_IMMEDIATE_OFFSET_MS - 5000) {
        return { ok: false, reason: "reservation_commit_unverified", provider_calls: 0, writes: 0 };
      }
    } else if (Date.parse(selected) <= nowMs) {
      return { ok: false, reason: "reservation_commit_unverified", provider_calls: 0, writes: 0 };
    }
    const kind = proof.kind === "chicago_allowlisted"
      ? "chicago_past_due_allowlist"
      : proof.kind === "miami_allowlisted"
      ? "miami_past_due_allowlist"
      : proof.kind === "la_miami_allowlisted"
        ? "la_miami_past_due_allowlist"
      : proof.kind === "calendar_allowlisted"
        ? "calendar_past_due_allowlist"
      : proof.kind === "allowlisted"
        ? "ambiguous_dispatch_allowlist"
        : (clearHold ? "expired_hold" : "unreserved");
    return { ok: true, scheduled_for: selected, provider_calls: 0, writes: 1, kind };
  } catch (error) {
    // #4038: measure horizon exhaustion; do not invent a slot or allowlist.
    if (error?.code === "mae_capacity_exhausted") {
      try {
        await recordMaeCapacityExhaustion(env, {
          profileId: entry.profileId,
          platform: row.platform,
          outputRecordId: row.airtable_record_id,
          horizonDays: error.horizonDays || MAE_SUGGEST_HORIZON_DAYS,
          occupiedCount: error.occupiedCount,
          source: String(operationId || "").startsWith("predue-clock:")
            ? "predue_clock_rebook"
            : "schedule_miss",
          nowMs,
        });
      } catch {
        // Observability must not change the booking failure path.
      }
      return { ok: false, reason: "mae_capacity_exhausted", provider_calls: 0, writes: 0 };
    }
    return { ok: false, reason: "reservation_commit_unverified", provider_calls: 0, writes: 0 };
  }
}

export async function commitOrdinaryMissingReservation(env, entry, lane, {
  nowMs = Date.now(), rest, atomic = runAtomicScheduleTransaction, timeZone,
} = {}) {
  const eligible = ordinaryMissingReservationEligible(entry, lane, nowMs);
  if (!eligible.ok) return { ok: false, reason: eligible.reason, provider_calls: 0, writes: 0 };
  const approval = missApproval(entry);
  if (!approval) return { ok: false, reason: "not_ordinary_first_send", provider_calls: 0, writes: 0 };
  return bookNextSlot(env, entry, lane, {
    nowMs, rest, atomic, timeZone, dueMs: eligible.due, clearHold: false, approval,
    operationId: "ordinary-missing-reservation:" + entry.row.airtable_record_id,
  });
}

/** #4038: pre-due clock repair inside MAE lead — schedule-only next slot. */
export async function commitPreDueClockRepair(env, entry, lane, {
  nowMs = Date.now(), rest, atomic = runAtomicScheduleTransaction, timeZone,
} = {}) {
  const row = entry?.row;
  if (!row || row.publish_method !== "Automated" || row.review_status !== "Approved"
      || row.output_status !== "Approved for Publishing" || row.do_not_publish !== false
      || row.auto_publish_enabled !== true || row.published_at || row.platform_post_url
      || row.publish_hold_reason) {
    return { ok: false, reason: "predue_clock_ineligible", provider_calls: 0, writes: 0 };
  }
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due <= nowMs || due > nowMs + MAE_SUGGEST_LEAD_MS) {
    return { ok: false, reason: "predue_clock_not_in_lead", provider_calls: 0, writes: 0 };
  }
  const approval = missApproval(entry);
  if (!approval || approval.kind !== "factory") {
    return { ok: false, reason: "approval_unverified", provider_calls: 0, writes: 0 };
  }
  const booked = await bookNextSlot(env, entry, lane, {
    nowMs, rest, atomic, timeZone, dueMs: due, clearHold: false, approval,
    operationId: "predue-clock:" + row.airtable_record_id,
  });
  if (!booked?.ok) return booked;
  return {
    ...booked,
    kind: "predue_clock_rebook",
    action: "rebook",
  };
}

/** Shared map for schedule-miss op IDs — never fall through to gallery-unreserved. */
export const SCHEDULE_MISS_OPERATION_PREFIX = Object.freeze({
  expired_hold: "expired-hold:",
  chicago_past_due_allowlist: "chicago-past-due:",
  miami_past_due_allowlist: "miami-past-due:",
  la_miami_past_due_allowlist: "la-miami-past-due:",
  ambiguous_dispatch_allowlist: "nyc-ambiguous-dispatch:",
  calendar_past_due_allowlist: "calendar-past-due:",
  soft_scratch_tip: "soft-scratch-tip:",
  gallery_unreserved: "gallery-unreserved:",
});

export function scheduleMissOperationPrefix(kind) {
  return SCHEDULE_MISS_OPERATION_PREFIX[kind] || null;
}

export function scheduleMissClearsHold(kind) {
  return kind === "expired_hold"
    || kind === "ambiguous_dispatch_allowlist"
    || kind === "miami_past_due_allowlist"
    || kind === "chicago_past_due_allowlist"
    || kind === "la_miami_past_due_allowlist"
    || kind === "calendar_past_due_allowlist"
    || kind === "soft_scratch_tip";
}

/** Every schedule-miss kind is schedule-only (no provider send). */
export function scheduleMissBypassesInitialPublishFence(kind) {
  return scheduleMissOperationPrefix(kind) != null;
}

export async function commitScheduleMiss(env, entry, lane, {
  nowMs = Date.now(), rest, atomic = runAtomicScheduleTransaction, timeZone,
} = {}) {
  const miss = scheduleMissClass(entry, nowMs);
  if (!miss.ok) return { ok: false, reason: miss.reason, provider_calls: 0, writes: 0 };
  const operationPrefix = scheduleMissOperationPrefix(miss.kind);
  if (!operationPrefix) {
    return { ok: false, reason: "schedule_miss_kind_unmapped", provider_calls: 0, writes: 0 };
  }
  return bookNextSlot(env, entry, lane, {
    nowMs, rest, atomic, timeZone, dueMs: miss.due,
    clearHold: scheduleMissClearsHold(miss.kind),
    clearSoftScratch: miss.kind === "soft_scratch_tip",
    approval: miss.approval,
    operationId: operationPrefix + entry.row.airtable_record_id + (miss.approval.repeat_companion ? ":companion:" + new Date(miss.due).toISOString() : ""),
  });
}
