import test from "node:test";
import assert from "node:assert/strict";
import { freshVideoEntryGate,freshVideoRecordGate,freshVideoReservationMatches,FRESH_VIDEO_FENCE_PREFIX,FRESH_VIDEO_TICK_PREFIX,freshVideoTickKey,freshVideoTickBudget,originalLegacyScheduleAuthority } from "./staged-fresh-video-policy.mjs";
import { runStagedFreshVideoPublish } from "./staged-fresh-video-publish.mjs";
import { CALENDAR_PAST_DUE_RECEIPT } from "./calendar-past-due-mae.mjs";
const at=Date.parse("2026-11-29T08:33:00Z"),due="2026-11-29T08:31:00Z",id="recAAAAAAAAAAAAAA",profile="recBBBBBBBBBBBBBB",parent="recDDDDDDDDDDDDDD";
function fixture(){
  const approval={authority:"supabase",scheduled:true,published:false,output_record_id:id,profile_record_id:profile,output_number:9,request_id:"original",approved_at:"2026-11-28T14:00:00Z",scheduled_for:due,actor_provenance:"authenticated_factory_submission",approval_actor_record_id:"recCCCCCCCCCCCCCC"};
  const row={airtable_record_id:id,output_number:9,content_item_airtable_id:parent,platform:"YouTube",platform_output_type:"YouTube Short",render_status:"Rendered",final_file_url:"https://media.example/video.mp4",publish_method:"Automated",do_not_publish:false,auto_publish_enabled:true,review_status:"Approved",output_status:"Approved for Publishing",publish_status:"Ready to Schedule",scheduled_post_date:due,studio_scheduled_at:due,youtube_scheduled_publish_at:due,updated_at:"2026-11-28T15:00:00Z",asset_set_revision:4};
  const record={id,fields:{Platform:row.platform,Platform_Output_Type:row.platform_output_type,Content_Profile:[profile],Output_Status:row.output_status,Review_Status:row.review_status,Publish_Status:row.publish_status,Render_Status:row.render_status,Publish_Method:row.publish_method,Auto_Publish_Enabled:true,Do_Not_Publish:false,Scheduled_Post_Date:due,Studio_Scheduled_At:due,Final_File_URL:row.final_file_url,Output_Caption:"approved caption",SM_Factory_Supabase_Approval_Receipt:approval}};
  return {row,record,profileId:profile};
}
const lane=()=>({ok:true,lane:{content_profile_id:profile,platform:"youtube"},recent_reservations:[{platform_output_record_id:id,output_type:"YouTube Short",content_item_id:parent,scheduled_iso:due,reservation_id:"r1",fencing_generation:3,committed_timestamp:"2026-11-28T14:01:00Z"}]});
test("fresh exact approved video and committed reservation only",()=>{
  assert.equal(freshVideoEntryGate(fixture(),at).ok,true);
  assert.equal(freshVideoReservationMatches(fixture(),lane()),true);
  for(const platform of ["instagram","YouTube",""]){const wrong=lane();wrong.lane.platform=platform;assert.equal(freshVideoReservationMatches(fixture(),wrong),false);} 
  // #4038: virgin Past Due remains publishable past the 5-minute due window.
  const virgin=freshVideoEntryGate(fixture(),at+300000);
  assert.equal(virgin.ok,true);assert.equal(virgin.virginPastDue,true);
  const armed=fixture();
  armed.row.platform="Instagram";
  armed.row.platform_output_type="Instagram Story";
  armed.record.fields.Platform="Instagram";
  armed.record.fields.Platform_Output_Type="Instagram Story";
  armed.record.fields.Studio_Publish_Dispatch_Note="past-due-arm: IG Story RTP + CDN → AP1-IGS create";
  armed.record.fields.Studio_Publish_Dispatch_Count=1;
  armed.record.fields.Studio_Publish_Dispatch_At="2026-10-22T00:11:48.580Z";
  const armedGate=freshVideoEntryGate(armed,at+600000);
  assert.equal(armedGate.ok,true);
  assert.equal(armedGate.virginPastDue,true);
  const story=structuredClone(armed);
  story.row.platform="Facebook";
  story.row.platform_output_type="Facebook Story";
  story.record.fields.Platform="Facebook";
  story.record.fields.Platform_Output_Type="Facebook Story";
  story.record.fields.Publish_Asset_URL="https://media.chicagoshining.com/studio/previews/recAAAAAAAAAAAAAA/current.mp4";
  story.record.fields.Final_File_URL=story.record.fields.Publish_Asset_URL;
  story.row.final_file_url=story.record.fields.Publish_Asset_URL;
  story.record.fields.Studio_Publish_Dispatch_Note="past-due-arm: FB Story RTP + CDN → Ready for Assets for FB-STORY-GRAPH";
  assert.equal(freshVideoEntryGate(story,at+600000).ok,false);
  const unsent=structuredClone(story);
  unsent.record.fields.Studio_Publish_Dispatch_Count=0;
  unsent.row.publish_asset_url=unsent.record.fields.Publish_Asset_URL;
  const unsentGate=freshVideoEntryGate(unsent,at+600000);
  assert.equal(unsentGate.ok,true);
  assert.equal(unsentGate.virginPastDue,true);
  const attempted=structuredClone(armed);
  attempted.record.fields.Publish_Attempt_Count=15;
  assert.equal(freshVideoEntryGate(attempted,at+600000).ok,false);
  assert.equal(freshVideoEntryGate(fixture(),at+72*60*60*1000+1).ok,false);
  assert.equal(freshVideoEntryGate(fixture(),at-300000).ok,false);
  for(const modify of [
    e=>e.row.do_not_publish=true,e=>e.row.published_at=due,e=>e.row.studio_scheduled_at="2026-11-29T08:32:00Z",
    e=>e.record.fields.Platform_Post_ID="123456789",e=>e.record.fields.Studio_Render_Review_Hold_ID="hold",
    e=>e.record.fields.Studio_Publish_Dispatch_Count=1,e=>e.record.fields.SM_Factory_Supabase_Approval_Receipt.actor_provenance="legacy_batch_actor_not_captured",
    e=>e.record.fields.SM_Factory_Supabase_Approval_Receipt.scheduled_for="2026-11-28T03:01:00Z",
    e=>e.record.fields.Platform_Output_Type="Instagram Carousel",e=>e.row.render_status="Blocked"
  ]){const entry=fixture();modify(entry);assert.equal(freshVideoEntryGate(entry,at).ok,false);}
  const broken=lane();broken.recent_reservations[0].fencing_generation=0;
  assert.equal(freshVideoReservationMatches(fixture(),broken),false);
});
function harness(){
  const storage=new Map();let calls=0;
  const bucket={get:async k=>storage.has(k)?{text:async()=>storage.get(k)}:null,
    put:async(k,v)=>{if(storage.has(k))return null;storage.set(k,v);return {key:k};},
    delete:async k=>{storage.delete(k);}};
  const env={STUDIO_MEDIA:bucket};
  const deps={now:()=>at,rest:async()=>[{airtable_record_id:id}],read:async()=>fixture(),reservation:async()=>lane(),lock:async(_id,fn)=>fn(),target:()=>"YT0",backend:()=>true,dispatch:async()=>{calls++;return {ok:true}},stamp:async()=>{},sourceOk:()=>true};
  return {env,deps,storage,calls:()=>calls};
}
test("one durable provider call across video and gallery ticks; never replay",async()=>{
  const h=harness();
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"dispatch_returned");
  assert.equal(h.calls(),1);
  assert.ok(h.storage.has(FRESH_VIDEO_FENCE_PREFIX+id+".json"));
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"budget_used");
  h.storage.delete(FRESH_VIDEO_TICK_PREFIX+Math.floor(at/300000)+".json");
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"no_eligible_fresh_video");
  assert.equal(h.calls(),1);
});
test("ambiguous remote call preserves fence, no retry; gallery and backend gates hold",async()=>{
  const h=harness();h.deps.dispatch=async()=>{throw Error("ambiguous")};
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"dispatch_unconfirmed_no_replay");
  assert.ok(h.storage.has(FRESH_VIDEO_FENCE_PREFIX+id+".json"));
  const k=harness();k.deps.backend=()=>false;
  assert.equal((await runStagedFreshVideoPublish(k.env,k.deps)).status,"no_eligible_fresh_video");
  assert.equal(k.calls(),0);
  const g=harness();g.storage.set(FRESH_VIDEO_TICK_PREFIX+Math.floor(at/300000)+".json","{}");
  assert.equal((await runStagedFreshVideoPublish(g.env,g.deps)).status,"budget_used");
  assert.equal(g.calls(),0);
});
test("#4038 1145 virgin Past Due clears stale initial fence and dispatches",async()=>{
  // LA 5378: Pilot_Recovery archived Publish_Error_*, attempt=0, but a stale
  // fence from the ambiguous Meta attempt forever-skipped prior_fenced.
  const late=at+600000;
  const h=harness();
  h.deps.now=()=>late;
  h.storage.set(FRESH_VIDEO_FENCE_PREFIX+id+".json",JSON.stringify({id,stale:true}));
  assert.equal(freshVideoEntryGate(fixture(),late).virginPastDue,true);
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"dispatch_returned");
  assert.equal(h.calls(),1);
  assert.ok(h.storage.has(FRESH_VIDEO_FENCE_PREFIX+id+".json"));
});
test("#4038 1145 same-window virgin fence stays durable without soft_scratch",async()=>{
  const h=harness();
  h.storage.set(FRESH_VIDEO_FENCE_PREFIX+id+".json",JSON.stringify({id,stale:true}));
  assert.equal(freshVideoEntryGate(fixture(),at).virginPastDue,true);
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"no_eligible_fresh_video");
  assert.equal(h.calls(),0);
});
test("#4038 1147 scrub stale RESCUE_SKIP container_in_progress without remotes",async()=>{
  // Chicago/NYC 2485: local RESCUE_SKIP left attempt=2 with no Meta container id.
  const late=at+600000;
  const h=harness();
  h.deps.now=()=>late;
  let cleared=false;
  h.deps.read=async()=>{
    const e=fixture();
    if(!cleared){
      e.record.fields.Publish_Error_Stage="RESCUE_SKIP";
      e.record.fields.Publish_Error_Message="skipped: container_in_progress";
      e.record.fields.Publish_Attempt_Count=2;
      e.row.error_messages={Publish_Error_Stage:"RESCUE_SKIP",Publish_Error_Message:"skipped: container_in_progress",Publish_Attempt_Count:2};
    }
    return e;
  };
  h.deps.rest=async(path,opts)=>{
    if(opts?.method==="PATCH"){cleared=true;return null;}
    return [{airtable_record_id:id}];
  };
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"dispatch_returned");
  assert.equal(h.calls(),1);
  assert.equal(cleared,true);
});

test("legacy canonical approval receipt remains valid without invented actor; corrupt receipts stay blocked",()=>{
  const e=fixture(),a=e.record.fields.SM_Factory_Supabase_Approval_Receipt;
  delete a.actor_provenance;delete a.approval_actor_record_id;
  a.approved_at="2026-11-22T21:00:00Z";
  assert.equal(freshVideoEntryGate(e,at).ok,true);
  a.approved_at="2026-11-24T01:00:00Z";
  assert.equal(freshVideoEntryGate(e,at).ok,false);
  a.approved_at="2026-11-22T21:00:00Z";a.output_number=8;
  assert.equal(freshVideoEntryGate(e,at).ok,false);
  delete e.record.fields.SM_Factory_Supabase_Approval_Receipt;
  assert.equal(freshVideoEntryGate(e,at).ok,true);
  assert.equal(freshVideoReservationMatches(e,{ok:true,lane:lane().lane,recent_reservations:[]}),false);
  e.row.publish_hold_released_at=due;
  assert.equal(freshVideoEntryGate(e,at).ok,false);
});
test("Instagram Story uses only the normal native AP1-IGS route",()=>{
  const e=fixture(); e.row.platform="Instagram";e.row.platform_output_type="Instagram Story";
  e.record.fields.Platform="Instagram";e.record.fields.Platform_Output_Type="Instagram Story";
  assert.equal(freshVideoEntryGate(e,at).target,"AP1-IGS");
  e.record.fields.IG_Story_Container_ID="123456789";
  assert.equal(freshVideoEntryGate(e,at).ok,false);
});
test("four distinct canonical profile/platform lanes use a shared immutable primary and three supplemental slots",async()=>{
  const h=harness(),ids=[id,"recEEEEEEEEEEEEEE","recFFFFFFFFFFFFFF","recGGGGGGGGGGGGGG"];
  const entries=ids.map((rid,i)=>{
    const e=fixture(); e.row.airtable_record_id=rid;e.record.id=rid;
    e.profileId=i?("rec"+String(i).repeat(14)):profile;
    e.record.fields.Content_Profile=[e.profileId];
    Object.assign(e.record.fields.SM_Factory_Supabase_Approval_Receipt,{output_record_id:rid,profile_record_id:e.profileId});
    return e;
  });
  h.deps.rest=async()=>ids.map(airtable_record_id=>({airtable_record_id}));
  h.deps.read=async rid=>entries.find(e=>e.row.airtable_record_id===rid);
  h.deps.reservation=async e=>{const l=lane();l.lane.content_profile_id=e.profileId;l.recent_reservations[0].platform_output_record_id=e.row.airtable_record_id;return l;};
  assert.equal(freshVideoTickBudget(h.env),4);
  for(let i=0;i<3;i++)assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"dispatch_returned");
  h.env.STUDIO_3159_VIDEO_FOURTH_SLOT_DISABLED="true";
  assert.equal(freshVideoTickBudget(h.env),3);
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"budget_used");
  assert.equal(h.calls(),3);
  delete h.env.STUDIO_3159_VIDEO_FOURTH_SLOT_DISABLED;
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"dispatch_returned");
  assert.equal(h.calls(),4);
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"budget_used");
  for(let i=0;i<4;i++)assert.ok(h.storage.has(freshVideoTickKey(Math.floor(at/300000),i)));
  assert.throws(()=>freshVideoTickKey(Math.floor(at/300000),4));
});

test("older exact Factory receipt may use canonical slot only when no conflicting ledger state",()=>{
  const e=fixture(),a=e.record.fields.SM_Factory_Supabase_Approval_Receipt;
  delete a.actor_provenance;delete a.approval_actor_record_id;
  a.approved_at="2026-11-22T21:00:00Z";a.request_id="e66968fb-e382-4255-a1b5-8d7638bdf362";
  const l=lane();l.recent_reservations=[];
  assert.equal(freshVideoReservationMatches(e,l),true);
  for(const conflict of [{quarantine:{reason:"unknown"}},{lock:{owner_operation_id:"active"}},{active_reservation:{committed:false}},
    {recent_reservations:[{platform_output_record_id:"recEEEEEEEEEEEEEE",scheduled_iso:due}]},
    {recent_reservations:[{platform_output_record_id:id,scheduled_iso:due}]}])
    assert.equal(freshVideoReservationMatches(e,{...l,...conflict}),false);
  a.actor_provenance="authenticated_factory_submission";a.approval_actor_record_id="recCCCCCCCCCCCCCC";
  assert.equal(freshVideoReservationMatches(e,l),false);
});
test("explicit original held-until note survives absent legacy mirror; missing note and native evidence never pass",()=>{
  const e=fixture(),f=e.record.fields;
  delete f.SM_Factory_Supabase_Approval_Receipt;
  e.row.platform="Instagram";e.row.platform_output_type="Instagram Story";e.row.studio_scheduled_at=null;
  f.Platform="Instagram";f.Platform_Output_Type="Instagram Story";delete f.Studio_Scheduled_At;
  f.Studio_Publish_Dispatch_Count=1;f.Studio_Publish_Dispatch_At="2026-11-17T03:33:40.676Z";f.Studio_Publish_Dispatch_Note="held until 2026-11-29T08:31:00.000Z";
  const l=lane();l.lane.platform="instagram";l.recent_reservations=[];
  assert.equal(freshVideoEntryGate(e,at).ok,true);
  assert.equal(originalLegacyScheduleAuthority(e,l),true);
  assert.equal(freshVideoEntryGate(e,at+300000).ok,false);
  for(const [k,v] of [["Studio_Publish_Dispatch_Note",""],["Studio_Publish_Dispatch_Note","held until 2026-11-29T08:32:00.000Z"],["Publish_Attempt_Count",1],["IG_Story_Container_ID","123456789"],["Last_Publish_Attempt_At",due],["Studio_Scheduled_At","2026-11-29T08:32:00Z"]]){
    const x=structuredClone(e);x.record.fields[k]=v;assert.equal(freshVideoEntryGate(x,at).ok,false,k);
  }
});
test("Instagram Feed Post admits a Native Photo Route CDN still after the five-minute window",()=>{
  const e=fixture(),f=e.record.fields;
  e.row.platform="Instagram";e.row.platform_output_type="Instagram Feed Post";e.row.render_status="Native Photo Route";
  e.row.final_file_url=null;e.row.publish_asset_url="https://media.chicagoshining.com/studio/previews/lettered/recAAAAAAAAAAAAAA/0.jpg";
  e.row.studio_preview_url=e.row.publish_asset_url;
  f.Platform="Instagram";f.Platform_Output_Type="Instagram Feed Post";f.Render_Status="Native Photo Route";
  delete f.Final_File_URL;f.Publish_Asset_URL=e.row.publish_asset_url;f.Studio_Preview_URL=e.row.studio_preview_url;
  const gate=freshVideoEntryGate(e,at+600000);
  assert.equal(gate.ok,true);
  assert.equal(gate.target,"IG-FEED-GRAPH");
  assert.equal(gate.virginPastDue,true);
  const missing=structuredClone(e);
  missing.row.publish_asset_url="";missing.row.studio_preview_url="";
  missing.record.fields.Publish_Asset_URL="";missing.record.fields.Studio_Preview_URL="";
  assert.equal(freshVideoEntryGate(missing,at).ok,false);
});

test("Facebook Story requires matching owned public preview and verified destination before a fence",async()=>{
  const e=fixture(),f=e.record.fields;
  e.row.platform="Facebook";e.row.platform_output_type="Facebook Story";f.Platform="Facebook";f.Platform_Output_Type="Facebook Story";
  e.row.studio_preview_url=f.Studio_Preview_URL="https://media.chicagoshining.com/studio/previews/story.mp4";
  assert.equal(freshVideoEntryGate(e,at).target,"FB-STORY-GRAPH");
  const h=harness();h.deps.read=async()=>e;h.deps.target=()=>"FB-STORY-GRAPH";
  h.deps.reservation=async()=>{const l=lane();l.lane.platform="facebook";l.recent_reservations[0].output_type="Facebook Story";return l;};
  h.deps.owner=async()=>false;
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"no_eligible_fresh_video");
  assert.equal(h.calls(),0);assert.equal(h.storage.has(FRESH_VIDEO_FENCE_PREFIX+id+".json"),false);
  h.deps.owner=async()=>true;
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"dispatch_returned");
});

test("missed pre-cutover slot cannot claim an initial provider fence after operational resume",async()=>{
 const h=harness(),e=fixture(),old="2026-11-29T05:57:00Z";
 e.row.scheduled_post_date=e.row.studio_scheduled_at=e.row.youtube_scheduled_publish_at=old;
 e.record.fields.Scheduled_Post_Date=e.record.fields.Studio_Scheduled_At=old;
 e.record.fields.SM_Factory_Supabase_Approval_Receipt.scheduled_for=old;
 h.deps.now=()=>Date.parse("2026-11-29T05:59:00Z");h.deps.read=async()=>e;
 assert.equal(freshVideoEntryGate(e,h.deps.now()).ok,true);
 assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"no_eligible_fresh_video");
 assert.equal(h.calls(),0);assert.equal(h.storage.size,0);
});

test("#3096 exact audited historical rebook enters only on the new committed slot",()=>{
  const e=fixture(),f=e.record.fields;
  delete f.SM_Factory_Supabase_Approval_Receipt;
  const dispatch="2026-11-17T09:00:00Z",original="2026-11-26T20:00:00Z",planned="2026-11-28T17:00:00Z";
  Object.assign(f,{Studio_Publish_Dispatch_Count:1,Studio_Publish_Dispatch_At:dispatch,
    Studio_Early_Hold_Recovery_Proof:"issue-2340-scheduled-hold-v1",
    Studio_Early_Hold_Original_Dispatch_At:dispatch,Studio_Early_Hold_Original_Scheduled_At:original,
    Studio_Overdue_MAE_Recovery_Receipt:{version:"issue-3096-mae-v1",state:"committed",output_record_id:id,
      platform:f.Platform,output_type:f.Platform_Output_Type,original_dispatch_at:dispatch,original_scheduled_at:original,
      planned_at:planned,scheduled_for:due,time_zone:"America/New_York"}});
  assert.equal(freshVideoEntryGate(e,at).auditedRebook,true);
  assert.equal(freshVideoReservationMatches(e,lane()),true);
  assert.equal(freshVideoReservationMatches(e,{...lane(),recent_reservations:[]}),false);
  for(const mutate of [x=>x.Studio_Overdue_MAE_Recovery_Receipt.state="pending_commit",
    x=>x.Studio_Overdue_MAE_Recovery_Receipt.output_record_id="rec00000000000000",
    x=>x.Studio_Overdue_MAE_Recovery_Receipt.scheduled_for="2026-11-29T08:32:00Z",
    x=>x.Studio_Early_Hold_Recovery_Proof="",x=>x.Publish_Attempt_Count=1,
    x=>x.Studio_Publish_Dispatch_Count=2,x=>x.Publish_Hold_Set_At=original]){
    const copy=structuredClone(e);mutate(copy.record.fields);assert.equal(freshVideoEntryGate(copy,at).ok,false);
  }
  assert.equal(freshVideoEntryGate(e,at+300000).ok,false);
});

test("#3466 fenced ordinary TikTok video retains approval, exact reservation and no replay",async()=>{
  const e=fixture(),f=e.record.fields;
  e.row.platform=f.Platform="TikTok";e.row.platform_output_type=f.Platform_Output_Type="TikTok Video";
  const l=lane();l.lane.platform="tiktok";l.recent_reservations[0].output_type="TikTok Video";
  assert.equal(freshVideoEntryGate(e,at).target,"TTD0");
  assert.equal(freshVideoReservationMatches(e,l),true);
  const h=harness();h.deps.read=async()=>e;h.deps.target=()=>"TTD0";h.deps.reservation=async()=>l;
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"dispatch_returned");
  assert.equal(h.calls(),1);
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"budget_used");
  for(const mutate of [x=>x.record.fields.TikTok_Draft_Publish_ID="existing",
    x=>x.record.fields.Publish_Attempt_Count=1,x=>x.row.publish_hold_reason="media hold",
    x=>x.row.do_not_publish=true,x=>x.row.studio_scheduled_at=null]){
    const blocked=structuredClone(e);mutate(blocked);
    assert.equal(freshVideoEntryGate(blocked,at).ok,false);
  }
  assert.equal(freshVideoEntryGate(e,at+300000).ok,false);
});
test("#3466 ordinary video arm is status-only CAS after both fences and cannot fall back after a skipped prepare",async()=>{
  const {readFile}=await import("node:fs/promises");
  const source=await readFile(new URL("./worker-functions-03.mjs",import.meta.url),"utf8");
  const section=source.split('export async function studioDispatchOutageFreshVideo(')[1].split("/*__STUDIO_WORKER_END:studioDispatchOutageFreshVideo__*/")[0];
  const branch=section.split('if(gate.target==="TTD0"&&!gate.photoCount){')[1].split("// A historical prepared YT1")[0];
  assert.ok(section.indexOf("const tick=await env.STUDIO_MEDIA.get")<section.indexOf('if(gate.target==="TTD0"&&!gate.photoCount)'));
  for(const marker of ["freshVideoReservationMatches","freshVideoEntryGate(current","updated_at=eq.","review_status=eq.Approved",
    "test_run_id=is.null","published_at=is.null","publish_hold_reason=is.null","studio_scheduled_at=",
    "tiktok_draft_status=","fresh_tiktok_video_arm_unconfirmed","freshVideoEntryGate(armed","omitArm(row)","OUTAGE_FRESH_VIDEO_PERMIT"])
    assert.ok(branch.includes(marker),marker);
  assert.match(branch,/body:\{tiktok_draft_status:"Ready for Assets",publish_status:"Ready to Publish",updated_at:new Date\(\).toISOString\(\)\}/);
  assert.match(source,/if \(prepared\.ok && prepared\.skipped && outagePermit!==OUTAGE_FRESH_VIDEO_PERMIT\)/);
});

test("#3466 ordinary TikTok video uses the normal fifteen-minute lead without historical exceptions",async()=>{
  const e=fixture(),f=e.record.fields;
  e.row.platform=f.Platform="TikTok";e.row.platform_output_type=f.Platform_Output_Type="TikTok Video";
  const start=Date.parse(due)-15*60000;
  assert.equal(freshVideoEntryGate(e,start).ok,true);
  assert.equal(freshVideoEntryGate(e,start-1).ok,false);
  assert.equal(freshVideoEntryGate(e,Date.parse(due)+300000).ok,false);
  assert.equal(freshVideoEntryGate(fixture(),start).ok,false);
  const prior=structuredClone(e);prior.record.fields.TikTok_Draft_Publish_ID="saved-provider-id";
  assert.equal(freshVideoEntryGate(prior,start).ok,false);
  const l=lane();l.lane.platform="tiktok";l.recent_reservations[0].output_type="TikTok Video";
  const h=harness();h.deps.now=()=>start;h.deps.read=async()=>e;h.deps.reservation=async()=>l;h.deps.target=()=>"TTD0";
  h.deps.rest=async query=>{
    assert.ok(query.includes("and(platform_output_type.eq.TikTok%20Video,scheduled_post_date.lte."+encodeURIComponent(new Date(due).toISOString())+")"));
    assert.ok(query.includes("and(platform_output_type.neq.TikTok%20Video,platform_output_type.neq.TikTok%20Slideshow,scheduled_post_date.lte."+encodeURIComponent(new Date(start).toISOString())+")"));
    return [{airtable_record_id:id}];
  };
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"dispatch_returned");
  assert.equal(h.calls(),1);
  await runStagedFreshVideoPublish(h.env,h.deps);assert.equal(h.calls(),1);
});

test("3096 durable due admission is exclusively new authenticated original-schedule non-TikTok first-send",()=>{
 const e=fixture(),a=e.record.fields.SM_Factory_Supabase_Approval_Receipt,d=Date.parse(due);
 a.approved_at="2026-11-29T06:30:00Z";
 for(const offset of [0,300000,1799999,1800000,86400000,7*86400000])assert.equal(freshVideoEntryGate(e,d+offset).ordinaryVideo,true);
 assert.equal(freshVideoEntryGate(e,d-1).ok,false);
 // Drop ordinaryVideo but remain virgin Past Due (no dispatch stamps).
 for(const change of [
   e=>e.record.fields.SM_Factory_Supabase_Approval_Receipt.approved_at="2026-11-28T14:00:00Z",
   e=>e.record.fields.Studio_3096_Historical_Qualification={},
 ]){const x=structuredClone(e);change(x);const g=freshVideoEntryGate(x,d+600000);assert.equal(g.ok,true);assert.equal(g.ordinaryVideo,undefined);assert.equal(g.virginPastDue,true);}
 const missingClock=structuredClone(e);
 missingClock.record.fields.SM_Factory_Supabase_Approval_Receipt.approved_at="2026-11-28T14:00:00Z";
 delete missingClock.record.fields.Studio_Scheduled_At;
 missingClock.row.studio_scheduled_at=null;
 const missing=freshVideoEntryGate(missingClock,d+600000);
 assert.equal(missing.ok,true);
 assert.equal(missing.virginPastDue,true);
 const blocked=[
   e=>e.record.fields.SM_Factory_Supabase_Approval_Receipt.actor_provenance=null,
   e=>e.record.fields.SM_3159_Outage_MAE_Receipt={state:"committed"},
   e=>e.record.fields.Studio_Publish_Dispatch_Count=1,
   e=>e.record.fields.Studio_Publish_Dispatch_Note="overdue-rescue: graph_failed",
   e=>e.record.fields.Publish_Attempt_Count=1,
   e=>e.record.fields.Platform_Post_ID="already-sent",
   e=>e.row.publish_hold_reason="owner hold",
   e=>e.row.publish_hold_reason="Music duration not verified; repair before rendering.",
   e=>e.row.studio_scheduled_at="2026-11-29T08:32:00Z",
 ];
 for(const change of blocked){const x=structuredClone(e);change(x);assert.equal(freshVideoEntryGate(x,d+600000).ok,false);}
});
test("3159 ordinary grace discovery preserves normal due priority, immutable initial fence, rollback and exact lane",async()=>{
 const e=fixture(),late=Date.parse(due)+2*86400000;
 e.record.fields.SM_Factory_Supabase_Approval_Receipt.approved_at="2026-11-29T06:30:00Z";
 const h=harness();h.deps.now=()=>late;h.deps.read=async()=>e;
 const queries=[];
 h.deps.rest=async query=>{queries.push(query);return query.includes("actor_provenance=eq.authenticated_factory_submission")?[{airtable_record_id:id}]:[];};
 assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).ordinary_grace,true);
 assert.equal(queries.length,4);assert.equal(h.calls(),1);
 assert.ok(queries[1].includes("actor_provenance=eq.authenticated_factory_submission"));
 assert.ok(!queries[2].includes("Studio_Publish_Dispatch_"));
 assert.ok(queries[2].includes("scheduled_post_date=lte."));
 assert.ok(!queries[2].includes("studio_scheduled_at=not.is.null"));
 assert.ok(queries[3].includes("Studio_3096_Historical_MAE_Receipt->>state=eq.committed"));
 assert.ok(queries[3].includes("scheduled_post_date=gte."));
 assert.ok(queries[3].includes("studio_scheduled_at=not.is.null"));
 assert.ok(queries[3].endsWith("&limit=20"));
 assert.ok(queries[1].includes("Studio_Publish_Dispatch_Count.eq.0"));
 assert.ok(queries[1].includes("publish_hold_reason=is.null"));
 assert.ok(queries[3].includes("publish_hold_reason=is.null"));
 assert.ok(!queries[1].includes("Music%20duration"));
 assert.ok(!queries[3].includes("Music%20duration"));
 assert.ok(queries[1].includes("Studio_Publish_Dispatch_Note.is.null"));
 assert.ok(!queries[1].includes(encodeURIComponent(new Date(late-1800000).toISOString())));
 assert.ok(h.storage.has(FRESH_VIDEO_FENCE_PREFIX+id+".json"));
 await runStagedFreshVideoPublish(h.env,h.deps);assert.equal(h.calls(),1);
 const k=harness();k.deps.now=()=>late;k.deps.read=async()=>e;k.env.STUDIO_3159_ORDINARY_GRACE_DISABLED="true";
 assert.equal((await runStagedFreshVideoPublish(k.env,k.deps)).status,"no_eligible_fresh_video");
 assert.equal(k.calls(),0);assert.equal(k.storage.size,0);
 const j=harness();j.deps.now=()=>late;j.deps.read=async()=>e;j.deps.reservation=async()=>({...lane(),recent_reservations:[]});
 e.row.id="22222222-2222-4222-8222-222222222222";
 e.row.youtube_scheduled_publish_at=due;
 e.profileUuid="11111111-1111-4111-8111-111111111111";
 e.profileTimeZone="America/Chicago";
 const writes=[];
 j.deps.rest=async(query,options)=>{
  if(options?.method==="PATCH"){writes.push(options.body);return[{...e.row,...options.body}];}
  if(String(query).includes("actor_provenance=eq.authenticated_factory_submission"))return[{airtable_record_id:id}];
  if(String(query).includes("id=eq."))return[{...e.row,...(writes.at(-1)||{})}];
  return [];
 };
 j.deps.atomic=async(_env,_args,callbacks)=>{
  const plan=await callbacks.plan({occupied_reservations:[]});
  const written=await callbacks.write(plan,{});
  await callbacks.verify(written,plan);
  return {atomic_schedule:true};
 };
 // Virgin Past Due books calendar immediate then continues to provider same tick
 // (#4038 1135) — rebook-only forever-tipped Home Past Due without publish.
 const booked=await runStagedFreshVideoPublish(j.env,j.deps);
 assert.equal(booked.status,"dispatch_returned");
 assert.equal(j.calls(),1);assert.equal(writes.length,1);
 assert.ok(Math.abs(Date.parse(writes[0].scheduled_post_date)-late)<180000);
});

test("#3096 lease contention and failed candidate reads do not starve untouched video",async()=>{
 const h=harness(),bad="recEEEEEEEEEEEEEE",busy="recFFFFFFFFFFFFFF";
 h.deps.rest=async()=>[busy,bad,id].map(airtable_record_id=>({airtable_record_id}));
 h.deps.lock=async(rid,fn)=>{if(rid===busy)throw Object.assign(Error("busy"),{code:"OUTPUT_APPROVAL_LOCK_BUSY"});return fn();};
 h.deps.read=async rid=>{if(rid===bad)throw Error("unavailable");return fixture();};
 assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"dispatch_returned");
 assert.equal(h.calls(),1);assert.equal(h.storage.has(FRESH_VIDEO_FENCE_PREFIX+bad+".json"),false);
});
test("arm note with no provider id still dispatches",async()=>{
  const h=harness();
  h.deps.read=async()=>{
    const e=fixture();
    e.record.fields.Studio_Publish_Dispatch_Note="past-due-arm: IG Story RTP + CDN → AP1-IGS create";
    e.record.fields.Studio_Publish_Dispatch_Count=1;
    e.record.fields.Studio_Publish_Dispatch_At="2026-10-22T00:11:48.580Z";
    return e;
  };
  assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"dispatch_returned");
  assert.equal(h.calls(),1);
});
test("#3096 never enter fresh video dispatch with any recorded dispatch note or counter",async()=>{
 for(const fields of [{Studio_Publish_Dispatch_Count:1},{Studio_Publish_Dispatch_Note:"held until "+due},{Studio_Publish_Dispatch_At:due}]){
  const h=harness();h.deps.read=async()=>{const e=fixture();Object.assign(e.record.fields,fields);return e;};
  const result=await runStagedFreshVideoPublish(h.env,h.deps);assert.equal(result.status,"no_eligible_fresh_video");assert.equal(result.deferrals[0].reason,"prior_attempt_or_dispatch_note");assert.equal(h.calls(),0);assert.equal(h.storage.size,0);
 }
});

test("#4038 calendar MAE receipt aligns stale Factory scheduled_for for gate",()=>{
  const e=fixture();
  const newDue="2026-11-29T08:40:00Z";
  const now=Date.parse(newDue)+120000;
  e.row.scheduled_post_date=newDue;e.row.studio_scheduled_at=newDue;e.row.youtube_scheduled_publish_at=newDue;
  e.record.fields.Scheduled_Post_Date=newDue;e.record.fields.Studio_Scheduled_At=newDue;
  // Factory still points at the pre-MAE due → gate must fail without calendar rebook.
  assert.equal(freshVideoEntryGate(e,now).ok,false);
  e.record.fields[CALENDAR_PAST_DUE_RECEIPT]={
    state:"committed",scheduled_for:newDue,output_record_id:id,
  };
  const g=freshVideoEntryGate(e,now);
  assert.equal(g.ok,true);
  assert.equal(g.virginPastDue,true);
});

test("#4038 YouTube Longform is a fresh-video route and virgin Past Due admits it",()=>{
  const e=fixture();
  e.row.platform_output_type="YouTube Longform";
  e.record.fields.Platform_Output_Type="YouTube Longform";
  const g=freshVideoEntryGate(e,at+600000);
  assert.equal(g.ok,true);
  assert.equal(g.target,"YT0");
  assert.equal(g.virginPastDue,true);
});

test("#4038 assess-eligible soft leftovers must dispatch, not rebook forever",async()=>{
  // YT0 prep JSON is admitted by assessFresh after 1133. Soft-heal must not keep
  // returning reservation_committed instead of provider dispatch (2885 class).
  const late=Date.parse(due)+2*3600000;
  const e=fixture();
  e.row.id="22222222-2222-4222-8222-222222222222";
  e.profileUuid="11111111-1111-4111-8111-111111111111";
  e.profileTimeZone="America/Los_Angeles";
  e.record.fields.SM_Factory_Supabase_Approval_Receipt=null;
  e.record.fields.YouTube_Upload_Status="Ready";
  e.record.fields.YouTube_Scheduled_Publish_At=due;
  e.record.fields.YouTube_Response_JSON=JSON.stringify({
    prepared_by:"YT0", prepared_at:"2026-10-13T14:02:52Z",
    source_url:"https://drive.google.com/file/d/x/view",
  });
  e.row.error_messages={YouTube_Response_JSON:e.record.fields.YouTube_Response_JSON};
  const h=harness();
  h.deps.now=()=>late;
  h.deps.read=async()=>e;
  h.deps.rest=async()=>[{airtable_record_id:id}];
  h.deps.reservation=async()=>({...lane(),recent_reservations:[{...lane().recent_reservations[0],scheduled_iso:due}]});
  const result=await runStagedFreshVideoPublish(h.env,h.deps);
  assert.equal(result.status,"dispatch_returned");
  assert.equal(h.calls(),1);
});

test("#4038 healthy Past Due with soft scratch fix-then-publishes via calendar immediate",async()=>{
  const late=Date.parse(due)+2*3600000;
  const e=fixture();
  e.row.id="22222222-2222-4222-8222-222222222222";
  e.profileUuid="11111111-1111-4111-8111-111111111111";
  e.profileTimeZone="America/Los_Angeles";
  e.record.fields.SM_Factory_Supabase_Approval_Receipt=null;
  e.record.fields.Publish_Attempt_Count=2;
  e.record.fields.IG_Story_Attempt_Count=1;
  e.row.error_messages={Publish_Attempt_Count:2,IG_Story_Attempt_Count:1};
  const writes=[];
  const h=harness();
  h.deps.now=()=>late;
  h.deps.read=async()=>({...e,row:{...e.row,...(writes.at(-1)||{})},record:{...e.record,fields:{...e.record.fields}}});
  h.deps.reservation=async()=>({...lane(),recent_reservations:[{...lane().recent_reservations[0],scheduled_iso:due}]});
  h.deps.rest=async(query,options)=>{
    if(options?.method==="PATCH"){writes.push(options.body);return[{...e.row,...options.body,id:e.row.id}];}
    if(String(query).includes("id=eq."))return[{...e.row,...(writes.at(-1)||{}),id:e.row.id}];
    return [{airtable_record_id:id}];
  };
  h.deps.atomic=async(_env,_args,callbacks)=>{
    const plan=await callbacks.plan({occupied_reservations:[]});
    const written=await callbacks.write(plan,{});
    await callbacks.verify(written,plan);
    return {atomic_schedule:true};
  };
  const booked=await runStagedFreshVideoPublish(h.env,h.deps);
  assert.equal(booked.status,"reservation_committed");
  assert.equal(booked.fix_then_publish,true);
  assert.equal(booked.kind,"calendar_past_due_allowlist");
  assert.equal(h.calls(),0);
  assert.ok(writes.length>=1);
  assert.equal(writes[0].error_messages.Publish_Attempt_Count,0);
  assert.equal(writes[0].error_messages.IG_Story_Attempt_Count,0);
});

test("#4038 already_committed MAE no-op must not burn the fresh-video tick",async()=>{
  // Tip A: soft-scratch Past Due → calendar MAE returns already_committed (writes=0).
  // Tip B: virgin Past Due that can dispatch. Pre-fix, A's no-op ended the whole tick.
  const late=Date.parse(due)+600000;
  const idB="recEEEEEEEEEEEEEE";
  const tipA=fixture();
  tipA.row.output_number=1;
  tipA.record.fields.SM_Factory_Supabase_Approval_Receipt=null;
  tipA.record.fields.Publish_Attempt_Count=1;
  tipA.row.error_messages={Publish_Attempt_Count:1};
  const tipB=fixture();
  tipB.row={...tipB.row,airtable_record_id:idB,output_number:2};
  tipB.record={...tipB.record,id:idB,fields:{...tipB.record.fields,SM_Factory_Supabase_Approval_Receipt:null}};
  const h=harness();
  h.deps.now=()=>late;
  h.deps.rest=async()=>[{airtable_record_id:id},{airtable_record_id:idB}];
  h.deps.read=async rid=>rid===idB?tipB:tipA;
  h.deps.atomic=async()=>({already_committed:true,reservation:{scheduled_iso:new Date(late-90000).toISOString()}});
  h.deps.reservation=async entry=>{
    const l=lane();
    l.lane.content_profile_id=entry.profileId;
    l.lane.platform=String(entry.row.platform).toLowerCase();
    l.recent_reservations[0]={...l.recent_reservations[0],platform_output_record_id:entry.row.airtable_record_id,
      output_type:entry.row.platform_output_type,scheduled_iso:due};
    return l;
  };
  const result=await runStagedFreshVideoPublish(h.env,h.deps);
  assert.equal(result.status,"dispatch_returned");
  assert.equal(result.output,2);
  assert.equal(h.calls(),1);
});

test("#4038 schedule commit continues so a later tip can still dispatch same tick",async()=>{
  // Tip A: soft-scratch → calendar MAE writes=1 (reservation_committed).
  // Tip B: virgin ready to dispatch. Pre-1132, A's commit returned and burned the tick.
  const late=Date.parse(due)+600000;
  const idB="recFFFFFFFFFFFFFF";
  const tipA=fixture();
  tipA.row.output_number=1;
  tipA.row.id="33333333-3333-4333-8333-333333333333";
  tipA.profileUuid="11111111-1111-4111-8111-111111111111";
  tipA.record.fields.SM_Factory_Supabase_Approval_Receipt=null;
  tipA.record.fields.Publish_Attempt_Count=1;
  tipA.row.error_messages={Publish_Attempt_Count:1};
  const tipB=fixture();
  tipB.row={...tipB.row,airtable_record_id:idB,output_number:2};
  tipB.record={...tipB.record,id:idB,fields:{...tipB.record.fields,SM_Factory_Supabase_Approval_Receipt:null}};
  const h=harness();
  h.deps.now=()=>late;
  h.deps.rest=async()=>[{airtable_record_id:id},{airtable_record_id:idB}];
  h.deps.read=async rid=>rid===idB?tipB:tipA;
  let writes=0;
  h.deps.atomic=async(_env,_lane,callbacks)=>{
    const plan=await callbacks.plan({occupied_reservations:[]});
    await callbacks.write(plan,{});
    writes+=1;
    await callbacks.verify({
      scheduled_post_date:plan.selectedIso,studio_scheduled_at:plan.selectedIso,
      publish_status:"Ready to Schedule",error_messages:{
        Studio_Calendar_Past_Due_MAE_Receipt_v1:{state:"committed",scheduled_for:plan.selectedIso,output_record_id:id},
        Publish_Attempt_Count:0,Studio_Publish_Dispatch_Count:0,Studio_Publish_Dispatch_Note:"",
      },
    },plan);
    return {atomic_schedule:true};
  };
  h.deps.reservation=async entry=>{
    const l=lane();
    l.lane.content_profile_id=entry.profileId;
    l.lane.platform=String(entry.row.platform).toLowerCase();
    l.recent_reservations[0]={...l.recent_reservations[0],platform_output_record_id:entry.row.airtable_record_id,
      output_type:entry.row.platform_output_type,scheduled_iso:due};
    return l;
  };
  const result=await runStagedFreshVideoPublish(h.env,h.deps);
  assert.equal(result.status,"dispatch_returned");
  assert.equal(result.output,2);
  assert.equal(h.calls(),1);
});

test("#4038 virgin schedule-move continues to dispatch same tick",async()=>{
  // Reservation mismatch + calendar MAE writes=1 used to return reservation_committed
  // and never fence/dispatch (LA/Chicago originals stuck attempt=0 after 1134).
  const late=Date.parse(due)+2*3600000;
  const e=fixture();
  e.row.id="11111111-1111-1111-1111-111111111111";
  e.profileUuid="22222222-2222-2222-2222-222222222222";
  e.record.fields.SM_Factory_Supabase_Approval_Receipt=null;
  const h=harness();
  h.deps.now=()=>late;
  h.deps.read=async()=>e;
  h.deps.rest=async(query,options)=>{
    if(options?.method==="PATCH"){
      const iso=options.body.scheduled_post_date;
      e.row.scheduled_post_date=iso;e.row.studio_scheduled_at=iso;e.row.youtube_scheduled_publish_at=iso;
      e.record.fields.Scheduled_Post_Date=iso;e.record.fields.Studio_Scheduled_At=iso;
      e.record.fields.YouTube_Scheduled_Publish_At=iso;
      e.row.error_messages={...(e.row.error_messages||{}),...(options.body.error_messages||{})};
      e.record.fields={...e.record.fields,...(options.body.error_messages||{})};
      return [{...e.row}];
    }
    if(String(query).includes("id=eq."))return [{...e.row}];
    return [{airtable_record_id:id}];
  };
  h.deps.atomic=async(_env,_lane,callbacks)=>{
    const plan=await callbacks.plan({occupied_reservations:[]});
    const written=await callbacks.write(plan,{});
    await callbacks.verify(written,plan);
    return {atomic_schedule:true};
  };
  // Lane has a different output type → reservation mismatch → schedule-miss path.
  h.deps.reservation=async()=>({...lane(),recent_reservations:[{...lane().recent_reservations[0],
    platform_output_record_id:"recZZZZZZZZZZZZZZ",output_type:"Instagram Reel",scheduled_iso:due}]});
  const result=await runStagedFreshVideoPublish(h.env,h.deps);
  assert.equal(result.status,"dispatch_returned");
  assert.equal(h.calls(),1);
});

test("#4038 virgin already_committed continues to dispatch instead of forever-skip",async()=>{
  // Due already immediate + MAE already_committed + reservation type mismatch used to
  // return virgin_past_due_already_immediate forever (attempt=0 on live tips).
  const late=Date.parse(due)+600000;
  const immediate=new Date(late-90000).toISOString();
  const e=fixture();
  e.row.id="11111111-1111-1111-1111-111111111111";
  e.profileUuid="22222222-2222-2222-2222-222222222222";
  e.row.scheduled_post_date=immediate;
  e.row.studio_scheduled_at=immediate;
  e.row.youtube_scheduled_publish_at=immediate;
  e.record.fields.Scheduled_Post_Date=immediate;
  e.record.fields.Studio_Scheduled_At=immediate;
  e.record.fields.SM_Factory_Supabase_Approval_Receipt=null;
  const h=harness();
  h.deps.now=()=>late;
  h.deps.rest=async()=>[{airtable_record_id:id}];
  h.deps.read=async()=>e;
  h.deps.atomic=async()=>({already_committed:true,reservation:{scheduled_iso:immediate}});
  h.deps.reservation=async()=>{
    const l=lane();
    // Mismatch: wrong output_type so matches() fails and MAE path runs.
    l.recent_reservations[0]={...l.recent_reservations[0],platform_output_record_id:id,
      output_type:"Instagram Reel",scheduled_iso:immediate,content_item_id:parent};
    return l;
  };
  const result=await runStagedFreshVideoPublish(h.env,h.deps);
  assert.equal(result.status,"dispatch_returned");
  assert.equal(result.output,9);
  assert.equal(h.calls(),1);
});

test("#4038 due-aligned reservation wins among multiple ledger rows",()=>{
  // Chicago MAE @01:23 + later arm @03:27 left two recent_reservations; length!==1
  // used to fail matches and force schedule-miss forever.
  const e=fixture();
  const l=lane();
  l.recent_reservations=[
    {...l.recent_reservations[0],scheduled_iso:"2026-11-29T01:23:00.000Z",reservation_id:"old"},
    {...l.recent_reservations[0],scheduled_iso:due,reservation_id:"current"},
  ];
  assert.equal(freshVideoReservationMatches(e,l),true);
  l.recent_reservations[1].scheduled_iso="2026-11-29T03:00:00.000Z";
  assert.equal(freshVideoReservationMatches(e,l),false);
});

test("#4038 virgin schedule-miss ok:false still fences/dispatches",async()=>{
  // Stale already_committed outside the rolling 90s window returned ok:false →
  // virgin_past_due_schedule_unverified with attempt=0 (live 6783/3519/2885).
  const late=Date.parse(due)+2*3600000;
  const e=fixture();
  e.row.id="11111111-1111-1111-1111-111111111111";
  e.profileUuid="22222222-2222-2222-2222-222222222222";
  e.record.fields.SM_Factory_Supabase_Approval_Receipt=null;
  const h=harness();
  h.deps.now=()=>late;
  h.deps.rest=async()=>[{airtable_record_id:id}];
  h.deps.read=async()=>e;
  h.deps.atomic=async()=>({already_committed:true,reservation:{scheduled_iso:due}});
  h.deps.reservation=async()=>({...lane(),recent_reservations:[]});
  const result=await runStagedFreshVideoPublish(h.env,h.deps);
  assert.equal(result.status,"dispatch_returned");
  assert.equal(h.calls(),1);
});

test("#2593 active creative QA evidence blocks approved video even after mutable hold flag clears",async()=>{
  for(const key of ["SM_Creative_QA_Hold","SM_Creative_QA_Hold_2593"]){
    const e=fixture();
    e.record.fields[key]={status:"failed",render_job_id:"prior-failed-render"};
    assert.equal(e.row.do_not_publish,false);
    assert.equal(freshVideoEntryGate(e,at).ok,false);
    const h=harness();h.deps.read=async()=>e;
    assert.equal((await runStagedFreshVideoPublish(h.env,h.deps)).status,"no_eligible_fresh_video");
    assert.equal(h.calls(),0);
    assert.equal(h.storage.has(FRESH_VIDEO_FENCE_PREFIX+id+".json"),false);
  }
});
