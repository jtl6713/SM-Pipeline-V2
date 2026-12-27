// #5787: SLA evidence is observational, never authorization to promote.
// Versioned selected-VO acceptance is the first supported canonical arming event.
export const IDEA_HANDOFF_TARGET_MS = 30 * 60_000;
const rec = /^rec[A-Za-z0-9]{14}$/;
const rev = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const timestamp = value => typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value) && Number.isFinite(Date.parse(value)) ? Date.parse(value) : NaN;
const iso = ms => new Date(ms).toISOString();
const sole = value => Array.isArray(value) && value.length===1 ? value[0] : null;
const exact = (a,b) => Array.isArray(a) && Array.isArray(b) && a.length===b.length && a.every((id,i)=>id===b[i]);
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
  return {schema:"studio.idea-handoff-clock.1",source:"selected_vo_acceptance",idea_id:idea.id,profile_id:profile,
    request_id:r.request_id,selection_revision:r.selection_revision,approved_at:iso(approval),armed_at:iso(armed),
    eligible_at:iso(eligible),deadline_at:iso(eligible+IDEA_HANDOFF_TARGET_MS)};
}

// Each route stamps only at the canonical validation/acceptance write. These
// are evidence, not a new permission to produce. No receipt is inferred from
// a Ready badge, queue transition, or an old record's updated_at.
const ARM_ROUTES=new Set(["photo_wait_ready","native_selected_ready","library_selection_ready","storyboard_acceptance","automatic_ez_acceptance"]);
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
export function ideaHandoffClock(idea){
  const selected=selectedVoHandoffClock(idea);
  if(selected)return selected;
  const f=idea?.fields||{},r=f.Studio_Idea_Arming_Receipt,profile=sole(f.Content_Profile);
  if(!r||r.schema!=="studio.idea-arming.1"||!ARM_ROUTES.has(r.source)||!scopeMatches(f,r.source)||
      !["Approved","Promoted"].includes(f.Candidate_Status)||f.Studio_Hold_At||f.Test_Run_ID||
      r.idea_id!==idea.id||r.profile_id!==profile||!rec.test(profile||"")||!rec.test(idea.id||"")||
      !rev.test(r.selection_revision||"")||!idsValid(r.selected_ids)||
      (r.request_id!==null&&!rec.test(r.request_id||""))||(!unbound(r.source)&&!r.request_id))return null;
  if(r.source==="photo_wait_ready"&&(!exact(r.selected_ids,f.Studio_Matched_Media_Assets)||
      !(f.Studio_Photo_Wait_Status==="Ready"||f.Candidate_Status==="Promoted")))return null;
  if(unbound(r.source)&&(!exact(r.selected_ids,f.Studio_Matched_Media_Assets)||
      !exact(r.selected_ids,f.Verified_Library_Asset_IDs)))return null;
  const approval=timestamp(f.Approved_At),armed=timestamp(r.armed_at);
  if(!Number.isFinite(approval)||!Number.isFinite(armed))return null;
  const eligible=Math.max(approval,armed);
  return {schema:"studio.idea-handoff-clock.1",source:r.source,idea_id:idea.id,profile_id:profile,
    request_id:r.request_id,selection_revision:r.selection_revision,selected_ids:r.selected_ids,approved_at:iso(approval),
    armed_at:iso(armed),eligible_at:iso(eligible),deadline_at:iso(eligible+IDEA_HANDOFF_TARGET_MS)};
}
// Manifest equality is required for non-selected-VO arming before stamping a
// Production entry. A new request may only bind the unbound native receipt.
export function genericHandoffRequestMatches(clock,request,manifestIds){
  return validHandoffClock(clock)&&ARM_ROUTES.has(clock.source)&&
    (!clock.request_id||clock.request_id===request?.id)&&rec.test(request?.id||"")&&
    sole(request?.fields?.Idea_Candidate)===clock.idea_id&&sole(request?.fields?.Content_Profile)===clock.profile_id&&
    exact(clock.selected_ids,manifestIds);
}

export function validHandoffClock(clock, job) {
  const vo=clock?.source==="selected_vo_acceptance";
  if (clock?.schema!=="studio.idea-handoff-clock.1" || (!vo&&!ARM_ROUTES.has(clock.source)) ||
      !rec.test(clock.idea_id||"") || !rec.test(clock.profile_id||"") || !rev.test(clock.selection_revision||"") ||
      (clock.request_id!==null&&!rec.test(clock.request_id||"")) ||
      (vo&&!clock.request_id)||(!vo&&(!idsValid(clock.selected_ids)||(!unbound(clock.source)&&!clock.request_id))) ||
      (job && (clock.idea_id!==job.idea_id || clock.profile_id!==job.profile_id ||
        (vo ? clock.request_id!==job.production_request_id || clock.selection_revision!==job.selected_photo_revision :
          Boolean(job.selected_photo_revision||job.production_request_id&&clock.request_id&&job.production_request_id!==clock.request_id))))) return false;
  const eligible=Math.max(timestamp(clock.approved_at),timestamp(clock.armed_at));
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
  const result={...clock,target_minutes:30};
  if (entry) {
    const t=timestamp(entry.entered_production_at);
    if (entry.schema==="studio.idea-production-entry.1" && entry.source==="canonical_promoted_complete_fanout" &&
        entry.idea_id===clock.idea_id && entry.profile_id===clock.profile_id && rec.test(entry.request_id||"") && (!clock.request_id||entry.request_id===clock.request_id) &&
        entry.selection_revision===clock.selection_revision && rec.test(entry.content_item_id||"") &&
        Number.isInteger(entry.output_count) && entry.output_count>0 &&
        t>=timestamp(clock.eligible_at) && t<=nowMs) {
      const elapsed=t-timestamp(clock.eligible_at);
      return {...result,status:elapsed<=IDEA_HANDOFF_TARGET_MS?"within_target":"late",elapsed_ms:elapsed,entered_production_at:entry.entered_production_at,content_item_id:entry.content_item_id};
    }
    return {...result,status:"unknown",reason:"production_entry_receipt_mismatch"};
  }
  return {...result,status:promoted?"unknown":nowMs>=timestamp(clock.deadline_at)?"deadline_passed_entry_unverified":"awaiting_entry_verification",
    ...(promoted?{reason:"historical_or_missing_production_entry_receipt"}:{})};
}
export function jobHandoffSla(job, nowMs=Date.now()) {
  const clock=job?.handoff_clock;
  const entry=job?.handoff_entry;
  const scoped=validHandoffClock(clock,job)&&(!entry||entry.request_id===job.production_request_id)?clock:null;
  return measureHandoffSla(scoped,entry,nowMs,
    ["awaiting_review","completed"].includes(job?.status));
}
