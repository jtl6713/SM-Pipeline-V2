import { scopedIdeaModeTransitionEnabled } from "./production-mode-capture.mjs";
const id = value => /^rec[A-Za-z0-9]{14}$/.test(String(value || ""));
const revision = value => typeof value === "string" && value.length <= 64 && Number.isFinite(Date.parse(value));
const ordinaryTypes = new Set(["Carousel", "Photo Set", "Feed Post", "Vertical Short Video", "Longform Video"]);
const editable = new Set(["Generated", "Sent for Review", "Tune Requested", "On Hold"]);
const active = new Set(["queued","retry_wait","running","awaiting_review"]);
export function ideaModeTransitionEnabled(env, auth) {
  // Existing, unlinked Ideas are independent of the global Production editor cutover.
  return scopedIdeaModeTransitionEnabled(env) &&
    auth?.permissions?.ideas_edit === true && auth?.permissions?.production_configure === true;
}
export function modeTransitionInput(body) {
  if (!body || Object.keys(body).some(k => !["content_profile_id","production_mode","expected_revision"].includes(k)) ||
      !id(body.content_profile_id) || !["manual","automatic"].includes(body.production_mode) || !revision(body.expected_revision))
    throw new Error("Exact profile, mode and current Idea revision are required");
  return {profileId:body.content_profile_id,mode:body.production_mode,revision:body.expected_revision};
}
export function ordinaryModeChoiceEligible(fields, mode) {
  if (!fields || !editable.has(fields.Candidate_Status) ||
      (fields.Studio_Production_Source && fields.Studio_Production_Source !== "idea") ||
      fields.Test_Run_ID || fields.Promoted_Content_Record_ID ||
      ["Content Items","Production Requests","Production_Request"].some(k => Array.isArray(fields[k]) ? fields[k].length : Boolean(fields[k])))
    return false;
  const text = [fields.Idea_Summary, fields.Production_Config_Notes, fields.Production_Notes].join("\n");
  if (/\[story-first|\[vibe-cut\]|\[automatic-ez-|(?:origin|ez-input)\s*=\s*(?:az-finished-video|finished-video|scripted-short|story-first|vibe-cut)/i.test(text)) return false;
  if (!ordinaryTypes.has(fields.Production_Content_Type) && !(mode==="manual" && fields.Candidate_Status==="On Hold" && fields.Asset_Readiness==="Needs new media")) return false;
  // A production-mode change is never a hold release or an acceptance action.
  // Historical media acquisition status is not a routing preference; admission still qualifies assets.
  if (mode==="automatic" && (fields.Candidate_Status==="On Hold" ||
      fields.Studio_Hold_At ||
      /new (?:original|authentic) (?:photos|images) only|shining beyond downtown/i.test(text))) return false;
  return true;
}
export function modeTransitionJobIdle(job) {
  return !job || (!active.has(job.status) && !job.owner &&
    ["completed","blocked","cancelled"].includes(job.status));
}
export async function transitionIdeaMode({input,ideaId,actor,load,claim,renew,release,readJob,commit,token}) {
  if (!id(ideaId) || !id(actor) || !token) throw Error("Exact transition identity required");
  const lease=await claim(ideaId,token);
  if (!lease?.admitted) throw Error("Production admission busy or unavailable; refresh and retry");
  try {
    const row=await load(ideaId);
    if (row?.id!==ideaId || row.fields?.Content_Profile?.length!==1 ||
        row.fields.Content_Profile[0]!==input.profileId ||
        row.revision!==input.revision || !ordinaryModeChoiceEligible(row.fields,input.mode))
      throw Error("Idea changed or is not eligible for this production mode");
    if (!modeTransitionJobIdle(await readJob(ideaId))) throw Error("Idea has active production work");
    if (!(await renew(ideaId,token))?.admitted) throw Error("Production admission lease lost");
    const receipt=await commit({ideaId,actor,...input});
    if (receipt?.idea_id!==ideaId || receipt.profile_id!==input.profileId ||
        receipt.production_mode!==input.mode || !revision(receipt.revision) ||
        !receipt.audit_id) throw Error("Mode change receipt not verified; refresh before retry");
    return receipt;
  } finally {
    await release(ideaId,token).catch(()=>{});
  }
}
