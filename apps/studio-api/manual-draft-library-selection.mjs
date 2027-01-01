// Explicit operator curation only. Existing editable Draft masters are the source
// of truth. Never create a request, release a hold or arm Production here.
const list = value => Array.isArray(value) ? value : [];
const text = value => String(value ?? "").trim();
const validId = value => typeof value === "string" && /^rec[A-Za-z0-9]+$/.test(value);
export const sameManualMediaIds = (a, b) => Array.isArray(a) && Array.isArray(b) &&
  a.length === b.length && a.every((value, index) => value === b[index]);
export function manualDraftMediaIds(assets) {
  return list(assets).map(asset => text(asset?.media_asset_record_id));
}
export function manualDraftSelectionInput(payload) {
  const scope = payload?.manual_idea_selection;
  if (!scope || !validId(scope.idea_id) || !validId(scope.profile_id) ||
      !Array.isArray(payload.media_asset_ids) || !Array.isArray(scope.expected_media_ids))
    throw new Error("Invalid manual draft selection");
  for (const ids of [payload.media_asset_ids, scope.expected_media_ids]) {
    if (ids.length > 50 || ids.some(id => !validId(id)) || new Set(ids).size !== ids.length)
      throw new Error("Choose up to 50 distinct library items");
  }
  return { ideaId: scope.idea_id, profileId: scope.profile_id,
    selected: payload.media_asset_ids, expected: scope.expected_media_ids,
    expectedHoldAt: typeof payload.expected_hold_at === "string" ? payload.expected_hold_at : "" };
}
export function heldAutomaticIdea(fields) {
  return fields?.Studio_Production_Mode === "automatic" && fields.Studio_Production_Source === "idea" &&
    fields.Candidate_Status === "On Hold" && Boolean(text(fields.Studio_Hold_At));
}
export function automaticDraftPhoto(asset) {
  return ["idea_photo_wait", "library"].includes(asset?.source) && asset?.media_kind === "photo" &&
    /^image\//i.test(text(asset?.mime_type)) && Boolean(text(asset?.google_drive_file_id)) && !asset.r2_key;
}
export function heldAutomaticSelectionReceipt(idea, requestId, ids, now = new Date().toISOString(), allowLowQuality = false) {
  const min = Math.max(1, Number(idea.Production_Carousel_Slide_Count_Min) || 1);
  const max = Math.max(min, Number(idea.Production_Carousel_Slide_Count_Max) || min);
  const ready = ids.length >= min && ids.length <= Math.max(max, 10) &&
    (idea.Production_Carousel_Slide_Count_Mode !== "Exact" || ids.length === Number(idea.Production_Carousel_Slide_Count));
  return { source: "held_operator_selection", request_id: requestId, hold_at: idea.Studio_Hold_At,
    action: ready ? "ready" : "wait", allow_low_quality: allowLowQuality === true, selected: ids.map(id => ({id, confidence:"operator"})), evaluated_at: now };
}
export function operatorSelectionMarker(idea) {
  let receipt;
  try { receipt = typeof idea?.Studio_Photo_Match_JSON === "string" ? JSON.parse(idea.Studio_Photo_Match_JSON) : idea?.Studio_Photo_Match_JSON; }
  catch { return null; }
  return receipt?.source === "held_operator_selection" ? receipt : null;
}
export function heldOperatorSelection(idea, masters = null) {
  if (idea?.Studio_Production_Mode !== "automatic" || idea.Studio_Production_Source !== "idea" ||
      idea.Studio_Candidate_Manual_Selection !== true) return null;
  const receipt = operatorSelectionMarker(idea);
  const ids = list(idea.Studio_Matched_Media_Assets);
  const links = [...new Set([...list(idea["Production Requests"]), ...list(idea.Production_Request)])];
  if (receipt?.source !== "held_operator_selection" || !validId(receipt.request_id) ||
      !text(receipt.hold_at) || !sameManualMediaIds(links,[receipt.request_id]) ||
      !["ready","wait"].includes(receipt.action) || !sameManualMediaIds(list(receipt.selected).map(x=>x?.id),ids) ||
      list(receipt.selected).some(x=>x?.confidence!=="operator") ||
      ids.some(id=>!validId(id)) || new Set(ids).size!==ids.length ||
      (masters !== null && (!sameManualMediaIds(manualDraftMediaIds(masters),ids) || !list(masters).every(automaticDraftPhoto)))) return null;
  return receipt;
}
export function assertManualDraftOwner(idea, request, assets, scope) {
  const i = idea?.fields || {}, r = request?.fields || {};
  const requestLinks = [...new Set([...list(i["Production Requests"]), ...list(i.Production_Request)])];
  const heldAuto = heldAutomaticIdea(i) && text(i.Studio_Hold_At) === text(scope.expectedHoldAt) &&
    /(?:^|\n)origin=autonomous(?:\r?\n|$)/.test(text(r.Production_Notes));
  if (idea?.id !== scope.ideaId || !sameManualMediaIds(list(i.Content_Profile), [scope.profileId]) ||
      !sameManualMediaIds(requestLinks, [request?.id]) || !sameManualMediaIds(list(r.Idea_Candidate), [idea.id]) ||
      (i.Studio_Production_Mode !== "manual" && !heldAuto) || i.Studio_Production_Source !== "idea" ||
      !["Generated", "Tune Requested", "Rejected", "On Hold"].includes(i.Candidate_Status) ||
      i.Promoted_Content_Record_ID || list(i["Content Items"]).length ||
      ["queued", "blocked"].includes(i.Studio_Selected_VO_Pending?.status) ||
      i.Test_Run_ID || r.Test_Run_ID || r.Request_Status !== "Draft" || r.Active !== true ||
      r.Submitted_At || list(r.Promoted_Content_Item).length ||
      /\[timed-script\]|\[factory-revision|ez-input=vibe-cut|finished.video/i.test(text(r.Production_Notes)) ||
      /\[story-first|\[automatic-ez/i.test(text(i.Production_Config_Notes)))
    throw new Error("The exact Manual Production draft is no longer editable. Reopen Manage.");
  const current = manualDraftMediaIds(assets);
  if (current.length > 50 || current.some(id => !validId(id)) || new Set(current).size !== current.length ||
      list(assets).some(a => !a?.google_drive_file_id || a.r2_key || /^studio_ai/i.test(text(a.source))) ||
      (heldAuto && !list(assets).every(automaticDraftPhoto)))
    throw new Error("This draft has non-library, incomplete, or ambiguous masters. Use the Production editor.");
  if (!sameManualMediaIds(current, scope.expected) && !sameManualMediaIds(current, scope.selected))
    throw new Error("The draft images changed. Reopen Manage before saving.");
  return current;
}
export function exactManualDraftManifest(existing, appended, selected) {
  const byId = new Map([...existing, ...appended].map(asset => [asset.media_asset_record_id, asset]));
  if (selected.some(id => !byId.has(id))) throw new Error("Not all checked images passed validation; no images were removed.");
  // Preserve all retained source metadata, including ID, crop and timing.
  return selected.map((id, index) => ({ ...byId.get(id), order: index + 1 }));
}
