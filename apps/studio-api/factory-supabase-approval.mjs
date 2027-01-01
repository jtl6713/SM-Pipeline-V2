import { youtubeShortMusicReleaseIssue } from "./youtube-shorts-music-policy.mjs";
import { calendarStore, checkEventReceipt, exactDay, matchesTopic } from "./key-dates.mjs";
import { seasonalWindow } from "./seasonal-schedule.mjs";
import { reviewFactoryOutputCopy, factoryOutageCopyRequiresReview } from "./factory-copy-alignment.mjs";
import { committedItem4FamilyIssue } from "./quality-committed-fanout-20261213.mjs";
/**
 * Factory global approval authority. Supabase is the ONLY output/profile data
 * source in the Supabase write-SoR lane. Never fall back to Airtable here.
 *
 * The durable R2 Factory request/claim ledger owns retries and duplicate fences.
 * This module owns exact Supabase eligibility and compare-and-swap approval.
 * Approval deliberately stops at Ready to Schedule with auto publish disabled.
 */
import {
  supabaseRest, airtableShapedOutputFromSupabase, readSupabasePipelineSetting,
} from "./supabase-pipeline-reads.mjs";
import { makeDashboardRowCache } from "./home-dashboard-delta-scan.mjs";
import { evaluateReviewPackage, formalFactoryApprovalReady, verifyReviewImages } from "./review-package-readiness.mjs";
import { ordinaryTikTokPhotoSnapshot } from "./ordinary-tiktok-photo-guard.mjs";
import {
  assertSupabaseNativeGalleryPublicationPackage,
  preflightNycOwnerGalleryApproval,
  finalizeNycOwnerGalleryOnFactoryClick,
} from "./native-gallery-package-guard.mjs";
import { STORY_2915_ID, story2915GenerationValid, story2915NewApprovalValid, story2915HeldRecoveryReceiptValid } from "./story-expired-generation-2915.mjs";
import { originalIntentCoversGallery, originalIntentCoversSupabaseOutage } from "./factory-original-intent.mjs";
import { generatedAudioSource, originalAudioIntentIssue } from "./factory-audio-intent.mjs";
import { factoryGlobalAcceptsOutput } from "./factory-batch-global-policy.mjs";
import {
  maeZonedDateTimeParts, maeZonedWallToUtcMs,
  maeScheduleNextSlot, maeNormalizeTimeZone, maeTimeZoneFromTheme, MAE_SCHEDULE_HORIZON_SETTING, maeNormalizeHorizonDays,
  MAE_SCHEDULE_GAP_MS, MAE_SUGGEST_LEAD_MS, MAE_SCHEDULE_OPEN_START_MINUTES, MAE_SCHEDULE_OPEN_END_MINUTES,
} from "./mae-schedule.mjs";
import { factoryBatchRolloutAcceptsOutput } from "./factory-batch-rollout.mjs";

const RECORD_ID = /^rec[A-Za-z0-9]{14}$/;
// Exact Factory read: avoid downloading multi-MB Remotion props, media manifests
// and analytics for every item in a 20-output approval batch.
const FACTORY_APPROVAL_SELECT = [
  "id", "airtable_record_id", "output_number",
  "content_item_id", "content_item_airtable_id", "content_profile_id",
  "platform", "format", "studio_output_type", "platform_output_type", "aspect_ratio",
  "output_title", "output_status", "review_status", "publish_status", "publish_method", "render_status",
  "do_not_publish", "publish_hold_released_at", "publish_hold_set_at", "publish_hold_reason", "publish_hold_source", "publish_hold_release_actor", "publish_retry_eligible", "test_run_id", "output_caption", "output_hashtags", "thumbnail_url",
  "studio_preview_url", "final_file_url", "remotion_job_id", "publish_asset_url", "publish_next_retry_at", "selected_clip_count", "selected_assets", "render_clip_list",
  "image_count", "assets_ready_count", "image_output_selected", "ig_carousel_status", "fb_publish_status", "ig_carousel_child_count", "ig_carousel_children_ready_count", "fb_image_publish_mode", "fb_resolved_publish_mode", "tiktok_draft_status", "tiktok_9x16_ready_count", "tiktok_draft_type", "asset_aspect_family",
  "render_total_frames", "asset_set_revision", "studio_effective_voiceover_mode", "studio_effective_background_music_mode",
  "error_messages", "updated_at", "auto_publish_enabled", "scheduled_post_date",
  "studio_scheduled_at", "youtube_scheduled_publish_at", "youtube_stage", "published_at", "platform_post_url",
  "platform_publish_response", "platform_publish_response_text",
].join(",");
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i;
// #5098: the profile reads only need the time zone from platform_setup
// (~3.3 KB per profile); project its two keys (JSON values, same order).
const PROFILE_ZONE_FIELDS = "id,airtable_record_id,market_name,tz_upper:platform_setup->Timezone,tz_lower:platform_setup->timezone";
const FACTORY_APPROVAL_OWNERS =
  ",approval_content:content_items!platform_outputs_content_item_id_fkey(id,content_profile_id,airtable_record_id,production_request_id,"
  + "voiceover_intent:extras->>Include_Voiceover,music_intent:extras->>Include_Background_Music,"
  + "approval_profile:content_profiles!content_items_content_profile_id_fkey(" + PROFILE_ZONE_FIELDS + "))"
  + ",approval_direct_profile:content_profiles!platform_outputs_content_profile_id_fkey(" + PROFILE_ZONE_FIELDS + ")";
// One entry per owner, as the separate reads returned them.
const ownersById = owners => [...new Map(owners.filter(Boolean).map(owner => [owner.id, owner])).values()];
const setupZone = profile => profile.tz_upper || profile.tz_lower;
const priorApprovalState = row => ["Approved for Publishing", "Published"].includes(String(row?.output_status || ""))
  || String(row?.review_status || "") === "Approved"
  || String(row?.publish_status || "") === "Published";
// An old approval label alone is not evidence of current completion. Fail
// closed for contradictory/held/unscheduled states, without reapproving or
// changing the existing schedule/provider receipt.
const satisfied = row => {
  if (row?.output_status === "Published" && row.publish_status === "Published")
    return Number.isFinite(Date.parse(String(row.published_at || ""))) && Boolean(row.platform_post_url);
  if (row?.output_status !== "Approved for Publishing" || row.review_status !== "Approved"
      || !["Ready to Schedule", "Ready to Publish", "Publishing"].includes(row.publish_status)
      || row.do_not_publish !== false || row.auto_publish_enabled !== true
      || !Number.isFinite(Date.parse(String(row.scheduled_post_date || "")))) return false;
  const release = Date.parse(String(row.publish_hold_released_at || ""));
  const receipt = row.error_messages?.SM_Factory_Supabase_Approval_Receipt;
  // This receipt records a real prior held review plus a separate owner-directed
  // reconciliation. The DB hold-release trigger stamps physical release after
  // the logical reconciliation timestamp; do not mistake that for stale review.
  if (row.airtable_record_id === STORY_2915_ID && story2915HeldRecoveryReceiptValid(row))
    return Number.isFinite(release) && Math.abs(release-Date.parse(receipt.approved_at))<5000 &&
      Date.parse(receipt.scheduled_for)===Date.parse(row.scheduled_post_date);
  return !Number.isFinite(release) || (Number.isFinite(Date.parse(String(receipt?.approved_at || "")))
    && Date.parse(receipt.approved_at) >= release);
};
const validIds = ids => {
  const unique = [...new Set((ids || []).map(id => String(id || "").trim()))];
  if (!unique.length || unique.length > 20 || unique.some(id => !RECORD_ID.test(id))) {
    throw Error("Factory Supabase exact output IDs required (1–20)");
  }
  return unique;
};
const listFilter = values => "in.(" + [...new Set(values)].map(encodeURIComponent).join(",") + ")";

export async function factorySupabaseApprovalRows(env, ids, { bagCache = makeDashboardRowCache(env, "reservation-bags"), now = Date.now() } = {}) {
  const unique = validIds(ids);
  // #5098: identical rows; unchanged JSON bags reused by row version (see
  // reservationRowsReusingBags), otherwise the original single read.
  const rest = query => supabaseRest(env, query);
  // #5098: the Content Item and profile used to be two more requests for every
  // checked output. Read them live in the same snapshot, by the same explicit
  // FK hints as the reservation read below. Nothing is cached; every ownership
  // check below still runs on the values just read.
  const joinedRead = env.STUDIO_3096_MAE_JOINED_READ_DISABLED !== "true";
  const select = FACTORY_APPROVAL_SELECT + (joinedRead ? FACTORY_APPROVAL_OWNERS : "");
  const reused = bagCache ? await reservationRowsReusingBags(rest, unique, select, bagCache, now).catch(() => null) : null;
  const answer = reused || await rest(
    "platform_outputs?airtable_record_id=" + listFilter(unique) + "&select=" + select + "&limit=21");
  if (!Array.isArray(answer) || answer.length !== unique.length) {
    throw Error("Factory Supabase output selection missing or ambiguous; no approval accepted");
  }
  // Callers compare and write back the exact output row, so it never carries
  // the owners. An answer without both owner keys uses the separate reads.
  const joined = joinedRead && answer.every(row => row
    && Object.hasOwn(row, "approval_content") && Object.hasOwn(row, "approval_direct_profile"));
  const rows = answer.map(row => {
    if (!row || typeof row !== "object") return row;
    const { approval_content, approval_direct_profile, ...output } = row;
    return output;
  });
  const found = new Map();
  for (const row of rows) {
    if (!unique.includes(row?.airtable_record_id) || found.has(row.airtable_record_id)) {
      throw Error("Factory Supabase output identity is ambiguous");
    }
    found.set(row.airtable_record_id, row);
  }

  const contentIds = [...new Set(rows.map(row => row.content_item_id).filter(Boolean))];
  const contents = joined ? ownersById(answer.map(row => row.approval_content)) : contentIds.length
    ? await supabaseRest(env,
      "content_items?id=" + listFilter(contentIds) + "&select=id,content_profile_id,airtable_record_id,production_request_id,voiceover_intent:extras->>Include_Voiceover,music_intent:extras->>Include_Background_Music&limit=21")
    : [];
  if (!Array.isArray(contents)) throw Error("Factory Supabase content ownership unavailable");
  const contentMap = new Map(contents.map(row => [row.id, row]));
  // Authoritative full-family Factory admission. A PO may exist but its PRO
  // link may be null (Miami Facebook Reel #11903, #3094). No human Approve
  // action, including bulk approval, may bypass this separate native check.
  const familyRequestIds=[...new Set(contents.map(c=>c.production_request_id).filter(Boolean))];
  const families=familyRequestIds.length?await supabaseRest(env,
    "production_requests?id="+listFilter(familyRequestIds)
      +"&select=id,request_status,promoted_content_item_id,output_plan,"
      +"idea_candidates(airtable_record_id,key_date:payload->Studio_Key_Date),parent:content_items!production_requests_promoted_content_item_id_fkey("
      +"id,production_request_id,content_profile_id,"
      +"outputs:platform_outputs!platform_outputs_content_item_id_fkey("
      +"id,content_item_id,content_profile_id,platform,studio_output_type,output_status"
      +")),plans:production_request_outputs!production_request_outputs_production_request_id_fkey("
      +"id,enabled,production_request_id,content_item_id,platform_output_id,platform,output_type"
      +")&plans.enabled=eq.true&plans.limit=25&parent.outputs.limit=25&limit=21"):[];
  if(!Array.isArray(families)||families.length!==familyRequestIds.length
      ||new Set(families.map(f=>f.id)).size!==families.length)
    throw Error("Cannot approve: canonical Production Request family unavailable or ambiguous");
  const familyMap=new Map(families.map(f=>[f.id,f]));
  for(const row of rows){
    const owner=contents.find(c=>c.id===row.content_item_id);
    if(!owner?.production_request_id)continue; // independent legacy approval path
    const family=familyMap.get(owner.production_request_id);
    if(!family)throw Error("Cannot approve: original Production Request owner missing");
    const issue=committedItem4FamilyIssue(family);
    if(issue)throw Error("Cannot approve: incomplete committed output family ("+issue
      +"). Quality must reconcile the original PRO-to-PO links before Factory");
  }

  // One bounded exact link read per batch; native galleries and prior approvals do not use it.
  const audioSources = new Map(rows.map(row => [row.airtable_record_id, generatedAudioSource(row)]));
  const audioLinkIds = [...new Set([...audioSources.values()].filter(Boolean).map(d=>d.production_request_output_record_id))];
  const audioLinks = audioLinkIds.length ? await supabaseRest(env,
    "production_request_outputs?airtable_record_id=" + listFilter(audioLinkIds)
    + "&select=airtable_record_id,production_request_airtable_id,content_item_id,platform_output_id,platform,output_type,effective_resolution&limit=21") : [];
  if (!Array.isArray(audioLinks) || audioLinks.length > audioLinkIds.length
      || new Set(audioLinks.map(l=>l.airtable_record_id)).size!==audioLinks.length)
    throw Error("Factory original audio instructions unavailable or ambiguous");
  const audioLinkMap = new Map(audioLinks.map(l=>[l.airtable_record_id,l]));
  const profileUuids = [...new Set(rows.flatMap(row => [
    row.content_profile_id, contentMap.get(row.content_item_id)?.content_profile_id,
  ]).filter(Boolean))];
  if (!profileUuids.length || profileUuids.some(id => !UUID.test(id))) {
    throw Error("Factory Supabase profile ownership unavailable");
  }
  const profiles = joined
    ? ownersById(answer.flatMap(row => [row.approval_direct_profile, row.approval_content?.approval_profile]))
    : await supabaseRest(env,
      "content_profiles?id=" + listFilter(profileUuids) + "&select=" + PROFILE_ZONE_FIELDS + "&limit=21");
  if (!Array.isArray(profiles) || profiles.length !== profileUuids.length) {
    throw Error("Factory Supabase profile ownership incomplete");
  }
  const profileMap = new Map(profiles.map(row => [row.id, row.airtable_record_id]));
  const profileMarkets = new Map(profiles.map(row => [row.id, row.market_name]));
  const profileZones = new Map(profiles.map(row => [row.id, maeNormalizeTimeZone(
    setupZone(row) || maeTimeZoneFromTheme(row.market_name),
  )]));
  const result = new Map();
  for (const id of unique) {
    const row = found.get(id);
    const content = contentMap.get(row.content_item_id);
    if (row.content_item_id && !content) throw Error("Factory output Content Item missing from Supabase");
    const direct = row.content_profile_id;
    const linked = content?.content_profile_id;
    if (direct && linked && direct !== linked) {
      throw Error("Factory output and Content Item disagree on profile ownership");
    }
    const profileId = profileMap.get(direct || linked);
    if (!RECORD_ID.test(String(profileId || ""))) {
      throw Error("Factory output profile ownership could not be verified");
    }
    const record = airtableShapedOutputFromSupabase({
      ...row, content_profile_airtable_id: profileId,
      content_item_airtable_id: row.content_item_airtable_id || content?.airtable_record_id || null,
    });
    // The full manifest intentionally lives in a typed JSONB column, not the
    // lean error_messages projection used by Factory desk list reads.
    if (row.selected_assets != null) {
      record.fields.Selected_Assets_JSON = typeof row.selected_assets === "string"
        ? row.selected_assets : JSON.stringify(row.selected_assets);
    }
    const idea=familyMap.get(content?.production_request_id)?.idea_candidates;
    if (idea?.key_date && idea.key_date.id!==idea.airtable_record_id)
      throw Error("Key Date linkage mismatch");
    result.set(id, { row, record, profileId, profileUuid: direct || linked, keyDate:idea?.key_date,
      profileMarket: profileMarkets.get(direct || linked), productionRequestId: content?.production_request_id,
      profileTimeZone: profileZones.get(direct || linked),
      originalAudioIssue: originalAudioIntentIssue(row,content,
        audioLinkMap.get(audioSources.get(id)?.production_request_output_record_id),audioSources.get(id)) });
  }
  return result;
}

// #5098: the recurring ledger repair is not an approval attempt. First read
// only the exact identifiers/status and original-request receipt needed to
// detect a possible committed approval. The common negative path must not
// transfer media packages, plans, family/audio/ownership data. A possible
// positive still runs the original full-batch reader and all existing checks;
// the caller then verifies the exact request/profile/receipt and R2 CAS.
export async function factorySupabaseApprovalReceiptRows(env, ids, {
  rest = query => supabaseRest(env, query),
  readFull = wanted => factorySupabaseApprovalRows(env, wanted),
} = {}) {
  const unique = validIds(ids);
  const select = "airtable_record_id,output_number,review_status,output_status,receipt:error_messages->SM_Factory_Supabase_Approval_Receipt";
  const rows = await rest("platform_outputs?airtable_record_id=" + listFilter(unique) + "&select=" + select + "&limit=21");
  if (!Array.isArray(rows) || rows.length !== unique.length
      || new Set(rows.map(row => row?.airtable_record_id)).size !== unique.length
      || rows.some(row => !unique.includes(row?.airtable_record_id))) {
    throw Error("Factory Supabase receipt discovery identity missing or ambiguous");
  }
  const possible = rows.some(row => {
    const receipt = row.receipt;
    return row.review_status === "Approved"
      && ["Approved for Publishing", "Scheduled", "Published"].includes(String(row.output_status || ""))
      && receipt?.authority === "supabase"
      && receipt?.output_record_id === row.airtable_record_id
      && Number(receipt?.output_number) === Number(row.output_number)
      && Number.isFinite(Date.parse(String(receipt?.approved_at || "")));
  });
  // Preserve the original full-batch fail-closed ownership and family checks
  // for every potentially reconcilable snapshot; no positive is inferred here.
  if (possible) return readFull(unique);
  return new Map();
}

// #3096: already-approved reservations need the current exact output and
// ownership, not a second creative/audio approval. Read all three in one
// canonical PostgreSQL snapshot, retaining the complete exact CAS projection.
// Explicit FK hints are intentional; an ambiguous or missing relationship
// fails closed. No occupancy/result caching and no fallback after mutation.
// #5098: the one exception is byte reuse, not result caching. Every column and
// embed is read live in the same snapshot as before; only the three large
// JSON bags of a row whose studio_row_version is unchanged since they were
// stored are reused (same version = no UPDATE since = identical bytes), and
// at most for an hour. Any doubt makes the original single full read.
const RESERVATION_BAGS = ["error_messages", "selected_assets", "render_clip_list"];
const BAG_REUSE_MS = 60 * 60 * 1000;
const bagVersion = value => Number.isSafeInteger(value) && value > 0;
async function reservationRowsReusingBags(rest, unique, select, cache, now) {
  const fields = FACTORY_APPROVAL_SELECT.split(",");
  const live = select.split(",").filter(field => !RESERVATION_BAGS.includes(field)).join(",");
  if (live.split(",").length !== select.split(",").length - RESERVATION_BAGS.length) return null;
  const rows = await rest("platform_outputs?airtable_record_id="+listFilter(unique)+"&select="+live+",studio_row_version&limit=21");
  if (!Array.isArray(rows) || rows.length !== unique.length) return null;
  const bags = new Map(), missing = [];
  for (const row of rows) {
    const id = row?.airtable_record_id;
    if (!unique.includes(id) || bags.has(id) || !bagVersion(row.studio_row_version)) return null;
    const stored = await cache.load(id);
    const fresh = stored && stored.schema === 1 && stored.id === id && stored.version === row.studio_row_version
      && Number.isFinite(stored.savedAt) && stored.savedAt <= now && now - stored.savedAt < BAG_REUSE_MS
      && stored.bags && RESERVATION_BAGS.every(key => Object.hasOwn(stored.bags, key));
    if (fresh) bags.set(id, stored.bags); else { bags.set(id, null); missing.push(id); }
  }
  if (missing.length) {
    const page = await rest("platform_outputs?airtable_record_id="+listFilter(missing)+"&select=airtable_record_id,studio_row_version,"+RESERVATION_BAGS.join(",")+"&limit=21");
    if (!Array.isArray(page) || page.length !== missing.length) return null;
    for (const item of page) {
      const id = item?.airtable_record_id, row = rows.find(r => r.airtable_record_id === id);
      // Changed between the two reads: not one snapshot, use the original read.
      if (!missing.includes(id) || bags.get(id) !== null || !row || item.studio_row_version !== row.studio_row_version) return null;
      const value = Object.fromEntries(RESERVATION_BAGS.map(key => [key, item[key] ?? null]));
      bags.set(id, value);
      await cache.save(id, { schema: 1, id, version: item.studio_row_version, savedAt: now, bags: value });
    }
  }
  // Rebuild each row in the original select order.
  return rows.map(row => {
    const out = {};
    for (const field of fields) out[field] = RESERVATION_BAGS.includes(field) ? bags.get(row.airtable_record_id)[field] : row[field];
    // Embeds (reservation read only) follow the columns, as in the original select.
    for (const key of Object.keys(row)) if (!(key in out) && key !== "studio_row_version") out[key] = row[key];
    return out;
  });
}

export async function factorySupabaseReservationRows(env, ids, { rest = (query) => supabaseRest(env,query), bagCache = makeDashboardRowCache(env, "reservation-bags"), now = Date.now() } = {}) {
  if (env.STUDIO_3096_MAE_JOINED_READ_DISABLED === "true")
    return factorySupabaseApprovalRows(env, ids);
  const unique = validIds(ids);
  const profileFields = PROFILE_ZONE_FIELDS;
  const select = FACTORY_APPROVAL_SELECT
    + ",reservation_content:content_items!platform_outputs_content_item_id_fkey(id,airtable_record_id,content_profile_id,reservation_profile:content_profiles!content_items_content_profile_id_fkey("+profileFields+"))"
    + ",reservation_direct_profile:content_profiles!platform_outputs_content_profile_id_fkey("+profileFields+")";
  const reused = bagCache ? await reservationRowsReusingBags(rest, unique, select, bagCache, now).catch(() => null) : null;
  const rows = reused || await rest("platform_outputs?airtable_record_id="+listFilter(unique)+"&select="+select+"&limit=21");
  if (!Array.isArray(rows) || rows.length !== unique.length)
    throw Error("MAE canonical output selection missing or ambiguous");
  const result = new Map();
  const object = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const zoneOf = profile => maeNormalizeTimeZone(
    setupZone(profile) || maeTimeZoneFromTheme(profile.market_name));
  for (const joined of rows) {
    if (!object(joined)) throw Error("MAE canonical output projection invalid");
    const {reservation_content:content,reservation_direct_profile:directProfile,...row} = joined;
    const id = row.airtable_record_id;
    if (!unique.includes(id) || result.has(id)) throw Error("MAE canonical output identity ambiguous");
    if (row.content_item_id
        ? !object(content) || content.id !== row.content_item_id
        : content != null)
      throw Error("MAE canonical Content Item identity missing or mismatched");
    const direct = row.content_profile_id, linked = content?.content_profile_id;
    if (direct && linked && direct !== linked)
      throw Error("MAE canonical output and Content Item profile mismatch");
    const linkedProfile = content?.reservation_profile;
    if (direct ? !object(directProfile) || directProfile.id !== direct : directProfile != null)
      throw Error("MAE canonical direct profile identity missing or mismatched");
    if (linked ? !object(linkedProfile) || linkedProfile.id !== linked : linkedProfile != null)
      throw Error("MAE canonical linked profile identity missing or mismatched");
    if (direct && linked && (directProfile.airtable_record_id !== linkedProfile.airtable_record_id || zoneOf(directProfile) !== zoneOf(linkedProfile)))
      throw Error("MAE canonical profile projection disagrees");
    const profileUuid = direct || linked, profile = directProfile || linkedProfile;
    if (!UUID.test(String(profileUuid || "")) || !RECORD_ID.test(String(profile?.airtable_record_id || "")))
      throw Error("MAE canonical profile ownership unverified");
    if (row.content_item_airtable_id && content?.airtable_record_id && row.content_item_airtable_id !== content.airtable_record_id)
      throw Error("MAE canonical Content Item external identity mismatch");
    const profileId = profile.airtable_record_id;
    const record = airtableShapedOutputFromSupabase({
      ...row, content_profile_airtable_id:profileId,
      content_item_airtable_id:row.content_item_airtable_id || content?.airtable_record_id || null,
    });
    if (row.selected_assets != null)
      record.fields.Selected_Assets_JSON = typeof row.selected_assets === "string" ? row.selected_assets : JSON.stringify(row.selected_assets);
    result.set(id,{row,record,profileId,profileUuid,profileTimeZone:zoneOf(profile)});
  }
  return result;
}

export function encodedMediaReviewIssue(row, { allowPlannedDurationDifference = false } = {}) {
  const type = String(row?.studio_output_type || row?.format || "").toLowerCase();
  const expected = Number(row?.selected_assets?.target_total_frames);
  const frames = Number(row?.render_total_frames);
  if (!allowPlannedDurationDifference && type === "story" && expected > 0 && frames > 0 && frames !== expected)
    return "Story render duration differs from its planned package; rebuild before approval";
  const raw = row?.error_messages?.Studio_Media_Contract_Receipt_JSON;
  // Historic rows without a receipt retain their old eligibility rules; the
  // new R5 path verifies bytes before creating a Ready for Review receipt.
  if (!raw) return null;
  let proof;
  try { proof=typeof raw==="string"?JSON.parse(raw):raw; } catch { return "Encoded media proof invalid"; }
  if (proof?.version!==1 || !/^[a-f0-9]{64}$/.test(String(proof?.sha256||""))
      || proof.preview_url!==row.studio_preview_url || !proof.drive_file_id
      || !String(row.final_file_url||"").includes("/"+proof.drive_file_id+"/")
      || !proof.encoded || !proof.contract)
    return "Encoded media proof no longer matches the current preview; re-render before approval";
  if (frames>0 && Number(proof.contract.frames)!==frames)
    return "Encoded media proof frame count no longer matches the current render";
  for (const [mode,key] of [[row.studio_effective_voiceover_mode,"voiceover"],[row.studio_effective_background_music_mode,"music"]]) {
    if (["Yes","No"].includes(mode) && proof.contract.required_audio?.[key] !== (mode==="Yes"))
      return "Encoded media proof audio intent no longer matches the current output";
  }
  return null;
}

// The planned creative choices are advisory when a new authenticated human
// explicitly approves the canonical media snapshot. Never downgrade missing
// source identity, corrupt/stale encoded evidence, holds or technical gates.
function factoryCreativeReviewWarnings(entry) {
  const row = entry?.row;
  const warnings = [];
  const planned = Number(row?.selected_assets?.target_total_frames);
  const actual = Number(row?.render_total_frames);
  if (String(row?.studio_output_type || row?.format || "").toLowerCase() === "story"
      && planned > 0 && actual > 0 && planned !== actual)
    warnings.push("Story planned " + planned + " frames, rendered " + actual + " frames");
  const audio = String(entry?.originalAudioIssue || "");
  if (/^Generated video (?:voiceover|background music) differs from original (?:Yes|No) instruction;/.test(audio))
    warnings.push(audio);
  return warnings;
}
async function factoryCreativeReviewSnapshot(entry) {
  const row = entry.row;
  const warnings = factoryCreativeReviewWarnings(entry);
  if (!warnings.length) return null;
  // Capture the actual canonical review package, not the expected duration
  // or a client-provided flag. Legacy assets may have no encoded hash; in
  // that case this binds the recorded asset references, not the bytes.
  const identity = JSON.stringify([
    row.id, row.airtable_record_id, entry.profileId, row.platform,
    row.studio_output_type || row.format, row.asset_set_revision || null,
    row.studio_preview_url, row.final_file_url, row.publish_asset_url,
    row.thumbnail_url, row.output_caption, row.render_total_frames,
    row.selected_assets, row.render_clip_list,
    row.studio_effective_voiceover_mode, row.studio_effective_background_music_mode,
    row.error_messages?.Studio_Media_Contract_Receipt_JSON || null,
    warnings,
  ]);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(identity)));
  return { revision_sha256: [...digest].map(b => b.toString(16).padStart(2, "0")).join(""), warnings };
}
export function factorySupabaseApprovalDisposition(entry, policy = null, pilotRollout = null, { allowCreativeWarnings = false } = {}) {
  const row = entry?.row;
  const record = entry?.record;
  if (!row || !record || !entry.profileId) return { eligible: false, reason: "Supabase output identity missing" };
  if (pilotRollout && !factoryBatchRolloutAcceptsOutput(pilotRollout, record)) {
    return { eligible: false, reason: "output outside the authorized Factory pilot" };
  }
  if (policy && !factoryGlobalAcceptsOutput(policy, record)) {
    return { eligible: false, reason: "platform/output type is not eligible" };
  }
  // A media-QA hold remains an independent creative veto even if an operator
  // accidentally clears the DNP flag before corrected media is re-reviewed.
  if (row.error_messages?.SM_2618_Creative_QA_Hold?.publishing_permitted === false)
    return { eligible: false, reason: "unresolved creative QA media correction; no approval permitted" };
  if (satisfied(row)) return { eligible: true, already_satisfied: true };
  if (priorApprovalState(row)) return { eligible: false, reason: "Existing approval lacks verified current scheduling or publication evidence; reconcile before retrying" };
  if (row.do_not_publish === true) return { eligible: false, reason: "publishing hold is active" };
  if(row.airtable_record_id===STORY_2915_ID&&!story2915GenerationValid(row))return {eligible:false,reason:"Corrected Story replacement generation not verified"};
  if (row.test_run_id) return { eligible: false, reason: "test output is not eligible for approval" };
  const warnings = factoryCreativeReviewWarnings(entry);
  if (entry.originalAudioIssue && !(allowCreativeWarnings && warnings.includes(entry.originalAudioIssue)))
    return { eligible: false, reason: entry.originalAudioIssue };
  const mediaIssue = encodedMediaReviewIssue(row, {allowPlannedDurationDifference:allowCreativeWarnings});
  if (mediaIssue) return { eligible: false, reason: mediaIssue };
  const musicRightsIssue = youtubeShortMusicReleaseIssue(row);
  if (musicRightsIssue) return { eligible: false, reason: musicRightsIssue };
  const readiness = evaluateReviewPackage(record);
  if (!formalFactoryApprovalReady(record, readiness)) {
    return { eligible: false, reason: (readiness.missing_requirements || []).join(", ")
      || readiness.reason || "output is no longer ready for approval" };
  }
  return { eligible: true, already_satisfied: false, readiness, ...(allowCreativeWarnings && warnings.length ? {creative_warnings:warnings} : {}) };
}

export async function factorySupabaseGroupPreflight(env, ids, policy, { approvedByUserRecordId = null } = {}) {
  const allowCreativeWarnings = RECORD_ID.test(String(approvedByUserRecordId || ""));
  const unique = validIds(ids);
  const rows = await factorySupabaseApprovalRows(env, unique);
  return Promise.all(unique.map(async id => {
    const entry = rows.get(id);
    const state = factorySupabaseApprovalDisposition(entry, policy, null, { allowCreativeWarnings });
    const number = entry?.row?.output_number || id;
    if (!state.eligible) {
      throw Error("Output #" + number + ": " + state.reason + ". No new batch was accepted.");
    }
    if (!state.already_satisfied) {
      try {
        // Read-only technical gallery preflight for a new authenticated approval.
        // The actual human decision is recorded only inside the claimed job.
        const review = await preflightNycOwnerGalleryApproval(env, entry.row);
        if (!review?.pending) {
          await assertSupabaseNativeGalleryPublicationPackage(env, entry.row);
        }
      } catch (error) {
        // This exact media-package gate runs BEFORE any R2 approval claim.
        // Its deterministic rejection is not a transient 503: otherwise an
        // unaccepted saved batch re-POSTs the same unrepaired output forever.
        // Preserve the output number and definitive no-acceptance evidence so
        // the browser can quarantine only this one rejected selection member.
        const reason = String(error?.message || error);
        if (/^Native gallery publication blocked: native_gallery_[a-z0-9_]+(?: \(output #\d+\))?$/i.test(reason)) {
          throw Error("Output #" + number + ": " + reason
            + ". No new batch was accepted. Repair native gallery media before approval.");
        }
        throw error; // Network, authentication and unknown errors remain uncertain.
      }
    }
    return {
      id, profile_id: entry.profileId,
      output_id: entry.row.output_number, platform: entry.row.platform,
      format: entry.row.studio_output_type || entry.row.format,
      title: entry.row.output_title || "", content_id: entry.row.content_item_airtable_id || null,
      // Internal current-review evidence, never trusted from browser payloads.
      requires_current_approval: !state.already_satisfied,
      review_updated_at: entry.row.updated_at || null,
      ...(state.creative_warnings?.length ? {creative_review: await factoryCreativeReviewSnapshot(entry)} : {}),
    };
  }));
}


/**
 * Factory approval must reserve an actual future MAE slot BEFORE it can commit
 * Approved. Never emit Approved/Ready to Schedule with a null publish date.
 * The Factory batch drain's per-profile R2 claim serializes Factory siblings.
 * All occupancy is read from Supabase; failed/incomplete reads block approval.
 */
// Key Dates must land on their actual civil date. After ordinary MAE and
// overflow are exhausted, allow an inter-lane gap on Meta only. Keep the
// full 90-minute separation within each lane, a 60-minute platform minimum,
// the overnight blackout, lead time and all existing approval fences.
// Unknown output types conservatively count as the target lane.
export function keyDateMetaInterlaneSlot({zone, now, row, reservations}) {
  if (!["Instagram", "Facebook"].includes(row.platform)) return "";
  const type = String(row.studio_output_type || "").trim().toLowerCase();
  if (!["reel", "story"].includes(type)) return "";
  const local = maeZonedDateTimeParts(now, zone);
  let best = null;
  for (let minute = MAE_SCHEDULE_OPEN_START_MINUTES; minute <= MAE_SCHEDULE_OPEN_END_MINUTES; minute++) {
    const ms = maeZonedWallToUtcMs(local.year, local.month, local.day,
      Math.floor(minute / 60), minute % 60, zone);
    if (ms <= now.getTime() + MAE_SUGGEST_LEAD_MS) continue;
    let clearance = Infinity, safe = true;
    for (const other of reservations) {
      const gap = Math.abs(other.at - ms);
      const otherType = String(other.type || "").trim().toLowerCase();
      const crossLane = ["reel", "story"].includes(otherType) && otherType !== type;
      if (gap < (crossLane ? 60 * 60000 : MAE_SCHEDULE_GAP_MS)) { safe = false; break; }
      clearance = Math.min(clearance, gap);
    }
    if (safe && (!best || clearance > best.clearance)) best = {ms, clearance};
  }
  return best ? new Date(best.ms).toISOString() : "";
}

export async function factorySupabaseNextApprovedSlot(env, entry, onTiming = async () => {}, {durableOccupiedMs=[], leadMs=MAE_SUGGEST_LEAD_MS, includePreviousGap=false}={}) {
  const row = entry.row;
  if (!entry.profileUuid || !UUID.test(entry.profileUuid)) {
    throw Error("Cannot approve: source profile identity unavailable for scheduling");
  }
  if (row.publish_method && row.publish_method !== "Automated") {
    throw Error("Cannot approve: output is explicitly configured for manual publishing");
  }
  if (!["Instagram", "Facebook", "YouTube", "TikTok"].includes(String(row.platform || ""))) {
    throw Error("Cannot approve: no supported automated publisher for this platform");
  }
  const zone = maeNormalizeTimeZone(entry.profileTimeZone);
  const clock = new Date();
  // The saved publication window (Operations, Global) decides how far ahead an
  // approval may land. A fixed 30 here stacked months of posts into one.
  const saved = entry.keyDate ? null
    : await readSupabasePipelineSetting(env, MAE_SCHEDULE_HORIZON_SETTING).catch(() => null);
  const horizon = maeNormalizeHorizonDays(saved?.fields?.Setting_Value);
  const window = entry.keyDate ? exactDay(entry.keyDate.date,zone,clock)
    : seasonalWindow(row, zone, horizon, clock);
  const now = window.now || clock;
  const days = window.horizonDays ?? horizon;
  const occupancy = durableOccupiedMs.filter(Number.isFinite).slice();
  const reservations = [];
  const eventMeta = Boolean(entry.keyDate) && ["Instagram", "Facebook"].includes(row.platform)
    && ["reel", "story"].includes(String(row.studio_output_type || "").trim().toLowerCase());
  async function readRange(from, until) {
    await onTiming("mae_occupancy_started");
    const pageSize = 500;
    let complete = false;
    for (let offset = 0; offset < 3000; offset += pageSize) {
      const query = "platform_outputs?content_profile_id=eq." + encodeURIComponent(entry.profileUuid)
        + "&platform=eq." + encodeURIComponent(row.platform)
        + (from === now ? "&scheduled_post_date=gt." : "&scheduled_post_date=gte.") + encodeURIComponent(from.toISOString())
        + "&scheduled_post_date=lt." + encodeURIComponent(until.toISOString())
        + "&select=airtable_record_id,scheduled_post_date" + (eventMeta ? ",studio_output_type" : "")
        + "&order=scheduled_post_date.asc,id.asc&limit=" + pageSize + "&offset=" + offset;
      const existing = await supabaseRest(env, query);
      if (!Array.isArray(existing)) throw Error("Cannot approve: Supabase schedule occupancy unavailable");
      for (const other of existing) {
        if (other.airtable_record_id === row.airtable_record_id) continue;
        const at = Date.parse(String(other.scheduled_post_date || ""));
        if (Number.isFinite(at)) {
          occupancy.push(at);
          if (eventMeta) reservations.push({at, type:other.studio_output_type});
        }
      }
      if (existing.length < pageSize) { complete = true; break; }
    }
    if (!complete) throw Error("Cannot approve: future scheduling occupancy cannot be verified completely");
    await onTiming("mae_occupancy_finished");
  }
  let until = new Date(now.getTime() + (days + 2) * 86400000);
  await readRange(includePreviousGap ? new Date(now.getTime()-MAE_SCHEDULE_GAP_MS) : now, until);
  await onTiming("mae_slot_calculation_started");
  let slot = maeScheduleNextSlot({
    timeZone: zone, now, occupiedMs: occupancy, platformOccupiedMs: occupancy,
    horizonDays: days, leadMs, preferEarlierMaeDay: !entry.keyDate,
  });
  // Exhaust standard and balanced overflow first. Then check each additional
  // local day in order so a distant standard slot cannot outrank tomorrow's gap.
  if (slot.capacity && !entry.keyDate) {
    const limit = seasonalWindow(row, zone, 90, clock).horizonDays ?? 90;
    const local = maeZonedDateTimeParts(now, zone);
    for (let day = days; day < limit && slot.capacity; day++) {
      const civil = new Date(Date.UTC(local.year, local.month - 1, local.day + day));
      const midnight = new Date(maeZonedWallToUtcMs(civil.getUTCFullYear(),
        civil.getUTCMonth() + 1, civil.getUTCDate(), 0, 0, zone));
      // Include adjacent reservations across midnight and DST changes.
      if (until.getTime() < midnight.getTime() + 27 * 3600000) {
        const end = new Date(now.getTime() + (Math.min(day + 30, limit) + 2) * 86400000);
        await readRange(until, end);
        until = end;
      }
      slot = maeScheduleNextSlot({
        timeZone: zone, now: midnight, occupiedMs: occupancy, platformOccupiedMs: occupancy,
        horizonDays: 1, leadMs, preferEarlierMaeDay: true,
      });
    }
  }
  if (slot.capacity && eventMeta) {
    const iso = keyDateMetaInterlaneSlot({zone, now, row, reservations});
    if (iso) slot = {ok:true, iso, capacity:false};
  }
  await onTiming("mae_slot_calculation_finished");
  const at = Date.parse(String(slot.iso || ""));
  if (!slot.ok || !Number.isFinite(at) || at <= now.getTime()) {
    throw Error(entry.keyDate ? "Cannot approve: Key Date has no verified same-day publishing capacity; prioritize the event by rescheduling a non-event reservation." : "Cannot approve: no verified future MAE publishing slot is available");
  }
  return { iso: new Date(at).toISOString(), timeZone: zone };
}

// #3096: the final approved slide inventory is the authority for first-publish
// readiness. Keep this narrow to the two native 4:5 gallery routes verified
// by the existing package guard; never reset a progressed provider stage.
export function nativeGalleryInitialReadiness(row, proof) {
  const stage = row.platform === "Instagram" && row.platform_output_type === "Instagram Carousel"
    ? ["ig_carousel_status", "Ready for Asset Prep", "Not Selected"]
    : row.platform === "Facebook" && row.platform_output_type === "Facebook Photo Set"
      ? ["fb_publish_status", "Ready for Assets", "Not Selected"] : null;
  if (!stage || row.render_status !== "Native Photo Route") return {};
  const count = proof?.slide_count;
  if (proof?.eligible !== true || proof?.applicable !== true ||
      !Number.isInteger(count) || count < 2 || count > 10)
    throw Error("Native gallery initial readiness requires a verified final slide package");
  const [key, initial, notSelected] = stage;
  const current = String(row[key] || "");
  const bag = row.error_messages || {};
  const hasEvidence = ["Studio_Publish_Dispatch_At","Studio_Publish_Dispatch_Note",
    "Publish_Started_At","Last_Publish_Attempt_At","Publish_Locked_By","Publish_Locked_At",
    "Platform_Post_ID","Platform_Media_ID","IG_Carousel_Parent_Container_ID",
    "IG_Carousel_Published_Media_ID"].some(k=>String(bag[k]??"").trim())
    || ["Studio_Publish_Dispatch_Count","Publish_Attempt_Count","IG_Carousel_Parent_Poll_Attempt_Count"]
      .some(k=>Number(bag[k]||0)!==0)
    || row.published_at || row.platform_post_url || row.platform_publish_response;
  if (hasEvidence || !["", initial, notSelected].includes(current))
    throw Error("Native gallery has prior provider evidence or a progressed stage; reconcile before approval");
  for (const k of ["image_count", "assets_ready_count"]) {
    if (row[k] != null && (!Number.isSafeInteger(row[k]) || row[k] < 0))
      throw Error("Native gallery readiness count is invalid; manual reconciliation required");
  }
  return {image_count:count, assets_ready_count:count, [key]:initial,
    ...(key==="fb_publish_status" ? {image_output_selected:true} : {})};
}

export async function factorySupabaseApproveOutput(env, id, profileId, {
  requestId = "", policy = null, pilotRollout = null,
  approvedByUserRecordId = null, submittedAt = null, originalIntentRecovery = false,
  supabaseOutageRecovery = false, supabaseOutageWait = false, galleryCountRepair = false, creativeReview = null,
  verifyImages = verifyReviewImages, reviewCopy = reviewFactoryOutputCopy, onStage = async () => {}, onTiming = async () => {},
} = {}) {
  // These exact awaited checkpoints are observational only; the canonical
  // read, hold check, CAS write and readback remain the approval authority.
  await onStage("validating");
  await onTiming("canonical_read_started");
  const entries = await factorySupabaseApprovalRows(env, [id]);
  await onTiming("canonical_read_finished");
  const entry = entries.get(id);
  if (!entry || entry.profileId !== profileId) {
    throw Error("Factory output ownership changed; no approval committed");
  }
  await onTiming("disposition_started");
  let state = factorySupabaseApprovalDisposition(entry, policy, pilotRollout);
  let acceptedCreativeReview = null;
  if (!state.already_satisfied && creativeReview) {
    // Only an authenticated new group may carry this server-generated
    // snapshot. A changed asset/creative decision requires fresh review.
    if (originalIntentRecovery || !RECORD_ID.test(String(approvedByUserRecordId || "")))
      throw Error("Creative review snapshot lacks authenticated current approval");
    const current = await factoryCreativeReviewSnapshot(entry);
    if (!current || current.revision_sha256 !== creativeReview.revision_sha256
        || JSON.stringify(current.warnings) !== JSON.stringify(creativeReview.warnings))
      throw Error("Creative review package changed after submission; fresh review required");
    state = factorySupabaseApprovalDisposition(entry, policy, pilotRollout, {allowCreativeWarnings:true});
    if (state.eligible) acceptedCreativeReview = current;
  }
  await onTiming("disposition_finished");
  if (!state.eligible) throw Error("Cannot approve: " + state.reason);
  if (state.already_satisfied) {
    return { id, already_approved: true, message: "Already approved or published in Supabase" };
  }
  if (supabaseOutageRecovery && !originalIntentCoversSupabaseOutage({
    requestId, approvedByUserRecordId, submittedAt,
  }, entry.row)) throw Error("Supabase outage recovery: output changed since authenticated approval; fresh review required");
  if ((supabaseOutageRecovery || supabaseOutageWait) && factoryOutageCopyRequiresReview(entry))
    throw Error("Factory outage recovery: output copy may conflict with its profile; fresh review required");
  // Review this exact output before the existing updated_at compare-and-swap.
  // Unavailable/ambiguous evidence remains nonblocking; reviewed siblings and
  // previously approved outputs are never changed by this check.
  const copyReview = await reviewCopy(entry, {
    readRequest: async requestId => {
      const rows = await supabaseRest(env, "production_requests?id=eq." + encodeURIComponent(requestId)
        + "&select=id,origin,production_notes,master_assets&limit=2");
      return Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
    },
    readAsset: async assetId => {
      const rows=await supabaseRest(env,"media_assets?airtable_record_id=eq."+encodeURIComponent(assetId)
        +"&select=airtable_record_id,metadata,updated_at&limit=2");
      return Array.isArray(rows)&&rows.length===1?rows[0]:null;
    },
    review: async context => {
      const base = String(env.PIPELINE_RUNNER_URL || "").trim().replace(/\/+$/, "");
      if (!base || !env.PIPELINE_RUNNER_SHARED_SECRET) throw Error("runner unavailable");
      const response = await fetch(base + "/stages/sai1", {method:"POST",signal:AbortSignal.timeout(35000),
        headers:{"Content-Type":"application/json","X-Pipeline-Secret":String(env.PIPELINE_RUNNER_SHARED_SECRET)},
        body:JSON.stringify({source:"studio-factory-copy-alignment",...context})});
      if (!response.ok) throw Error("copy review unavailable");
      const payload = await response.json();
      return payload?.details?.copy_alignment;
    },
  });
  if (copyReview.status === "uncertain" && copyReview.reason !== "insufficient_output_context")
    console.warn("Factory output copy review unverified", id, copyReview.reason);
  if (copyReview.status === "confirmed_mismatch")
    throw Error("Cannot approve: this output's caption or hashtags conflict with its profile and selected assets. " + copyReview.reason);
  if(id===STORY_2915_ID&&(!story2915NewApprovalValid(entry.row,approvedByUserRecordId,submittedAt)||originalIntentRecovery))throw Error("Corrected Story requires a fresh authenticated approval after release");
  // Selected clips and covers never authorize publishing. For the exact
  // owner-released NYC pair only, distinguish verified gallery structure from
  // the final decision made by this NEW authenticated human Approve click.
  await onTiming("gallery_preflight_started");
  const pendingHumanReview = await preflightNycOwnerGalleryApproval(env, entry.row);
  await onTiming("gallery_preflight_finished");
  if (originalIntentRecovery && !originalIntentCoversGallery({requestId,approvedByUserRecordId,submittedAt},entry.row,pendingHumanReview)) {
    throw Error("Original Factory intent recovery: media or release revision changed; fresh review required");
  }
  let galleryProof = null;
  if (!pendingHumanReview?.pending) {
    await onTiming("gallery_package_started");
    galleryProof = await assertSupabaseNativeGalleryPublicationPackage(env, entry.row,{requireRevision:galleryCountRepair});
    await onTiming("gallery_package_finished");
  }
  if (galleryCountRepair && (!originalIntentCoversSupabaseOutage({requestId,approvedByUserRecordId,submittedAt},entry.row) ||
      galleryProof?.applicable !== true || galleryProof?.eligible !== true ||
      !Number.isFinite(galleryProof.latest_slide_updated_ms) || galleryProof.latest_slide_updated_ms > Date.parse(submittedAt)))
    throw Error("Native gallery Repair & Retry requires unchanged original authenticated review; fresh review required");
  await onTiming("review_media_started");
  const verified = await verifyImages(state.readiness);
  await onTiming("review_media_finished");
  if (verified?.readiness !== "READY") {
    throw Error("Cannot approve: public review media could not be verified");
  }
  // Bind newly approved ordinary TikTok photos to the exact ordered reviewed manifest.
  // Recovery approval intent never manufactures this forward-only proof.
  let tiktokPhotoPackage=null;
  if(entry.row.platform==="TikTok"&&entry.row.platform_output_type==="TikTok Slideshow"&&!originalIntentRecovery){
    if(!RECORD_ID.test(String(approvedByUserRecordId||""))||!(tiktokPhotoPackage=ordinaryTikTokPhotoSnapshot(entry)))
      throw Error("Cannot approve: TikTok photo draft requires authenticated exact ordered 9:16 review media");
  }
  // Slot must be proven BEFORE the single status+schedule CAS; otherwise the
  // Factory historically committed Approved with no future plan and no auto.
  const delegated=String(requestId).startsWith("keydate_");
  let datePolicy;
  if(delegated&&!entry.keyDate)throw Error("Key Date source missing");
  if(entry.keyDate){
    datePolicy=await calendarStore((q,o)=>supabaseRest(env,q,o),entry.keyDate.org);
    await checkEventReceipt(entry.keyDate,profileId,datePolicy,delegated);
    if(delegated&&(requestId!=="keydate_"+entry.keyDate.id+"_"+datePolicy.revision
      ||creativeReview||copyReview.status==="uncertain"||!matchesTopic(entry.row,entry.keyDate)))
      throw Error("Key Date authorization or creative changed. Review in Factory.");
  }
  const scheduled = await factorySupabaseNextApprovedSlot(env, entry, onTiming);
  if (pendingHumanReview?.pending) {
    // Finalization itself re-runs the UNCHANGED persisted-slide publication
    // gate. No extra photo inventory read for unrelated Factory approvals.
    await onTiming("gallery_finalize_started");
    galleryProof = await finalizeNycOwnerGalleryOnFactoryClick(env, entry.row, {
      requestId, approvedByUserRecordId, submittedAt, originalIntentRecovery,
    });
    await onTiming("gallery_finalize_finished");
  }
  const stamp = new Date().toISOString();
  const row = entry.row;
  if (!row.updated_at || !UUID.test(row.id)) {
    throw Error("Supabase approval version or immutable identity missing");
  }
  const receipt = {
    request_id: requestId, output_record_id: id,
    output_number: row.output_number, profile_record_id: profileId,
    approved_at: stamp, authority: "supabase", scheduled: true,
    // A saved batch submitter is attribution evidence, NOT proof of a
    // human visually inspecting images; never invent an old approver.
    approval_actor_record_id: /^rec[A-Za-z0-9]{14}$/.test(String(approvedByUserRecordId || ""))
      ? approvedByUserRecordId : null,
    ...(entry.keyDate ? {key_date:entry.keyDate.date,key_date_id:entry.keyDate.id} : {}),
    ...(delegated ? {delegated_by:datePolicy.actor} : {}),
    actor_provenance: delegated ? "key_date_policy" : /^rec[A-Za-z0-9]{14}$/.test(String(approvedByUserRecordId || ""))
      ? "authenticated_factory_submission" : "legacy_batch_actor_not_captured",
    scheduled_for: scheduled.iso, scheduled_timezone: scheduled.timeZone,
    published: false,
    ...(acceptedCreativeReview ? {creative_review:acceptedCreativeReview} : {}),
    ...(tiktokPhotoPackage ? {tiktok_photo_package:tiktokPhotoPackage} : {}),
    ...(row.platform==="TikTok"&&!originalIntentRecovery&&RECORD_ID.test(String(approvedByUserRecordId||""))?{tiktok_forward_schedule:"ordinary-tiktok-v1"}:{}),
  };
  const galleryReadiness = nativeGalleryInitialReadiness(row, galleryProof);
  const countRepair = Object.hasOwn(galleryReadiness,"image_count") &&
    ["image_count","assets_ready_count"].some(k=>row[k]!=null && row[k]!==0 && row[k]!==galleryReadiness[k])
    ? {request_id:requestId, output_number:row.output_number, output_record_id:id,
      previous_image_count:row.image_count, previous_assets_ready_count:row.assets_ready_count,
      verified_slide_count:galleryReadiness.image_count, at:stamp, authority:"verified_final_gallery"} : null;
  const fields = {
    ...galleryReadiness,
    output_status: "Approved for Publishing",
    review_status: "Approved",
    publish_status: "Ready to Schedule",
    publish_method: "Automated",
    auto_publish_enabled: true,
    scheduled_post_date: scheduled.iso,
    studio_scheduled_at: scheduled.iso,
    youtube_scheduled_publish_at: row.platform === "YouTube" ? scheduled.iso : null,
    updated_at: stamp,
    error_messages: {
      ...(row.error_messages && typeof row.error_messages === "object" && !Array.isArray(row.error_messages)
        ? row.error_messages : {}),
      ...(entry.keyDate ? {Studio_Key_Date:entry.keyDate.date} : {}),
      ...(countRepair ? {SM_Quality_Native_Gallery_Count_Reconciliation_v1:countRepair} : {}),
      Review_Decision_At: stamp,
      SM_Factory_Supabase_Approval_Receipt: receipt,
    },
  };
  // Match the full observed review-cycle identity, not merely Output_Status.
  // Conditional zero-row responses are not success and must be reread.
  const valueFilter = (column, value) => column + "="
    + (value == null ? "is.null" : "eq." + encodeURIComponent(String(value)));
  const selector = "platform_outputs?id=eq." + encodeURIComponent(row.id)
    + "&airtable_record_id=eq." + encodeURIComponent(id)
    + "&updated_at=eq." + encodeURIComponent(row.updated_at)
    + "&output_status=eq." + encodeURIComponent("Ready for Review")
    + "&" + valueFilter("review_status", row.review_status)
    + "&" + valueFilter("publish_status", row.publish_status)
    + (row.content_profile_id ? "&content_profile_id=eq." + encodeURIComponent(row.content_profile_id) : "")
    + "&do_not_publish=eq.false"
    + "&" + valueFilter("test_run_id", row.test_run_id)
    + Object.keys(galleryReadiness).map(key => "&" + valueFilter(key, row[key])).join("");
  await onStage("approving");
  await onTiming("supabase_commit_started");
  const updated = await supabaseRest(env, selector, {
    method: "PATCH", body: fields, headers: { Prefer: "return=representation" },
  });
  await onTiming("supabase_commit_finished");
  await onStage("verifying");
  await onTiming("supabase_readback_started");
  if (!Array.isArray(updated) || updated.length !== 1) {
    const fresh = (await factorySupabaseApprovalRows(env, [id])).get(id);
    await onTiming("supabase_readback_finished");
    if (fresh?.profileId === profileId && satisfied(fresh.row)) {
      return { id, already_approved: true, message: "Concurrent Supabase approval already satisfied" };
    }
    throw Error("Output changed during Supabase approval; no approval was committed by this attempt");
  }
  const check = (await factorySupabaseApprovalRows(env, [id])).get(id);
  await onTiming("supabase_readback_finished");
  if (check?.profileId !== profileId
    || check.row.output_status !== "Approved for Publishing"
    || check.row.review_status !== "Approved"
    || check.row.publish_status !== "Ready to Schedule"
    || check.row.publish_method !== "Automated"
    || check.row.auto_publish_enabled !== true
    || Date.parse(String(check.row.scheduled_post_date || "")) !== Date.parse(scheduled.iso)
    || Date.parse(String(check.row.studio_scheduled_at || "")) !== Date.parse(scheduled.iso)
    || Object.entries(galleryReadiness).some(([key,value])=>check.row[key]!==value)
    || (countRepair && check.row.error_messages?.SM_Quality_Native_Gallery_Count_Reconciliation_v1?.request_id !== requestId)
    || check.row.published_at
    || check.row.error_messages?.SM_Factory_Supabase_Approval_Receipt?.request_id !== requestId
    || check.row.error_messages?.SM_Factory_Supabase_Approval_Receipt?.scheduled !== true) {
    throw Error("Supabase approval exact readback could not be verified");
  }
  return {
    id, platform: check.row.platform, format: check.row.studio_output_type || check.row.format,
    scheduled_ms: Date.parse(scheduled.iso),
    message: "Approved in Supabase; Ready to Schedule at " + scheduled.iso + " (" + scheduled.timeZone + ").",
  };
}
