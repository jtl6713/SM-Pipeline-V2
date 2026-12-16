// Ordinary automatic photo-wait drafts are distinct from operator-selected,
// accepted EZ, Vibe Cut, story-first and finished-file workflows.
import { acquisitionPhotoLocationMatches, ideaManagePhotoPauseActive, productionPhotoWaitAutoOff } from "./idea-photo-wait.mjs";
import { autonomousItem4Platforms, autonomousPlanOverrides, autonomousPlanExtras } from "./autonomous-produce.mjs";
import { ownerPhotoSetPlan, ownerPhotoSetPlanMatches } from "./owner-photo-set-plan-4522.mjs";

const list = value => Array.isArray(value) ? value : [];
const text = value => String(value ?? "").trim();
const stillTypes = new Set(["Feed Post", "Carousel", "Photo Set"]);
const same = (a,b) => a.length === b.length && a.every((v,i) => v === b[i]);

export function ordinaryPhotoReadyDraft(idea, request, masters) {
  return idea?.Studio_Production_Mode === "automatic" &&
    idea?.Studio_Production_Source === "idea" &&
    /(?:^|\n)origin=autonomous(?:\r?\n|$)/.test(text(request?.Production_Notes)) &&
    list(masters).some(a => a?.source === "idea_photo_wait");
}

export function photoReadyDraftEvidence(idea, request, masters, {ideaId, now = Date.now()} = {}) {
  if (!ordinaryPhotoReadyDraft(idea,request,masters)) return null;
  if (idea.Studio_Photo_Wait_Status !== "Ready") throw new Error("Photo-ready automatic draft is not ready for production");
  if (!["Generated","Approved"].includes(idea.Candidate_Status) || idea.Studio_Hold_At ||
      idea.Test_Run_ID || request.Test_Run_ID || !request.Active ||
      !["Draft","Ready"].includes(request.Request_Status) ||
      idea.Promoted_Content_Record_ID || list(idea["Content Items"]).length ||
      list(request.Promoted_Content_Item).length ||
      !same(list(request.Idea_Candidate),[ideaId]) ||
      productionPhotoWaitAutoOff(request.Production_Notes) ||
      ideaManagePhotoPauseActive(idea.Production_Config_Notes,now) ||
      /\[factory-revision/i.test(text(request.Production_Notes))) {
    throw new Error("Photo-ready automatic draft is held, changed, or not editable");
  }
  const ids = list(idea.Studio_Matched_Media_Assets);
  const assets = list(masters);
  const min = Math.max(1,Number(idea.Production_Carousel_Slide_Count_Min)||1);
  const max = Math.max(min,Number(idea.Production_Carousel_Slide_Count_Max)||min);
  if (ids.length<min || ids.length>max || new Set(ids).size!==ids.length ||
      !same(ids,assets.map(a=>a?.media_asset_record_id)) ||
      assets.some(a=>a?.source!=="idea_photo_wait" || a?.media_kind!=="photo" ||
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
  const platforms = autonomousItem4Platforms(explicit.length?explicit:list(idea.Suggested_Platforms),{fallback:!explicit.length});
  if (!platforms.length || (explicit.length && platforms.length!==explicit.length))
    throw new Error("Photo-ready production destinations require configuration");
  return {ids,type,platforms,still:stillTypes.has(type)};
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

export function verifyPhotoReadyCatalog(route,ideaFields,assets,profileId,rejectReason) {
  if (!route || !profileId || typeof rejectReason!=="function" || assets.length!==route.ids.length)
    throw new Error("Photo-ready catalog evidence unavailable");
  for (let i=0;i<route.ids.length;i++) {
    const asset=assets[i],fields=asset?.fields||{};
    if(asset?.id!==route.ids[i] || !same(list(fields.Content_Profile),[profileId]) ||
       rejectReason(asset) || !acquisitionPhotoLocationMatches(ideaFields,fields))
      throw new Error("Photo-ready media needs correction: "+route.ids[i]);
  }
  return true;
}
