import test from "node:test";
import assert from "node:assert/strict";
import {scopedAutonomousHandoffHealth as health,autonomousFamilyDestinationEvidence,autonomousFamilyMaterialized} from "./autonomous-handoff-health-4632.mjs";
const u=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const rec=n=>"rec"+String(n).padStart(14,"0");
const profile=rec(1), other=rec(2), idea=rec(3), request=rec(4);
const reason="recovery_fanout: Scheduling lane requires reconciliation before another reservation can proceed";
const run={slot:"2026-12-14:h07",status:"skipped",skip_reason:reason,resumed:[{idea_id:idea,production_request_id:request,status:"skipped",skip_reason:reason}]};
const destination={id:u(6),platform:"Facebook",output_type:"Reel",content_item_id:u(5),platform_output_id:u(7)};
function reader({state="Submitted",dest=[destination],outputs=[{id:u(7),content_item_id:u(5),content_profile_id:u(1),platform:"Facebook",studio_output_type:"Reel"}],items=[{platform:"Facebook",output_type:"Reel"}],wrongIdea=false,missingIdea=false,fail=false}={}){
  return async path=>{
    if(fail)throw Error("read unavailable");
    if(path.startsWith("content_profiles?"))return [{id:path.includes(profile)?u(1):u(2)}];
    if(path.startsWith("idea_candidates?"))return missingIdea?[]:[{id:u(3),airtable_record_id:idea,content_profile_id:u(1)}];
    if(path.startsWith("production_requests?"))return [{id:u(4),airtable_record_id:request,idea_candidate_id:wrongIdea?u(8):u(3),request_status:state,promoted_content_item_id:u(5),output_plan:{items}}];
    if(path.startsWith("production_request_outputs?"))return dest;
    if(path.startsWith("platform_outputs?content_profile_id="))return [];
    if(path.startsWith("platform_outputs?"))return outputs;
    throw Error("unexpected read");
  };
}
test("scope exact last-run scheduling failure to affected profile only",async()=>{
 const result=await health(run,profile,reader());
 assert.equal(result.state,"unresolved");assert.equal(result.unresolved,1);assert.equal(result.schedule_blocked,1);
 assert.equal((await health(run,other,reader())).state,"clear");
});
test("clear only complete original destination plan with exact current typed outputs",async()=>{
 const complete=await health(run,profile,reader({state:"Promoted"}));
 assert.equal(complete.state,"clear");assert.equal(complete.recovered,1);
 for(const input of [{dest:[]},{dest:[{...destination,platform_output_id:null}]},{outputs:[]},{items:[{platform:"Facebook",output_type:"Reel"},{platform:"YouTube",output_type:"Short"}]},{outputs:[{id:u(7),content_item_id:u(5),content_profile_id:u(2),platform:"Facebook",studio_output_type:"Reel"}]}]){
   assert.equal((await health(run,profile,reader({state:"Promoted",...input}))).state,"unresolved");
 }
});
test("unknown identity, missing data, general failure and read failure never clear",async()=>{
 for(const opts of [{wrongIdea:true},{missingIdea:true},{fail:true}])assert.equal((await health(run,profile,reader(opts))).state,"unknown");
 assert.equal((await health({...run,resumed:[]},profile,reader())).state,"unknown");
 assert.equal((await health({},profile,reader())).state,"unknown");
});
test("expected run or manual skip does not generate a false warning",async()=>{
 assert.equal((await health({slot:run.slot,status:"skipped",skip_reason:"hour_quota_met"},profile,reader())).state,"clear");
 assert.equal((await health({...run,resumed:[{status:"skipped",skip_reason:"manual_production"}]},profile,reader())).state,"clear");
});

const quietRun={slot:"2026-12-14:h16",status:"skipped",skip_reason:"hour_quota_met"};
const heldSeed={id:u(7),content_item_id:u(5),content_profile_id:u(1),production_request_output_text:JSON.stringify([rec(6)]),platform:"Facebook",studio_output_type:"Reel",review_status:"Pending Review",publish_status:"Not Ready",auto_publish_enabled:false};
const heldDestination={id:u(6),airtable_record_id:rec(6),production_request_id:u(4),content_item_id:null,platform_output_id:null,platform:"Facebook",output_type:"Reel",enabled:true};
function carryReader({seeds=[heldSeed],destinations=[heldDestination],parent={id:u(5),production_request_id:u(4),content_profile_id:u(1)},req={id:u(4),request_status:"Submitted",production_notes:"origin=autonomous"},fail=false}={}){
  return async path=>{
    if(fail)throw Error("unavailable");
    if(path.startsWith("content_profiles?"))return [{id:u(1)}];
    if(path.startsWith("platform_outputs?content_profile_id=")){
      assert.match(path,/content_profile_id=eq\./);
      assert.match(path,/do_not_publish=eq.true/);
      assert.match(path,/publish_hold_source=eq.pipeline/);
      assert.match(path,/publish_hold_actor=eq.system/);
      assert.match(path,/limit=25/);
      return seeds;
    }
    if(path.startsWith("production_request_outputs?airtable_record_id=in."))return destinations;
    if(path.startsWith("content_items?id=in."))return [parent];
    if(path.startsWith("production_requests?id=in."))return [req];
    throw Error("unexpected read");
  };
}
test("a quiet newer run cannot hide an exact older stranded autonomous held seed",async()=>{
  const r=await health(quietRun,profile,carryReader());
  assert.equal(r.state,"unresolved");
  assert.equal(r.unresolved,1);
  assert.equal(r.last_run_unresolved,0);
  assert.equal(r.carryover_unresolved,1);
  assert.equal(r.schedule_blocked,0);
  assert.equal(r.carryover_checked,true);
});
test("clear the fallback only with exact linked ownership, disabled destination or no matching seed",async()=>{
  for(const input of [{seeds:[]},{destinations:[{...heldDestination,platform_output_id:heldSeed.id,content_item_id:heldSeed.content_item_id}]},{destinations:[{...heldDestination,enabled:false}]},{req:{id:u(4),request_status:"Submitted",production_notes:"origin=manual"}}]){
    const r=await health(quietRun,profile,carryReader(input));
    assert.equal(r.state,"clear");
    assert.equal(r.carryover_unresolved,0);
  }
});
test("unknown or conflicting older held seed evidence never creates a false clear",async()=>{
  for(const input of [{fail:true},{seeds:Array(25).fill(heldSeed)},{destinations:[]},{destinations:[{...heldDestination,platform_output_id:u(99)}]},{parent:{id:u(5),production_request_id:u(99),content_profile_id:u(1)}},{seeds:[{...heldSeed,review_status:"Approved"}]},{req:{id:u(4),request_status:"Promoted",production_notes:"origin=autonomous"}}]){
    const r=await health(quietRun,profile,carryReader(input));
    assert.equal(r.state,"unknown");
    assert.equal(r.carryover_checked,false);
  }
});
test("already-unresolved last run does not perform a second fallback scan or double-count",async()=>{
  const base=reader();
  const r=await health(run,profile,async path=>{
    assert.ok(!path.startsWith("platform_outputs?content_profile_id="));
    return base(path);
  });
  assert.equal(r.state,"unresolved");assert.equal(r.unresolved,1);
});

test("shared Production evidence distinguishes unpromoted, zero/partial links, duplicate or wrong plan from materialization",()=>{
 const original={id:u(4),promoted_content_item_id:u(5),request_status:"Promoted",output_plan:{items:[{platform:"Facebook",output_type:"Reel"},{platform:"YouTube",output_type:"Short"}]}};
 const second={id:u(8),platform:"YouTube",output_type:"Short",content_item_id:u(5),platform_output_id:u(9)};
 const outputs=[{id:u(7),content_item_id:u(5),content_profile_id:u(1),platform:"Facebook",studio_output_type:"Reel"},{id:u(9),content_item_id:u(5),content_profile_id:u(1),platform:"YouTube",studio_output_type:"Short"}];
 const dest=[destination,second];
 assert.equal(autonomousFamilyDestinationEvidence({...original,request_status:"Submitted",promoted_content_item_id:null},dest).state,"promotion_unverified");
 assert.equal(autonomousFamilyDestinationEvidence(original,[]).state,"destination_plan_mismatch");
 assert.deepEqual(autonomousFamilyDestinationEvidence(original,[{...destination,platform_output_id:null},second]),{state:"destination_links_incomplete",expectedCount:2,linkedCount:1});
 assert.equal(autonomousFamilyDestinationEvidence(original,[destination,{...second,platform_output_id:destination.platform_output_id}]).state,"duplicate_output_identity");
 assert.equal(autonomousFamilyMaterialized(original,dest,u(1),outputs),true);
 assert.equal(autonomousFamilyMaterialized(original,dest,u(2),outputs),false);
 assert.equal(autonomousFamilyMaterialized(original,dest,u(1),outputs.slice(0,1)),false);
});
