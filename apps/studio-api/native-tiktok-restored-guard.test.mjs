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

import {ordinaryTikTokPhotoSnapshot,ordinaryTikTokPhotoCount,verifyOrdinaryTikTokPhotoPackage,verifyOrdinaryTikTokOwner,jpegPortrait} from "./ordinary-tiktok-photo-guard.mjs";
import {exactPreparedOrdinaryPhotos} from "./restored-tiktok-native-dispatch.mjs";
import {runStagedFreshVideoPublish} from "./staged-fresh-video-publish.mjs";
function ordinaryFixture(count=4,owner=profile){
 const e=fixture().entry,r=e.row,f=e.record.fields;
 const freshId="recZZZZZZZZZZZZZZ";
 const clips=Array.from({length:count},(_,i)=>({order:i+1,url:"https://media.chicagoshining.com/studio/previews/lettered/"+freshId+"/"+i+".jpg",media_asset_record_id:"rec"+String(i+1).padStart(14,"0"),google_drive_file_id:"drive"+String(i+1).padStart(20,"0")}));
 Object.assign(r,{airtable_record_id:freshId,output_number:12345,selected_assets:{selected_clips:clips},render_clip_list:structuredClone(clips),selected_clip_count:count,image_count:count,tiktok_9x16_ready_count:null,tiktok_draft_type:count===1?"Single Photo":"Photo Carousel",error_messages:{Image_Publish_Mode:"TikTok Draft"}});
 e.record.id=freshId;e.profileId=owner;
 for(const key of [restoreKey,HISTORICAL_PROOF,HISTORICAL_RECEIPT,"Carousel Slides"])delete f[key];
 Object.assign(f,{Output_ID:r.output_number,Content_Profile:[owner],Selected_Clip_Count:count,Image_Count:count,TikTok_9x16_Ready_Count:null,TikTok_Draft_Type:r.tiktok_draft_type});
 const proof=ordinaryTikTokPhotoSnapshot(e);assert.ok(proof);
 const approval={request_id:"fresh-approval",output_record_id:freshId,output_number:r.output_number,profile_record_id:owner,approved_at:"2026-11-30T02:00:00Z",authority:"supabase",scheduled:true,approval_actor_record_id:"recCCCCCCCCCCCCCC",actor_provenance:"authenticated_factory_submission",scheduled_for:due,published:false,tiktok_photo_package:proof};
 r.error_messages.SM_Factory_Supabase_Approval_Receipt=approval;f.SM_Factory_Supabase_Approval_Receipt=structuredClone(approval);
 return e;
}
const jpeg=(w,h)=>new Uint8Array([255,216,255,192,0,11,8,h>>8,h&255,w>>8,w&255,1,1,17,0,255,217]);
test("#3466 ordinary slideshow uses Factory-bound exact manifest without historical flag, including one and nineteen photos",async()=>{
 for(const count of [1,4,19,34]){
   const e=ordinaryFixture(count),g=freshVideoEntryGate(e,at);
   assert.equal(ordinaryTikTokPhotoCount(e.record),count);
   assert.equal(g.ok,true,g.reason);assert.equal(g.ordinaryPhoto,true);assert.equal(g.photoCount,count);
   assert.equal(freshVideoEntryGate(e,Date.parse(due)-900001).ok,false);
   assert.equal(freshVideoMarker(e,g,at).ordinary_tiktok_photo,true);
   assert.equal(await verifyOrdinaryTikTokPhotoPackage(e,{rest:async()=>[],fetchImpl:async()=>new Response(jpeg(1080,1920),{status:206,headers:{"content-type":"image/jpeg"}})}),true);
 }
 for(const mutate of [e=>e.row.selected_assets.selected_clips.reverse(),e=>e.row.render_clip_list[0].url="https://media.chicagoshining.com/studio/previews/wrong.jpg",e=>e.row.asset_set_revision=99,e=>e.record.fields.TikTok_Draft_Publish_ID="existing",e=>e.record.fields[HISTORICAL_RECEIPT]={state:"committed"},e=>delete e.record.fields.SM_Factory_Supabase_Approval_Receipt.tiktok_photo_package]){
   const e=ordinaryFixture();mutate(e);assert.equal(freshVideoEntryGate(e,at).ok,false);
 }
 const e=ordinaryFixture();
 assert.equal(jpegPortrait(jpeg(1080,1920)),true);assert.equal(jpegPortrait(jpeg(1080,1080)),false);
 assert.equal(await verifyOrdinaryTikTokPhotoPackage(e,{rest:async()=>[],fetchImpl:async()=>new Response(jpeg(1080,1080),{status:206,headers:{"content-type":"image/jpeg"}})}),false);
 assert.equal(await verifyOrdinaryTikTokPhotoPackage(e,{rest:async()=>[{output_record_id:e.record.id}]}),false);
});
test("#3466 normal photo route is discoverable with restored-native flag absent and no provider replay",async()=>{
 const e=ordinaryFixture(),storage=new Map();let calls=0;
 const env={STUDIO_MEDIA:{get:async k=>storage.has(k)?{text:async()=>storage.get(k)}:null,put:async(k,v)=>{if(storage.has(k))return null;storage.set(k,v);return {key:k};}}};
 const deps={ordinaryOnly:true,now:()=>at,sourceOk:()=>true,rest:async q=>{assert.match(q,/ordinary-tiktok-photo-v1/);assert.doesNotMatch(q,/recx8BrHMemXATmYc/);return [{airtable_record_id:e.record.id}];},read:async()=>e,reservation:async()=>({ok:true,lane:{content_profile_id:e.profileId,platform:"tiktok"},recent_reservations:[{platform_output_record_id:e.record.id,output_type:"TikTok Slideshow",content_item_id:e.row.content_item_airtable_id,scheduled_iso:due,reservation_id:"r1",fencing_generation:1,committed_timestamp:"2026-11-30T02:01:00Z"}]}),lock:async(_,fn)=>fn(),target:()=>"TTD0",backend:()=>true,owner:async()=>true,photoReady:async()=>true,dispatch:async(_,marker)=>{assert.equal(marker.ordinary_tiktok_photo,true);calls++;return {ok:true};},stamp:async()=>{}};
 assert.equal((await runStagedFreshVideoPublish(env,deps)).results[0].status,"dispatch_returned");
 await runStagedFreshVideoPublish(env,deps);assert.equal(calls,1);
});
test("#3466 prepared normal carousel must retain exact approved order and cover; all four owner destinations independently verified",async()=>{
 for(const count of [1,4]){
   const e=ordinaryFixture(count),a=structuredClone(e),urls=e.row.selected_assets.selected_clips.map(c=>c.url),cover="https://media.chicagoshining.com/publish/platform-output-12345/cover.jpg";
   a.row.tiktok_draft_status=a.record.fields.TikTok_Draft_Status="Ready for Delivery";a.row.publish_status=a.record.fields.Publish_Status="Ready to Publish";
   if(count>1)a.row.thumbnail_url=a.record.fields.Thumbnail_URL=cover;
   a.record.fields.TikTok_Draft_Assets_JSON=JSON.stringify(count===1?urls:[cover,...urls]);
   assert.equal(exactPreparedOrdinaryPhotos(e,a),true);
   a.record.fields.TikTok_Draft_Assets_JSON=JSON.stringify(["https://media.chicagoshining.com/wrong.jpg"]);
   assert.equal(exactPreparedOrdinaryPhotos(e,a),false);
 }
 for(const [id,prefix,host] of [["recT2rbKX3MF7cVFU","","auth"],["recF7UAn0LkMZZrWZ","LA_","auth-la"],["recgtK8Z7eNADNtVy","NYC_","auth-nyc"],["recpNlNn6U6eq0M9r","MIAMI_","auth-miami"]]){
   const e=ordinaryFixture(4,id),base="https://"+host+".chicagoshining.com",names=[prefix+"TIKTOK_HANDLE",prefix+"TIKTOK_WORKER_BASE_URL"];
   const rest=async q=>{assert.ok(q.includes(names.join(",")));return names.map((n,i)=>({payload:{Setting_Name:n,Setting_Value:i?base:"example_owner",source:"pipeline",Active:true}}));};
   const fetchImpl=async url=>{assert.equal(url,base+"/tiktok/status");return Response.json({ok:true,authorized:true,required_scopes_granted:true,creator_username:"example_owner"});};
   assert.equal(await verifyOrdinaryTikTokOwner(e,{rest,fetchImpl}),true);
   assert.equal(await verifyOrdinaryTikTokOwner(e,{rest,fetchImpl:async()=>Response.json({ok:true,authorized:true,inbox_draft_scopes_granted:true,posting_scopes_granted:false,required_scopes_granted:false,creator_username:"example_owner"})}),true);
   assert.equal(await verifyOrdinaryTikTokOwner(e,{rest,fetchImpl:async()=>Response.json({ok:true,authorized:true,inbox_draft_scopes_granted:false,posting_scopes_granted:true,required_scopes_granted:true,creator_username:"example_owner"})}),false);
   assert.equal(await verifyOrdinaryTikTokOwner(e,{rest,fetchImpl:async()=>Response.json({ok:true,authorized:true,inbox_draft_scopes_granted:true,creator_username:"wrong"})}),false);
   assert.equal(await verifyOrdinaryTikTokOwner(e,{rest,fetchImpl:async()=>Response.json({ok:true,authorized:true,posting_scopes_granted:true,required_scopes_granted:false,creator_username:"example_owner"})}),true);
   assert.equal(await verifyOrdinaryTikTokOwner(e,{rest,fetchImpl:async()=>Response.json({ok:true,authorized:true,posting_scopes_granted:false,required_scopes_granted:true,creator_username:"example_owner"})}),false);
   assert.equal(await verifyOrdinaryTikTokOwner(e,{rest,fetchImpl:async()=>Response.json({ok:true,authorized:true,required_scopes_granted:true,creator_username:"wrong"})}),false);
   assert.equal(await verifyOrdinaryTikTokOwner(e,{rest:async()=>[],fetchImpl}),false);
 }
});

test("#3466 new ordinary lanes do not expire when the scheduled slot passes or compete for the historical three-call budget",async()=>{
 const profiles=["recT2rbKX3MF7cVFU","recF7UAn0LkMZZrWZ","recgtK8Z7eNADNtVy","recpNlNn6U6eq0M9r"];
 const entries=profiles.flatMap((p,i)=>["TikTok Video","TikTok Slideshow"].map((type,j)=>{
   const e=ordinaryFixture(4,p),r=e.row,f=e.record.fields,n=i*2+j+1,id="rec"+String(n).padStart(14,"0");
   e.record.id=r.airtable_record_id=id;r.output_number=f.Output_ID=13000+n;
   if(type==="TikTok Video"){
     r.platform_output_type=f.Platform_Output_Type=type;r.render_status=f.Render_Status="Rendered";r.final_file_url=f.Final_File_URL="https://media.chicagoshining.com/studio/previews/"+id+"/current.mp4";
     r.tiktok_draft_type=f.TikTok_Draft_Type="Video";
   }
   const a=r.error_messages.SM_Factory_Supabase_Approval_Receipt;
   Object.assign(a,{output_record_id:id,output_number:r.output_number,tiktok_forward_schedule:"ordinary-tiktok-v1"});
   if(type==="TikTok Slideshow")a.tiktok_photo_package=ordinaryTikTokPhotoSnapshot(e);else delete a.tiktok_photo_package;
   f.SM_Factory_Supabase_Approval_Receipt=structuredClone(a);
   return e;
 }));
 const now=Date.parse(due)+10*60000;
 for(const e of entries){const g=freshVideoEntryGate(e,now);assert.equal(g.ok,true,g.reason);assert.equal(g.ordinaryTiktok,true);}
 const store=new Map(),calls=[];
 const env={STUDIO_3159_FRESH_VIDEO_DISABLED:"true",STUDIO_MEDIA:{get:async k=>store.has(k)?{text:async()=>store.get(k)}:null,put:async(k,v)=>{if(store.has(k))return null;store.set(k,v);return {key:k};}}};
 const map=new Map(entries.map(e=>[e.record.id,e]));
 const deps={ordinaryOnly:true,now:()=>now,sourceOk:()=>true,rest:async q=>{assert.match(q,/tiktok_forward_schedule/);assert.doesNotMatch(q,/recx8BrHMemXATmYc/);return entries.map(e=>({airtable_record_id:e.record.id}));},read:async id=>map.get(id),reservation:async e=>({ok:true,lane:{content_profile_id:e.profileId,platform:"tiktok"},recent_reservations:[{platform_output_record_id:e.record.id,output_type:e.row.platform_output_type,content_item_id:e.row.content_item_airtable_id,scheduled_iso:due,reservation_id:"r-"+e.record.id,fencing_generation:1,committed_timestamp:"2026-11-30T02:01:00Z"}]}),lock:async(_,fn)=>fn(),target:()=>"TTD0",backend:()=>true,owner:async()=>true,photoReady:async()=>true,dispatch:async(e,m)=>{assert.equal(m.ordinary_tiktok_lane,true);calls.push(e.record.id);return {ok:true};},stamp:async()=>{}};
 const first=await runStagedFreshVideoPublish(env,deps);assert.equal(first.results.length,8);assert.equal(calls.length,8);
 await runStagedFreshVideoPublish(env,deps);assert.equal(calls.length,8);
 assert.ok([...store.keys()].filter(k=>k.includes("tiktok-ordinary/v1/tick/")).length===8);
 const blocked=structuredClone(entries[0]);blocked.record.fields.TikTok_Draft_Publish_ID="prior";
 assert.equal(freshVideoEntryGate(blocked,now).ok,false);
});

// Exact approved ordinary package rebook: no bare historical marker or changed
// approval, source revision, hashes or provider evidence can admit the lane.
test("#3096 ordinary #10857 requires exact committed original-package evidence",()=>{
 const e=ordinaryFixture(),r=e.row,f=e.record.fields,approval={"authority":"supabase","published":false,"scheduled":true,"request_id":"dd94d909-94e4-4eae-8820-8f84f1fb6416","approved_at":"2026-12-02T12:31:54.162Z","output_number":10857,"scheduled_for":"2026-12-03T00:23:00.000Z","actor_provenance":"authenticated_factory_submission","output_record_id":"rec8I104V9gQmiOxf","profile_record_id":"recgtK8Z7eNADNtVy","scheduled_timezone":"America/New_York","tiktok_photo_package":{"version":"ordinary-tiktok-photo-v1","identity":["rec8I104V9gQmiOxf",10857,"recgtK8Z7eNADNtVy","809f401b26bfd7a6ddf514f8892cfe93b9bc212ab5d5d3dfc1183579cd76ecfb","https://media.chicagoshining.com/studio/previews/thumbnails/issue3743-10857-36a5391e79566834/cover-9x16.png","Free Ferry Views or a Liberty Island Visit?","Two ways to see Lady Liberty from New York Harbor: the free Staten Island Ferry offers skyline and Statue of Liberty views but does not stop at Liberty Island. To explore the island, take a separate ticketed ferry. Which would you choose—harbor views or an island visit? Save this before your NYC trip.",[[1,"recNysDZ8eTEItfhA","1po1UDleSiRaf9Jxow7wWOz4dToJo7snT","https://media.chicagoshining.com/studio/previews/repairs/issue3743/10857/slide-01-9b6ce7a00b84b86e.jpg"],[2,"recwjoNLYRtjdmn4q","18pB-cjG___DX4gMsuQqAFV23pnGu2mkJ","https://media.chicagoshining.com/studio/previews/repairs/issue3743/10857/slide-02-e782aa365277cffa.jpg"],[3,"rec7mAEWKnxpFOeq7","1TpzJtmtjnjHwU44ODqZtHbGKAqEH0LK1","https://media.chicagoshining.com/studio/previews/repairs/issue3743/10857/slide-03-9e798f20be4053a0.jpg"],[4,"recIw5xuV40gaUxds","1L7EBh93Ydfjd-2ClufULz6-sU3gN5hmW","https://media.chicagoshining.com/studio/previews/repairs/issue3743/10857/slide-04-ab97283686a38e71.jpg"]]]},"tiktok_forward_schedule":"ordinary-tiktok-v1","approval_actor_record_id":"recaKAksAFrEv21RO"},h=["9b6ce7a00b84b86ef729e67c2de6fe394e59ab5e12c628e9ad6ed44ccab27df7","e782aa365277cffaaf555d7c9e0469500673bc6c5141028b24d10cec4af7f9e0","9e798f20be4053a043222559b491a31214eb23adf04979c30c7e1d8d01c211bf","ab97283686a38e7114c1ea6eadc62ae3e07a5964454b1f23d83ab83c5eba9ee7","36a5391e79566834abbdb6fc7a8a7fdf189b80c73e7fbc129d5e812309980ef8"];
 const next="2027-02-12T18:30:00.000Z",when=Date.parse(next)-600000;
 const clips=approval.tiktok_photo_package.identity[7].map(c=>({order:c[0],media_asset_record_id:c[1],google_drive_file_id:c[2],url:c[3]}));
 Object.assign(r,{airtable_record_id:approval.output_record_id,output_number:10857,asset_set_revision:approval.tiktok_photo_package.identity[3],thumbnail_url:approval.tiktok_photo_package.identity[4],output_title:approval.tiktok_photo_package.identity[5],output_caption:approval.tiktok_photo_package.identity[6],selected_assets:{selected_clips:clips},render_clip_list:structuredClone(clips),scheduled_post_date:next,studio_scheduled_at:next});
 e.record.id=r.airtable_record_id;
 Object.assign(f,{Output_ID:10857,Asset_Set_Revision:r.asset_set_revision,Thumbnail_URL:r.thumbnail_url,Output_Title:r.output_title,Output_Caption:r.output_caption,Scheduled_Post_Date:next,Studio_Scheduled_At:next});
 const b=r.error_messages;b.SM_Factory_Supabase_Approval_Receipt=approval;
 b[HISTORICAL_PROOF]={version:"3096-historical-qualification-v1",authorization_comment:"7264651050",output_record_id:r.airtable_record_id,profile_record_id:e.profileId,historical_nonpublication_proved:false,provider_disposition:"no_known_success_or_active_operation",source_commit:"c5d0ee3860c99f407dc00d1d9450893d5e135e1f",workflow_run:"47477611644",checked_at:"2026-12-05T04:15:18Z",original_scheduled_at:approval.scheduled_for,original_approval_at:approval.approved_at,media:historicalSnapshot(r),original_history:structuredClone(b),technical:{original_approved_revision:true,full_decode:true,geometry_duration_audio:true,source_ownership:true,sha256:h}};
 b[HISTORICAL_RECEIPT]={version:"3096-historical-mae-v1",state:"committed",authorization_comment:"7264651050",output_record_id:r.airtable_record_id,profile_record_id:e.profileId,platform:"TikTok",output_type:"TikTok Slideshow",original_scheduled_at:approval.scheduled_for,original_approval_at:approval.approved_at,qualification_run:"47477611644",qualification_commit:"c5d0ee3860c99f407dc00d1d9450893d5e135e1f",reservation_id:r.airtable_record_id+"::owner",owner_operation_id:"owner",fencing_generation:1,planned_at:"2026-12-05T04:20:00Z",scheduled_for:next,time_zone:"America/New_York"};
 Object.assign(f,structuredClone(b));
 const gate=freshVideoEntryGate(e,when);assert.equal(gate.ok,true,gate.reason);assert.equal(gate.ordinaryPhoto,true);assert.equal(gate.historicalRecovery,true);
 for(const mutate of [x=>delete x.record.fields[HISTORICAL_RECEIPT],x=>x.record.fields[HISTORICAL_PROOF].technical.sha256[0]="0".repeat(64),x=>x.record.fields.SM_Factory_Supabase_Approval_Receipt.request_id="changed",x=>x.row.selected_assets.selected_clips.reverse(),x=>x.record.fields.TikTok_Draft_Publish_ID="prior"]){const copy=structuredClone(e);mutate(copy);assert.equal(freshVideoEntryGate(copy,when).ok,false);}
});
