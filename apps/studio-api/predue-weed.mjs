/**
 * #4038 pre-due weed: schedule-only corrections well before tip.
 * Never pulses providers / fresh-video / Graph / YouTube upload.
 *
 * Arms:
 * 1) wrong_fb_video_stage — FB Reel → Video Ready + Ready to Publish (admits FBS3 at due)
 * 2) wrong_yt_stage — virgin YT1/YT2 → clear stage + Ready to Publish (admits yt0 at due)
 * 3) missing_gallery_manifest — rebuild selected_assets from Selected_Clip_N_URL when present
 * 4) tiktok_handoff_typed_status — email + draft id without typed Delivered status → stamp
 * 5) stale_graph_failed — clear hard graph_failed scratch + Ready to Publish (no pulse)
 * 6) missing_video_pointer / approved_caption_missing — recover from bag only; else desk
 * 7) ready_to_schedule_unarmed — 2h window + media still Ready to Schedule → Ready to Publish
 * 8) ig_carousel_ap0c_scratch — AP0C "no C9" scratch with recoverable slides/preview → clear + Asset Prep
 */
import { TIKTOK_EMAILED_DRAFT_STATUSES } from "./tiktok-emailed-handoff.mjs";
import { factorySupabaseApprovalRows } from "./factory-supabase-approval.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { supabaseRest, studioWriteSource, studioSupabaseConfigured } from "./supabase-pipeline-reads.mjs";
import {
  loadPredueDeskSent,
  rememberPredueDeskSent,
  preDueDeskFingerprint,
  postPreDueDeskIncident,
  preDueRepairBlockedFingerprint,
  postPreDueRepairBlockedDeskIncident,
} from "./predue-rebook.mjs";
import {
  predueRecoverableCaption,
  predueRecoverableMediaUrl,
} from "./predue-hygiene.mjs";

export const PRE_DUE_WEED_REASONS = Object.freeze([
  "wrong_fb_video_stage",
  "wrong_yt_stage",
  "missing_gallery_manifest",
  "tiktok_handoff_typed_status",
  "stale_graph_failed",
  "missing_video_pointer",
  "approved_caption_missing",
  "ready_to_schedule_unarmed",
  "ig_carousel_ap0c_scratch",
]);

/** Hard Graph / FBS3 finish classes safe to clear when no live post evidence. */
export const PREDUE_GRAPH_FAILED_RE = /graph_failed|FBS3_FINISH|FBS3_AMBIGUOUS|GRAPH_FAILED/i;

export const PREDUE_WEED_RECEIPT = "Studio_4038_PreDue_Weed_Repair_Receipt";
export const PREDUE_WEED_LIMIT = 6;
const RECORD = /^rec[A-Za-z0-9]{14}$/;
const GALLERY = new Set(["Instagram Carousel", "Facebook Photo Set", "TikTok Slideshow"]);
const FB_READY = new Set([
  "Video Ready", "Uploading", "Processing", "Reel Processing", "Published", "Publishing",
]);
const YT_WRONG = new Set(["YT1", "YT2"]);
const DELIVERED = TIKTOK_EMAILED_DRAFT_STATUSES[0];

const present = (v) => v != null && String(v).trim() !== "";
const nonempty = (v) => present(v) && (!Array.isArray(v) || v.length > 0)
  && (typeof v !== "object" || Array.isArray(v) || Object.keys(v).length > 0);

function bagOf(entry) {
  const bag = entry?.row?.error_messages || entry?.error_messages;
  return bag && typeof bag === "object" && !Array.isArray(bag) ? { ...bag } : {};
}

export function predueClipUrlsFromBag(bag = {}) {
  const clips = [];
  for (let i = 1; i <= 20; i += 1) {
    const url = String(bag[`Selected_Clip_${i}_URL`] || bag[`Clip_${i}_URL`] || "").trim();
    if (!url) break;
    const mediaId = String(bag[`Selected_Clip_${i}_Media_Asset_ID`] || "").trim();
    clips.push({
      order: i,
      url,
      src: url,
      ...(mediaId ? { media_asset_record_id: mediaId, id: mediaId } : {}),
    });
  }
  return clips;
}

/** Parse Carousel Slides link ids from bag (Airtable/Supabase shaped). */
export function predueCarouselSlideIds(bag = {}) {
  const raw = bag["Carousel Slides"] ?? bag.Carousel_Slides ?? bag.carousel_slides;
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((v) => {
      if (typeof v === "string") return v.trim();
      if (v && typeof v === "object") return String(v.id || v.airtable_record_id || "").trim();
      return "";
    }).filter((id) => RECORD.test(id)))];
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      return predueCarouselSlideIds({ "Carousel Slides": JSON.parse(raw) });
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Load Final/4x5 public URLs for Carousel Slides (schedule-only Supabase read).
 * Rejects incomplete, displaced or duplicate-original packages; no partial manifest.
 */
export async function predueClipsFromCarouselSlideIds(slideIds, {
  rest = null, outputRecordId = "", expectedCount = 0,
} = {}) {
  // Reconstruction requires the entire original ordered package, not a URL-only
  // subset. Different lettered derivatives may refer to the same Drive source.
  if (typeof rest !== "function" || !RECORD.test(outputRecordId)
      || !Number.isInteger(expectedCount) || expectedCount < 2 || expectedCount > 20
      || !Array.isArray(slideIds) || slideIds.length !== expectedCount
      || !slideIds.every((id) => RECORD.test(id))
      || new Set(slideIds).size !== expectedCount) return [];
  const ids = slideIds;
  const rows = await rest(
    "carousel_slides?airtable_record_id=in.(" + ids.map(encodeURIComponent).join(",") + ")"
    + "&deleted_from_carousel=eq.false"
    + "&select=airtable_record_id,current_order,fields&limit=40",
  );
  if (!Array.isArray(rows) || rows.length !== expectedCount) return [];
  const byId = new Map(rows.map((r) => [String(r.airtable_record_id || ""), r]));
  const seen = new Set();
  const sources = new Set();
  const clips = [];
  for (const id of ids) {
    const row = byId.get(id);
    if (!row) return [];
    const fields = row.fields && typeof row.fields === "object" ? row.fields : {};
    const order = clips.length + 1;
    const linked = fields["Platform Output"];
    const file = String(fields.Asset_4x5_File_URL || "").trim();
    const fromFile = file.match(/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)(?:\/|$)/)?.[1] || "";
    const stored = String(fields["Google Drive File ID"] || "").trim();
    const source = stored || fromFile;
    const url = String(
      fields.Asset_4x5_Public_URL
      || fields["Final Image URL"]
      || fields["Current Image URL"]
      || "",
    ).trim();
    if (!Array.isArray(linked) || linked.length !== 1 || linked[0] !== outputRecordId
        || Number(row.current_order) !== order || Number(fields["Slide Number"]) !== order
        || (present(fields["Current Order"]) && Number(fields["Current Order"]) !== order)
        || fields["Deleted From Carousel"] === true
        || !/^https?:\/\//i.test(url) || seen.has(url)
        || !/^[A-Za-z0-9_-]+$/.test(source) || (stored && fromFile && stored !== fromFile)
        || sources.has(source)) return [];
    seen.add(url);
    sources.add(source);
    clips.push({ order, url, src: url, slide_id: id });
  }
  return clips;
}

/** Extra classify reasons for the weed arms (mutates reasons array). */
export function appendPreDueWeedReasons(row, reasons) {
  if (!row || !Array.isArray(reasons)) return reasons;
  const type = String(row.platform_output_type || "");
  const platform = String(row.platform || "");
  const media = present(row.final_file_url) || present(row.publish_asset_url)
    || present(row.studio_preview_url);
  const fbStatus = String(row.fb_slideshow_status || "").trim();
  const ytStage = String(row.youtube_stage || "").trim();
  const ytVideo = String(row.youtube_video_id || "").trim();
  const ytJob = String(row.youtube_upload_job_id || "").trim();
  const ttEmail = String(row.tiktok_email_sent_at || "").trim();
  const ttDraft = String(row.tiktok_draft_publish_id || "").trim();
  const ttStatus = String(row.tiktok_draft_status || "").trim();
  const igErr = String(row.ig_carousel_error || "").trim();
  const igStatus = String(row.ig_carousel_status || "").trim();

  if (platform === "Facebook" && type === "Facebook Reel" && media && !FB_READY.has(fbStatus)) {
    reasons.push("wrong_fb_video_stage");
  }
  if (platform === "YouTube" && ["YouTube Short", "YouTube Longform"].includes(type) && media
      && YT_WRONG.has(ytStage) && !ytVideo && !ytJob) {
    reasons.push("wrong_yt_stage");
  }
  // Gallery: keep existing missing_gallery_manifest from classifyPreDue; weed repairs when clip URLs exist.
  if (platform === "TikTok" && ttEmail && ttDraft && !TIKTOK_EMAILED_DRAFT_STATUSES.includes(ttStatus)) {
    reasons.push("tiktok_handoff_typed_status");
  }
  const errStage = String(row.publish_error_stage || "").trim();
  const livePost = present(row.platform_post_id) || present(row.published_at) || present(row.platform_post_url)
    || present(ytVideo);
  if (errStage && PREDUE_GRAPH_FAILED_RE.test(errStage) && !livePost && media) {
    reasons.push("stale_graph_failed");
  }
  // AP0C "no C9" parks Retry Pending forever unless scratch is cleared before tip (NYC 10951).
  if (platform === "Instagram" && type === "Instagram Carousel"
      && /no C9 final slides/i.test(igErr)
      && (media || nonempty(row.selected_assets) || ["Retry Pending", "Preparing Assets", "Ready for Asset Prep", ""].includes(igStatus))) {
    reasons.push("ig_carousel_ap0c_scratch");
  }
  return reasons;
}

export function preDueWeedEligible(item, nowMs = Date.now()) {
  if (!item || !RECORD.test(String(item.id || ""))) return false;
  if (!["2h", "24h", "48h"].includes(item.window)) return false;
  if (!Array.isArray(item.reasons) || !item.reasons.length) return false;
  if (!item.reasons.some((r) => PRE_DUE_WEED_REASONS.includes(r))) return false;
  const due = Date.parse(item.due);
  return Number.isFinite(due) && due > nowMs;
}

export function preDueWeedRepairable(entry, item, nowMs = Date.now()) {
  const row = entry?.row;
  if (!row || !RECORD.test(String(row.airtable_record_id || ""))) return { ok: false, reason: "identity_unverified" };
  if (row.publish_method !== "Automated") return { ok: false, reason: "not_automated" };
  if (row.review_status !== "Approved" || row.output_status !== "Approved for Publishing") {
    return { ok: false, reason: "not_approved_for_publishing" };
  }
  if (row.do_not_publish !== false || row.auto_publish_enabled !== true) return { ok: false, reason: "publish_gates" };
  if (row.published_at || row.platform_post_url || row.publish_hold_reason) return { ok: false, reason: "provider_or_hold" };
  if (/published|posted|failed|publishing/i.test(String(row.publish_status || ""))) {
    return { ok: false, reason: "active_publish_status" };
  }
  const due = Date.parse(String(row.scheduled_post_date || ""));
  if (!Number.isFinite(due) || due <= nowMs) return { ok: false, reason: "not_pre_due" };
  const reasons = Array.isArray(item?.reasons) ? item.reasons : [];
  const bag = bagOf(entry);
  const actions = [];

  if (reasons.includes("wrong_fb_video_stage")) {
    const media = predueRecoverableMediaUrl(row, bag)
      || String(row.publish_asset_url || row.final_file_url || row.studio_preview_url || bag.FB_Slideshow_Public_URL || "").trim();
    if (!media) return { ok: false, reason: "fb_media_missing" };
    const status = String(bag.FB_Slideshow_Status || "").trim();
    if (FB_READY.has(status)) return { ok: false, reason: "fb_already_ready" };
    actions.push("stamp_fb_video_ready");
  }
  if (reasons.includes("ready_to_schedule_unarmed")) {
    // Only arm inside the 2h tip window — earlier Ready to Schedule is intentional.
    // Non-2h tips keep the classify reason for desk visibility without failing other arms.
    // Never re-arm hard asset holds (IG Story still-only ASSET_DURATION) into Past Due.
    const assetHold = /^(ASSET_DURATION|TIKTOK_9X16_REQUIRED|FB_STORY_NO_MEDIA)$/i
      .test(String(bag.Publish_Error_Stage || row.publish_error_stage || "").trim());
    const canArm = String(item?.window || "") === "2h"
      && String(row.publish_status || "").trim() === "Ready to Schedule"
      && !assetHold
      && (predueRecoverableMediaUrl(row, bag)
        || present(row.publish_asset_url) || present(row.final_file_url)
        || present(row.studio_preview_url) || nonempty(row.selected_assets));
    if (canArm) actions.push("arm_ready_to_publish");
  }
  if (reasons.includes("ig_carousel_ap0c_scratch")) {
    if (String(row.platform || "") === "Instagram"
        && String(row.platform_output_type || "") === "Instagram Carousel") {
      const igErr = String(bag.IG_Carousel_Error_Message || row.ig_carousel_error || "").trim();
      const recoverable = nonempty(row.selected_assets)
        || predueClipUrlsFromBag(bag).length >= 2
        || predueCarouselSlideIds(bag).length >= 2
        || present(row.studio_preview_url) || present(row.publish_asset_url);
      if (/no C9 final slides/i.test(igErr) && recoverable) {
        actions.push("clear_ap0c_no_c9_scratch");
      }
    }
  }
  if (reasons.includes("wrong_yt_stage")) {
    const stage = String(row.youtube_stage || bag.YouTube_Stage || "").trim();
    if (!YT_WRONG.has(stage)) return { ok: false, reason: "yt_stage_not_wrong" };
    if (present(bag.YouTube_Video_ID) || present(bag.YouTube_Upload_Job_ID)) {
      return { ok: false, reason: "yt_has_remote_evidence" };
    }
    actions.push("clear_yt_wrong_stage");
  }
  if (reasons.includes("missing_gallery_manifest")) {
    if (!GALLERY.has(String(row.platform_output_type || ""))) return { ok: false, reason: "not_gallery" };
    if (nonempty(row.selected_assets)) return { ok: false, reason: "gallery_already_present" };
    const clips = predueClipUrlsFromBag(bag);
    const slideIds = predueCarouselSlideIds(bag);
    if (slideIds.length >= 2) actions.push("rebuild_gallery_from_carousel_slides");
    else if (slideIds.length === 0 && clips.length >= 2) actions.push("rebuild_gallery_manifest");
    else return { ok: false, reason: "gallery_clip_urls_insufficient" };
  }
  if (reasons.includes("tiktok_handoff_typed_status")) {
    if (String(row.platform || "") !== "TikTok") return { ok: false, reason: "not_tiktok" };
    const email = String(bag.TikTok_Draft_Email_Sent_At || "").trim();
    const draft = String(bag.TikTok_Draft_Publish_ID || "").trim();
    const status = String(row.tiktok_draft_status || bag.TikTok_Draft_Status || "").trim();
    if (!email || !draft) return { ok: false, reason: "tiktok_handoff_incomplete" };
    if (TIKTOK_EMAILED_DRAFT_STATUSES.includes(status)) return { ok: false, reason: "tiktok_already_typed" };
    actions.push("stamp_tiktok_typed_status");
  }
  if (reasons.includes("stale_graph_failed")) {
    const stage = String(bag.Publish_Error_Stage || row.publish_error_stage || "").trim();
    if (!PREDUE_GRAPH_FAILED_RE.test(stage)) return { ok: false, reason: "graph_stage_not_stale" };
    if (present(bag.Platform_Post_ID) || present(bag.YouTube_Video_ID)
        || row.published_at || row.platform_post_url) {
      return { ok: false, reason: "graph_has_live_evidence" };
    }
    const media = predueRecoverableMediaUrl(row, bag);
    if (!media) return { ok: false, reason: "graph_media_missing" };
    actions.push("clear_stale_graph_failed");
  }
  if (reasons.includes("missing_video_pointer")) {
    if (GALLERY.has(String(row.platform_output_type || ""))) {
      return { ok: false, reason: "gallery_uses_manifest" };
    }
    if (present(row.final_file_url) || present(row.publish_asset_url)) {
      return { ok: false, reason: "video_pointer_present" };
    }
    if (!predueRecoverableMediaUrl(row, bag)) return { ok: false, reason: "video_pointer_unrecoverable" };
    actions.push("recover_video_pointer_from_bag");
  }
  if (reasons.includes("approved_caption_missing")) {
    if (typeof row.output_caption === "string" && row.output_caption.trim()) {
      return { ok: false, reason: "caption_present" };
    }
    if (!predueRecoverableCaption(row, bag)) return { ok: false, reason: "caption_unrecoverable" };
    actions.push("recover_caption_from_bag");
  }

  if (!actions.length) return { ok: false, reason: "no_weed_action" };
  return { ok: true, due, actions };
}

export function buildPreDueWeedPatch(entry, item, nowMs = Date.now()) {
  const gate = preDueWeedRepairable(entry, item, nowMs);
  if (!gate.ok) return null;
  const row = entry.row;
  const bag = bagOf(entry);
  const actions = gate.actions;
  const body = { updated_at: new Date(nowMs).toISOString() };
  const nextBag = { ...bag };

  if (actions.includes("stamp_fb_video_ready") || actions.includes("clear_stale_graph_failed")) {
    const media = predueRecoverableMediaUrl(row, bag)
      || String(row.publish_asset_url || row.final_file_url || row.studio_preview_url || bag.FB_Slideshow_Public_URL || "").trim();
    if (String(row.platform || "") === "Facebook" || actions.includes("stamp_fb_video_ready")) {
      nextBag.FB_Slideshow_Status = "Video Ready";
      if (media) nextBag.FB_Slideshow_Public_URL = media;
      if (media && !body.publish_asset_url) body.publish_asset_url = media;
    }
    nextBag.Publish_Error_Stage = "";
    nextBag.Publish_Error_Message = "";
    nextBag.FB_Slideshow_Last_Error = "";
    body.publish_status = "Ready to Publish";
    body.publish_retry_eligible = true;
  }
  if (actions.includes("arm_ready_to_publish")) {
    body.publish_status = "Ready to Publish";
    body.publish_retry_eligible = true;
    nextBag.Studio_Publish_Dispatch_Note = "predue-weed: arm Ready to Publish (2h)";
  }
  if (actions.includes("clear_ap0c_no_c9_scratch")) {
    nextBag.IG_Carousel_Error_Stage = "";
    nextBag.IG_Carousel_Error_Message = "";
    nextBag.IG_Carousel_Next_Retry_At = null;
    body.ig_carousel_status = "Ready for Asset Prep";
    nextBag.IG_Carousel_Status = "Ready for Asset Prep";
    body.publish_status = "Ready to Publish";
    body.publish_retry_eligible = true;
    nextBag.Publish_Retry_Eligible = true;
    nextBag.Publish_Next_Retry_At = null;
    nextBag.Studio_Publish_Dispatch_Note = "predue-weed: clear AP0C no-C9 scratch";
  }
  if (actions.includes("clear_yt_wrong_stage")) {
    body.youtube_stage = null;
    nextBag.YouTube_Stage = "";
    nextBag.YouTube_Upload_Job_ID = "";
    nextBag.YouTube_Video_ID = "";
    nextBag.Publish_Error_Stage = "";
    nextBag.Publish_Error_Message = "";
    body.publish_status = "Ready to Publish";
    body.publish_retry_eligible = true;
  }
  if (actions.includes("rebuild_gallery_manifest") || actions.includes("rebuild_gallery_from_carousel_slides")) {
    const clips = Array.isArray(entry._predueCarouselClips) && entry._predueCarouselClips.length >= 2
      ? entry._predueCarouselClips
      : predueClipUrlsFromBag(bag);
    if (clips.length < 2) return null;
    const source = actions.includes("rebuild_gallery_from_carousel_slides")
      ? "predue_weed_carousel_slides"
      : "predue_weed_selected_clip_urls";
    const manifest = { selected_clips: clips, source, version: 1 };
    body.selected_assets = manifest;
    nextBag.Selected_Assets_JSON = JSON.stringify(manifest);
    nextBag.Selected_Clip_Count = String(clips.length);
    for (let i = 0; i < clips.length; i += 1) {
      nextBag[`Selected_Clip_${i + 1}_URL`] = clips[i].url;
    }
    if (!nonempty(row.render_clip_list)) {
      body.render_clip_list = { clips, source, version: 1 };
    }
    // Admit FB0 / AP0C asset staging at due without pulsing from this lease.
    if (String(row.platform || "") === "Facebook") {
      nextBag.FB_Publish_Status = "Ready for Assets";
    }
    body.publish_status = "Ready to Publish";
    body.publish_retry_eligible = true;
  }
  if (actions.includes("stamp_tiktok_typed_status")) {
    body.tiktok_draft_status = DELIVERED;
    nextBag.TikTok_Draft_Status = DELIVERED;
    nextBag.TikTok_Draft_Delivered_At = bag.TikTok_Draft_Delivered_At
      || bag.TikTok_Draft_Email_Sent_At
      || new Date(nowMs).toISOString();
  }
  if (actions.includes("recover_video_pointer_from_bag")) {
    const media = predueRecoverableMediaUrl(row, bag);
    body.final_file_url = media;
    body.publish_asset_url = media;
    nextBag.Final_File_URL = media;
    nextBag.Publish_Asset_URL = media;
    body.publish_status = "Ready to Publish";
    body.publish_retry_eligible = true;
  }
  if (actions.includes("recover_caption_from_bag")) {
    const caption = predueRecoverableCaption(row, bag);
    body.output_caption = caption;
    nextBag.Output_Caption = caption;
    nextBag.Caption = caption;
  }

  nextBag[PREDUE_WEED_RECEIPT] = {
    state: "committed",
    actions,
    output_record_id: row.airtable_record_id,
    platform: row.platform,
    output_type: row.platform_output_type,
    planned_at: new Date(nowMs).toISOString(),
    owner_directive: "issue_4038_predue_weed",
  };
  body.error_messages = nextBag;
  return { actions, body };
}

async function applyWeedPatch(entry, item, { nowMs, rest }) {
  const gate = preDueWeedRepairable(entry, item, nowMs);
  if (gate.ok && gate.actions.includes("rebuild_gallery_from_carousel_slides")) {
    const slideIds = predueCarouselSlideIds(bagOf(entry));
    const typedCount = Number(entry.row.selected_clip_count || 0);
    const bagCount = Number(bagOf(entry).Selected_Clip_Count || 0);
    if ((present(entry.row.selected_clip_count) && !Number.isInteger(typedCount))
        || (present(bagOf(entry).Selected_Clip_Count) && !Number.isInteger(bagCount))
        || (typedCount && bagCount && typedCount !== bagCount)) {
      return { ok: false, reason: "gallery_carousel_slides_unresolved", provider_calls: 0, writes: 0 };
    }
    const clips = await predueClipsFromCarouselSlideIds(slideIds, {
      rest, outputRecordId: entry.row.airtable_record_id, expectedCount: typedCount || bagCount,
    });
    if (clips.length < 2) {
      return { ok: false, reason: "gallery_carousel_slides_unresolved", provider_calls: 0, writes: 0 };
    }
    entry._predueCarouselClips = clips;
  }
  const built = buildPreDueWeedPatch(entry, item, nowMs);
  if (!built) return { ok: false, reason: "weed_patch_unavailable", provider_calls: 0, writes: 0 };
  const row = entry.row;
  const selector = "platform_outputs?id=eq." + encodeURIComponent(row.id)
    + "&airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id)
    + "&updated_at=eq." + encodeURIComponent(row.updated_at)
    + "&scheduled_post_date=eq." + encodeURIComponent(row.scheduled_post_date)
    + "&published_at=is.null&platform_post_url=is.null&do_not_publish=eq.false"
    + "&auto_publish_enabled=eq.true&publish_method=eq.Automated"
    + "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing"
    + "&publish_hold_set_at=is.null&test_run_id=is.null";
  const updated = await rest(selector, {
    method: "PATCH",
    body: built.body,
    headers: { Prefer: "return=representation" },
  });
  if (!Array.isArray(updated) || updated.length !== 1) {
    return { ok: false, reason: "weed_cas_miss", provider_calls: 0, writes: 0 };
  }
  return {
    ok: true,
    actions: built.actions,
    provider_calls: 0,
    writes: 1,
    kind: "predue_weed_repair",
    action: built.actions.join("+"),
    scheduled_for: row.scheduled_post_date,
  };
}

export function preDueWeedCommittedIds(result) {
  if (!result || !Array.isArray(result.repaired)) return [];
  return [...new Set(result.repaired
    .map((row) => String(row?.output_record_id || ""))
    .filter((id) => RECORD.test(id)))];
}

export async function runPreDueWeedRepair(env, {
  readiness,
  now = Date.now,
  rest = (query, options) => supabaseRest(env, query, options),
  read = async (id) => (await factorySupabaseApprovalRows(env, [id])).get(id),
  lock = (id, fn) => withOutputApprovalLock(env.STUDIO_MEDIA, id, fn),
  sourceOk = () => studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env),
  healthy = () => true,
  ticket = (item, opts) => postPreDueDeskIncident(env, item, opts),
  ticketBlocked = (item, reason, opts) => postPreDueRepairBlockedDeskIncident(env, item, reason, opts),
  loadDeskSent = (bucket, nowMs) => loadPredueDeskSent(bucket, nowMs),
} = {}) {
  if (!sourceOk() || !env?.STUDIO_MEDIA || !healthy()) {
    return { status: "unavailable", reason: "canonical_source_required", provider_calls: 0, output_writes: 0 };
  }
  if (readiness?.status !== "structural_scan_only" || !Array.isArray(readiness.items)) {
    return { status: "unavailable", reason: "readiness_required", provider_calls: 0, output_writes: 0 };
  }
  const nowMs = now();
  const deskSent = await loadDeskSent(env.STUDIO_MEDIA, nowMs);
  const repaired = [];
  const blocked = [];
  const ticketed = [];
  let weeds = 0;
  let outputWrites = 0;

  const candidates = readiness.items
    .filter((item) => preDueWeedEligible(item, nowMs))
    .sort((a, b) => Date.parse(a.due) - Date.parse(b.due) || String(a.id).localeCompare(String(b.id)));

  for (const item of candidates) {
    if (weeds >= PREDUE_WEED_LIMIT) break;
    try {
      const booked = await lock(item.id, async () => {
        const entry = await read(item.id);
        const gate = preDueWeedRepairable(entry, item, nowMs);
        if (!gate.ok) return { ok: false, reason: gate.reason, stage: "gate" };
        return applyWeedPatch(entry, item, { nowMs, rest });
      });
      if (booked?.ok) {
        weeds += 1;
        outputWrites += booked.writes || 1;
        repaired.push({
          output_record_id: item.id,
          scheduled_for: booked.scheduled_for,
          action: booked.action,
          kind: "predue_weed_repair",
          actions: booked.actions,
        });
        continue;
      }
      const reason = booked?.reason || "weed_failed";
      // Unrepairable gallery/stage stay ticket-only in 2h via clock rebook path.
      if (["gallery_clip_urls_insufficient", "gallery_carousel_slides_unresolved",
        "gallery_already_present", "fb_already_ready",
        "yt_stage_not_wrong", "tiktok_already_typed", "tiktok_handoff_incomplete",
        "caption_unrecoverable", "video_pointer_unrecoverable", "caption_present",
        "video_pointer_present", "graph_stage_not_stale", "graph_has_live_evidence",
        "not_pre_due", "no_weed_action"].includes(reason)) {
        // Unrecoverable caption/media/graph/gallery still fall through to 2h desk below.
        continue;
      }
      const fingerprint = preDueRepairBlockedFingerprint(item, reason);
      if (!deskSent.fingerprints[fingerprint] && item.window === "2h") {
        const desk = await ticketBlocked(item, reason, { nowMs });
        if (desk?.ok) {
          await rememberPredueDeskSent(env.STUDIO_MEDIA, deskSent, fingerprint, nowMs);
          deskSent.fingerprints[fingerprint] = new Date(nowMs).toISOString();
        }
        blocked.push({ id: item.id, reason, fingerprint, ok: !!desk?.ok });
        ticketed.push(blocked[blocked.length - 1]);
      }
    } catch {
      // next candidate
    }
  }

  // 2h unrepaired weed risks still desk once (measure + escalate).
  const repairedIds = new Set(repaired.map((r) => r.output_record_id));
  for (const item of readiness.items) {
    if (item.window !== "2h") continue;
    if (!preDueWeedEligible(item, nowMs)) continue;
    if (repairedIds.has(item.id)) continue;
    const fingerprint = preDueDeskFingerprint(item);
    if (deskSent.fingerprints[fingerprint]) {
      ticketed.push({ id: item.id, fingerprint, ok: true, skipped: true });
      continue;
    }
    const desk = await ticket(item, { nowMs });
    if (desk?.ok) {
      await rememberPredueDeskSent(env.STUDIO_MEDIA, deskSent, fingerprint, nowMs);
      deskSent.fingerprints[fingerprint] = new Date(nowMs).toISOString();
    }
    ticketed.push({ id: item.id, fingerprint, ok: !!desk?.ok, skipped: false });
  }

  if (repaired.length) {
    return {
      status: "repaired",
      repaired,
      weeds,
      provider_calls: 0,
      output_writes: outputWrites,
      ticketed,
      blocked,
      inspected: candidates.length,
    };
  }
  return {
    status: ticketed.length ? "ticketed_only" : "no_predue_weed_repair",
    repaired: [],
    weeds: 0,
    provider_calls: 0,
    output_writes: 0,
    ticketed,
    blocked,
    inspected: candidates.length,
  };
}
