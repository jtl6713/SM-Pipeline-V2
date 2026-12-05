// #3096: exact owner-authorized exception evidence. This module is a pure
// fail-closed precondition; it neither schedules nor permits provider calls.
import { inspectNativeGalleryPublicationPackage } from "./native-gallery-package-guard.mjs";
import { renderingReviewHoldPresent } from "./rendering-review-publication-hold.mjs";
export const SELECTIVE_GALLERY_CANDIDATE=Object.freeze({
  "number": 10506,
  "record_id": "recO7nabPyasvJ1bF",
  "uuid": "6d12f01f-3e58-4fec-9482-f046ce1d05c8",
  "profile_record_id": "recT2rbKX3MF7cVFU",
  "profile_uuid": "3d0d5221-9e53-4513-972c-67b70963a97d",
  "content_record_id": "recauiW6Q3pbGpBJ0",
  "content_uuid": "87fb4c5d-967f-40a4-98b5-67e99313dce4",
  "caption": "Catch the Buckingham Fountain spraybow in the heart of Grant Park, then come back after dark for the light-and-music show. Make it a mini adventure with a rose garden stroll and a lakefront walk to the Museum Campus for those classic skyline views. Save this for a sunny day and tag who’s coming with you!\n\n#Chicago #BuckinghamFountain #GrantPark #LakefrontTrail #MuseumCampus",
  "approval_at": "2026-11-12T05:18:50.321Z",
  "dispatch_at": "2026-11-12T05:18:53.619Z",
  "dispatch_note": "held until 2026-11-22T17:30:00.000Z",
  "original_due": "2026-11-28T09:31:00.000Z",
  "prior_provider_scan": "provider_scan_incomplete_no_negative_proof",
  "provider_candidate_count": 0,
  "provider_audit_run": "46317054202",
  "provider_job": "141516394934",
  "fence_job": "141516394977",
  "media_job": "141516394960",
  "verified_at": "2026-11-29T22:21:33.748Z",
  "slides": [
    {
      "id": "recvDv1UuWM0kSLHa",
      "family": "recmwsYKWVMUZfymm",
      "drive": "1ZtDOGKsQKM6IkBjO8Wl4Qqsp31hj09SC",
      "sha256": "76fb30561410ce59dd315795af48c3be106baba3d56eae0724ec56aeeb8d6c5e",
      "bytes": 294179,
      "url": "https://media.chicagoshining.com/studio/previews/lettered/recO7nabPyasvJ1bF/0.jpg"
    },
    {
      "id": "recYC8C0whU5wflFf",
      "family": "recEhz7nFUBAQIpOE",
      "drive": "1y4O3YbTxAYQKOZhOcsJ5XDWfUwagEszD",
      "sha256": "203d697014e6310130f793a63b29946bd8034abcd8d79c74f1b9cc2df6cd1f3b",
      "bytes": 272461,
      "url": "https://media.chicagoshining.com/studio/previews/lettered/recO7nabPyasvJ1bF/1.jpg"
    },
    {
      "id": "rec7EO3j6CdBhpSfY",
      "family": "recKg1cthrcQir1AN",
      "drive": "1OXD91-GK05j7YL41uwUa1WJxUB223Wkk",
      "sha256": "ae378d06c3a53ae4d4a9607686185b345891958fc30c615e5d423a9f5b28c59b",
      "bytes": 335696,
      "url": "https://media.chicagoshining.com/studio/previews/lettered/recO7nabPyasvJ1bF/2.jpg"
    },
    {
      "id": "rect5OUlUm4y3aoj0",
      "family": "recwxNyj5eSLBuuB5",
      "drive": "1OJdAUNfBk5s-rEo9TikJMTKJrB5XcqYP",
      "sha256": "538767f3f399b52714f98f272d67524650742c353ec9daf8d88720e06352d3fa",
      "bytes": 219004,
      "url": "https://media.chicagoshining.com/studio/previews/lettered/recO7nabPyasvJ1bF/3.jpg"
    }
  ]
});
export const SELECTIVE_GALLERY_RECEIPT="Studio_3096_Selective_Duplicate_Risk_Receipt";
const c=SELECTIVE_GALLERY_CANDIDATE;
const ms=v=>Date.parse(String(v??""));
const sameTime=(a,b)=>Number.isFinite(ms(a))&&ms(a)===ms(b);
const has=v=>v!=null&&String(v).trim()!=="";
const deny=reason=>({ok:false,reason});
const zero=v=>!has(v)||Number(v)===0;
const emptyResponse=v=>v==null||v===false||["","null","{}","[]"].includes(typeof v==="object"?JSON.stringify(v):String(v).trim());
const clipMatches=(x,s,i)=>x&&Number(x.order)===i+1&&(x.url||x.src)===s.url&&
  (x.mediaAssetRecordId||x.media_asset_record_id)===s.family&&(x.googleDriveFileId||x.google_drive_file_id)===s.drive;
export function selectiveGalleryEvidence(entry,nowMs,{committed=false}={}){
  const r=entry?.row,f=entry?.record?.fields,b=r?.error_messages;
  if(!r||!f||!b||!Number.isFinite(nowMs)||entry.record.id!==c.record_id||r.airtable_record_id!==c.record_id||
     r.output_number!==c.number||r.id!==c.uuid||entry.profileId!==c.profile_record_id||entry.profileUuid!==c.profile_uuid||
     r.content_profile_id!==c.profile_uuid||r.content_item_id!==c.content_uuid||r.content_item_airtable_id!==c.content_record_id||
     r.platform!=="Facebook"||r.platform_output_type!=="Facebook Photo Set"||r.studio_output_type!=="Multi-Image Post")
    return deny("selective_canary_exact_identity_required");
  if(r.review_status!=="Approved"||r.output_status!=="Approved for Publishing"||r.render_status!=="Native Photo Route"||
     r.publish_method!=="Automated"||r.do_not_publish!==false||r.auto_publish_enabled!==true||r.publish_retry_eligible===false||
     !["Ready to Schedule","Ready to Publish"].includes(r.publish_status)||r.fb_publish_status!=="Ready for Assets"||
     b.FB_Resolved_Publish_Mode!=="Multi-Photo Collage"||r.test_run_id||r.published_at||r.platform_post_url||
     r.publish_hold_reason||r.publish_hold_set_at||r.publish_hold_released_at||r.publish_next_retry_at||
     renderingReviewHoldPresent(k=>f[k]??b[k])||b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||
     b.Manual_Fallback_Required===true||b.Replace_Transaction_ID||b.Replace_Fingerprint||
     r.asset_set_revision!=null||r.output_caption!==c.caption||r.aspect_ratio!=="4:5"||
     r.selected_clip_count!==4||r.image_count!==4||r.image_output_selected!==true)
    return deny("selective_canary_approval_or_media_changed");
  if(!sameTime(b.Review_Decision_At,c.approval_at)||!String(b.Review_Notes||"").includes("Studio Factory Batch Approval")||
     !String(b.Review_Notes||"").includes(c.approval_at)||
     !sameTime(b.Studio_Publish_Dispatch_At,c.dispatch_at)||b.Studio_Publish_Dispatch_Note!==c.dispatch_note||
     Number(b.Studio_Publish_Dispatch_Count)!==1||!zero(b.Publish_Attempt_Count)||
     b.SM_Factory_Supabase_Approval_Receipt||b.Studio_Overdue_MAE_Recovery_Receipt||b.SM_3159_Outage_MAE_Receipt||
     !emptyResponse(r.platform_publish_response)||!emptyResponse(r.platform_publish_response_text)||
     ["Publish_Started_At","Last_Publish_Attempt_At","Publish_Locked_By","Publish_Locked_At","Publish_Error_Stage","Publish_Error_Message",
      "Platform_Post_ID","Platform_Media_ID","FB_Post_ID","FB_Photo_ID","FB_Video_ID","FB_Slideshow_Meta_Video_ID",
      "IG_Carousel_Parent_Container_ID","IG_Carousel_Published_Media_ID","YouTube_Video_ID","YouTube_Upload_Job_ID",
      "TikTok_Draft_Publish_ID","Manual_Published_URL","SM_FB_Original_Photo_Stories_20261122"].some(k=>has(f[k]??b[k]))||
     ["FB_Slideshow_Attempt_Count","IG_Carousel_Publish_Attempt_Count","IG_Carousel_Parent_Poll_Attempt_Count",
      "IG_Story_Attempt_Count","TikTok_Draft_Poll_Attempt_Count"].some(k=>!zero(f[k]??b[k]))||
     ["FB_Slideshow_Response_JSON","FB_Photo_Response_JSON","IG_Carousel_Parent_Response_JSON","IG_Carousel_Publish_Response_JSON",
      "YouTube_Response_JSON","TikTok_Draft_Response_JSON"].some(k=>!emptyResponse(f[k]??b[k])))
    return deny("selective_canary_provider_or_approval_history_changed");
  const selected=r.selected_assets?.selected_clips,render=r.render_clip_list;
  if(!Array.isArray(selected)||!Array.isArray(render)||selected.length!==4||render.length!==4||
     c.slides.some((s,i)=>!clipMatches(selected[i],s,i)||!clipMatches(render[i],s,i)))
    return deny("selective_canary_original_slide_order_changed");
  const receipt=b[SELECTIVE_GALLERY_RECEIPT];
  if(!committed){
    if(receipt!=null||!sameTime(r.scheduled_post_date,c.original_due)||!sameTime(r.studio_scheduled_at,c.original_due)||
       ms(c.original_due)>=nowMs||nowMs-ms(c.verified_at)>24*3600000||nowMs<ms(c.verified_at))
      return deny("selective_canary_original_slot_or_audit_expired");
    return {ok:true,reason:"selective_canary_original_evidence_valid"};
  }
  // A receipt cannot infer publication or override general provider guards.
  if(receipt?.version!=="3096-selective-gallery-canary-v1"||receipt.state!=="committed"||
     receipt.output_record_id!==c.record_id||receipt.profile_record_id!==c.profile_record_id||
     receipt.authorization_comment!=="7263301867"||receipt.provider_audit_run!==c.provider_audit_run||
     receipt.original_dispatch_at!==c.dispatch_at||receipt.original_dispatch_note!==c.dispatch_note||
     receipt.original_approval_at!==c.approval_at||!sameTime(receipt.original_scheduled_at,c.original_due)||
     !sameTime(receipt.scheduled_for,r.scheduled_post_date)||!sameTime(receipt.scheduled_for,r.studio_scheduled_at)||
     !Number.isFinite(ms(receipt.planned_at))||ms(receipt.planned_at)<ms(c.verified_at)||
     ms(receipt.planned_at)>ms(c.verified_at)+24*3600000||ms(receipt.scheduled_for)<=ms(receipt.planned_at)+1800000||
     !has(receipt.reservation_id)||!Number.isSafeInteger(receipt.fencing_generation)||receipt.fencing_generation<1||
     receipt.time_zone!=="America/Chicago"||receipt.historical_nonpublication_proved!==false)
    return deny("selective_canary_commit_evidence_invalid");
  return {ok:true,reason:"selective_canary_committed_evidence_valid",receipt};
}
export function selectiveGalleryPackageEvidence(entry,slides,assets){
  if(!inspectNativeGalleryPublicationPackage(entry?.row,slides).eligible||
     !Array.isArray(slides)||slides.length!==4||!Array.isArray(assets)||assets.length!==4)return false;
  return c.slides.every((s,i)=>{
    const a=assets.filter(x=>x.airtable_record_id===s.family),v=slides[i],f=v?.fields;
    return v?.airtable_record_id===s.id&&f?.["Final Image URL"]===s.url&&f?.Asset_Family_Key===s.family&&
      f?.["Google Drive File ID"]===s.drive&&
      ["IG_Child_Container_ID","IG_Carousel_Child_Container_ID","FB_Photo_ID","Platform_Media_ID",
       "IG_Child_Container_Response_JSON","FB_Photo_Response_JSON"].every(k=>emptyResponse(f?.[k]))&&
      a.length===1&&a[0].active===true&&a[0].do_not_use===false&&a[0].asset_status==="Available"&&
      a[0].google_drive_file_id===s.drive&&a[0].metadata?.rights_status==="Owned"&&
      a[0].metadata?.content_profile_airtable_id===c.profile_record_id&&
      a[0].metadata?.location==="Buckingham Fountain, Grant Park, Chicago";
  });
}
