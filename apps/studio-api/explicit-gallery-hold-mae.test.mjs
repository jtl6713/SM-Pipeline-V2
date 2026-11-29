import test from "node:test";
import assert from "node:assert/strict";
import { explicitGalleryHoldMaeEvidence,verifyExplicitGalleryPackage,EXPLICIT_GALLERY_HOLD_EVIDENCE } from "./explicit-gallery-hold-mae.mjs";
const id="recBr7LBeegx0jBz3",profile="recgtK8Z7eNADNtVy",slot="2026-11-27T10:30:00.000Z",dispatch="2026-11-15T01:28:33.550Z",approved="2026-11-15T01:28:31.667Z",now=Date.parse("2026-11-29T14:00:00Z");
function fixture(){
  const slides=Array.from({length:4},(_,i)=>({id:"rec"+String(i+1).padStart(14,"0"),family:"rec"+String(i+10).padStart(14,"0"),drive:"drive_file_id_123456"+i,url:"https://media.chicagoshining.com/studio/previews/lettered/"+id+"/"+i+".jpg",sha256:String(i+1).repeat(64)}));
  const clips=slides.map((s,i)=>({order:i+1,url:s.url,googleDriveFileId:s.drive,mediaAssetRecordId:s.family}));
  const evidence={version:"issue-3096-explicit-gallery-hold-v1",output_number:10395,output_record_id:id,profile_record_id:profile,platform:"Instagram",output_type:"Instagram Carousel",content_item_id:"recCCCCCCCCCCCCCC",media_audit_commit:"91f263b634e0ef69a0ae5a9dc22415343af74a12",media_audit_run:"46273389681",fence_audit_run:"46270000000",owner_audit_run:"46235526943",owner_verified:true,initial_fence_observation:"not_found",approved_caption:"caption",asset_revision:null,approved_at:approved,dispatch_at:dispatch,original_slot:slot,slides};
  const bag={Studio_Publish_Dispatch_Note:"held until "+slot,Studio_Publish_Dispatch_At:dispatch,Review_Decision_At:approved,Studio_Publish_Dispatch_Count:1,Studio_Early_Hold_Recovery_Proof:"issue-2340-scheduled-hold-v1",Studio_Early_Hold_Original_Dispatch_At:dispatch,Studio_Early_Hold_Original_Scheduled_At:slot,[EXPLICIT_GALLERY_HOLD_EVIDENCE]:evidence};
  const r={airtable_record_id:id,output_number:10395,content_item_id:"uuid",content_item_airtable_id:evidence.content_item_id,content_profile_id:"profile",platform:"Instagram",platform_output_type:"Instagram Carousel",render_status:"Native Photo Route",review_status:"Approved",output_status:"Approved for Publishing",publish_status:"Ready to Schedule",publish_method:"Automated",do_not_publish:false,auto_publish_enabled:true,scheduled_post_date:slot,ig_carousel_status:"Ready for Asset Prep",output_caption:"caption",aspect_ratio:"4:5",selected_clip_count:4,image_count:4,assets_ready_count:4,selected_assets:{selected_clips:clips},render_clip_list:clips,error_messages:bag};
  const fields={...bag,Platform:r.platform,Platform_Output_Type:r.platform_output_type,Output_Status:r.output_status,Review_Status:r.review_status,Publish_Status:r.publish_status,Auto_Publish_Enabled:true,Do_Not_Publish:false,Scheduled_Post_Date:slot,Output_Caption:r.output_caption,Image_Count:4,Assets_Ready_Count:4,IG_Carousel_Status:r.ig_carousel_status};
  return {row:r,record:{id,fields},profileId:profile,profileTimeZone:"America/New_York"};
}
test("exact audited native gallery historical hold qualifies only with original approval and matching media",()=>{
  assert.equal(explicitGalleryHoldMaeEvidence(fixture(),now).ok,true);
  for(const mutate of [e=>e.row.output_number++,e=>e.row.do_not_publish=true,e=>e.row.error_messages.Studio_Publish_Dispatch_Note="",e=>e.row.error_messages[EXPLICIT_GALLERY_HOLD_EVIDENCE].owner_verified=false,e=>e.row.error_messages[EXPLICIT_GALLERY_HOLD_EVIDENCE].slides[0].url="wrong",e=>e.row.error_messages.Publish_Error_Message="failed",e=>e.row.scheduled_post_date="2026-11-28T10:30:00Z",e=>e.record.fields.IG_Carousel_Parent_Container_ID="remote",e=>e.row.error_messages[EXPLICIT_GALLERY_HOLD_EVIDENCE].slides[1].sha256=e.row.error_messages[EXPLICIT_GALLERY_HOLD_EVIDENCE].slides[0].sha256]){
    const e=fixture();mutate(e);assert.equal(explicitGalleryHoldMaeEvidence(e,now).ok,false);
  }
});
test("live package recheck refuses missing rights, changed slide links and provider child",async()=>{
  const e=fixture(),audit=e.row.error_messages[EXPLICIT_GALLERY_HOLD_EVIDENCE];
  const slides=audit.slides.map((s,i)=>({airtable_record_id:s.id,current_order:i+1,deleted_from_carousel:false,fields:{"Slide Number":i+1,"Platform Output":[id],PO_Output_ID:[10395],"Final Image URL":s.url,Asset_4x5_Public_URL:s.url,"Google Drive File ID":s.drive,Asset_Family_Key:s.family,Shared_Asset_Approved:true,Asset_4x5_Public_Status:"Ready","Review Status":"Final Approved"}}));
  const assets=audit.slides.map(s=>({airtable_record_id:s.family,active:true,do_not_use:false,asset_status:"Available",metadata:{rights_status:"Owned"}}));
  const read=async q=>q.startsWith("carousel_slides?")?slides:assets;
  assert.equal(await verifyExplicitGalleryPackage(e,read),true);
  assets[0].metadata.rights_status="Unknown";assert.equal(await verifyExplicitGalleryPackage(e,read),false);assets[0].metadata.rights_status="Owned";
  slides[0].fields.IG_Child_Container_ID="remote";assert.equal(await verifyExplicitGalleryPackage(e,read),false);delete slides[0].fields.IG_Child_Container_ID;
  slides[0].airtable_record_id=slides[1].airtable_record_id;assert.equal(await verifyExplicitGalleryPackage(e,read),false);
});

function cloudGateFixture(){
  const e=fixture(), r=e.row,b=r.error_messages;
  const id="recFFqtIBJ5SDiyH7",profile="recT2rbKX3MF7cVFU",slot="2026-11-26T11:30:00.000Z",approved="2026-11-17T03:33:54.425Z",dispatch="2026-11-17T03:33:56.261Z";
  const data=[
    ["recXLf8gvgEDyfSmN","recmDbf8CrGDZjABx","1ciUYGI4xaV1gk3M74DQYsBFCOJxv6Qne","0e795ab50ea3d5ef200df1503418e1e4ff5a56148d15e897a4d31ae05062d755"],
    ["recINWz6uarT0TpkU","recwMoE0hUZyj5eCj","1ZLD-F-ZV2YHN3Lur4c2FEAj12v2h4n5z","2b8e7d72679e211b72e6a7f2b9d81a9c34a303317aba2fb6c086a70a90855616"],
    ["recxtnzb8xNB497yp","recWZ08N6TvtBMEz1","1i0K8bgnjUTC6AThahIgKPH8GaH6QrNGS","ce61f7aee48f059e0f74e4247c01d508a84b047de57fd28946bb912372251a24"],
    ["recqQa2szpVeoKrcu","rec7g876W9P2lnTqq","1Aq5iwKW_cBAmx_w1ZeMBROqhlNbE2I1y","893f4655167955f846861f383386e1a7f96c5576af2ce195c35f446d87b43048"]
  ];
  const slides=data.map(([id2,family,drive,sha256],i)=>({id:id2,family,drive,sha256,url:"https://media.chicagoshining.com/studio/previews/lettered/"+id+"/"+i+".jpg"}));
  const clips=slides.map((s,i)=>({order:i+1,url:s.url,googleDriveFileId:s.drive,mediaAssetRecordId:s.family}));
  Object.assign(b,{FB_Resolved_Publish_Mode:"Multi-Photo Collage",Studio_Publish_Dispatch_Note:"held until "+slot,
    Studio_Publish_Dispatch_At:dispatch,Review_Decision_At:approved,Studio_Early_Hold_Original_Dispatch_At:dispatch,Studio_Early_Hold_Original_Scheduled_At:slot,
    Studio_3096_Reconstructed_Gallery_Package_v1:{version:1,output_number:10038,approval_unchanged:true,publication_authorized:false,mae_committed:false,
      original_row_hash:"15d761c082eb2b8b3425c5fc97a5c904",byte_audit_run:"46302646497",byte_audit_commit:"154d22e6646fe29b7529cd95bfafe833111d45a0",
      slides:slides.map(s=>({...s,width:1080,height:1350}))}});
  Object.assign(b[EXPLICIT_GALLERY_HOLD_EVIDENCE],{output_number:10038,output_record_id:id,profile_record_id:profile,content_item_id:"rech2nFqqgXBSunCA",
    platform:"Facebook",output_type:"Facebook Photo Set",media_audit_commit:"258337c5976c7ba8a14bf36c9733ea884622147c",media_audit_run:"46302728876",fence_audit_run:"46302728876",approved_at:approved,dispatch_at:dispatch,original_slot:slot,slides});
  Object.assign(r,{airtable_record_id:id,output_number:10038,output_title:"Cloud Gate Angles",content_item_airtable_id:"rech2nFqqgXBSunCA",platform:"Facebook",platform_output_type:"Facebook Photo Set",scheduled_post_date:slot,ig_carousel_status:null,fb_publish_status:"Ready for Assets",
    selected_assets:{authority:"issue3096_restored_existing_final_approved_slide_inventory",selected_clips:clips},render_clip_list:clips});
  e.record={id,fields:{...b,Platform:r.platform,Platform_Output_Type:r.platform_output_type,Output_Status:r.output_status,Review_Status:r.review_status,Publish_Status:r.publish_status,Auto_Publish_Enabled:true,Do_Not_Publish:false,Scheduled_Post_Date:slot,Output_Caption:r.output_caption,Image_Count:4,Assets_Ready_Count:4,FB_Publish_Status:r.fb_publish_status}};
  e.profileId=profile;e.profileTimeZone="America/Chicago";
  return e;
}
test("Cloud Gate exact restored package qualifies without altering earlier approval or adding a provider attempt",()=>{
  assert.equal(explicitGalleryHoldMaeEvidence(cloudGateFixture(),now).ok,true);
  for(const mutate of [
    e=>e.row.output_number=10037,
    e=>e.profileId="recgtK8Z7eNADNtVy",
    e=>e.row.error_messages.Studio_3096_Reconstructed_Gallery_Package_v1.slides[0].sha256="0".repeat(64),
    e=>e.row.error_messages.Studio_3096_Reconstructed_Gallery_Package_v1.publication_authorized=true,
    e=>e.row.error_messages[EXPLICIT_GALLERY_HOLD_EVIDENCE].fence_audit_run="46302728877",
    e=>e.row.error_messages[EXPLICIT_GALLERY_HOLD_EVIDENCE].slides[0].drive="different_drive_id",
    e=>e.row.error_messages.Studio_3096_Reconstructed_Gallery_Package_v1=null,
    e=>e.row.selected_assets.authority="other",
    e=>e.row.error_messages.Publish_Attempt_Count=1]){
    const e=cloudGateFixture();mutate(e);
    // Shaped records reflect all canonical bag changes.
    Object.assign(e.record.fields,e.row.error_messages);
    assert.equal(explicitGalleryHoldMaeEvidence(e,now).ok,false);
  }
});
test("Cloud Gate exact live package refuses foreign ownership, changed Drive ID or a changed public image",async()=>{
  const e=cloudGateFixture(), r=e.row,audit=r.error_messages[EXPLICIT_GALLERY_HOLD_EVIDENCE];
  const slides=audit.slides.map((s,i)=>({airtable_record_id:s.id,current_order:i+1,deleted_from_carousel:false,fields:{"Slide Number":i+1,"Platform Output":[r.airtable_record_id],PO_Output_ID:[10038],"Final Image URL":s.url,Asset_4x5_Public_URL:s.url,"Google Drive File ID":s.drive,Asset_Family_Key:s.family,Shared_Asset_Approved:true,Asset_4x5_Public_Status:"Ready","Review Status":"Final Approved"}}));
  const assets=audit.slides.map(s=>({airtable_record_id:s.family,google_drive_file_id:s.drive,active:true,do_not_use:false,asset_status:"Available",metadata:{rights_status:"Owned",content_profile_airtable_id:e.profileId,location:"Cloud Gate, Millennium Park, Chicago"}}));
  const read=async q=>q.startsWith("carousel_slides?")?slides:assets;
  assert.equal(await verifyExplicitGalleryPackage(e,read),true);
  assets[0].metadata.content_profile_airtable_id="recgtK8Z7eNADNtVy";assert.equal(await verifyExplicitGalleryPackage(e,read),false);
  assets[0].metadata.content_profile_airtable_id=e.profileId;assets[0].google_drive_file_id="wrong_drive";assert.equal(await verifyExplicitGalleryPackage(e,read),false);
  assets[0].google_drive_file_id=audit.slides[0].drive;slides[0].fields["Final Image URL"]="https://media.chicagoshining.com/studio/previews/wrong.jpg";assert.equal(await verifyExplicitGalleryPackage(e,read),false);
});
