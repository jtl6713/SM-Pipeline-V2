import test from "node:test";
import assert from "node:assert/strict";
import {scopedAutonomousHandoffHealth as health} from "./autonomous-handoff-health-4632.mjs";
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
