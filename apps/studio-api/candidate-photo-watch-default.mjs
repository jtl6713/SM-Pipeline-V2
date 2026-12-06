// Suggestion-only discovery: independent of lifecycle/production admission.
// New defaults are applied only at verified insert boundaries, never on edits.
const PHOTO_TYPES = new Set(["Carousel","Photo Set","Feed Post"]);
const EDITABLE = new Set(["Generated","Sent for Review","Tune Requested","On Hold"]);
const str = v => String(v ?? "").trim();
const arr = v => Array.isArray(v) ? v : [];
export function candidatePhotoWatchEligible(fields = {}, source = fields.Studio_Production_Source) {
  if (fields.Studio_Selected_VO_Pending?.status === "queued") return false;
  if (!EDITABLE.has(str(fields.Candidate_Status)) || fields.Promoted_Content_Record_ID ||
      arr(fields["Content Items"]).length || arr(fields["Production Requests"]).length ||
      arr(fields.Production_Request).length || (source && source !== "idea")) return false;
  const notes = [fields.Candidate_Title,fields.Idea_Summary,fields.Required_Assets,fields.Production_Config_Notes,...arr(fields.Required_Asset_Checklist)].map(str).join("\n");
  if (/\[story-first|\[automatic-ez-|origin\s*=\s*(?:az-finished-video|scripted-short|vibe-cut)|ez-input\s*=\s*vibe-cut/i.test(notes)) return false;
  const type=str(fields.Production_Content_Type);
  if (type === "Longform Video") return false;
  if (PHOTO_TYPES.has(type)) return true;
  if (type === "Vertical Short Video") return ["Waiting","Needs new media"].includes(str(fields.Studio_Photo_Wait_Status));
  return !type && (str(fields.Asset_Readiness)==="Needs new media" ||
    /shining beyond downtown|no (?:pre)?existing[- ]library (?:dependencies|assets|photos)|new (?:original|authentic) (?:photos|images) only/i.test(notes));
}
export function newCandidatePhotoWatch(fields = {}, {creating=false,existing=false,source,now=new Date().toISOString()}={}) {
  if (!creating || existing || fields.Test_Run_ID || Object.hasOwn(fields,"Studio_Candidate_Photo_Watch") ||
      !candidatePhotoWatchEligible(fields,source)) return null;
  return {enabled:true,started_at:now,last_scan_at:null,status:"waiting",match_ids:[]};
}
