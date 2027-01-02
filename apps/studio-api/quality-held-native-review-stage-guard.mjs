/**
 * #5787: evidence-bound legacy native TikTok owner-hold review staging contract.
 *
 * No database, object-store, scheduler, provider, approval, or renderer writes.
 * This is the guard for a future protected stage adapter, not a live repair
 * writer. The existing gallery enrollment and sibling rebuild are NOT safe
 * substitutes for this historical scheduled/dispatch-held output.
 */
const REC=/^rec[A-Za-z0-9]{14}$/;
const SHA=/^[a-f0-9]{64}$/;
const FILE=/^[A-Za-z0-9_-]{20,}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nativePreview=(id,slot)=>"https://media.chicagoshining.com/studio/previews/lettered/"+id+"/"+slot+".jpg";
const stable=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const date=x=>Number.isFinite(Date.parse(x))?new Date(x).toISOString():null;
const denied=reason=>({ok:false,reason,stage_authorized:false,publication_authorized:false});
const digest=async value=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(stable(value))))].map(x=>x.toString(16).padStart(2,"0")).join("");
const sourceShape=a=>({airtable_record_id:a.airtable_record_id,asset_name:a.asset_name,google_drive_file_id:a.google_drive_file_id,media_class:a.media_class,active:a.active,do_not_use:a.do_not_use,asset_status:a.asset_status,rights:a.rights,profile:a.profile,transfer_id:a.transfer_id,location:a.location});
const slideShape=s=>({airtable_record_id:s.airtable_record_id,current_order:s.current_order,preview_url:s.preview_url,deleted:s.deleted});
const sortedRows=rows=>rows.map(slideShape).sort((a,b)=>a.airtable_record_id.localeCompare(b.airtable_record_id));

/** Server-derived row, slides and source records must be current readbacks.
 * Manifest must be the reviewed exact protected private artifact, not caller-admitted JSON.
 * historicalProviderEvidenceSha256 is a trusted, complete snapshot fingerprint
 * of dispatch, attempt, receipts, locks and provider history; missing fails.
 */
export async function prepareHeldTikTokReviewIntent({manifest,row,legacySlides,sourceRows,historicalProviderEvidenceSha256}={}){
 const prior=manifest?.output;
 if(manifest?.schema!=="studio.held-tiktok-same-output-correction-candidate.1"||
    !Number.isSafeInteger(manifest.output_number)||manifest.output_number<=0||manifest.stage_verified!==false||manifest.owner_hold_unchanged!==true||
    manifest.publication_authorized!==false||manifest.approval_authorized!==false||
    manifest.requires_fresh_human_approval!==true||!prior||row?.output_number!==manifest.output_number||prior.output_number!==manifest.output_number||!REC.test(row?.airtable_record_id||"")||row.airtable_record_id!==prior.airtable_record_id||
    !UUID.test(row.id||"")||row.id!==prior.id||!UUID.test(row.content_item_id||"")||row.content_item_id!==prior.content_item_id||
    !UUID.test(row.content_profile_id||"")||row.content_profile_id!==prior.content_profile_id||!REC.test(manifest.profile_record_id||"")||row.platform!=="TikTok"||row.studio_output_type!=="Multi-Photo"||
    row.platform_output_type!=="TikTok Slideshow"||row.aspect_ratio!=="9:16"||
    row.output_status!=="Approved for Publishing"||row.review_status!=="Approved"||
    row.publish_status!=="Ready to Publish"||row.render_status!=="Native Photo Route"||
    row.do_not_publish!==true||!row.publish_hold_reason||row.publish_hold_reason!==prior.publish_hold_reason||row.auto_publish_enabled!==false||
    row.publish_retry_eligible!==false||row.selected_clip_count!==8||row.tiktok_draft_status!=="Needs Asset Repair"||
    row.published_at!==null||row.platform_post_url!==null||
    String(row.historic_dispatch_count)!==String(prior.historic_dispatch_count)||String(row.historic_attempt_count)!==String(prior.historic_attempt_count)||
    !Number.isSafeInteger(Number(row.historic_dispatch_count))||Number(row.historic_dispatch_count)<1||
    !Number.isSafeInteger(Number(row.historic_attempt_count))||Number(row.historic_attempt_count)<1||
    !date(row.updated_at)||date(row.updated_at)!==date(prior.updated_at)||
    !date(row.scheduled_post_date)||date(row.scheduled_post_date)!==date(prior.scheduled_post_date)||
    !date(row.studio_scheduled_at)||date(row.studio_scheduled_at)!==date(prior.studio_scheduled_at)||
    !SHA.test(historicalProviderEvidenceSha256||""))
   return denied("exact_owner_hold_or_provider_history_unverified");
 if(!Array.isArray(legacySlides)||legacySlides.length!==16||
    !Array.isArray(manifest.legacy_slides)||manifest.legacy_slides.length!==16||
    new Set(legacySlides.map(s=>s.airtable_record_id)).size!==16||
    legacySlides.some(s=>!REC.test(s.airtable_record_id)||s.deleted!==false||
         !Number.isInteger(s.current_order)||s.current_order<1||s.current_order>8||
         ![0,1,2,3,4,5,6,7].some(i=>s.preview_url===nativePreview(row.airtable_record_id,i)))||
    [1,2,3,4,5,6,7,8].some(i=>legacySlides.filter(s=>s.current_order===i).length!==2)||
    stable(sortedRows(legacySlides))!==stable(sortedRows(manifest.legacy_slides)))
   return denied("legacy_slide_snapshot_changed");
 if(!Array.isArray(sourceRows)||sourceRows.length!==8||
    !Array.isArray(manifest.sources)||manifest.sources.length!==8||
    new Set(sourceRows.map(s=>s.airtable_record_id)).size!==8||
    new Set(manifest.sources.map(s=>s.airtable_record_id)).size!==8||
    new Set(sourceRows.map(s=>s.google_drive_file_id)).size!==8||
    new Set(sourceRows.map(s=>s.transfer_id)).size!==8)
   return denied("source_count_or_uniqueness_unverified");
 if(!Array.isArray(manifest.replace_slots)||manifest.replace_slots.length<1||manifest.replace_slots.length>=8||
   new Set(manifest.replace_slots).size!==manifest.replace_slots.length||
   manifest.replace_slots.some(i=>!Number.isInteger(i)||i<1||i>8))return denied("replacement_slots_unverified");
 const replace=new Set(manifest.replace_slots);
 const byId=new Map(sourceRows.map(s=>[s.airtable_record_id,s]));
 const sources=[];
 for(let i=0;i<8;i++){
   const picked=manifest.sources[i],r=byId.get(picked?.airtable_record_id);
   if(!r||picked.order!==i+1||!REC.test(picked.airtable_record_id||"")||
      picked.action!==(replace.has(i+1)?"replace":"retain")||!picked.visual_evidence||
      picked.legacy_preview_url!==nativePreview(row.airtable_record_id,i)||
      stable(sourceShape(r))!==stable(sourceShape(picked))||r.profile!==manifest.profile_record_id||r.rights!=="Owned"||
      r.media_class!=="Image"||r.active!==true||r.do_not_use!==false||r.asset_status!=="Available"||
      !FILE.test(r.google_drive_file_id||"")||!/^LIB-[a-f0-9]{18}$/.test(r.transfer_id||"")||
      !r.location)
       return denied("source_identity_rights_or_visual_plan_changed");
   sources.push({order:i+1,action:picked.action,legacy_preview_url:picked.legacy_preview_url,...sourceShape(r)});
 }
 const intent={schema:"studio.held-tiktok-review-only-stage-intent.1",output_number:manifest.output_number,record_id:row.airtable_record_id,
   output_id:row.id,content_item_id:row.content_item_id,profile_id:row.content_profile_id,profile_record_id:manifest.profile_record_id,
   target_version:date(row.updated_at),legacy_slide_snapshot_sha256:await digest(sortedRows(legacySlides)),
   historic_provider_evidence_sha256:historicalProviderEvidenceSha256,
   hold_reason:row.publish_hold_reason,hold_active:true,prior_schedule:date(row.studio_scheduled_at),
   requires_fresh_human_approval:true,provider_writes_authorized:false,original_source_writes_authorized:false,
   output_writes_authorized:false,publication_authorized:false,review_only:true,sources};
 return {ok:true,...intent,intent_sha256:await digest(intent),stage_authorized:true};
}

/**
 * Checks the exact future private-stage receipt against the still-current
 * readback intent and independent trusted original + staged byte verifier.
 * The successful return is a review-only receipt, NOT a Factory status
 * mutation, approval, schedule change, or publisher authorization.
 */
export async function verifyHeldTikTokStage({intent,currentIntent,receipt,verifyOriginalAndStagedBytes}={}){
 if(!intent?.ok||intent.stage_authorized!==true||!currentIntent?.ok||
    typeof verifyOriginalAndStagedBytes!=="function"||
    intent.hold_active!==true||intent.review_only!==true||
    intent.provider_writes_authorized!==false||intent.output_writes_authorized!==false||
    intent.original_source_writes_authorized!==false||intent.publication_authorized!==false||
    intent.requires_fresh_human_approval!==true||!Array.isArray(intent.sources)||intent.sources.length!==8||
    stable(intent)!==stable(currentIntent)||
    receipt?.schema!=="studio.held-tiktok-review-only-stage-receipt.1"||
    receipt.intent_sha256!==intent.intent_sha256||receipt.output_number!==intent.output_number||
    receipt.record_id!==intent.record_id||receipt.target_version!==intent.target_version||
    receipt.legacy_slide_snapshot_sha256!==intent.legacy_slide_snapshot_sha256||
    receipt.historic_provider_evidence_sha256!==intent.historic_provider_evidence_sha256||
    receipt.hold_active!==true||receipt.provider_writes!==0||receipt.output_writes!==0||
    receipt.original_source_writes!==0||receipt.publication_authorized!==false||
    receipt.requires_fresh_human_approval!==true||
    !Array.isArray(receipt.assets)||receipt.assets.length!==8)
   return denied("protected_stage_receipt_missing_or_stale");
 const {ok,stage_authorized,intent_sha256,...signed}=intent;
 if(await digest(signed)!==intent_sha256)return denied("stage_intent_fingerprint_invalid");
 const hashes=new Set(),keys=new Set();
 for(let i=0;i<8;i++){
    const a=receipt.assets[i],s=intent.sources[i];
    if(a?.order!==s.order||a.media_asset_id!==s.airtable_record_id||
       a.drive_id!==s.google_drive_file_id||a.transfer_id!==s.transfer_id||
       !SHA.test(a.source_sha256||"")||!SHA.test(a.sha256||"")||
       a.geometry!=="1080x1920"||a.mime_type!=="image/jpeg"||
       !Number.isSafeInteger(a.byte_count)||a.byte_count<1024||a.byte_count>8*1024*1024||
       a.watermarked!==true||a.lettered!==false||
       a.private_object_key!=="studio/private/quality-held-tiktok/"+intent.output_number+"/"+intent.intent_sha256+"/slide-"+String(i+1).padStart(2,"0")+"-"+a.sha256+".jpg"||
       hashes.has(a.sha256)||keys.has(a.private_object_key))
      return denied("staged_image_identity_geometry_or_security_unverified");
    hashes.add(a.sha256);keys.add(a.private_object_key);
    if(await verifyOriginalAndStagedBytes({intent,source:s,artifact:a})!==true)
      return denied("independent_source_and_artifact_bytes_unverified");
 }
 return {ok:true,stage_verified:true,output_number:intent.output_number,record_id:intent.record_id,
    intent_sha256:intent.intent_sha256,asset_count:8,hold_active:true,
    publication_authorized:false,approval_authorized:false,
    requires_fresh_human_approval:true,output_writes:0,provider_writes:0};
}
