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
    && s?.authority==="studio_owner_uploaded_exact_source";
}
export function completedMetaGallery4522(fields) {
  const s=gallerySelection4522(fields?.Selected_Assets_JSON);
  const marker=s?.SM_Studio_Native_Gallery_2873;
  return producerOwnsMetaGallery4522(fields) && marker?.complete===true
    && marker.human_approval_required===true && marker.provider_writes===0
    && Array.isArray(s.selected_clips) && marker.slide_count===s.selected_clips.length
    && marker.slide_count===Number(fields.Selected_Clip_Count);
}
