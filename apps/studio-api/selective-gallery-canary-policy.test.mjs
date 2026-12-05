import test from "node:test";
import assert from "node:assert/strict";
import {SELECTIVE_GALLERY_CANDIDATE as c,SELECTIVE_GALLERY_RECEIPT as key,selectiveGalleryEvidence,selectiveGalleryPackageEvidence} from "./selective-gallery-canary-policy.mjs";
const now=Date.parse(c.verified_at)+60000;
function fixture(){
 const clips=c.slides.map((s,i)=>({order:i+1,url:s.url,mediaAssetRecordId:s.family,googleDriveFileId:s.drive}));
 const bag={Review_Decision_At:c.approval_at,Review_Notes:"Studio Factory Batch Approval\n"+c.approval_at,
   Studio_Publish_Dispatch_At:c.dispatch_at,Studio_Publish_Dispatch_Note:c.dispatch_note,Studio_Publish_Dispatch_Count:1,
   FB_Resolved_Publish_Mode:"Multi-Photo Collage"};
 return {profileId:c.profile_record_id,profileUuid:c.profile_uuid,record:{id:c.record_id,fields:{...bag}},row:{
   id:c.uuid,airtable_record_id:c.record_id,output_number:c.number,content_profile_id:c.profile_uuid,content_item_id:c.content_uuid,
   content_item_airtable_id:c.content_record_id,platform:"Facebook",platform_output_type:"Facebook Photo Set",studio_output_type:"Multi-Image Post",
   review_status:"Approved",output_status:"Approved for Publishing",render_status:"Native Photo Route",publish_method:"Automated",
   do_not_publish:false,auto_publish_enabled:true,publish_status:"Ready to Schedule",fb_publish_status:"Ready for Assets",
   output_caption:c.caption,aspect_ratio:"4:5",selected_clip_count:4,image_count:4,image_output_selected:true,asset_set_revision:null,
   selected_assets:{selected_clips:clips},render_clip_list:structuredClone(clips),error_messages:bag,
   scheduled_post_date:c.original_due,studio_scheduled_at:c.original_due}};
}
test("exact original legacy approval, preserved history and current due date qualify as evidence only",()=>{
 const e=fixture();assert.equal(selectiveGalleryEvidence(e,now).ok,true);
 assert.notEqual(c.dispatch_note,"held until "+c.original_due);
 for(const [k,v] of [["do_not_publish",true],["auto_publish_enabled",false],["publish_retry_eligible",false],["publish_hold_reason","owner hold"],
  ["output_caption","changed"],["asset_set_revision","new"],["output_number",10507],["platform_post_url","https://facebook.com/post"],
  ["scheduled_post_date","2026-11-29T11:30:00Z"],["publish_status","Publishing"]]){
    const x=fixture();x.row[k]=v;assert.equal(selectiveGalleryEvidence(x,now).ok,false,k);
 }
 for(const [k,v] of [["Studio_Publish_Dispatch_Count",2],["Studio_Publish_Dispatch_Note","held until "+c.original_due],
  ["Review_Decision_At","2026-11-13T00:00:00Z"],["Last_Publish_Attempt_At",c.dispatch_at],["Publish_Locked_By","FB1"],
  ["Platform_Post_ID","123_456"],["FB_Photo_Response_JSON",{id:"123"}],["Publish_Attempt_Count",1]]){
    const x=fixture();x.row.error_messages[k]=v;assert.equal(selectiveGalleryEvidence(x,now).ok,false,k);
 }
 const changed=fixture();changed.row.render_clip_list.reverse();assert.equal(selectiveGalleryEvidence(changed,now).ok,false);
 assert.equal(selectiveGalleryEvidence(fixture(),now+25*3600000).ok,false);
});
test("future reservation requires distinct committed receipt, cannot masquerade as prior hold",()=>{
 const e=fixture(),planned=new Date(now).toISOString(),slot=new Date(now+7200000).toISOString();
 e.row.scheduled_post_date=e.row.studio_scheduled_at=slot;
 const receipt={version:"3096-selective-gallery-canary-v1",state:"committed",output_record_id:c.record_id,profile_record_id:c.profile_record_id,
  authorization_comment:"7263301867",provider_audit_run:c.provider_audit_run,original_dispatch_at:c.dispatch_at,
  original_dispatch_note:c.dispatch_note,original_approval_at:c.approval_at,original_scheduled_at:c.original_due,
  planned_at:planned,scheduled_for:slot,reservation_id:"exact-reservation",fencing_generation:1,time_zone:"America/Chicago",historical_nonpublication_proved:false};
 e.row.error_messages[key]=receipt;
 assert.equal(selectiveGalleryEvidence(e,now,{committed:true}).ok,true);
 assert.equal(selectiveGalleryEvidence(e,now).ok,false);
 for(const [k,v] of [["state","pending_commit"],["fencing_generation",0],["provider_audit_run","wrong"],["historical_nonpublication_proved",true],["original_dispatch_note","invented"],["output_record_id","wrong"]]){
  const x=structuredClone(e);x.row.error_messages[key][k]=v;assert.equal(selectiveGalleryEvidence(x,now,{committed:true}).ok,false,k);
 }
});
test("four exact final approved owned slides must match order, rights and original sources",()=>{
 const e=fixture();const slides=c.slides.map((s,i)=>({airtable_record_id:s.id,current_order:i+1,deleted_from_carousel:false,fields:{
  "Slide Number":i+1,"Platform Output":[c.record_id],PO_Output_ID:[c.number],"Final Image URL":s.url,Asset_4x5_Public_URL:s.url,
  Asset_Family_Key:s.family,"Google Drive File ID":s.drive,Shared_Asset_Approved:true,"Approved For Final":true,Asset_4x5_Public_Status:"Ready"}}));
 const assets=c.slides.map(s=>({airtable_record_id:s.family,active:true,do_not_use:false,asset_status:"Available",google_drive_file_id:s.drive,
  metadata:{rights_status:"Owned",content_profile_airtable_id:c.profile_record_id,location:"Buckingham Fountain, Grant Park, Chicago"}}));
 assert.equal(selectiveGalleryPackageEvidence(e,slides,assets),true);
 const changed=structuredClone(slides);changed[0].fields.FB_Photo_ID="123";assert.equal(selectiveGalleryPackageEvidence(e,changed,assets),false);
 const bad=structuredClone(assets);bad[0].metadata.location="Other";assert.equal(selectiveGalleryPackageEvidence(e,slides,bad),false);
 assert.equal(selectiveGalleryPackageEvidence(e,slides.slice(1),assets),false);
});
