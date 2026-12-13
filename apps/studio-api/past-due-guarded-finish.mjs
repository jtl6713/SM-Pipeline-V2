/**
 * The guarded minute scheduler returns before the legacy light/heavy
 * publishers. The past-due arm only rewrites notes, so approved tips with a
 * CDN package and no provider id stay Home Past Due.
 *
 * This finish admits one row per lane per tick into the existing create
 * pulses (AP1-IGS, AP1-IG, TTD0). It does not stamp Published, does not
 * email a TikTok draft, and does not touch a safety hold, a rate-limit
 * park, or a row that already has a container, media id, or inbox draft.
 * Facebook Stories stay on their own publisher: a prior dispatch with no
 * saved media id is not safe to replay from here.
 */
import { readSupabaseShapedOutput, supabaseRest, studioSupabaseConfigured, studioWriteSource } from "./supabase-pipeline-reads.mjs";
import { instagramStoryReplyAllowsContinuation } from "./instagram-story-reconcile-reply.mjs";

const CDN = /^https:\/\/media\.chicagoshining\.com\//i;
const CDN_STILL = /^https:\/\/media\.chicagoshining\.com\/.+\.(jpe?g|png|webp)(\?|$)/i;
const RATE_LIMIT = /FACEBOOK_STORY_RATE_LIMIT_368|FBS3_RATE_LIMIT|FB_GRAPH_RATE_LIMIT|FACEBOOK_STORY_REMOTE_VERIFICATION/i;

function bagOf(row) {
  const bag = row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? bag : {};
}

function approvedDue(row, nowMs) {
  if (!row || row.test_run_id || row.do_not_publish === true) return false;
  if (row.published_at || row.platform_post_url) return false;
  if (String(row.publish_hold_reason || "").trim()) return false;
  if (row.auto_publish_enabled !== true) return false;
  if (String(row.review_status || "").trim() !== "Approved") return false;
  if (String(row.output_status || "").trim() !== "Approved for Publishing") return false;
  const pub = String(row.publish_status || "").trim();
  if (!/^(Ready to Publish|Ready to Schedule)$/i.test(pub)) return false;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due > nowMs) return false;
  const retry = Date.parse(String(row.publish_next_retry_at || ""));
  if (Number.isFinite(retry) && retry > nowMs) return false;
  if (RATE_LIMIT.test(String(bagOf(row).Publish_Error_Stage || ""))) return false;
  return true;
}

function cdnOf(row, bag) {
  return [
    row.publish_asset_url,
    bag.Publish_Asset_URL,
    row.studio_preview_url,
    bag.Studio_Preview_URL,
  ].map((value) => String(value || "").trim()).find((value) => CDN.test(value)) || "";
}

/** Finished-video previews on the CDN often omit the .mp4 suffix. Stills do not count. */
function cdnVideo(url) {
  const value = String(url || "").trim();
  return CDN.test(value) && !CDN_STILL.test(value);
}

/** Saved container whose upload already failed. Polling it again cannot publish. */
export function igStoryContainerIsDead(row) {
  const bag = bagOf(row);
  if (!String(bag.IG_Story_Container_ID || "").trim()) return false;
  if (String(bag.IG_Story_Post_ID || bag.Platform_Post_ID || "").trim()) return false;
  const reply = `${bag.IG_Story_Response_JSON || ""} ${bag.IG_Story_Error_Message || ""}`;
  if (instagramStoryReplyAllowsContinuation(reply)) return false;
  return /upload has failed|error code 22070|HTTP status:\s*ERROR/i.test(reply);
}

/**
 * @returns {"ig_story_create"|"ig_reel_create"|"tiktok_ttd0"|null}
 */
export function pastDueGuardedCreateLane(row, nowMs = Date.now()) {
  if (!approvedDue(row, nowMs)) return null;
  const bag = bagOf(row);
  const type = `${row.platform_output_type || ""} ${row.studio_output_type || ""}`;
  const cdn = cdnOf(row, bag);
  if (row.platform === "Instagram" && /Story/i.test(type)) {
    if (String(bag.IG_Story_Container_ID || "").trim()) return null;
    if (String(bag.IG_Story_Post_ID || bag.Platform_Post_ID || "").trim()) return null;
    return cdn ? "ig_story_create" : null;
  }
  if (row.platform === "Instagram" && /Reel/i.test(type)) {
    if (String(bag.Platform_Media_ID || row.platform_media_id || "").trim()) return null;
    if (String(bag.Platform_Post_ID || "").trim()) return null;
    return cdnVideo(cdn) ? "ig_reel_create" : null;
  }
  if (row.platform === "TikTok") {
    if (String(bag.TikTok_Draft_Email_Sent_At || "").trim()) return null;
    if (String(bag.TikTok_Draft_Publish_ID || row.tiktok_draft_publish_id || "").trim()) return null;
    const draft = String(row.tiktok_draft_status || bag.TikTok_Draft_Status || "").trim();
    if (draft && !/^(Waiting for Schedule|Ready for Assets)$/i.test(draft)) return null;
    const slideshow = /Slideshow|Photo/i.test(type);
    const video = /Video/i.test(type) && !slideshow;
    if (slideshow) {
      const still = CDN_STILL.test(cdn) || row.image_output_selected === true;
      return still ? "tiktok_ttd0" : null;
    }
    if (video) return cdnVideo(cdn) ? "tiktok_ttd0" : null;
  }
  return null;
}

function shapedBlocked(record, lane) {
  const fields = record?.fields || {};
  if (fields.Do_Not_Publish === true || fields.Published_At || fields.Platform_Post_URL) return true;
  if (String(fields.Publish_Hold_Reason || "").trim()) return true;
  if (RATE_LIMIT.test(String(fields.Publish_Error_Stage || ""))) return true;
  if (String(fields.Review_Status || "") !== "Approved") return true;
  if (fields.Auto_Publish_Enabled !== true) return true;
  if (lane === "ig_story_create") {
    return Boolean(String(fields.IG_Story_Container_ID || "").trim()
      || String(fields.IG_Story_Post_ID || fields.Platform_Post_ID || "").trim());
  }
  if (lane === "ig_reel_create") {
    return Boolean(String(fields.Platform_Media_ID || "").trim()
      || String(fields.Platform_Post_ID || "").trim());
  }
  if (lane === "tiktok_ttd0") {
    return Boolean(String(fields.TikTok_Draft_Email_Sent_At || "").trim()
      || String(fields.TikTok_Draft_Publish_ID || "").trim());
  }
  return true;
}

async function clearDeadInstagramStoryContainer(env, row) {
  const bag = bagOf(row);
  const nextBag = { ...bag };
  delete nextBag.IG_Story_Container_ID;
  delete nextBag.IG_Story_Last_Attempt_At;
  nextBag.IG_Story_Status = "Ready";
  nextBag.IG_Story_Error_Message = "";
  nextBag.IG_Story_Response_JSON = "";
  nextBag.Publish_Attempt_Count = 0;
  nextBag.Studio_Publish_Dispatch_Note = "past-due-arm: dead IG Story container cleared for a new create";
  await supabaseRest(env,
    "platform_outputs?airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id),
    {
      method: "PATCH",
      body: {
        publish_status: "Ready to Publish",
        error_messages: nextBag,
        updated_at: new Date().toISOString(),
      },
    });
}

async function prepareTikTokCreate(env, row, shaped) {
  const fields = shaped.fields || (shaped.fields = {});
  const type = `${row.platform_output_type || ""} ${fields.Platform_Output_Type || ""}`;
  const body = {};
  if (/Slideshow|Photo/i.test(type) && !String(fields.TikTok_Draft_Type || row.tiktok_draft_type || "").trim()) {
    const count = Number(row.image_count || 0);
    const draftType = count === 1 ? "Single Photo" : "Photo Carousel";
    body.tiktok_draft_type = draftType;
    fields.TikTok_Draft_Type = draftType;
  }
  const draft = String(fields.TikTok_Draft_Status || row.tiktok_draft_status || "").trim();
  if (/^Waiting for Schedule$/i.test(draft)) {
    body.tiktok_draft_status = "Ready for Assets";
    fields.TikTok_Draft_Status = "Ready for Assets";
  }
  if (Object.keys(body).length) {
    await supabaseRest(env,
      "platform_outputs?airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id),
      { method: "PATCH", body });
  }
  const prep = await import("./worker-functions-01.mjs");
  return await prep.studioPromoteDuePublishStatus(env, shaped);
}

async function loadPulses(options) {
  if (options.pulses) return options.pulses;
  const mod = await import("./worker-functions-03.mjs");
  return {
    ig_story_create: mod.studioPulseAp1Igs,
    ig_reel_create: mod.studioPulseAp1IgReel,
    tiktok_ttd0: mod.studioPulseTtd0,
  };
}

/** Drop a Story container whose upload already failed so a new create can run. */
export async function studioClearDeadInstagramStoryContainers(env, options = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { cleared: [], skipped: "supabase_unavailable" };
  }
  const limit = Math.max(1, Math.min(4, Number(options.limit || 2)));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const rows = await supabaseRest(env,
    "platform_outputs?test_run_id=is.null&do_not_publish=eq.false"
    + "&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&platform=eq.Instagram&platform_output_type=eq.Instagram%20Story"
    + "&publish_status=eq.Publishing"
    + "&scheduled_post_date=lte." + due
    + "&select=airtable_record_id,output_number,publish_status,error_messages"
    + "&order=scheduled_post_date.asc&limit=24");
  if (!Array.isArray(rows)) throw new Error("dead_ig_story_container_inventory_unavailable");
  const cleared = [];
  for (const row of rows) {
    if (cleared.length >= limit) break;
    if (!igStoryContainerIsDead(row)) continue;
    await clearDeadInstagramStoryContainer(env, row);
    cleared.push({ id: row.airtable_record_id, output_number: row.output_number ?? null });
  }
  return { cleared };
}

/**
 * A missing Studio_Scheduled_At keeps fresh video from even listing the tip.
 * A YouTube job with a blank stage never reaches the upload poll. A TikTok
 * slideshow left on Waiting for Schedule never reaches TTD0.
 * Does not move the due time, does not stamp Published, and skips holds.
 */
export function pastDueClockAlignPatch(row, nowMs = Date.now()) {
  if (!row || row.do_not_publish === true || row.published_at || row.platform_post_url) return null;
  if (String(row.publish_hold_reason || "").trim()) return null;
  if (row.auto_publish_enabled !== true) return null;
  if (String(row.review_status || "").trim() !== "Approved") return null;
  if (String(row.output_status || "").trim() !== "Approved for Publishing") return null;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due > nowMs) return null;
  const bag = bagOf(row);
  const body = {};
  const nextBag = { ...bag };
  let bagDirty = false;
  if (!row.studio_scheduled_at) body.studio_scheduled_at = row.scheduled_post_date;
  if (row.platform === "TikTok") {
    const emailed = String(bag.TikTok_Draft_Email_Sent_At || "").trim();
    const publishId = String(bag.TikTok_Draft_Publish_ID || row.tiktok_draft_publish_id || "").trim();
    const draft = String(row.tiktok_draft_status || bag.TikTok_Draft_Status || "").trim();
    if (!emailed && !publishId && /^Waiting for Schedule$/i.test(draft)) {
      body.tiktok_draft_status = "Ready for Assets";
      nextBag.TikTok_Draft_Status = "Ready for Assets";
      bagDirty = true;
    }
  }
  if (row.platform === "YouTube") {
    const job = String(bag.YouTube_Upload_Job_ID || row.youtube_upload_job_id || "").trim();
    const video = String(bag.YouTube_Video_ID || row.youtube_video_id || "").trim();
    const stage = String(row.youtube_stage || bag.YouTube_Stage || "").trim();
    if (job && !video && (stage === "" || stage === "YT0")) {
      body.youtube_stage = "YT2";
      nextBag.YouTube_Stage = "YT2";
      bagDirty = true;
    }
  }
  if (bagDirty) body.error_messages = nextBag;
  if (!Object.keys(body).length) return null;
  body.updated_at = new Date(nowMs).toISOString();
  return body;
}

export async function studioAlignPastDueClocks(env, options = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { patched: [], skipped: "supabase_unavailable" };
  }
  const limit = Math.max(1, Math.min(8, Number(options.limit || 8)));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const rows = await supabaseRest(env,
    "platform_outputs?test_run_id=is.null&do_not_publish=eq.false"
    + "&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&scheduled_post_date=lte." + due
    + "&publish_status=in.(" + encodeURIComponent("Ready to Publish") + ","
    + encodeURIComponent("Ready to Schedule") + ")"
    + "&select=airtable_record_id,output_number,platform,publish_status,review_status,output_status,"
    + "do_not_publish,published_at,platform_post_url,publish_hold_reason,auto_publish_enabled,"
    + "scheduled_post_date,studio_scheduled_at,tiktok_draft_status,tiktok_draft_publish_id,youtube_stage,error_messages"
    + "&order=scheduled_post_date.asc&limit=24");
  if (!Array.isArray(rows)) throw new Error("past_due_clock_align_inventory_unavailable");
  const patched = [];
  for (const row of rows) {
    if (patched.length >= limit) break;
    const body = pastDueClockAlignPatch(row, nowMs);
    if (!body) continue;
    await supabaseRest(env,
      "platform_outputs?airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id),
      { method: "PATCH", body });
    patched.push({ id: row.airtable_record_id, output_number: row.output_number ?? null });
  }
  return { patched };
}

export async function studioFinishPastDueGuardedCreates(env, options = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { pulsed: [], skipped: "supabase_unavailable" };
  }
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const select = [
    "airtable_record_id", "output_number", "platform", "platform_output_type",
    "studio_output_type", "review_status", "output_status", "publish_status",
    "do_not_publish", "test_run_id", "published_at", "platform_post_url",
    "publish_hold_reason", "auto_publish_enabled", "scheduled_post_date",
    "publish_next_retry_at", "publish_asset_url", "studio_preview_url",
    "tiktok_draft_status", "tiktok_draft_publish_id", "tiktok_draft_type",
    "image_output_selected", "image_count",
    "error_messages",
  ].join(",");
  const tiktokRows = await supabaseRest(env,
    "platform_outputs?test_run_id=is.null&do_not_publish=eq.false"
    + "&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&or=(publish_hold_reason.is.null,publish_hold_reason.eq.)"
    + "&scheduled_post_date=lte." + due
    + "&publish_status=eq." + encodeURIComponent("Ready to Publish")
    + "&platform=eq.TikTok"
    + "&select=" + select
    + "&order=scheduled_post_date.asc&limit=8");
  const rows = await supabaseRest(env,
    "platform_outputs?test_run_id=is.null&do_not_publish=eq.false"
    + "&auto_publish_enabled=eq.true"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&or=(publish_hold_reason.is.null,publish_hold_reason.eq.)"
    + "&scheduled_post_date=lte." + due
    + "&publish_status=in.(" + encodeURIComponent("Ready to Publish") + ","
    + encodeURIComponent("Ready to Schedule") + ",Publishing)"
    + "&platform=in.(Instagram,TikTok)"
    + "&select=" + select
    + "&order=scheduled_post_date.asc&limit=48");
  if (!Array.isArray(rows) || !Array.isArray(tiktokRows)) throw new Error("past_due_guarded_create_inventory_unavailable");
  const picked = { ig_story_create: null, ig_reel_create: null, tiktok_ttd0: null };
  // Stories and Reels are admitted by fresh video once an arm note is no
  // longer treated as a provider attempt. Pulsing them here as well would
  // open a second container in the same minute. TikTok slideshows stay here.
  for (const row of [...tiktokRows, ...rows]) {
    const lane = pastDueGuardedCreateLane(row, nowMs);
    if (lane === "tiktok_ttd0" && !picked.tiktok_ttd0) picked.tiktok_ttd0 = row;
    if (picked.tiktok_ttd0) break;
  }
  const pulses = await loadPulses(options);
  const pulsed = [];
  for (const lane of ["tiktok_ttd0"]) {
    const row = picked[lane];
    if (!row) continue;
    try {
      let shaped = await readSupabaseShapedOutput(env, row.airtable_record_id);
      if (row.clearDeadContainer) await clearDeadInstagramStoryContainer(env, row);
      if (row.clearDeadContainer) shaped = await readSupabaseShapedOutput(env, row.airtable_record_id);
      if (!shaped || shapedBlocked(shaped, lane)) {
        pulsed.push({ lane, id: row.airtable_record_id, output_number: row.output_number ?? null, skipped: "reread" });
        continue;
      }
      if (lane === "tiktok_ttd0") shaped = await prepareTikTokCreate(env, row, shaped);
      const result = await pulses[lane](env, shaped);
      pulsed.push({
        lane,
        id: row.airtable_record_id,
        output_number: row.output_number ?? null,
        ok: result?.ok !== false,
        skipped: result?.skipped || null,
      });
    } catch (error) {
      pulsed.push({
        lane,
        id: row.airtable_record_id,
        output_number: row.output_number ?? null,
        ok: false,
        error: String(error?.message || error).slice(0, 160),
      });
    }
  }
  if (pulsed.length) console.info("3159 guarded past-due create", JSON.stringify({ pulsed }));
  return { pulsed };
}
