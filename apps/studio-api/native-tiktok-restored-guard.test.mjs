import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {HISTORICAL_MEDIA_KEYS,historicalSnapshot,HISTORICAL_PROOF,HISTORICAL_RECEIPT} from "./historical-backlog-mae.mjs";
import {freshVideoEntryGate,freshVideoMarker} from "./staged-fresh-video-policy.mjs";
import {restoredTikTokPhotoCount,verifyRestoredTikTokPhotoPackage,verifyRestoredTikTokOwner} from "./native-tiktok-restored-guard.mjs";
import {dispatchRestoredNativeTikTok,exactPreparedRestoredPhotos} from "./restored-tiktok-native-dispatch.mjs";
const id="recx8BrHMemXATmYc",profile="recgtK8Z7eNADNtVy",n=10916;
const approval="2026-11-22T03:02:05.977Z",original="2026-11-28T08:31:00.000Z",due="2026-11-30T12:30:00.000Z",at=Date.parse(due)-10*60000;
const restoreKey="Studio_3096_TikTok_Original_Links_v1";
function fixture(){
 const bytes=[1,2,3,4].map(i=>{const b=new Uint8Array(256).fill(i);b.set([255,216,255]);return b;});
 const sources=bytes.map((b,i)=>({order:i+1,url:"https://media.chicagoshining.com/studio/previews/item4/test"+i+".jpg",
   family:"rec"+String(i+1).repeat(14),drive_id:"drive"+String(i+1).repeat(20),sha:createHash("sha256").update(b).digest("hex")}));
 const links=sources.map((_,i)=>"rec"+String(i+5).repeat(14));
 const restore={version:"3096-tiktok-original-links-v1",original_approval_at:approval,qualification_required:true,creative_changed:false,provider_writes:0,source_workflow:"46361232094",sources};
 const clips=sources.map(x=>({order:x.order,url:x.url,media_asset_record_id:x.family,google_drive_file_id:x.drive_id}));
 const bag={Review_Decision_At:approval,"Carousel Slides":links,Image_Publish_Mode:"TikTok Draft",[restoreKey]:restore};
 const r={...Object.fromEntries(HISTORICAL_MEDIA_KEYS.map(k=>[k,null])),
  id:"11111111-1111-4111-8111-111111111111",airtable_record_id:id,output_number:n,content_profile_id:"22222222-2222-4222-8222-222222222222",content_item_id:"33333333-3333-4333-8333-333333333333",content_item_airtable_id:"recCCCCCCCCCCCCCC",
  platform:"TikTok",platform_output_type:"TikTok Slideshow",studio_output_type:"Multi-Photo",review_status:"Approved",output_status:"Approved for Publishing",publish_status:"Ready to Schedule",publish_method:"Automated",render_status:"Native Photo Route",auto_publish_enabled:true,do_not_publish:false,publish_retry_eligible:true,
  selected_assets:{selected_clips:clips},render_clip_list:structuredClone(clips),selected_clip_count:4,image_count:4,tiktok_9x16_ready_count:4,image_output_selected:true,asset_aspect_family:"9:16",tiktok_draft_type:"Photo Carousel",tiktok_draft_status:null,
  output_title:"approved title",output_caption:"approved caption",thumbnail_url:"https://media.chicagoshining.com/studio/previews/thumbnails/recCCCCCCCCCCCCCC/cover-9x16.png",
  updated_at:"2026-11-30T02:00:00Z",scheduled_post_date:due,studio_scheduled_at:due,published_at:null,platform_post_url:null,platform_publish_response:null,platform_publish_response_text:null,error_messages:bag};
 bag[HISTORICAL_PROOF]={version:"3096-historical-qualification-v1",authorization_comment:"7264651050",output_record_id:id,profile_record_id:profile,
   historical_nonpublication_proved:false,provider_disposition:"no_known_success_or_active_operation",source_commit:"a".repeat(40),workflow_run:"123456789",checked_at:"2026-11-30T01:00:00Z",original_scheduled_at:original,original_approval_at:approval,media:historicalSnapshot(r),original_history:structuredClone(bag),
   technical:{original_approved_revision:true,full_decode:true,geometry_duration_audio:true,source_ownership:true,sha256:sources.map(x=>x.sha)}};
 bag[HISTORICAL_RECEIPT]={version:"3096-historical-mae-v1",state:"committed",authorization_comment:"7264651050",output_record_id:id,profile_record_id:profile,platform:"TikTok",output_type:"TikTok Slideshow",original_scheduled_at:original,original_approval_at:approval,qualification_run:"123456789",qualification_commit:"a".repeat(40),reservation_id:id+"::owner",owner_operation_id:"owner",fencing_generation:1,planned_at:"2026-11-30T01:05:00Z",scheduled_for:due,time_zone:"America/New_York"};
 const fields={...structuredClone(bag),Output_ID:n,Content_Profile:[profile],Platform:"TikTok",Platform_Output_Type:"TikTok Slideshow",Studio_Output_Type:"Multi-Photo",Review_Status:"Approved",Output_Status:"Approved for Publishing",Publish_Status:r.publish_status,Publish_Method:"Automated",Render_Status:"Native Photo Route",Auto_Publish_Enabled:true,Do_Not_Publish:false,Publish_Retry_Eligible:true,Selected_Clip_Count:4,Image_Count:4,TikTok_9x16_Ready_Count:4,Image_Output_Selected:true,Asset_Aspect_Family:"9:16",TikTok_Draft_Type:"Photo Carousel",TikTok_Draft_Status:null,Output_Title:r.output_title,Output_Caption:r.output_caption,Thumbnail_URL:r.thumbnail_url,Scheduled_Post_Date:due,Studio_Scheduled_At:due};
 const entry={row:r,record:{id,fields},profileId:profile,profileUuid:r.content_profile_id};
 const slides=sources.map((x,i)=>({airtable_record_id:links[i],current_order:i+1,deleted_from_carousel:false,fields:{"PO_Output_ID":[n],"Platform Output":[id],"Slide Number":i+1,"Current Order":i+1,Asset_Family_Key:x.family,"Google Drive File ID":x.drive_id,"Final Image URL":x.url,Asset_9x16_Public_URL:x.url,Asset_9x16_Public_Status:"Ready","Review Status":"Final Approved","Approved For Final":true,Shared_Asset_Approved:true,Studio_3096_Original_Approval_Restoration:{sha256:x.sha,drive_public_identical:true,creative_changed:false,original_output_record:id,original_approval_at:approval,source_workflow:"46361232094"}}}));
 return {entry,slides,bytes,sources};
}
function mediaDeps(x,claims=[]){return {rest:async q=>q.startsWith("carousel_slides?")?structuredClone(x.slides):claims,fetchImpl:async url=>new Response(x.bytes[x.sources.findIndex(s=>s.url===url)],{headers:{"content-type":"image/jpeg"}})};}
test("native exact historic committed row admits within fifteen minutes only",()=>{
 const {entry:e}=fixture();assert.equal(restoredTikTokPhotoCount(e.record),4);
 const g=freshVideoEntryGate(e,at);assert.equal(g.ok,true,g.reason);assert.equal(g.photoCount,4);assert.equal(g.target,"TTD0");
 assert.equal(freshVideoMarker(e,g,at).native_photo_count,4);
 assert.equal(freshVideoEntryGate(e,Date.parse(due)-900001).ok,false);
 assert.equal(freshVideoEntryGate(e,Date.parse(due)+300000).ok,false);
 for(const mutate of [x=>x.record.id="recAAAAAAAAAAAAAA",x=>x.record.fields.Image_Count=3,x=>x.record.fields.TikTok_Draft_Publish_ID="saved",x=>x.record.fields[HISTORICAL_RECEIPT].state="pending_commit",x=>x.record.fields[restoreKey].sources[0].sha="a".repeat(64),x=>x.row.image_count=3]){
  const e=fixture().entry;mutate(e);assert.equal(freshVideoEntryGate(e,at).ok,false);
 }
});
test("verify every original byte, link, ordered identity and absence of handoff claim",async()=>{
 const x=fixture();assert.equal(await verifyRestoredTikTokPhotoPackage(x.entry,mediaDeps(x)),true);
 assert.equal(await verifyRestoredTikTokPhotoPackage(x.entry,mediaDeps(x,[{output_record_id:id}])),false);
 x.bytes[0][10]=42;assert.equal(await verifyRestoredTikTokPhotoPackage(x.entry,mediaDeps(x)),false);
 const y=fixture();y.slides.reverse();assert.equal(await verifyRestoredTikTokPhotoPackage(y.entry,mediaDeps(y)),false);
 const z=fixture();z.slides[1].fields["Approved For Final"]=false;assert.equal(await verifyRestoredTikTokPhotoPackage(z.entry,mediaDeps(z)),false);
});
function harness({skip=false,badManifest=false,armConflict=false}={}){
 const {entry:e,sources}=fixture();let current=structuredClone(e),calls=[];
 const deps={read:async()=>structuredClone(current),validate:freshVideoEntryGate,photoReady:async()=>true,now:()=>at,tickCurrent:()=>true,wait:async()=>{},
 arm:async row=>{if(armConflict)return [];current.row.publish_status="Ready to Publish";current.row.tiktok_draft_status="Ready for Assets";current.row.updated_at="2026-11-30T12:20:01Z";Object.assign(current.record.fields,{Publish_Status:"Ready to Publish",TikTok_Draft_Status:"Ready for Assets"});return [{id:row.id}];},
 pulse:async stage=>{calls.push(stage);
  if(stage==="ttd0"){if(skip)return {ok:true,skipped:"already_prepared"};
    const cover="https://media.chicagoshining.com/publish/platform-output-10916/cover.jpg";
    current.row.tiktok_draft_status="Ready for Delivery";current.row.thumbnail_url=cover;current.record.fields.TikTok_Draft_Status="Ready for Delivery";
    current.record.fields.Thumbnail_URL=cover;current.record.fields.TikTok_Draft_Assets_JSON=JSON.stringify([cover,...sources.map(s=>s.url)].slice(0,badManifest?4:5));return {ok:true,needs_init:true};}
  if(stage==="ttd1")return {ok:true,needs_poll:true};if(stage==="ttd2")return {ok:true,needs_email:true};return {ok:true};
 }};
 return {e,deps,calls};
}
test("only exact prepared manifest progresses to init poll email; skip/conflict never sends",async()=>{
 const h=harness();assert.equal((await dispatchRestoredNativeTikTok(h.e,freshVideoEntryGate(h.e,at),h.deps)).ok,true);
 assert.deepEqual(h.calls,["ttd0","ttd1","ttd2","ttd3"]);
 for(const opts of [{skip:true},{badManifest:true},{armConflict:true}]){
  const x=harness(opts);await dispatchRestoredNativeTikTok(x.e,freshVideoEntryGate(x.e,at),x.deps);
  assert.equal(x.calls.includes("ttd1"),false);
 }
});

test("connected-owner check reads only exact profile handle and known status host",async()=>{
 const {entry}=fixture(),base="https://auth-nyc.chicagoshining.com",names=["NYC_TIKTOK_HANDLE","NYC_TIKTOK_WORKER_BASE_URL"];
 const settings=()=>names.map((name,i)=>({payload:{Setting_Name:name,Setting_Value:i?base:"@test_city",source:"pipeline",Active:true}}));
 let reads=0;
 const deps={rest:async q=>{assert.match(q,/NYC_TIKTOK_HANDLE,NYC_TIKTOK_WORKER_BASE_URL/);assert.doesNotMatch(q,/SECRET/);return settings();},
  fetchImpl:async(url,o)=>{reads++;assert.equal(url,base+"/tiktok/status");assert.equal(o.method,"GET");assert.equal(o.redirect,"manual");
    return Response.json({ok:true,authorized:true,required_scopes_granted:true,creator_username:"test_city"});}};
 assert.equal(await verifyRestoredTikTokOwner(entry,deps),true);assert.equal(reads,1);
 for(const status of [{ok:true,authorized:true,required_scopes_granted:true,creator_username:"another_city"},
  {ok:true,authorized:true,required_scopes_granted:false,creator_username:"test_city"},
  {ok:true,authorized:false,required_scopes_granted:true,creator_username:"test_city"}]){
  assert.equal(await verifyRestoredTikTokOwner(entry,{...deps,fetchImpl:async()=>Response.json(status)}),false);
 }
 assert.equal(await verifyRestoredTikTokOwner(entry,{...deps,fetchImpl:async()=>new Response("",{status:302})}),false);
 assert.equal(await verifyRestoredTikTokOwner(entry,{...deps,rest:async()=>[...settings(),settings()[0]]}),false);
 assert.equal(await verifyRestoredTikTokOwner({...entry,profileId:"recAAAAAAAAAAAAAA"},deps),false);
});
