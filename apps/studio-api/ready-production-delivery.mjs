// Extracted ready-production ownership checks; dependencies are supplied by
// the existing dispatcher, not a new queue or authority.
import { selectedVoCommittedReady, selectedVoDeliveryIdentity, selectedVoDeliveryRequestMatches, selectedVoReady } from "./selected-voiceover-intake.mjs";
import { readyProductionBindSelectedPhotoClaim, readyProductionFinishClaim } from "./ready-production-queue.mjs";
import { autonomousLibraryRecoveryEvidence } from "./autonomous-produce.mjs";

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
  } else if (f(idea, "Studio_Production_Mode") === "automatic" &&
      f(idea, "Studio_Production_Source") === "idea") {
    // Ordinary automatic admission must distinguish verified absence from an
    // unavailable canonical ownership read, even with a reciprocal link.
    const canonical = await listSupabaseOpenProductionRequestsForIdea(env, idea.id).catch(() => null);
    if (!Array.isArray(canonical)) throw new HttpError(503, "Automatic Idea canonical request ownership unavailable");
    if (canonical.length > 1 || canonical.some(row => !/^rec[A-Za-z0-9]{14}$/.test(String(row?.id || ""))) ||
        ids.some(id => id !== canonical[0]?.id))
      throw new HttpError(409, "Automatic Idea canonical request ownership requires reconciliation");
    if (!canonical.length) return null;
    const request = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, canonical[0].id);
    if (request?.id !== canonical[0].id || !f(request, "Active") ||
        !linkedRecordIds(f(request, "Idea_Candidate")).includes(idea.id) ||
        !["Draft", "Ready", "Submitted", "Promoted"].includes(String(f(request, "Request_Status") || "").trim()))
      throw new HttpError(409, "Automatic Idea canonical request readback requires reconciliation");
    return request;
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
        !selectedVoReady(idea,requestRecord,timedScriptFromNotes(f(requestRecord,"Production_Notes")),item4AssetManifest(requestRecord)) &&
        !selectedVoCommittedReady(idea,requestRecord,timedScriptFromNotes(f(requestRecord,"Production_Notes")),item4AssetManifest(requestRecord)))
      return blockSelectedPhoto();
    await readyProductionBindSelectedPhotoClaim(env.STUDIO_MEDIA,lease,selectedPhotoIdentity,profileId);
  }
  return {blocked:false,requestRecord};
}

export async function recoverExistingAutomaticLibrary(env,idea,requestRecord,lease,{f,listSupabaseOpenProductionRequestsForIdea,airtableFetch,STUDIO_IDEA_PROFILE_TABLE_ID,PRODUCTION_REQUEST_TABLE,HttpError,item4ResumePendingVariants}) {
  // Existing machine-created library work is recovered only under the
  // dispatcher claim and the canonical one-request ownership check.
  const libraryRecovery=autonomousLibraryRecoveryEvidence(idea,requestRecord);
  if(libraryRecovery){
    const canonical=await listSupabaseOpenProductionRequestsForIdea(env,idea.id);
    if(!Array.isArray(canonical)||canonical.length!==1||canonical[0].id!==requestRecord.id)
      throw new HttpError(409,"Automatic library request ownership requires reconciliation");
    const profile=await airtableFetch(env,STUDIO_IDEA_PROFILE_TABLE_ID,libraryRecovery.profile_id);
    if(!f(profile,"Active")||!f(profile,"Autonomous_Produce_Enabled"))
      return {blocked:true,result:await readyProductionFinishClaim(env.STUDIO_MEDIA,lease,{status:"blocked",stage:"profile_auto_produce_disabled",completed_reason:"profile_auto_produce_disabled",production_request_id:requestRecord.id})};
    requestRecord=await airtableFetch(env,PRODUCTION_REQUEST_TABLE,requestRecord.id);
    const freshIdea=await airtableFetch(env,env.AIRTABLE_IDEA_TABLE_ID,idea.id);
    const fresh=autonomousLibraryRecoveryEvidence(freshIdea,requestRecord);
    if(!fresh||fresh.request_id!==libraryRecovery.request_id||
       fresh.asset_ids.join(",")!==libraryRecovery.asset_ids.join(","))
      throw new HttpError(409,"Automatic library recovery evidence changed");
    if(fresh.orphan){
      // Restore only the machine provenance from the canonical Idea. The
      // exact obsolete deferral note is not a human approval or revision.
      await airtableFetch(env,PRODUCTION_REQUEST_TABLE,requestRecord.id,{
        method:"PATCH",body:JSON.stringify({fields:{Production_Notes:"origin=autonomous cited_trend=library\n\nIdea creative direction (human-authored; never an asset authorization):\n"+String(f(freshIdea,"Idea_Summary")||"")},typecast:true})
      });
      requestRecord=await airtableFetch(env,PRODUCTION_REQUEST_TABLE,requestRecord.id);
      if(!autonomousLibraryRecoveryEvidence(freshIdea,requestRecord))
        throw new HttpError(409,"Automatic library provenance readback unverified");
    }
    if(["Preparing","Error"].includes(String(f(requestRecord,"Studio_Variant_Status")||""))){
      await item4ResumePendingVariants(env,requestRecord.id,requestRecord);
      requestRecord=await airtableFetch(env,PRODUCTION_REQUEST_TABLE,requestRecord.id);
    }
  }
  return {blocked:false,requestRecord,libraryRecovery};
}

export async function reconcileAutonomousPlanOutputSpilloverImpl(env, requestRecord, {f,productionNotesRevisionOpen,outputRowsForProductionRequest,airtableFetch,PRODUCTION_REQUEST_TABLE,linkedRecordIds,autonomousPlanOutputSpilloverRepair,item4ParseJson,PRODUCTION_REQUEST_OUTPUT_TABLE,HttpError}) {
  const note = String(f(requestRecord, "Production_Notes") || "");
  if (!/(?:^|\n)origin=autonomous(?:\n|$)/i.test(note)
      || productionNotesRevisionOpen(note)) return 0;
  const rows = await outputRowsForProductionRequest(env, requestRecord.id);
  const latest = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id);
  if (String(f(latest, "Studio_Output_Plan_JSON") || "")
      !== String(f(requestRecord, "Studio_Output_Plan_JSON") || "")) return 0;
  const request = {
    notes: note,
    active: Boolean(f(latest, "Active")),
    revisionOpen: productionNotesRevisionOpen(note),
    status: String(f(latest, "Request_Status") || "").trim(),
    masterStatus: String(f(latest, "Studio_Master_Asset_Status") || "").trim(),
    masterAssetCount: Number(f(latest, "Studio_Master_Asset_Count") || 0),
    planStatus: String(f(latest, "Studio_Output_Plan_Status") || "").trim(),
    variantStatus: String(f(latest, "Studio_Variant_Status") || "").trim(),
    promoted: linkedRecordIds(f(latest, "Promoted_Content_Item")).length > 0,
    createdAt: f(latest, "Created_At") || latest.createdTime,
  };
  const decision = autonomousPlanOutputSpilloverRepair({
    request,
    plan: item4ParseJson(f(latest, "Studio_Output_Plan_JSON"), null),
    rows: rows.map((row) => ({
      id: row.id,
      platform: String(f(row, "Platform") || "").trim(),
      outputType: String(f(row, "Output_Type") || "").trim(),
      enabled: Boolean(f(row, "Enabled")),
      active: Boolean(f(row, "Active")),
      status: String(f(row, "Output_Status") || "").trim(),
      hasPlatformOutput: linkedRecordIds(f(row, "Platform_Output")).length > 0,
      createdAt: f(row, "Created_At"),
      updatedAt: f(row, "Updated_At"),
    })),
  });
  if (!decision.repair) return 0;
  let repaired = 0;
  for (const id of decision.disableIds) {
    const original = rows.find((row) => row.id === id);
    const live = await airtableFetch(env, PRODUCTION_REQUEST_OUTPUT_TABLE, id);
    if (!original || !f(live, "Active") || !f(live, "Enabled")
        || String(f(live, "Output_Status") || "").trim() !== "Draft"
        || String(f(live, "Updated_At") || "") !== String(f(original, "Updated_At") || "")
        || linkedRecordIds(f(live, "Platform_Output")).length
        || !linkedRecordIds(f(live, "Production_Request")).includes(requestRecord.id)) {
      throw new HttpError(409, "Autonomous output choice changed; preserve operator selection");
    }
    await airtableFetch(env, PRODUCTION_REQUEST_OUTPUT_TABLE, id, {
      method: "PATCH",
      body: JSON.stringify({ fields: {
        Enabled: false, Active: false, Updated_At: new Date().toISOString(),
      }, typecast: false }),
    });
    repaired++;
  }
  console.info("Ready-to-produce reconciled untouched autonomous companions", {
    production_request_id: requestRecord.id, disabled_unplanned_count: repaired,
  });
  return repaired;
}



export async function discoverAssetReadyProductionDraftsImpl(env, { limit = 120 } = {}, {studioSupabaseConfigured,studioWriteSource,listSupabaseReadyAutomaticLibraryDrafts,listRecords,PRODUCTION_REQUEST_TABLE,listDraftsDelta=null}) {
  const canonical=studioSupabaseConfigured(env)&&studioWriteSource(env)==="supabase"
    ? await listSupabaseReadyAutomaticLibraryDrafts(env,{limit}).catch(()=>null):null;
  // Prioritize verified automatic-library candidates before the broad legacy
  // projection. Preserve legacy discovery when the narrow lane has spare capacity.
  // #5098: changes-only form of the same canonical read when available
  // (identical rows); null or failure uses the original read below.
  const delta=listDraftsDelta&&studioSupabaseConfigured(env)&&studioWriteSource(env)==="supabase"
    ? await listDraftsDelta(env,ASSET_READY_DRAFT_FORMULA,{limit:Math.max(1, Math.min(150, Number(limit) || 120))}).catch(()=>null):null;
  const other=Array.isArray(delta)?delta:await listRecords(env, PRODUCTION_REQUEST_TABLE, {
    limit: Math.max(1, Math.min(150, Number(limit) || 120)),
    sortField: "Created_At",
    sortDirection: "asc",
    // Recheck reciprocal Idea before enqueue; older Approved drafts may lack origin stamps.
    filterFormula: ASSET_READY_DRAFT_FORMULA,
    fields: [
      "Idea_Candidate",
      "Request_Status",
      "Studio_Master_Asset_Status",
      "Studio_Master_Asset_Count",
      "Production_Notes",
      "Created_At",
      "Active",
    ],
  }).catch(error=>{if(!Array.isArray(canonical))throw error;return [];});
  return [...new Map([...(canonical||[]),...(other||[])].map(row=>[row.id,row])).values()].map(row=>
    canonical?.find(candidate=>candidate.id===row.id)||row);
}
// Shared by the original read and its #5098 changes-only form.
export const ASSET_READY_DRAFT_FORMULA = "AND({Test_Run_ID}=BLANK(),{Active}=1,OR({Request_Status}='Draft',{Request_Status}='Ready',{Request_Status}='Submitted'),{Studio_Master_Asset_Status}='Ready',{Studio_Master_Asset_Count}>0)";


// Ranking only: actual admission still requires complete canonical Idea/request
// provenance under the existing claim. Do not grant a lease or revive a hold.
export function preparedLibraryDraftPriority(draft,ideaId,nowMs=Date.now()) {
  const f=draft?.fields||{};
  const note=String(f.Production_Notes||"").trim();
  const created=Date.parse(f.Created_At||draft?.createdTime||"");
  return Boolean(draft?.id && /^rec[A-Za-z0-9]{14}$/.test(String(ideaId||"")) &&
    Array.isArray(f.Idea_Candidate)&&f.Idea_Candidate.length===1&&f.Idea_Candidate[0]===ideaId &&
    f.Active===true && !f.Test_Run_ID && ["Draft","Ready"].includes(f.Request_Status) &&
    f.Studio_Master_Asset_Status==="Ready" && f.Studio_Output_Plan_Status==="Ready" && f.Studio_Variant_Status==="Ready" &&
    !(f.Promoted_Content_Item||[]).length && Number(f.Studio_Master_Asset_Count)>0 &&
    (note==="autonomous_resume=deferred reason=resume_missing_assets"||/^origin=autonomous cited_trend=library(?:\r?\n|$)/.test(note)) &&
    !/\[factory-revision/i.test(note) && Number.isFinite(created) && nowMs-created>=30*60*1000);
}
