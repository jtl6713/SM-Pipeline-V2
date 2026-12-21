import { candidateMediaEligible, candidateMediaIds } from "./idea-candidate-media.mjs";

const recordId = /^rec[A-Za-z0-9]{14}$/;
const revisionId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const fail = message => Object.assign(new Error(message), { status: 409 });
const list = value => Array.isArray(value) ? value : [];
export const SELECTED_VO_MARKER = "[selected-vo-intake.1]";
export const SELECTED_VO_MIN = 2;
export const SELECTED_VO_MAX = 10;

function selectedVoOrdinaryScope(fields = {}) {
  return !fields.Studio_Hold_At
    && !fields.Test_Run_ID
    && fields.Studio_Production_Mode !== "manual"
    && (!fields.Studio_Production_Source || fields.Studio_Production_Source === "idea")
    && ["", "Not Needed"].includes(String(fields.Studio_Photo_Wait_Status || ""))
    && !/origin\s*=\s*(?:az-finished-video|finished-video|scripted-short|story-first|vibe-cut)|\[story-first|\[automatic-ez-/i.test(
      [fields.Idea_Summary, fields.Production_Config_Notes, fields.Production_Notes].join("\n"));
}
export function selectedVoCandidate(fields = {}) {
  return candidateMediaEligible(fields) && fields.Candidate_Status !== "On Hold" && selectedVoOrdinaryScope(fields);
}
export function selectedVoAccepted(fields = {}) {
  const receipt = fields.Studio_Selected_VO_Receipt;
  return fields.Candidate_Status === "Approved" && selectedVoOrdinaryScope(fields) &&
    !fields.Promoted_Content_Record_ID && !list(fields["Content Items"]).length &&
    receipt?.schema === "studio.selected-vo.1" && recordId.test(String(receipt.request_id || "")) &&
    recordId.test(String(receipt.actor_id || "")) && Number.isFinite(Date.parse(receipt.accepted_at || ""));
}
export function hasSelectedVoMarker(notes) {
  return String(notes || "").split(/\r?\n/).some(line => line.trim().startsWith(SELECTED_VO_MARKER + " "));
}
export function selectedVoAcceptedMarker(fields, notes, requestId) {
  if (!selectedVoAccepted(fields)) return false;
  const ids = candidateMediaIds(fields);
  const receipt = fields.Studio_Selected_VO_Receipt;
  if (receipt.request_id !== requestId || !Array.isArray(receipt.selected_ids) ||
      receipt.selected_ids.join(",") !== ids.join(",")) return false;
  try { exactSelectedVoIds(fields, ids); } catch { return false; }
  return selectedVoMarkerMatches(notes, ids) && selectedVoRevisionMatches(notes, receipt.selection_revision);
}
export function exactSelectedVoIds(fields, requested) {
  const saved = candidateMediaIds(fields);
  if (!Array.isArray(requested) || requested.length < SELECTED_VO_MIN || requested.length > SELECTED_VO_MAX ||
      requested.some(id => typeof id !== "string" || !recordId.test(id)) ||
      new Set(requested).size !== requested.length || saved.length !== requested.length ||
      !saved.every(id => requested.includes(id)))
    throw fail("Save 2–10 assigned photos in Manage, then reopen the Idea. Studio will use exactly that selection.");
  return saved;
}
export function selectedVoMarker(ids) {
  return SELECTED_VO_MARKER + " " + ids.join(",");
}
export function selectedVoMarkerMatches(notes, ids) {
  return String(notes || "").split(/\r?\n/).some(line => line.trim() === selectedVoMarker(ids));
}
// The existing intent UUID becomes the immutable selected-photo revision for
// new jobs; legacy requests have no revision and retain their existing contract.
export function selectedVoRevisionMarker(revision) {
  if (!revisionId.test(String(revision || ""))) throw fail("Invalid selected-photo revision.");
  return "[selected-vo-revision.1] " + revision;
}
export function selectedVoRevisionMatches(notes, revision) {
  const markers = String(notes || "").split(/\r?\n/).filter(line => line.trim().startsWith("[selected-vo-revision.1]"));
  if (revision === undefined) return markers.length === 0; // only genuinely legacy drafts
  if (!revisionId.test(String(revision || ""))) return false;
  return markers.length === 1 && markers[0].trim() === selectedVoRevisionMarker(revision);
}
export function selectedVoSceneIdsMatch(timeline, ids, ordered = false) {
  const actual = list(timeline?.segments).map(segment => String(segment?.asset_id || ""));
  return actual.length === ids.length && new Set(actual).size === actual.length &&
    actual.every((id,i) => ordered ? id === ids[i] : ids.includes(id));
}
export function selectedVoManifestMatches(assets, ids) {
  const actual = list(assets);
  return actual.length === ids.length && actual.every((asset, i) =>
    asset?.media_asset_record_id === ids[i] &&
    Boolean(String(asset?.google_drive_file_id || "").trim()) &&
    asset?.media_kind !== "video");
}

/** Recheck the exact accepted request, narration scenes and ordered prepared masters. */
export function selectedVoDeliveryIdentity(fields = {}) {
  const receipt=fields.Studio_Selected_VO_Receipt;
  if (receipt?.selection_revision===undefined) return null;
  if (receipt.schema!=="studio.selected-vo.1" || !revisionId.test(String(receipt.selection_revision||"")) ||
      !recordId.test(String(receipt.request_id||"")) || !recordId.test(String(receipt.actor_id||"")) ||
      !Number.isFinite(Date.parse(receipt.accepted_at||"")) || !Array.isArray(receipt.selected_ids) ||
      receipt.selected_ids.length<SELECTED_VO_MIN || receipt.selected_ids.length>SELECTED_VO_MAX ||
      receipt.selected_ids.some(id=>!recordId.test(id)) || new Set(receipt.selected_ids).size!==receipt.selected_ids.length)
    throw fail("Selected-photo delivery identity is unverified.");
  return {selection_revision:receipt.selection_revision,production_request_id:receipt.request_id};
}
export function selectedVoDeliveryRequestMatches(fields,request) {
  const identity=selectedVoDeliveryIdentity(fields);
  if (!identity) return false;
  const notes=request?.fields?.Production_Notes;
  return request?.id===identity.production_request_id &&
    selectedVoRevisionMatches(notes,identity.selection_revision) &&
    selectedVoMarkerMatches(notes,fields.Studio_Selected_VO_Receipt.selected_ids);
}
export function selectedVoReady(idea, request, timeline, manifest) {
  const fields = idea?.fields || {};
  const ids = candidateMediaIds(fields);
  if(fields.Candidate_Status==="Promoted")return selectedVoCommittedReady(idea,request,timeline,manifest);
  return selectedVoAcceptedMarker(fields, request?.fields?.Production_Notes, request?.id)
    && selectedVoSceneIdsMatch(timeline, ids, fields.Studio_Selected_VO_Receipt?.selection_revision !== undefined)
    && selectedVoManifestMatches(manifest, timeline.segments.map(segment => segment.asset_id));
}

// Only for the existing finalizer. This is not authority to start intake.
export function selectedVoCommittedReady(idea,request,timeline,manifest){
 const i=idea?.fields||{},r=request?.fields||{},parent=i.Promoted_Content_Record_ID;
 if(i.Candidate_Status!=="Promoted" || !recordId.test(parent||"") ||
    !Array.isArray(i["Content Items"]) || i["Content Items"].length!==1 || i["Content Items"][0]!==parent ||
    !selectedVoOrdinaryScope(i) || i.Studio_Production_Mode!=="automatic" || i.Studio_Production_Source!=="idea" ||
    i.Studio_Selected_VO_Pending || r.Request_Status!=="Submitted" || r.Active!==true || r.Test_Run_ID ||
    !recordId.test(idea.id||"") || !Array.isArray(r.Idea_Candidate) || r.Idea_Candidate.length!==1 ||
    r.Idea_Candidate[0]!==idea.id || !selectedVoDeliveryRequestMatches(i,request))return false;
 const ids=candidateMediaIds(i);
 return ids.join(",")===i.Studio_Selected_VO_Receipt.selected_ids.join(",") &&
   selectedVoSceneIdsMatch(timeline,ids,true) && selectedVoManifestMatches(manifest,ids);
}
