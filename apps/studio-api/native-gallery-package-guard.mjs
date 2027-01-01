/**
 * #2294 — Authoritative Supabase-native photo package approval gate.
 * A selected/render manifest is candidate media, never a publish-ready
 * Carousel Slides inventory. No writes and no Airtable fallback.
 */
import { USABLE_PHOTO_RIGHTS } from "./web-photo-search.mjs";
import { supabaseRest } from "./supabase-pipeline-reads.mjs";
import { originalIntentCoversGallery } from "./factory-original-intent.mjs";

const REC = /^rec[A-Za-z0-9]{14}$/;
const CDN = /^https:\/\/media\.chicagoshining\.com\/studio\/previews\/[A-Za-z0-9_./-]+\.(?:jpg|jpeg|png|webp)$/i;
const number = value => Number.isSafeInteger(Number(value)) ? Number(value) : null;
const url = clip => String(clip?.url || clip?.src || "").trim();
const oneLink = (ids, value) => Array.isArray(ids) && ids.length === 1 && ids[0] === value;
const gallery = row => /carousel|multi[\s-]?image|photo set/i.test(
  String(row?.studio_output_type || "") + " " + String(row?.platform_output_type || ""));

export function inspectNativeGalleryPublicationPackage(output, slides) {
  if (!gallery(output)) return { applicable: false, eligible: true, reason: "not_native_gallery" };
  const fail = reason => ({ applicable: true, eligible: false, reason, slide_count: Array.isArray(slides) ? slides.length : 0 });
  const id = String(output?.airtable_record_id || "");
  const outputNumber = number(output?.output_number);
  if (!REC.test(id) || !outputNumber || outputNumber < 1) return fail("native_gallery_output_identity_invalid");
  const source = output?.selected_assets?.selected_clips;
  const render = output?.render_clip_list;
  const expected = number(output?.selected_clip_count);
  if (!Array.isArray(source) || !Array.isArray(render) || !expected ||
      expected < 2 || expected > 10 || source.length !== expected || render.length !== expected) {
    return fail("native_gallery_selected_render_manifest_missing_or_inconsistent");
  }
  if (!Array.isArray(slides) || slides.length !== expected) {
    return fail("native_gallery_slide_count_mismatch");
  }
  const seenImages = new Set(), seenSources = new Set(), seenFamilies = new Set(), seenHashes = new Set();
  for (let i = 0; i < expected; i += 1) {
    const candidate = source[i], rendered = render[i], row = slides[i];
    const fields = row?.fields || {};
    const index = i + 1;
    const image = url(candidate);
    const original = String(candidate?.googleDriveFileId || candidate?.google_drive_file_id || "");
    const family = String(candidate?.mediaAssetRecordId || candidate?.media_asset_record_id || "");
    const renderSource = String(rendered?.googleDriveFileId || rendered?.google_drive_file_id || "");
    const renderFamily = String(rendered?.mediaAssetRecordId || rendered?.media_asset_record_id || "");
    const selectedHash = String(candidate?.sha256 || "").toLowerCase();
    const renderHash = String(rendered?.sha256 || "").toLowerCase();
    const storedHash = String(slideSha(row) || "").toLowerCase();
    const storedSource = String(fields["Google Drive File ID"] || "");
    const storedFamily = String(fields["Asset_Family_Key"] || "");
    if (row?.deleted_from_carousel !== false ||
        number(row?.current_order) !== index ||
        number(fields["Slide Number"]) !== index ||
        !oneLink(fields["Platform Output"], id) ||
        !oneLink(fields.PO_Output_ID, outputNumber)) {
      return fail("native_gallery_slide_ownership_or_order_invalid");
    }
    if (number(candidate?.order) !== index || number(rendered?.order) !== index ||
        !CDN.test(image) || !CDN.test(url(rendered)) ||
        image !== url(rendered) ||
        image !== String(fields["Final Image URL"] || "") ||
        image !== String(fields["Asset_4x5_Public_URL"] || "") ||
        seenImages.has(image)) {
      return fail("native_gallery_public_image_or_manifest_mismatch");
    }
    if (!REC.test(family) || !/^[A-Za-z0-9_-]{15,}$/.test(original) ||
        family !== storedFamily || original !== storedSource ||
        seenSources.has(original)) {
      return fail("native_gallery_source_provenance_unverified");
    }
    // #4630: never equate different URLs or Drive variants with unique photos.
    // Legacy rows may lack hashes/render provenance; explicit contradictions
    // always block. The modern preflight still requires its complete proof.
    if ((renderSource && renderSource !== original) || (renderFamily && renderFamily !== family) ||
        (selectedHash && renderHash && selectedHash !== renderHash) ||
        (selectedHash && storedHash && selectedHash !== storedHash) ||
        (renderHash && storedHash && renderHash !== storedHash)) {
      return fail("native_gallery_render_source_or_hash_mismatch");
    }
    const verifiedHash = [selectedHash, renderHash, storedHash].find(h => SHA256.test(h));
    if (seenFamilies.has(family) || (verifiedHash && seenHashes.has(verifiedHash))) {
      return fail("native_gallery_duplicate_source_or_bytes");
    }
    seenFamilies.add(family);
    if (verifiedHash) seenHashes.add(verifiedHash);
    // Labels are evidence of an explicit approval, not a substitute for
    // public-byte, aspect-ratio or ownership verification. If either is
    // missing, fail closed before Factory touches approval or MAE.
    if (fields.Shared_Asset_Approved !== true ||
        String(fields.Asset_4x5_Public_Status || "") !== "Ready" ||
        (fields["Approved For Final"] !== true && fields["Review Status"] !== "Final Approved")) {
      return fail("native_gallery_images_not_final_approved");
    }
    seenImages.add(image);
    seenSources.add(original);
  }
  return { applicable: true, eligible: true, reason: "complete_linked_native_gallery",
    slide_count: expected };
}

export async function assertSupabaseNativeGalleryPublicationPackage(env, output, {requireRevision=false}={}) {
  if (!gallery(output)) return { applicable: false, eligible: true, reason: "not_native_gallery" };
  const outputNumber = number(output?.output_number);
  if (!outputNumber || !REC.test(String(output?.airtable_record_id || ""))) {
    throw Error("Native gallery publication blocked: exact output identity missing");
  }
  const slides = await supabaseRest(env,
    "carousel_slides?deleted_from_carousel=eq.false"
    + "&fields->PO_Output_ID=cs." + encodeURIComponent(JSON.stringify([outputNumber]))
    + "&select=airtable_record_id,current_order,deleted_from_carousel,fields" + (requireRevision ? ",updated_at" : "")
    + "&order=current_order.asc,airtable_record_id.asc&limit=12");
  if (!Array.isArray(slides)) throw Error("Native gallery publication blocked: Supabase slide read unavailable");
  const state = inspectNativeGalleryPublicationPackage(output, slides);
  if (!state.eligible) {
    throw Error("Native gallery publication blocked: " + state.reason
      + " (output #" + outputNumber + ")");
  }
  if (!requireRevision) return state;
  const revisions = slides.map(slide => Date.parse(slide.updated_at || ""));
  return {...state, latest_slide_updated_ms: revisions.every(Number.isFinite) ? Math.max(...revisions) : null};
}


/**
 * #2371 — two corrected NYC gallery outputs already have byte-verified owned
 * 4:5 media, but their original AI creative inspection was intentionally NOT
 * final Factory approval. This narrow bridge records a NEW authenticated
 * Factory approval of the exact gallery slides when the owner clicks Approve.
 * It never uses old approval receipts, release-only instructions, or AI QA as
 * an approver. Publication remains controlled by the existing output CAS,
 * MAE, and provider gates. Other galleries retain their independent gate.
 */
const NYC_FACTORY_FINAL_REVIEW = new Map([
  ["recO494MDnQ1Tk51b", { number: 10855, platform: "Instagram", type: "Instagram Carousel", slides: 4 }],
  ["recWIWOrdflmqyxKW", { number: 10856, platform: "Facebook", type: "Facebook Photo Set", slides: 4 }],
  // Exact six repaired NYC gallery outputs still in Factory after the first
  // two completed; public source/rights and SHA evidence verified per slide.
  ["recVoFLCOAGHNIkD3", { number: 10863, platform: "Instagram", type: "Instagram Carousel", slides: 8 }],
  ["rechOtaxHOwY18A8F", { number: 10864, platform: "Facebook", type: "Facebook Photo Set", slides: 8 }],
  ["rec61JeXiA6Aai1Kk", { number: 10867, platform: "Instagram", type: "Instagram Carousel", slides: 4 }],
  ["recttY0sPY2RGkcaq", { number: 10869, platform: "Instagram", type: "Instagram Carousel", slides: 4 }],
  ["recUIDBjcY6RgSy0n", { number: 10870, platform: "Facebook", type: "Facebook Photo Set", slides: 4 }],
  ["recWq5HIxBT8BCtme", { number: 10875, platform: "Instagram", type: "Instagram Carousel", slides: 4 }],
]);
const USER_RECORD = /^rec[A-Za-z0-9]{14}$/;
// #2371 recovered Supabase-native slides have rec + 16 hex (19 chars),
// unlike authenticated Factory user IDs which remain strict rec + 14 chars.
// These synthetic slide IDs are also fenced by UUID, exact output linkage,
// source media/rights QA, updated_at CAS and the original gallery guard.
const RECOVERED_SLIDE_RECORD = /^rec[a-f0-9]{16}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i;
const SHA256 = /^[a-f0-9]{64}$/;

export function nycOwnerGalleryApprovalEligible(output) {
  const exact = NYC_FACTORY_FINAL_REVIEW.get(String(output?.airtable_record_id || ""));
  if (!exact) return false;
  const bag = output.error_messages || {};
  const qa = bag.SM_NYC_AI_Creative_QA_20261122 || {};
  return output.output_number === exact.number
    && output.selected_clip_count === exact.slides
    && qa.output_native_slides_checked === exact.slides
    && output.platform === exact.platform
    && output.platform_output_type === exact.type
    && output.output_status === "Ready for Review"
    && output.review_status === "Review Sent"
    && output.publish_status === "Not Ready"
    && output.render_status === "Native Photo Route"
    && output.do_not_publish === false
    && output.auto_publish_enabled === false
    && !output.test_run_id
    && !output.scheduled_post_date
    && !output.studio_scheduled_at
    && !output.published_at
    && !output.platform_post_url
    && !output.platform_publish_response
    && !bag.Platform_Post_ID && !bag.Platform_Media_ID
    && !bag.IG_Carousel_Parent_Container_ID
    && !bag.Studio_Publish_Dispatch_Count
    && !bag.Publish_Attempt_Count
    && qa.subject_verified === true
    && qa.caption_and_hashtag_review === "pass"
    && qa.factory_final_approval === false
    && qa.publishing_authorized === false
    && bag.SM_2618_Creative_QA_Hold?.publishing_permitted !== false;
}

// Generalized exact-sibling repair evidence, not an output-number allowlist.
// It only permits fresh human final review; every source/target link and
// current ownership must independently agree. Legacy #10868 certificate is
// retained for existing repairs; the versioned key is for future executors.
const siblingMarker = bag => bag?.SM_Quality_Exact_Sibling_Media_v1 ||
  bag?.SM_Quality_Exact_Sibling_Media_20261124;
const sourceQa = bag => bag?.SM_Quality_Gallery_Media_QA_v1 ||
  bag?.SM_NYC_AI_Creative_QA_20261122;
const geometryQa = bag => bag?.SM_Quality_Gallery_Geometry_v1 ||
  bag?.SM_NYC_Shared_Small_Watermark_20261122;
const STUDIO_GALLERY = "SM_Studio_Native_Gallery_2873";
const STUDIO_APPROVAL = "SM_Factory_Studio_Gallery_Approval_2873";
const LEGACY_OWNED = "SM_4630_Legacy_Owned_Replacement_v1";
const LEGACY_FERRY = "SM_4630_Ferry_Distinct_Owned_Replacement_v1";
/** Photos the owner asked to have replaced after he had approved the post; only his new Approve click makes them final. */
export const OWNER_SWAP = "Studio_Owner_Photo_Swap_v1";
const LEGACY_APPROVAL = "SM_Factory_Legacy_Owned_Gallery_Approval_v1";
const legacyMarkerKey = bag => bag?.[LEGACY_OWNED] ? LEGACY_OWNED : bag?.[LEGACY_FERRY] ? LEGACY_FERRY : null;
const slideSha = slide => slide.fields?.[STUDIO_GALLERY]?.sha256 || slide.fields?.[OWNER_SWAP]?.sha256 || slide.fields?.[legacyMarkerKey(slide.fields)]?.sha256 || sourceQa(slide.fields)?.verified_branded_sha256 ||
  siblingMarker(slide.fields)?.prior_verified_media_evidence?.verified_branded_sha256;

export function siblingGalleryReviewEligible(output) {
  const bag=output?.error_messages||{},m=siblingMarker(bag);
  const n=Number(output?.selected_clip_count);
  return !!m && m.human_approval_required===true && m.provider_writes===0 &&
    Number.isFinite(Date.parse(m.at||"")) && Number.isSafeInteger(Number(m.source_output)) &&
    Number(m.source_output)>0 && Number(m.source_output)!==Number(output.output_number) &&
    REC.test(String(output.airtable_record_id||"")) && UUID.test(String(output.id||"")) &&
    UUID.test(String(output.content_item_id||"")) && UUID.test(String(output.content_profile_id||"")) &&
    Number.isInteger(n)&&n>=2&&n<=10 && output.aspect_ratio==="4:5" &&
    ["Instagram Carousel","Facebook Photo Set"].includes(output.platform_output_type) &&
    ["Instagram","Facebook"].includes(output.platform) &&
    output.output_status==="Ready for Review" && output.review_status==="Review Sent" &&
    output.publish_status==="Not Ready" && output.render_status==="Native Photo Route" &&
    output.do_not_publish===false && output.auto_publish_enabled===false &&
    !output.test_run_id && !output.scheduled_post_date && !output.studio_scheduled_at &&
    !output.published_at && !output.platform_post_url && !output.platform_publish_response &&
    !bag.Platform_Post_ID && !bag.Platform_Media_ID && !bag.IG_Carousel_Parent_Container_ID &&
    !bag.Studio_Publish_Dispatch_Count && !bag.Publish_Attempt_Count &&
    !bag.Publish_Locked_At && !bag.Publish_Started_At &&
    bag.SM_2618_Creative_QA_Hold?.publishing_permitted!==false;
}

export function verifySiblingGalleryEvidence(output,source,slides,originalSlides,assets) {
  const m=siblingMarker(output.error_messages),qa=sourceQa(source?.error_messages);
  const expected=Number(output.selected_clip_count);
  if (!siblingGalleryReviewEligible(output) || !source ||
      Number(source.output_number)!==Number(m.source_output) ||
      source.content_item_id!==output.content_item_id || source.content_profile_id!==output.content_profile_id ||
      source.aspect_ratio!=="4:5" || source.platform===output.platform ||
      source.output_title!==output.output_title || source.output_caption!==output.output_caption ||
      source.selected_clip_count!==expected || !qa || qa.subject_verified!==true ||
      qa.caption_and_hashtag_review!=="pass" || qa.output_native_slides_checked!==expected ||
      qa.publishing_authorized!==false ||
      JSON.stringify(source.selected_assets?.selected_clips)!==JSON.stringify(output.selected_assets?.selected_clips) ||
      JSON.stringify(source.render_clip_list)!==JSON.stringify(output.render_clip_list)) return false;
  const asFinal=rows=>rows.map(s=>({...s,fields:{...s.fields,Shared_Asset_Approved:true,"Approved For Final":true}}));
  if (!Array.isArray(slides)||!Array.isArray(originalSlides)||slides.length!==expected||originalSlides.length!==expected ||
      !inspectNativeGalleryPublicationPackage(output,asFinal(slides)).eligible ||
      !inspectNativeGalleryPublicationPackage(source,asFinal(originalSlides)).eligible) return false;
  for(let i=0;i<expected;i++){
    const s=slides[i], f=s.fields||{}, original=originalSlides[i],of=original.fields||{};
    const p=siblingMarker(f),oq=sourceQa(of),g=geometryQa(of);
    if(!UUID.test(String(s.id||""))||!s.updated_at||!RECOVERED_SLIDE_RECORD.test(String(s.airtable_record_id||""))||
       p?.source_output!==Number(source.output_number)||p.source_slide_id!==original.airtable_record_id||
       p.requires_new_human_approval!==true||p.provider_writes!==0||
       oq?.brand_verified!==true||oq.source_owner_rights_verified!==true||oq.publishing_authorized!==false||
       !SHA256.test(String(oq.verified_branded_sha256||""))||
       p.prior_verified_media_evidence?.verified_branded_sha256!==oq.verified_branded_sha256||
       g?.geometry!=="1080x1350"||g.cdn_sha256_verified!==true||
       g.verified_branded_url!==f["Final Image URL"]||g.branded_sha256!==oq.verified_branded_sha256||
       p.prior_verified_geometry_and_hash?.branded_sha256!==oq.verified_branded_sha256||
       f["Final Image URL"]!==of["Final Image URL"]||f.Asset_Family_Key!==of.Asset_Family_Key||
       f["Google Drive File ID"]!==of["Google Drive File ID"]||
       (f.Shared_Asset_Approved===true)!==(f["Approved For Final"]===true)||
       !["Review Sent","Final Approved"].includes(f["Review Status"])||
       (f["Review Status"]==="Final Approved"&&f["Approved For Final"]!==true))return false;
  }
  const families=new Set(slides.map(s=>s.fields.Asset_Family_Key));
  return Array.isArray(assets)&&assets.length===families.size&&
    new Set(assets.map(a=>a.airtable_record_id)).size===families.size&&
    assets.every(a=>families.has(a.airtable_record_id)&&a.active===true&&a.do_not_use===false&&
      a.asset_status==="Available"&&USABLE_PHOTO_RIGHTS.has(a.metadata?.rights_status));
}

async function preflightSiblingGallery(env,output) {
  const m=siblingMarker(output.error_messages);
  const sources=await supabaseRest(env,"platform_outputs?output_number=eq."+Number(m.source_output)
    +"&select=id,airtable_record_id,output_number,content_item_id,content_profile_id,platform,platform_output_type,studio_output_type,aspect_ratio,selected_clip_count,selected_assets,render_clip_list,output_title,output_caption,error_messages&limit=2");
  if(!Array.isArray(sources)||sources.length!==1)throw Error("Exact sibling gallery source unavailable");
  const source=sources[0];
  const slides=await readNycOwnerGallerySlides(env,output);
  const originalSlides=await readNycOwnerGallerySlides(env,source);
  const families=[...new Set(slides.map(s=>s.fields?.Asset_Family_Key))];
  if(!families.length||families.length>10||families.some(id=>!REC.test(String(id||""))))
    throw Error("Exact sibling gallery source family invalid");
  const assets=await supabaseRest(env,"media_assets?airtable_record_id=in.("+families.map(encodeURIComponent).join(",")+")"
    +"&select=airtable_record_id,active,do_not_use,asset_status,metadata&limit=10");
  if(!verifySiblingGalleryEvidence(output,source,slides,originalSlides,assets))
    throw Error("Exact sibling gallery ownership, media revision or rights evidence invalid");
  return {slides,pending:slides.filter(s=>s.fields["Approved For Final"]!==true).length,siblingRepair:true};
}

async function verifySiblingGalleryBytes(slide) {
  const url=slide.fields["Final Image URL"],expected=slideSha(slide),max=8*1024*1024;
  if(!CDN.test(String(url||""))||!SHA256.test(String(expected||"")))throw Error("Invalid sibling image proof");
  const response=await fetch(url,{redirect:"manual",signal:AbortSignal.timeout(12000)});
  if(response.status!==200||String(response.headers.get("Content-Type")||"").split(";")[0].trim().toLowerCase()!=="image/jpeg"||
      Number(response.headers.get("Content-Length")||0)>max||!response.body){
    try{await response.body?.cancel();}catch{}throw Error("Sibling image unavailable");
  }
  const reader=response.body.getReader(),chunks=[];let total=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;
    total+=value.byteLength;if(total>max)throw Error("Sibling image exceeds review limit");chunks.push(value);}}
  finally{try{await reader.cancel();}catch{}}
  const bytes=new Uint8Array(total);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}
  const hash=[...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(b=>b.toString(16).padStart(2,"0")).join("");
  if(total<4||bytes[0]!==255||bytes[1]!==216||hash!==expected)throw Error("Sibling image changed since QA; re-review required");
}

async function readNycOwnerGallerySlides(env, output) {
  const rows = await supabaseRest(env,
    "carousel_slides?deleted_from_carousel=eq.false"
    + "&fields->PO_Output_ID=cs." + encodeURIComponent(JSON.stringify([output.output_number]))
    + "&select=id,airtable_record_id,current_order,deleted_from_carousel,fields,updated_at"
    + "&order=current_order.asc,airtable_record_id.asc&limit=12");
  if (!Array.isArray(rows)) throw Error("Native gallery final review: slide read unavailable");
  return rows;
}

// General owner-uploaded Studio production path. Technical preparation is
// never human consent. Only the authenticated Factory click finalizes slides.
export async function preflightStudioOwnerGallery(env, output) {
  const marker = output?.error_messages?.[STUDIO_GALLERY];
  if (!marker) return null;
  const selected = output.selected_assets;
  const clips = selected?.selected_clips;
  const count = output.selected_clip_count;
  const deny = reason => { throw Error("Native gallery publication blocked: native_gallery_studio_" + reason + " (output #" + output.output_number + ")"); };
  if (marker.complete !== true || marker.human_approval_required !== true || marker.provider_writes !== 0
      || !REC.test(String(marker.request_id || "")) || !SHA256.test(String(marker.package_sha256 || ""))
      || !Number.isFinite(Date.parse(marker.prepared_at))
      || selected?.authority !== "studio_owner_uploaded_exact_source"
      || selected.production_request_record_id !== marker.request_id
      || selected[STUDIO_GALLERY]?.package_sha256 !== marker.package_sha256
      || selected[STUDIO_GALLERY]?.prepared_at !== marker.prepared_at
      || !Array.isArray(clips) || !Number.isInteger(count) || count < 2 || count > 10
      || marker.slide_count !== count || clips.length !== count
      || clips[0]?.is_cover !== true || clips.slice(1).some(c=>c.is_cover===true)
      || output.aspect_ratio !== "4:5" || output.do_not_publish !== false
      || output.auto_publish_enabled !== false || output.output_status !== "Ready for Review"
      || output.review_status !== "Review Sent" || output.publish_status !== "Not Ready"
      || output.render_status !== "Native Photo Route" || output.test_run_id || output.published_at
      || output.studio_scheduled_at || output.youtube_scheduled_publish_at || output.platform_post_url
      || output.platform_publish_response || output.error_messages?.Studio_Render_Review_Hold_Active
      || output.error_messages?.Factory_Review_Handoff_Safety_Hold_At
      || output.error_messages?.SM_2618_Creative_QA_Hold?.publishing_permitted === false) deny("review_identity_invalid");
  const fingerprint = [...new Uint8Array(await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode(JSON.stringify(clips.map(c=>[c.order,c.media_asset_record_id,c.google_drive_file_id,c.url,c.sha256])))))]
    .map(b=>b.toString(16).padStart(2,"0")).join("");
  if (fingerprint !== marker.package_sha256) deny("revision_mismatch");
  const slides = await readNycOwnerGallerySlides(env, output);
  const technical = inspectNativeGalleryPublicationPackage(output, slides.map(slide=>({
    ...slide, fields:{...slide.fields, Shared_Asset_Approved:true,"Approved For Final":true}
  })));
  if (!technical.eligible) deny("linked_package_invalid");
  for (let i=0;i<slides.length;i++) {
    const slide=slides[i], f=slide.fields||{}, proof=f[STUDIO_GALLERY], receipt=f[STUDIO_APPROVAL];
    if (!UUID.test(String(slide.id||"")) || !slide.updated_at
        || !REC.test(String(slide.airtable_record_id||""))
        || proof?.request_id!==marker.request_id || proof.package_sha256!==marker.package_sha256
        || proof.owned_media_verified!==true || proof.human_approval_required!==true
        || !SHA256.test(String(proof.sha256||"")) || proof.sha256!==clips[i].sha256
        || f["Is Cover"] !== (i===0) || f.Asset_4x5_Public_Status!=="Ready"
        || f.IG_Public_Asset_Status!=="Ready" || f.IG_Public_Asset_URL!==clips[i].url
        || f.FB_Photo_ID || f.IG_Child_Container_ID) deny("slide_evidence_invalid");
    const pending=f["Approved For Final"]===false && f.Shared_Asset_Approved===false && f["Review Status"]==="Review Sent";
    const approved=f["Approved For Final"]===true && f.Shared_Asset_Approved===true && f["Review Status"]==="Final Approved"
      && receipt?.package_sha256===marker.package_sha256 && receipt.source_sha256===proof.sha256
      && USER_RECORD.test(String(receipt.actor_record_id||"")) && receipt.provider_writes===0;
    if (!(pending||approved)) deny("slide_review_state_invalid");
  }
  const profiles=await supabaseRest(env,"content_profiles?id=eq."+encodeURIComponent(output.content_profile_id)
    +"&select=airtable_record_id&limit=2");
  if (!Array.isArray(profiles)||profiles.length!==1||!REC.test(String(profiles[0].airtable_record_id||""))) deny("profile_invalid");
  const assets=await supabaseRest(env,"media_assets?airtable_record_id=in.("+clips.map(c=>encodeURIComponent(c.media_asset_record_id)).join(",")+")"
    +"&select=airtable_record_id,active,do_not_use,asset_status,google_drive_file_id,metadata&limit=11");
  if (!Array.isArray(assets)||assets.length!==count || clips.some(c=>{
    const a=assets.find(v=>v.airtable_record_id===c.media_asset_record_id);
    return !a||a.active!==true||a.do_not_use!==false||a.asset_status!=="Available"
      ||a.google_drive_file_id!==c.google_drive_file_id||!USABLE_PHOTO_RIGHTS.has(a.metadata?.rights_status)
      ||a.metadata?.content_profile_airtable_id!==profiles[0].airtable_record_id;
  })) deny("source_rights_or_identity_invalid");
  return {slides,pending:slides.filter(s=>s.fields["Approved For Final"]!==true).length,studioOwned:true};
}

// Legacy canonical outputs pre-date typed production-request lineage. An exact
// service-owned recovery receipt and current catalog/byte proof can stage media
// for a NEW authenticated review; never fabricate a production request or inherit
// the superseded gallery's human approval. Unmarked outputs have zero extra reads.
// A local AP1C attempt counter is not, by itself, evidence of a successful
// provider creation. Accept only the recorded, exact pre-creation failures,
// complete current-owner no-overlap proof, and a preserved original receipt.
// The ordinary legacy path still requires an absent historical attempt.
export function legacyOwnedPrecreationHistoryEligible(output, marker, visibility) {
  if (visibility?.actual_provider_attempt_count_was_absent === true) return true;
  if (visibility?.actual_provider_attempt_count_was_absent !== false ||
      output?.platform !== "Instagram" || output?.platform_output_type !== "Instagram Carousel") return false;
  const history=marker?.original_error_messages, local=visibility?.original_local_dispatch_history;
  const pre=history?.Studio_Overdue_Preflight_Repair_20261120;
  const lane=history?.Studio_Overdue_Provider_Lane_V2_20261120;
  const proof=visibility?.current_visible_page_album_and_caption_reconciliation;
  if (!history || !local || !pre || !lane || !proof ||
      history.P1_2340_Ambiguous_Child_Retry_Hold ||
      pre.stage!=="AP1C Instagram Carousel child preparation" ||
      pre.no_saved_creation_identity_found!==true || pre.existing_slide_records_preserved!==true ||
      pre.publish_retry_authorized!==false || pre.fresh_human_approval_required!==true ||
      pre.provider_publication_unverified!==true ||
      pre.prior_dispatch_count!==2 || lane.lane!=="prior_dispatch_no_exact_remote_id" ||
      lane.new_upload_authorized!==false || Number(history.Publish_Attempt_Count)!==1 ||
      Number(local.Publish_Attempt_Count)!==1 || Number(history.Studio_Publish_Dispatch_Count)!==2 ||
      Number(local.Studio_Publish_Dispatch_Count)!==2 ||
      local.IG_Carousel_Error_Message!==history.IG_Carousel_Error_Message ||
      pre.prior_ig_carousel_error_message!==history.IG_Carousel_Error_Message ||
      proof.distinct_source_photos_seen!==0 || proof.max_same_album_overlap!==0 ||
      !Number.isSafeInteger(proof.posts) || proof.posts<1 || !Number.isSafeInteger(proof.provider_stills) || proof.provider_stills<1)
    return false;
  // Reject archived identity/ambiguity fields, not just the now-clear active bag.
  const identity=/^(?:Platform_(?:Post|Media)_ID|IG_Carousel_(?:Parent_Container_ID|Published_Media_ID|Child_Container_IDs?|Children_JSON|Parent_Poll_Attempt_Count)|IG_Child_Container_ID|FB_Photo_ID|FB_Post_ID|Provider_(?:Creation|Post|Media)_ID|Remote_(?:Creation|Post|Media)_ID)$/i;
  if (Object.entries(history).some(([k,v])=>identity.test(k)&&
      ![null,undefined,false,0,"","0","false","null","[]","{}"].includes(v))) return false;
  const error=history.IG_Carousel_Error_Message;
  return typeof error==="string" && (
    /^QA-IG-AP1C-DUPLICATE-SLIDE-SETS: AP1C slide-set mismatch: final view \d+, public-ready \d+, expected \d+; not creating an incomplete carousel\. QA-IG-AP1C-RETRY-FENCED: inspect exact slide identities before rearming\.$/.test(error)
    || error==="AP1C child creation failed for slide 1. HTTP 400: (#100) The parameter image_url is required"
  );
}

// A replacement gallery whose original was never handed to a publisher has no
// possible duplicate, so it needs no page reconciliation receipt. This reads
// only saved facts: the archived original history holds nothing but its review
// date, it was still "Not Ready", and no send, attempt, lock, provider or
// container evidence exists. Any such trace keeps the ordinary receipt rule.
const SEND_TRACE=/dispatch|attempt|publish_(?:started|locked|error|retry|status)|platform_(?:post|media)_id|photo_id|post_id|container|children|provider|remote_/i;
export function legacyOwnedNeverSent(output, marker) {
  const bag=output?.error_messages||{}, hold=marker?.original_hold, past=marker?.original_review_history;
  if (!marker || Object.hasOwn(bag,"SM_4630_Current_Visibility_Review_Handoff_v1") ||
      marker.provider_reconciliation_claimed!==false || Object.hasOwn(marker,"original_error_messages") ||
      hold?.operation!=="false_human_revision_reclassification" || hold.previous_publish_status!=="Not Ready" ||
      hold.publishing_authorized!==false || output.fb_publish_status || output.publish_next_retry_at ||
      !past || typeof past!=="object" || Object.keys(past).join()!=="Review_Decision_At" ||
      !Number.isFinite(Date.parse(past.Review_Decision_At||"")) ||
      !marker.original_caption || marker.original_caption===output.output_caption) return false;
  return !Object.keys(bag).some(k=>SEND_TRACE.test(k));
}

export async function preflightLegacyOwnedGallery(env, output) {
  const bag=output?.error_messages||{}, key=legacyMarkerKey(bag);
  if (!key) return null;
  const m=bag[key], selected=output.selected_assets, clips=selected?.selected_clips, count=output.selected_clip_count;
  const v=bag.SM_4630_Current_Visibility_Review_Handoff_v1||{};
  const deny=reason=>{throw Error("Native gallery publication blocked: native_gallery_legacy_owned_"+reason+" (output #"+output.output_number+")");};
  if (!UUID.test(String(output.id||""))||!REC.test(String(output.airtable_record_id||""))||
      !UUID.test(String(output.content_item_id||""))||!UUID.test(String(output.content_profile_id||""))||
      !Number.isSafeInteger(output.output_number)||output.output_number<1||
      !["Instagram Carousel","Facebook Photo Set"].includes(output.platform_output_type)||
      (output.platform_output_type==="Instagram Carousel"? output.platform!=="Instagram":output.platform!=="Facebook")||
      m.legacy_request_id_absent!==true||m.owner_selection_claimed!==false||
      m.fresh_authenticated_approval_required!==true||m.publishing_authorized!==false||m.provider_writes!==0||
      !SHA256.test(String(m.package_sha256||""))||!Number.isFinite(Date.parse(m.at||""))||
      !Number.isFinite(Date.parse(output.updated_at||""))||
      (!legacyOwnedNeverSent(output,m)&&(
      !legacyOwnedPrecreationHistoryEligible(output,m,v)||v.provider_writes!==0||
      v.publishing_authorized!==false||v.historical_nonpublication_proved!==false||
      v.fresh_authenticated_approval_required!==true||v.replacement_receipt!==key||
      v.current_visible_page_album_and_caption_reconciliation?.correct_owner!==true||
      v.current_visible_page_album_and_caption_reconciliation?.published_posts_bounded_complete!==true||
      v.current_visible_page_album_and_caption_reconciliation?.exact_caption_match!==false||
      v.current_visible_page_album_and_caption_reconciliation?.complete_album_match!==false))||
      !m.prior_selected_assets||!Array.isArray(m.prior_render_clip_list)||
      selected?.authority!=="verified_owned_catalog_recovery_proposal"||selected.production_request_record_id||
      selected[key]?.package_sha256!==m.package_sha256||selected[key]?.legacy_request_id_absent!==true||
      selected[key]?.human_approval_required!==true||!Array.isArray(clips)||!Number.isInteger(count)||
      count<2||count>10||clips.length!==count||!Array.isArray(m.sources)||m.sources.length!==count||
      clips[0]?.is_cover!==true||clips.slice(1).some(c=>c.is_cover===true)||
      output.aspect_ratio!=="4:5"||output.do_not_publish!==false||output.auto_publish_enabled!==false||
      output.output_status!=="Ready for Review"||output.review_status!=="Review Sent"||
      output.publish_status!=="Not Ready"||output.render_status!=="Native Photo Route"||output.test_run_id||
      output.published_at||output.scheduled_post_date||output.studio_scheduled_at||
      output.youtube_scheduled_publish_at||output.platform_post_url||output.platform_publish_response||
      output.platform_publish_response_text||output.publish_hold_reason||output.publish_hold_source||output.publish_hold_set_at||
      bag.Studio_Render_Review_Hold_Active||bag.Factory_Review_Handoff_Safety_Hold_At||
      bag.SM_2618_Creative_QA_Hold?.publishing_permitted===false||
      ["Studio_Publish_Dispatch_At","Studio_Publish_Dispatch_Note","Publish_Started_At","Last_Publish_Attempt_At",
        "Publish_Locked_By","Publish_Locked_At","Platform_Post_ID","Platform_Media_ID","IG_Carousel_Parent_Container_ID",
        "IG_Carousel_Published_Media_ID"].some(k=>String(bag[k]??"").trim())||
      ["Studio_Publish_Dispatch_Count","Publish_Attempt_Count","IG_Carousel_Parent_Poll_Attempt_Count"].some(k=>Number(bag[k]||0)!==0))
    deny("review_identity_invalid");
  const fingerprint=[...new Uint8Array(await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode(JSON.stringify(clips.map(c=>[c.order,c.media_asset_record_id,c.google_drive_file_id,c.url,c.sha256])))))]
    .map(x=>x.toString(16).padStart(2,"0")).join("");
  if (fingerprint!==m.package_sha256||clips.some((c,i)=>{
    const a=m.sources[i];
    return a?.record!==c.media_asset_record_id||a?.id!==c.google_drive_file_id||
      !SHA256.test(String(a.sha256||""))||a.final_sha256!==c.sha256||
      !SHA256.test(String(c.sha256||""))||!CDN.test(c.url)||!c.url.endsWith(c.sha256+".jpg");
  })||new Set(m.sources.map(a=>a.sha256)).size!==count) deny("revision_mismatch");
  // Verify current legacy lineage; absence is certifiable without an invented request.
  const parents=await supabaseRest(env,"content_items?id=eq."+encodeURIComponent(output.content_item_id)
    +"&select=id,airtable_record_id,content_profile_id,production_request_id&limit=2");
  if (!Array.isArray(parents)||parents.length!==1||parents[0].id!==output.content_item_id||
      !REC.test(String(parents[0].airtable_record_id||""))||parents[0].content_profile_id!==output.content_profile_id||
      parents[0].production_request_id!==null) deny("parent_lineage_invalid");
  const links=await supabaseRest(env,"production_request_outputs?platform_output_id=eq."+encodeURIComponent(output.id)
    +"&select=id&limit=1");
  if (!Array.isArray(links)||links.length!==0) deny("unexpected_production_request_link");
  const slides=await readNycOwnerGallerySlides(env,output);
  const technical=inspectNativeGalleryPublicationPackage(output,slides.map(s=>({...s,fields:{...s.fields,Shared_Asset_Approved:true,"Approved For Final":true}})));
  if (!technical.eligible) deny("linked_package_invalid");
  for (let i=0;i<slides.length;i++){
    const slide=slides[i],f=slide.fields||{},proof=f[key],approval=f[LEGACY_APPROVAL];
    if(!UUID.test(String(slide.id||""))||!slide.updated_at||!REC.test(String(slide.airtable_record_id||""))||
       proof?.package_sha256!==m.package_sha256||proof?.sha256!==clips[i].sha256||
       proof?.source_sha256!==m.sources[i].sha256||proof?.human_approval_required!==true||
       !oneLink(f["Content Item"],parents[0].airtable_record_id)||
       f["Is Cover"]!==(i===0)||f.Asset_4x5_Public_Status!=="Ready"||
       f.IG_Public_Asset_Status!=="Ready"||f.IG_Public_Asset_URL!==clips[i].url||
       f.FB_Photo_ID||f.IG_Child_Container_ID)deny("slide_evidence_invalid");
    const pending=f["Approved For Final"]===false&&f.Shared_Asset_Approved===false&&f["Review Status"]==="Review Sent";
    const approved=f["Approved For Final"]===true&&f.Shared_Asset_Approved===true&&f["Review Status"]==="Final Approved"&&
      approval?.package_sha256===m.package_sha256&&approval.source_sha256===proof.sha256&&
      USER_RECORD.test(String(approval.actor_record_id||""))&&approval.provider_writes===0;
    if(!(pending||approved))deny("slide_review_state_invalid");
  }
  const profiles=await supabaseRest(env,"content_profiles?id=eq."+encodeURIComponent(output.content_profile_id)
    +"&select=airtable_record_id&limit=2");
  if (!Array.isArray(profiles)||profiles.length!==1||!REC.test(String(profiles[0].airtable_record_id||""))) deny("profile_invalid");
  // Only required metadata leaves Supabase. Media bytes are verified on the
  // CDN upon a genuine authenticated finalization, never from database blobs.
  const assets=await supabaseRest(env,"media_assets?airtable_record_id=in.("+clips.map(c=>encodeURIComponent(c.media_asset_record_id)).join(",")+")"
    +"&select=airtable_record_id,active,do_not_use,asset_status,google_drive_file_id,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id&limit=11");
  if (!Array.isArray(assets)||assets.length!==count||clips.some(c=>{
    const a=assets.find(v=>v.airtable_record_id===c.media_asset_record_id);
    return !a||a.active!==true||a.do_not_use!==false||a.asset_status!=="Available"||
      a.google_drive_file_id!==c.google_drive_file_id||a.rights!=="Owned"||a.profile!==profiles[0].airtable_record_id;
  })) deny("source_rights_or_identity_invalid");
  return {slides,pending:slides.filter(s=>s.fields["Approved For Final"]!==true).length,legacyOwned:true,legacyKey:key};
}

async function preflightOwnerPhotoSwap(env, output) {
  const slides = await readNycOwnerGallerySlides(env, output), sources = output.error_messages[OWNER_SWAP].slides;
  const checked = inspectNativeGalleryPublicationPackage(output, slides.map(s => ({ ...s, fields: { ...s.fields, Shared_Asset_Approved: true, "Approved For Final": true } })));
  if (!checked.eligible || output.output_status !== "Ready for Review" || output.review_status !== "Review Sent" || output.published_at
      || !Array.isArray(sources) || slides.some((s, i) => !SHA256.test(String(sources[i] || "")) || s.fields[OWNER_SWAP]?.sha256 !== sources[i])) {
    throw Error("Native gallery publication blocked: swapped photos changed (output #" + output.output_number + ")");
  }
  return { slides, pending: slides.filter(s => s.fields["Approved For Final"] !== true).length, ownerSwap: true };
}

export async function preflightNycOwnerGalleryApproval(env, output) {
  if (output?.error_messages?.[OWNER_SWAP]) return preflightOwnerPhotoSwap(env, output);
  if (legacyMarkerKey(output?.error_messages)) return preflightLegacyOwnedGallery(env,output);
  if (output?.error_messages?.[STUDIO_GALLERY]) return preflightStudioOwnerGallery(env, output);
  if (siblingGalleryReviewEligible(output)) return preflightSiblingGallery(env,output);
  if (!nycOwnerGalleryApprovalEligible(output)) return null;
  const slides = await readNycOwnerGallerySlides(env, output);
  const asIfFinal = slides.map(slide => ({
    ...slide,
    fields: { ...slide.fields, Shared_Asset_Approved: true, "Approved For Final": true },
  }));
  // Verify ALL independent exact link, order, 4:5 CDN, selected/render
  // manifest, source lineage and READY guards without declaring human approval.
  const technical = inspectNativeGalleryPublicationPackage(output, asIfFinal);
  const expected = NYC_FACTORY_FINAL_REVIEW.get(String(output.airtable_record_id)).slides;
  if (!technical.eligible || technical.slide_count !== expected) {
    throw Error("Native gallery preapproval blocked: "
      + (technical.eligible ? "native_gallery_verified_slide_count_mismatch" : technical.reason)
      + " (output #" + output.output_number + ")");
  }
  for (const slide of slides) {
    const f = slide.fields || {};
    const qa = f.SM_NYC_AI_Creative_QA_20261122 || {};
    if (!UUID.test(String(slide.id || "")) || !slide.updated_at
        || !RECOVERED_SLIDE_RECORD.test(String(slide.airtable_record_id || ""))
        || qa.brand_verified !== true || qa.source_owner_rights_verified !== true
        || qa.publishing_authorized !== false
        || !SHA256.test(String(qa.verified_branded_sha256 || ""))
        || (f.Shared_Asset_Approved === true) !== (f["Approved For Final"] === true)
        || (![ "Review Sent", "Final Approved" ].includes(String(f["Review Status"] || "")))
        || (f["Review Status"] === "Final Approved" && f["Approved For Final"] !== true)) {
      throw Error("Native gallery preapproval blocked: independent slide evidence/decision invalid");
    }
  }
  return { slides, pending: slides.filter(slide => slide.fields["Approved For Final"] !== true).length };
}

/**
 * Only called by an authenticated NEW Factory Approve operation that carries
 * its real submitter ID. No background worker or historic receipt can mark
 * slides final. Partial same-output CAS writes are safe to retry: the parent
 * stays RFR and the unmodified publication gate still requires every expected slide.
 */
export async function finalizeNycOwnerGalleryOnFactoryClick(env, output, {
  requestId, approvedByUserRecordId, submittedAt, originalIntentRecovery = false,
} = {}) {
  const proof = await preflightNycOwnerGalleryApproval(env, output);
  if (originalIntentRecovery && !originalIntentCoversGallery({requestId,approvedByUserRecordId,submittedAt},output,proof)) {
    throw Error("Original Factory intent recovery: gallery revision changed; fresh review required");
  }
  if (!proof || !proof.pending) return proof;
  if ((proof.legacyOwned || proof.ownerSwap) && originalIntentRecovery) throw Error("Legacy owned replacement requires a new authenticated approval, not historical intent replay");
  // A historic Failed/accepted batch must never silently consent to NEW
  // corrected slides. Require the Factory request itself to postdate the
  // explicit owner hold release recorded on the canonical output.
  if (!USER_RECORD.test(String(approvedByUserRecordId || ""))
      || !/^[A-Za-z0-9_-]{8,128}$/.test(String(requestId || ""))
      || !Number.isFinite(Date.parse(String(submittedAt || "")))
      || (proof.legacyOwned
        ? Date.parse(submittedAt) < Math.max(Date.parse(output.error_messages[proof.legacyKey].at),Date.parse(output.updated_at))
        : proof.ownerSwap
        ? !(Date.parse(submittedAt) >= Date.parse(output.error_messages[OWNER_SWAP].prepared_at))
        : proof.studioOwned
        ? Date.parse(submittedAt) < Date.parse(output.error_messages[STUDIO_GALLERY].prepared_at)
        : (!Number.isFinite(Date.parse(String(output.publish_hold_released_at || "")))
          || Date.parse(submittedAt) < Date.parse(output.publish_hold_released_at)))
      || (proof.siblingRepair && Date.parse(submittedAt)<Date.parse(siblingMarker(output.error_messages).at))) {
    throw Error("Native gallery final approval requires a new authenticated Factory submitter and request AFTER the owner hold release");
  }
  if (proof.siblingRepair || proof.studioOwned || proof.legacyOwned || proof.ownerSwap) {
    // Fresh public bytes, bounded to one image at a time; no provider calls.
    for(const slide of proof.slides) await verifySiblingGalleryBytes(slide);
  }
  const now = new Date().toISOString();
  for (const slide of proof.slides) {
    const f = slide.fields;
    if (f["Approved For Final"] === true && f.Shared_Asset_Approved === true) continue;
    const approvedFields = {
      ...f,
      "Approved For Final": true,
      Shared_Asset_Approved: true,
      "Review Status": "Final Approved",
      [proof.legacyOwned ? LEGACY_APPROVAL : proof.studioOwned ? STUDIO_APPROVAL : "SM_Factory_NYC_Final_Slide_Approval_2371"]: {
        ...(proof.legacyOwned ? {package_sha256:output.error_messages[proof.legacyKey].package_sha256} : {}),
        ...(proof.studioOwned ? {package_sha256:output.error_messages[STUDIO_GALLERY].package_sha256} : {}),
        at: now,
        actor_record_id: approvedByUserRecordId,
        actor_provenance: "new_authenticated_factory_approve_click",
        request_id: requestId,
        output_number: output.output_number,
        slide_order: slide.current_order,
        exact_final_image_url: f["Final Image URL"],
        source_sha256: slideSha(slide),
        provider_writes: 0,
      },
    };
    const selector = "carousel_slides?id=eq." + encodeURIComponent(slide.id)
      + "&airtable_record_id=eq." + encodeURIComponent(slide.airtable_record_id)
      + "&updated_at=eq." + encodeURIComponent(slide.updated_at)
      + "&deleted_from_carousel=eq.false";
    const patched = await supabaseRest(env, selector, {
      method: "PATCH",
      body: { fields: approvedFields, updated_at: now },
      headers: { Prefer: "return=representation" },
    });
    if (!Array.isArray(patched) || patched.length !== 1) {
      throw Error("Native gallery slide changed during authenticated final approval; output remains unapproved");
    }
  }
  // The ORIGINAL publisher guard verifies fresh persisted final decisions.
  return assertSupabaseNativeGalleryPublicationPackage(env, output);
}
