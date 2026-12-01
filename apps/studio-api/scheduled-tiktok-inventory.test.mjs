import test from "node:test";
import assert from "node:assert/strict";
import {existingScheduledTikTokGate,scheduledExistingPhotoUrls,runScheduledTikTokInventory} from "./scheduled-tiktok-inventory.mjs";

const now=Date.parse("2026-12-01T12:00:00Z");
const due=new Date(now+600000).toISOString();
const id="rec00000000000001",profile="rec00000000000002";
function fixture(){
  const row={id:"row",airtable_record_id:id,platform:"TikTok",platform_output_type:"TikTok Video",
    review_status:"Approved",output_status:"Approved for Publishing",publish_method:"Automated",
    auto_publish_enabled:true,do_not_publish:false,scheduled_post_date:due,
    publish_status:"Ready to Schedule",render_status:"Rendered",final_file_url:"https://media.example/video.mp4",
    output_title:"Approved title",output_caption:"Approved caption",output_number:1,
    error_messages:{Review_Decision_At:"2026-11-28T12:00:00Z",Studio_Publish_Dispatch_Count:1,Studio_Publish_Dispatch_At:"2026-11-29T12:00:00Z"}};
  return {row,profileId:profile,record:{id,fields:{Platform:"TikTok",Platform_Output_Type:"TikTok Video",Content_Profile:[profile],Scheduled_Post_Date:due,Do_Not_Publish:false}}};
}
test("existing approved future row with historical dispatch and no Studio schedule clock enters only within lead window",()=>{
  const e=fixture();
  assert.equal(existingScheduledTikTokGate(e,now-600000).ok,false);
  assert.deepEqual(existingScheduledTikTokGate(e,now),{ok:true,kind:"initial",due:Date.parse(due)});
  assert.equal(e.row.studio_scheduled_at,undefined);
  assert.equal(e.row.error_messages.Studio_Publish_Dispatch_Count,1);
});
test("never infer permission from missing provider ID after previous or ambiguous provider attempt",()=>{
  for(const [key,value] of [["Publish_Attempt_Count",1],["Publish_Error_Stage","TTD1"],["TikTok_Draft_Response_JSON","{} response"],["Studio_Publish_Dispatch_Count",2],["Studio_Publish_Dispatch_At",due]]){
    const e=fixture();e.row.error_messages[key]=value;
    assert.equal(existingScheduledTikTokGate(e,now).ok,false,key);
  }
});
test("preserve holds, public-post evidence, schedule and approval identity",()=>{
  for(const [key,value] of [["publish_hold_reason","Owner hold"],["published_at",due],["studio_scheduled_at","2026-12-01T13:00:00Z"],["review_status","Needs Review"],["do_not_publish",true]]){
    const e=fixture();e.row[key]=value;
    assert.equal(existingScheduledTikTokGate(e,now).ok,false,key);
  }
  const e=fixture();e.record.fields.Content_Profile=["rec00000000000003"];
  assert.equal(existingScheduledTikTokGate(e,now).ok,false);
});
test("existing processing ID can only poll, and a notified record is not replayed",()=>{
  const e=fixture();e.row.tiktok_draft_status="Processing";e.record.fields.TikTok_Draft_Publish_ID="existing";
  assert.equal(existingScheduledTikTokGate(e,now).kind,"poll");
  e.record.fields.TikTok_Draft_Email_Sent_At=due;
  assert.equal(existingScheduledTikTokGate(e,now).reason,"already_notified");
});
test("native photo package requires exact unique ordered media and route fields",()=>{
  const e=fixture(), clips=[{order:1,media_asset_record_id:"rec00000000000003",google_drive_file_id:"abcdefghijklmno",url:"https://media.chicagoshining.com/studio/previews/a.jpg"},{order:2,media_asset_record_id:"rec00000000000004",google_drive_file_id:"abcdefghijklmnop",url:"https://media.chicagoshining.com/studio/previews/b.jpg"}];
  Object.assign(e.row,{platform_output_type:"TikTok Slideshow",render_status:"Native Photo Route",image_output_selected:true,asset_aspect_family:"9:16",selected_clip_count:2,image_count:2,tiktok_draft_type:"Photo Carousel",thumbnail_url:clips[0].url,selected_assets:{selected_clips:clips},render_clip_list:structuredClone(clips)});
  e.record.fields.Platform_Output_Type="TikTok Slideshow";e.record.fields.Image_Publish_Mode="TikTok Draft";
  assert.deepEqual(scheduledExistingPhotoUrls(e),clips.map(c=>c.url));
  e.row.render_clip_list.reverse();
  assert.equal(scheduledExistingPhotoUrls(e),null);
  assert.equal(existingScheduledTikTokGate(e,now).ok,false);
});
test("no initial provider or preparation call without exact reservation",async()=>{
  const e=fixture();let calls=0,writes=0;
  const out=await runScheduledTikTokInventory({STUDIO_MEDIA:{get:async()=>null,put:async()=>{writes++;return true}}},{
    now:()=>now,sourceOk:()=>true,backend:()=>true,read:async()=>e,lock:async(_,fn)=>fn(),
    rest:async()=>[{airtable_record_id:id}],owner:async()=>true,reservation:async()=>({ok:false}),
    pulse:async()=>{calls++;throw Error("unexpected")}
  });
  assert.equal(out.results[0].reason,"reservation_unverified");
  assert.equal(calls,0);assert.equal(writes,0);
});

import {freshVideoReservationMatches} from "./staged-fresh-video-policy.mjs";
function originalHoldFixture(day="10"){
 const e=fixture();
 e.row.content_item_airtable_id="rec00000000000003";
 const at="2026-11-"+day+"T12:00:00.000Z";
 const bag=e.row.error_messages={Review_Decision_At:"2026-11-"+day+"T11:59:58.000Z",Studio_Publish_Dispatch_Count:1,Studio_Publish_Dispatch_At:at,Studio_Publish_Dispatch_Note:"held until "+due};
 Object.assign(e.record.fields,bag);
 const lane={ok:true,lane:{content_profile_id:profile,platform:"tiktok"},recent_reservations:[]};
 return {e,lane};
}
test("explicit historical TikTok scheduled-hold receipts extend only the existing-inventory lane",()=>{
 for(const day of ["10","11","12","13","15","16","17","18"]){
  const {e,lane}=originalHoldFixture(day);
  assert.equal(freshVideoReservationMatches(e,lane,{existingTikTok:true}),true,day);
  assert.equal(freshVideoReservationMatches(e,lane),day==="17",day);
  assert.equal(existingScheduledTikTokGate(e,now).ok,true,day);
 }
});
test("no adoption for missing, changed, ambiguous, conflicted or outside-window hold proof",()=>{
 for(const day of ["09","19"]){
  const {e,lane}=originalHoldFixture(day);
  assert.equal(freshVideoReservationMatches(e,lane,{existingTikTok:true}),false);
 }
 for(const edit of [
  ({e})=>delete e.record.fields.Studio_Publish_Dispatch_Note,
  ({e})=>{e.record.fields.Studio_Publish_Dispatch_Note="held until 2026-12-01T13:00:00.000Z"},
  ({e})=>{e.record.fields.Publish_Attempt_Count=1},
  ({e})=>{e.record.fields.Studio_Publish_Dispatch_Count=2},
  ({e})=>{e.row.publish_hold_set_at="2026-11-10T12:00:00.000Z"},
  ({e})=>{e.row.platform="Facebook";e.record.fields.Platform="Facebook"},
  ({lane})=>{lane.quarantine=true},
  ({lane})=>{lane.lock={owner_operation_id:"other"}},
  ({lane})=>{lane.recent_reservations=[{platform_output_record_id:"rec00000000000004",scheduled_iso:due}]},
 ]){
  const x=originalHoldFixture();edit(x);
  assert.equal(freshVideoReservationMatches(x.e,x.lane,{existingTikTok:true}),false);
 }
});

function preRolloutFixture(){
 const e=fixture();
 e.row.content_item_airtable_id="rec00000000000003";
 e.row.studio_scheduled_at=due;
 const at="2026-11-26T06:22:37.023Z";
 const a={authority:"supabase",actor_provenance:"authenticated_factory_submission",approval_actor_record_id:"rec00000000000004",output_record_id:id,profile_record_id:profile,output_number:1,request_id:"7871ea2c-aa48-44f3-be0b-697f11975974",approved_at:at,scheduled_for:due,scheduled:true,published:false};
 e.row.error_messages={Review_Decision_At:at,SM_Factory_Supabase_Approval_Receipt:a};
 Object.assign(e.record.fields,e.row.error_messages);
 return {e,lane:{ok:true,lane:{content_profile_id:profile,platform:"tiktok"},recent_reservations:[]}};
}
test("pre-rollout authenticated TikTok receipt is exact same-slot authority only for existing inventory",()=>{
 const {e,lane}=preRolloutFixture();
 assert.equal(freshVideoReservationMatches(e,lane,{existingTikTok:true}),true);
 assert.equal(freshVideoReservationMatches(e,lane),false);
 assert.equal(existingScheduledTikTokGate(e,now).ok,true);
});
test("never infer authority from missing, new, ambiguous, conflicting or held receipt",()=>{
 for(const edit of [
  ({e})=>delete e.row.error_messages.SM_Factory_Supabase_Approval_Receipt,
  ({e})=>{e.row.error_messages.SM_Factory_Supabase_Approval_Receipt.approval_actor_record_id="bad"},
  ({e})=>{e.row.error_messages.SM_Factory_Supabase_Approval_Receipt.approved_at="2026-11-30T20:00:00Z";e.row.error_messages.Review_Decision_At="2026-11-30T20:00:00Z"},
  ({e})=>{e.row.error_messages.Review_Decision_At="2026-11-26T06:23:00Z"},
  ({e})=>{e.row.error_messages.Studio_Publish_Dispatch_Count=1;e.row.error_messages.Studio_Publish_Dispatch_At="2026-11-26T06:22:39Z"},
  ({e})=>{e.row.studio_scheduled_at=null},
  ({e})=>{e.row.publish_hold_set_at="2026-11-25T02:55:05.917Z"},
  ({e})=>{e.row.error_messages.SM_Factory_Supabase_Approval_Receipt.tiktok_forward_schedule="ordinary-tiktok-v1"},
  ({lane})=>{lane.recent_reservations=[{platform_output_record_id:"rec00000000000005",scheduled_iso:due}]},
  ({lane})=>{lane.lock={owner_operation_id:"other"}},
 ]){
  const x=preRolloutFixture();edit(x);assert.equal(freshVideoReservationMatches(x.e,x.lane,{existingTikTok:true}),false);
 }
});
function released11261Fixture(){
 const {e,lane}=preRolloutFixture(),r=e.row,a=r.error_messages.SM_Factory_Supabase_Approval_Receipt;
 Object.assign(r,{output_number:11261,airtable_record_id:"recCdUyGSbCgELtlD",content_item_airtable_id:"rec0gE5IoTuSoqy5E",publish_hold_source:"pipeline",publish_hold_release_actor:"chatgpt_assistant_owner_requested_release_3017",publish_hold_set_at:"2026-11-25T02:55:05.917248Z",publish_hold_released_at:"2026-11-25T20:18:31.152119Z",final_file_url:"https://drive.google.com/file/d/1Li-6FcUa5UtNHw9MrCKSfBeDJY-7Nh68/view",studio_preview_url:"https://media.chicagoshining.com/studio/previews/recv2FiOR2Cirmjq2/jobs/job-20261125132612-6ac29309.mp4",render_total_frames:900});
 e.profileId="recF7UAn0LkMZZrWZ";e.record.id=r.airtable_record_id;e.record.fields.Content_Profile=[e.profileId];lane.lane.content_profile_id=e.profileId;
 Object.assign(a,{output_number:r.output_number,output_record_id:r.airtable_record_id,profile_record_id:e.profileId});
 r.error_messages.Studio_3466_Stale_Music_Hold_Resolution_v1={version:"3466-stale-music-hold-resolution-v1",audio_proof_run:"46577895066",duration_verified:true,original_audio_preserved:true,creative_changed:false,schedule_authority_changed:false,provider_writes:0,final_sha256:"25a850c8aec0926f8fbc9bbaaf66ae399864345579ae970767918f22daf749f5",original_hold_set_at:r.publish_hold_set_at,original_hold_released_at:r.publish_hold_released_at,original_approval_at:a.approved_at};
 return {e,lane};
}
test("exact released #11261 receipt preserves historical hold but permits its original scheduled slot",()=>{
 const {e,lane}=released11261Fixture();
 assert.equal(freshVideoReservationMatches(e,lane,{existingTikTok:true}),true);
 assert.equal(freshVideoReservationMatches(e,lane),false);
 assert.equal(existingScheduledTikTokGate(e,now).ok,true);
 for(const field of ["audio_proof_run","final_sha256","original_approval_at","duration_verified"]){
  const x=released11261Fixture();delete x.e.row.error_messages.Studio_3466_Stale_Music_Hold_Resolution_v1[field];assert.equal(freshVideoReservationMatches(x.e,x.lane,{existingTikTok:true}),false);
 }
 const x=released11261Fixture();x.e.row.final_file_url="https://example.invalid/changed.mp4";assert.equal(freshVideoReservationMatches(x.e,x.lane,{existingTikTok:true}),false);
});

function archivedFutureFixture(){
 const {e,lane}=originalHoldFixture("10"),r=e.row;
 r.error_messages.Review_Decision_At="2026-10-19T22:19:14.730Z";
 r.error_messages.Studio_Publish_Dispatch_At="2026-10-19T22:19:16.467Z";
 r.error_messages.Studio_Publish_Dispatch_Note="held until "+due;
 Object.assign(e.record.fields,r.error_messages);
 r.error_messages.Studio_3466_Archived_Future_Hold_Evidence_v1={version:"3466-future-archived-hold-v1",source:"frozen_archive_exact_match",evidence_commit:"838552d4ae27c34afdfa8118a120072383b441e2",output_record_id:r.airtable_record_id,output_number:r.output_number,profile_record_id:e.profileId,content_item_id:r.content_item_airtable_id,output_type:r.platform_output_type,archived_dispatch_note:r.error_messages.Studio_Publish_Dispatch_Note,scheduled_for:due,dispatch_at:r.error_messages.Studio_Publish_Dispatch_At,approved_at:r.error_messages.Review_Decision_At,archive_native_evidence_absent:true,approved_title:r.output_title,approved_caption:r.output_caption,final_file_url:r.final_file_url,studio_preview_url:r.studio_preview_url??null,asset_revision:r.asset_set_revision??null,historical_nonpublication_proved:false,schedule_authority_changed:false};
 return {e,lane};
}
test("exact original archival October hold restores only existing TikTok same-slot admission",()=>{
 const {e,lane}=archivedFutureFixture();
 assert.equal(freshVideoReservationMatches(e,lane,{existingTikTok:true}),true);
 assert.equal(freshVideoReservationMatches(e,lane),false);
 assert.equal(existingScheduledTikTokGate(e,now).ok,true);
});
test("archival proof missing or current revision, receipt, schedule, lane, or attempt changes fail closed",()=>{
 for(const edit of [
  ({e})=>delete e.row.error_messages.Studio_3466_Archived_Future_Hold_Evidence_v1,
  ({e})=>delete e.row.error_messages.Studio_Publish_Dispatch_Note,
  ({e})=>{e.row.error_messages.Studio_Publish_Dispatch_Count=2},
  ({e})=>{e.row.output_caption="changed"},
  ({e})=>{e.row.final_file_url="https://example.invalid/changed"},
  ({e})=>{e.row.asset_set_revision=42},
  ({e})=>{e.row.content_item_airtable_id="rec00000000000006"},
  ({e})=>{e.row.error_messages.Studio_3466_Archived_Future_Hold_Evidence_v1.archive_native_evidence_absent=false},
  ({e})=>{e.row.studio_scheduled_at="2026-12-01T13:00:00Z"},
  ({e})=>{e.row.publish_hold_reason="new owner hold"},
  ({lane})=>{lane.recent_reservations=[{platform_output_record_id:"rec00000000000005",scheduled_iso:due}]},
 ]){
  const x=archivedFutureFixture();edit(x);assert.equal(freshVideoReservationMatches(x.e,x.lane,{existingTikTok:true}),false);
 }
 const x=archivedFutureFixture();x.e.row.error_messages.Publish_Attempt_Count=1;assert.equal(existingScheduledTikTokGate(x.e,now).ok,false);
});

test("confirmed draft TTD3 retry is selected independently, and only TTD3 runs for either format",async()=>{
 for(const type of ["TikTok Video","TikTok Slideshow"]){
  const e=fixture(),calls=[],queries=[];
  e.row.platform_output_type=type;
  e.record.fields.Platform_Output_Type=type;
  e.row.tiktok_draft_status="Retry Pending";
  e.row.publish_next_retry_at=new Date(now-1000).toISOString();
  Object.assign(e.record.fields,{Manual_Completion_Status:"Required",TikTok_Draft_Publish_ID:"v_existing",TikTok_Draft_Delivered_At:new Date(now-60000).toISOString(),Publish_Error_Stage:"TTD3_EMAIL"});
  const result=await runScheduledTikTokInventory({STUDIO_MEDIA:{get:async()=>null,put:async()=>{throw Error("must not claim a provider send")}}},{
   now:()=>now,sourceOk:()=>true,backend:()=>true,read:async()=>e,lock:async(_,fn)=>fn(),
   rest:async q=>{queries.push(q);return q.includes("Publish_Error_Stage.like.TTD3*")?[{airtable_record_id:id}]:[]},
   owner:async()=>true,reservation:async()=>{throw Error("notification requires no new reservation")},
   pulse:async stage=>{calls.push(stage);e.record.fields.TikTok_Draft_Email_Sent_At=new Date(now).toISOString();return {ok:true}}
  });
  assert.deepEqual(calls,["ttd3"]);
  assert.equal(result.results[0].status,"email_receipt_verified");
  const email=queries.find(q=>q.includes("Publish_Error_Stage.like.TTD3*"));
  assert.ok(email.includes("TikTok_Draft_Publish_ID=not.is.null"));
  assert.ok(email.includes("TikTok_Draft_Delivered_At=not.is.null"));
  assert.ok(email.includes("TikTok_Draft_Email_Sent_At=is.null"));
  assert.ok(email.includes("Operational_Email_Sent_At=is.null"));
  assert.ok(email.includes("tiktok_draft_status.eq.Manual%20Completion%20Received"));
  assert.ok(email.includes("publish_next_retry_at.lte."));
  assert.equal(existingScheduledTikTokGate(e,now).reason,"already_notified");
 }
});
test("email continuation respects backoff, holds and an existing operational email stamp",()=>{
 for(const change of ["backoff","hold","sent","operational"]){
  const e=fixture();
  e.row.tiktok_draft_status="Retry Pending";
  Object.assign(e.record.fields,{Manual_Completion_Status:"Required",TikTok_Draft_Publish_ID:"v_existing",TikTok_Draft_Delivered_At:new Date(now-60000).toISOString(),Publish_Error_Stage:"TTD3_EMAIL"});
  if(change==="backoff")e.row.publish_next_retry_at=new Date(now+60000).toISOString();
  if(change==="hold")e.row.publish_hold_reason="owner hold";
  if(change==="sent")e.record.fields.TikTok_Draft_Email_Sent_At=new Date(now).toISOString();
  if(change==="operational")e.record.fields.Operational_Email_Sent_At=new Date(now).toISOString();
  assert.equal(existingScheduledTikTokGate(e,now).ok,false,change);
 }
});
