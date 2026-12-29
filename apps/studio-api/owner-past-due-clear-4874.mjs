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
 * Third list, owner decision Dec 27 21:34 CT: fix each overdue post, remove the
 * system hold and give it a new date. Each entry names the one old hold it may
 * clear. All were approved and never sent; the file or image the hold asked for
 * now exists. #5401 was refused outright by Facebook (rate limit, code 368).
 * Fourth list, same owner decision: five more posts. YouTube only prepared
 * #11616 (no upload began), and Facebook refused the upload of #11880 with HTTP
 * 400, so its unused video id is dropped and the post starts fresh.
 * Fifth list, owner decision Dec 28 20:02 CT: repost four New York Facebook Reels
 * (`repost`). An earlier dispatch has no proof either way and no saved post or
 * video id; the owner accepts a possible duplicate.
 * Temporary: remove this file and its worker.js call once complete.
 */
import { factorySupabaseApprovalRows } from "./factory-supabase-approval.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { runAtomicScheduleTransaction } from "./schedule-reservation-transaction.mjs";
import { studioSupabaseConfigured, studioWriteSource, supabaseRest } from "./supabase-pipeline-reads.mjs";

export const PAST_DUE_CLEAR_EXPIRES = Date.parse("2026-12-31T12:00:00Z");
export const PAST_DUE_CLEAR_RECEIPT = "Studio_Owner_Past_Due_Clear_20261227";
export const RELEASED_WORDING = "Recovery fanout requires separate safety verification before publishing.";
const ARM_NOTE = "past-due-arm: safety hold stays unpublished";
const IDLE_NOTES = [ARM_NOTE, "past-due-fence: re-apply safety hold (home-pd-auto must not undo)",
  "past-due-fence: re-apply safety hold (voiceover missing)"];
const MUSIC = "Music duration not verified; repair before rendering.";
const SOURCE = "Studio exact source authority locked before R2; visuals may not be replaced or reordered.";
const FAMILY = "Premature YouTube upload in this family. Require final approval before publishing.";
const CROP = "Missing plan crop for this output.";
const PICTURES = "Issue #2618 media QA: Grand Central Whispering Gallery outputs use outdoor autumn / Central Park imagery, not Grand Central; "
  + "platform output caption missing, and Story #10837 reuses the longer Reel preview. Replace images, fix captions and Story duration before formal review.";
const RATE_LIMIT = "FACEBOOK_STORY_RATE_LIMIT_368";
const VOICE = "Voiceover URL missing; repair before rendering.";
const UPLOAD_REFUSED = "FBS3 FBS3_UPLOAD failed. HTTP 400: Request processing failed";
const UNVERIFIED = "Prior provider dispatch is unverified; automatic retry is not authorized.";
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
  // Owner, Dec 27 21:34 CT.
  reckkg1j8qY9fHLbz: Object.freeze({ number: 5401, was: "2026-12-18T11:25:00.000Z", at: "2026-12-29T18:15:00.000Z", hold: `${RATE_LIMIT}: Meta request limit — defer until cooldown`, refused: RATE_LIMIT }),
  recaV78on0RSfqb31: Object.freeze({ number: 10834, was: "2026-12-23T03:25:00.000Z", at: "2027-01-28T14:00:00.000Z", hold: PICTURES }),
  recgeicEbdlbmQiv5: Object.freeze({ number: 10835, was: "2026-12-13T08:31:00.000Z", at: "2026-12-29T15:00:00.000Z", hold: PICTURES }),
  recfwDzGh6St6WB9f: Object.freeze({ number: 10837, was: "2026-12-22T08:31:00.000Z", at: "2027-01-29T14:00:00.000Z", hold: PICTURES }),
  rec9hMlB2fBjbdHED: Object.freeze({ number: 11131, was: "2026-12-22T04:06:00.000Z", at: "2026-12-31T16:00:00.000Z", hold: CROP }),
  recxl6v6xS9hJGuh3: Object.freeze({ number: 11136, was: "2026-12-21T04:25:00.000Z", at: "2027-01-03T16:00:00.000Z", hold: CROP }),
  recg1e2fiwy8wnPpG: Object.freeze({ number: 11137, was: "2026-12-23T04:25:00.000Z", at: "2027-01-04T19:15:00.000Z", hold: CROP }),
  recqs15ffqAvC0bU7: Object.freeze({ number: 11251, was: "2026-12-27T03:25:00.000Z", at: "2027-01-26T14:00:00.000Z", hold: MUSIC }),
  rec0MgDWDbnFMMv1R: Object.freeze({ number: 11259, was: "2026-12-24T11:31:00.000Z", at: "2027-01-01T17:00:00.000Z", hold: MUSIC }),
  recjZ3rO1mKOtCkw6: Object.freeze({ number: 11305, was: "2026-12-24T08:31:00.000Z", at: "2027-01-27T14:00:00.000Z", hold: SOURCE }),
  recBOQEGqk0lgF4HF: Object.freeze({ number: 11340, was: "2026-12-26T08:31:00.000Z", at: "2027-01-28T14:00:00.000Z", hold: MUSIC }),
  recnVAvzAU6TV8HvA: Object.freeze({ number: 11653, was: "2026-12-24T08:31:00.000Z", at: "2026-12-29T15:00:00.000Z", hold: MUSIC }),
  recYGzBb6c5uOLFUi: Object.freeze({ number: 11682, was: "2026-12-20T09:31:00.000Z", at: "2027-01-05T16:00:00.000Z", hold: SOURCE }),
  recloNoEUZbmObbwy: Object.freeze({ number: 11687, was: "2026-12-24T09:31:00.000Z", at: "2027-01-05T19:15:00.000Z", hold: SOURCE }),
  recXA9wU4PEqK2pMX: Object.freeze({ number: 13544, was: "2026-12-23T04:15:00.000Z", at: "2027-01-11T16:00:00.000Z", hold: FAMILY }),
  rec954275ca5f4043: Object.freeze({ number: 13615, was: "2026-12-23T01:33:00.000Z", at: "2027-01-06T19:00:00.000Z", hold: FAMILY }),
  rec27bf8bd9719c48: Object.freeze({ number: 13616, was: "2026-12-23T04:01:00.000Z", at: "2026-12-29T15:00:00.000Z", hold: FAMILY }),
  rec07f2ce1e766942: Object.freeze({ number: 13617, was: "2026-12-22T20:00:00.000Z", at: "2027-01-07T16:00:00.000Z", hold: FAMILY }),
  reczMVFz209yngV1H: Object.freeze({ number: 11310, was: "2026-12-28T03:25:00.000Z", at: "2027-02-01T00:00:00.000Z", hold: SOURCE }),
  recSdzlN8U5QSjAMb: Object.freeze({ number: 11650, was: "2026-12-28T13:35:00.000Z", at: "2027-01-31T00:00:00.000Z", hold: MUSIC }),
  recWdRfYY7sszqTb5: Object.freeze({ number: 11686, was: "2026-12-28T04:25:00.000Z", at: "2027-01-13T20:00:00.000Z", hold: SOURCE }),
  recVHjb2CZWwvhaDD: Object.freeze({ number: 11616, was: "2026-12-15T09:31:00.000Z", at: "2026-12-30T16:00:00.000Z", hold: MUSIC, prepared: true }),
  recMOhu5hzfwlsEpa: Object.freeze({ number: 11880, was: "2026-12-13T19:05:00.000Z", at: "2027-01-29T19:00:00.000Z", hold: VOICE, uploadRefused: true }),
  recE0wX8L8QIzLoxJ: Object.freeze({ number: 4999, was: "2026-12-19T03:25:00.000Z", at: "2027-02-08T19:00:00.000Z", hold: UNVERIFIED, repost: true }),
  recTlFWbfYVeSX94n: Object.freeze({ number: 5023, was: "2026-12-20T03:06:00.000Z", at: "2027-02-11T19:00:00.000Z", hold: UNVERIFIED, repost: true }),
  reckhfn0kQoE81MN5: Object.freeze({ number: 5030, was: "2026-12-20T13:35:00.000Z", at: "2027-02-09T19:00:00.000Z", hold: UNVERIFIED, repost: true }),
  rec0XSXyycf3aXEGc: Object.freeze({ number: 5036, was: "2026-12-21T13:35:00.000Z", at: "2027-02-10T19:00:00.000Z", hold: UNVERIFIED, repost: true }),
  // Same decision, Dec 28 22:55 CT.
  recsYpJIm13zGr5RD: Object.freeze({ number: 5199, was: "2026-12-29T04:25:00.000Z", at: "2027-01-04T21:00:00.000Z", hold: UNVERIFIED, repost: true }),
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

/** The one hold wording this list may clear for a post. */
export const wordingFor = (id) => PAST_DUE_CLEAR_PLAN[id]?.hold || RELEASED_WORDING;
/** What Facebook's outright refusal left behind; nothing was accepted. */
const REFUSAL_FIELDS = ["Publish_Error_Stage", "Publish_Error_Message", "Studio_Publish_Dispatch_Count", "Studio_Publish_Dispatch_At"];

/** Local leftovers that prove nothing was accepted, for the two posts named above only. */
const DISPATCH = ["Publish_Attempt_Count", "Studio_Publish_Dispatch_Count", "Studio_Publish_Dispatch_At"];
const provenUnsent = (plan, bag) => {
  if (plan.repost) return DISPATCH;
  if (plan.prepared && bag.YouTube_Upload_Status === "Ready" && empty(bag.YouTube_Video_ID) && empty(bag.YouTube_Upload_Job_ID)) return ["Publish_Attempt_Count"];
  if (plan.uploadRefused && bag.FB_Slideshow_Error_Message === UPLOAD_REFUSED && empty(bag.Platform_Post_ID)) return ["FB_Slideshow_Meta_Video_ID"];
  return [];
};

/** Null when the post is approved, verified, never sent and safe to reschedule. */
export function pastDueClearBlock(row, nowMs = Date.now()) {
  const plan = PAST_DUE_CLEAR_PLAN[row?.airtable_record_id];
  if (!plan || row.output_number !== plan.number || row.test_run_id || !row.updated_at) return "identity";
  if (ms(row.scheduled_post_date) !== ms(plan.was)) return "date_changed";
  if (row.published_at || row.platform_post_url) return "sent";
  if (row.output_status !== "Approved for Publishing" || row.review_status !== "Approved"
    || row.publish_method !== "Automated" || !["Ready to Schedule", "Ready to Publish"].includes(row.publish_status)) return "not_approved";
  const wording = wordingFor(row.airtable_record_id);
  if (row.do_not_publish !== false || row.publish_hold_reason !== wording) return "different_hold";
  // The first two lists rely on an earlier recorded release; the third names its hold exactly.
  if (!plan.hold && (!row.publish_hold_released_at || !(ms(row.publish_hold_released_at) >= ms(row.publish_hold_set_at))
    || !RELEASERS.includes(row.publish_hold_release_actor))) return "different_hold";
  const bag = bagOf(row);
  if (!empty(bag.Publish_Hold_Reason) && bag.Publish_Hold_Reason !== wording) return "different_hold";
  const unsent = provenUnsent(plan, bag);
  const refused = Boolean(plan.refused) && bag.Publish_Error_Stage === plan.refused;
  if (!empty(row.platform_publish_response)
    || SEND.some((name) => !empty(bag[name]) && !unsent.includes(name) && !(refused && REFUSAL_FIELDS.includes(name)))) return "send_evidence";
  if (!refused && !plan.repost && !empty(bag.Studio_Publish_Dispatch_Note) && !IDLE_NOTES.includes(bag.Studio_Publish_Dispatch_Note)) return "send_evidence";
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
    ...(plan.uploadRefused ? { fb_publish_status: null } : {}),
    // An old fence parked these with a retry date in 2099.
    ...(plan.repost ? { publish_next_retry_at: null, publish_retry_eligible: true } : {}),
    updated_at: new Date(nowMs).toISOString(),
    error_messages: {
      ...bag, Auto_Publish_Enabled: true, Studio_Publish_Dispatch_Note: "",
      ...(plan.refused ? { Publish_Error_Stage: "", Publish_Error_Message: "", Studio_Publish_Dispatch_Count: 0, Studio_Publish_Dispatch_At: "" } : {}),
      ...(plan.prepared ? { Publish_Attempt_Count: 0 } : {}),
      ...(plan.repost ? { Publish_Attempt_Count: 0, Studio_Publish_Dispatch_Count: 0, Studio_Publish_Dispatch_At: "", Publish_Retry_Eligible: true } : {}),
      ...(plan.uploadRefused ? { FB_Slideshow_Status: "Video Ready", FB_Slideshow_Error_Message: "", FB_Slideshow_Meta_Video_ID: "",
        FB_Slideshow_Meta_Upload_URL: "", FB_Slideshow_Response_JSON: "", FB_Slideshow_Attempt_Count: 0 } : {}),
      [PAST_DUE_CLEAR_RECEIPT]: { version: "v1", output_number: plan.number, profile_record_id: profileId, original_scheduled_at: plan.was,
        scheduled_for: plan.at, cleared_wording: row.publish_hold_reason, released_by: row.publish_hold_release_actor,
        released_at: row.publish_hold_released_at,
        ...(plan.repost ? { owner_accepts_possible_duplicate: true, prior_dispatches: bag.Studio_Publish_Dispatch_Count, prior_dispatch_at: bag.Studio_Publish_Dispatch_At } : {}),
        ...(plan.uploadRefused ? { refused_video_id: bag.FB_Slideshow_Meta_Video_ID } : {}), planned_at: new Date(nowMs).toISOString() },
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
      platform_output_record_id: id, content_item_id: row.content_item_airtable_id || null, operation_id: `past-due-clear-20261227-v3:${id}`,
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
          + `&publish_hold_reason=eq.${enc(wordingFor(id))}&output_status=eq.Approved%20for%20Publishing&select=airtable_record_id`, {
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
    + `&publish_hold_reason=eq.${enc(wordingFor(id))}&published_at=is.null`, {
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
    + "&publish_hold_reason=not.is.null&published_at=is.null&select=airtable_record_id,publish_hold_reason&order=output_number.asc&limit=40");
  if (!Array.isArray(waiting)) throw new Error("past_due_clear_read_unavailable");
  const ids = waiting.filter((row) => PAST_DUE_CLEAR_PLAN[row.airtable_record_id]
    && row.publish_hold_reason === wordingFor(row.airtable_record_id)).map((row) => row.airtable_record_id);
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
