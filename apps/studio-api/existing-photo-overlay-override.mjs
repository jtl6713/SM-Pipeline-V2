// Owner-only existing-catalog photo override. The caller authorizes the idea/profile
// and obtains the original bytes through the protected Runner. Never clear a generic hold.
const str = v => String(v ?? "").trim();
const fail = (status,message) => Object.assign(new Error(message), {status});
const ID = /^rec[A-Za-z0-9]+$/;
const DRIVE_ID = /^[A-Za-z0-9_-]{10,256}$/;
const PHOTO = /^image\/(jpeg|png|webp|gif|avif|bmp|x-ms-bmp)$/i;
const MAX = 25*1024*1024;
const reasons = m => Array.isArray(m?.exclusion_reasons) ? m.exclusion_reasons.map(str) : [];
const QA = /^QA-ASSET-THIRD-PARTY-OVERLAY:\s*(BLOCKED|REVIEW)\s*\[[^\]]*\];/i;

export function ownerMayOverride(authorization) {
  return authorization?.authenticated === true && authorization?.authorized === true &&
    authorization?.role === "Owner" && authorization?.permissions?.tenant_admin === true &&
    authorization?.permissions?.production_configure === true && Boolean(str(authorization?.user?.record_id));
}
export function overlayOnlyHold(row,profileId) {
  const m=row?.metadata || {}, note=str(m.potential_match_notes), match=note.match(QA);
  if (!ID.test(str(row?.airtable_record_id)) || !ID.test(str(profileId)) ||
      m.content_profile_airtable_id!==profileId || row.active!==true || row.do_not_use!==true ||
      row.asset_status!=="Available" || row.media_class!=="Image" || row.asset_role!=="Raw Photo" ||
      !PHOTO.test(str(row.mime_type)) || !DRIVE_ID.test(str(row.google_drive_file_id)) ||
      !Number.isFinite(Number(row.file_size_bytes)) || Number(row.file_size_bytes)<=0 || Number(row.file_size_bytes)>MAX ||
      m.drive_access_status!=="Private" || !["Owned","Licensed","Public Domain","Cleared"].includes(m.rights_status) ||
      !["Ineligible","Needs Review"].includes(m.raw_source_eligibility) ||
      !match || m.existing_overlay_override || !str(row.updated_at) ||
      // Older classified private intake holds can predate batch-ID persistence.
      // Only a dated, classified QA review with no recorded batch qualifies;
      // an explicitly different batch or any independent exclusion still fails.
      !(/-AssetIntake$/.test(str(m.intake_batch_id)) ||
        (!str(m.intake_batch_id) && match[1].toUpperCase()==="REVIEW" &&
          m.classification_status==="Classified" && Number.isFinite(Date.parse(str(m.intake_date))))) ||
      !["Classified","Needs Classification","Classification Error"].includes(m.classification_status) ||
      (m.intake_source_drive_id && m.intake_source_drive_id!==row.google_drive_file_id) ||
      /fill-crop|__\d+x\d+__/i.test(str(row.asset_name))) return false;
  const why=reasons(m);
  return why.length===1 && (
    (match[1].toUpperCase()==="BLOCKED" && why[0]==="Watermarked/Branded") ||
    (match[1].toUpperCase()==="REVIEW" && ["Other","Watermarked/Branded"].includes(why[0]))
  );
}
export function overrideReviewFields(fields,profileId) {
  return overlayOnlyHold({
    airtable_record_id:fields?.Asset_Record_ID, updated_at:fields?.Asset_Revision,
    active:fields?.Active,do_not_use:fields?.Do_Not_Use,asset_status:fields?.Asset_Status,
    media_class:fields?.Media_Class,asset_role:fields?.Asset_Role,mime_type:fields?.MIME_Type,
    google_drive_file_id:fields?.["Google Drive File ID"],file_size_bytes:fields?.File_Size_Bytes,
    asset_name:fields?.["Asset Name"],metadata:{
      content_profile_airtable_id:fields?.Content_Profile?.[0],drive_access_status:fields?.Drive_Access_Status,
      rights_status:fields?.Rights_Status,raw_source_eligibility:fields?.Raw_Source_Eligibility,
      potential_match_notes:fields?.Potential_Match_Notes,exclusion_reasons:fields?.Exclusion_Reasons,
      existing_overlay_override:fields?.Existing_Overlay_Override,intake_batch_id:fields?.Intake_Batch_ID,
      classification_status:fields?.Classification_Status,intake_source_drive_id:fields?.Intake_Source_Drive_ID,
      intake_date:fields?.Intake_Date,
    }
  },profileId);
}
export function ownerOverrideReceiptCurrent(record) {
  const f=record?.fields||{}, receipt=f.Existing_Overlay_Override;
  if (!receipt) return true; // Existing upload path and non-overridden photos unchanged.
  return receipt.state==="completed" && receipt.asset_id===record.id && receipt.rights_confirmed===true
    && receipt.prepared_drive_id===f["Google Drive File ID"]
    && Array.isArray(f.Content_Profile)&&f.Content_Profile.length===1&&f.Content_Profile[0]===receipt.profile_id
    && Number(receipt.prepared_bytes)===Number(f.File_Size_Bytes)
    && /^[a-f0-9]{64}$/.test(str(receipt.prepared_sha256))
    && str(f.Potential_Match_Notes).startsWith("QA-ASSET-THIRD-PARTY-OVERLAY: OPERATOR_OVERRIDE; prepared_drive_id="+receipt.prepared_drive_id+";");
}
export async function sha256Hex(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(v=>v.toString(16).padStart(2,"0")).join("");
}
export function validateOwnerOverrideInput(input) {
  if (!input || input.rights_confirmed!==true || input.confirmed!==true ||
      !/^[a-f0-9]{64}$/.test(str(input.source_sha256)) || !str(input.expected_revision) ||
      str(input.reason).length<8 || str(input.reason).length>500)
    throw fail(400,"Review the original, confirm usage rights, and enter a reason (8–500 characters).");
  return {reason:str(input.reason),sourceSha:str(input.source_sha256),revision:str(input.expected_revision)};
}
const enc=encodeURIComponent;
export async function readOverrideAsset(env,{assetId,profileId},rest) {
  if (!ID.test(str(assetId)) || !ID.test(str(profileId))) throw fail(400,"Exact asset and profile required");
  const scope="media_assets?airtable_record_id=eq."+enc(assetId)+"&metadata->>content_profile_airtable_id=eq."+enc(profileId);
  const rows=await rest(env,scope+"&select=*&limit=2");
  if (!Array.isArray(rows)||rows.length!==1||rows[0].airtable_record_id!==assetId||
      rows[0].metadata?.content_profile_airtable_id!==profileId) throw fail(404,"Asset not found in the authorized profile");
  return {row:rows[0],scope};
}
async function cas(env,rest,scope,row,patch) {
  const saved=await rest(env,scope+"&updated_at=eq."+enc(row.updated_at)+"&select=*",{
    method:"PATCH",body:{...patch,updated_at:new Date().toISOString()},headers:{Prefer:"return=representation"}
  });
  if(!Array.isArray(saved)||saved.length!==1||saved[0].airtable_record_id!==row.airtable_record_id||
      saved[0].metadata?.content_profile_airtable_id!==row.metadata?.content_profile_airtable_id)
    throw fail(409,"Asset changed or save was unconfirmed; review current status before retrying");
  return saved[0];
}
export async function executeOwnerPhotoOverride(env,{assetId,profileId,profileName,authorization,input},deps) {
  if (!ownerMayOverride(authorization)) throw fail(403,"Owner permission is required");
  const {row,scope}=await readOverrideAsset(env,{assetId,profileId},deps.rest);
  if(input?.resume_prepared===true){
    const receipt=row.metadata?.existing_overlay_override;
    if(receipt?.state!=="prepared"||receipt.actor!==authorization.user.record_id)
      throw fail(409,"No exact prepared override is available for this owner");
    return finishPreparedOwnerOverride(env,{assetId,profileId,profileName,row,scope,receipt},deps);
  }
  const validated=validateOwnerOverrideInput(input);
  if (!overlayOnlyHold(row,profileId)||row.updated_at!==validated.revision) throw fail(409,"Screening hold or asset revision changed; reopen the review");
  const original=await deps.review(row);
  if (original?.source_drive_id!==row.google_drive_file_id || Number(original?.file_size_bytes)!==Number(row.file_size_bytes) ||
      str(original?.mime_type).toLowerCase()!==str(row.mime_type).toLowerCase() ||
      original.sha256!==validated.sourceSha)
    throw fail(409,"Original bytes changed or could not be verified; review again");
  const audit={version:1,state:"preparing",actor:authorization.user.record_id,at:new Date().toISOString(),
    reason:validated.reason,rights_confirmed:true,asset_id:assetId,profile_id:profileId,
    source_drive_id:row.google_drive_file_id,source_sha256:validated.sourceSha,
    original_revision:row.updated_at,original_note:row.metadata.potential_match_notes,
    original_exclusions:row.metadata.exclusion_reasons,original_rights:row.metadata.rights_status};
  // The original remains held. Once claimed, no automatic second Drive upload
  // even if the response is lost. Reconciliation, not blind retry, is required.
  const claimed=await cas(env,deps.rest,scope,row,{metadata:{...row.metadata,existing_overlay_override:audit}});
  if(claimed.metadata?.existing_overlay_override?.state!=="preparing"||claimed.metadata.existing_overlay_override.source_sha256!==validated.sourceSha)
    throw fail(409,"Override claim not confirmed");
  let result;
  try {
    result=await deps.prepare({asset_id:assetId,profile_id:profileId,profile_name:profileName,
      expected_sha256:validated.sourceSha,source_drive_id:row.google_drive_file_id});
  } catch {
    throw fail(503,"Override authorization saved; Drive preparation is unconfirmed. Original remains held; do not repeat the upload.");
  }
  const newId=str(result?.google_drive_file_id), outputMime=str(result?.mime_type), size=Number(result?.file_size_bytes);
  const chicago=/^chicagoshining/i.test(str(profileName).replace(/[^a-z0-9]/gi,""));
  if(!result?.provenance_screen?.operator_override||result.provenance_screen.decision!=="clean"||
      result.source_drive_id!==row.google_drive_file_id||result.source_sha256!==validated.sourceSha||
      !DRIVE_ID.test(newId)||newId===row.google_drive_file_id||!PHOTO.test(outputMime)||!(size>0&&size<=MAX)||
      (chicago&&result.watermarked!==true))
    throw fail(503,"Override preparation returned incomplete evidence; original remains held for reconciliation");
  const verified=(await readOverrideAsset(env,{assetId,profileId},deps.rest)).row;
  const durable=verified.metadata?.existing_overlay_override;
  if(durable?.state!=="prepared"||durable.prepared_drive_id!==newId||durable.source_sha256!==validated.sourceSha||
      durable.actor!==audit.actor||durable.original_revision!==audit.original_revision||
      durable.prepared_mime!==outputMime||Number(durable.prepared_bytes)!==size)
    throw fail(409,"Prepared source receipt could not be reconciled; original remains held");
  return finishPreparedOwnerOverride(env,{assetId,profileId,profileName,row:verified,scope,receipt:durable},deps);
}

async function finishPreparedOwnerOverride(env,{assetId,profileId,profileName,row,scope,receipt},deps){
  const prior=row.metadata||{}, durable=receipt;
  const newId=str(durable.prepared_drive_id), outputMime=str(durable.prepared_mime), size=Number(durable.prepared_bytes);
  const chicago=/^chicagoshining/i.test(str(profileName).replace(/[^a-z0-9]/gi,""));
  const withoutReceipt={...row,metadata:{...prior,existing_overlay_override:null}};
  if(!overlayOnlyHold(withoutReceipt,profileId)||durable.state!=="prepared"||durable.asset_id!==assetId||
      durable.profile_id!==profileId||durable.rights_confirmed!==true||durable.source_drive_id!==row.google_drive_file_id||
      durable.original_note!==prior.potential_match_notes||JSON.stringify(durable.original_exclusions)!==JSON.stringify(prior.exclusion_reasons)||
      durable.original_rights!==prior.rights_status||!DRIVE_ID.test(newId)||newId===row.google_drive_file_id||
      !/^[a-f0-9]{64}$/.test(str(durable.prepared_sha256))||!PHOTO.test(outputMime)||!(size>0&&size<=MAX)||
      (chicago&&durable.watermarked!==true))
    throw fail(409,"Prepared receipt or original screening changed; hold retained");
  // Preserve exact source master and historical screening. Use normal A3
  // classification for prepared bytes; never manufacture a classified result.
  const metadata={...prior,existing_overlay_override:{...durable,state:"completed",completed_at:new Date().toISOString()},
    intake_source_drive_id:prior.intake_source_drive_id||row.google_drive_file_id,
    drive_access_status:"Public",classification_status:"Needs Classification",
    classification_execution_state:"queued",raw_source_eligibility:"Eligible",exclusion_reasons:[],
    potential_match_notes:"QA-ASSET-THIRD-PARTY-OVERLAY: OPERATOR_OVERRIDE; prepared_drive_id="+newId+"; owner-confirmed rights; original evidence retained in override receipt.",
    asset_description:[str(prior.asset_description),chicago?"[watermarked:"+profileName+"] Source master Drive ID: "+row.google_drive_file_id:"Original master Drive ID: "+row.google_drive_file_id].filter(Boolean).join("\n")};
  const url="https://drive.google.com/uc?export=download&id="+newId;
  metadata.google_drive_url=url;
  const saved=await cas(env,deps.rest,scope,row,{google_drive_file_id:newId,google_drive_url:url,
    mime_type:outputMime,file_extension:outputMime.split("/")[1]==="jpeg"?"jpg":outputMime.split("/")[1],
    file_size_bytes:size,do_not_use:false,metadata});
  if(saved.do_not_use!==false||saved.google_drive_file_id!==newId||
      saved.metadata?.existing_overlay_override?.state!=="completed")
    throw fail(409,"Prepared asset receipt not confirmed; reconcile before retry");
  return {ok:true,asset_id:assetId,status:"Needs Classification",message:"Override recorded. The prepared photo is queued for normal classification; refresh search when classification completes."};
}


 // Fail closed on redirects; do not send the shared secret to another origin.
 // Use the widely supported AbortController rather than assuming timeout()
 // exists on every deployed Worker runtime. Bound the body read as well.
export async function protectedPhotoRunnerFetch(url, init, timeoutMs, consume, fetcher=globalThis.fetch) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try {
    let response;
    try {
      response=await fetcher(url,{...init,redirect:"manual",signal:controller.signal});
    } catch(error) {
      throw fail(503,controller.signal.aborted?"Protected photo Runner request timed out":"Protected photo Runner transport failed");
    }
    if(response.status>=300&&response.status<400)
      throw fail(503,"Protected photo Runner redirect refused");
    try { return await consume(response); }
    catch(error) {
      if(error?.status)throw error;
      throw fail(503,controller.signal.aborted?"Protected photo Runner request timed out":"Protected photo Runner response read failed");
    }
  } finally {clearTimeout(timer);}
}
