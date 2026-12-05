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

const fiveReleasedAudio=[{"n":11232,"rid":"rec6guUOaK2BWOI5U","profile":"recpNlNn6U6eq0M9r","content":"recG0b34XYwYWggTp","held":"2026-11-25T02:11:51.870Z","released":"2026-11-25T20:18:31.117Z","approved":"2026-11-26T13:22:16.354Z","request":"070f376b-0754-4cbd-83a7-6acf69190004","due":"2026-12-13T08:31:00.000Z","final":"https://drive.google.com/file/d/1LsOKr-i0vgCEZ1Y17NzqRptDzzI2HFUa/view","preview":"https://media.chicagoshining.com/studio/previews/rec9QBtII1D3mQize/jobs/job-20261125065416-b41da04f.mp4","sha":"f2aac0c9ef21e3d36eb283ea1247cc2ef90d9a895e20d284c55ceabf7fb7336a","music":"recu1x77Gy50AlYLI","voice":"https://drive.google.com/uc?id=1kC3r_zk6lcMQZRXUnT22mkaSmDOCmt19&export=download","music_sha":"ea5905d81dfa46d2a038164bff112a5713fd445d4bf658218f7ec7b179e757f8","voice_sha":"ee4a5ebc745c6d2342aebcf54ae001581d4a25fb5a5466cef462607c6b0b274a"},{"n":11266,"rid":"recdQfNKS3NDaeu5a","profile":"recgtK8Z7eNADNtVy","content":"rec1LmWHV6VvfdXp0","held":"2026-11-25T03:00:22.300Z","released":"2026-11-25T20:18:31.158Z","approved":"2026-11-26T13:23:31.158Z","request":"070f376b-0754-4cbd-83a7-6acf69190004","due":"2026-12-19T08:31:00.000Z","final":"https://drive.google.com/file/d/17WH3ddVp-qvcmoCDGLjfP-aVgVPhLCmr/view","preview":"https://media.chicagoshining.com/studio/previews/recB1EBNPlsSH2wic/jobs/job-20261125132434-a0b2afff.mp4","sha":"c120da85c993d9aba6b663734faf711787ff81c111576d2d848f8d514dae3a44","music":"recu1x77Gy50AlYLI","voice":"https://drive.google.com/uc?id=1lHPNwvW95PSxfXnPYIVqLdOVX4V0qsh3&export=download","music_sha":"ea5905d81dfa46d2a038164bff112a5713fd445d4bf658218f7ec7b179e757f8","voice_sha":"5dc920352c6c9179e2dc9f34c3da7a30e6842b15297c5862b9e7a4eade6f1e4d"},{"n":11279,"rid":"recLDCj7yGlQdInJJ","profile":"recF7UAn0LkMZZrWZ","content":"recgBtukVbv5vAMzS","held":"2026-11-25T03:05:04.319Z","released":"2026-11-25T20:18:31.165Z","approved":"2026-11-26T06:22:47.948Z","request":"7871ea2c-aa48-44f3-be0b-697f11975974","due":"2026-12-02T06:15:00.000Z","final":"https://drive.google.com/file/d/1xJcIkByaLsAU_U9tZprAA8zfNlaTfYfO/view","preview":"https://media.chicagoshining.com/studio/previews/recIPUcKbblldktuo/jobs/job-20261125120138-0cd73f47.mp4","sha":"8c03e92a49c65edc11fb6c77bff49920527e678842b56a3d5ab9c3620171e512","music":"receQJXFhy6T5Q2XT","voice":"https://drive.google.com/uc?id=1ZNKQ45eAYT_ZiHZ-S6e3D3sjUbgIucDz&export=download","music_sha":"23cbddf6e7f04ec7f9308c55830314507cec1ea077123bca0887741b01433931","voice_sha":"2ac21f5975f08a7826b600aaa2d4c19de6c54abd131e4a7bb5bb511c49a04af2"},{"n":11314,"rid":"rectAMY2i0IqdJijk","profile":"recpNlNn6U6eq0M9r","content":"recQnOwB4Qg9FHIup","held":"2026-11-25T04:00:33.373Z","released":"2026-11-25T20:18:31.187Z","approved":"2026-11-26T13:27:31.895Z","request":"0f84471f-514e-4c8f-8096-345b4828111f","due":"2026-12-17T08:31:00.000Z","final":"https://drive.google.com/file/d/16Gtwzi_U9f27o6iET6x3fb09JeFZbGYy/view","preview":"https://media.chicagoshining.com/studio/previews/recdO6F0E2rIsoUu6/jobs/job-20261125144127-c91288c5.mp4","sha":"49b8dfea9eef9f0e2ace5b36212ae667ddd6438d87f040c277c5443b2748fd18","music":"rec2Tv0guQNHkcACP","voice":"https://drive.google.com/uc?id=152c2-Ot0kEab3mP9IzHWRXlAUdKxtulo&export=download","music_sha":"2452b616bec92e45e03d6d60be9c5f6775dae75d9696c27c0a38c404a70edd4b","voice_sha":"a1e93c69d3010b3640eefa9483bfde3ccc340ccaef7c588a4ea91cb6c5ba454f"},{"n":11339,"rid":"reccS9JI9e5j0nKUp","profile":"recpNlNn6U6eq0M9r","content":"recs0vBdT1jmUIWL0","held":"2026-11-25T04:01:42.566Z","released":"2026-11-25T20:18:31.230Z","approved":"2026-11-26T13:22:57.193Z","request":"0f84471f-514e-4c8f-8096-345b4828111f","due":"2026-12-14T08:31:00.000Z","final":"https://drive.google.com/file/d/13ihaa4b8iSrxBv2adbHWcxRUBsWOudu5/view","preview":"https://media.chicagoshining.com/studio/previews/recrYAgLe1h1HIWzs/jobs/job-20261125145346-0b0386cd.mp4","sha":"cd86ecce9c3f01c117b6fa8fd3e3b70237ac2a778f15fa8f68ea29163eb80da8","music":"rec2Tv0guQNHkcACP","voice":"https://drive.google.com/uc?id=1PJlDeoK6J7xJ_PnZLoJkXywKoxpe1gLi&export=download","music_sha":"2452b616bec92e45e03d6d60be9c5f6775dae75d9696c27c0a38c404a70edd4b","voice_sha":"64d218de4d00c5330494d87b798f6088009b564f5cd35e0362fe703ee67c81af"}];
function fiveAudioFixture(x){
 const {e,lane}=preRolloutFixture(),r=e.row,a=r.error_messages.SM_Factory_Supabase_Approval_Receipt;
 Object.assign(r,{output_number:x.n,airtable_record_id:x.rid,content_item_airtable_id:x.content,publish_hold_source:"pipeline",publish_hold_release_actor:"chatgpt_assistant_owner_requested_release_3017",publish_hold_set_at:x.held,publish_hold_released_at:x.released,final_file_url:x.final,studio_preview_url:x.preview,render_total_frames:900,scheduled_post_date:x.due,studio_scheduled_at:x.due});
 e.profileId=x.profile;e.record.id=x.rid;e.record.fields.Content_Profile=[x.profile];e.record.fields.Scheduled_Post_Date=x.due;lane.lane.content_profile_id=x.profile;
 Object.assign(a,{output_number:x.n,output_record_id:x.rid,profile_record_id:x.profile,request_id:x.request,approved_at:x.approved,scheduled_for:x.due});
 Object.assign(r.error_messages,{Review_Decision_At:x.approved,Selected_Music_Media_Asset_ID:x.music,Voiceover_URL:x.voice,Studio_3466_Stale_Music_Hold_Resolution_v2:{version:"3466-five-released-audio-v1",evidence_commit:"ba5b5bc922b7131d3b4e7c967c40ecea010e1f68",audio_proof_run:"46584030981",duration_verified:true,music_signal_proven:true,voiceover_signal_proven:true,original_audio_preserved:true,creative_changed:false,schedule_authority_changed:false,provider_writes:0,raw_render_input_hash_equivalence_proved:false,final_sha256:x.sha,music_sha256:x.music_sha,original_voice_sha256:x.voice_sha,original_hold_set_at:x.held,original_hold_released_at:x.released,original_approval_at:x.approved}});
 return {e,lane};
}
test("exact five previously released duration holds preserve original approved slot",()=>{
 for(const x of fiveReleasedAudio){
 const {e,lane}=fiveAudioFixture(x);
 assert.equal(freshVideoReservationMatches(e,lane,{existingTikTok:true}),true,x.n);
 assert.equal(freshVideoReservationMatches(e,lane),false,x.n);
 assert.equal(existingScheduledTikTokGate(e,Date.parse(x.due)-600000).ok,true,x.n);
 for(const k of ["final_sha256","music_signal_proven","voiceover_signal_proven","raw_render_input_hash_equivalence_proved","original_approval_at"]){
 const y=fiveAudioFixture(x);delete y.e.row.error_messages.Studio_3466_Stale_Music_Hold_Resolution_v2[k];assert.equal(freshVideoReservationMatches(y.e,y.lane,{existingTikTok:true}),false,k);
 }
 const y=fiveAudioFixture(x);y.e.row.publish_hold_reason="new hold";assert.equal(freshVideoReservationMatches(y.e,y.lane,{existingTikTok:true}),false);
 }
});

const fourCurrentSlots=[{"n":5817,"rid":"recjpDrGA3jWxACKZ","profile":"recpNlNn6U6eq0M9r","content":"recDlEZVG98aSV33Z","due":"2026-12-10T08:31:00.000Z","rebooked":"2026-11-22T22:49:49.558Z","archiveLast":"2026-11-22T17:30:00.000Z","approval":"2026-10-18T15:17:23.049Z","dispatch":"2026-10-18T15:17:29.804Z","note":"held until 2026-11-17T16:30:00.000Z","final":"https://drive.google.com/file/d/1A-PKIhSaH6-LMfAF1L_d9DNQun-xzlsF/view","preview":"https://media.chicagoshining.com/studio/previews/recuuu8DJovkRRDQu/jobs/job-20261018071219-dce7462a.mp4","title":"Wynwood Walls Color Rush","caption":"Craving a burst of Miami color? Wynwood Walls is an open-air gallery of world-class murals—perfect for a quick photo walk and fresh inspo. Save this for your next trip and tell me which artist you’re hunting down first.\n\n#Miami #WynwoodWalls #Wynwood #StreetArt #MiamiTravel","assetRevision":null},{"n":5952,"rid":"rec20LJhZOlq36cbM","profile":"recgtK8Z7eNADNtVy","content":"reclg1EfpCswFCgSh","due":"2026-12-16T08:31:00.000Z","rebooked":"2026-11-22T22:49:20.696Z","archiveLast":"2026-11-22T16:30:00.000Z","approval":"2026-10-18T16:53:08.217Z","dispatch":"2026-10-18T16:53:10.410Z","note":"held until 2026-11-17T21:30:00.000Z","final":"https://drive.google.com/file/d/1fPM4bwucRrxF3Z0srC7GgOVZNhUqwt-N/view","preview":"https://media.chicagoshining.com/studio/previews/reckgVpvslt6VRCsy/jobs/job-20261018092903-78233f18.mp4","title":"High Line, Big Change","caption":"From rail line to sky garden—the west side glow-up is real. Walk the High Line and then dive into world-class art, markets, parks, and skyline views all around it. Save this for your next NYC day and tell me which stop you’re hitting first.\n\n#HighLine #NewYorkCity #HudsonYards #LittleIsland #ChelseaMarket","assetRevision":null},{"n":6049,"rid":"recprnyq5vijzhyL7","profile":"recgtK8Z7eNADNtVy","content":"recPvnnBNqmtBT4aJ","due":"2026-12-17T08:31:00.000Z","rebooked":"2026-11-22T22:49:20.699Z","archiveLast":"2026-11-22T21:30:00.000Z","approval":"2026-10-18T16:38:35.192Z","dispatch":"2026-10-18T16:38:38.158Z","note":"held until 2026-11-18T10:30:00.000Z","final":"https://drive.google.com/file/d/18BKFnJQoO3Z1j7Zb4j7wtOy8KTvV20x2/view","preview":"https://media.chicagoshining.com/studio/previews/recn7JCYveBzFHKqw/jobs/job-20261018145643-499b7848.mp4","title":"Museum Mile Architecture","caption":"🏛️ NYC’s Museum Mile is a showcase of grand facades—from Beaux-Arts icons to bold modern statements. Stroll Fifth Ave and look up; the details tell the city’s story.\nWhich building stops you in your tracks? Save this for your next architecture walk.\n\n#NewYorkCity #MuseumMile #NYCArchitecture #UpperEastSide #TravelNYC","assetRevision":null},{"n":6645,"rid":"reciRJvbNuaHH8bFP","profile":"recpNlNn6U6eq0M9r","content":"rec4Qk4XyEbawqIAq","due":"2026-12-11T08:31:00.000Z","rebooked":"2026-11-22T22:49:49.559Z","archiveLast":"2026-11-22T21:30:00.000Z","approval":"2026-10-19T21:01:42.070Z","dispatch":"2026-10-19T21:01:44.082Z","note":"held until 2026-11-22T21:30:00.000Z","final":"https://drive.google.com/file/d/1pYAKFJ6FfblJySAM77GgxakumN8Uo_Cl/view","preview":"https://media.chicagoshining.com/studio/previews/recGTZ3sGyx9KfUTd/jobs/job-20261019202356-d1166e22.mp4","title":"Vizcaya Museum and Gardens, Miami, Florida 4","caption":"Escape into Old World glamour at Vizcaya Museum and Gardens—bayfront views, ornate rooms, and lush Italian-style terraces make it a dreamy break from Miami’s buzz. Save this for your next Miami day trip and share your favorite spot when you visit.\n\n#Miami #VizcayaMuseum #CoconutGrove #MiamiTravel #HistoricHomes","assetRevision":null}];
function rebookedCurrentFixture(x){
 const e=fixture(),r=e.row;
 Object.assign(r,{output_number:x.n,airtable_record_id:x.rid,content_item_airtable_id:x.content,scheduled_post_date:x.due,studio_scheduled_at:x.due,final_file_url:x.final,studio_preview_url:x.preview,output_title:x.title,output_caption:x.caption,asset_set_revision:x.assetRevision});
 e.profileId=x.profile;e.record.id=x.rid;Object.assign(e.record.fields,{Content_Profile:[x.profile],Scheduled_Post_Date:x.due});
 r.error_messages={Review_Decision_At:x.approval,Studio_Publish_Dispatch_Count:1,Studio_Publish_Dispatch_At:x.dispatch,Studio_Publish_Dispatch_Note:x.note,Studio_3466_Rebooked_Future_Hold_Evidence_v1:{version:"3466-current-slot-reconciliation-v1",evidence_commit:"c83ed72d44bf9db9de93a3027f50e3870bc4d837",source:"owner_requested_current_slot_reconciliation",fence_lane_audit:"46583376984",output_record_id:x.rid,output_number:x.n,profile_record_id:x.profile,content_item_id:x.content,archived_dispatch_note:x.note,archived_last_schedule:x.archiveLast,observed_canonical_rebook_at:x.rebooked,scheduled_for:x.due,archive_native_evidence_absent:true,historical_nonpublication_proved:false,original_rebook_receipt_recovered:false,schedule_changed:false}};
 Object.assign(e.record.fields,r.error_messages);
 return {e,lane:{ok:true,lane:{content_profile_id:x.profile,platform:"tiktok"},recent_reservations:[]}};
}
test("four exact rebooked current slots preserve original dispatch note, both clocks and original media",()=>{
 for(const x of fourCurrentSlots){
 const {e,lane}=rebookedCurrentFixture(x);
 assert.equal(freshVideoReservationMatches(e,lane,{existingTikTok:true}),true,x.n);
 assert.equal(freshVideoReservationMatches(e,lane),false,x.n);
 assert.equal(existingScheduledTikTokGate(e,Date.parse(x.due)-600000).ok,true,x.n);
 for(const k of ["archived_dispatch_note","original_rebook_receipt_recovered","observed_canonical_rebook_at","scheduled_for"]){
 const y=rebookedCurrentFixture(x);delete y.e.row.error_messages.Studio_3466_Rebooked_Future_Hold_Evidence_v1[k];assert.equal(freshVideoReservationMatches(y.e,y.lane,{existingTikTok:true}),false,k);
 }
 const y=rebookedCurrentFixture(x);y.lane.recent_reservations=[{platform_output_record_id:"rec00000000000009",scheduled_iso:x.due}];assert.equal(freshVideoReservationMatches(y.e,y.lane,{existingTikTok:true}),false);
 const z=rebookedCurrentFixture(x);z.e.row.output_caption="changed";assert.equal(freshVideoReservationMatches(z.e,z.lane,{existingTikTok:true}),false);
 const w=rebookedCurrentFixture(x);w.e.row.error_messages.Publish_Attempt_Count=1;assert.equal(existingScheduledTikTokGate(w.e,Date.parse(x.due)-600000).ok,false);
 }
});

test("successive unattended ticks poll known draft, recover transient email failure and never initialize again",async()=>{
 for(const type of ["TikTok Video","TikTok Slideshow"]){
  const e=fixture(),calls=[];let clock=now;
  e.row.platform_output_type=type;e.record.fields.Platform_Output_Type=type;
  e.row.tiktok_draft_status="Processing";
  Object.assign(e.record.fields,{Manual_Completion_Status:"Required",TikTok_Draft_Publish_ID:"v_existing"});
  const env={STUDIO_MEDIA:{get:async()=>null,put:async()=>{throw Error("unexpected provider fence")}}};
  const run=()=>runScheduledTikTokInventory(env,{
   now:()=>clock,sourceOk:()=>true,backend:()=>true,read:async()=>e,lock:async(_,fn)=>fn(),
   rest:async q=>{
     if(q.includes("Publish_Error_Stage.like.TTD3*")&&e.record.fields.TikTok_Draft_Delivered_At&&!e.record.fields.TikTok_Draft_Email_Sent_At)return [{airtable_record_id:id}];
     if(q.includes("Publish_Error_Stage.like.TTD2*")&&e.row.tiktok_draft_status==="Processing")return [{airtable_record_id:id}];
     return [];
   },
   owner:async()=>true,reservation:async()=>{throw Error("unexpected reservation")},
   pulse:async stage=>{
    calls.push(stage);
    if(stage==="ttd2"){e.row.tiktok_draft_status="Draft Delivered — Manual Action Required";e.record.fields.TikTok_Draft_Delivered_At=new Date(clock).toISOString();return {ok:true};}
    assert.equal(stage,"ttd3");
    if(calls.filter(x=>x==="ttd3").length===1){
      e.row.tiktok_draft_status="Retry Pending";e.record.fields.Publish_Error_Stage="TTD3_EMAIL";e.row.publish_next_retry_at=new Date(clock+120000).toISOString();return {ok:false};
    }
    e.record.fields.TikTok_Draft_Email_Sent_At=new Date(clock).toISOString();e.row.tiktok_draft_status="Draft Delivered — Manual Action Required";return {ok:true};
   }
  });
  assert.equal((await run()).results[0].status,"delivery_confirmed");
  clock+=60000;assert.equal((await run()).results[0].reason,"provider_retry_backoff");
  clock+=60000;assert.equal((await run()).results[0].status,"email_receipt_verified");
  clock+=60000;await run();
  assert.deepEqual(calls,["ttd2","ttd3","ttd3"]);
 }
});

function acceptedMetromoverFixture(){
 const {e,lane}=preRolloutFixture(),r=e.row,a=r.error_messages.SM_Factory_Supabase_Approval_Receipt;
 const file="1Y-2fbH2bfKZDRusYsf3aKSbuyHgLK3An",sha="07d36cb552fd0e051c6c5a0b3ac785ab80f703194de87c29a0d956b80abbfe32",voice="1RZ2Mjg97XOJ9nCfHNkIinRa_JICmQGV2",voiceSha="3965724e804537538d2a2023cf3e37000f35e400d90d854c013cad3a317a7fcb";
 const due="2026-12-12T08:31:00Z",preview="https://media.chicagoshining.com/studio/previews/rec5Uan8VDPoYosN5/approved-repair/"+sha+".mp4";
 const scenes=[["recz9142WxC5qA5pi","1pqXXgO5S1pozj1ffACqfJbOJdnS04RYQ",0,86],["recrcih1PuLImLHr2","1nG8w5u5G-x0i3lHvxx8MWq-6qwwAcTbe",86,97],["recxaJwmf1psfKSYy","1CKaWsror-Etgm3UvGgjiJ4xQ0bnKEYDe",183,84],["rectS4r7n24u4Vz7T","1ZrQ-uvlXKg6dWx84j9KEpJYtaafyQiTy",267,97],["recHi77HuixtLIYCs","1Ojj9sdYsEFFAMcSmqU60lu2ONbjT0417",364,85],["recBOMT5QwhVc7OgU","10rMP14qiYBchz4HqNr9bs-PxVLllariS",449,96],["reccqlSsdFW4k5rc3","1CYHvul5gwUr8UzUjSTlweVwBaDdczsNj",545,86],["recrod8Yah8rhDDdF","1M847skUYddHF6ckcWmskAxnc608Q-8UP",631,85],["recTOcMAH5ucqbZ8M","19FbkcuscI2eCtm4w8t7jh6HuXD_pFqry",716,96],["recJj7SlRQEWhMuLg","1BiSbCrQvq-PgFpzvKP5rKoZd3gosFmlz",812,88]];
 Object.assign(r,{output_number:11307,airtable_record_id:"rec5Uan8VDPoYosN5",content_item_airtable_id:"recKTD3ZnQpNxxvgH",publish_hold_source:"pipeline",publish_hold_release_actor:"chatgpt_assistant_owner_requested_release_3017",publish_hold_set_at:"2026-11-25T04:00:17.177494Z",publish_hold_released_at:"2026-11-25T20:18:31.176663Z",scheduled_post_date:due,studio_scheduled_at:due,final_file_url:"https://drive.google.com/file/d/"+file+"/view",studio_preview_url:preview,output_title:"Miami Metromover: A 30-Second Guide",render_total_frames:900,selected_clip_count:10,selected_assets:{selected_clips:scenes.map(x=>({media_asset_record_id:x[0],google_drive_file_id:x[1]}))},render_clip_list:scenes.map(x=>({mediaAssetRecordId:x[0],googleDriveFileId:x[1],startFrame:x[2],durationFrames:x[3]}))});
 e.profileId="recpNlNn6U6eq0M9r";e.record.id=r.airtable_record_id;e.record.fields.Content_Profile=[e.profileId];e.record.fields.Scheduled_Post_Date=due;lane.lane.content_profile_id=e.profileId;
 Object.assign(a,{output_number:11307,output_record_id:r.airtable_record_id,profile_record_id:e.profileId,request_id:"c926cf36-e993-42c9-816c-b0366265641f",approved_at:"2026-11-26T13:21:49.974Z",scheduled_for:due});
 Object.assign(r.error_messages,{Review_Decision_At:a.approved_at,Final_File_ID:file,Voiceover_URL:"https://drive.google.com/uc?id="+voice+"&export=download",Selected_Music_Media_Asset_ID:"recu1x77Gy50AlYLI",Studio_3466_Metromover_Owner_Acceptance_v1:{creative_accepted:true,source:"owner_chat_review",factory_submission_claimed:false,file_id:file,sha256:sha},Studio_3466_Metromover_Render_v1:{state:"private_review_ready",video:{file_id:file,sha256:sha},audio:{file_id:voice,sha256:voiceSha},new_voice_signal_proven:true,old_voice_signal_proven:false,music_signal_proven:true,visual_order_preserved:true},Studio_3466_Metromover_Promotion_Proof_v1:{version:"3466-metromover-promotion-proof-v1",state:"promoted",output_record_id:r.airtable_record_id,file_id:file,sha256:sha,voice_file_id:voice,voice_sha256:voiceSha,preview_url:preview,bytes:5335660,full_byte_match:true,range_verified:true,frames:900,duration_seconds:30,original_backup_verified:true,stage_commit:"5bd62634beb6edc441a4b7c8dbe77efef104f2bb",stage_run_id:"46500000000",creative_accepted:true,provider_writes:0,schedule_changed:false,original_final_sha256:"251f1f52afcfccdcb53327c5384b72ba7ae387619258ab99933e7c8113e6eea8",original_hold_set_at:r.publish_hold_set_at,original_hold_released_at:r.publish_hold_released_at,original_approval_at:a.approved_at}});
 Object.assign(e.record.fields,r.error_messages);
 return {e,lane,at:Date.parse(due)-600000};
}
test("only exact owner-accepted Metromover replacement is eligible in original slot after verified staging",()=>{
 const {e,lane,at}=acceptedMetromoverFixture();
 assert.equal(freshVideoReservationMatches(e,lane,{existingTikTok:true}),true);
 assert.equal(freshVideoReservationMatches(e,lane),false);
 assert.equal(existingScheduledTikTokGate(e,at).ok,true);
 for(const edit of [
  x=>{x.e.row.error_messages.Studio_3466_Metromover_Owner_Acceptance_v1.creative_accepted=false},
  x=>{x.e.row.error_messages.Studio_3466_Metromover_Promotion_Proof_v1.state="staged"},
  x=>{x.e.row.error_messages.Studio_3466_Metromover_Promotion_Proof_v1.full_byte_match=false},
  x=>{x.e.row.error_messages.Studio_3466_Metromover_Promotion_Proof_v1.sha256="bad"},
  x=>{x.e.row.final_file_url="https://drive.google.com/file/d/1aot32dcUKhOXRLXRfbPGkfV32nDLVlbX/view"},
  x=>{x.e.row.studio_preview_url="https://example.invalid/wrong.mp4"},
  x=>{x.e.row.render_clip_list.reverse()},
  x=>{x.e.row.selected_assets.selected_clips.reverse()},
  x=>{x.e.row.error_messages.Voiceover_URL="old"},
  x=>{x.e.row.publish_hold_reason="new owner hold"},
  x=>{x.lane.recent_reservations=[{platform_output_record_id:"rec00000000000005",scheduled_iso:x.e.row.scheduled_post_date}]}
 ]){
  const x=acceptedMetromoverFixture();edit(x);assert.equal(freshVideoReservationMatches(x.e,x.lane,{existingTikTok:true}),false);
 }
 const prior=acceptedMetromoverFixture();prior.e.record.fields.Publish_Attempt_Count=1;
 assert.equal(existingScheduledTikTokGate(prior.e,prior.at).ok,false);
});


import {verifiedPhotoRouteRepairPlan,repairVerifiedScheduledPhotoRoute} from "./scheduled-tiktok-inventory.mjs";
function originalPhotoRepairFixture(){
 const {e,lane}=archivedFutureFixture(),r=e.row,b=r.error_messages;
 const clip={order:1,media_asset_record_id:"rec00000000000008",google_drive_file_id:"abcdefghijklmno",url:"https://media.chicagoshining.com/studio/previews/lettered/"+r.airtable_record_id+"/0.jpg"};
 const slideId="rec00000000000009";
 Object.assign(r,{updated_at:"2026-12-01T11:55:00Z",platform_output_type:"TikTok Slideshow",render_status:"Native Photo Route",image_count:1,selected_clip_count:1,thumbnail_url:clip.url,selected_assets:{selected_clips:[clip]},render_clip_list:[clip],image_output_selected:null,asset_aspect_family:null,tiktok_draft_type:null});
 e.record.fields.Platform_Output_Type=r.platform_output_type;
 b.Studio_3466_Archived_Future_Hold_Evidence_v1.output_type=r.platform_output_type;
 b["Carousel Slides"]=[slideId];
 b.Studio_3466_Original_Photo_Package_Proof_v1={version:"3466-original-photo-package-v1",workflow_run:"46650997722",workflow_job:"142654826514",merged_commit:"00bb62a4faf6e42e17e754d899fbda99a8e2b7bb",original_approval_preserved:true,original_schedule_preserved:true,provider_writes:0,owner_status:{verified:true,http_status:"200"},photos:[{output:r.output_number,record_id:r.airtable_record_id,order:1,asset_id:clip.media_asset_record_id,drive_file_id:clip.google_drive_file_id,url:clip.url,slide_id:slideId,verified:true,width:1080,height:1920,format:"JPEG",sha256:"a".repeat(64)}]};
 const slides=[{airtable_record_id:slideId,current_order:1,fields:{PO_Output_ID:[r.output_number],"Platform Output":[r.airtable_record_id],"Review Status":"Final Approved",Shared_Asset_Approved:true,"Final Image URL":clip.url,Asset_9x16_Public_URL:clip.url,Asset_4x5_File_URL:"https://drive.google.com/file/d/"+clip.google_drive_file_id+"/view"}}];
 const assets=[{airtable_record_id:clip.media_asset_record_id,google_drive_file_id:clip.google_drive_file_id,active:true,do_not_use:false,metadata:{rights_status:"Owned"}}];
 return {e,lane,slides,assets};
}
test("#3466 automatic route repair only fills absent metadata for exact original approved package",()=>{
 const {e}=originalPhotoRepairFixture();
 assert.equal(existingScheduledTikTokGate(e,now).reason,"approved_photo_manifest_repair_required");
 assert.deepEqual(verifiedPhotoRouteRepairPlan(e,now).desired,{image_count:1,selected_clip_count:1,tiktok_9x16_ready_count:1,image_output_selected:true,asset_aspect_family:"9:16",tiktok_draft_type:"Single Photo"});
 for(const change of [
  x=>{x.row.error_messages.Publish_Attempt_Count=701;},
  x=>{x.row.error_messages.Publish_Error_Stage="TTD0_ROUTE";},
  x=>{x.row.tiktok_draft_status="Failed";},
  x=>{x.row.image_output_selected=false;},
  x=>{x.row.image_count=2;},
  x=>{x.row.error_messages.Image_Publish_Mode="Manual";},
  x=>{x.row.render_clip_list=[];},
  x=>{x.row.output_caption="changed";},
  x=>{x.row.do_not_publish=true;},
  x=>{x.row.error_messages.Studio_3466_Original_Photo_Package_Proof_v1.photos[0].sha256="invalid";},
  x=>{x.row.error_messages.Studio_3466_Automatic_Photo_Route_Repair_v1={};},
 ]){
  const {e:x}=originalPhotoRepairFixture();change(x);
  assert.equal(verifiedPhotoRouteRepairPlan(x,now),null);
 }
});
test("#3466 repair adapter writes metadata once, not approval, schedule or provider state",async()=>{
 const {e,lane,slides,assets}=originalPhotoRepairFixture(),writes=[];
 let current=structuredClone(e);
 const rest=async(q,opts)=>{
  if(opts?.method==="PATCH"){
   writes.push(opts.body);assert.match(q,/updated_at=eq\./);assert.match(q,/scheduled_post_date=eq\./);
   current.row={...current.row,...opts.body};
   Object.assign(current.record.fields,{Image_Publish_Mode:opts.body.error_messages.Image_Publish_Mode,Image_Output_Type:opts.body.error_messages.Image_Output_Type});
   return [{id:e.row.id}];
  }
  if(q.startsWith("carousel_slides?"))return structuredClone(slides);
  if(q.startsWith("media_assets?"))return structuredClone(assets);
  if(q.startsWith("tiktok_handoff_claims?"))return [];
  throw Error("unexpected query");
 };
 const deps={rest,read:async()=>structuredClone(current),bucket:{get:async()=>null},owner:async()=>true,reservation:async()=>lane,now:()=>now,checkBytes:async()=>true};
 const out=await repairVerifiedScheduledPhotoRoute(e,deps);
 assert.equal(out.status,"photo_route_metadata_repaired");assert.equal(out.provider_writes,0);
 assert.equal(writes.length,1);
 for(const k of ["scheduled_post_date","studio_scheduled_at","review_status","publish_status","tiktok_draft_status","output_status","selected_assets","render_clip_list","publish_retry_eligible"])assert.equal(Object.hasOwn(writes[0],k),false,k);
 assert.equal(existingScheduledTikTokGate(current,now).ok,true);
 assert.equal((await repairVerifiedScheduledPhotoRoute(current,deps)).ok,false);assert.equal(writes.length,1);
});
test("#3466 route repair denies uncertain provider history, changed source, owner or bytes",async()=>{
 for(const mode of ["claim","fence","owner","reservation","media","bytes","revision"]){
  const {e,lane,slides,assets}=originalPhotoRepairFixture();let writes=0;
  const rest=async(q,opts)=>{
   if(opts?.method==="PATCH"){writes++;throw Error("unexpected mutation");}
   if(q.startsWith("carousel_slides?"))return mode==="media"?[]:slides;
   if(q.startsWith("media_assets?"))return assets;
   if(q.startsWith("tiktok_handoff_claims?"))return mode==="claim"?[{}]:[];
   throw Error("unexpected query");
  };
  const got=await repairVerifiedScheduledPhotoRoute(e,{rest,read:async()=>mode==="revision"?{...e,row:{...e.row,updated_at:due}}:e,bucket:{get:async()=>mode==="fence"?{}:null},owner:async()=>mode!=="owner",reservation:async()=>mode==="reservation"?{ok:false}:lane,now:()=>now,checkBytes:async()=>mode!=="bytes"});
  assert.equal(got.ok,false,mode);assert.equal(writes,0,mode);
 }
});


import {planApprovedPhotoRouteRepair,repairApprovedPhotoRoute} from "./quality-approved-photo-route-repair.mjs";
function repairFixture(){
 const e=fixture(),r=e.row,f=e.record.fields;
 const clips=[{order:1,media_asset_record_id:"rec00000000000003",google_drive_file_id:"abcdefghijklmno",url:"https://media.chicagoshining.com/studio/previews/a.jpg"}];
 const cover="https://media.chicagoshining.com/studio/previews/thumbnails/abc/cover-9x16.png";
 const slot=new Date(now+3600000).toISOString();
 Object.assign(r,{platform_output_type:"TikTok Slideshow",render_status:"Native Photo Route",image_output_selected:false,asset_aspect_family:null,selected_clip_count:1,image_count:null,tiktok_draft_type:null,thumbnail_url:cover,selected_assets:{selected_clips:clips},render_clip_list:structuredClone(clips),updated_at:new Date(now-1000).toISOString(),scheduled_post_date:slot,studio_scheduled_at:slot,publish_status:"Failed",tiktok_draft_status:"Needs Asset Repair"});
 const a={authority:"supabase",actor_provenance:"authenticated_factory_submission",approval_actor_record_id:"rec00000000000004",output_record_id:id,profile_record_id:profile,output_number:1,request_id:"original-request",approved_at:new Date(now-5000).toISOString(),scheduled_for:slot,scheduled:true,published:false,tiktok_photo_package:{version:"ordinary-tiktok-photo-v1",identity:[id,1,profile,null,cover,r.output_title,r.output_caption,[[1,clips[0].media_asset_record_id,clips[0].google_drive_file_id,clips[0].url]]]}};
 r.error_messages={SM_Factory_Supabase_Approval_Receipt:a,Publish_Error_Stage:"TTD0_ROUTE",Publish_Attempt_Count:701,Studio_Publish_Dispatch_Count:1};
 Object.assign(f,{Platform_Output_Type:"TikTok Slideshow",Output_ID:1,Render_Status:"Native Photo Route",Selected_Clip_Count:1,Thumbnail_URL:cover,Output_Caption:r.output_caption,Scheduled_Post_Date:slot,SM_Factory_Supabase_Approval_Receipt:a});
 return e;
}
test("#3466 receipt-backed metadata repair restores route without rearming",async()=>{
 let e=repairFixture(),writes=0;
 const plan=planApprovedPhotoRouteRepair(e,now);
 assert.equal(plan.fields.image_count,1);
 assert.equal(plan.fields.tiktok_draft_type,"Single Photo");
 const result=await repairApprovedPhotoRoute({},id,{
  now:()=>now,lock:async fn=>fn(),read:async()=>structuredClone(e),verify:async projected=>projected.row.image_count===1,
  rest:async(q,o)=>{
   if(q.startsWith("media_assets?"))return [{airtable_record_id:"rec00000000000003",google_drive_file_id:"abcdefghijklmno",active:true,do_not_use:false,metadata:{rights_status:"Owned",content_profile_airtable_id:profile}}];
   if(q.startsWith("tiktok_handoff_claims?"))return [];
   assert.equal(o.method,"PATCH");writes++;
   e.row={...e.row,...o.body};return [{id:e.row.id}];
  }
 });
 assert.equal(result.status,"repaired_metadata");assert.equal(writes,1);
 assert.equal(e.row.tiktok_draft_status,"Needs Asset Repair");
 assert.equal(e.row.publish_status,"Failed");
 assert.equal(e.row.error_messages.Publish_Attempt_Count,701);
 assert.equal(e.row.error_messages.Studio_Publish_Dispatch_Count,1);
 assert.equal(e.row.error_messages.Publish_Error_Stage,"TTD0_ROUTE");
 assert.equal(e.row.scheduled_post_date,new Date(now+3600000).toISOString());
 assert.equal(planApprovedPhotoRouteRepair(e,now),null);
});
test("#3466 route repair refuses absent approval, changed creative, holds and remote evidence",()=>{
 for(const edit of [
  e=>delete e.row.error_messages.SM_Factory_Supabase_Approval_Receipt,
  e=>e.row.output_caption="changed",
  e=>e.row.render_clip_list[0].url="https://media.chicagoshining.com/studio/previews/changed.jpg",
  e=>e.row.do_not_publish=true,
  e=>e.row.error_messages.TikTok_Draft_Publish_ID="existing",
  e=>e.row.image_count=3,
  e=>e.row.scheduled_post_date=due,
 ]){const e=repairFixture();edit(e);assert.equal(planApprovedPhotoRouteRepair(e,now),null);}
});
