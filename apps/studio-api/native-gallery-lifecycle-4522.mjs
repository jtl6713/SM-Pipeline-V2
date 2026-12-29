// #4522: ordinary Studio Meta galleries are producer-owned until the final
// linked, byte-verified package exists. This is not creative approval.
export function isMetaGallery4522(platform, type, mapping="") {
  return (platform==="Instagram" && (type==="Carousel" || mapping==="Instagram Carousel"))
    || (platform==="Facebook" && (["Photo Set","Multi-Image Post"].includes(type) || mapping==="Facebook Photo Set"));
}
export function gallerySelection4522(value) {
  try { return typeof value==="string" ? JSON.parse(value) : value; }
  catch { return null; }
}
export function stagedMetaGallery4522(platform, type, mapping, sourcePackage) {
  return isMetaGallery4522(platform,type,mapping) && !sourcePackage?.finished;
}
export function metaGalleryStageFields4522(sourcePackage) {
  const selected=gallerySelection4522(sourcePackage?.selected_assets_json);
  const hasSources=sourcePackage?.status==="Ready" && sourcePackage?.ratio==="4:5"
    && selected?.authority==="studio_owner_uploaded_exact_source"
    && Array.isArray(selected.selected_clips) && selected.selected_clips.length>0
    && selected.selected_clips.length===sourcePackage.clip_count;
  return { Output_Status:"In Production", Render_Status:hasSources?"Native Photo Route":null,
    Review_Status:"Pending Review", Publish_Status:"Not Ready", Auto_Publish_Enabled:false,
    Publish_Retry_Eligible:false, Studio_Preview_URL:null,
    Asset_Selection_Notes:hasSources?"Native gallery awaiting producer verification of linked final images."
      :"Native gallery awaiting complete exact 4:5 source package." };
}
export function producerOwnsMetaGallery4522(fields) {
  const s=gallerySelection4522(fields?.Selected_Assets_JSON);
  return isMetaGallery4522(fields?.Platform,fields?.Studio_Output_Type,fields?.Platform_Output_Type)
    && (s?.authority==="studio_owner_uploaded_exact_source" || (!s?.authority && Array.isArray(fields?.Production_Request_Output) && fields.Production_Request_Output.length===1));
}
export function legacyOwnedGalleryPendingReview4522(fields) {
  const s=gallerySelection4522(fields?.Selected_Assets_JSON);
  return isMetaGallery4522(fields?.Platform,fields?.Studio_Output_Type,fields?.Platform_Output_Type)
    && s?.authority==="verified_owned_catalog_recovery_proposal";
}
export function completedMetaGallery4522(fields) {
  const s=gallerySelection4522(fields?.Selected_Assets_JSON);
  const marker=s?.SM_Studio_Native_Gallery_2873;
  const render=gallerySelection4522(fields?.Render_Clip_List_JSON);
  const tuple=c=>[Number(c?.order),String(c?.media_asset_record_id||c?.mediaAssetRecordId||""),String(c?.google_drive_file_id||c?.googleDriveFileId||""),String(c?.url||c?.src||"")];
  const clips=s?.selected_clips;
  return producerOwnsMetaGallery4522(fields) && marker?.complete===true
    && marker.human_approval_required===true && marker.provider_writes===0
    && /^[a-f0-9]{64}$/.test(String(marker.package_sha256||""))
    && Array.isArray(clips) && Array.isArray(render) && marker.slide_count===clips.length
    && marker.slide_count>=2 && marker.slide_count<=10 && marker.slide_count===Number(fields.Selected_Clip_Count)
    && JSON.stringify(clips.map(tuple))===JSON.stringify(render.map(tuple))
    && clips.every((c,i)=>{const t=tuple(c);return t[0]===i+1 && /^rec[A-Za-z0-9]{14}$/.test(t[1]) && /^[A-Za-z0-9_-]{15,}$/.test(t[2]) && /^https:\/\/media\.chicagoshining\.com\/studio\/previews\//.test(t[3]) && !t[3].includes("..");})
    && [1,2,3].every(k=>new Set(clips.map(c=>tuple(c)[k])).size===clips.length);
}
