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
