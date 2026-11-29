import test from "node:test";
import assert from "node:assert/strict";
import { freshVideoEntryGate,freshVideoRecordGate,freshVideoReservationMatches,FRESH_VIDEO_FENCE_PREFIX,FRESH_VIDEO_TICK_PREFIX } from "./staged-fresh-video-policy.mjs";
import { runStagedFreshVideoPublish } from "./staged-fresh-video-publish.mjs";
const at=Date.parse("2026-11-29T03:03:00Z"),due="2026-11-29T03:01:00Z",id="recAAAAAAAAAAAAAA",profile="recBBBBBBBBBBBBBB",parent="recDDDDDDDDDDDDDD";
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
  assert.equal(freshVideoEntryGate(fixture(),at+300000).ok,false);
  assert.equal(freshVideoEntryGate(fixture(),at-300000).ok,false);
  for(const modify of [
    e=>e.row.do_not_publish=true,e=>e.row.published_at=due,e=>e.row.studio_scheduled_at="2026-11-29T03:02:00Z",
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
    put:async(k,v)=>{if(storage.has(k))return null;storage.set(k,v);return {key:k};}};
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
