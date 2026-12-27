import test from "node:test";
import assert from "node:assert/strict";
import {selectedVoHandoffClock,validHandoffClock,buildHandoffEntry,measureHandoffSla,jobHandoffSla} from "./idea-production-handoff-sla.mjs";

const id=n=>"rec"+String(n).padStart(14,"0");
const rev="12345678-1234-4234-8234-123456789abc";
const idea=()=>({id:id(1),fields:{Candidate_Status:"Approved",Content_Profile:[id(2)],Studio_Production_Mode:"automatic",
  Studio_Production_Source:"idea",Approved_At:"2026-12-27T12:00:00.000Z",
  Studio_Matched_Media_Assets:[id(5),id(6)],Studio_Photo_Wait_Status:"Not Needed",
  Studio_Selected_VO_Receipt:{schema:"studio.selected-vo.1",request_id:id(3),actor_id:id(4),accepted_at:"2026-12-27T12:04:00.000Z",selection_revision:rev,selected_ids:[id(5),id(6)]}}});
const request=()=>({id:id(3),fields:{Idea_Candidate:[id(1)],Content_Profile:[id(2)],Request_Status:"Submitted"}});
const fanout={ok:true,exact_owner:true,enabled:6,linked:6,committed:6};
const at=(min,sec=0)=>Date.parse("2026-12-27T12:"+String(min).padStart(2,"0")+":"+String(sec).padStart(2,"0")+".000Z");
test("later of authoritative approval and arming starts exactly 30 minutes",()=>{
  const i=idea(),clock=selectedVoHandoffClock(i);
  assert.equal(clock.eligible_at,"2026-12-27T12:04:00.000Z");
  assert.equal(clock.deadline_at,"2026-12-27T12:34:00.000Z");
  i.fields.Approved_At="2026-12-27T12:05:00.000Z";
  assert.equal(selectedVoHandoffClock(i).eligible_at,i.fields.Approved_At);
});
test("unknown clocks fail closed for unapproved, manual, held, wrong revision and changed photos",()=>{
  for(const patch of [{Candidate_Status:"Generated"},{Studio_Production_Mode:"manual"},{Studio_Hold_At:"2026-12-27T12:01:00Z"},{Approved_At:""},{Studio_Matched_Media_Assets:[id(6),id(5)]},{Studio_Photo_Wait_Status:"Waiting"},{Test_Run_ID:"test"}]){
    const i=idea();Object.assign(i.fields,patch);assert.equal(selectedVoHandoffClock(i),null);
  }
  const i=idea();delete i.fields.Studio_Selected_VO_Receipt.selection_revision;assert.equal(selectedVoHandoffClock(i),null);
});
test("production entry requires exact owner, submitted state, complete fanout and exact idea/profile/request",()=>{
  const clock=selectedVoHandoffClock(idea()),r=request(),now=new Date(at(20)).toISOString();
  assert.ok(buildHandoffEntry(clock,r,id(7),fanout,now));
  for(const evidence of [{...fanout,exact_owner:false},{...fanout,linked:5},{...fanout,enabled:0}])assert.equal(buildHandoffEntry(clock,r,id(7),evidence,now),null);
  for(const patch of [{Request_Status:"Promoted"},{Idea_Candidate:[id(8)]},{Content_Profile:[id(9)]},{Studio_Production_Handoff_Receipt:{prior:true}}]){
    const rr=request();Object.assign(rr.fields,patch);assert.equal(buildHandoffEntry(clock,rr,id(7),fanout,now),null);
  }
  assert.equal(buildHandoffEntry(clock,r,id(7),fanout,new Date(at(1)).toISOString()),null);
});
test("30-minute boundary is inclusive; late entry and unknown historical entry are distinct",()=>{
  const clock=selectedVoHandoffClock(idea()),r=request();
  const on=buildHandoffEntry(clock,r,id(7),fanout,new Date(at(34)).toISOString());
  assert.equal(measureHandoffSla(clock,on,at(35)).status,"within_target");
  assert.equal(measureHandoffSla(clock,on,at(35)).elapsed_ms,1800000);
  const late=buildHandoffEntry(clock,r,id(7),fanout,new Date(at(34,1)).toISOString());
  assert.equal(measureHandoffSla(clock,late,at(35)).status,"late");
  assert.equal(measureHandoffSla(clock,null,at(35)).status,"deadline_passed_entry_unverified");
  assert.equal(measureHandoffSla(clock,null,at(35),true).status,"unknown");
  assert.equal(measureHandoffSla(clock,{...on,request_id:id(9)},at(35)).status,"unknown");
});
test("job evidence is bound to exact identity and queue updates/retries cannot move deadline",()=>{
  const clock=selectedVoHandoffClock(idea()),job={idea_id:id(1),profile_id:id(2),production_request_id:id(3),selected_photo_revision:rev,handoff_clock:clock,status:"queued",updated_at:"2026-12-27T12:30:00.000Z",next_attempt_ms:at(33)};
  assert.equal(validHandoffClock(clock,job),true);
  assert.equal(jobHandoffSla(job,at(35)).deadline_at,clock.deadline_at);
  assert.equal(jobHandoffSla({...job,production_request_id:id(8)},at(35)).status,"unknown");
});
