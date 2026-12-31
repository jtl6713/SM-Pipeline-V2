import { measureHandoffSla, validHandoffClock } from "./idea-production-handoff-sla.mjs";
// #4874: only a complete, request-scoped durable variant queue can be left
// for its existing native drain. A Partial/failed/ambiguous queue must take
// the established repair path. A yield is not a Production entry receipt.
export function verifiedPendingVariantHandoff(requestId, expected, rows, requiredRatios, status, now=Date.now()) {
  if (status!=="Preparing" || !/^rec[A-Za-z0-9]{14}$/.test(requestId||"") ||
      !Array.isArray(expected)||!expected.length||!Array.isArray(rows)||
      !Array.isArray(requiredRatios)||!requiredRatios.length||rows.length!==expected.length) return false;
  const keys=new Set(), byKey=new Map();
  for (const row of rows) {
    const f=row?.fields||{},key=f.Transfer_ID;
    if (!key || byKey.has(key) || f.Production_Request_Record_ID!==requestId ||
        f.Test_Run_ID || f.Asset_Kind!=="Platform Variant") return false;
    byKey.set(key,f);
  }
  let pendingRequired=false;
  for (const item of expected) {
    const key=item?.transfer_id, f=byKey.get(key);
    if(!key||keys.has(key)||!f||f.Source_Asset_ID!==String(item.asset?.id||"")||
        f.Aspect_Ratio!==item.ratio ||
        !String(item.asset?.google_drive_file_id||"").trim() || f.Source_Drive_File_ID!==item.asset.google_drive_file_id ||
        !/^rec[A-Za-z0-9]{14}$/.test(item.asset?.media_asset_record_id||"") ||
        !Array.isArray(f.Source_Media_Asset) || f.Source_Media_Asset.length!==1 ||
        f.Source_Media_Asset[0]!==item.asset.media_asset_record_id) return false;
    keys.add(key);
    if (f.Transfer_Status==="Ready") {
      if (!String(f.Drive_File_ID||"").trim()||!(String(f.Media_Asset_Record_ID||"").trim()||(Array.isArray(f.Generated_Media_Asset)&&f.Generated_Media_Asset.length===1&&String(f.Generated_Media_Asset[0]||"").trim()))) return false;
    } else if (["Pending","Drive Uploaded","Processing"].includes(f.Transfer_Status)) {
      if(f.Transfer_Status==="Processing"){
        const claimed=Date.parse(f.Last_Attempt_At||f.Updated_At||f.Started_At||f.Created_At||"");
        if(!Number.isFinite(now)||!Number.isFinite(claimed)||claimed>now||now-claimed>=90000)return false;
      }
      if(requiredRatios.includes(item.ratio)) pendingRequired=true;
    } else return false;
  }
  return pendingRequired;
}

// The first short turn may hand a verified, durable wait to the existing
// queue drain. A repeated waiting_variants claim keeps the ordinary targeted
// repair path, so a missing completion event cannot park a family forever.
export function mayYieldReadyVariantTurn(turn, reconciled) {
  return turn?.firstVariantTurn===true && reconciled?.durable_pending_variant_queue===true;
}

// Ordinary HTTP approvals and historical reserved-stamp recovery retain
// their prior polling. Only the governed scheduled photo-ready dispatcher
// uses one canonical I4 observation, never a second polling loop.
// Machine-selected narration has its own exact committed library-arming
// receipt. Human selected narration and legacy/ambiguous origins retain the
// ordinary path, including when the acceptance marker alone is valid.
export function automaticLibraryAdmissionClock(clock) {
  return clock?.source==="selected_vo_acceptance" &&
    clock.automatic_library_arming?.status==="verified" && validHandoffClock(clock);
}
export function scheduledPhotoPromotionOptions(turn, photoRoute, clock=null, selectedReady=false) {
  return turn?.shortReadback===true &&
    (Boolean(photoRoute) || (selectedReady===true && automaticLibraryAdmissionClock(clock)))
    ? {deferPendingReadback:true} : {};
}

// The already-committed fanout receipt is the only authority to exit an
// admission turn. No extra query, retrospective clock, or render assertion.
export function verifiedPhotoAdmissionEntry(clock,request,entry=request?.fields?.Studio_Production_Handoff_Receipt,now=Date.now()){
  const f=request?.fields||{},sole=ids=>Array.isArray(ids)&&ids.length===1?ids[0]:null;
  if(!((clock?.source==="photo_wait_ready"&&clock.approval_required===false)||
      automaticLibraryAdmissionClock(clock)||(clock?.source==="temporary_manual_release"&&validHandoffClock(clock)))||
     f.Request_Status!=="Promoted"||f.Test_Run_ID||entry?.request_id!==request?.id||
     sole(f.Idea_Candidate)!==clock.idea_id||sole(f.Promoted_Content_Item)!==entry?.content_item_id||
     (f.Content_Profile!=null&&(!Array.isArray(f.Content_Profile)||f.Content_Profile.length>1||
       (f.Content_Profile.length===1&&sole(f.Content_Profile)!==clock.profile_id)))||
     !Number.isSafeInteger(entry?.output_count)||entry.output_count<1||entry.output_count>20)return null;
  const saved=f.Studio_Production_Handoff_Receipt;
  if(!saved || ["schema","source","idea_id","profile_id","request_id","content_item_id","selection_revision","entered_production_at","output_count"]
      .some(k=>saved[k]!==entry[k]))return null;
  const measured=measureHandoffSla(clock,entry,now,true);
  if(!["within_target","late"].includes(measured.status))return null;
  return {handoff_clock:clock,handoff_entry:entry,output_count:entry.output_count,expected_output_count:entry.output_count,
    missing_output_routes:[],plan_check_reason:"canonical_fanout_verified_factory_unobserved"};
}

// Restrict the one-owner handoff to a fresh initial native producer.
// Existing stamp/manual/revision or recovery jobs keep established behavior.
export function shouldTransferPhotoPreparation(flag,clock,request,entry,job,now=Date.now()){
  return flag===true && (!job || (!job.job_id && !job.step) || job.step==="themes") &&
    Boolean(verifiedPhotoAdmissionEntry(clock,request,entry,now));
}
