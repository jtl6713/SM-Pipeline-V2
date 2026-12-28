import {restoredTikTokPhotoCount} from "./native-tiktok-restored-guard.mjs";
import {ordinaryTikTokPhotoCount} from "./ordinary-tiktok-photo-guard.mjs";
import {HISTORICAL_RECEIPT,historicalRecordEvidence,historicalTikTokCatchupScope} from "./historical-backlog-mae.mjs";
/**
 * Supabase SoR publishing admission for the independent five-minute flow.
 * This is deliberately NOT the backlog recovery gate: any ambiguous historical
 * dispatch must be verified against its provider before it can be retried.
 */
import { REVIEWED_REPAIR_ID, REVIEWED_REPAIR_KEY, reviewedRepairEvidence } from "./reviewed-repair-mae-policy.mjs";
import {YT0_ARCHIVE_EVIDENCE,yt0ArchiveRecordEvidence} from "./yt0-archive-mae.mjs";
import { STORY_2915_ID, story2915DispatchFence } from "./story-expired-generation-2915.mjs";
import { maeScheduleNextSlot, maeNormalizeHorizonDays, maeNormalizeTimeZone, maeIsBlackoutLocalTime, MAE_SUGGEST_LEAD_MS } from "./mae-schedule.mjs";
const field = (r, name, snake) => r?.fields?.[name] ?? r?.[snake] ?? r?.error_messages?.[name] ?? null;
const str = v => String(v ?? "").trim();
const checked = v => v === true || v === 1 || str(v).toLowerCase() === "true";
const present = v => str(v).length > 0;
const time = v => {
  const ms = Date.parse(str(v));
  return Number.isFinite(ms) ? ms : null;
};

// Positive evidence of the historical November 17 approval-time hold path.
// Source 596fda00 returns before provider planning after recording this exact
// note. Never infer this from a missing note, a counter or a clock alone.
export function exactOriginalScheduledHold(row, { existingTikTok = false } = {}) {
  const read=(name,snake)=>field(row,name,snake);
  const note=str(read("Studio_Publish_Dispatch_Note","studio_publish_dispatch_note"));
  const stamp=time(read("Studio_Publish_Dispatch_At","studio_publish_dispatch_at"));
  const due=time(read("Scheduled_Post_Date","scheduled_post_date"));
  // #3466: exact historical pre-provider hold receipts observed Nov 10–18.
  // Only the existing TikTok inventory path may opt in; other publisher
  // contracts keep the original Nov 17 scope. No missing-note inference.
  const expanded=existingTikTok===true&&read("Platform","platform")==="TikTok"&&["TikTok Video","TikTok Slideshow"].includes(read("Platform_Output_Type","platform_output_type"));
  const start=Date.parse(expanded?"2026-11-10T00:00:00Z":"2026-11-17T00:00:00Z");
  const end=Date.parse(expanded?"2026-11-19T00:00:00Z":"2026-11-18T00:00:00Z");
  const match=/^held until (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)$/.exec(note);
  return !!match&&stamp!==null&&due!==null&&time(match[1])===due&&stamp<due&&
    stamp>=start&&stamp<end&&
    Number(read("Studio_Publish_Dispatch_Count","studio_publish_dispatch_count"))===1&&
    Number(read("Publish_Attempt_Count","publish_attempt_count")||0)===0&&
    !present(read("Publish_Hold_Set_At","publish_hold_set_at"))&&
    !present(read("Publish_Hold_Released_At","publish_hold_released_at"))&&
    read("SM_Factory_Supabase_Approval_Receipt","sm_factory_supabase_approval_receipt")==null&&
    read("SM_3159_Outage_MAE_Receipt","sm_3159_outage_mae_receipt")==null&&
    read("Studio_Overdue_MAE_Recovery_Receipt","studio_overdue_mae_recovery_receipt")==null;
}
const ARM_NOTE = /^(past-due-arm:|predue-weed:|fb-reel-ready-public:)/;

/**
 * The minute arm rewrites a dispatch note onto tips that still have no
 * provider id. That note is not a Graph/TikTok/YouTube attempt. A Facebook
 * Story with a dispatch counter and no saved media id stays out: that can
 * be a Graph create that did not persist its video id, and it is not replayed.
 * A preparation note with a zero counter has not called Graph yet.
 */
export function armNoteUnpublishedFirstSend(row) {
  const read = (name, snake) => field(row, name, snake);
  const note = str(read("Studio_Publish_Dispatch_Note", "studio_publish_dispatch_note"));
  if (!ARM_NOTE.test(note)) return false;
  if (Number(read("Publish_Attempt_Count", "publish_attempt_count") || 0) !== 0) return false;
  const platform = str(read("Platform", "platform"));
  const outputType = str(read("Platform_Output_Type", "platform_output_type"));
  if (platform === "Facebook" && /Story/i.test(outputType)
      && Number(read("Studio_Publish_Dispatch_Count", "studio_publish_dispatch_count") || 0) !== 0) return false;
  const blocked = [
    "Publish_Error_Stage", "Publish_Error_Message",
    "Platform_Post_ID", "Platform_Media_ID",
    "YouTube_Video_ID", "YouTube_Upload_Job_ID",
    "IG_Story_Container_ID", "IG_Story_Post_ID", "IG_Story_Response_JSON",
    "FB_Slideshow_Meta_Video_ID", "TikTok_Draft_Publish_ID",
    "Instagram_Reel_Container_ID",
  ];
  return blocked.every((name) => !present(read(name, name.toLowerCase())));
}

export function assessFreshSupabasePublish(row, { nowMs = Date.now(), originalFutureHoldCutoff = null, allowTikTokCatchup = false } = {}) {
  return assess(row, nowMs, false, originalFutureHoldCutoff, allowTikTokCatchup);
}

function assess(row, nowMs, planningOriginalHold, originalFutureHoldCutoff=null, allowTikTokCatchup=false) {
  const read = (name, snake) => field(row, name, snake);
  const block = reason => ({ eligible: false, reason });
  if (!/^rec[A-Za-z0-9]{14}$/.test(str(row?.id))) return block("invalid_record_id");
  if (!Number.isFinite(nowMs)) return block("invalid_clock");
  if (present(read("Test_Run_ID", "test_run_id"))) return block("test_output");
  if (checked(read("Do_Not_Publish", "do_not_publish"))) return block("do_not_publish");
  // Typed null is authoritative over a stale compatibility receipt; do not
  // let an old bag revive a genuinely released hold.
  const retainedHold = Object.hasOwn(row, "publish_hold_reason") ? row.publish_hold_reason
    : Object.hasOwn(row?.fields || {}, "Publish_Hold_Reason") ? row.fields.Publish_Hold_Reason
    : read("Publish_Hold_Reason", "publish_hold_reason");
  if (present(retainedHold)) return block("retained_publish_hold");
  if (!checked(read("Auto_Publish_Enabled", "auto_publish_enabled"))) return block("auto_publish_disabled");
  if (str(read("Review_Status", "review_status")) !== "Approved" ||
      str(read("Output_Status", "output_status")) !== "Approved for Publishing") return block("not_final_approved");
  if (!["Ready to Publish", "Ready to Schedule"].includes(str(read("Publish_Status", "publish_status")))) return block("not_ready_for_initial_dispatch");
  if (present(read("Published_At", "published_at")) ||
      present(read("Platform_Post_URL", "platform_post_url")) ||
      present(read("Manual_Published_URL", "manual_published_url"))) return block("existing_publication_receipt");

  // A reviewed replacement is never an untouched legacy approval. Require
  // the exact committed generation even if an old writer restores auto=true.
  if(row.id===REVIEWED_REPAIR_ID||read(REVIEWED_REPAIR_KEY)!=null){
    const reviewed=reviewedRepairEvidence(row,{committed:true});
    if(!reviewed.ok)return block(reviewed.reason);
  }

  // A verified partial Facebook operation is not a first-time publication.
  // The original photo/story side-effect record survives later approval and
  // rescheduling. Do not allow a reset counter or hold note to override it.
  const partialFacebook = read("SM_FB_Original_Photo_Stories_20261122", "sm_fb_original_photo_stories_20261122");
  if (partialFacebook != null && partialFacebook !== false &&
      (typeof partialFacebook === "object" ? Object.keys(partialFacebook).length > 0 : present(partialFacebook)))
    return block("prior_provider_or_dispatch_identity");

  if(row.id===STORY_2915_ID){try{story2915DispatchFence(row)}catch{return block("expired_story_replacement_generation_unverified")}}
  // An old approval-time "scheduled-hold" was incorrectly counted as
  // dispatch #1 before the due time. Do not erase that historical marker.
  // Only explicit, immutable, per-output reconciliation proof may admit that
  // *single* fake attempt to the same fenced first-publish path. The proof is
  // not a provider receipt; ambiguous/multi-dispatch rows remain blocked.
  const historicalMarker=read(HISTORICAL_RECEIPT);
  const dispatchCount = Number(read("Studio_Publish_Dispatch_Count", "studio_publish_dispatch_count") || 0);
  const providerAttempts = Number(read("Publish_Attempt_Count", "publish_attempt_count") || 0);
  const dispatchAt = time(read("Studio_Publish_Dispatch_At", "studio_publish_dispatch_at"));
  const slotAt = time(read("Scheduled_Post_Date", "scheduled_post_date"));
  // #4038: calendar/virgin rebook moves due past a committed historical booking
  // (LA 6543). Requiring historicalRecordEvidence then fails on scrubbed virgin
  // stamps vs original_history hold-dispatch — park forever. Mirror the gate's
  // virginMisalignedHistorical and fall through as fresh.
  const histDue=time(historicalMarker?.scheduled_for);
  const virginMisalignedHistorical=historicalMarker!=null&&slotAt!==null&&histDue!==null&&histDue!==slotAt
    && dispatchCount===0&&providerAttempts===0
    &&!present(read("Studio_Publish_Dispatch_Note","studio_publish_dispatch_note"))
    &&!present(read("Studio_Publish_Dispatch_At","studio_publish_dispatch_at"));
  const generalized=historicalMarker!=null&&!virginMisalignedHistorical?historicalRecordEvidence(row,nowMs):null;
  if(generalized&&!generalized.ok)return block(generalized.reason);
  const historicalRecovered=generalized?.ok===true;
  const originalSlot = time(read("Studio_Early_Hold_Original_Scheduled_At", "studio_early_hold_original_scheduled_at"));
  const originalProof =
    dispatchCount === 1 && providerAttempts === 0 &&
    str(read("Studio_Early_Hold_Recovery_Proof", "studio_early_hold_recovery_proof")) ===
      "issue-2340-scheduled-hold-v1" &&
    dispatchAt !== null && originalSlot !== null && dispatchAt < originalSlot &&
    time(read("Studio_Early_Hold_Original_Dispatch_At", "studio_early_hold_original_dispatch_at")) === dispatchAt;
  // A new MAE reservation is distinct from the immutable original audit.
  // Neither a changed date nor a v1 proof alone authorizes a new provider call.
  const receipt = read("Studio_Overdue_MAE_Recovery_Receipt", "studio_overdue_mae_recovery_receipt");
  const yt0Marker=read(YT0_ARCHIVE_EVIDENCE,"studio_yt0_preparation_evidence_3096");
  const yt0=yt0Marker!=null?yt0ArchiveRecordEvidence(row,nowMs,{planning:planningOriginalHold}):null;
  if(yt0&&!yt0.ok)return block(yt0.reason);
  const auditedYt0=yt0?.ok===true;
  const plannedAt = time(receipt?.planned_at);
  const receiptValid = originalProof && receipt?.version === "issue-3096-mae-v1" && receipt.state === "committed"
    && receipt.output_record_id === row.id
    && receipt.platform === str(read("Platform", "platform"))
    && receipt.output_type === str(read("Platform_Output_Type", "platform_output_type"))
    && time(receipt.original_dispatch_at) === dispatchAt
    && time(receipt.original_scheduled_at) === originalSlot
    && slotAt !== null && time(receipt.scheduled_for) === slotAt
    && plannedAt !== null && originalSlot <= plannedAt && plannedAt <= nowMs
    && slotAt > plannedAt + MAE_SUGGEST_LEAD_MS
    && typeof receipt.time_zone === "string" && receipt.time_zone === maeNormalizeTimeZone(receipt.time_zone)
    && !maeIsBlackoutLocalTime(slotAt, receipt.time_zone);
  // The separate #3159 missed-slot transaction preserves the original Factory
  // receipt. A pending or inconsistent MAE commit cannot authorize a publish.
  const outageReceipt=read("SM_3159_Outage_MAE_Receipt","sm_3159_outage_mae_receipt");
  if(outageReceipt!=null){
    const approval=read("SM_Factory_Supabase_Approval_Receipt","sm_factory_supabase_approval_receipt");
    const original=time(outageReceipt.original_scheduled_at),planned=time(outageReceipt.planned_at);
    const profiles=read("Content_Profile","content_profile_airtable_id");
    const profile=Array.isArray(profiles)?(profiles.length===1?profiles[0]:null):profiles;
    if(outageReceipt.version!=="3159-outage-mae-v1"||outageReceipt.state!=="committed"||
      outageReceipt.output_record_id!==row.id||outageReceipt.profile_record_id!==profile||
      outageReceipt.platform!==str(read("Platform","platform"))||outageReceipt.output_type!==str(read("Platform_Output_Type","platform_output_type"))||
      original===null||planned===null||original>=planned||planned>nowMs||slotAt===null||
      slotAt!==time(outageReceipt.scheduled_for)||slotAt!==time(read("Studio_Scheduled_At","studio_scheduled_at"))||
      slotAt<=planned+MAE_SUGGEST_LEAD_MS||approval?.authority!=="supabase"||
      approval.output_record_id!==row.id||approval.profile_record_id!==profile||
      approval.request_id!==outageReceipt.original_approval_request_id||
      approval.approved_at!==outageReceipt.original_approved_at||time(approval.scheduled_for)!==original||
      typeof outageReceipt.time_zone!=="string"||outageReceipt.time_zone!==maeNormalizeTimeZone(outageReceipt.time_zone)||
      maeIsBlackoutLocalTime(slotAt,outageReceipt.time_zone))return block("outage_mae_commit_unverified");
  }
  // Only the bounded staged admission may recognize an original slot that
  // is still fresh and was never missed during the outage.
  const originalFutureHold=Number.isFinite(originalFutureHoldCutoff)&&slotAt!==null&&
    slotAt>originalFutureHoldCutoff&&slotAt<=nowMs&&nowMs-slotAt<300000&&exactOriginalScheduledHold(row);
  const auditedEarlyHold = originalFutureHold || originalProof && (receiptValid || originalSlot === slotAt);
  const armFirst = armNoteUnpublishedFirstSend(row);
  if (!Number.isFinite(dispatchCount) || !Number.isFinite(providerAttempts) ||
      (!historicalRecovered && !auditedYt0 && !armFirst && (providerAttempts !== 0 || (dispatchCount !== 0 && !auditedEarlyHold))))
    return block("previous_attempt_requires_provider_reconciliation");
  const platform = str(read("Platform", "platform"));
  const outputType = str(read("Platform_Output_Type", "platform_output_type"));
  // #3096 / #4038: provider-specific attempts and receipts are continuation
  // evidence ONLY for the owning output type. Cross-platform bag leftovers
  // (IG_Story_* on a YouTube Short, FB_Slideshow on a Story, carousel JSON on
  // a Reel) must not park healthy Past Due tips at attempt=0 forever.
  const attemptNames = [];
  if (outputType === "Instagram Story") attemptNames.push("IG_Story_Attempt_Count");
  if (outputType === "Instagram Carousel") {
    attemptNames.push("IG_Carousel_Parent_Poll_Attempt_Count", "IG_Carousel_Publish_Attempt_Count");
  }
  if (platform === "TikTok") attemptNames.push("TikTok_Draft_Poll_Attempt_Count");
  if (outputType === "Facebook Reel") attemptNames.push("FB_Slideshow_Attempt_Count");
  for (const name of attemptNames) {
    const raw=read(name,name.toLowerCase());
    if (!historicalRecovered && present(raw) && (!Number.isFinite(Number(raw)) || Number(raw)!==0))
      return block("previous_attempt_requires_provider_reconciliation");
  }
  const responsePresent=v=>{
    if(v==null || v===false) return false;
    if(typeof v==="object") return Object.keys(v).length>0;
    return !["","null","{}","[]"].includes(str(v));
  };
  const responseNames = ["Platform_Publish_Response","Platform_Publish_Response_JSON"];
  if (outputType === "Facebook Reel") responseNames.push("FB_Slideshow_Response_JSON");
  if (outputType === "Instagram Story") responseNames.push("IG_Story_Response_JSON");
  if (outputType === "Instagram Carousel") {
    responseNames.push("IG_Carousel_Parent_Response_JSON", "IG_Carousel_Publish_Response_JSON");
  }
  if (platform === "TikTok") responseNames.push("TikTok_Draft_Response_JSON");
  // YT0 prep-only JSON ({prepared_by,prepared_at,source_url}) is local packaging,
  // not a provider create — Chicago 2885 sat attempt=0 forever on this alone.
  const yt0PrepOnly = (raw) => {
    let v = raw;
    if (typeof v === "string") {
      try { v = JSON.parse(v); } catch { return false; }
    }
    if (!v || typeof v !== "object" || Array.isArray(v)) return false;
    return v.prepared_by === "YT0"
      && Object.keys(v).every((k) => ["prepared_by", "prepared_at", "source_url"].includes(k));
  };
  if (platform === "YouTube" && !(auditedYt0) && !yt0PrepOnly(read("YouTube_Response_JSON", "youtube_response_json"))) {
    responseNames.push("YouTube_Response_JSON");
  }
  if (responseNames.some(name => responsePresent(read(name, name.toLowerCase()))))
    return block("prior_provider_or_dispatch_identity");
  const identityNames = [
    "Studio_Publish_Dispatch_At", "Publish_Started_At", "Last_Publish_Attempt_At",
    "Platform_Post_ID", "Platform_Media_ID",
  ];
  if (platform === "YouTube") identityNames.push("YouTube_Upload_Job_ID", "YouTube_Video_ID");
  if (outputType === "Instagram Story") {
    identityNames.push("IG_Story_Last_Attempt_At", "IG_Story_Container_ID", "IG_Story_Post_ID");
  }
  if (outputType === "Instagram Reel") identityNames.push("Instagram_Reel_Container_ID");
  if (outputType === "Instagram Carousel") {
    identityNames.push("IG_Carousel_Parent_Container_ID", "IG_Carousel_Published_Media_ID");
  }
  if (outputType === "Facebook Reel") identityNames.push("FB_Slideshow_Meta_Video_ID");
  if (platform === "TikTok") identityNames.push("TikTok_Draft_Publish_ID");
  // Zero general counters + no remotes: leftover attempt timestamps are soft
  // scratch (NYC 7851), not permission to forbid the first create.
  const virginCounters = providerAttempts === 0 && dispatchCount === 0;
  for (const name of identityNames) {
    if(historicalRecovered&&["Studio_Publish_Dispatch_At","Publish_Started_At","Last_Publish_Attempt_At","IG_Story_Last_Attempt_At"].includes(name))continue;
    if (name === "Studio_Publish_Dispatch_At" && auditedEarlyHold) continue;
    if (auditedYt0 && ["Studio_Publish_Dispatch_At","Publish_Started_At","Last_Publish_Attempt_At"].includes(name)) continue;
    if (armFirst && ["Studio_Publish_Dispatch_At","Publish_Started_At","Last_Publish_Attempt_At"].includes(name)) continue;
    if (virginCounters && ["Publish_Started_At", "Last_Publish_Attempt_At"].includes(name)) continue;
    if (present(read(name, name.toLowerCase()))) return block("prior_provider_or_dispatch_identity");
  }
  // Publish_Retry_Eligible=false forbids another attempt, not the first-ever
  // publish of an approved output. The zero-attempt and remote-identity checks
  // above already prove fresh admission; a future retry/cooldown remains held.
  const retryAt = time(read("Publish_Next_Retry_At", "publish_next_retry_at"));
  if (retryAt !== null && retryAt > nowMs) return block("retry_cooldown");
  const lockBy = read("Publish_Locked_By", "publish_locked_by");
  const lockAt = time(read("Publish_Locked_At", "publish_locked_at"));
  if (present(lockBy) && (lockAt === null || nowMs - lockAt < 15 * 60000)) return block("active_publish_lock");

  const dueAt = time(read("Scheduled_Post_Date", "scheduled_post_date"));
  if (dueAt === null) return block("schedule_required");
  if (dueAt > nowMs + (platform === "TikTok" ? 15 * 60000 : 0) && !(allowTikTokCatchup===true&&historicalRecovered&&historicalTikTokCatchupScope(row,nowMs))) return block("future_schedule");
  // Stage checks are platform-scoped. Soft cross-contamination in the error_messages
  // bag (IG_Story_* on a YouTube Short, FB_Slideshow on a Story, etc.) must not
  // park healthy Past Due tips forever after calendar MAE / soft scrub arms.
  const fbSlide = str(read("FB_Slideshow_Status", "fb_slideshow_status"));
  const fb = str(read("FB_Publish_Status", "fb_publish_status"));
  // Slideshow Video Ready is local Remotion/FBS prep, not a Graph publish.
  // Chicago 3519 was parked at attempt=0 solely on this column while
  // FB_Slideshow_Status stayed Ready to Render with zero remotes.
  const fbSlideshowPrepOnly = outputType === "Facebook Reel" && fb === "Slideshow Video Ready"
    && (!fbSlide || ["Not Required", "Ready to Render"].includes(fbSlide));
  if (platform === "Facebook" && fb && fb !== "Ready for Assets" && !fbSlideshowPrepOnly) {
    return block("facebook_stage_not_fresh");
  }
  const story = str(read("IG_Story_Status", "ig_story_status"));
  if (outputType === "Instagram Story" && story && !["Not Needed", "Ready"].includes(story))
    return block("instagram_story_stage_not_fresh");
  const carousel = str(read("IG_Carousel_Status", "ig_carousel_status"));
  if (outputType === "Instagram Carousel" && carousel && !["Not Selected", "Ready for Asset Prep"].includes(carousel))
    return block("carousel_stage_requires_continuation");
  const tiktok = str(read("TikTok_Draft_Status", "tiktok_draft_status"));
  if (platform === "TikTok" && tiktok && !["Not Selected", "Ready for Assets", "Waiting for Schedule"].includes(tiktok))
    return block("tiktok_stage_requires_continuation");
  // An archived Video Ready Reel is local preparation, not a provider attempt.
  // Require the exact restored, audited approved media and original hold proof.
  const archive=read("Studio_Archived_Hold_Evidence_3096","studio_archived_hold_evidence_3096");
  const asset=str(read("Publish_Asset_URL","publish_asset_url"));
  const archivedReelReady=fbSlide==="Video Ready" && platform==="Facebook" &&
    outputType==="Facebook Reel" &&
    originalProof && (planningOriginalHold || receiptValid) &&
    archive?.version==="issue-3096-archive-hold-v1" &&
    archive.output_record_id===row.id && archive.platform==="Facebook" && archive.output_type==="Facebook Reel" &&
    archive.owner_verified===true && archive.initial_fence_observation==="not_found" &&
    archive.cdn_mp4_header_and_size_verified===true && archive.reel_media_reference_restored===true &&
    archive.media_url===asset && archive.final_file_url===read("Final_File_URL","final_file_url") &&
    archive.approved_caption===read("Output_Caption","output_caption") &&
    asset===str(read("FB_Slideshow_Public_URL","fb_slideshow_public_url")) &&
    /^https:\/\/media\.chicagoshining\.com\/studio\/previews\/rec[A-Za-z0-9]{14}\/(?:current\.mp4|jobs\/job-[A-Za-z0-9-]+\.mp4)$/.test(asset);
  // Ordinary healed Reels (9109) may publish from Video Ready + matching CDN.
  // Archived #3096 holds keep their own proof and old-slot fence.
  const localReelVideoReady = outputType === "Facebook Reel" && platform === "Facebook"
    && fbSlide === "Video Ready"
    && archive == null
    && asset && asset === str(read("FB_Slideshow_Public_URL", "fb_slideshow_public_url"))
    && /^https:\/\/media\.chicagoshining\.com\//i.test(asset);
  if (outputType === "Facebook Reel" && fbSlide && !["Not Required", "Ready to Render"].includes(fbSlide)
    && !archivedReelReady
    && !localReelVideoReady
    && !(historicalRecovered&&fbSlide==="Video Ready"&&platform==="Facebook"&&asset===str(read("FB_Slideshow_Public_URL","fb_slideshow_public_url"))))
    return block("facebook_slideshow_stage_not_fresh");

  // A fresh record can still be incomplete. Never start a provider upload
  // merely because it is marked Ready to Publish.
  const feedStill = outputType === "Instagram Feed Post" && /^https:\/\/media\.chicagoshining\.com\/.+\.(?:jpe?g|png|webp)(?:\?.*)?$/i.test(str(read("Publish_Asset_URL", "publish_asset_url") || read("Studio_Preview_URL", "studio_preview_url")));
  const final = present(read("Final_File_URL", "final_file_url")) || present(read("Publish_Asset_URL", "publish_asset_url")) || feedStill;
  const imageCount = Number(read("Image_Count", "image_count") || 0);
  const readyCount = Number(read("Assets_Ready_Count", "assets_ready_count") || 0);
  // Restored native TikTok packages must carry the exact historical media and committed MAE evidence.
  const restoredPhoto = platform==="TikTok"&&outputType==="TikTok Slideshow"&&read("Studio_3096_TikTok_Original_Links_v1")!=null;
  if(restoredPhoto&&(!historicalRecovered||!restoredTikTokPhotoCount(row)))return block("tiktok_restored_package_not_ready");
  const ordinaryPhoto = platform==="TikTok"&&outputType==="TikTok Slideshow"&&!restoredPhoto&&ordinaryTikTokPhotoCount(row)>0;
  const photo = restoredPhoto||ordinaryPhoto||outputType==="Instagram Feed Post"||/(?:Photo Set|Carousel|Photo|Image)/i.test(outputType);
  if (photo && !restoredPhoto && !ordinaryPhoto && !(readyCount > 0 && imageCount > 0 && readyCount >= imageCount) && !final)
    return block("media_not_ready");
  if (!photo && !final) return block("media_not_ready");
  if (!present(read("Output_Caption", "output_caption"))) return block("caption_not_ready");
  if (auditedEarlyHold && !receiptValid && !planningOriginalHold && !originalFutureHold) return block("overdue_recovery_requires_mae_reschedule");
  return { eligible: true, reason: historicalRecovered?"qualified_historical_mae_recovery":auditedYt0?"audited_yt0_preparation_first_publish":originalFutureHold?"original_scheduled_hold_first_publish":auditedEarlyHold
    ? "audited_pre_schedule_hold_first_publish" : "fresh_approved_due_unattempted" };
}

/** Plan only; caller must own the shared profile scheduling claim, prove complete
 * canonical occupancy, and commit the schedule + receipt in a single exact CAS.
 * This function does not write, release a hold, approve or contact a provider.
 */
export function planAuditedEarlyHoldMaeReschedule(row, { nowMs, timeZone, horizonDays, laneOccupiedMs, platformOccupiedMs, occupancyComplete } = {}) {
  const read = (name, snake) => field(row, name, snake);
  const reject = reason => ({ ok: false, reason });
  if (!Number.isFinite(nowMs) || occupancyComplete !== true || !Array.isArray(laneOccupiedMs) || !Array.isArray(platformOccupiedMs)
      || [...laneOccupiedMs, ...platformOccupiedMs].some(ms => !Number.isFinite(ms))
      || typeof timeZone !== "string" || !timeZone || timeZone !== maeNormalizeTimeZone(timeZone)
      || !Number.isInteger(horizonDays) || horizonDays !== maeNormalizeHorizonDays(horizonDays)) return reject("verified_schedule_context_required");
  const yt0=read(YT0_ARCHIVE_EVIDENCE,"studio_yt0_preparation_evidence_3096")!=null?yt0ArchiveRecordEvidence(row,nowMs,{planning:true}):null;
  if(yt0&&!yt0.ok)return reject(yt0.reason);
  const originalSlot = yt0?.ok?time(yt0.proof.slot):time(read("Studio_Early_Hold_Original_Scheduled_At", "studio_early_hold_original_scheduled_at"));
  const originalDispatch = yt0?.ok?time(yt0.proof.dispatch):time(read("Studio_Early_Hold_Original_Dispatch_At", "studio_early_hold_original_dispatch_at"));
  if (originalSlot === null || originalSlot >= nowMs || originalSlot !== time(read("Scheduled_Post_Date", "scheduled_post_date"))
      || originalDispatch === null || read("Studio_Overdue_MAE_Recovery_Receipt", "studio_overdue_mae_recovery_receipt") != null) return reject("original_overdue_slot_required");
  const gate = assess(row, nowMs, true);
  if (!gate.eligible || gate.reason !== (yt0?.ok?"audited_yt0_preparation_first_publish":"audited_pre_schedule_hold_first_publish")) return reject(gate.reason);
  const platform = str(read("Platform", "platform"));
  const outputType = str(read("Platform_Output_Type", "platform_output_type"));
  const slot = maeScheduleNextSlot({ timeZone, now: new Date(nowMs), horizonDays, laneOccupiedMs, platformOccupiedMs,
    leadMs: platform === "TikTok" ? 15 * 60000 : MAE_SUGGEST_LEAD_MS });
  if (!slot.ok || !(time(slot.iso) > nowMs + MAE_SUGGEST_LEAD_MS)) return reject("no_verified_future_mae_slot");
  return { ok: true, scheduled_for: slot.iso, receipt: { version: "issue-3096-mae-v1", output_record_id: row.id,
    platform, output_type: outputType, original_dispatch_at: new Date(originalDispatch).toISOString(),
    original_scheduled_at: new Date(originalSlot).toISOString(), planned_at: new Date(nowMs).toISOString(),
    scheduled_for: slot.iso, time_zone: timeZone, ...(yt0?.ok?{preparation_kind:"yt0"}:{}) } };
}
