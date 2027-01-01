import {emitIdeaAdmissionEvent} from "./idea-admission-event-hook.mjs";
import { canonicalArmingReceipt, buildFactoryBoundaryReceipt, factoryBoundaryProfile } from "./idea-production-handoff-sla.mjs";
import {automaticNarratedCandidate} from './automatic-narrated-idea-readiness.mjs';
import { qualifyNativePhotoSelection } from "./idea-photo-source-readiness.mjs";
import { ideaAutoListenContentType, ideaManagePhotoPauseActive, parseIdeaNotedMediaIds } from "./idea-photo-wait.mjs";
import { candidateMediaEligible, candidateRequiresNewMedia, verifiedExistingPhotoAttributes } from "./idea-candidate-media.mjs";
import { autonomousItem4Platforms } from "./autonomous-produce.mjs";
import { readyProductionPlanCoverage } from "./ready-production-queue.mjs";

// Use the existing automatic photo-format policy and supported Item 4 targets.
export function automaticIdeaRouteDefaults(fields = {}) {
  const configured = String(fields.Production_Content_Type || "").trim();
  const platforms = Array.isArray(fields.Production_Target_Platforms) && fields.Production_Target_Platforms.length
    ? autonomousItem4Platforms(fields.Production_Target_Platforms, {fallback:false})
    : autonomousItem4Platforms(configured==="Vertical Short Video" ? [] : fields.Suggested_Platforms);
  return {
    content_type: configured || ideaAutoListenContentType({suggestedFormats: fields.Suggested_Format}),
    platforms,
  };
}

// Narrow automatic admission: existing-library selection is already committed
// in both exact ordered projections. A watcher suggestion is NOT selection.
// Legacy Explore/new-acquisition and narrated-video intake retain their
// separate acceptance and source-validation contracts.
export function automaticSelectedIdeaAdmission(fields = {}, now = Date.now()) {
  if (fields.Studio_Production_Mode !== "automatic" || fields.Studio_Production_Source !== "idea" ||
      !["Generated","Approved"].includes(fields.Candidate_Status) || !candidateMediaEligible(fields) ||
      fields.Studio_Hold_At || fields.Test_Run_ID || fields.Promoted_Content_Record_ID || fields["Content Items"]?.length ||
      fields["Production Requests"]?.length || fields.Production_Request?.length ||
      fields.Studio_Photo_Wait_Status !== "Not Needed" || fields.Studio_Candidate_Manual_Selection !== true ||
      fields.Studio_Selected_VO_Pending || fields.Studio_Selected_VO_Receipt ||
      ideaManagePhotoPauseActive(fields.Production_Config_Notes, now) ||
      candidateRequiresNewMedia(fields) || fields.Asset_Sourcing_Mode === "explore") return null;
  const ids = parseIdeaNotedMediaIds(fields.Production_Config_Notes);
  const matched = fields.Studio_Matched_Media_Assets;
  if (!Array.isArray(matched) || ids.length !== matched.length ||
      ids.some((id,index)=>id!==matched[index] || !/^rec[A-Za-z0-9]{14}$/.test(id)) ||
      new Set(ids).size!==ids.length || ids.length>50) return null;
  const route = automaticIdeaRouteDefaults(fields);
  if (!["Carousel","Photo Set","Feed Post"].includes(route.content_type) || !route.platforms.length) return null;
  const explicitPlatforms = Array.isArray(fields.Production_Target_Platforms) ? fields.Production_Target_Platforms : [];
  if (explicitPlatforms.length && (new Set(explicitPlatforms).size !== explicitPlatforms.length || route.platforms.length !== explicitPlatforms.length)) return null;
  const minimum = Math.max(route.content_type==="Feed Post"?1:2,Number(fields.Required_New_Image_Count)||0,
    Number(fields.Production_Carousel_Slide_Count_Min)||0,
    fields.Production_Carousel_Slide_Count_Mode==="Exact"?Number(fields.Production_Carousel_Slide_Count)||0:0);
  if (ids.length<minimum) return null;
  if (["Photo Set","Carousel"].includes(route.content_type)) {
    const mode=fields.Production_Carousel_Slide_Count_Mode;
    const count=Number(fields.Production_Carousel_Slide_Count),max=Number(fields.Production_Carousel_Slide_Count_Max);
    if (mode==="Exact" && (!Number.isInteger(count) || count<1 || ids.length!==count)) return null;
    // The ordinary supported ten-photo package is not blocked by a lower
    // creative target. Existing larger explicitly configured routes are unchanged.
    if (mode==="Target range") {
      const min=Number(fields.Production_Carousel_Slide_Count_Min);
      if (!Number.isInteger(min) || min<1 || !Number.isInteger(max) || max<minimum || ids.length>Math.max(max,10)) return null;
    }
  }
  // The candidate editor explicitly clears the auto-assigned receipt on a
  // human save. Machine assignments write their exact nonempty ID list instead.
  // Only the explicit human receipt can carry the creative-advisory waiver (legacy Low Quality flag).
  return {...route, ids, ...(fields.Studio_Candidate_Auto_Assigned_Ids === null ? {allowLowQuality:true} : {})};
}


// Fingerprint only material selected media and destination intent; not an
// asset qualification receipt. Reuses existing canonical discovery projection.
export function nativeSelectionIdentity(selection) {
  if(!selection || !Array.isArray(selection.ids) || !selection.ids.length || !Array.isArray(selection.platforms)) return null;
  return JSON.stringify([selection.ids,selection.content_type,selection.platforms,selection.allowLowQuality===true,selection.request_id||null]);
}

const selectedRecordId=/^rec[A-Za-z0-9]{14}$/;
const selectedList=v=>Array.isArray(v)?v:[];
const sameSelected=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const emptyObjectJson=v=>{
  if(v==null||v==="")return true;
  try{const p=typeof v==="string"?JSON.parse(v):v;return p&&typeof p==="object"&&!Array.isArray(p)&&Object.keys(p).length===0;}catch{return false;}
};

// Discovery only, not authorization: a reciprocal request link is legitimate
// after a selected-media draft was saved and the next attachment step failed.
// Recheck the canonical request before restoring ordinary admission.
export function automaticSelectedDraftCandidate(fields={},now=Date.now()){
  if([fields["Production Requests"],fields.Production_Request].some(v=>v!=null&&!Array.isArray(v)))return null;
  const links=[...selectedList(fields["Production Requests"]),...selectedList(fields.Production_Request)];
  if(!links.length||links.some(id=>!selectedRecordId.test(String(id)))||new Set(links).size!==1)return null;
  const selection=automaticSelectedIdeaAdmission({...fields,"Production Requests":[],Production_Request:[]},now);
  return selection?{...selection,request_id:links[0]}:null;
}

// A wholly empty, machine-created draft can resume the original exact native
// selection; it cannot adopt a different request, overwrite any prepared work,
// restart an approved/revised package, or infer a route from a stale job.
export function automaticSelectedDraftAdmission(idea,request,now=Date.now()){
  const i=idea?.fields||{},r=request?.fields||{};
  if(!selectedRecordId.test(String(idea?.id))||!selectedRecordId.test(String(request?.id)))return null;
  const linked=automaticSelectedDraftCandidate(i,now);
  const selection=linked||automaticSelectedIdeaAdmission(i,now);
  if(!selection||(linked&&linked.request_id!==request.id)||!sameSelected(r.Idea_Candidate,[idea.id])||
      r.Active!==true||r.Request_Status!=="Draft"||r.Test_Run_ID||r.Submitted_At||
      selectedList(r.Promoted_Content_Item).length||
      r.Studio_Master_Asset_Status!=="None"||r.Studio_Master_Asset_Count!==0||
      selectedList(r.Studio_Master_Media_Assets).length||r.Studio_Master_Assets_JSON!=="[]"||
      r.Studio_Output_Plan_Status!=="Needs Plan"||r.Studio_Variant_Status||
      !emptyObjectJson(r.Studio_Output_Plan_JSON)||!emptyObjectJson(r.Studio_Variant_Manifest_JSON)||
      !emptyObjectJson(r.Studio_Production_Job_JSON)||
      !/^origin=prepare-to-review(?:\r?\n|$)/i.test(String(r.Production_Notes||""))||
      /\[factory-revision|\[selected-vo|\[automatic-ez-|\[story-first/i.test(String(r.Production_Notes||""))||
      r.Master_Content_Type!==selection.content_type||!sameSelected(r.Target_Platforms,selection.platforms))return null;
  const profile=selectedList(i.Content_Profile);
  if(profile.length!==1||!selectedRecordId.test(profile[0])||
      (selectedList(r.Content_Profile).length&&!sameSelected(r.Content_Profile,profile)))return null;
  return {content_type:selection.content_type,platforms:selection.platforms,ids:selection.ids,request_id:request.id,...(selection.allowLowQuality===true ? {allowLowQuality:true} : {})};
}

// Supabase typed parent/destination absence must be proven, not inferred from
// JSON projections. Read only; caller owns the existing dispatcher/Idea lease.
export async function verifyEmptySelectedDraftRequest(env,idea,request,{rest}){
  if(typeof rest!=="function")return false;
  const candidates=await rest(env,"idea_candidates?airtable_record_id=eq."+encodeURIComponent(idea.id)+"&select=id&limit=2");
  if(!Array.isArray(candidates)||candidates.length!==1||!candidates[0]?.id)return false;
  const ideaId=candidates[0].id;
  const rows=await rest(env,"production_requests?airtable_record_id=eq."+encodeURIComponent(request.id)+"&select=id,idea_candidate_id,promoted_content_item_id,request_status&limit=2");
  if(!Array.isArray(rows)||rows.length!==1||rows[0].idea_candidate_id!==ideaId||
      rows[0].request_status!=="Draft"||rows[0].promoted_content_item_id||!rows[0].id)return false;
  const id=encodeURIComponent(rows[0].id);
  const [parents,outputs]=await Promise.all([
    rest(env,"content_items?production_request_id=eq."+id+"&select=id&limit=1"),
    rest(env,"production_request_outputs?production_request_id=eq."+id+"&select=id&limit=1"),
  ]);
  return Array.isArray(parents)&&parents.length===0&&Array.isArray(outputs)&&outputs.length===0;
}

// Discovery validates only the proposed candidate projections. The native
// and narrated owners retain separate qualification and admission contracts.
export function validateExistingCandidateAssignment(fields,now=Date.now()){
  return fields.Production_Content_Type==='Vertical Short Video'
    ? Boolean(automaticNarratedCandidate(fields,now))
    : Boolean(automaticSelectedIdeaAdmission(fields,now));
}

export function readyProductionIdeaPlan(idea, requestRecord, {f,canonicalProductionPlatforms,PR_PLATFORMS,linkedRecordIds,AUTONOMOUS_STANDARD_PLATFORMS}) {
  // Filter retired platform values while preserving supported destinations.
  const platforms = autonomousItem4Platforms(canonicalProductionPlatforms(
    (Array.isArray(f(idea, "Production_Target_Platforms")) && f(idea, "Production_Target_Platforms").length)
      ? f(idea, "Production_Target_Platforms")
      : ((Array.isArray(f(requestRecord, "Target_Platforms")) && f(requestRecord, "Target_Platforms").length)
        ? f(requestRecord, "Target_Platforms")
        : AUTONOMOUS_STANDARD_PLATFORMS)
  ).filter((platform) => PR_PLATFORMS.has(platform)));
  const contentType = String(f(idea, "Production_Content_Type") || f(requestRecord, "Master_Content_Type") || "Vertical Short Video").trim()
    || "Vertical Short Video";
  const libraryIds = [...new Set([
    ...linkedRecordIds(f(idea, "Studio_Matched_Media_Assets")),
    ...parseIdeaNotedMediaIds(f(idea, "Production_Config_Notes")),
  ].filter((id) => /^rec[A-Za-z0-9]+$/.test(String(id || ""))))];
  return { platforms, contentType, libraryIds };
}

// Exact read-only qualification shared with the ordinary native route.
// A successful plan is source/catalog evidence, not a production claim,
// permission to mutate, proof of original-byte access, or Factory arrival.
export async function qualifyAutomaticSelection(env,idea,selectedAdmission,{firstLinkedRecordId,f,airtableFetch,STUDIO_IDEA_PROFILE_TABLE_ID,ideaLibraryRejectReason,readAssetFamily}) {
    const links = f(idea,"Content_Profile");
    const profileId = firstLinkedRecordId(links);
    if (!Array.isArray(links) || links.length!==1 || !profileId) throw Error("Automatic Idea content profile identity is unverified");
    const profile = await airtableFetch(env,STUDIO_IDEA_PROFILE_TABLE_ID,profileId);
    if (profile?.id!==profileId) throw Error("Automatic Idea content profile readback is unverified");
    if (!f(profile,"Active") || !f(profile,"Autonomous_Produce_Enabled"))
      return {status:"profile_auto_produce_disabled"};
    // Reuse the shared original-source gate. Read failures propagate as
    // technical retry errors, not a false claim that the owner needs photos.
    const assets = typeof readAssetFamily==="function"
      ? await readAssetFamily(env,selectedAdmission.ids)
      : [];
    if(typeof readAssetFamily!=="function")
      for(const id of selectedAdmission.ids) assets.push(await airtableFetch(env,env.AIRTABLE_MEDIA_TABLE_ID,id));
    if(typeof readAssetFamily==="function"&&(!Array.isArray(assets)||assets.length!==selectedAdmission.ids.length||
        assets.some((asset,index)=>asset!==null&&asset?.id!==selectedAdmission.ids[index])))
      throw Error("Automatic Idea exact media family readback unverified");
    const allowLowQuality = selectedAdmission.allowLowQuality===true &&
      idea.fields?.Studio_Candidate_Manual_Selection===true && idea.fields?.Studio_Candidate_Auto_Assigned_Ids===null &&
      sameSelected(idea.fields?.Studio_Matched_Media_Assets,selectedAdmission.ids);
    const qualification=qualifyNativePhotoSelection(selectedAdmission.ids,assets,profileId,ideaLibraryRejectReason,{allowLowQuality});
    if (!qualification.ok)return {status:"waiting_assets",reason:qualification.reason,code:qualification.code,asset_id:qualification.asset_id};
    return {status:"ready",profileId,libraryIds:selectedAdmission.ids,contentType:selectedAdmission.content_type,platforms:selectedAdmission.platforms,...(allowLowQuality ? {allowLowQuality:true} : {})};
}

// Reuse the native catalog qualification's exact verified IDs; do not read
// assets again or mutate selection, mode, hold, plan or request state. Only
// stale metadata incurs one indexed row read and one revision-fenced PATCH.
export async function recordVerifiedNativeSelection(env,idea,selectedAdmission,qualification,{rest}){
  if(typeof rest!=="function"||qualification?.status!=="ready")return false;
  const ids=qualification.libraryIds,fields=idea.fields||{};
  if(!sameSelected(ids,selectedAdmission.ids))throw Error("Verified native selection identity changed");
  const attributes=verifiedExistingPhotoAttributes(ids);
  if(fields.Asset_Readiness===attributes.Asset_Readiness&&sameSelected(fields.Verified_Library_Asset_IDs,ids))return true;
  if(!selectedRecordId.test(String(idea.id||""))||!idea.revision)throw Error("Verified native idea revision unavailable");
  const scope="idea_candidates?airtable_record_id=eq."+encodeURIComponent(idea.id)+"&updated_at=eq."+encodeURIComponent(idea.revision);
  const rows=await rest(env,scope+"&select=airtable_record_id,content_profile_id,status,production_mode,production_source,updated_at,payload&limit=1");
  const row=Array.isArray(rows)&&rows.length===1?rows[0]:null;
  if(!row||row.airtable_record_id!==idea.id||row.updated_at!==idea.revision||!row.content_profile_id||!row.payload)throw Error("Verified native idea revision changed");
  const fresh={...row.payload,Candidate_Status:row.status,Studio_Production_Mode:row.production_mode,Studio_Production_Source:row.production_source};
  let actual=selectedAdmission.request_id?automaticSelectedDraftCandidate(fresh):automaticSelectedIdeaAdmission(fresh);
  // Supabase's FK is authoritative; a verified reciprocal empty draft may
  // not have its historical payload link, so preserve the bound request ID.
  if(!actual&&selectedAdmission.request_id){
    const unlinked=automaticSelectedIdeaAdmission(fresh);
    if(unlinked)actual={...unlinked,request_id:selectedAdmission.request_id};
  }
  if(nativeSelectionIdentity(actual)!==nativeSelectionIdentity(selectedAdmission))throw Error("Verified native selection changed");
  const arming=canonicalArmingReceipt({id:idea.id,fields:{...fresh,Content_Profile:idea.fields.Content_Profile}},{source:"native_selected_ready",requestId:selectedAdmission.request_id||null,ids});
  if(arming)attributes.Studio_Idea_Arming_Receipt=arming;
  const saved=await rest(env,scope+"&content_profile_id=eq."+encodeURIComponent(row.content_profile_id)+"&select=airtable_record_id,updated_at,payload",{
    method:"PATCH",body:{payload:{...row.payload,...attributes},updated_at:new Date().toISOString()},headers:{Prefer:"return=representation"},
  });
  if(!Array.isArray(saved)||saved.length!==1||saved[0].airtable_record_id!==idea.id||
    saved[0].payload?.Asset_Readiness!==attributes.Asset_Readiness||!sameSelected(saved[0].payload?.Verified_Library_Asset_IDs,ids))
    throw Error("Verified native readiness receipt unconfirmed");
  Object.assign(idea.fields,attributes);
  idea.revision=saved[0].updated_at;
  if(arming&&saved[0].payload?.Studio_Idea_Arming_Receipt?.selection_revision===arming.selection_revision)emitIdeaAdmissionEvent(env,"observed",idea);
  return true;
}

export async function validateAutomaticSelection(env,idea,lease,plan,selectedAdmission,deps) {
    const {readyProductionFinishClaim}=deps;
    const qualification=await qualifyAutomaticSelection(env,idea,selectedAdmission,deps);
    if(typeof deps.observeQualification==='function')try{deps.observeQualification({ideaId:idea.id,profileId:deps.firstLinkedRecordId(deps.f(idea,'Content_Profile')),revision:idea.revision,observedAt:Date.now(),outcome:qualification.status});}catch{/* cannot affect existing ready claim */}
    if(qualification.status==="profile_auto_produce_disabled")
      return readyProductionFinishClaim(env.STUDIO_MEDIA,lease,{status:"blocked",stage:"profile_auto_produce_disabled",completed_reason:"profile_auto_produce_disabled"});
    if(qualification.status==="waiting_assets")
      return readyProductionFinishClaim(env.STUDIO_MEDIA,lease,{
        status:"retry_wait",stage:"waiting_assets",retry_delay_ms:5*60*1000,
        last_error:qualification.reason,
        asset_blocker:{code:qualification.code,asset_id:qualification.asset_id,selection_identity:nativeSelectionIdentity(selectedAdmission)},
      });
    await recordVerifiedNativeSelection(env,idea,selectedAdmission,qualification,deps);
    plan.libraryIds=qualification.libraryIds;
    plan.contentType=qualification.contentType;
    plan.platforms=qualification.platforms;
    if(qualification.allowLowQuality===true)plan.allowLowQuality=true;
  return null;
}

// #5787: the native producer may be done and every enabled target already
// rendered and locally published, but an old review decision (e.g. historical
// YouTube Short with blank Review_Status) is not a Factory approval receipt.
// Retire only the redundant *Production monitor*, retaining a distinct
// unverified downstream disposition. Never mint Factory/publisher evidence.
export function observedPublishedProductionFamily(request,rows,coverage,job,now=Date.now(),ownerScope=null) {
  const rec=/^rec[A-Za-z0-9]{14}$/, rf=request?.fields||{};
  const link=v=>Array.isArray(v)&&v.length===1&&rec.test(v[0]||"")?v[0]:null;
  const scope=factoryBoundaryProfile(request,rows,ownerScope);
  const parent=link(rf.Promoted_Content_Item),profile=scope?.profile,idea=link(rf.Idea_Candidate);
  const epoch=v=>typeof v==="string"&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(v)?Date.parse(v):NaN;
  const url=v=>{try{const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password&&u.pathname!=="/";}catch{return false;}};
  if(!rec.test(request?.id||"")||rf.Request_Status!=="Promoted"||rf.Test_Run_ID||!parent||!profile||!idea||
      job?.step!=="done"||job.paused||job.lease_token||!/^spj-[a-zA-Z0-9_-]{5,80}$/.test(job.job_id||"")||
      coverage?.complete||coverage?.plan_check_reason!=="planned_output_not_factory_ready"||
      !Array.isArray(coverage.missing_output_routes)||coverage.missing_output_routes.length||
      !Array.isArray(coverage.pending_output_routes)||!coverage.pending_output_routes.length||
      !Array.isArray(rows)||!rows.length||rows.length>20||rows.length!==coverage.expected_output_count||rows.length!==coverage.output_count)return null;
  const seen=new Set(),numbers=new Set();
  for(const row of rows){
    const f=row?.fields||{},n=Number(f.Output_ID),at=epoch(f.Published_At);
    if(!rec.test(row?.id||"")||seen.has(row.id)||!Number.isSafeInteger(n)||n<=0||numbers.has(n)||
       link(f.Content_Item)!==parent||link(f.Content_Profile)!==profile||
       f.Output_Status!=="Published"||f.Publish_Status!=="Published"||f.Render_Status!=="Rendered"||
       !["","Approved"].includes(String(f.Review_Status??""))||f.Do_Not_Publish!==false||f.Test_Run_ID||
       f.Publish_Hold_Reason||f.Studio_Render_Review_Hold_Active||f.Factory_Review_Handoff_Safety_Hold_At||
       !/^job-[a-zA-Z0-9_-]{8,160}$/.test(f.Remotion_Job_ID||"")||
       !url(f.Final_File_URL)||!url(f.Studio_Preview_URL)||!Number.isFinite(at)||at<=0||at>now)return null;
    seen.add(row.id);numbers.add(n);
  }
  return {schema:"studio.production-downstream-observation.1",source:"complete_saved_plan_rendered_canonical_published",
    request_id:request.id,idea_id:idea,profile_id:profile,output_ids:[...seen].sort(),observed_at:new Date(now).toISOString(),
    factory_receipt_verified:false,provider_publication_verified:false,...(scope?.evidence?{profile_evidence:scope.evidence}:{})};
}

export async function monitorReadyProductionRequest(env, requestRecord, {listStudioContinuationCandidates,readyProductionOutputsAwaitingFinalApproval,productionNotesRevisionOpen,f,parseStudioProductionJob,enqueueStudioProductionJob,advanceStudioProductionOutputs,ownerScope=null,observeOnly=false}) {
  // Approved artifacts from a previous revision do not complete the open one.
  if (productionNotesRevisionOpen(f(requestRecord, "Production_Notes"))) {
    return {complete:false, blocked:true, reason:"factory_revision_open", plan_check_reason:"factory_revision_open",
      output_count:null, expected_output_count:null, missing_output_routes:[], pending_output_routes:[]};
  }
  const outputs = await listStudioContinuationCandidates(env, {
    requestRecordId: requestRecord.id,
    limit: 20,
    requireCompleteRead: true,
  });
  const coverage=readyProductionPlanCoverage(requestRecord,outputs,f,readyProductionOutputsAwaitingFinalApproval);
  if (coverage.complete) {
    const factoryBoundaryReceipt=buildFactoryBoundaryReceipt(requestRecord,coverage,outputs,undefined,ownerScope);
    return {...coverage,...(factoryBoundaryReceipt?{factory_boundary_receipt:factoryBoundaryReceipt}:{})};
  }
  const job = parseStudioProductionJob(requestRecord);
  const step = String(job?.step || "").trim();
  const observedPublished=observedPublishedProductionFamily(requestRecord,outputs,coverage,job,undefined,ownerScope);
  if(observedPublished)return {...coverage,complete:true,plan_check_reason:"all_planned_outputs_rendered_canonical_published",
    pending_output_routes:[],downstream_publication_observation:observedPublished};
  // Conflicting or missing plan identity is not authority to re-enqueue a
  // producer. Preserve it for the existing owner and expose the actual issue.
  const ambiguous=["plan_unverified","plan_route_missing_or_duplicate","output_identity_or_route_conflict"].includes(coverage.plan_check_reason);
  // The only outstanding routes have complete packages and an explicit
  // operator-controlled hold. Keep observing the exact family; neither
  // production resubmission nor generic media repair can release this hold.
  if (observeOnly || ambiguous || coverage.plan_check_reason === "planned_output_operator_hold")
    return {...coverage, produce_step:step || null};
  if (!job || step === "blocked") {
    try { await enqueueStudioProductionJob(env, requestRecord.id, { resume: true }); } catch (error) {
      console.warn("Ready-to-produce job enqueue/resume failed", requestRecord.id, error);
    }
  }
  await advanceStudioProductionOutputs(env, { requestRecordId: requestRecord.id, waitMs: 0 });
  return {
    ...coverage,
    produce_step: step || null,
  };
}
