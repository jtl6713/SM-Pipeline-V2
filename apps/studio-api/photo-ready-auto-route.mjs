import { heldOperatorSelection, automaticDraftPhoto, operatorSelectionMarker } from "./manual-draft-library-selection.mjs";
import { restoredIdeaReleaseClock } from "./idea-production-handoff-sla.mjs";
import { selectedVoCommittedReady } from "./selected-voiceover-intake.mjs";
import { timedScriptFromNotes } from "./idea-timed-script.mjs";
// Ordinary automatic photo-wait drafts are distinct from operator-selected,
// accepted EZ, Vibe Cut, story-first and finished-file workflows.
import { acquisitionPhotoLocationMatches, ideaManagePhotoPauseActive, productionPhotoWaitAutoOff } from "./idea-photo-wait.mjs";
import { autonomousItem4Platforms, autonomousPlanOverrides, autonomousPlanExtras } from "./autonomous-produce.mjs";
import { ownerPhotoSetPlan, ownerPhotoSetPlanMatches } from "./owner-photo-set-plan-4522.mjs";
import { candidateRequiresNewMedia, verifiedExistingPhotoAttributes } from "./idea-candidate-media.mjs";

const list = value => Array.isArray(value) ? value : [];
const text = value => String(value ?? "").trim();
const stillTypes = new Set(["Feed Post", "Carousel", "Photo Set"]);
const same = (a,b) => a.length === b.length && a.every((v,i) => v === b[i]);

export function ordinaryPhotoReadyDraft(idea, request, masters) {
  return idea?.Studio_Production_Mode === "automatic" &&
    idea?.Studio_Production_Source === "idea" &&
    /(?:^|\n)origin=autonomous(?:\r?\n|$)/.test(text(request?.Production_Notes)) &&
    (list(masters).some(a => a?.source === "idea_photo_wait") || Boolean(operatorSelectionMarker(idea)));
}

export function photoReadyDraftEvidence(idea, request, masters, {ideaId, now = Date.now()} = {}) {
  if (!ordinaryPhotoReadyDraft(idea,request,masters)) return null;
  const operator = heldOperatorSelection(idea,masters);
  if (operatorSelectionMarker(idea) && (!operator || operator.action !== "ready"))
    throw new Error("Photo-ready operator selection changed or incomplete");
  if (idea.Studio_Photo_Wait_Status !== "Ready") throw new Error("Photo-ready automatic draft is not ready for production");
  if (!["Generated","Approved"].includes(idea.Candidate_Status) || idea.Studio_Hold_At ||
      idea.Test_Run_ID || request.Test_Run_ID || !request.Active ||
      !["Draft","Ready"].includes(request.Request_Status) ||
      idea.Promoted_Content_Record_ID || list(idea["Content Items"]).length ||
      list(request.Promoted_Content_Item).length ||
      !same(list(request.Idea_Candidate),[ideaId]) ||
      (productionPhotoWaitAutoOff(request.Production_Notes) && !operator) ||
      ideaManagePhotoPauseActive(idea.Production_Config_Notes,now) ||
      /\[factory-revision/i.test(text(request.Production_Notes))) {
    throw new Error("Photo-ready automatic draft is held, changed, or not editable");
  }
  const ids = list(idea.Studio_Matched_Media_Assets);
  const assets = list(masters);
  const min = Math.max(1,Number(idea.Production_Carousel_Slide_Count_Min)||1);
  const max = Math.max(min,Number(idea.Production_Carousel_Slide_Count_Max)||min);
  // A creative range is not a hard stop for an otherwise verified,
  // supported package. Preserve the existing bounds for larger routes.
  if (ids.length<min || ids.length>Math.max(max,10) ||
      (idea.Production_Carousel_Slide_Count_Mode==="Exact" && ids.length!==Number(idea.Production_Carousel_Slide_Count)) || new Set(ids).size!==ids.length ||
      !same(ids,assets.map(a=>a?.media_asset_record_id)) ||
      assets.some(a=>(operator ? !automaticDraftPhoto(a) : a?.source!=="idea_photo_wait") || a?.media_kind!=="photo" ||
        !/^image\//.test(text(a?.mime_type)) || !a?.google_drive_file_id)) {
    throw new Error("Photo-ready source selection changed or insufficient eligible photos");
  }
  const type = text(idea.Production_Content_Type);
  if (!stillTypes.has(type) && type!=="Vertical Short Video") {
    throw new Error("Photo-ready production content type requires configuration");
  }
  // Use the Idea's explicit destinations, or its suggestions, not the stale
  // request's video defaults. Unsupported suggestions may be filtered; an
  // explicit unsupported target must be reconciled rather than silently lost.
  const explicit = list(idea.Production_Target_Platforms);
  const candidates=explicit.length?explicit:type==="Vertical Short Video"?[]:list(idea.Suggested_Platforms);
  // Idea generation persists "YouTube Shorts" as a destination label. In
  // a vertical video plan it denotes the supported YouTube Short output,
  // not an unsupported fifth platform. Normalize before the canonical
  // Item4 filter so a valid destination never disappears from this plan.
  const canonical=candidates.map(value=>type==="Vertical Short Video" &&
    /^youtube shorts$/i.test(text(value)) ? "YouTube" : value);
  const platforms = autonomousItem4Platforms(canonical,{fallback:!explicit.length});
  if (!platforms.length || (explicit.length && platforms.length!==explicit.length))
    throw new Error("Photo-ready production destinations require configuration");
  return {ids,type,platforms,still:stillTypes.has(type),...(operator ? {operator:true,allowLowQuality:operator.allow_low_quality===true} : {})};
}

export function photoReadyRoutePlan(route) {
  if (!route) return null;
  if (route.still) return {...ownerPhotoSetPlan("Photo Set",route.platforms,route.ids.length),still:true};
  const overrides=autonomousPlanOverrides(route.type);
  const extras=autonomousPlanExtras().filter(row=>route.platforms.includes(row.platform));
  return {platforms:route.platforms,package:"video",overrides,extras,still:false,
    expected:[...route.platforms.map(platform=>({platform,output_type:overrides[platform]})),...extras]};
}

export function photoReadyRoutePlanMatches(items,plan) {
  if (!plan || !Array.isArray(items)) return false;
  if (plan.still) return ownerPhotoSetPlanMatches(items,plan.expected);
  const key=x=>x.platform+"::"+x.output_type;
  const actual=items.map(key);
  return actual.length===plan.expected.length && new Set(actual).size===actual.length &&
    plan.expected.every(x=>actual.includes(key(x))) &&
    items.every(x=>Boolean(x.companion)===(x.output_type==="Story"));
}


const parse = value => {
  try { return typeof value === "string" ? JSON.parse(value) : value; }
  catch { return null; }
};

// Supabase PRO records deliberately do not project legacy Output_Status.
// Require positive typed FK absence (including unprojectable/dangling joins)
// and exact request ownership for every row, including disabled destinations.
// The caller must also verify Draft parent, no producer and no promotion.
export function photoReadyUnmaterializedPlanRows(rows,requestId) {
  if (!requestId || !Array.isArray(rows) || rows.length>=500) return false;
  return new Set(rows.map(row=>row?.id)).size===rows.length && rows.every(row=>{
    const f=row?.fields;
    return Boolean(row?.id && f &&
      same(list(f.Production_Request),[requestId]) &&
      f.Platform_Output_Exists===false && f.Content_Item_Exists===false &&
      Array.isArray(f.Platform_Output) && !f.Platform_Output.length &&
      Array.isArray(f.Content_Item) && !f.Content_Item.length &&
      (f.Output_Status===undefined || f.Output_Status==="Draft"));
  });
}

// Reopen only machine-selected, untouched Generated drafts with a positive
// relevance mismatch. Missing catalog evidence, rights/eligibility failure,
// operator selections and linked or active work are never rematch permission.
export function photoReadyRematchDecision(idea, request, masters, assets, profileId, rejectReason, {ideaId, requestId, rows, job, now=Date.now()}={}) {
  if (idea?.Candidate_Status !== "Generated" || request?.Request_Status !== "Draft" ||
      text(request?.Production_Notes).split(/\r?\n/)[0] !== "origin=autonomous" ||
      idea.Studio_Candidate_Manual_Selection || !Array.isArray(rows) ||
      !job || typeof job !== "object" || Array.isArray(job) || Object.keys(job).length ||
      !photoReadyUnmaterializedPlanRows(rows,requestId)) return null;
  let route;
  try { route=photoReadyDraftEvidence(idea,request,masters,{ideaId,now}); } catch { return null; }
  if (!route || !profileId || !same(list(idea.Content_Profile),[profileId]) ||
      !Array.isArray(assets) || assets.length!==route.ids.length || typeof rejectReason!=="function") return null;
  const receipt=parse(idea.Studio_Photo_Match_JSON);
  if (receipt?.action!=="ready" || receipt.source || !same(list(receipt.selected).map(x=>x?.id),route.ids) ||
      list(receipt.selected).some(x=>x?.confidence!=="high")) return null;
  const invalid=[];
  for (let i=0;i<assets.length;i++) {
    const a=assets[i], fields=a?.fields||{};
    if (a?.id!==route.ids[i] || !same(list(fields.Content_Profile),[profileId]) || rejectReason(a)) return null;
    if (!acquisitionPhotoLocationMatches(idea,fields)) invalid.push(a.id);
  }
  return invalid.length ? {ids:route.ids, invalid, receipt} : null;
}

// Fast screen before any additional canonical read. A changed receipt
// must be newer than the precise failure and remove the actual failing asset.
export function photoReadyChangedMatchReceipt(idea,job) {
  const failed=/^Photo-ready media needs correction: (rec[A-Za-z0-9]{14})$/.exec(job?.last_error||"")?.[1];
  const receipt=parse(idea?.Studio_Photo_Match_JSON), ids=list(idea?.Studio_Matched_Media_Assets);
  if (!failed || job.status!=="retry_wait" || job.owner || job.lease_expires_ms!==0 ||
      job.selected_photo_revision!==undefined || !job.production_request_id ||
      idea?.Studio_Photo_Wait_Status!=="Ready" || idea?.Studio_Candidate_Manual_Selection ||
      receipt?.action!=="ready" || receipt.source || !ids.length || ids.includes(failed) ||
      !same(list(receipt.selected).map(a=>a?.id),ids) ||
      list(receipt.selected).some(a=>a?.confidence!=="high") ||
      !(Date.parse(receipt.evaluated_at)>Date.parse(job.updated_at))) return null;
  return {failed,receipt};
}

export function photoReadyRematchWakeProof(idea,request,masters,{ideaId,requestId,job,rows,producerJob}={}) {
  const changed=photoReadyChangedMatchReceipt(idea,job);
  if (!changed || requestId!==job.production_request_id || ideaId!==job.idea_id ||
      !same(list(idea.Content_Profile),[job.profile_id]) ||
      idea.Candidate_Status!=="Generated" || request?.Request_Status!=="Draft" ||
      !producerJob || typeof producerJob!=="object" || Array.isArray(producerJob) || Object.keys(producerJob).length ||
      !photoReadyUnmaterializedPlanRows(rows,requestId) ||
      !(Date.parse(request.Updated_At)>Date.parse(job.updated_at))) return null;
  let route;
  try { route=photoReadyDraftEvidence(idea,request,masters,{ideaId}); } catch { return null; }
  if (!route) return null;
  return {idea_id:ideaId,request_id:requestId,profile_id:job.profile_id,
    failed_asset:changed.failed,receipt_at:changed.receipt.evaluated_at,
    request_updated_at:request.Updated_At};
}

export function verifyPhotoReadyCatalog(route,ideaFields,assets,profileId,rejectReason) {
  if (!route || !profileId || typeof rejectReason!=="function" || assets.length!==route.ids.length)
    throw new Error("Photo-ready catalog evidence unavailable");
  for (let i=0;i<route.ids.length;i++) {
    const asset=assets[i],fields=asset?.fields||{};
    if(asset?.id!==route.ids[i] || !same(list(fields.Content_Profile),[profileId]) ||
       (route.operator && !["owned","licensed","public domain","cleared"].includes(text(fields.Rights_Status).toLowerCase())) ||
       (route.operator ? rejectReason(asset,{allowLowQuality:route.allowLowQuality===true}) : rejectReason(asset)) ||
       (!route.operator && !acquisitionPhotoLocationMatches(ideaFields,fields)))
      throw new Error("Photo-ready media needs correction: "+route.ids[i]);
  }
  return true;
}


// The existing photo-ready owner has verified the exact original photos in the
// catalog. Correct stale attributes only for ordinary existing-library Ideas,
// under their canonical revision. No extra reads on already-correct Ideas.
export async function recordVerifiedPhotoReadySelection(env,idea,request,masters,route,{rest,assets,profileId,rejectReason}) {
  const fields=idea.fields||{};
  if(candidateRequiresNewMedia(fields)||fields.Asset_Sourcing_Mode==="explore")return false;
  verifyPhotoReadyCatalog(route,fields,assets,profileId,rejectReason);
  const attributes=verifiedExistingPhotoAttributes(route.ids);
  if(fields.Asset_Readiness===attributes.Asset_Readiness&&same(list(fields.Verified_Library_Asset_IDs),route.ids))return true;
  if(typeof rest!=="function"||!/^rec[A-Za-z0-9]+$/.test(String(idea.id||""))||!idea.revision)
    throw Error("Verified photo-ready Idea revision unavailable");
  const scope="idea_candidates?airtable_record_id=eq."+encodeURIComponent(idea.id)+"&updated_at=eq."+encodeURIComponent(idea.revision);
  const rows=await rest(env,scope+"&select=airtable_record_id,content_profile_id,status,production_mode,production_source,updated_at,payload&limit=1");
  const row=Array.isArray(rows)&&rows.length===1?rows[0]:null;
  if(!row||row.airtable_record_id!==idea.id||row.updated_at!==idea.revision||!row.content_profile_id||!row.payload)
    throw Error("Verified photo-ready Idea revision changed");
  const fresh={...row.payload,Candidate_Status:row.status,Studio_Production_Mode:row.production_mode,Studio_Production_Source:row.production_source};
  const latest=photoReadyDraftEvidence(fresh,request.fields,masters,{ideaId:idea.id});
  if(!latest||JSON.stringify(latest)!==JSON.stringify(route)||candidateRequiresNewMedia(fresh)||fresh.Asset_Sourcing_Mode==="explore"||
      (list(fresh.Content_Profile).length>0&&!same(list(fresh.Content_Profile),[profileId])))
    throw Error("Verified photo-ready Idea selection changed");
  verifyPhotoReadyCatalog(latest,fresh,assets,profileId,rejectReason);
  const saved=await rest(env,scope+"&content_profile_id=eq."+encodeURIComponent(row.content_profile_id)+"&select=airtable_record_id,updated_at,payload",{
    method:"PATCH",body:{payload:{...row.payload,...attributes},updated_at:new Date().toISOString()},headers:{Prefer:"return=representation"}
  });
  if(!Array.isArray(saved)||saved.length!==1||saved[0].airtable_record_id!==idea.id||
      saved[0].payload?.Asset_Readiness!==attributes.Asset_Readiness||!same(list(saved[0].payload?.Verified_Library_Asset_IDs),route.ids))
    throw Error("Verified photo-ready readiness receipt unconfirmed");
  Object.assign(idea.fields,attributes);
  idea.revision=saved[0].updated_at;
  return true;
}

// A committed photo-listener request is not an editable draft. Preserve its
// original owner, plan and assets; only the existing I3/I4 readback can advance it.
// No new query, claim, I3 submit or production mutation is authorized here.
export function selectedCommittedRoute(idea,request,masters){
  const r=request?.fields||{};
  return r.Request_Status==="Submitted" && idea?.fields?.Candidate_Status==="Promoted" &&
    list(masters).some(a=>a?.source==="idea_photo_wait") &&
    selectedVoCommittedReady(idea,request,timedScriptFromNotes(r.Production_Notes),masters);
}
// Owner-authorized restoration is distinct from an automatic photo listener.
// Its historical ez-photo-wait=off note prevents a new listener/manual selection,
// not continuation of the exact already committed I4 parent and waiting stamp.
// Do not use this proof for a fresh I3, a replacement request, a revision, or a
// different producer. The caller still verifies the sole canonical owner,
// live bridge, exact saved PRO parity and typed PO readback before finalizing.
export function restoredCommittedRoute(idea,request,masters){
  const i=idea?.fields||{},r=request?.fields||{};
  const clock=restoredIdeaReleaseClock(idea);
  if(!clock||clock.request_id!==request?.id||i.Candidate_Status!=="Promoted"||
      r.Request_Status!=="Submitted"||r.Active!==true||r.Test_Run_ID||
      !same(list(r.Idea_Candidate),[idea.id])||
      (r.Content_Profile!=null&&(!Array.isArray(r.Content_Profile)||(r.Content_Profile.length>0&&!same(r.Content_Profile,[clock.profile_id]))))||
      !/(?:^|\s)origin=prepare-to-review(?:\s|$)/.test(text(r.Production_Notes))||
      r.Studio_Master_Asset_Status!=="Ready"||r.Studio_Output_Plan_Status!=="Ready"||
      r.Master_Content_Type!=="Vertical Short Video"||
      clock.selected_ids.length<2||clock.selected_ids.length>12||!same(clock.selected_ids,list(masters).map(a=>a?.media_asset_record_id))||
      list(masters).some(a=>!text(a?.google_drive_file_id)||!text(a?.mime_type).toLowerCase().startsWith("image/"))||
      new Set(list(masters).map(a=>text(a.google_drive_file_id))).size!==clock.selected_ids.length)return false;
  const read=value=>{try{return typeof value==="string"?JSON.parse(value):value;}catch{return null;}};
  const job=read(r.Studio_Production_Job_JSON),plan=read(r.Studio_Output_Plan_JSON);
  if(!job?.job_id||job.step!=="stamp"||job.route!=="uploaded:photo_sequence"||
      job.detail!=="Waiting for complete committed platform destination handoff"||
      job.error||job.heal?.selected_photo_escalation||job.heal?.recovery_class==="review_required")return false;
  const expected=["Facebook/Reel/9:16","Facebook/Story/9:16","Instagram/Reel/9:16","Instagram/Story/9:16","TikTok/Video Draft/9:16","YouTube/Short/9:16"].sort();
  const outputs=list(plan?.items).map(x=>[x?.platform,x?.output_type,x?.aspect_ratio].join("/")).sort();
  return same(outputs,expected);
}
export function photoReadyCommittedContinuation(idea,request,masters,{boundRequestId=null,now=Date.now()}={}) {
  const i=idea?.fields||{},r=request?.fields||{};
  const restored=restoredCommittedRoute(idea,request,masters);
  if(r.Request_Status!=="Submitted"||(!ordinaryPhotoReadyDraft(i,r,masters)&&!selectedCommittedRoute(idea,request,masters)&&!restored))return null;
  const fail=(reason)=>({blocked:true,reason});
  if(!/^rec[A-Za-z0-9]{14}$/.test(idea?.id||"")||!/^rec[A-Za-z0-9]{14}$/.test(request?.id||"")||
     (boundRequestId&&boundRequestId!==request.id)||!same(list(r.Idea_Candidate),[idea.id])||r.Active!==true)
    return fail("submitted_photo_owner_unverified");
  if(!["Generated","Approved","Promoted"].includes(i.Candidate_Status)||i.Studio_Hold_At||i.Test_Run_ID||r.Test_Run_ID||
     (!restored&&!heldOperatorSelection(i,masters)&&productionPhotoWaitAutoOff(r.Production_Notes))||
     (operatorSelectionMarker(i)&&!heldOperatorSelection(i,masters))||ideaManagePhotoPauseActive(i.Production_Config_Notes,now)||/\[factory-revision/i.test(text(r.Production_Notes)))
    return fail("submitted_photo_hold_or_revision");
  return {blocked:false,request_id:request.id,stage:"awaiting_i4",retry_delay_ms:restored?60*1000:30*60*1000,...(restored?{restored:true}:{})};
}

