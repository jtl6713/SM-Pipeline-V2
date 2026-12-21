// An explicit owner Photo Set is a native still package, not the autonomous
// narrated-video default. Keep unrelated automatic and accepted EZ lanes intact.
const PHOTO_TYPES = Object.freeze({Instagram:"Carousel",Facebook:"Multi-Image Post",TikTok:"Multi-Photo",YouTube:"Slideshow Video"});
const SINGLE_TYPES = Object.freeze({Instagram:"Single Image",Facebook:"Single Image",TikTok:"Single Photo"});
export function ownerPhotoSetPlan(contentType, platforms, photoCount, {hasVideo=false}={}) {
  if (String(contentType || "").trim() !== "Photo Set") return null;
  if (hasVideo) throw new Error("Photo Set requires still-photo masters");
  const types = Number(photoCount) <= 1 ? SINGLE_TYPES : PHOTO_TYPES;
  const selected = [...new Set((Array.isArray(platforms) ? platforms : []).map(x=>String(x||"").trim()).filter(Boolean))];
  if (!selected.length || selected.some(p=>!types[p])) throw new Error("Photo Set requires supported selected platforms");
  return {platforms:selected, package:"slides", overrides:{}, extras:[], expected:selected.map(platform=>({platform,output_type:types[platform]}))};
}
export function ownerPhotoSetPlanMatches(items, expected) {
  if (!Array.isArray(items) || items.length !== expected.length) return false;
  const keys = items.map(x=>x.platform+"::"+x.output_type);
  return new Set(keys).size===keys.length && expected.every(x=>keys.includes(x.platform+"::"+x.output_type)) && items.every(x=>!x.companion);
}
export function ownerPhotoSetResumeType(notes, ideaType, requestType, fallback) {
  return /(?:^|\n)origin=prepare-to-review(?:\n|$)/i.test(String(notes||""))
    && String(ideaType||"").trim()==="Photo Set" && ["Photo Set","Carousel"].includes(String(requestType||"").trim())
    ? "Photo Set" : fallback;
}

export async function ownerPhotoSetReplanContext(env, current, idea, pick, {
  f, canonicalProductionPlatforms, item4AssetManifest, item4PlanHasVideo,
  item4ParseJson, autonomousHasUsableItem4Plan, airtableFetch, PRODUCTION_REQUEST_TABLE,
  outputRowsForProductionRequest, linkedRecordIds, productionNotesRevisionOpen, parseStudioProductionJob, HttpError, alignAutonomousDraftContentType,
}) {
  const type=ownerPhotoPrepareEvidence(idea,current,f,item4ParseJson)?"Photo Set":ownerPhotoSetResumeType(f(current,"Production_Notes"),f(idea,"Production_Content_Type"),f(current,"Master_Content_Type"),pick.content_type);
  if(type!=="Photo Set")return {current,ownerPhotoPlan:null,ownerPlanMismatch:false};
  const targets=canonicalProductionPlatforms(f(idea,"Production_Target_Platforms")||[]);
  const masters=item4AssetManifest(current);
  const ownerPhotoPlan=ownerPhotoSetPlan(type,targets.length?targets:canonicalProductionPlatforms(f(current,"Target_Platforms")||[]),masters.length,{hasVideo:item4PlanHasVideo(current,masters)});
  const plan=record=>String(f(record,"Studio_Output_Plan_JSON")||"");
  const ownerPlanMismatch=!ownerPhotoSetPlanMatches(item4ParseJson(plan(current),null)?.items,ownerPhotoPlan.expected)||!["Photo Set","Carousel"].includes(f(current,"Master_Content_Type"));
  if(ownerPlanMismatch){
    const latest=await airtableFetch(env,PRODUCTION_REQUEST_TABLE,current.id);
    const rows=await outputRowsForProductionRequest(env,current.id,{includeInactive:true});
    if(String(f(latest,"Request_Status")||"")!=="Draft"||
        linkedRecordIds(f(latest,"Promoted_Content_Item")).length||
        productionNotesRevisionOpen(f(latest,"Production_Notes"))||
        Object.keys(parseStudioProductionJob(latest)||{}).length||
        rows.some(row=>linkedRecordIds(f(row,"Platform_Output")).length)||
        plan(latest)!==plan(current))
      throw new HttpError(409,"Photo Set destination mismatch; existing production preserved for review");
    current=latest;
    if(!["Photo Set","Carousel"].includes(f(current,"Master_Content_Type"))){
      if(!ownerPhotoPrepareEvidence(idea,current,f,item4ParseJson))throw new HttpError(409,"Legacy master type requires matching original Prepare evidence");
      current=await alignAutonomousDraftContentType(env,current,"Photo Set");
    }
  }
  return {current,ownerPhotoPlan,ownerPlanMismatch};
}

const prepareMarker = value => /(?:^|\n)origin=prepare-to-review(?:\r?\n|$)/.test(String(value||""));
const recordIds = values => Array.isArray(values) && values.every(x=>typeof x==="string"&&/^rec[A-Za-z0-9]{14}$/.test(x)) && new Set(values).size===values.length ? values : [];
export function ownerPhotoPrepareMarked(idea, request, f) {
  return f(idea,"Production_Content_Type")==="Photo Set" &&
    prepareMarker(f(idea,"Production_Config_Notes")) && prepareMarker(f(request,"Production_Notes"));
}
// Recover only previously submitted owner-selected still packages. A note alone
// never authorizes an Explore candidate or permits a replacement selection.
export function ownerPhotoPrepareEvidence(idea, request, f, parseJson) {
  if (!idea?.id||!request?.id||!ownerPhotoPrepareMarked(idea,request,f))return false;
  if (!["Generated","Approved"].includes(f(idea,"Candidate_Status")) ||
      f(idea,"Studio_Production_Mode")==="manual" ||
      (f(idea,"Studio_Production_Source") && f(idea,"Studio_Production_Source")!=="idea") ||
      f(idea,"Test_Run_ID")||f(request,"Test_Run_ID")||!f(request,"Active") ||
      !["Draft","Ready"].includes(f(request,"Request_Status")) ||
      !["Photo Set","Carousel","Vertical Short Video"].includes(f(request,"Master_Content_Type")) ||
      f(request,"Studio_Master_Asset_Status")!=="Ready" ||
      f(idea,"Studio_Photo_Wait_Status")==="Waiting" ||
      (f(request,"Promoted_Content_Item")||[]).length ||
      (f(idea,"Content Items")||[]).length || f(idea,"Promoted_Content_Record_ID") ||
      /\[factory-revision/i.test(String(f(request,"Production_Notes")||"")))return false;
  const owner=recordIds(f(request,"Idea_Candidate"));
  if(owner.length!==1||owner[0]!==idea.id||recordIds(f(request,"Created_By")).length!==1)return false;
  const ids=recordIds(f(idea,"Studio_Matched_Media_Assets"));
  const masters=parseJson(f(request,"Studio_Master_Assets_JSON"),[]);
  const notesIds=recordIds((String(f(idea,"Production_Config_Notes")||"").match(/^media_asset_ids=([^\r\n]+)$/m)?.[1]||"").split(","));
  const targets=f(idea,"Production_Target_Platforms"), requestTargets=f(request,"Target_Platforms");
  return ids.length>=1&&ids.join(",")===notesIds.join(",")&&
    Number(f(request,"Studio_Master_Asset_Count"))===ids.length&&Array.isArray(masters)&&masters.length===ids.length&&
    masters.every((a,i)=>a.media_asset_record_id===ids[i]&&a.source==="library"&&a.media_kind==="photo"&&/^image\//.test(a.mime_type||"")&&a.google_drive_file_id)&&
    Array.isArray(targets)&&targets.length>0&&targets.every(p=>Object.hasOwn(ids.length===1?SINGLE_TYPES:PHOTO_TYPES,p))&&new Set(targets).size===targets.length&&
    Array.isArray(requestTargets)&&[...new Set(requestTargets)].sort().join(",")===[...targets].sort().join(",");
}
export async function enqueueOwnerPhotoPrepare(env, idea, request, {f,item4ParseJson,readyProductionEnqueue,firstLinkedRecordId,listSupabaseOpenProductionRequestsForIdea,HttpError}) {
  if(!ownerPhotoPrepareEvidence(idea,request,f,item4ParseJson))throw new HttpError(409,"Existing Photo Set preparation needs reconciliation; no new request created.");
  const canonical=await listSupabaseOpenProductionRequestsForIdea(env,idea.id);
  if(!Array.isArray(canonical)||canonical.length!==1||canonical[0].id!==request.id)
    throw new HttpError(409,"Photo Set preparation ownership requires reconciliation");
  const receipt=await readyProductionEnqueue(env.STUDIO_MEDIA,{ideaId:idea.id,profileId:firstLinkedRecordId(f(idea,"Content_Profile")),createdAt:f(idea,"Create_Date")||idea.createdTime||null});
  if(receipt.job?.production_request_id&&receipt.job.production_request_id!==request.id)throw new HttpError(409,"Existing preparation queue owns a different request");
  return receipt;
}

/** Fail closed at the last pre-I3 boundary. A prepared still selection may
 * never be submitted under a stale video master or destination plan. This
 * guard does not authorize promotion, change records, or reopen submitted work. */
// A prepared automatic draft can inherit the supported suggestions. Only
// accept that fallback when ownership and both saved destination sets agree.
function preparedPhotoTargets(idea, request, f) {
  const explicit=f(idea,"Production_Target_Platforms");
  if (explicit!=null && !(Array.isArray(explicit)&&!explicit.length)) return explicit;
  const links=recordIds(f(idea,"Production Requests")), owners=recordIds(f(request,"Idea_Candidate"));
  if (links.length!==1 || links[0]!==request.id || owners.length!==1 || owners[0]!==idea.id ||
      f(idea,"Studio_Production_Mode")!=="automatic" || f(idea,"Studio_Production_Source")!=="idea" ||
      f(idea,"Studio_Candidate_Manual_Selection")!==true || f(idea,"Asset_Sourcing_Mode")!=="existing" ||
      !["Generated","Approved"].includes(f(idea,"Candidate_Status")) ||
      f(idea,"Studio_Hold_At") || f(idea,"Test_Run_ID") || f(request,"Test_Run_ID") ||
      f(request,"Active")!==true || f(request,"Request_Status")!=="Draft" ||
      f(request,"Studio_Master_Asset_Status")!=="Ready" || f(request,"Promoted_Content_Item")?.length ||
      f(idea,"Content Items")?.length || f(idea,"Promoted_Content_Record_ID")) return null;
  const suggested=f(idea,"Suggested_Platforms"), targets=f(request,"Target_Platforms");
  if (!Array.isArray(suggested) || !suggested.every(p=>typeof p==="string") ||
      !Array.isArray(targets) || new Set(targets).size!==targets.length) return null;
  const expected=new Set(suggested.filter(p=>Object.hasOwn(PHOTO_TYPES,p)));
  return expected.size===targets.length && targets.every(p=>expected.has(p)) ? targets : null;
}

export function ownerPhotoPreparePromotionConflict(idea, request, rows, f, parseJson) {
  if (f(idea,"Production_Content_Type") !== "Photo Set" ||
      !prepareMarker(f(request,"Production_Notes"))) return null;
  if (!["Photo Set","Carousel"].includes(f(request,"Master_Content_Type")))
    return "Photo Set master differs from the saved Idea. Resume the existing Photo Set preparation before approving.";
  const masters=parseJson(f(request,"Studio_Master_Assets_JSON"),[]);
  if (!Array.isArray(masters)||!masters.length||masters.some(a=>a?.media_kind!=="photo"||!/^image\//.test(a?.mime_type||"")))
    return "Photo Set master photographs are not verified. Existing selection preserved.";
  let plan;
  try {
    plan=ownerPhotoSetPlan("Photo Set",preparedPhotoTargets(idea,request,f),masters.length);
  } catch {
    return "Photo Set target platforms need reconciliation. Existing selection preserved.";
  }
  const saved=parseJson(f(request,"Studio_Output_Plan_JSON"),null)?.items;
  const enabled=rows.filter(row=>Boolean(f(row,"Enabled"))).map(row=>({
    platform:f(row,"Platform"),output_type:f(row,"Output_Type"),
  }));
  if (!ownerPhotoSetPlanMatches(saved,plan.expected)||!ownerPhotoSetPlanMatches(enabled,plan.expected))
    return "Photo Set destinations differ from the saved Idea. Resume the existing Photo Set preparation before approving.";
  return null;
}
