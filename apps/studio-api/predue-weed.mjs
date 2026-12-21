import {fbPhotoRequiresReconciliation} from "./fb-photo-reconciliation.mjs";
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
 * 9) ig_carousel_native_identity_incomplete — lettered IG carousel missing Drive/4:5 identity
 *    or a non-array render list → restamp from canonical slides (no Graph)
 */
import { TIKTOK_EMAILED_DRAFT_STATUSES } from "./tiktok-emailed-handoff.mjs";
import { factorySupabaseApprovalRows } from "./factory-supabase-approval.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { supabaseRest, studioWriteSource, studioSupabaseConfigured, isSupabasePoolOrTimeoutError } from "./supabase-pipeline-reads.mjs";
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
  "ig_carousel_native_identity_incomplete",
]);

/** Hard Graph / FBS3 finish classes safe to clear when no live post evidence. */
export const PREDUE_GRAPH_FAILED_RE = /graph_failed|FBS3_FINISH|FBS3_AMBIGUOUS|GRAPH_FAILED/i;

export const PREDUE_WEED_RECEIPT = "Studio_4038_PreDue_Weed_Repair_Receipt";
export const PREDUE_WEED_LIMIT = 6;
const PREDUE_WEED_CURSOR_KEY = "quality/predue-weed-attempt-cursor-v1.json";
const PREDUE_WEED_ADMISSION_MS = 30_000;
const PREDUE_WEED_PRESSURE_BACKOFF_MS = 120_000;
const RECORD = /^rec[A-Za-z0-9]{14}$/;
const DRIVE_ID = /^[A-Za-z0-9_-]+$/;
const PUBLIC_STILL = /^https:\/\/media\.chicagoshining\.com\/studio\/previews\/.+\.(?:jpe?g|png|webp)$/i;
const DRIVE_FILE = /^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)(?:\/|$)/;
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
    const family = String(fields.Asset_Family_Key || "").trim() || source;
    clips.push({
      order, url, src: url, slide_id: id,
      aspect_ratio: "4:5",
      google_drive_file_id: source,
      googleDriveFileId: source,
      google_drive_url: file || `https://drive.google.com/file/d/${source}/view`,
      media_asset_record_id: family,
      mediaAssetRecordId: family,
    });
  }
  return clips;
}

function selectedClipList(row) {
  const assets = row?.selected_assets;
  const parsed = typeof assets === "string" ? (() => { try { return JSON.parse(assets); } catch { return null; } })() : assets;
  const clips = parsed && typeof parsed === "object" ? parsed.selected_clips : null;
  return Array.isArray(clips) ? clips : [];
}

function clipDriveId(clip) {
  return String(clip?.google_drive_file_id || clip?.googleDriveFileId || "").trim();
}

/** IG native preflight needs Drive/4:5 identity and a bare render-clip array. */
export function predueIgCarouselNativeIdentityIncomplete(row) {
  if (String(row?.platform || "") !== "Instagram") return false;
  if (String(row?.platform_output_type || "") !== "Instagram Carousel") return false;
  const clips = selectedClipList(row);
  if (clips.length < 2) return false;
  if (!Array.isArray(row?.render_clip_list)) return true;
  if (row.render_clip_list.length !== clips.length) return true;
  return clips.some((clip) => String(clip?.aspect_ratio || "").trim() !== "4:5" || !DRIVE_ID.test(clipDriveId(clip)));
}

function slideOutputNumber(fields) {
  const raw = fields?.PO_Output_ID;
  if (Array.isArray(raw)) return Number(raw[0]);
  return Number(raw);
}

/**
 * Prove each linked slide's public URL, order, approval and Drive source.
 * Returns clip identity plus the slide field stamps still missing on SoR.
 */
export async function predueNativeCarouselIdentity(slideIds, {
  rest = null, outputRecordId = "", outputNumber = 0, expectedCount = 0,
} = {}) {
  const clips = await predueClipsFromCarouselSlideIds(slideIds, { rest, outputRecordId, expectedCount });
  if (clips.length < 2) return { ok: false, reason: "gallery_carousel_slides_unresolved", clips: [], slidePatches: [] };
  const rows = await rest(
    "carousel_slides?airtable_record_id=in.(" + slideIds.map(encodeURIComponent).join(",") + ")"
    + "&deleted_from_carousel=eq.false"
    + "&select=airtable_record_id,current_order,updated_at,fields&limit=40",
  );
  if (!Array.isArray(rows) || rows.length !== clips.length) {
    return { ok: false, reason: "gallery_carousel_slides_unresolved", clips: [], slidePatches: [] };
  }
  const byId = new Map(rows.map((row) => [String(row.airtable_record_id || ""), row]));
  const slidePatches = [];
  for (const clip of clips) {
    const row = byId.get(clip.slide_id);
    const fields = row?.fields && typeof row.fields === "object" ? row.fields : null;
    if (!fields) return { ok: false, reason: "gallery_carousel_slides_unresolved", clips: [], slidePatches: [] };
    const publicUrl = String(fields.Asset_4x5_Public_URL || "").trim();
    const igUrl = String(fields.IG_Public_Asset_URL || "").trim();
    const outputId = slideOutputNumber(fields);
    if (!PUBLIC_STILL.test(clip.url) || publicUrl !== clip.url
        || String(fields.Asset_4x5_Public_Status || "").trim().toLowerCase() !== "ready"
        || String(fields.IG_Public_Asset_Status || "").trim().toLowerCase() !== "ready"
        || (igUrl && igUrl !== clip.url)
        || (Number.isFinite(outputId) && outputId > 0 && outputId !== Number(outputNumber))
        || fields.Shared_Asset_Approved !== true
        || String(fields["Review Status"] || "").trim() !== "Final Approved") {
      return { ok: false, reason: "gallery_carousel_identity_unproven", clips: [], slidePatches: [] };
    }
    const next = { ...fields };
    let changed = false;
    if (String(fields["Google Drive File ID"] || "").trim() !== clip.google_drive_file_id) {
      if (String(fields["Google Drive File ID"] || "").trim()) {
        return { ok: false, reason: "gallery_carousel_identity_unproven", clips: [], slidePatches: [] };
      }
      next["Google Drive File ID"] = clip.google_drive_file_id;
      changed = true;
    }
    if (!String(fields.Asset_Family_Key || "").trim()) {
      next.Asset_Family_Key = clip.media_asset_record_id;
      changed = true;
    }
    if (fields["Approved For Final"] !== true) {
      next["Approved For Final"] = true;
      changed = true;
    }
    if (!igUrl) {
      next.IG_Public_Asset_URL = clip.url;
      changed = true;
    }
    if (changed) {
      slidePatches.push({
        id: clip.slide_id,
        updated_at: row.updated_at || null,
        fields: next,
      });
    }
  }
  return { ok: true, clips, slidePatches };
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
  if (predueIgCarouselNativeIdentityIncomplete(row)
      || (platform === "Instagram" && type === "Instagram Carousel"
        && /RETRY-FENCED|native_ig_gallery_manifest_incomplete|native_ig_gallery_original_source_mismatch/i.test(igErr))) {
    reasons.push("ig_carousel_native_identity_incomplete");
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
  if (fbPhotoRequiresReconciliation(row,bag)) return { ok:false, reason:"fb_photo_reconciliation_required" };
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
  if (reasons.includes("ig_carousel_native_identity_incomplete")) {
    if (String(row.platform || "") !== "Instagram"
        || String(row.platform_output_type || "") !== "Instagram Carousel") {
      return { ok: false, reason: "not_ig_carousel" };
    }
    const slideIds = predueCarouselSlideIds(bag);
    const clipIds = selectedClipList(row).map((clip) => String(clip?.slide_id || "").trim()).filter((id) => RECORD.test(id));
    if (slideIds.length < 2 && clipIds.length < 2) {
      return { ok: false, reason: "gallery_carousel_slides_unresolved" };
    }
    actions.push("restore_ig_carousel_native_identity");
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
    if (!nonempty(row.render_clip_list) || String(row.platform_output_type || "") === "Instagram Carousel") {
      body.render_clip_list = String(row.platform_output_type || "") === "Instagram Carousel"
        ? clips
        : { clips, source, version: 1 };
    }
    // Admit FB0 / AP0C asset staging at due without pulsing from this lease.
    if (String(row.platform || "") === "Facebook") {
      nextBag.FB_Publish_Status = "Ready for Assets";
    }
    body.publish_status = "Ready to Publish";
    body.publish_retry_eligible = true;
  }
  if (actions.includes("restore_ig_carousel_native_identity")) {
    const clips = Array.isArray(entry._predueNativeClips) ? entry._predueNativeClips : [];
    if (clips.length < 2) return null;
    const manifest = { selected_clips: clips, source: "predue_weed_native_identity", version: 1 };
    body.selected_assets = manifest;
    body.render_clip_list = clips;
    body.selected_clip_count = clips.length;
    body.ig_carousel_status = "Ready for Asset Prep";
    body.publish_retry_eligible = true;
    body.publish_next_retry_at = null;
    nextBag.Selected_Assets_JSON = JSON.stringify(manifest);
    nextBag.Selected_Clip_Count = String(clips.length);
    nextBag.IG_Carousel_Status = "Ready for Asset Prep";
    nextBag.IG_Carousel_Error_Stage = "";
    nextBag.IG_Carousel_Error_Message = "";
    nextBag.IG_Carousel_Next_Retry_At = "";
    nextBag.Publish_Retry_Eligible = true;
    for (let i = 0; i < clips.length; i += 1) {
      nextBag[`Selected_Clip_${i + 1}_URL`] = clips[i].url;
    }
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
  if (gate.ok && gate.actions.includes("restore_ig_carousel_native_identity")) {
    const bag = bagOf(entry);
    const slideIds = predueCarouselSlideIds(bag);
    const clipIds = selectedClipList(entry.row).map((clip) => String(clip?.slide_id || "").trim()).filter((id) => RECORD.test(id));
    const ids = slideIds.length >= 2 ? slideIds : clipIds;
    const typedCount = Number(entry.row.selected_clip_count || 0);
    const expectedCount = ids.length;
    if ((typedCount && typedCount !== expectedCount) || expectedCount < 2) {
      return { ok: false, reason: "gallery_carousel_slides_unresolved", provider_calls: 0, writes: 0 };
    }
    const identity = await predueNativeCarouselIdentity(ids, {
      rest, outputRecordId: entry.row.airtable_record_id,
      outputNumber: entry.row.output_number, expectedCount,
    });
    if (!identity.ok) {
      return { ok: false, reason: identity.reason, provider_calls: 0, writes: 0 };
    }
    let slideWrites = 0;
    for (const patch of identity.slidePatches) {
      const selector = "carousel_slides?airtable_record_id=eq." + encodeURIComponent(patch.id)
        + (patch.updated_at ? "&updated_at=eq." + encodeURIComponent(patch.updated_at) : "");
      const updated = await rest(selector, {
        method: "PATCH",
        body: { fields: patch.fields, updated_at: new Date(nowMs).toISOString() },
        headers: { Prefer: "return=representation" },
      });
      if (!Array.isArray(updated) || updated.length !== 1) {
        return { ok: false, reason: "gallery_carousel_slide_cas_miss", provider_calls: 0, writes: slideWrites };
      }
      slideWrites += 1;
    }
    entry._predueNativeClips = identity.clips;
    entry._predueSlideWrites = slideWrites;
  }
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
    writes: 1 + Number(entry._predueSlideWrites || 0),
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

// The existing minute maintenance lease serializes this lane. This R2-only
// cursor advances on attempted admission, not success, so a blocked tip
// cannot consume the entire next window. No SQL when the lane has no candidates.
function compareWeedCandidate(a, b) {
  return Date.parse(a.due) - Date.parse(b.due) || String(a.id).localeCompare(String(b.id));
}
async function readWeedAttemptCursor(bucket) {
  const obj = await bucket.get(PREDUE_WEED_CURSOR_KEY);
  if (!obj) return null;
  const value = JSON.parse(await obj.text());
  if (value?.version !== 1 || !RECORD.test(value.id)
      || !Number.isFinite(Date.parse(value.due))
      || !Number.isFinite(value.backoff_until) || value.backoff_until < 0) {
    throw Error("predue weed cursor invalid");
  }
  return value;
}
async function writeWeedAttemptCursor(bucket, item, backoffUntil = 0) {
  return !!await bucket.put(PREDUE_WEED_CURSOR_KEY, JSON.stringify({
    version: 1, id: item.id, due: item.due, backoff_until: backoffUntil,
  }), {httpMetadata: {contentType: "application/json"}});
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
  let attempts = 0;
  let deskPosts = 0;
  let stopReason = "";
  const workload = {owner_lookup_calls: 0, gallery_requests: 0, gallery_rows_returned: 0,
    cas_requests: 0, cas_rows_returned: 0, direct_request_errors: 0, direct_request_ms: 0};
  const meteredRest = async (query, options) => {
    if (now() - nowMs >= PREDUE_WEED_ADMISSION_MS) throw Error("predue weed admission budget");
    const patch = options?.method === "PATCH";
    const started = now();
    if (patch) workload.cas_requests++; else workload.gallery_requests++;
    try {
      const rows = await rest(query, options);
      if (Array.isArray(rows)) {
        if (patch) workload.cas_rows_returned += rows.length;
        else workload.gallery_rows_returned += rows.length;
      }
      return rows;
    } catch (error) {
      workload.direct_request_errors++;
      throw error;
    } finally { workload.direct_request_ms += Math.max(0, now() - started); }
  };

  const candidates = readiness.items
    .filter((item) => preDueWeedEligible(item, nowMs))
    .sort(compareWeedCandidate);
  let ordered = candidates;
  if (candidates.length) {
    try {
      const cursor = await readWeedAttemptCursor(env.STUDIO_MEDIA);
      if (cursor?.backoff_until > nowMs) {
        return {status: "deferred", reason: "predue_weed_pressure_backoff", provider_calls: 0,
          output_writes: 0, inspected: 0, eligible_candidates: candidates.length};
      }
      if (cursor) {
        const rotate = group => {
          const next = group.findIndex(item => compareWeedCandidate(item, cursor) > 0);
          return next > 0 ? [...group.slice(next), ...group.slice(0, next)] : group;
        };
        // Near-due work remains ahead of the 24/48-hour preventive queue.
        ordered = [...rotate(candidates.filter(item => item.window === "2h")),
          ...rotate(candidates.filter(item => item.window !== "2h"))];
      }
    } catch {
      return {status: "unavailable", reason: "predue_weed_cursor_unavailable", provider_calls: 0,
        output_writes: 0, inspected: 0, eligible_candidates: candidates.length};
    }
  }

  for (const item of ordered) {
    if (attempts >= PREDUE_WEED_LIMIT) { stopReason = "attempt_budget"; break; }
    if (now() - nowMs >= PREDUE_WEED_ADMISSION_MS) { stopReason = "admission_budget"; break; }
    if (!healthy()) { stopReason = "database_pressure"; break; }
    try {
      // Reserve the next attempt in the durable cursor before any database read.
      if (!await writeWeedAttemptCursor(env.STUDIO_MEDIA, item)) {
        stopReason = "cursor_write_failed";
        break;
      }
      attempts += 1;
    } catch {
      stopReason = "cursor_write_failed";
      break;
    }
    try {
      const booked = await lock(item.id, async () => {
        workload.owner_lookup_calls++;
        const entry = await read(item.id);
        const gate = preDueWeedRepairable(entry, item, nowMs);
        if (!gate.ok) return { ok: false, reason: gate.reason, stage: "gate" };
        return applyWeedPatch(entry, item, { nowMs, rest: meteredRest });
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
        "not_pre_due", "no_weed_action", "fb_photo_reconciliation_required"].includes(reason)) {
        // Unrecoverable caption/media/graph/gallery still fall through to 2h desk below.
        continue;
      }
      const fingerprint = preDueRepairBlockedFingerprint(item, reason);
      if (!deskSent.fingerprints[fingerprint] && item.window === "2h" && deskPosts < PREDUE_WEED_LIMIT) {
        deskPosts++;
        const desk = await ticketBlocked(item, reason, { nowMs });
        if (desk?.ok) {
          await rememberPredueDeskSent(env.STUDIO_MEDIA, deskSent, fingerprint, nowMs);
          deskSent.fingerprints[fingerprint] = new Date(nowMs).toISOString();
        }
        blocked.push({ id: item.id, reason, fingerprint, ok: !!desk?.ok });
        ticketed.push(blocked[blocked.length - 1]);
      }
    } catch (error) {
      if (isSupabasePoolOrTimeoutError(error) || !healthy()) {
        stopReason = "database_pressure";
        try {
          await writeWeedAttemptCursor(env.STUDIO_MEDIA, item, now() + PREDUE_WEED_PRESSURE_BACKOFF_MS);
        } catch { /* Current run still stops; shared Supabase circuit remains authoritative. */ }
        break;
      }
      // A malformed candidate does not consume the following candidate's turn.
    }
  }

  // 2h unrepaired weed risks still desk once (measure + escalate).
  const repairedIds = new Set(repaired.map((r) => r.output_record_id));
  for (const item of stopReason === "database_pressure" ? [] : readiness.items) {
    if (item.window !== "2h") continue;
    if (!preDueWeedEligible(item, nowMs)) continue;
    if (repairedIds.has(item.id)) continue;
    const fingerprint = preDueDeskFingerprint(item);
    if (deskSent.fingerprints[fingerprint]) {
      ticketed.push({ id: item.id, fingerprint, ok: true, skipped: true });
      continue;
    }
    if (deskPosts >= PREDUE_WEED_LIMIT || !healthy()) break;
    deskPosts++;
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
      inspected: attempts,
      eligible_candidates: candidates.length,
      stop_reason: stopReason || null,
      duration_ms: Math.max(0, now() - nowMs),
      workload,
      desk_posts: deskPosts,
    };
  }
  return {
    status: stopReason === "database_pressure" ? "deferred" : ticketed.length ? "ticketed_only" : "no_predue_weed_repair",
    repaired: [],
    weeds: 0,
    provider_calls: 0,
    output_writes: 0,
    ticketed,
    blocked,
    inspected: attempts,
      eligible_candidates: candidates.length,
      stop_reason: stopReason || null,
      duration_ms: Math.max(0, now() - nowMs),
      workload,
      desk_posts: deskPosts,
  };
}
