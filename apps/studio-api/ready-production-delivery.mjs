// Extracted ready-production ownership checks; dependencies are supplied by
// the existing dispatcher, not a new queue or authority.
import { selectedVoDeliveryIdentity, selectedVoDeliveryRequestMatches, selectedVoReady } from "./selected-voiceover-intake.mjs";
import { readyProductionBindSelectedPhotoClaim, readyProductionFinishClaim } from "./ready-production-queue.mjs";

export async function resolveReadyProductionRequest(env, idea, {f, linkedRecordIds, listSupabaseOpenProductionRequestsForIdea, HttpError, automaticEzIdeaKind, airtableFetch, PRODUCTION_REQUEST_TABLE}) {
  let ids = linkedRecordIds(f(idea, "Production Requests"));
  const selectedPhotoIdentity=selectedVoDeliveryIdentity(idea.fields);
  if(selectedPhotoIdentity) {
    const canonical=await listSupabaseOpenProductionRequestsForIdea(env,idea.id);
    if(!Array.isArray(canonical)) throw new HttpError(503,"Selected-photo request ownership unavailable");
    if(canonical.length!==1 || canonical[0].id!==selectedPhotoIdentity.production_request_id || ids.some(id=>id!==canonical[0].id))
      throw new HttpError(409,"Selected-photo request ownership requires reconciliation");
    ids=[canonical[0].id];
  } else if(automaticEzIdeaKind(idea)) {
    const canonical=await listSupabaseOpenProductionRequestsForIdea(env,idea.id);
    if(!Array.isArray(canonical)||canonical.length>1||ids.some(id=>id!==canonical[0]?.id))
      throw new HttpError(409,"Automatic EZ request ownership requires reconciliation");
    ids=canonical.map(row=>row.id);
  }
  // Phase 6 SoR: Idea reciprocal bag is often empty. Fall back to
  // production_requests.idea_candidate_id before treating this as "no request".
  if (!ids.length && idea?.id) {
    const fromFk = await listSupabaseOpenProductionRequestsForIdea(env, idea.id).catch(() => null);
    if (Array.isArray(fromFk) && fromFk.length) {
      ids = fromFk.map((row) => row.id).filter(Boolean);
    }
  }
  if (!ids.length) return null;
  // Fail closed if any linked row cannot be read so a transient read failure
  // cannot mint a duplicate request.
  const rows = await Promise.all(ids.map((id) => airtableFetch(env, PRODUCTION_REQUEST_TABLE, id)));
  const candidates = rows.filter((row) => {
    if (!row?.id || !f(row, "Active")) return false;
    if (!linkedRecordIds(f(row, "Idea_Candidate")).includes(idea.id)) return false;
    return ["Draft", "Ready", "Submitted", "Promoted"].includes(String(f(row, "Request_Status") || "").trim());
  });
  const order = { Promoted: 4, Submitted: 3, Ready: 2, Draft: 1 };
  return candidates.sort((left, right) => {
    const status = (order[String(f(right, "Request_Status") || "").trim()] || 0)
      - (order[String(f(left, "Request_Status") || "").trim()] || 0);
    if (status) return status;
    return Date.parse(f(right, "Created_At") || right.createdTime || "")
      - Date.parse(f(left, "Created_At") || left.createdTime || "");
  })[0] || null;
}


export async function verifyReadyProductionDelivery(env, idea, lease, {f, firstLinkedRecordId, readyProductionRequestForIdea, timedScriptFromNotes, item4AssetManifest}) {
  const selectedPhotoIdentity=selectedVoDeliveryIdentity(idea.fields);
  const blockSelectedPhoto = async () => ({blocked:true, result:await readyProductionFinishClaim(env.STUDIO_MEDIA,lease,{
    status:"blocked",stage:"selected_vo_delivery_identity_unverified",completed_reason:"selected_vo_delivery_identity_unverified",
  })});
  if (lease.job.selected_photo_revision!==undefined && (!selectedPhotoIdentity ||
      lease.job.selected_photo_revision!==selectedPhotoIdentity.selection_revision ||
      lease.job.production_request_id!==selectedPhotoIdentity.production_request_id))
    return blockSelectedPhoto();
  let requestRecord = await readyProductionRequestForIdea(env, idea);
  if (selectedPhotoIdentity) {
    const profileId=firstLinkedRecordId(f(idea,"Content_Profile"));
    if (!profileId || !selectedVoDeliveryRequestMatches(idea.fields,requestRecord) ||
        (lease.job.profile_id && lease.job.profile_id!==profileId) ||
        (lease.job.production_request_id && lease.job.production_request_id!==requestRecord.id))
      return blockSelectedPhoto();
    if (String(f(requestRecord,"Request_Status")||"").trim()!=="Promoted" &&
        !selectedVoReady(idea,requestRecord,timedScriptFromNotes(f(requestRecord,"Production_Notes")),item4AssetManifest(requestRecord)))
      return blockSelectedPhoto();
    await readyProductionBindSelectedPhotoClaim(env.STUDIO_MEDIA,lease,selectedPhotoIdentity,profileId);
  }
  return {blocked:false,requestRecord};
}
