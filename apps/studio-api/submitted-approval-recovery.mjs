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
export function orderSubmittedRecoveryRequests(records, field) {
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
    return (timestamp(b, "Submitted_At") || 0) - (timestamp(a, "Submitted_At") || 0);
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
  nowMs = Date.now(), minAgeMs = SUBMITTED_RECOVERY_GRACE_MS,
}) {
  const fail = reason => ({ safe: false, reason, parentId: null, repairLink: false, repairParentOwner: false });
  if (!validId(requestId) || requestStatus !== "Submitted") return fail("not_submitted");
  if (!/(?:^|\r?\n)origin=autonomous(?:\r?\n|$)/i.test(String(requestNotes || "")))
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
