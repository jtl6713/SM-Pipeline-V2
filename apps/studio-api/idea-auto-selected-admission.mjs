import {automaticNarratedCandidate} from './automatic-narrated-idea-readiness.mjs';
import { qualifyNativePhotoSelection } from "./idea-photo-source-readiness.mjs";
import { ideaAutoListenContentType, ideaManagePhotoPauseActive, parseIdeaNotedMediaIds } from "./idea-photo-wait.mjs";
import { candidateMediaEligible, candidateRequiresNewMedia } from "./idea-candidate-media.mjs";
import { autonomousItem4Platforms } from "./autonomous-produce.mjs";

// Use the existing automatic photo-format policy and supported Item 4 targets.
export function automaticIdeaRouteDefaults(fields = {}) {
  const configured = String(fields.Production_Content_Type || "").trim();
  const platforms = Array.isArray(fields.Production_Target_Platforms) && fields.Production_Target_Platforms.length
    ? autonomousItem4Platforms(fields.Production_Target_Platforms, {fallback:false})
    : autonomousItem4Platforms(fields.Suggested_Platforms);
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
    if (mode==="Target range") {
      const min=Number(fields.Production_Carousel_Slide_Count_Min);
      if (!Number.isInteger(min) || min<1 || !Number.isInteger(max) || max<minimum || ids.length>max) return null;
    }
  }
  return {...route, ids};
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
        : ((Array.isArray(f(idea, "Suggested_Platforms")) && f(idea, "Suggested_Platforms").length)
          ? f(idea, "Suggested_Platforms")
          : AUTONOMOUS_STANDARD_PLATFORMS))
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
export async function qualifyAutomaticSelection(env,idea,selectedAdmission,{firstLinkedRecordId,f,airtableFetch,STUDIO_IDEA_PROFILE_TABLE_ID,ideaLibraryRejectReason}) {
    const links = f(idea,"Content_Profile");
    const profileId = firstLinkedRecordId(links);
    if (!Array.isArray(links) || links.length!==1 || !profileId) throw Error("Automatic Idea content profile identity is unverified");
    const profile = await airtableFetch(env,STUDIO_IDEA_PROFILE_TABLE_ID,profileId);
    if (profile?.id!==profileId) throw Error("Automatic Idea content profile readback is unverified");
    if (!f(profile,"Active") || !f(profile,"Autonomous_Produce_Enabled"))
      return {status:"profile_auto_produce_disabled"};
    // Reuse the shared original-source gate. Read failures propagate as
    // technical retry errors, not a false claim that the owner needs photos.
    const assets=[];
    for (const id of selectedAdmission.ids) assets.push(await airtableFetch(env,env.AIRTABLE_MEDIA_TABLE_ID,id));
    const qualification=qualifyNativePhotoSelection(selectedAdmission.ids,assets,profileId,ideaLibraryRejectReason);
    if (!qualification.ok)return {status:"waiting_assets",reason:qualification.reason};
    return {status:"ready",profileId,libraryIds:selectedAdmission.ids,contentType:selectedAdmission.content_type,platforms:selectedAdmission.platforms};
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
      });
    plan.libraryIds=qualification.libraryIds;
    plan.contentType=qualification.contentType;
    plan.platforms=qualification.platforms;
  return null;
}

export async function monitorReadyProductionRequest(env, requestRecord, {listStudioContinuationCandidates,readyProductionOutputsAwaitingFinalApproval,productionNotesRevisionOpen,f,parseStudioProductionJob,enqueueStudioProductionJob,advanceStudioProductionOutputs}) {
  const outputs = await listStudioContinuationCandidates(env, {
    requestRecordId: requestRecord.id,
    limit: 20,
  });
  if (readyProductionOutputsAwaitingFinalApproval(outputs)) {
    return { complete: true, output_count: outputs.length };
  }
  if (productionNotesRevisionOpen(f(requestRecord, "Production_Notes"))) {
    return { blocked: true, reason: "factory_revision_open", output_count: outputs.length };
  }
  const job = parseStudioProductionJob(requestRecord);
  const step = String(job?.step || "").trim();
  if (!job || step === "blocked") {
    try { await enqueueStudioProductionJob(env, requestRecord.id, { resume: true }); } catch (error) {
      console.warn("Ready-to-produce job enqueue/resume failed", requestRecord.id, error);
    }
  }
  await advanceStudioProductionOutputs(env, { requestRecordId: requestRecord.id, waitMs: 0 });
  return {
    complete: false,
    output_count: outputs.length,
    produce_step: step || null,
  };
}
