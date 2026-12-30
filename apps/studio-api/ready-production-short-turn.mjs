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
export function scheduledPhotoPromotionOptions(turn, photoRoute) {
  return turn?.shortReadback===true && Boolean(photoRoute) ? {deferPendingReadback:true} : {};
}
