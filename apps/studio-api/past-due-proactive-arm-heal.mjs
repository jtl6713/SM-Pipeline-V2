/**
 * Past-due schedule-only arming for shapes predue weed could not finish before tip.
 *
 * 1) ready_to_schedule_armed — Approved + due + CDN/media still Ready to Schedule
 *    → Ready to Publish (LA 6835/6839 class after MAE rebook).
 * 2) ig_reel_container_poll — Publishing + RESCUE_SKIP + container_in_progress WITH
 *    Platform_Media_ID → clear RESCUE_SKIP so IG orch can poll (11419/11458/11476).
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

export function pastDueReadyToScheduleArmCandidate(row, nowMs = Date.now()) {
  if (!row || row.test_run_id || row.do_not_publish === true) return false;
  if (row.published_at || row.platform_post_url) return false;
  if (String(row.review_status || "").trim() !== "Approved") return false;
  if (String(row.output_status || "").trim() !== "Approved for Publishing") return false;
  if (String(row.publish_status || "").trim() !== "Ready to Schedule") return false;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due > nowMs) return false;
  return hasMedia(row, bagOf(row));
}

export function pastDueIgReelContainerPollCandidate(row, nowMs = Date.now()) {
  if (!row || row.platform !== "Instagram") return false;
  if (!/Reel/i.test(String(row.platform_output_type || ""))) return false;
  if (row.test_run_id || row.do_not_publish === true) return false;
  if (row.published_at || row.platform_post_url) return false;
  if (String(row.review_status || "").trim() !== "Approved") return false;
  if (String(row.output_status || "").trim() !== "Approved for Publishing") return false;
  if (String(row.publish_status || "").trim() !== "Publishing") return false;
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due > nowMs) return false;
  const bag = bagOf(row);
  const stage = String(bag.Publish_Error_Stage || row.publish_error_stage || "").trim();
  const msg = String(bag.Publish_Error_Message || row.publish_error_message || "").trim();
  if (!/RESCUE_SKIP/i.test(stage) || !/container_in_progress/i.test(msg)) return false;
  return Boolean(String(bag.Platform_Media_ID || row.platform_media_id || "").trim());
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
        publish_error_stage: null,
        publish_error_message: null,
        publish_next_retry_at: null,
        error_messages: nextBag,
        updated_at: new Date(nowMs).toISOString(),
      },
      key: "PAST_DUE_IG_REEL_CONTAINER_POLL",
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
    "airtable_record_id", "output_number", "platform", "platform_output_type",
    "review_status", "output_status", "publish_status", "do_not_publish", "test_run_id",
    "published_at", "platform_post_url", "scheduled_post_date", "publish_asset_url",
    "final_file_url", "studio_preview_url", "selected_assets", "error_messages",
  ].join(",");
  const rows = await supabaseRest(env,
    "platform_outputs?test_run_id=is.null&do_not_publish=eq.false"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&published_at=is.null&platform_post_url=is.null"
    + "&scheduled_post_date=lte." + due
    + "&or=("
    + "publish_status.eq." + encodeURIComponent("Ready to Schedule") + ","
    + "and(publish_status.eq.Publishing,platform.eq.Instagram)"
    + ")"
    + "&select=" + select
    + "&order=scheduled_post_date.asc&limit=" + Math.max(limit * 3, 18));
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
