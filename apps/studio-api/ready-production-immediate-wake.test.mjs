import test from "node:test";
import assert from "node:assert/strict";
import {freshAcceptedWakeJob} from "./ready-production-dispatch-budget.mjs";
import {selectedVoHandoffClock} from "./idea-production-handoff-sla.mjs";
const id=n=>"rec"+String(n).padStart(14,"0"),rev="12345678-1234-4234-8234-123456789abc";
const now=Date.parse("2026-12-30T14:00:00Z"),time=new Date(now).toISOString(),ids=[id(5),id(6)];
const clock=selectedVoHandoffClock({id:id(1),fields:{Candidate_Status:"Approved",Content_Profile:[id(2)],Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Approved_At:time,Studio_Matched_Media_Assets:ids,Studio_Selected_VO_Receipt:{schema:"studio.selected-vo.1",request_id:id(3),actor_id:id(4),accepted_at:time,selection_revision:rev,selected_ids:ids}}});
const identity={idea_id:id(1),request_id:id(3),selection_revision:rev};
const job={idea_id:id(1),profile_id:id(2),production_request_id:id(3),selected_photo_revision:rev,status:"queued",stage:"discovered",owner:null,lease_expires_ms:0,next_attempt_ms:0,handoff_clock:clock};
test("the immediate opportunity is fresh, exact, unclaimed and due",()=>{
 assert.equal(freshAcceptedWakeJob(job,identity,now+59999),job);
 assert.equal(freshAcceptedWakeJob(job,identity,now+60000),null);
 for(const patch of [{owner:"existing"},{status:"running"},{stage:"awaiting_i4"},{next_attempt_ms:now+5000},{production_request_id:id(9)},{selected_photo_revision:"wrong"},{consecutive_admission_deferrals:1},{handoff_clock:null}])assert.equal(freshAcceptedWakeJob({...job,...patch},identity,now),null);
 assert.equal(freshAcceptedWakeJob(job,{...identity,idea_id:id(9)},now),null);
});
