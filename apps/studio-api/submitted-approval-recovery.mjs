/**
 * Pure, deny-by-default proof for resuming a partially committed Studio approval.
 *
 * A confirmed I4 Idea and its single parent Content Item are the authority.
 * Never infer an owner from title, profile, similar assets, or a stale job.
 */
import { selectedPhotoReviewFanout } from "./selected-photo-fanout-review.mjs";
import { selectedVoDeliveryIdentity, selectedVoMarkerMatches, selectedVoManifestMatches, exactSelectedVoIds } from "./selected-voiceover-intake.mjs";
import { windowsOutageRetiredRequest } from "./windows-outage-control.mjs";

const validId = (id) => /^rec[A-Za-z0-9]{14}$/.test(String(id || ""));
const ids = (xs) => (Array.isArray(xs) ? xs : [])
  .map(x => String(x?.id || x || "").trim()).filter(validId);
export const SUBMITTED_RECOVERY_GRACE_MS = 10 * 60 * 1000;

export function submittedApprovalAge(submittedAt, nowMs = Date.now()) {
  const ms = Date.parse(String(submittedAt || ""));
  return Number.isFinite(ms) && nowMs >= ms ? nowMs - ms : null;
}

/** An old Submitted request sends nothing when it is resumed, so repeated
 * reads seconds apart cannot see a result. Read once; the next pass rechecks. */
export function promotionReadAttempts(submittedAt, attempts, nowMs = Date.now()) {
  const age = submittedApprovalAge(submittedAt, nowMs);
  return age !== null && age >= SUBMITTED_RECOVERY_GRACE_MS ? 1 : attempts;
}

/** True only when the runner attests that its I3 approval sent no write, and the
 * database still shows this exact submission with no Content Item. A missing
 * attestation or any changed or unreadable evidence leaves it Submitted. */
export async function promotionHandoffNotStarted({ rest, requestId, ideaId, submittedAt, error }) {
  if (error?.handoffNotStarted !== true || !validId(requestId) || !validId(ideaId)) return false;
  try {
    const rows = await rest("production_requests?airtable_record_id=eq." + encodeURIComponent(requestId)
      + "&select=id,request_status,promoted_content_item_id,submitted_at:publish_status->>Submitted_At,"
      + "idea:idea_candidates!inner(airtable_record_id,promoted:payload->>Promoted_Content_Record_ID)&limit=2");
    const row = Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
    if (!row?.id || row.request_status !== "Submitted" || row.promoted_content_item_id !== null
      || !row.submitted_at || Date.parse(row.submitted_at) !== Date.parse(submittedAt)
      || row.idea?.airtable_record_id !== ideaId || row.idea.promoted) return false;
    const [parents, sources] = await Promise.all([
      rest("content_items?production_request_id=eq." + encodeURIComponent(row.id) + "&select=id&limit=1"),
      rest("content_items?extras=cs." + encodeURIComponent(JSON.stringify({ Source_Candidate: [ideaId] })) + "&select=id&limit=1"),
    ]);
    return Array.isArray(parents) && parents.length === 0 && Array.isArray(sources) && sources.length === 0;
  } catch { return false; }
}

export function verifySubmittedPromotionOwnership({
  requestId, requestStatus, requestIdeaIds, requestParentIds, submittedAt,
  ideaId, ideaContentIds, ideaPromotedContentId, ideaRequestIds,
  parentId, parentRequestIds, nowMs = Date.now(), minAgeMs = SUBMITTED_RECOVERY_GRACE_MS,
}) {
  const fail = (reason) => ({ safe: false, reason, parentId: null, repairLink: false });
  if (!validId(requestId) || requestStatus !== "Submitted") return fail("not_submitted");
  const age = submittedApprovalAge(submittedAt, nowMs);
  if (age === null) return fail("missing_submission_timestamp");
  if (age < minAgeMs) return fail("within_grace_period");
  const linkedIdeas = ids(requestIdeaIds);
  if (linkedIdeas.length !== 1 || linkedIdeas[0] !== ideaId) return fail("ambiguous_request_idea");
  const candidateParents = ids(ideaContentIds);
  const promoted = String(ideaPromotedContentId || "").trim();
  if (candidateParents.length > 1 || (candidateParents.length === 0 && !validId(promoted)))
    return fail("unconfirmed_or_ambiguous_i4_parent");
  if (candidateParents.length === 1 && promoted && promoted !== candidateParents[0])
    return fail("conflicting_i4_parent");
  if ((candidateParents[0] || promoted) !== parentId) return fail("unexpected_content_record");
  const owners = ids(parentRequestIds);
  if (owners.length !== 1 || owners[0] !== requestId) return fail("ambiguous_parent_owner");
  const inverseRequests = ids(ideaRequestIds);
  if (inverseRequests.length && !inverseRequests.includes(requestId)) return fail("idea_request_mismatch");
  const requestParents = ids(requestParentIds);
  if (requestParents.length > 1 || (requestParents.length === 1 && requestParents[0] !== parentId))
    return fail("conflicting_request_parent");
  return { safe: true, reason: "confirmed", parentId, repairLink: requestParents.length === 0 };
}

/**
 * Keep a repeatedly failing older Submitted request from monopolizing cron.
 * Try never-attempted requests first (newest first), then least recently
 * attempted. This changes only which *existing* request can be recovered;
 * ownership proof, one-attempt-per-tick, and no-I3-replay still apply.
 */
export function orderSubmittedRecoveryRequests(records, field, {oldestFirst=false}={}) {
  const timestamp = (row, name) => {
    const parsed = Date.parse(String(field(row, name) || ""));
    return Number.isFinite(parsed) ? parsed : null;
  };
  return [...(Array.isArray(records) ? records : [])].sort((a, b) => {
    const aAttempt = timestamp(a, "Studio_Approval_Recovery_Last_Attempt_At");
    const bAttempt = timestamp(b, "Studio_Approval_Recovery_Last_Attempt_At");
    if (aAttempt === null && bAttempt !== null) return -1;
    if (bAttempt === null && aAttempt !== null) return 1;
    if (aAttempt !== null && bAttempt !== null && aAttempt !== bAttempt) return aAttempt - bAttempt;
    const ageA=timestamp(a,"Submitted_At")??timestamp(a,"Created_At")??0;
    const ageB=timestamp(b,"Submitted_At")??timestamp(b,"Created_At")??0;
    return oldestFirst ? ageA-ageB : ageB-ageA;
  });
}

/**
 * Supabase migration recovery for a uniquely owned autonomous I4 result whose
 * Submitted_At and/or parent reciprocal link failed to persist. The ordinary
 * Submitted proof above deliberately remains strict for all manual approvals.
 *
 * Never infer ownership from the title, assets, profile, or guessed timestamps.
 * The Idea must explicitly name only this request and only this I4 Content
 * Item, while the Content Item must point back to that exact Idea. A parent
 * owned by anyone else is not eligible. This proof permits repairing missing
 * reciprocal links; it does not approve content or re-run I3/I4 generation.
 */
export function verifySubmittedAutonomousOrphan({
  requestId, requestStatus, requestIdeaIds, requestParentIds,
  submittedAt, requestCreatedAt, requestNotes,
  ideaId, ideaStatus, ideaContentIds, ideaPromotedContentId, ideaRequestIds,
  parentId, parentRequestIds, parentIdeaIds,
  nowMs = Date.now(), minAgeMs = SUBMITTED_RECOVERY_GRACE_MS, allowNativeSelected = false,
}) {
  const fail = reason => ({ safe: false, reason, parentId: null, repairLink: false, repairParentOwner: false });
  if (!validId(requestId) || requestStatus !== "Submitted") return fail("not_submitted");
  if (!(allowNativeSelected && nativeSelectedReviewOrigin(requestNotes)) && !autonomousLibraryOrigin(requestNotes) && !/(?:^|\r?\n)origin=autonomous(?:\r?\n|$)/i.test(String(requestNotes || "")))
    return fail("not_autonomous_origin");
  if (ideaStatus !== "Promoted") return fail("idea_not_promoted");
  // An explicit, current Submitted_At wins; a missing timestamp is only
  // accepted after this same autonomous request's durable creation age.
  const age = submittedApprovalAge(submittedAt || requestCreatedAt, nowMs);
  if (age === null) return fail("missing_verified_age");
  if (age < minAgeMs) return fail("within_grace_period");
  const linkedIdeas = ids(requestIdeaIds);
  if (linkedIdeas.length !== 1 || linkedIdeas[0] !== ideaId) return fail("ambiguous_request_idea");
  const inverseRequests = ids(ideaRequestIds);
  if (inverseRequests.length !== 1 || inverseRequests[0] !== requestId)
    return fail("nonexclusive_idea_request");
  const candidateParents = ids(ideaContentIds);
  if (candidateParents.length !== 1 || candidateParents[0] !== parentId
      || ideaPromotedContentId !== parentId) return fail("unconfirmed_i4_parent");
  const sourceIdeas = ids(parentIdeaIds);
  if (sourceIdeas.length !== 1 || sourceIdeas[0] !== ideaId)
    return fail("parent_source_idea_mismatch");
  const owners = ids(parentRequestIds);
  if (owners.length > 1 || (owners.length === 1 && owners[0] !== requestId))
    return fail("parent_already_owned");
  const requestParents = ids(requestParentIds);
  if (requestParents.length > 1 || (requestParents.length === 1 && requestParents[0] !== parentId))
    return fail("conflicting_request_parent");
  return {
    safe: true, reason: "uniquely_confirmed_autonomous_i4",
    parentId, repairLink: requestParents.length === 0, repairParentOwner: owners.length === 0,
  };
}

/** Guarded production-only recovery: no new request, Idea or parent; no
 * retired, held, superseded, manual, unversioned or ambiguous ownership.
 * Input must be fresh canonical typed rows acquired under the shared lease.
 */
export function guardedSelectedPhotoRecoveryEligible({ request, idea, parent }) {
  const bag = request?.publish_status || {};
  const fields = idea?.payload || {};
  const job = request?.production_job;
  const receipt = fields.Studio_Selected_VO_Receipt;
  const identity = job?.selected_photo_identity;
  const notes = request?.production_notes;
  if (!validId(request?.airtable_record_id) || windowsOutageRetiredRequest(request.airtable_record_id)
      || bag.Active !== true || bag.Test_Run_ID || request.request_status !== "Submitted"
      || !selectedPhotoReviewFanout(notes, request.request_status)
      || String(notes).split(/\r?\n/).some(line => /^\[factory-(?:revision-open|producer-revision)/.test(line.trim()))
      || job?.step !== "stamp" || !job.job_id || job.heal?.recovery_class === "review_required"
      || job.heal?.selected_photo_escalation || !identity
      || !idea?.id || request.idea_candidate_id !== idea.id || !idea.content_profile_id
      || !validId(idea.airtable_record_id) || idea.status !== "Promoted"
      || idea.production_mode === "manual" || fields.Studio_Production_Mode === "manual"
      || (idea.production_source && idea.production_source !== "idea")
      || (fields.Studio_Production_Source && fields.Studio_Production_Source !== "idea")
      || fields.Studio_Hold_At || fields.Test_Run_ID
      || !["", "Not Needed"].includes(String(fields.Studio_Photo_Wait_Status || ""))
      || !parent?.id || !validId(parent.airtable_record_id) || parent.production_request_id !== request.id
      || parent.content_profile_id !== idea.content_profile_id || parent.content_status === "Archived"
      || (request.promoted_content_item_id && request.promoted_content_item_id !== parent.id)
      || fields.Promoted_Content_Record_ID !== parent.airtable_record_id
      || ids(fields["Content Items"]).length !== 1 || ids(fields["Content Items"])[0] !== parent.airtable_record_id
      || ids(fields["Production Requests"]).length !== 1 || ids(fields["Production Requests"])[0] !== request.airtable_record_id
      || ids(parent.extras?.Source_Candidate).length !== 1 || ids(parent.extras?.Source_Candidate)[0] !== idea.airtable_record_id
      || request.master_asset_status !== "Ready" || request.output_plan_status !== "Ready" || request.variant_status !== "Ready") return false;
  try {
    const delivery = selectedVoDeliveryIdentity(fields);
    const selected = exactSelectedVoIds(fields, receipt?.selected_ids);
    return Boolean(delivery && delivery.production_request_id === request.airtable_record_id
      && identity.production_request_id === request.airtable_record_id
      && identity.selection_revision === delivery.selection_revision
      && selected.join(",") === receipt.selected_ids.join(",")
      && Array.isArray(identity.selected_ids) && identity.selected_ids.join(",") === selected.join(",")
      && String(notes).split(/\r?\n/).filter(line=>line.trim().startsWith("[selected-vo-revision.1]")).length === 1
      && String(notes).split(/\r?\n/).some(line=>line.trim() === "[selected-vo-revision.1] " + delivery.selection_revision)
      && selectedVoMarkerMatches(notes, selected)
      && selectedVoManifestMatches(request.master_assets, selected));
  } catch (_) { return false; }
}

/** One fenced, token-bound recovery checkpoint using the existing job CAS.
 * Do not advance the producer step, attempt, percent or original progress clock.
 * Fanout requires separate independent Runner confirmation of this receipt. */
export async function commitGuardedFanoutProbe({request,idea,parent,token,rest,clock=()=>new Date()}) {
  if (!guardedSelectedPhotoRecoveryEligible({request,idea,parent}) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(token))
    throw new Error("Guarded fanout probe identity changed");
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
  const tokenSha256=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
  const proof={schema:"studio.selected-photo.fanout-recovery-probe.1",token_sha256:tokenSha256,
    idea_id:idea.airtable_record_id,request_id:request.airtable_record_id,parent_id:parent.airtable_record_id,
    profile_id:idea.content_profile_id,job_id:request.production_job.job_id,
    selection_revision:request.production_job.selected_photo_identity.selection_revision,
    confirmed_at:clock().toISOString()};
  const next={...request.production_job,fanout_recovery_probe:proof};
  const rows=await rest("rpc/studio_4090_selected_photo_job_cas",{
    method:"POST",headers:{Prefer:"return=representation"},
    body:{p_request_id:request.id,p_expected_notes:request.production_notes,
      p_expected_job:request.production_job,p_expected_idea_id:idea.id,
      p_expected_profile_id:idea.content_profile_id,p_expected_receipt:idea.payload.Studio_Selected_VO_Receipt,
      p_next_job:next},
  });
  const canonical=value=>Array.isArray(value)?value.map(canonical):
    value&&typeof value==="object"?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
  if (!Array.isArray(rows)||rows.length!==1||rows[0].request_id!==request.id||
      !rows[0].updated_at||JSON.stringify(canonical(rows[0].production_job))!==JSON.stringify(canonical(next)))
    throw new Error("Guarded fanout probe checkpoint unverified");
  return proof;
}


// Guarded automatic library continuation. This is distinct from selected-VO
// recovery: no fabricated selected-photo receipt or half-open probe authority.
export function autonomousLibraryOrigin(notes) {
  return /^origin=autonomous cited_trend=library(?:\r?\n|$)/.test(String(notes || ""));
}
// The ordinary automatic photo-wait route persists its own source proof, not
// the cited-library marker. Do not relabel it or infer authorization from a
// title, a partial output, or the generic autonomous origin alone.
export function autonomousPhotoWaitOrigin(notes) {
  return String(notes || "").trim() === "origin=autonomous";
}
// Only the exact selected-image review origin is admissible; canonical
// manual-selection, plan and complete Drive variants must independently agree.
export function nativeSelectedReviewOrigin(notes) {
  const text=String(notes||"");
  // The prepare-to-review origin is shared by native stills and versioned
  // narrated photos. Never route a selected-VO marker (even a malformed one)
  // through native gallery recovery: its independent revision/job proof owns it.
  return /^origin=prepare-to-review(?:\r?\n|$)/.test(text) &&
    !text.split(/\r?\n/).some(line=>/^\[selected-vo-/i.test(line.trim()));
}
const NATIVE_SELECTED_RATIOS={"Instagram::Carousel":"4:5","Facebook::Multi-Image Post":"4:5","TikTok::Multi-Photo":"9:16"};
function singleSelectedFeed(request){
  const plan=request?.output_plan,targets=request?.publish_status?.Target_Platforms;
  return ["Feed Post","Vertical Short Video"].includes(request?.publish_status?.Master_Content_Type)&&
    request.master_assets?.length===1&&plan?.source_asset_count===1&&plan.photo_count_kind==="single-photo"&&
    Array.isArray(targets)&&targets.length===2&&targets.includes("Facebook")&&targets.includes("Instagram")&&
    Array.isArray(plan.items)&&plan.items.length===2&&
    targets.every(t=>plan.items.filter(p=>p?.platform===t&&p.output_type==="Single Image"&&p.aspect_ratio==="4:5").length===1);
}
function nativeSelectedDestinations(request) {
  const targets=request?.publish_status?.Target_Platforms, items=request?.output_plan?.items;
  if(!Array.isArray(targets)||!targets.length||new Set(targets).size!==targets.length||!Array.isArray(items)||items.length!==targets.length)return [];
  const keys=items.map(p=>p.platform+"::"+p.output_type);
  if(singleSelectedFeed(request))return keys;
  if(new Set(keys).size!==keys.length||items.some(p=>!targets.includes(p.platform)||!NATIVE_SELECTED_RATIOS[p.platform+"::"+p.output_type]||NATIVE_SELECTED_RATIOS[p.platform+"::"+p.output_type]!==p.aspect_ratio)||targets.some(t=>items.filter(p=>p.platform===t).length!==1))return [];
  return keys;
}
const VIDEO_DESTINATIONS = ["Instagram::Reel","Instagram::Story","Facebook::Reel","Facebook::Story","YouTube::Short","TikTok::Video Draft"];
const CAROUSEL_DESTINATIONS = ["Instagram::Carousel","Facebook::Multi-Image Post","TikTok::Multi-Photo"];

// Only an ordinary automatic photo-wait Carousel may use the native-photo
// family. The complete accepted plan is still required; never infer a plan
// from a partially created output.
function isPhotoWaitCarousel(request) {
  return autonomousPhotoWaitOrigin(request?.production_notes) && request?.publish_status?.Master_Content_Type === "Carousel";
}
// The accepted native Feed Post pair is distinct from the 3-destination
// Carousel and 6-destination video contracts. Never infer from existing POs.
export function isPhotoWaitFeedPost(request) {
  return autonomousPhotoWaitOrigin(request?.production_notes) && request?.publish_status?.Master_Content_Type === "Feed Post";
}
const FEED_POST_DESTINATIONS = ["Instagram::Carousel","Facebook::Multi-Image Post"];
function isPhotoWaitPhotoSet(request) {
  return autonomousPhotoWaitOrigin(request?.production_notes) && request?.publish_status?.Master_Content_Type === "Photo Set";
}

// A selected platform can have multiple legitimate destinations (Reel + Story).
// Never infer permission from an existing output or from a subset of typed rows.
// Only the accepted request target platforms select the supported route family;
// the full plan and the independently accepted Idea configuration must agree.
function expectedRecoveryDestinations(request) {
  if (nativeSelectedReviewOrigin(request?.production_notes)) return nativeSelectedDestinations(request);
  if (!autonomousPhotoWaitOrigin(request?.production_notes)) return VIDEO_DESTINATIONS;
  if (isPhotoWaitFeedPost(request)) return FEED_POST_DESTINATIONS;
  const bag=request?.publish_status||{};
  const family=isPhotoWaitPhotoSet(request)?FEED_POST_DESTINATIONS:
    isPhotoWaitCarousel(request)?CAROUSEL_DESTINATIONS:
    bag.Master_Content_Type==="Vertical Short Video"?VIDEO_DESTINATIONS:[];
  const targets=bag.Target_Platforms;
  // Retain the narrow historic full-family proof when no target list was
  // persisted. New Photo Sets require the explicit accepted target list.
  if (targets==null) return isPhotoWaitPhotoSet(request)?[]:family;
  if (!Array.isArray(targets)||!targets.length||targets.length>family.length||
      targets.some(p=>!family.some(k=>k.startsWith(p+"::")))) return [];
  return family.filter(k=>targets.includes(k.split("::")[0]));
}
function acceptedPhotoWaitConfig(request,fields,expected){
  const bag=request.publish_status||{},type=bag.Master_Content_Type;
  const prefix=type==="Photo Set"?"Approved via I2 production config button. Content type=Photo Set; platforms=":
    type==="Carousel"?"Approved via I2/I3 carousel configuration form. Content type=Carousel; platforms=":
    type==="Vertical Short Video"?"Approved via I2/I3 video configuration form. Content type=Vertical Short Video; platforms=":"";
  const config=String(fields.Production_Config_Notes||"");
  if(!prefix||!config.startsWith(prefix))return false;
  const raw=config.slice(prefix.length),separator=raw.indexOf(";");
  if(separator<1)return false;
  const configured=raw.slice(0,separator).split(",");
  const permitted=[...new Set(expected.map(x=>x.split("::")[0]))];
  const same=values=>Array.isArray(values)&&values.length===permitted.length&&new Set(values).size===values.length&&values.every(x=>permitted.includes(x));
  if(!same(configured))return false;
  // Expanded families must carry independently persisted Idea target fields;
  // allow the original full-family legacy fixtures only when both are absent.
  if (bag.Target_Platforms!=null||fields.Production_Target_Platforms!=null||
      type==="Photo Set") {
    if(!same(fields.Production_Target_Platforms))return false;
  }
  return true;
}

export function guardedAutonomousLibraryRecoveryEligible({request,idea,parent}) {
  const bag=request?.publish_status||{}, fields=idea?.payload||{}, job=request?.production_job;
  const plan=request?.output_plan, assets=request?.master_assets;
  const nativeSelected=nativeSelectedReviewOrigin(request?.production_notes);
  const photoWait=autonomousPhotoWaitOrigin(request?.production_notes);
  const carousel=isPhotoWaitCarousel(request);
  const feedPost=isPhotoWaitFeedPost(request);
  const photoSet=isPhotoWaitPhotoSet(request);
  const expected=expectedRecoveryDestinations(request);
  if (!validId(request?.airtable_record_id)||windowsOutageRetiredRequest(request.airtable_record_id)
    || request.request_status!=="Submitted" || bag.Active!==true || bag.Test_Run_ID
    || bag.Approved_At || bag.Production_Approved_At
    || (!autonomousLibraryOrigin(request.production_notes) && !photoWait && !nativeSelected)
    || /\[factory-(?:revision-open|producer-revision)/.test(request.production_notes)
    || job?.schema_version!=="studio.production-job.1" || job.step!=="stamp"
    || job.route!=="uploaded:photo_sequence" || !job.job_id || job.selected_photo_identity
    || job.detail!=="Waiting for complete committed platform destination handoff"
    || job.heal?.recovery_class==="review_required" || job.heal?.selected_photo_escalation
    || request.master_asset_status!=="Ready" || request.output_plan_status!=="Ready" || request.variant_status!=="Ready"
    || !idea?.id || request.idea_candidate_id!==idea.id || !validId(idea.airtable_record_id)
    || idea.status!=="Promoted" || idea.production_mode!=="automatic" || idea.production_source!=="idea"
    || (fields.Studio_Production_Mode && fields.Studio_Production_Mode!=="automatic")
    || (fields.Studio_Production_Source && fields.Studio_Production_Source!=="idea")
    || fields.Studio_Hold_At || fields.Test_Run_ID
    || !(photoWait ? fields.Studio_Photo_Wait_Status==="Ready" : ["","Not Needed"].includes(String(fields.Studio_Photo_Wait_Status||"")))
    || !expected.length
    || (!nativeSelected && (fields.Production_Content_Type!==(feedPost ? "Feed Post" : photoSet ? "Photo Set" : carousel ? "Carousel" : "Vertical Short Video") || fields.Production_Include_Voiceover!=="Yes"))
    || !parent?.id || !validId(parent.airtable_record_id) || parent.production_request_id!==request.id
    || !idea.content_profile_id || parent.content_profile_id!==idea.content_profile_id || parent.content_status==="Archived"
    || [true,"true","Yes"].includes(parent.extras?.Do_Not_Produce) || [true,"true","Yes"].includes(bag.Do_Not_Produce)
    || (request.promoted_content_item_id && request.promoted_content_item_id!==parent.id)
    || fields.Promoted_Content_Record_ID!==parent.airtable_record_id
    || ids(fields["Content Items"]).length!==1 || ids(fields["Content Items"])[0]!==parent.airtable_record_id
    || ids(fields["Production Requests"]).length!==1 || ids(fields["Production Requests"])[0]!==request.airtable_record_id
    || ids(parent.extras?.Source_Candidate).length!==1 || ids(parent.extras?.Source_Candidate)[0]!==idea.airtable_record_id
    || !Array.isArray(assets)||!assets.length || assets.some(a=>a?.media_kind!=="photo"||!validId(a.media_asset_record_id)||!String(a.google_drive_file_id||"").trim())
    || new Set(assets.map(a=>a.media_asset_record_id)).size!==assets.length
    || plan?.production_request_record_id!==request.airtable_record_id || plan.source_asset_count!==assets.length
    || !["single-photo","multiple-photos"].includes(plan.photo_count_kind)
    || !Array.isArray(plan.items)||plan.items.length!==expected.length) return false;
  if (nativeSelected) {
    // The immutable native output plan is the destination authority, not
    // stale generic master-content metadata used by the review form.
    const matched=fields.Studio_Matched_Media_Assets, targets=fields.Production_Target_Platforms;
    const configured=bag.Target_Platforms, variants=request.variant_manifest, ratios=[...new Set(plan.items.map(p=>p.aspect_ratio))];
    const single=singleSelectedFeed(request);
    if(single){
      if(fields.Production_Content_Type!=="Feed Post"||
        !String(fields.Production_Config_Notes||"").startsWith("Approved via I2 production config button. Content type=Feed Post; platforms=Instagram,Facebook;")||
        JSON.stringify(targets)!==JSON.stringify(["Instagram","Facebook"])||
        job.error||![1,2].includes(variants?.plan_target_count))return false;
      // Both destinations use the same 4:5 variant. A vertical preview is
      // optional, but must still be verified if present or counted.
      if(variants.plan_target_count===2 || variants.assets?.[0]?.variants?.["9:16"])ratios.push("9:16");
    }
    if(fields.Studio_Candidate_Manual_Selection!==true||fields.Studio_Photo_Wait_Status!=="Not Needed"||
      request.promoted_content_item_id!==parent.id||!Array.isArray(targets)||targets.length!==configured.length||
      new Set(targets).size!==targets.length||targets.some(t=>!configured.includes(t))||
      !Array.isArray(matched)||matched.length!==assets.length||(!single&&assets.length<2)||
      matched.some((id,n)=>!validId(id)||id!==assets[n].media_asset_record_id)||
      assets.some((a,n)=>a.source!=="library"||a.authoritative_storage!=="google_drive"||a.order!==n+1)||
      plan.schema_version!=="item4.output-plan.1"||(!single&&plan.photo_count_kind!=="multiple-photos")||
      plan.items.some(p=>p.source_asset_count!==assets.length||p.requires_variant_review!==false)||
      variants?.plan_complete!==true||variants.plan_ready_count!==variants.plan_target_count||
      variants.plan_target_count!==assets.length*ratios.length||
      !Array.isArray(variants.assets)||variants.assets.length!==assets.length||
      variants.assets.some((a,n)=>a.media_asset_record_id!==assets[n].media_asset_record_id||
        ratios.some(r=>a.variants?.[r]?.preview_status!=="Ready"||(a.variants[r].media_asset_record_id!==assets[n].media_asset_record_id&&
          !(single && r==="4:5" && a.id && a.id===assets[n].id && a.order===assets[n].order &&
            a.variants[r].aspect_ratio===r && a.variants[r].authoritative_storage==="google_drive" &&
            a.variants[r].width===1080 && a.variants[r].height===1350 &&
            validId(a.variants[r].media_asset_record_id)))||!String(a.variants[r].google_drive_file_id||"").trim())))return false;
  }
  if (photoWait) {
    // Preserve the accepted video or carousel configuration and ordered
    // Drive-backed assets; never reinterpret a conflicting selection.
    const matched=fields.Studio_Matched_Media_Assets;
    const config=String(fields.Production_Config_Notes||"");
    const configMatches = (feedPost||photoSet)
      ? (feedPost ? config.startsWith("Approved via I2 production config button. Content type=Feed Post; platforms=Instagram,Facebook;") &&
        JSON.stringify(bag.Target_Platforms)===JSON.stringify(["Instagram","Facebook"]) :
        acceptedPhotoWaitConfig(request,fields,expected)) &&
        plan.items.every(p=>p.aspect_ratio==="4:5") &&
        assets.length>=2 && request.variant_manifest?.plan_complete===true &&
        request.variant_manifest?.plan_ready_count===request.variant_manifest?.plan_target_count &&
        request.variant_manifest?.plan_target_count>=assets.length &&
        Array.isArray(request.variant_manifest?.assets) &&
        request.variant_manifest.assets.length===assets.length &&
        request.variant_manifest.assets.every((a,n)=>a.media_asset_record_id===assets[n].media_asset_record_id &&
          a.variants?.["4:5"]?.preview_status==="Ready" &&
          String(a.variants["4:5"].google_drive_file_id||"").trim())
      : acceptedPhotoWaitConfig(request,fields,expected);
    if (request.promoted_content_item_id!==parent.id ||
        bag.Voiceover_Mode!=="Yes" || !configMatches ||
        (!feedPost && !photoSet && !config.includes("include_voiceover=Yes;")) ||
        !Array.isArray(matched) || matched.length!==assets.length ||
        matched.some((id,n)=>!validId(id)||id!==assets[n].media_asset_record_id) ||
        assets.some((a,n)=>a.source!=="idea_photo_wait"||a.authoritative_storage!=="google_drive"||a.order!==n+1)) return false;
  }
  const keys=plan.items.map(p=>p.platform+"::"+p.output_type);
  return keys.length===new Set(keys).size && expected.every(k=>keys.includes(k));
}

// Existing PO identity comes only from an exact reverse destination receipt.
// Link-only repair leaves the entire output row, including holds, untouched.
// Up to six destinations plus one overflow sentinel. Never fetch source
// manifests or creative payloads to check ownership of a destination.
const requestRevisionPath = id => "production_requests?id=eq."+encodeURIComponent(id)
  +"&select=updated_at,request_status,promoted_content_item_id,production_job&limit=2";
const destinationProof = "&select=id,airtable_record_id,production_request_id,enabled,platform,output_type,content_item_id,platform_output_id,updated_at&limit=7";

// A guarded recovery only needs route ownership, existing review evidence and
// dispatch fences. Do not retrieve output creative payloads or the entire
// error_messages bag for these two exact-parent, at-most-seven-row reads.
const destinationOutputFields=Object.freeze([
  "id","airtable_record_id","content_item_id","content_profile_id","platform","studio_output_type",
  "test_run_id","production_request_output_text","output_status","review_status","auto_publish_enabled",
  "published_at","platform_post_url","platform_publish_response","platform_publish_response_text",
  "final_file_url","studio_preview_url","publish_status"
]);
const reverseRouteAlias="recovery_plan_refs";
export async function readGuardedRecoveryOutputProof(rest,parentId) {
  if(typeof parentId!=="string"||!parentId)throw new Error("Automatic library destination identity unverified");
  const select=[...destinationOutputFields,reverseRouteAlias+":error_messages->Production_Request_Output"].join(",");
  const rows=await rest("platform_outputs?content_item_id=eq."+encodeURIComponent(parentId)+"&select="+select+"&limit=7");
  if(!Array.isArray(rows)||rows.length>7||rows.some(row=>!row||typeof row!=="object"||
      !destinationOutputFields.every(k=>Object.hasOwn(row,k))||!Object.hasOwn(row,reverseRouteAlias)))
    throw new Error("Automatic library destination projection unverified");
  // Restore only the original exact reverse-route value consumed by the
  // unchanged planner. Missing/null values are denied by that same planner.
  return rows.map(({recovery_plan_refs,...row})=>({...row,error_messages:{Production_Request_Output:recovery_plan_refs}}));
}


export function planAutonomousLibraryFanout({request,parent,plans,outputs}) {
  const deny=()=>({ok:false,links:[],missing:[]});
  const permitted=expectedRecoveryDestinations(request);
  if(!permitted.length||!Array.isArray(request?.output_plan?.items)||request.output_plan.items.length!==permitted.length ||
     !Array.isArray(plans)||plans.length!==permitted.length||!Array.isArray(outputs)||outputs.length>permitted.length) return deny();
  const key=p=>p.platform+"::"+p.output_type;
  const expected=new Set(request.output_plan.items.map(key));
  if(expected.size!==permitted.length||permitted.some(k=>!expected.has(k)))return deny();
  const planByRecord=new Map(plans.map(p=>[p.airtable_record_id,p]));
  if(new Set(plans.map(p=>p.id)).size!==plans.length||planByRecord.size!==permitted.length||new Set(plans.map(key)).size!==permitted.length || plans.some(p=>!p.id||!validId(p.airtable_record_id)||p.enabled!==true||p.production_request_id!==request.id||!expected.has(key(p))||(p.content_item_id&&p.content_item_id!==parent.id)))return deny();
  const photoWait=autonomousPhotoWaitOrigin(request.production_notes)||nativeSelectedReviewOrigin(request.production_notes);
  const selectedVo=selectedPhotoReviewFanout(request.production_notes,request.request_status);
  const seen=new Set(), outputIds=new Set(), links=[];
  if(new Set(outputs.map(o=>o.airtable_record_id)).size!==outputs.length)return deny();
  for(const o of outputs){
    const refs=o.error_messages?.Production_Request_Output;
    const p=Array.isArray(refs)&&refs.length===1?planByRecord.get(refs[0]):null;
    if(!o.id||!validId(o.airtable_record_id)||outputIds.has(o.id)||!p||seen.has(p.id)
      ||o.content_item_id!==parent.id||o.content_profile_id!==parent.content_profile_id
      ||o.platform!==p.platform||o.studio_output_type!==p.output_type
      ||o.test_run_id||(p.platform_output_id&&p.platform_output_id!==o.id))return deny();
    if(photoWait||selectedVo){
      let typed;
      try{typed=JSON.parse(o.production_request_output_text||"null");}catch{return deny();}
      if(!Array.isArray(typed)||typed.length!==1||typed[0]!==p.airtable_record_id)return deny();
    }
    const preapproval=o.output_status==="In Production"&&["",null,undefined,"Pending Review"].includes(o.review_status)
      &&o.auto_publish_enabled!==true&&!o.published_at&&!o.platform_post_url&&!o.platform_publish_response&&!o.platform_publish_response_text;
    // A progressed sibling is evidence, never a seed or a repair target.
    // Only the new photo-wait path accepts it, and only with both committed
    // exact foreign keys and an existing review artifact. Unlinked advanced
    // or conflicting outputs remain a hard stop.
    const preserved=photoWait&&p.platform_output_id===o.id&&p.content_item_id===parent.id
      &&Boolean(o.final_file_url||o.studio_preview_url)
      &&((o.output_status==="Ready for Review"&&["",null,undefined,"Pending Review","Review Sent"].includes(o.review_status)&&o.auto_publish_enabled!==true&&!o.published_at&&!o.platform_post_url)
        ||(o.output_status==="Approved for Publishing"&&o.review_status==="Approved"&&!o.published_at)
        ||(o.output_status==="Published"&&o.review_status==="Approved"&&o.publish_status==="Published"&&Boolean(o.published_at)));
    if(!preapproval&&!preserved)return deny();
    seen.add(p.id);outputIds.add(o.id);
    if(!p.platform_output_id)links.push({plan:p,output:o});
    else if(p.content_item_id!==parent.id)return deny();
  }
  if(plans.some(p=>p.platform_output_id&&!seen.has(p.id)))return deny();
  return {ok:true,links,missing:plans.filter(p=>!seen.has(p.id))};
}

export async function linkAutonomousLibraryFanout({request,parent,rest,assertOwned}) {
  const base="production_request_outputs?production_request_id=eq."+encodeURIComponent(request.id)+"&enabled=eq.true";
  const [plans,outputs]=await Promise.all([
    rest(base+destinationProof),
    readGuardedRecoveryOutputProof(rest,parent.id)
  ]);
  const decision=planAutonomousLibraryFanout({request,parent,plans,outputs});
  if(!decision.ok||decision.links.some(({plan})=>!plan.updated_at))throw new Error("Automatic library destination ownership unverified");
  if(autonomousPhotoWaitOrigin(request.production_notes)||nativeSelectedReviewOrigin(request.production_notes)){
    // Verify all existing forward owners, including already-approved
    // siblings; no existing output or approval is patched here.
    const linkedPlans=plans.filter(p=>p.platform_output_id);
    if(linkedPlans.length){
      const owners=await rest("production_request_outputs?platform_output_id=in.("+linkedPlans.map(p=>encodeURIComponent(p.platform_output_id)).join(",")+")&select=id,platform_output_id&limit=7");
      if(!Array.isArray(owners)||owners.length!==linkedPlans.length||
          linkedPlans.some(p=>owners.filter(o=>o.id===p.id&&o.platform_output_id===p.platform_output_id).length!==1))
        throw new Error("Automatic photo-wait destination already claimed");
    }
  }
  for(const {plan,output} of decision.links){
    const competing=await rest("production_request_outputs?platform_output_id=eq."+encodeURIComponent(output.id)+"&select=id&limit=2");
    if(!Array.isArray(competing)||competing.length)throw new Error("Automatic library reverse destination already claimed");
    assertOwned();
    const path=base+"&id=eq."+encodeURIComponent(plan.id)+"&platform_output_id=is.null"
      +"&updated_at=eq."+encodeURIComponent(plan.updated_at)
      +(plan.content_item_id?"&content_item_id=eq."+encodeURIComponent(parent.id):"&content_item_id=is.null")
      +"&select=id,content_item_id,platform_output_id";
    const rows=await rest(path,{method:"PATCH",headers:{Prefer:"return=representation"},body:{
      content_item_id:parent.id,platform_output_id:output.id,updated_at:new Date().toISOString()
    }});
    if(rows?.length!==1||rows[0].id!==plan.id||rows[0].content_item_id!==parent.id||rows[0].platform_output_id!==output.id)
      throw new Error("Automatic library reverse destination CAS unverified");
  }
  return {linked:decision.links.length,missing:decision.missing.length};
}


/** Recover only an already-created unique I4 parent with NO canonical request
 * owner and NO outputs. The normal shared Idea lease is required. The linked
 * clone below is validation only; no review/publish/status fields are written. */
export async function linkAutonomousLibraryOrphanParent({request,idea,parentId,rest,assertOwned}) {
  if(!validId(parentId)||!request?.id||request.promoted_content_item_id||!idea?.id)
    throw new Error("Automatic library orphan parent identity unverified");
  const exact=async(path)=>{const rows=await rest(path);if(!Array.isArray(rows)||rows.length!==1)throw new Error("Automatic library orphan owner is not unique");return rows[0];};
  const requestPath="production_requests?id=eq."+encodeURIComponent(request.id)+"&select=*&limit=2";
  const ideaPath="idea_candidates?id=eq."+encodeURIComponent(idea.id)+"&select=*&limit=2";
  const parentPath="content_items?airtable_record_id=eq."+encodeURIComponent(parentId)+"&select=*&limit=2";
  const [fresh,currentIdea,parent]=await Promise.all([exact(requestPath),exact(ideaPath),exact(parentPath)]);
  const photoWait=autonomousPhotoWaitOrigin(fresh.production_notes);
  const proofRequest=photoWait?{...fresh,promoted_content_item_id:parent.id}:fresh;
  if(photoWait&&!isPhotoWaitFeedPost(fresh)&&
     (!Array.isArray(fresh.publish_status?.Target_Platforms)||!Array.isArray(currentIdea.payload?.Production_Target_Platforms)))
    throw new Error("Photo-wait orphan requires explicit accepted target platforms");
  if(fresh.updated_at!==request.updated_at || fresh.production_job?.job_id!==request.production_job?.job_id ||
     fresh.promoted_content_item_id || parent.production_request_id!==null || !parent.updated_at ||
     !guardedAutonomousLibraryRecoveryEligible({request:proofRequest,idea:currentIdea,parent:{...parent,production_request_id:fresh.id}}))
    throw new Error("Automatic library orphan source authority changed");
  const [owners,reverse,siblings,plans,outputs]=await Promise.all([
    rest("content_items?production_request_id=eq."+encodeURIComponent(fresh.id)+"&select=id&limit=2"),
    rest("content_items?extras->Source_Candidate=cs."+encodeURIComponent(JSON.stringify([currentIdea.airtable_record_id]))+"&select=id&limit=2"),
    rest("production_requests?idea_candidate_id=eq."+encodeURIComponent(currentIdea.id)+"&request_status=in.(Draft,Ready,Submitted,Promoted)&select=id&limit=2"),
    rest("production_request_outputs?production_request_id=eq."+encodeURIComponent(fresh.id)+"&enabled=eq.true"+destinationProof),
    rest("platform_outputs?content_item_id=eq."+encodeURIComponent(parent.id)+"&select=id&limit=1")
  ]);
  if(!Array.isArray(owners)||owners.length!==0||reverse?.length!==1||reverse[0].id!==parent.id||
     siblings?.length!==1||siblings[0].id!==fresh.id||!Array.isArray(outputs)||outputs.length||
     !planAutonomousLibraryFanout({request:fresh,parent,plans,outputs}).ok ||
     plans.some(p=>p.platform_output_id||p.content_item_id))
    throw new Error("Automatic library orphan already owned or has destination evidence");
  if(photoWait){
    const backlinkOwners=await rest("production_requests?promoted_content_item_id=eq."+encodeURIComponent(parent.id)+"&select=id&limit=2");
    if(!Array.isArray(backlinkOwners)||backlinkOwners.length!==0)
      throw new Error("Photo-wait orphan parent already claimed");
  }
  assertOwned();
  const checked=await exact(requestRevisionPath(fresh.id));
  if(checked.updated_at!==fresh.updated_at||checked.request_status!=="Submitted"||
     checked.promoted_content_item_id||checked.production_job?.job_id!==fresh.production_job?.job_id)
    throw new Error("Automatic library orphan request changed before attach");
  assertOwned();
  const rows=await rest("content_items?id=eq."+encodeURIComponent(parent.id)+"&production_request_id=is.null&updated_at=eq."+encodeURIComponent(parent.updated_at)+"&select=id,production_request_id",{
    method:"PATCH",headers:{Prefer:"return=representation"},
    body:{production_request_id:fresh.id,updated_at:new Date().toISOString()}
  });
  if(rows?.length!==1||rows[0].id!==parent.id||rows[0].production_request_id!==fresh.id)
    throw new Error("Automatic library orphan attach CAS unverified");
  const rebound=await exact(parentPath);
  if(rebound.id!==parent.id||!guardedAutonomousLibraryRecoveryEligible({request:proofRequest,idea:currentIdea,parent:rebound}))
    throw new Error("Automatic library orphan attach readback unverified");
  return rebound;
}


// #4632: a partially committed I4 family can have a unique canonical parent
// while the request backlink is still null. Recover only the backlink, under
// the existing producer lease, before the unchanged six-destination gate.
export async function repairPhotoWaitRequestBacklink({request,idea,parent,rest,assertOwned,selectedVo=false}) {
  const fail=()=>{throw new Error(selectedVo?"Selected-photo reciprocal request ownership unverified":"Photo-wait reciprocal request ownership unverified");};
  const eligible=({request,idea,parent})=>{
    if(!selectedVo)return guardedAutonomousLibraryRecoveryEligible({request,idea,parent});
    const job=request?.production_job,bag=request?.publish_status||{},plan=request?.output_plan;
    return guardedSelectedPhotoRecoveryEligible({request,idea,parent}) &&
      idea.production_mode==="automatic" && idea.production_source==="idea" &&
      job?.schema_version==="studio.production-job.1" && job.route==="uploaded:photo_sequence" &&
      job.detail==="Waiting for complete committed platform destination handoff" && !job.error &&
      !bag.Approved_At && !bag.Production_Approved_At && !bag.Do_Not_Produce && !parent.extras?.Do_Not_Produce &&
      bag.Master_Content_Type==="Vertical Short Video" && bag.Voiceover_Mode==="Yes" &&
      plan?.schema_version==="item4.output-plan.1" && plan.production_request_record_id===request.airtable_record_id &&
      plan.source_asset_count===request.master_assets?.length && plan.photo_count_kind==="multiple-photos" &&
      Array.isArray(plan.items) && plan.items.every(p=>p.aspect_ratio==="9:16");
  };
  if(!request?.id||!idea?.id||!parent?.id||!request.updated_at||
      request.promoted_content_item_id!==null||!(selectedVo
        ? selectedPhotoReviewFanout(request.production_notes,request.request_status)
        : autonomousPhotoWaitOrigin(request.production_notes)||nativeSelectedReviewOrigin(request.production_notes)))fail();
  const exact=async(path)=>{const rows=await rest(path);if(!Array.isArray(rows)||rows.length!==1)fail();return rows[0];};
  const eq=encodeURIComponent;
  const rp="production_requests?id=eq."+eq(request.id)+"&select=*&limit=2";
  const ip="idea_candidates?id=eq."+eq(idea.id)+"&select=*&limit=2";
  const cp="content_items?id=eq."+eq(parent.id)+"&select=*&limit=2";
  const [fresh,ci,cc]=await Promise.all([exact(rp),exact(ip),exact(cp)]);
  if(fresh.updated_at!==request.updated_at||fresh.production_job?.job_id!==request.production_job?.job_id||
     fresh.promoted_content_item_id!==null||
     !eligible({request:{...fresh,promoted_content_item_id:cc.id},idea:ci,parent:cc}))fail();
  const [parents,sourceParents,owners,requests,plans,outputs]=await Promise.all([
    rest("content_items?production_request_id=eq."+eq(fresh.id)+"&select=id&limit=2"),
    rest("content_items?extras->Source_Candidate=cs."+eq(JSON.stringify([ci.airtable_record_id]))+"&select=id&limit=2"),
    rest("production_requests?promoted_content_item_id=eq."+eq(cc.id)+"&select=id&limit=2"),
    rest("production_requests?idea_candidate_id=eq."+eq(ci.id)+"&request_status=in.(Draft,Ready,Submitted,Promoted)&select=id&limit=2"),
    rest("production_request_outputs?production_request_id=eq."+eq(fresh.id)+"&enabled=eq.true"+destinationProof),
    readGuardedRecoveryOutputProof(rest,cc.id)
  ]);
  if(parents?.length!==1||parents[0].id!==cc.id||sourceParents?.length!==1||sourceParents[0].id!==cc.id||
      !Array.isArray(owners)||owners.length!==0||requests?.length!==1||requests[0].id!==fresh.id||
      !planAutonomousLibraryFanout({request:fresh,parent:cc,plans,outputs}).ok)fail();
  // For selected-VO, all existing destinations must already be linked to
  // their exact plan. Missing destinations remain for the normal missing-only
  // finalizer; no new output or status is created by this identity repair.
  if(selectedVo && (plans.length!==6 || outputs.length!==plans.filter(p=>p.platform_output_id).length ||
      plans.some(p=>p.platform_output_id&&p.content_item_id!==cc.id)))fail();
  // Every existing output may have at most its exact destination as forward
  // owner; reject a second request's destination, including orphan outputs.
  if(outputs.length){
    const links=await rest("production_request_outputs?platform_output_id=in.("+outputs.map(o=>eq(o.id)).join(",")+")&select=id,platform_output_id&limit=7");
    const expected=plans.filter(p=>p.platform_output_id);
    if(!Array.isArray(links)||links.length!==expected.length||
       expected.some(p=>links.filter(l=>l.id===p.id&&l.platform_output_id===p.platform_output_id).length!==1))fail();
  }
  assertOwned();
  const current=await exact(requestRevisionPath(fresh.id));
  if(current.updated_at!==fresh.updated_at||current.promoted_content_item_id!==null||
      current.production_job?.job_id!==fresh.production_job?.job_id)fail();
  assertOwned();
  const changed=await rest("production_requests?id=eq."+eq(fresh.id)+"&request_status=eq.Submitted"
    +"&promoted_content_item_id=is.null&updated_at=eq."+eq(fresh.updated_at)
    +"&select=id,promoted_content_item_id,request_status",{
      method:"PATCH",headers:{Prefer:"return=representation"},
      body:{promoted_content_item_id:cc.id}
    });
  if(changed?.length!==1||changed[0].id!==fresh.id||changed[0].promoted_content_item_id!==cc.id||changed[0].request_status!=="Submitted")fail();
  const rebound=await exact(rp);
  if(!eligible({request:rebound,idea:ci,parent:cc})||
     rebound.promoted_content_item_id!==cc.id||
     rebound.production_job?.job_id!==fresh.production_job?.job_id)fail();
  return rebound;
}


/** A missing I4 reciprocal is not an authorization to re-submit I3. This
 * preliminary proof only lets the existing guarded selected-photo owner
 * acquire its normal shared admission; typed checks below precede writes. */
export function verifySubmittedSelectedPhotoOrphan(ownership, ideaFields, job) {
  const fail=()=>({safe:false,reason:"selected_photo_orphan_unverified",parentId:null,repairLink:false,repairParentOwner:false});
  const {requestId,requestStatus,requestNotes,ideaStatus,parentRequestIds,ideaRequestIds,ideaContentIds,ideaPromotedContentId,parentIdeaIds,ideaId,parentId}=ownership;
  if(ideaStatus!=="Promoted"||ideaFields?.Studio_Hold_At||ideaFields?.Test_Run_ID||
    ideaFields?.Studio_Production_Mode==="manual"||
    (ideaFields?.Studio_Production_Source&&ideaFields.Studio_Production_Source!=="idea")||
    !Array.isArray(parentRequestIds||[])||ids(parentRequestIds).length!==0||
    (parentRequestIds||[]).length!==0||
    JSON.stringify(ideaRequestIds)!==JSON.stringify([requestId])||
    JSON.stringify(ideaContentIds)!==JSON.stringify([parentId])||ideaPromotedContentId!==parentId||
    JSON.stringify(parentIdeaIds)!==JSON.stringify([ideaId])||
    !selectedPhotoReviewFanout(requestNotes,requestStatus)||
    job?.schema_version!=="studio.production-job.1"||job?.step!=="stamp"||job?.error||!job.job_id||
    job?.detail!=="Waiting for complete committed platform destination handoff"||
    job?.heal?.recovery_class==="review_required"||job?.heal?.selected_photo_escalation)return fail();
  try {
    const delivery=selectedVoDeliveryIdentity(ideaFields);
    const selected=exactSelectedVoIds(ideaFields,ideaFields.Studio_Selected_VO_Receipt?.selected_ids);
    if(!delivery||delivery.production_request_id!==requestId||
      job.selected_photo_identity?.production_request_id!==requestId||
      job.selected_photo_identity?.selection_revision!==delivery.selection_revision||
      JSON.stringify(job.selected_photo_identity?.selected_ids)!==JSON.stringify(selected)||
      !selectedVoMarkerMatches(requestNotes,selected))return fail();
  }catch{return fail();}
  // Test the missing link hypothetically in memory only, never synthesize a
  // persisted owner or origin. The original submission age and all other
  // reciprocal constraints must already pass the strict proof.
  const structural=verifySubmittedPromotionOwnership({...ownership,parentRequestIds:[requestId]});
  return structural.safe?{...structural,reason:"selected_photo_orphan_candidate",repairParentOwner:true}:fail();
}

const fullSelectedVideoDestinations=["Instagram::Reel","Instagram::Story","Facebook::Reel","Facebook::Story","YouTube::Short","TikTok::Video Draft"];
function selectedOrphanTyped({request,idea,parent}) {
  const bag=request?.publish_status||{},config=String(idea?.payload?.Production_Config_Notes||"");
  const links=parent?.extras?.Production_Request;
  return Boolean(request?.updated_at&&parent?.updated_at&&
    (parent.production_request_id===null||parent.production_request_id===request.id)&&
    (request.promoted_content_item_id===null||request.promoted_content_item_id===parent.id)&&
    (links==null||JSON.stringify(links)===JSON.stringify([])||JSON.stringify(links)===JSON.stringify([request.airtable_record_id]))&&
    parent.content_status==="Idea Approved"&&!parent.extras?.Do_Not_Produce&&!bag.Do_Not_Produce&&
    !bag.Approved_At&&!bag.Production_Approved_At&&
    request.production_job?.schema_version==="studio.production-job.1"&&
    request.production_job?.route==="uploaded:photo_sequence"&&!request.production_job?.error&&
    request.production_job?.detail==="Waiting for complete committed platform destination handoff"&&
    bag.Master_Content_Type==="Vertical Short Video"&&bag.Voiceover_Mode==="Yes"&&
    config.startsWith("Approved via I2/I3 video configuration form. Content type=Vertical Short Video; platforms=")&&config.includes("include_voiceover=Yes;")&&
    guardedSelectedPhotoRecoveryEligible({request,idea,parent:{...parent,production_request_id:request.id}}));
}

export function selectedPhotoOrphanPlanEligible({request,parent,plans,outputs}) {
  const key=row=>row.platform+"::"+row.output_type;
  const expected=fullSelectedVideoDestinations;
  const plan=request?.output_plan;
  return Boolean(plan?.schema_version==="item4.output-plan.1"&&plan.production_request_record_id===request.airtable_record_id&&
    Array.isArray(plan.items)&&plan.items.length===expected.length&&new Set(plan.items.map(key)).size===expected.length&&expected.every(k=>plan.items.some(p=>key(p)===k))&&
    Array.isArray(plans)&&plans.length===expected.length&&new Set(plans.map(key)).size===expected.length&&
    plans.every(p=>p.id&&validId(p.airtable_record_id)&&p.production_request_id===request.id&&p.enabled===true&&
      !p.platform_output_id&&!p.content_item_id&&expected.includes(key(p)))&&
    Array.isArray(outputs)&&outputs.length===0&&parent?.id);
}

/** Only under a normal shared production lease, repair the missing reciprocal
 * identity of a confirmed, owner-approved, selected-photo I4 stamp. Never
 * seed an output here, change source/plan/job, schedule or call I3. */
export async function bindSelectedPhotoOrphanOwnership({request,idea,parentId,rest,assertOwned}) {
  const fail=()=>{throw Error("Selected-photo orphan canonical ownership unverified");};
  const exact=async path=>{const rows=await rest(path);if(!Array.isArray(rows)||rows.length!==1)fail();return rows[0];};
  const eq=encodeURIComponent;
  const rp="production_requests?id=eq."+eq(request.id)+"&select=*&limit=2";
  const ip="idea_candidates?id=eq."+eq(idea.id)+"&select=*&limit=2";
  const cp="content_items?airtable_record_id=eq."+eq(parentId)+"&select=*&limit=2";
  const [fresh,ci,parent]=await Promise.all([exact(rp),exact(ip),exact(cp)]);
  if(fresh.updated_at!==request.updated_at||fresh.production_job?.job_id!==request.production_job?.job_id||
    !selectedOrphanTyped({request:fresh,idea:ci,parent}))fail();
  const [parents,sourceParents,backlinks,siblings,plans,outputs,linkedPlans]=await Promise.all([
    rest("content_items?production_request_id=eq."+eq(fresh.id)+"&select=id&limit=2"),
    rest("content_items?extras->Source_Candidate=cs."+eq(JSON.stringify([ci.airtable_record_id]))+"&select=id&limit=2"),
    rest("production_requests?promoted_content_item_id=eq."+eq(parent.id)+"&select=id&limit=2"),
    rest("production_requests?idea_candidate_id=eq."+eq(ci.id)+"&request_status=in.(Draft,Ready,Submitted,Promoted)&select=id&limit=2"),
    rest("production_request_outputs?production_request_id=eq."+eq(fresh.id)+destinationProof),
    rest("platform_outputs?content_item_id=eq."+eq(parent.id)+"&select=id&limit=7"),
    rest("production_request_outputs?content_item_id=eq."+eq(parent.id)+"&select=id&limit=7")
  ]);
  if(!Array.isArray(parents)||parents.length!==(parent.production_request_id?1:0)||parents.some(r=>r.id!==parent.id)||
    sourceParents?.length!==1||sourceParents[0].id!==parent.id||
    !Array.isArray(backlinks)||backlinks.length!==(fresh.promoted_content_item_id?1:0)||backlinks.some(r=>r.id!==fresh.id)||
    siblings?.length!==1||siblings[0].id!==fresh.id||
    !Array.isArray(linkedPlans)||linkedPlans.length||
    !selectedPhotoOrphanPlanEligible({request:fresh,parent,plans,outputs}))fail();
  assertOwned();
  const checked=await exact(requestRevisionPath(fresh.id));
  if(checked.updated_at!==fresh.updated_at||checked.request_status!=="Submitted"||
    checked.production_job?.job_id!==fresh.production_job?.job_id)fail();
  assertOwned();
  if(!parent.production_request_id){
    const updated=await rest("content_items?id=eq."+eq(parent.id)+"&production_request_id=is.null&updated_at=eq."+eq(parent.updated_at)+"&select=id,production_request_id",{
      method:"PATCH",headers:{Prefer:"return=representation"},body:{production_request_id:fresh.id,updated_at:new Date().toISOString()}
    });
    if(updated?.length!==1||updated[0].id!==parent.id||updated[0].production_request_id!==fresh.id)fail();
  }
  const rebound=await exact(cp);
  if(!guardedSelectedPhotoRecoveryEligible({request:fresh,idea:ci,parent:rebound}))fail();
  assertOwned();
  if(!fresh.promoted_content_item_id){
    const updated=await rest("production_requests?id=eq."+eq(fresh.id)+"&request_status=eq.Submitted&promoted_content_item_id=is.null&updated_at=eq."+eq(fresh.updated_at)+"&select=id,promoted_content_item_id,request_status",{
      method:"PATCH",headers:{Prefer:"return=representation"},body:{promoted_content_item_id:parent.id}
    });
    if(updated?.length!==1||updated[0].id!==fresh.id||updated[0].promoted_content_item_id!==parent.id||updated[0].request_status!=="Submitted")fail();
  }
  const bound=await exact(rp);
  if(bound.promoted_content_item_id!==parent.id||bound.production_job?.job_id!==fresh.production_job?.job_id||
    !guardedSelectedPhotoRecoveryEligible({request:bound,idea:ci,parent:rebound}))fail();
  return {request:bound,parent:rebound};
}

// #5787: a verified late promotion can have all destinations already linked,
// hence zero newly routed outputs. The old post-routing kick was conditional
// on a positive new-route count. This fallback uses the existing durable
// handoff receipt and the original versioned producer identity only.
export function recoveredSelectedPhotoProducerWakeIdentity(record,job,now=Date.now()) {
  const f=record?.fields||{},notes=f.Production_Notes,receipt=f.Studio_Production_Handoff_Receipt,
    identity=job?.selected_photo_identity,entered=Date.parse(receipt?.entered_production_at||""),
    recovered=Date.parse(f.Studio_Approval_Recovery_Last_Attempt_At||""),progress=Date.parse(job?.updated_at||"");
  const one=(xs,id)=>Array.isArray(xs)&&xs.length===1&&xs[0]===id;
  if(!validId(record?.id)||f.Request_Status!=="Promoted"||f.Active!==true||f.Test_Run_ID||
    f.Studio_Approval_Recovery_Error||!selectedPhotoReviewFanout(notes,"Submitted")||
    /\[factory-(?:revision-open|producer-revision)/.test(String(notes))||
    f.Studio_Master_Asset_Status!=="Ready"||f.Studio_Output_Plan_Status!=="Ready"||f.Studio_Variant_Status!=="Ready"||
    job?.schema_version!=="studio.production-job.1"||job.step!=="stamp"||job.route!=="uploaded:photo_sequence"||job.error||
    job.detail!=="Waiting for complete committed platform destination handoff"||!/^spj-[0-9a-f]{12}$/.test(job.job_id||"")||
    job.heal?.recovery_class==="review_required"||job.heal?.selected_photo_escalation||
    !identity||identity.production_request_id!==record.id||
    receipt?.schema!=="studio.idea-production-entry.1"||receipt.source!=="canonical_promoted_complete_fanout"||
    receipt.request_id!==record.id||receipt.selection_revision!==identity.selection_revision||receipt.output_count!==6||
    !validId(receipt.idea_id)||!validId(receipt.content_item_id)||!validId(receipt.profile_id)||
    !one(f.Idea_Candidate,receipt.idea_id)||!one(f.Promoted_Content_Item,receipt.content_item_id)||
    (Array.isArray(f.Content_Profile)&&f.Content_Profile.length&&!one(f.Content_Profile,receipt.profile_id))||
    !Number.isFinite(entered)||!Number.isFinite(recovered)||!Number.isFinite(progress)||
    entered<=progress||recovered<entered||recovered>now||recovered-entered>60000||
    !Array.isArray(identity.selected_ids)||identity.selected_ids.length<2||identity.selected_ids.length>12||
    new Set(identity.selected_ids).size!==identity.selected_ids.length||identity.selected_ids.some(id=>!validId(id))||
    !selectedVoMarkerMatches(notes,identity.selected_ids)||
    !String(notes).split(/\r?\n/).some(line=>line.trim()==="[selected-vo-revision.1] "+identity.selection_revision))return null;
  return {request_id:record.id,job_id:job.job_id,selection_revision:identity.selection_revision,
    content_item_id:receipt.content_item_id,entered_at:receipt.entered_production_at};
}
export async function reserveRecoveredSelectedPhotoProducerWake(bucket,record,job,now=Date.now()) {
  const proof=recoveredSelectedPhotoProducerWakeIdentity(record,job,now);
  if(!proof||!bucket?.get||!bucket?.put)return false;
  const key="studio/recovery/selected-photo-producer-wake-v1/"+proof.request_id+"/"+proof.job_id+"/"+proof.selection_revision+".json";
  // No repeated explicit resume after an uncertain delivery. Ordinary
  // idempotent watchdog admission continues under the existing runner governor.
  if(await bucket.get(key))return false;
  return Boolean(await bucket.put(key,JSON.stringify({...proof,claimed_at:new Date(now).toISOString()}),
     {onlyIf:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"}}));
}
