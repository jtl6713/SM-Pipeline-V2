/**
 * One-time owner release of past-due posts (#4874, Dec 27 2026).
 *
 * Each was verified and approved, but the old recovery wording stayed in
 * publish_hold_reason, so the publisher refused it and the past-due pass turned
 * auto-publish off. The owner asked for the ones with the right pictures to be
 * cleared and given new daytime slots. Pictures and captions were reviewed.
 *
 * Only that exact released wording is cleared, in the same reserved write that
 * sets the new date. A post with any other hold, or any sign of an earlier
 * send, is left exactly as it is. Adds no hold, limit or standing rule.
 * Second list, owner decision Dec 27 11:04 CT: post the photo mismatches as they
 * are. It adds three posts and gives new slots to two Instagram posts the first
 * run never moved. A refusal is saved once on the row, so its cause is readable.
 * Temporary: remove this file and its worker.js call once complete.
 */
import { factorySupabaseApprovalRows } from "./factory-supabase-approval.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { runAtomicScheduleTransaction } from "./schedule-reservation-transaction.mjs";
import { studioSupabaseConfigured, studioWriteSource, supabaseRest } from "./supabase-pipeline-reads.mjs";

export const PAST_DUE_CLEAR_EXPIRES = Date.parse("2026-12-29T12:00:00Z");
export const PAST_DUE_CLEAR_RECEIPT = "Studio_Owner_Past_Due_Clear_20261227";
export const RELEASED_WORDING = "Recovery fanout requires separate safety verification before publishing.";
const ARM_NOTE = "past-due-arm: safety hold stays unpublished";
const RELEASERS = ["quality-agent-3094", "pipeline-native-gallery-4522", "owner-authorized-recovery-3094"];
const COLLISION_MS = 5 * 60 * 1000;
export const PAST_DUE_CLEAR_BLOCKED = "Studio_Owner_Past_Due_Clear_Blocked_20261227";
export const PAST_DUE_CLEAR_PLAN = Object.freeze({
  recxbJG72eWsHroKC: Object.freeze({ number: 12924, was: "2026-12-19T04:01:00.000Z", at: "2026-12-29T21:00:00.000Z" }),
  recSvCEkT61pIXylv: Object.freeze({ number: 13169, was: "2026-12-19T04:01:00.000Z", at: "2026-12-30T20:00:00.000Z" }),
  recFVNiNB1x5PHNhS: Object.freeze({ number: 11811, was: "2026-12-12T20:00:00.000Z", at: "2026-12-31T19:00:00.000Z" }),
  recOxeHS0jSPrtP3L: Object.freeze({ number: 13173, was: "2026-12-18T02:38:00.000Z", at: "2026-12-30T16:00:00.000Z" }),
  // Owner, Dec 27 17:13 CT: release Free Day Bayfront Loop with its Miami caption.
  recPjxlbAjy0rPZT2: Object.freeze({ number: 11921, was: "2026-12-23T03:06:00.000Z", at: "2026-12-29T19:00:00.000Z" }),
  recCUACACcPlxcICD: Object.freeze({ number: 13378, was: "2026-12-21T02:34:00.000Z", at: "2027-01-02T16:00:00.000Z" }),
});
const enc = encodeURIComponent;
const ms = (value) => Date.parse(String(value || ""));
const text = (value) => (value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value).trim());
const empty = (value) => ["", "[]", "{}", "0", "false", "null"].includes(text(value));
const bagOf = (row) => (row?.error_messages && typeof row.error_messages === "object" && !Array.isArray(row.error_messages)
  ? row.error_messages : {});
/** Any of these means a send may have started. */
const SEND = ["Platform_Post_ID", "Platform_Media_ID", "YouTube_Video_ID", "YouTube_Upload_Job_ID", "IG_Story_Container_ID",
  "IG_Story_Post_ID", "IG_Story_Response_JSON", "IG_Story_Attempt_Count", "Instagram_Reel_Container_ID",
  "IG_Carousel_Parent_Container_ID", "IG_Carousel_Published_Media_ID", "TikTok_Draft_Publish_ID", "TikTok_Draft_Email_Sent_At",
  "FB_Slideshow_Meta_Video_ID", "FB_Photo_IDs_JSON", "Publish_Attempt_Count", "Studio_Publish_Dispatch_Count",
  "Studio_Publish_Dispatch_At", "Publish_Error_Stage", "Publish_Error_Message", "Publish_Locked_By", "IG_Story_Locked_By"];

/** Null when the post is approved, verified, never sent and safe to reschedule. */
export function pastDueClearBlock(row, nowMs = Date.now()) {
  const plan = PAST_DUE_CLEAR_PLAN[row?.airtable_record_id];
  if (!plan || row.output_number !== plan.number || row.test_run_id || !row.updated_at) return "identity";
  if (ms(row.scheduled_post_date) !== ms(plan.was)) return "date_changed";
  if (row.published_at || row.platform_post_url) return "sent";
  if (row.output_status !== "Approved for Publishing" || row.review_status !== "Approved"
    || row.publish_method !== "Automated" || !["Ready to Schedule", "Ready to Publish"].includes(row.publish_status)) return "not_approved";
  if (row.do_not_publish !== false || row.publish_hold_reason !== RELEASED_WORDING || !row.publish_hold_released_at
    || !(ms(row.publish_hold_released_at) >= ms(row.publish_hold_set_at))
    || !RELEASERS.includes(row.publish_hold_release_actor)) return "different_hold";
  const bag = bagOf(row);
  if (!empty(bag.Publish_Hold_Reason) && bag.Publish_Hold_Reason !== RELEASED_WORDING) return "different_hold";
  if (!empty(row.platform_publish_response) || SEND.some((name) => !empty(bag[name]))) return "send_evidence";
  if (!empty(bag.Studio_Publish_Dispatch_Note) && bag.Studio_Publish_Dispatch_Note !== ARM_NOTE) return "send_evidence";
  if (!(ms(plan.at) > nowMs + 60 * 60 * 1000)) return "new_time_passed";
  return null;
}

/** The exact row change for one post. */
export function pastDueClearPatch({ row, profileId, profileTimeZone }, nowMs = Date.now()) {
  const plan = PAST_DUE_CLEAR_PLAN[row.airtable_record_id];
  const { Publish_Hold_Reason: _reason, Publish_Hold_Source: _source, [PAST_DUE_CLEAR_BLOCKED]: _blocked, ...bag } = bagOf(row);
  const factory = bag.SM_Factory_Supabase_Approval_Receipt;
  return {
    scheduled_post_date: plan.at, studio_scheduled_at: plan.at,
    ...(row.platform === "YouTube" ? { youtube_scheduled_publish_at: plan.at } : {}),
    publish_status: "Ready to Schedule", publish_hold_reason: null, auto_publish_enabled: true,
    updated_at: new Date(nowMs).toISOString(),
    error_messages: {
      ...bag, Auto_Publish_Enabled: true, Studio_Publish_Dispatch_Note: "",
      [PAST_DUE_CLEAR_RECEIPT]: { version: "v1", output_number: plan.number, profile_record_id: profileId, original_scheduled_at: plan.was,
        scheduled_for: plan.at, cleared_wording: row.publish_hold_reason, released_by: row.publish_hold_release_actor,
        released_at: row.publish_hold_released_at, planned_at: new Date(nowMs).toISOString() },
      ...(factory && typeof factory === "object"
        ? { SM_Factory_Supabase_Approval_Receipt: { ...factory, scheduled_for: plan.at, scheduled_timezone: profileTimeZone } } : {}),
    },
  };
}

async function clearOne(env, id, { nowMs, rest, read, atomic }) {
  return withOutputApprovalLock(env.STUDIO_MEDIA, id, async () => {
    const entry = await read(id), row = entry?.row, blocked = pastDueClearBlock(row, nowMs);
    if (blocked) return blocked;
    if (await env.STUDIO_MEDIA.head(`studio/state/initial-publish-fence/v1/${id}.json`)) return "send_started";
    const { at, was } = PAST_DUE_CLEAR_PLAN[id];
    const near = await rest(env, `platform_outputs?content_profile_id=eq.${enc(entry.profileUuid)}&platform=eq.${enc(row.platform)}`
      + `&scheduled_post_date=gt.${enc(new Date(ms(at) - COLLISION_MS).toISOString())}`
      + `&scheduled_post_date=lt.${enc(new Date(ms(at) + COLLISION_MS).toISOString())}`
      + `&airtable_record_id=neq.${id}&output_status=not.in.(Cancelled,Skipped)&select=airtable_record_id&limit=1`);
    if (!Array.isArray(near)) throw new Error("past_due_clear_calendar_unverified");
    if (near.length) return "slot_taken";
    const patch = pastDueClearPatch(entry, nowMs);
    const result = await atomic(env, {
      content_profile_id: entry.profileId, platform: row.platform, output_type: row.platform_output_type,
      platform_output_record_id: id, content_item_id: row.content_item_airtable_id || null, operation_id: `past-due-clear-20261227-v2:${id}`,
    }, {
      legacy() { throw new Error("past_due_clear_requires_slot_reservation"); },
      async plan({ occupied_reservations: held = [] }) {
        if (held.some((other) => other?.platform_output_record_id !== id
          && Math.abs(ms(other?.scheduled_iso) - ms(at)) < COLLISION_MS)) throw new Error("past_due_clear_slot_reserved");
        return { action: "move", previousIso: was, selectedIso: at };
      },
      async write(_plan, { signal } = {}) {
        const saved = await rest(env, `platform_outputs?airtable_record_id=eq.${id}&updated_at=eq.${enc(row.updated_at)}`
          + `&scheduled_post_date=eq.${enc(row.scheduled_post_date)}&published_at=is.null&platform_post_url=is.null&do_not_publish=eq.false`
          + `&publish_hold_reason=eq.${enc(RELEASED_WORDING)}&output_status=eq.Approved%20for%20Publishing&select=airtable_record_id`, {
          method: "PATCH", signal, headers: { Prefer: "return=representation" }, body: patch,
        });
        if (!Array.isArray(saved) || saved.length !== 1) throw new Error("past_due_clear_changed_during_write");
        return saved[0];
      },
      async verify() {
        const [saved] = await rest(env, `platform_outputs?airtable_record_id=eq.${id}`
          + "&select=scheduled_post_date,studio_scheduled_at,published_at,publish_hold_reason,auto_publish_enabled&limit=1") || [];
        if (!saved || saved.published_at || saved.publish_hold_reason || saved.auto_publish_enabled !== true
          || ms(saved.scheduled_post_date) !== ms(at) || ms(saved.studio_scheduled_at) !== ms(at)) throw new Error("past_due_clear_readback");
        return at;
      },
    });
    return result?.already_committed ? "already_reserved" : "moved";
  });
}

/** Saves why a post was refused, only when the reason changes. Touches nothing else. */
async function saveRefusal(id, reason, { env, rest, read }) {
  const row = (await read(id))?.row;
  if (!row || bagOf(row)[PAST_DUE_CLEAR_BLOCKED] === reason) return;
  await rest(env, `platform_outputs?airtable_record_id=eq.${id}&updated_at=eq.${enc(row.updated_at)}`
    + `&publish_hold_reason=eq.${enc(RELEASED_WORDING)}&published_at=is.null`, {
    method: "PATCH", headers: { Prefer: "return=minimal" },
    body: { error_messages: { ...bagOf(row), [PAST_DUE_CLEAR_BLOCKED]: reason } },
  });
}

/** Two posts per run at most; one small read when nothing is left. */
export async function applyOwnerPastDueClear(env, {
  nowMs = Date.now(), rest = supabaseRest, atomic = runAtomicScheduleTransaction,
  read = async (id) => (await factorySupabaseApprovalRows(env, [id])).get(id),
} = {}) {
  if (nowMs >= PAST_DUE_CLEAR_EXPIRES || !env?.STUDIO_MEDIA || studioWriteSource(env) !== "supabase"
    || !studioSupabaseConfigured(env)) return [];
  const waiting = await rest(env, `platform_outputs?airtable_record_id=in.(${Object.keys(PAST_DUE_CLEAR_PLAN).join(",")})`
    + `&publish_hold_reason=eq.${enc(RELEASED_WORDING)}&published_at=is.null&select=airtable_record_id&order=output_number.asc&limit=6`);
  if (!Array.isArray(waiting)) throw new Error("past_due_clear_read_unavailable");
  const ids = waiting.map((row) => row.airtable_record_id).filter((id) => PAST_DUE_CLEAR_PLAN[id]);
  const start = Math.floor(nowMs / 60000) % Math.max(1, ids.length);
  const picks = [...new Set([ids[start], ids[(start + 1) % Math.max(1, ids.length)]])].filter(Boolean);
  const results = [];
  for (const id of picks) {
    const number = PAST_DUE_CLEAR_PLAN[id].number;
    let result;
    try { result = { id, number, outcome: await clearOne(env, id, { nowMs, rest, read, atomic }) }; }
    catch (error) {
      result = { id, number, outcome: "error", error: [error?.code, error?.schedule_reservation_phase, error?.message || error]
        .filter(Boolean).join(": ").slice(0, 200) };
    }
    results.push(result);
    if (result.outcome !== "moved") await saveRefusal(id, result.error || result.outcome, { env, rest, read })
      .catch((error) => console.warn("4874 past due refusal not saved", id, String(error?.message || error)));
  }
  return results;
}
