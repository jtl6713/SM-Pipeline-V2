/**
 * Past-due schedule-only arming for shapes predue weed could not finish before tip.
 *
 * 1) ready_to_schedule_armed — Approved + due + CDN/media still Ready to Schedule
 *    → Ready to Publish (LA 6835/6839 class after MAE rebook).
 * 2) ig_reel_container_poll — Publishing + RESCUE_SKIP + container_in_progress WITH
 *    Platform_Media_ID → clear RESCUE_SKIP so IG orch can poll (11419/11458/11476).
 * 3) ig_carousel_ap1c_not_due — due carousel Assets Ready / Retry Pending with a
 *    future typed/bag IG_Carousel_Next_Retry_At → clear so AP1C can run (Home 16).
 * 4) tiktok_photo_video_misroute — TikTok Photo Set/Slideshow stamped Draft_Type=Video
 *    (duration_check Failed) → rearm Photo Carousel and clear failed draft publish id.
 *
 * Never calls Graph / Make. Never invents media.
 */
import { supabaseRest, studioSupabaseConfigured, studioWriteSource } from "./supabase-pipeline-reads.mjs";
import { predueRecoverableMediaUrl } from "./predue-hygiene.mjs";

export const PAST_DUE_PROACTIVE_ARM_RECEIPT = "Studio_Past_Due_Proactive_Arm_Heal_v1";

function bagOf(row) {
  const bag = row?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? { ...bag } : {};
}

function hasMedia(row, bag) {
  return Boolean(predueRecoverableMediaUrl(row, bag)
    || String(row.publish_asset_url || row.final_file_url || row.studio_preview_url || "").trim()
    || (row.selected_assets && typeof row.selected_assets === "object"
      && Object.keys(row.selected_assets).length));
}

function pastDueApprovedBase(row, nowMs) {
  if (!row || row.test_run_id || row.do_not_publish === true) return false;
  if (row.published_at || row.platform_post_url) return false;
  if (String(row.review_status || "").trim() !== "Approved") return false;
  if (String(row.output_status || "").trim() !== "Approved for Publishing") return false;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  return Number.isFinite(due) && due <= nowMs;
}

function futureRetryMs(row, bag) {
  const typed = Date.parse(String(row.ig_carousel_next_retry_at || ""));
  const bagRetry = Date.parse(String(bag.IG_Carousel_Next_Retry_At || bag.Publish_Next_Retry_At || ""));
  const pub = Date.parse(String(row.publish_next_retry_at || ""));
  return [typed, bagRetry, pub].filter((ms) => Number.isFinite(ms));
}

export function pastDueReadyToScheduleArmCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (String(row.publish_status || "").trim() !== "Ready to Schedule") return false;
  return hasMedia(row, bagOf(row));
}

export function pastDueIgReelContainerPollCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (!row || row.platform !== "Instagram") return false;
  if (!/Reel/i.test(String(row.platform_output_type || ""))) return false;
  if (String(row.publish_status || "").trim() !== "Publishing") return false;
  const bag = bagOf(row);
  const stage = String(bag.Publish_Error_Stage || row.publish_error_stage || "").trim();
  const msg = String(bag.Publish_Error_Message || row.publish_error_message || "").trim();
  if (!/RESCUE_SKIP/i.test(stage) || !/container_in_progress/i.test(msg)) return false;
  return Boolean(String(bag.Platform_Media_ID || row.platform_media_id || "").trim());
}

/** AP1C is_due() trusts IG_Carousel_Next_Retry_At; a future stamp parks Assets Ready forever. */
export function pastDueIgCarouselAp1cNotDueCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "Instagram") return false;
  if (!/Carousel/i.test(String(row.platform_output_type || row.format || ""))) return false;
  const status = String(row.ig_carousel_status || bagOf(row).IG_Carousel_Status || "").trim();
  if (!/^(Assets Ready|Retry Pending)$/i.test(status)) return false;
  const retries = futureRetryMs(row, bagOf(row));
  return retries.some((ms) => ms > nowMs);
}

/** TikTok slideshow/photo package wrongly routed as Video → duration_check Failed. */
export function pastDueTikTokPhotoVideoMisrouteCandidate(row, nowMs = Date.now()) {
  if (!pastDueApprovedBase(row, nowMs)) return false;
  if (row.platform !== "TikTok") return false;
  const pot = String(row.platform_output_type || "");
  const format = String(row.format || "");
  const studio = String(row.studio_output_type || "");
  const photoShape = /Slideshow|Photo Set|Multi-Photo|Carousel/i.test(`${pot} ${format} ${studio}`);
  if (!photoShape) return false;
  const bag = bagOf(row);
  const draftType = String(row.tiktok_draft_type || bag.TikTok_Draft_Type || "").trim();
  if (!/^Video$/i.test(draftType)) return false;
  const err = `${bag.Publish_Error_Message || ""} ${bag.TikTok_Draft_Response_JSON || ""}`;
  const failed = String(row.publish_status || "") === "Failed"
    || /duration_check/i.test(err)
    || String(row.tiktok_draft_status || bag.TikTok_Draft_Status || "") === "Retry Pending";
  return failed;
}

export function pastDueProactiveArmPatch(row, nowMs = Date.now()) {
  const bag = bagOf(row);
  if (pastDueReadyToScheduleArmCandidate(row, nowMs)) {
    const media = predueRecoverableMediaUrl(row, bag);
    const nextBag = {
      ...bag,
      Studio_Publish_Dispatch_Note: "past-due-arm: Ready to Publish",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ready_to_schedule",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    if (String(row.platform_output_type || "") === "Facebook Reel" && media) {
      nextBag.FB_Slideshow_Status = "Video Ready";
      nextBag.FB_Slideshow_Public_URL = media;
    }
    return {
      body: {
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        ...(media && !row.publish_asset_url ? { publish_asset_url: media } : {}),
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_READY_TO_SCHEDULE_ARM",
    };
  }
  if (pastDueIgReelContainerPollCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      Publish_Error_Stage: "",
      Publish_Error_Message: "",
      Publish_Next_Retry_At: null,
      Publish_Retry_Eligible: true,
      Studio_Publish_Dispatch_Note: "past-due-arm: clear RESCUE_SKIP container_in_progress (poll)",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ig_reel_container_poll",
        media_id: String(bag.Platform_Media_ID || "").slice(0, 40),
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        publish_status: "Publishing",
        publish_retry_eligible: true,
        publish_next_retry_at: null,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_REEL_CONTAINER_POLL",
    };
  }
  if (pastDueIgCarouselAp1cNotDueCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      IG_Carousel_Next_Retry_At: null,
      Publish_Next_Retry_At: null,
      Publish_Retry_Eligible: true,
      Studio_Publish_Dispatch_Note: "past-due-arm: clear IG carousel next_retry for AP1C",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "ig_carousel_ap1c_not_due",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    delete nextBag.IG_Carousel_Next_Retry_At;
    delete nextBag.Publish_Next_Retry_At;
    const status = String(row.ig_carousel_status || bag.IG_Carousel_Status || "").trim();
    return {
      body: {
        ...(status === "Retry Pending" ? { ig_carousel_status: "Assets Ready" } : {}),
        ig_carousel_next_retry_at: null,
        publish_next_retry_at: null,
        publish_retry_eligible: true,
        publish_status: "Ready to Publish",
        error_messages: { ...nextBag, IG_Carousel_Status: status === "Retry Pending" ? "Assets Ready" : status },
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_CAROUSEL_AP1C_NOT_DUE",
    };
  }
  if (pastDueTikTokPhotoVideoMisrouteCandidate(row, nowMs)) {
    const nextBag = {
      ...bag,
      TikTok_Draft_Type: "Photo Carousel",
      TikTok_Draft_Status: "Ready for Assets",
      TikTok_Draft_Publish_ID: "",
      TikTok_Publish_ID: "",
      Publish_Error_Stage: "",
      Publish_Error_Message: "",
      Studio_Publish_Dispatch_Note: "past-due-arm: TikTok Photo Set was Video draft; rearm Photo Carousel",
      [PAST_DUE_PROACTIVE_ARM_RECEIPT]: {
        at: new Date(nowMs).toISOString(),
        arm: "tiktok_photo_video_misroute",
        output_number: row.output_number ?? null,
        airtable_record_id: row.airtable_record_id,
      },
    };
    return {
      body: {
        tiktok_draft_type: "Photo Carousel",
        tiktok_draft_status: "Ready for Assets",
        publish_status: "Ready to Publish",
        publish_retry_eligible: true,
        publish_next_retry_at: null,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_TIKTOK_PHOTO_VIDEO_MISROUTE",
    };
  }
  return null;
}

export async function studioHealPastDueProactiveArm(env, options = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { healed: [], dirtyIds: [] };
  }
  const limit = Math.max(1, Math.min(8, Number(options.limit || 6)));
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const due = encodeURIComponent(new Date(nowMs).toISOString());
  const select = [
    "airtable_record_id", "output_number", "platform", "platform_output_type", "format",
    "studio_output_type", "review_status", "output_status", "publish_status",
    "do_not_publish", "test_run_id", "published_at", "platform_post_url",
    "scheduled_post_date", "publish_asset_url", "final_file_url", "studio_preview_url",
    "selected_assets", "error_messages", "ig_carousel_status", "ig_carousel_next_retry_at",
    "publish_next_retry_at", "tiktok_draft_type", "tiktok_draft_status",
  ].join(",");
  const rows = await supabaseRest(env,
    "platform_outputs?test_run_id=is.null&do_not_publish=eq.false"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&scheduled_post_date=lte." + due
    + "&or=("
    + "publish_status.eq." + encodeURIComponent("Ready to Schedule") + ","
    + "publish_status.eq.Failed,"
    + "publish_status.eq." + encodeURIComponent("Ready to Publish") + ","
    + "and(publish_status.eq.Publishing,platform.eq.Instagram)"
    + ")"
    + "&select=" + select
    + "&order=scheduled_post_date.asc&limit=" + Math.max(limit * 4, 24));
  if (!Array.isArray(rows)) throw new Error("past_due_proactive_arm_inventory_unavailable");

  const healed = [];
  const dirtyIds = [];
  for (const row of rows) {
    if (healed.length >= limit) break;
    const patch = pastDueProactiveArmPatch(row, nowMs);
    if (!patch) continue;
    await supabaseRest(env,
      "platform_outputs?airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id),
      { method: "PATCH", body: patch.body });
    dirtyIds.push(row.airtable_record_id);
    healed.push({
      key: patch.key,
      id: row.airtable_record_id,
      output_id: row.output_number ?? null,
    });
  }
  if (healed.length) {
    console.info("Studio Past Due proactive arm heal", JSON.stringify({ count: healed.length, healed }));
  }
  return { healed, dirtyIds: [...new Set(dirtyIds)] };
}
