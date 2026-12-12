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
  outputRowsForProductionRequest, linkedRecordIds, productionNotesRevisionOpen, parseStudioProductionJob, HttpError,
}) {
  const type=ownerPhotoSetResumeType(f(current,"Production_Notes"),f(idea,"Production_Content_Type"),f(current,"Master_Content_Type"),pick.content_type);
  if(type!=="Photo Set")return {current,ownerPhotoPlan:null,ownerPlanMismatch:false};
  const targets=canonicalProductionPlatforms(f(idea,"Production_Target_Platforms")||[]);
  const masters=item4AssetManifest(current);
  const ownerPhotoPlan=ownerPhotoSetPlan(type,targets.length?targets:canonicalProductionPlatforms(f(current,"Target_Platforms")||[]),masters.length,{hasVideo:item4PlanHasVideo(current,masters)});
  const plan=record=>String(f(record,"Studio_Output_Plan_JSON")||"");
  const ownerPlanMismatch=!ownerPhotoSetPlanMatches(item4ParseJson(plan(current),null)?.items,ownerPhotoPlan.expected);
  if(ownerPlanMismatch&&autonomousHasUsableItem4Plan(current)){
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
  }
  return {current,ownerPhotoPlan,ownerPlanMismatch};
}
