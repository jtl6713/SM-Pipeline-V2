import { handoffTimestamp as timestamp, handoffIso as iso, exactHandoffElapsedMs } from "./authoritative-handoff-timestamp.mjs";
import { directHandoffClock, isDirectHandoffSource, validDirectHandoffClock } from "./direct-production-handoff-sla.mjs";
// #5787: SLA evidence is observational, never authorization to promote.
// Versioned selected-VO acceptance is the first supported canonical arming event.
export const IDEA_HANDOFF_TARGET_MS = 30 * 60_000;
export const IDEA_HANDOFF_FAST_TARGET_MS = 60_000;
const rec = /^rec[A-Za-z0-9]{14}$/;
const rev = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const sole = value => Array.isArray(value) && value.length===1 ? value[0] : null;
const exact = (a,b) => Array.isArray(a) && Array.isArray(b) && a.length===b.length && a.every((id,i)=>id===b[i]);
// Automatic selection already authorizes Production; its later narration
// acceptance is an internal stage, not a new human approval. Retain the
// existing admission/wake clock and independently measure the earlier,
// exact committed library arming. Never infer it from Generated/Ready,
// a timestamp on a different subset, or a historical row update.
function automaticLibraryArming(idea,receipt,profile,accepted) {
  const f=idea.fields,source=f.Studio_Automatic_Selected_VO_Source,a=f.Studio_Idea_Arming_Receipt;
  const assigned=f.Studio_Candidate_Auto_Assigned_Ids;
  if(source==null&&(!Array.isArray(assigned)||!assigned.length))return null;
  const unknown={status:"unverified"};
  if(source?.schema!=="studio.automatic-selected-vo-source.1"||
      source.intent_id!==receipt.selection_revision||
      !exact(source.collected_ids,receipt.selected_ids)||!exact(source.selected_ids,receipt.selected_ids)||
      !Array.isArray(source.excluded_ids)||source.excluded_ids.length||
      source.selection_policy!=="eligible-distinct-originals-quality-first-stable-order"||
      !Number.isInteger(source.required)||source.required<2||source.required>receipt.selected_ids.length||
      !exact(assigned,receipt.selected_ids)||!exact(f.Verified_Library_Asset_IDs,receipt.selected_ids)||
      a?.schema!=="studio.idea-arming.1"||a.source!=="library_selection_ready"||
      a.idea_id!==idea.id||a.profile_id!==profile||a.request_id!==null||
      !rev.test(a.selection_revision||"")||!exact(a.selected_ids,receipt.selected_ids))return unknown;
  const armed=timestamp(a.armed_at);
  const qualified=timestamp(source.source_revision);
  if(!Number.isFinite(armed)||!Number.isFinite(qualified)||armed>qualified||qualified>accepted)return unknown;
  return {status:"verified",source:"library_selection_ready",selection_revision:a.selection_revision,
    armed_at:iso(armed)};
}

export function selectedVoHandoffClock(idea) {
  const f=idea?.fields||{}, r=f.Studio_Selected_VO_Receipt, profile=sole(f.Content_Profile);
  if (!rec.test(idea?.id||"") || !rec.test(profile||"") ||
      !["Approved","Promoted"].includes(f.Candidate_Status) ||
      f.Studio_Production_Mode!=="automatic" || f.Studio_Production_Source!=="idea" ||
      f.Studio_Hold_At || f.Test_Run_ID || f.Studio_Selected_VO_Pending ||
      !["","Not Needed"].includes(String(f.Studio_Photo_Wait_Status||"")) ||
      r?.schema!=="studio.selected-vo.1" || !rev.test(r.selection_revision||"") ||
      !rec.test(r.request_id||"") || !rec.test(r.actor_id||"") ||
      !Array.isArray(r.selected_ids) || r.selected_ids.length<2 || r.selected_ids.length>10 ||
      new Set(r.selected_ids).size!==r.selected_ids.length || !r.selected_ids.every(id=>rec.test(id)) ||
      !exact(r.selected_ids,f.Studio_Matched_Media_Assets)) return null;
  const approval=timestamp(f.Approved_At), armed=timestamp(r.accepted_at);
  if (!Number.isFinite(approval) || !Number.isFinite(armed)) return null;
  const eligible=Math.max(approval,armed);
  const automaticArming=automaticLibraryArming(idea,r,profile,armed);
  return {schema:"studio.idea-handoff-clock.1",source:"selected_vo_acceptance",idea_id:idea.id,profile_id:profile,
    request_id:r.request_id,selection_revision:r.selection_revision,approved_at:iso(approval),armed_at:iso(armed),
    eligible_at:iso(eligible),deadline_at:iso(eligible+IDEA_HANDOFF_TARGET_MS),
    ...(automaticArming?{automatic_library_arming:automaticArming}:{})};
}

// Discovery-only receipt: selected narration is already accepted and the
// native photo admission selector (which excludes a pending/accepted VO)
// no longer sees it. Reuse the current canonical Idea projection to recover
// the existing queue key even when its R2 hint/page is no longer visible.
// This is not a request authority; verifyReadyProductionDelivery still
// requires the exact canonical reciprocal request, timeline and manifest.
export function selectedVoReceiptDiscoveryClock(idea) {
  const f=idea?.fields||{};
  if(f.Candidate_Status!=="Approved"||f.Promoted_Content_Record_ID||
      f["Content Items"]?.length)return null;
  return selectedVoHandoffClock(idea);
}

// Each route stamps only at the canonical validation/acceptance write. These
// are evidence, not a new permission to produce. No receipt is inferred from
// a Ready badge, queue transition, or an old record's updated_at.
const ARM_ROUTES=new Set(["photo_wait_ready","native_selected_ready","library_selection_ready","storyboard_acceptance","automatic_ez_acceptance"]);
// The batch release is a separate, authoritative owner authorization and
// revalidation transaction. It is not a new ordinary arming receipt.
const RESTORED_SOURCE="temporary_manual_release";
export function restoredIdeaReleaseClock(idea){
  const f=idea?.fields||{},r=f.Studio_Temporary_Manual_Release_5787,profile=sole(f.Content_Profile);
  if(r?.schema!=="studio.temporary-manual-release.1"||
      r.authorization!=="owner_confirmed_temporary_batch_20261231"||r.owner_record_id!=="recaKAksAFrEv21RO"||
      !rev.test(r.audit_id||"")||!rec.test(idea?.id||"")||!rec.test(profile||"")||!rec.test(r.request_id||"")||
      r.idea_id!==idea.id||r.profile_id!==profile||!idsValid(r.selected_ids)||
      !exact(r.selected_ids,f.Studio_Matched_Media_Assets)||
      f.Studio_Production_Mode!=="automatic"||f.Studio_Production_Source!=="idea"||
      !["Approved","Promoted"].includes(f.Candidate_Status)||f.Studio_Hold_At||f.Test_Run_ID||
      f.Studio_Selected_VO_Receipt||f.Studio_Selected_VO_Pending||
      !["Not Needed",""].includes(String(f.Studio_Photo_Wait_Status||"")))return null;
  const released=timestamp(r.released_at);
  if(!Number.isFinite(released))return null;
  // I3 later edits Approved_At. The exact committed release—not that mutable
  // field—is the clock. This measures verified restoration to Production; the
  // earlier moment the held/manual Idea was first armed remains unknown.
  return {schema:"studio.idea-handoff-clock.1",source:RESTORED_SOURCE,idea_id:idea.id,profile_id:profile,
    request_id:r.request_id,selection_revision:r.audit_id,selected_ids:[...r.selected_ids],
    approved_at:iso(released),armed_at:iso(released),eligible_at:iso(released),deadline_at:iso(released+IDEA_HANDOFF_TARGET_MS)};
}
export function restoredIdeaReceiptDiscoveryClock(idea){
  const f=idea?.fields||{};
  return f.Candidate_Status==="Approved"&&!f.Promoted_Content_Record_ID&&!f["Content Items"]?.length
    ?restoredIdeaReleaseClock(idea):null;
}
const unbound=source=>["native_selected_ready","library_selection_ready"].includes(source);
const idsValid=ids=>Array.isArray(ids)&&ids.length>0&&ids.length<=50&&new Set(ids).size===ids.length&&ids.every(id=>rec.test(id));
const scopeMatches=(f,source)=>f.Studio_Production_Mode==="automatic" &&
  (source==="storyboard_acceptance" ? f.Studio_Production_Source==="script_a_short" :
   f.Studio_Production_Source==="idea");
export function canonicalArmingReceipt(idea,{source,requestId=null,ids,now=new Date().toISOString(),revision=null}={}) {
  const f=idea?.fields||{},profile=sole(f.Content_Profile);
  if(!ARM_ROUTES.has(source)||!scopeMatches(f,source)||!rec.test(idea?.id||"")||!rec.test(profile||"")||
      f.Studio_Hold_At||f.Test_Run_ID||!["Generated","Sent for Review","Approved"].includes(f.Candidate_Status)||
      !idsValid(ids)|| (requestId!==null&&!rec.test(requestId)) ||
      (!unbound(source)&&!requestId)||!Number.isFinite(timestamp(now)))return null;
  const prior=f.Studio_Idea_Arming_Receipt;
  if(prior?.schema==="studio.idea-arming.1"&&prior.source===source&&prior.idea_id===idea.id&&prior.profile_id===profile&&
      prior.request_id===requestId&&exact(prior.selected_ids,ids)&&rev.test(prior.selection_revision||"")&&Number.isFinite(timestamp(prior.armed_at)))return prior;
  // An already Ready unchanged historical selection is not a new arming event.
  if(source==="photo_wait_ready"&&f.Studio_Photo_Wait_Status==="Ready"&&exact(f.Studio_Matched_Media_Assets,ids))return null;
  if(unbound(source)&&f.Asset_Readiness==="Library candidates"&&exact(f.Verified_Library_Asset_IDs,ids))return null;
  const r=revision||globalThis.crypto?.randomUUID?.();
  if(!rev.test(r||""))return null;
  return {schema:"studio.idea-arming.1",source,idea_id:idea.id,profile_id:profile,request_id:requestId,
    selection_revision:r,selected_ids:[...ids],armed_at:iso(timestamp(now))};
}
export function ideaHandoffClock(idea,request=null){
  if(request){const direct=directHandoffClock(idea,request);if(direct)return direct;}
  const selected=selectedVoHandoffClock(idea);
  if(selected)return selected;
  const restored=restoredIdeaReleaseClock(idea);
  if(restored)return restored;
  const f=idea?.fields||{},r=f.Studio_Idea_Arming_Receipt,profile=sole(f.Content_Profile);
  // The ordinary automatic photo listener commits a request-bound Ready
  // receipt while the Idea is still Generated. No human approval is part of
  // that route; do not manufacture an Approved_At or delay the clock.
  const autonomousPhoto=r?.source==="photo_wait_ready"&&
    !f.Studio_Selected_VO_Receipt&&!f.Studio_Selected_VO_Pending;
  if(!r||r.schema!=="studio.idea-arming.1"||!ARM_ROUTES.has(r.source)||!scopeMatches(f,r.source)||
      !(autonomousPhoto?["Generated","Approved","Promoted"]:["Approved","Promoted"]).includes(f.Candidate_Status)||f.Studio_Hold_At||f.Test_Run_ID||
      r.idea_id!==idea.id||r.profile_id!==profile||!rec.test(profile||"")||!rec.test(idea.id||"")||
      !rev.test(r.selection_revision||"")||!idsValid(r.selected_ids)||
      (r.request_id!==null&&!rec.test(r.request_id||""))||(!unbound(r.source)&&!r.request_id))return null;
  if(r.source==="photo_wait_ready"&&(!exact(r.selected_ids,f.Studio_Matched_Media_Assets)||
      !(f.Studio_Photo_Wait_Status==="Ready"||f.Candidate_Status==="Promoted")))return null;
  if(unbound(r.source)&&(!exact(r.selected_ids,f.Studio_Matched_Media_Assets)||
      !exact(r.selected_ids,f.Verified_Library_Asset_IDs)))return null;
  const approval=timestamp(f.Approved_At),armed=timestamp(r.armed_at);
  if(!Number.isFinite(armed)||(!autonomousPhoto&&!Number.isFinite(approval)))return null;
  const eligible=autonomousPhoto?armed:Math.max(approval,armed);
  return {schema:"studio.idea-handoff-clock.1",source:r.source,idea_id:idea.id,profile_id:profile,
    request_id:r.request_id,selection_revision:r.selection_revision,selected_ids:r.selected_ids,
    approved_at:Number.isFinite(approval)?iso(approval):null,...(autonomousPhoto?{approval_required:false}:{}),
    armed_at:iso(armed),eligible_at:iso(eligible),deadline_at:iso(eligible+IDEA_HANDOFF_TARGET_MS)};
}
// Rediscover only exact currently armed automatic photo receipts from the
// already-loaded canonical projection. Ranking is not promotion authority.
export function automaticPhotoReceiptDiscoveryClock(idea){
  const f=idea?.fields||{};
  if(!["Generated","Approved"].includes(f.Candidate_Status)||f.Promoted_Content_Record_ID||
      f["Content Items"]?.length||f.Studio_Photo_Wait_Status!=="Ready")return null;
  const clock=ideaHandoffClock(idea);
  return clock?.source==="photo_wait_ready"&&clock.approval_required===false?clock:null;
}
// Manifest equality is required for non-selected-VO arming before stamping a
// Production entry. A new request may only bind the unbound native receipt.
// Telemetry-only projection for hollow compatibility bags. The typed
// reciprocal parent/fanout read supplies the profile, not a guessed Idea
// value. Existing non-empty or malformed projections are never overwritten.
export function projectHandoffRequestProfile(request,idea,contentId,committed){
  const fields=request?.fields||{},owner=committed?.handoff_owner;
  if(fields.Content_Profile!=null&&(!Array.isArray(fields.Content_Profile)||fields.Content_Profile.length!==0))return request;
  const profile=sole(idea?.fields?.Content_Profile);
  if(committed?.ok!==true||committed.exact_owner!==true||
     !Number.isInteger(committed.enabled)||committed.enabled<1||committed.enabled!==committed.linked||committed.enabled!==committed.committed||
     !rec.test(request?.id||"")||!rec.test(contentId||"")||!rec.test(idea?.id||"")||!rec.test(profile||"")||
     fields.Test_Run_ID||idea?.fields?.Test_Run_ID||idea?.fields?.Studio_Hold_At||
     sole(fields.Idea_Candidate)!==idea.id||owner?.idea_id!==idea.id||owner?.request_id!==request.id||
     owner?.content_id!==contentId||owner?.profile_id!==profile)return request;
  return {...request,fields:{...fields,Content_Profile:[profile]}};
}

export function genericHandoffRequestMatches(clock,request,manifestIds){
  return validHandoffClock(clock)&&(ARM_ROUTES.has(clock.source)||clock.source===RESTORED_SOURCE)&&
    (!clock.request_id||clock.request_id===request?.id)&&rec.test(request?.id||"")&&
    sole(request?.fields?.Idea_Candidate)===clock.idea_id&&sole(request?.fields?.Content_Profile)===clock.profile_id&&
    exact(clock.selected_ids,manifestIds);
}

export function validHandoffClock(clock, job) {
  if(isDirectHandoffSource(clock?.source))return validDirectHandoffClock(clock,job);
  const vo=clock?.source==="selected_vo_acceptance";
  if (clock?.schema!=="studio.idea-handoff-clock.1" || (!vo&&!ARM_ROUTES.has(clock.source)&&clock.source!==RESTORED_SOURCE) ||
      !rec.test(clock.idea_id||"") || !rec.test(clock.profile_id||"") || !rev.test(clock.selection_revision||"") ||
      (clock.request_id!==null&&!rec.test(clock.request_id||"")) ||
      (vo&&!clock.request_id)||(!vo&&(!idsValid(clock.selected_ids)||(!unbound(clock.source)&&!clock.request_id))) ||
      (job && (clock.idea_id!==job.idea_id || clock.profile_id!==job.profile_id ||
        (vo ? clock.request_id!==job.production_request_id || clock.selection_revision!==job.selected_photo_revision :
          Boolean(job.selected_photo_revision||job.production_request_id&&clock.request_id&&job.production_request_id!==clock.request_id))))) return false;
  if(clock.source===RESTORED_SOURCE&&(clock.approved_at!==clock.armed_at||clock.armed_at!==clock.eligible_at||clock.approval_required!==undefined))return false;
  const a=clock.automatic_library_arming;
  if(a!==undefined&&(!vo||!a||
      !(a.status==="unverified"&&Object.keys(a).length===1||
        a.status==="verified"&&a.source==="library_selection_ready"&&rev.test(a.selection_revision||"")&&
        Number.isFinite(timestamp(a.armed_at))&&timestamp(a.armed_at)<=timestamp(clock.armed_at))))return false;
  // Only the ordinary automatic photo route may omit approval. Old clocks
  // keep their original semantics; other routes cannot opt out of approval.
  const photoAuto=clock.approval_required===false;
  if(photoAuto&&(clock.source!=="photo_wait_ready"||
      (clock.approved_at!==null&&!Number.isFinite(timestamp(clock.approved_at)))))return false;
  const eligible=photoAuto?timestamp(clock.armed_at):Math.max(timestamp(clock.approved_at),timestamp(clock.armed_at));
  return Number.isFinite(eligible) && timestamp(clock.eligible_at)===eligible &&
    timestamp(clock.deadline_at)===eligible+IDEA_HANDOFF_TARGET_MS;
}
// Called only by the owner-fenced finalizer after independently verified complete fanout.
// Existing Promoted records without evidence remain unknown, never backdated.
export function buildHandoffEntry(clock, request, contentId, committed, now=new Date().toISOString()) {
  const f=request?.fields||{};
  if (!validHandoffClock(clock) || !rec.test(request?.id||"") || (clock.request_id&&request.id!==clock.request_id) ||
      sole(f.Idea_Candidate)!==clock.idea_id || sole(f.Content_Profile)!==clock.profile_id ||
      f.Request_Status!=="Submitted" || f.Test_Run_ID || f.Studio_Production_Handoff_Receipt ||
      !rec.test(contentId||"") || committed?.ok!==true || committed.exact_owner!==true ||
      !Number.isInteger(committed.enabled) || committed.enabled<1 ||
      committed.committed!==committed.enabled || committed.linked!==committed.enabled ||
      !Number.isFinite(timestamp(now)) || timestamp(now)<timestamp(clock.eligible_at)) return null;
  return {schema:"studio.idea-production-entry.1",idea_id:clock.idea_id,profile_id:clock.profile_id,
    request_id:request.id,selection_revision:clock.selection_revision,content_item_id:contentId,
    entered_production_at:iso(timestamp(now)),source:"canonical_promoted_complete_fanout",output_count:committed.enabled};
}
export function measureHandoffSla(clock, entry, nowMs=Date.now(), promoted=false) {
  if (!validHandoffClock(clock) || !Number.isFinite(nowMs) || timestamp(clock.eligible_at)>nowMs)
    return {status:"unknown",reason:"authoritative_approval_arming_evidence_unavailable"};
  const actualArming=clock.automatic_library_arming;
  const armedStart=clock.source===RESTORED_SOURCE||actualArming?.status==="unverified"?NaN:
    timestamp(actualArming?.armed_at??clock.armed_at);
  const result={...clock,target_minutes:30,fast_target_ms:IDEA_HANDOFF_FAST_TARGET_MS,
    ...(clock.source===RESTORED_SOURCE?{restored_eligible_at:clock.eligible_at,original_arming_status:"unknown"}:{}),
    fully_armed_at:Number.isFinite(armedStart)?iso(armedStart):null,
    armed_deadline_at:Number.isFinite(armedStart)?iso(armedStart+IDEA_HANDOFF_TARGET_MS):null};
  if (entry) {
    const t=timestamp(entry.entered_production_at);
    if (entry.schema==="studio.idea-production-entry.1" && entry.source==="canonical_promoted_complete_fanout" &&
        entry.idea_id===clock.idea_id && entry.profile_id===clock.profile_id && rec.test(entry.request_id||"") && (!clock.request_id||entry.request_id===clock.request_id) &&
        entry.selection_revision===clock.selection_revision && rec.test(entry.content_item_id||"") &&
        Number.isInteger(entry.output_count) && entry.output_count>0 &&
        t>=timestamp(clock.eligible_at) && t<=nowMs) {
      const elapsed=exactHandoffElapsedMs(t,timestamp(clock.eligible_at));
      const armedElapsed=Number.isFinite(armedStart)?exactHandoffElapsedMs(t,armedStart):null;
      return {...result,status:elapsed<=IDEA_HANDOFF_TARGET_MS?"within_target":"late",elapsed_ms:elapsed,
        fast_target_status:elapsed<IDEA_HANDOFF_FAST_TARGET_MS?"within_target":"late",
        armed_to_production_ms:armedElapsed,
        armed_fast_target_status:armedElapsed===null?"unknown":armedElapsed<IDEA_HANDOFF_FAST_TARGET_MS?"within_target":"late",
        armed_30_minute_status:armedElapsed===null?"unknown":armedElapsed<=IDEA_HANDOFF_TARGET_MS?"within_target":"late",
        entered_production_at:entry.entered_production_at,content_item_id:entry.content_item_id};
    }
    return {...result,status:"unknown",reason:"production_entry_receipt_mismatch"};
  }
  return {...result,status:promoted?"unknown":nowMs>=timestamp(clock.deadline_at)?"deadline_passed_entry_unverified":"awaiting_entry_verification",
    fast_target_status:promoted?"unknown":nowMs>=timestamp(clock.eligible_at)+IDEA_HANDOFF_FAST_TARGET_MS?"deadline_passed_entry_unverified":"awaiting_entry_verification",
    armed_fast_target_status:promoted||!Number.isFinite(armedStart)?"unknown":nowMs>=armedStart+IDEA_HANDOFF_FAST_TARGET_MS?"deadline_passed_entry_unverified":"awaiting_entry_verification",
    armed_30_minute_status:promoted||!Number.isFinite(armedStart)?"unknown":nowMs>=armedStart+IDEA_HANDOFF_TARGET_MS?"deadline_passed_entry_unverified":"awaiting_entry_verification",
    ...(promoted?{reason:"historical_or_missing_production_entry_receipt"}:{})};
}
export function jobHandoffSla(job, nowMs=Date.now()) {
  const clock=job?.handoff_clock;
  const entry=job?.handoff_entry;
  const scoped=validHandoffClock(clock,job)&&(!entry||entry.request_id===job.production_request_id)?clock:null;
  return measureHandoffSla(scoped,entry,nowMs,
    ["awaiting_review","completed"].includes(job?.status));
}


// #5787: seal the exact family only on the already-loaded canonical complete
// plan/Factory readback, in the current queue claim's existing CAS. This is a
// boundary observation (including prior verified approvals), not a publish
// receipt, a new approval, or permission to abandon an incomplete family.
// A legacy request can omit its profile projection. Do not repair the
// request or infer identity from a title/label. Require the existing exact
// Idea, durable queue owner and every canonical linked output's same parent.
export function factoryBoundaryProfile(request,outputs,ownerScope=null){
  const f=request?.fields||{},idea=sole(f.Idea_Candidate),profile=sole(f.Content_Profile);
  if(!ownerScope)return rec.test(profile||"")?{profile}:null;
  const expected=sole(ownerScope.idea?.fields?.Content_Profile);
  if(ownerScope.idea?.id!==idea||!rec.test(expected||"")||ownerScope.profileId!==expected)return null;
  if(profile)return profile===expected?{profile}:null;
  if(f.Content_Profile!=null&&(!Array.isArray(f.Content_Profile)||f.Content_Profile.length!==0))return null;
  const parent=sole(f.Promoted_Content_Item);
  if(!rec.test(parent||"")||!Array.isArray(outputs)||!outputs.length||
     !outputs.every(o=>sole(o?.fields?.Content_Profile)===expected&&sole(o?.fields?.Content_Item)===parent&&!o?.fields?.Test_Run_ID))return null;
  return {profile:expected,evidence:"exact_idea_queue_owner_linked_family"};
}
export function buildFactoryBoundaryReceipt(request,coverage,outputs,now=new Date().toISOString(),ownerScope=null){
  const f=request?.fields||{},idea=sole(f.Idea_Candidate),scope=factoryBoundaryProfile(request,outputs,ownerScope),profile=scope?.profile;
  const ids=Array.isArray(outputs)?outputs.map(x=>x?.id):[];
  if(f.Request_Status!=="Promoted"||f.Test_Run_ID||!rec.test(request?.id||"")||!rec.test(idea||"")||
     !rec.test(profile||"")||!Number.isFinite(timestamp(now))||
     coverage?.complete!==true||coverage.plan_check_reason!=="all_planned_outputs_factory_ready"||
     !Array.isArray(coverage.missing_output_routes)||coverage.missing_output_routes.length||
     !Array.isArray(coverage.pending_output_routes)||coverage.pending_output_routes.length||
     !idsValid(ids)||ids.length>20||ids.length!==coverage.output_count||ids.length!==coverage.expected_output_count)return null;
  return {schema:"studio.factory-boundary.1",source:"complete_saved_plan_readback",
    idea_id:idea,profile_id:profile,request_id:request.id,output_ids:[...ids].sort(),
    verified_at:iso(timestamp(now)),...(scope?.evidence?{profile_evidence:scope.evidence}:{})};
}
export function readyJobAccountability(job,nowMs=Date.now()){
  const proof=job?.factory_boundary_receipt;
  const verified=job?.status==="completed"&&job.stage==="awaiting_final_approval"&&
    job.completed_reason==="awaiting_final_approval"&&job.plan_check_reason==="all_planned_outputs_factory_ready"&&
    proof?.schema==="studio.factory-boundary.1"&&proof.source==="complete_saved_plan_readback"&&
    rec.test(job.idea_id||"")&&rec.test(job.profile_id||"")&&rec.test(job.production_request_id||"")&&
    proof.idea_id===job.idea_id&&proof.profile_id===job.profile_id&&proof.request_id===job.production_request_id&&
    idsValid(proof.output_ids)&&proof.output_ids.length<=20&&proof.output_ids.length===job.expected_output_count&&
    proof.output_ids.length===job.output_count&&Array.isArray(job.missing_output_routes)&&!job.missing_output_routes.length&&
    Array.isArray(job.pending_output_routes)&&!job.pending_output_routes.length&&
    Number.isFinite(timestamp(proof.verified_at))&&timestamp(proof.verified_at)<=nowMs;
  if(verified)return {status:"verified_factory_boundary",source:proof.source,verified_at:proof.verified_at,output_ids:proof.output_ids};
  if(job?.status==="completed")return {status:"completion_evidence_unavailable",
    ...(job.completed_reason==="production_complete_downstream_unverified"?{reason:"production_artifacts_complete_prior_publication_not_independently_verified"}:{})};
  if(job?.status==="blocked"&&job.stage==="manual_production"&&job.completed_reason==="manual_production")
    return {status:"explicit_manual_route"};
  if(job?.status==="blocked")return {status:"unresolved_blocked",reason:job.completed_reason||job.stage||"unknown"};
  if(["queued","running","retry_wait","awaiting_review"].includes(job?.status))
    return {status:"open_queue_case",stage:job.stage||null};
  return {status:"unverified"};
}
const fastCounts=()=>({within_target:0,late:0,awaiting_entry_verification:0,deadline_passed_entry_unverified:0,unknown:0});
function addFastEvidence(summary,evidence){
  for(const [key,field] of [["fast_target","fast_target_status"],["armed_fast_target","armed_fast_target_status"],["armed_30_minute_target","armed_30_minute_status"]]){
    const counts=summary[key],status=evidence?.[field];
    counts[Object.hasOwn(counts,status)?status:"unknown"]++;
  }
}
export function summarizeExactHandoffs(jobs){
  const unique=new Map((jobs||[]).map(job=>[job.idea_id,job]));
  const summary={scope:"requested_exact_idea_ids_only",requested:unique.size,found:0,not_found:0,unreadable:0,
    within_target:0,late:0,awaiting_entry_verification:0,deadline_passed_entry_unverified:0,unknown:0,
    verified_factory_boundaries:0,unresolved_blocked:0,completion_evidence_unavailable:0,
    fast_target:fastCounts(),armed_fast_target:fastCounts(),armed_30_minute_target:fastCounts()};
  for(const job of unique.values()){
    if(job.read_error){summary.unreadable++;continue;}
    if(!job.found){summary.not_found++;continue;}
    summary.found++;
    addFastEvidence(summary,job.handoff_sla);
    const status=job.handoff_sla?.status;
    if(["within_target","late","awaiting_entry_verification","deadline_passed_entry_unverified"].includes(status))summary[status]++;
    else summary.unknown++;
    const accountable=job.accountability?.status;
    if(accountable==="verified_factory_boundary")summary.verified_factory_boundaries++;
    if(accountable==="unresolved_blocked")summary.unresolved_blocked++;
    if(accountable==="completion_evidence_unavailable")summary.completion_evidence_unavailable++;
  }
  summary.measured_completed=summary.within_target+summary.late;
  summary.target_met_ratio=summary.measured_completed?summary.within_target/summary.measured_completed:null;
  return summary;
}

// A bounded selection-time observation, not a corpus-wide SLA census or
// proof that a queued Idea remains armed at claim time. No media IDs or
// new database queries. Unknown evidence is never counted as a breach.
export function summarizeSelectedHandoffTurn(jobs, nowMs=Date.now()){
  const summary={scope:"selected_queue_snapshots_only",observed_at:iso(nowMs),
    selected:0,within_target:0,late:0,awaiting_entry_verification:0,deadline_passed_entry_unverified:0,unknown:0,
    fast_target:fastCounts(),armed_fast_target:fastCounts(),armed_30_minute_target:fastCounts(),jobs:[]};
  for(const job of new Map((jobs||[]).filter(job=>rec.test(job?.idea_id||"")).map(job=>[job.idea_id,job])).values()){
    const evidence=jobHandoffSla(job,nowMs);
    const status=["within_target","late","awaiting_entry_verification","deadline_passed_entry_unverified"].includes(evidence.status)?evidence.status:"unknown";
    summary.selected++;
    summary[status]++;
    addFastEvidence(summary,evidence);
    summary.jobs.push({idea_id:job.idea_id,status,source:evidence.source??null,
      fast_target_status:evidence.fast_target_status??"unknown",armed_fast_target_status:evidence.armed_fast_target_status??"unknown",
      armed_30_minute_status:evidence.armed_30_minute_status??"unknown",
      fully_armed_at:evidence.fully_armed_at??null,armed_deadline_at:evidence.armed_deadline_at??null,
      eligible_at:evidence.eligible_at??null,deadline_at:evidence.deadline_at??null,
      reason:evidence.reason??null});
  }
  return summary;
}

// #5787: retained, bounded positive observations from the exact canonical
// Promoted PATCH response, not an attempt, inferred timestamp or new DB read.
// Separate within-target and late samples prevent a later breach from erasing
// the proof of the most recent success. This is telemetry, never admission.
const HANDOFF_PROOF_KEY="studio/recovery/handoff-entry-observations-5787.v1.json";
// Ten distinct live successes must survive in one bounded evidence record;
// retain a small margin for concurrent unrelated natural admissions.
const ARMED_FAST_PROOF_LIMIT=16;
export async function recordCommittedHandoffObservation(bucket,clock,expected,request,nowMs=Date.now()){
  const f=request?.fields||{},entry=f.Studio_Production_Handoff_Receipt;
  if(!bucket||!expected||!entry||request.id!==expected.request_id||f.Request_Status!=="Promoted"||
      sole(f.Idea_Candidate)!==expected.idea_id||sole(f.Content_Profile)!==expected.profile_id||
      sole(f.Promoted_Content_Item)!==expected.content_item_id||
      !["schema","source","idea_id","profile_id","request_id","selection_revision","content_item_id","entered_production_at","output_count"].every(k=>entry[k]===expected[k]))return false;
  const measured=measureHandoffSla(clock,entry,nowMs,true);
  if(!["within_target","late"].includes(measured.status))return false;
  const observation={status:measured.status,source:clock.source,idea_id:entry.idea_id,profile_id:entry.profile_id,
    request_id:entry.request_id,selection_revision:entry.selection_revision,content_item_id:entry.content_item_id,
    ...(clock.approved_at?{approved_at:clock.approved_at}:{authorized_at:clock.authorized_at}),
    armed_at:clock.armed_at,eligible_at:clock.eligible_at,entered_production_at:entry.entered_production_at,
    elapsed_ms:measured.elapsed_ms,armed_to_production_ms:measured.armed_to_production_ms,
    fully_armed_at:measured.fully_armed_at,fully_armed_revision:clock.automatic_library_arming?.status==="verified"?clock.automatic_library_arming.selection_revision:clock.selection_revision,armed_deadline_at:measured.armed_deadline_at,
    armed_30_minute_status:measured.armed_30_minute_status,
    fast_target_status:measured.fast_target_status,armed_fast_target_status:measured.armed_fast_target_status,
    output_count:entry.output_count,observed_at:iso(nowMs)};
  for(let retry=0;retry<3;retry++){
    const prior=await bucket.get(HANDOFF_PROOF_KEY);
    const old=prior?JSON.parse(await prior.text()):{schema:1,source:"canonical_promoted_write_response",within_target:[],late:[]};
    if(old.schema!==1||old.source!=="canonical_promoted_write_response"||!Array.isArray(old.within_target)||!Array.isArray(old.late)||
       old.within_target.length>8||old.late.length>8||
       (old.armed_fast_successes!==undefined&&(!Array.isArray(old.armed_fast_successes)||old.armed_fast_successes.length>ARMED_FAST_PROOF_LIMIT))||
       (prior&&!prior.etag))return false;
    if([...old.within_target,...old.late,...(old.armed_fast_successes||[])].some(x=>x.request_id===observation.request_id&&x.selection_revision===observation.selection_revision))return true;
    const next={...old,[observation.status]:[...old[observation.status],observation]
      .sort((a,b)=>String(b.entered_production_at).localeCompare(String(a.entered_production_at))).slice(0,8)};
    // A genuine strict armed-to-entry success survives ordinary 30-minute
    // sample rotation, without inventing or backfilling historical entries.
    if(observation.armed_fast_target_status==="within_target")next.armed_fast_successes=[
      ...(old.armed_fast_successes||[]).filter(x=>x.request_id!==observation.request_id||x.selection_revision!==observation.selection_revision),observation,
    ].sort((a,b)=>String(b.entered_production_at).localeCompare(String(a.entered_production_at))).slice(0,ARMED_FAST_PROOF_LIMIT);
    const saved=await bucket.put(HANDOFF_PROOF_KEY,JSON.stringify(next),{httpMetadata:{contentType:"application/json"},
      onlyIf:prior?{etagMatches:prior.etag}:{etagDoesNotMatch:"*"}});
    if(saved)return true;
  }
  return false;
}
