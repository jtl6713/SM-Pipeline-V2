import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {verifyExistingAutonomousHeldSeed as verify} from "./autonomous-held-seed-reuse-4632.mjs";
const rec=n=>"rec"+String(n).padStart(14,"0");
const u=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const t={request:rec(1),destination:rec(2),parent:rec(3),output:rec(4),profile:rec(5),platform:"Facebook",type:"Reel"};
const stamp="2026-12-14T07:19:53.987Z";
const hold="Recovery fanout requires separate safety verification before publishing.";
const clip={media_asset_record_id:rec(6),url:"https://media.example/a.jpg",order:1,startFrame:0,durationFrames:120};
const selected={authority:"studio_owner_uploaded_exact_source",selection_status:"Selected",validation_status:"Valid",
 production_request_record_id:t.request,production_request_output_record_id:t.destination,platform:t.platform,output_type:t.type,aspect_ratio:"9:16",selected_clips:[clip]};
const render=[{mediaAssetRecordId:rec(6),url:clip.url,order:1,startFrame:0,durationFrames:120}];
const seed={Selected_Assets_JSON:JSON.stringify(selected),Render_Clip_List_JSON:JSON.stringify(render)};
function fixture(changes={}){
 const request={id:u(1),airtable_record_id:t.request,request_status:"Submitted",production_notes:"origin=autonomous",publish_status:{Submitted_At:stamp},...changes.request};
 const parent={id:u(3),airtable_record_id:t.parent,production_request_id:u(1),content_profile_id:u(5),...changes.parent};
 const dest={id:u(2),airtable_record_id:t.destination,production_request_id:u(1),content_item_id:u(3),platform_output_id:null,platform:t.platform,output_type:t.type,enabled:true,...changes.dest};
 const row={id:u(4),airtable_record_id:t.output,content_item_id:u(3),content_profile_id:u(5),platform:t.platform,studio_output_type:t.type,
  production_approved_at:"2026-12-14 07:19:53.987+00",do_not_publish:true,publish_hold_reason:hold,publish_hold_source:"pipeline",publish_hold_actor:"system",
  output_status:"In Production",review_status:"Pending Review",publish_status:"Not Ready",auto_publish_enabled:false,
  error_messages:{Production_Request_Output:[t.destination]},selected_assets:selected,render_clip_list:render,...changes.row};
 const profile={id:u(5),airtable_record_id:t.profile,...changes.profile};
 const lane={ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id:t.profile,platform:"facebook"},
  lock:{owner_operation_id:"unrelated",platform_output_record_id:rec(99)},quarantine:{reservation_id:"other"},
  active_reservation:{platform_output_record_id:rec(99)},recent_reservations:[],waiters:[],...changes.lane};
 const reads=[];
 return {reads,read:async path=>{
   reads.push(path);if(changes.failRead)throw Error("unavailable");
   if(path.startsWith("production_requests?"))return [request];
   if(path.startsWith("content_items?"))return [parent];
   if(path.startsWith("production_request_outputs?"))return [dest];
   if(path.startsWith("platform_outputs?airtable_record_id"))return [row];
   if(path.startsWith("platform_outputs?content_item_id"))return changes.siblings||[{id:u(4),airtable_record_id:t.output}];
   if(path.startsWith("content_profiles?"))return [profile];
   throw Error("unexpected read");
 },readLane:async()=>{if(changes.failLane)throw Error("lane unavailable");return lane;},
 readFence:async()=>{if(changes.failFence)throw Error("fence unavailable");return changes.fence??null;}};
}
test("held unscheduled title-cased Facebook seed can route through lowercase authority lane despite unrelated quarantine",async()=>{
 const f=fixture();const result=await verify(t,seed,f);
 assert.deepEqual(result,{ok:true,outputUuid:u(4),destinationUuid:u(2),parentUuid:u(3)});
 assert.equal(f.reads.length,6);
});
test("exact active reservation, waiter, historical clock, missing ledger, wrong lane or provider fence fails closed",async()=>{
 for(const c of [
  {lane:{active_reservation:{platform_output_record_id:t.output}}},
  {lane:{lock:{owner_operation_id:"exact",platform_output_record_id:t.output},active_reservation:{platform_output_record_id:t.output}}},
  {lane:{waiters:[{platform_output_record_id:t.output}]}},
  {lane:{recent_reservations:[{platform_output_record_id:t.output,scheduled_iso:"2026-12-15"}]}},
  {lane:{active_reservation:null}},
  {lane:{lane:{content_profile_id:rec(8),platform:"facebook"}}},
  {lane:{lane:{content_profile_id:t.profile,platform:"instagram"}}},
  {lane:{lane:{content_profile_id:t.profile,platform:"Facebook"}}},
  {fence:{}},{failLane:true},{failFence:true}
 ])assert.equal((await verify(t,seed,fixture(c))).ok,false,JSON.stringify(c));
});
test("real schedules, approval, owner holds, provider state, altered source, duplicate ownership and missing data remain fenced",async()=>{
 for(const c of [
  {row:{scheduled_post_date:"2026-12-15"}},{row:{studio_scheduled_at:"2026-12-15"}},{row:{youtube_scheduled_publish_at:"2026-12-15"}},
  {row:{production_approved_at:"2026-12-15"}},{row:{review_status:"Approved"}},{row:{publish_status:"Ready to Publish"}},
  {row:{publish_hold_actor:"owner"}},{row:{publish_hold_reason:"Owner requested hold"}},{row:{do_not_publish:false}},
  {row:{auto_publish_enabled:true}},{row:{platform_post_url:"https://example.test/post"}},
  {row:{error_messages:{Production_Request_Output:[t.destination],SM_Factory_Supabase_Approval_Receipt:{approved:true}}}},
  {row:{error_messages:{Production_Request_Output:[t.destination],Instagram_Reel_Container_ID:"provider"}}},
  {row:{selected_assets:{...selected,selected_clips:[{...clip,url:"https://media.example/changed.jpg"}]}}},
  {row:{render_clip_list:[{...render[0],durationFrames:121}]}},
  {row:{content_profile_id:u(9)}},{dest:{platform_output_id:u(8)}},{parent:{production_request_id:u(9)}},
  {request:{request_status:"Promoted"}},{request:{production_notes:"origin=manual"}},
  {siblings:[{id:u(4)},{id:u(9)}]},{failRead:true}
 ])assert.equal((await verify(t,seed,fixture(c))).ok,false,JSON.stringify(c));
});
test("fanout link-only branch holds the existing output approval lock and does not restamp or schedule",()=>{
 const source=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
 const start=source.indexOf("if(heldSeedRetry){");
 const end=source.indexOf("// A fanout retry is not a new creative revision.",start);
 assert.ok(start>=0&&end>start);
 const block=source.slice(start,end);
 assert.match(block,/withOutputApprovalLock\(env\.STUDIO_MEDIA,poId/);
 assert.match(block,/verifyExistingAutonomousHeldSeed/);
 assert.match(block,/airtableFetch\(env,PRODUCTION_REQUEST_OUTPUT_TABLE,outputRow\.id/);
 assert.match(block,/platform_output_id!==proof\.outputUuid/);
 assert.match(block,/continue;/);
 assert.doesNotMatch(block,/studioAtomicApplyPlatformOutputSeedSchedule|STUDIO_PLATFORM_OUTPUT_TABLE|Do_Not_Publish:|Scheduled_Post_Date:/);
});

test("held seed proof distinguishes publication fence, lane identity, active owner, and exact reservation refusals",async()=>{
 const cases=[
  [{fence:{}}, "publish_fence_present_or_unknown"],
  [{failFence:true}, "publish_fence_read_failed"],
  [{failLane:true}, "lane_read_failed"],
  [{lane:{ok:false}}, "lane_status_unverified"],
  [{lane:{lane:null}}, "lane_identity_unverified"],
  [{lane:{lane:{content_profile_id:t.profile,platform:"instagram"}}}, "lane_identity_unverified"],
  [{lane:{waiters:null}}, "lane_ledger_unverified"],
  [{lane:{active_reservation:null}}, "lane_active_owner_unverified"],
  [{lane:{waiters:[{platform_output_record_id:t.output}]}}, "exact_waiter_identity_unverified"]
 ];
 for(const [changes,reason] of cases){
  const result=await verify(t,seed,fixture(changes));
  assert.deepEqual(result,{ok:false,reason:"reservation_or_publish_fence_unverified:"+reason});
 }
});

const waiter={platform_output_record_id:t.output,state:"Waiting",owner_operation_id:"denied-acquire",reservation_id:"denied-reservation",first_waiting_timestamp:stamp,last_waiting_timestamp:stamp,attempt_count:2};
test("exact denied-acquire waiter alone is not reservation ownership and cannot block a link-only held seed",async()=>{
 for(const lane of [
  {waiters:[waiter]},
  {waiters:[waiter],lock:null,active_reservation:null,quarantine:null},
  {waiters:[waiter,{...waiter,owner_operation_id:"second-denied",reservation_id:"second-denied"}]}
 ])assert.equal((await verify(t,seed,fixture({lane}))).ok,true);
});
test("exact waiter with unknown or potentially owning identity remains fail closed",async()=>{
 for(const w of [
  {...waiter,state:"Acquired"}, {...waiter,reservation_id:"other"},
  {...waiter,owner_operation_id:"unrelated"}, {...waiter,attempt_count:0},
  {...waiter,first_waiting_timestamp:"bad"}, {...waiter,last_waiting_timestamp:"2026-01-01"},
  {...waiter,reservation_id:""}, {...waiter,owner_operation_id:null}
 ])assert.equal((await verify(t,seed,fixture({lane:{waiters:[w]}}))).ok,false,JSON.stringify(w));
 for(const lane of [
  {waiters:[waiter],recent_reservations:[{platform_output_record_id:t.output,scheduled_iso:stamp}]},
  {waiters:[waiter],recent_reservations:[{platform_output_record_id:rec(99),reservation_id:waiter.reservation_id}]},
  {waiters:[waiter],active_reservation:{platform_output_record_id:t.output}},
  {waiters:[waiter],lock:{platform_output_record_id:t.output,owner_operation_id:"exact"},active_reservation:{platform_output_record_id:t.output}}
 ])assert.equal((await verify(t,seed,fixture({lane}))).ok,false);
 for(const changes of [{row:{auto_publish_enabled:true}},{row:{scheduled_post_date:stamp}},{fence:{}},{row:{publish_hold_actor:"owner"}}])
  assert.equal((await verify(t,seed,fixture({...changes,lane:{waiters:[waiter]}}))).ok,false);
});
