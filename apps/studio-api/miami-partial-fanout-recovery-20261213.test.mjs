import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {
  MIAMI_FANOUT_TARGET_20261213 as T,
  miamiPartialFanoutReason,miamiCompleteFanoutReason,
  recoverMiamiPartialFanout20261213,
} from "./miami-partial-fanout-recovery-20261213.mjs";

const DEST=[
  ["recmXUCqnVM8t8TF1","Facebook","Reel","recEvRp4kZ3dCW1Hw",11903],
  ["rect6gwBazcmTSwwe","Facebook","Story",null,null],
  ["rec3a3lbvDf3B7rpe","Instagram","Reel","rec5mighzOzTa4hCp",11902],
  ["recA0y3iornTysC6D","Instagram","Story",null,null],
  ["rec7iwoafb65ZFKEz","TikTok","Video Draft","recixlMH5da9OQhB9",11901],
  ["recTZi1CKjAA2C66G","YouTube","Short","recKfGmTOxo1mJt6D",11863],
];
const uuid=i=>"00000000-0000-4000-8000-"+String(i).padStart(12,"0");
const PLANNED_MAE={
  recmXUCqnVM8t8TF1:"2027-01-11T03:15:00.000Z",
  rect6gwBazcmTSwwe:"2027-01-11T03:25:00.000Z",
  rec3a3lbvDf3B7rpe:"2027-01-10T00:23:00.000Z",
  recA0y3iornTysC6D:"2027-01-10T00:33:00.000Z",
  rec7iwoafb65ZFKEz:"2026-12-15T03:01:00.000Z",
  recTZi1CKjAA2C66G:"2027-01-08T08:31:00.000Z",
};

function fixture(){
  const request={
    id:T.requestUuid,airtable_record_id:T.request,request_status:"Submitted",
    promoted_content_item_id:T.parentUuid,
    idea_candidate_id:uuid(20),production_notes:"origin=autonomous",
    master_asset_status:"Ready",output_plan_status:"Ready",variant_status:"Ready",
    variant_manifest:{complete:true},
    output_plan:{schema_version:"item4.output-plan.1",items:DEST.map(d=>({
      platform:d[1],output_type:d[2],enabled:true}))},
    production_job:{step:"stamp",route:"uploaded:photo_sequence",
      detail:"Waiting for complete committed platform destination handoff",
      job_id:T.job,schema_version:"studio.production-job.1"},
  };
  const idea={id:uuid(20),airtable_record_id:T.idea,status:"Promoted",
    content_profile_id:T.profileUuid,production_mode:"automatic",production_source:"idea",
    payload:{"Promoted_Content_Record_ID":T.parent,"Production Requests":[T.request]}};
  const parent={id:T.parentUuid,airtable_record_id:T.parent,
    production_request_id:T.requestUuid,content_profile_id:T.profileUuid,
    extras:{Production_Request:[T.request]}};
  const outputs=DEST.filter(d=>d[3]).map((d,i)=>({
    id:uuid(i+1),airtable_record_id:d[3],output_number:d[4],
    content_item_id:T.parentUuid,content_profile_id:T.profileUuid,
    platform:d[1],studio_output_type:d[2],output_status:"In Production",
    render_status:null,review_status:"Pending Review",publish_status:"Not Ready",
    do_not_publish:true,auto_publish_enabled:false,
    error_messages:{Production_Request_Output:[d[0]]},
  }));
  const plans=DEST.map((d,i)=>{
    const found=outputs.find(o=>o.airtable_record_id===d[3]);
    return {id:uuid(100+i),airtable_record_id:d[0],production_request_id:T.requestUuid,
      enabled:true,platform:d[1],output_type:d[2],scheduled_at:PLANNED_MAE[d[0]],
      content_item_id:found?T.parentUuid:null,platform_output_id:found?.id||null};
  });
  return {request,idea,parent,plans,outputs};
}
function completed(before){
  const after=structuredClone(before);
  after.request.request_status="Promoted";
  for(let i=0;i<DEST.length;i++)if(DEST[i][3]===null){
    const d=DEST[i],id=uuid(21+i);
    after.plans[i].content_item_id=T.parentUuid;
    after.plans[i].platform_output_id=id;
    after.outputs.push({id,airtable_record_id:"rec"+String(900+i).padStart(14,"0"),
      output_number:12000+i,content_item_id:T.parentUuid,content_profile_id:T.profileUuid,
      platform:d[1],studio_output_type:d[2],output_status:"In Production",
      review_status:"Pending Review",publish_status:"Not Ready",render_status:null,
      do_not_publish:true,auto_publish_enabled:false});
  }
  return after;
}

test("exact original Miami 4 existing / 4 linked / 2 missing Stories preflight",()=>{
  const scope=fixture();
  assert.equal(miamiPartialFanoutReason(scope),null);
  assert.equal(scope.outputs.length,4);
  assert.equal(scope.plans.filter(p=>p.platform_output_id).length,4);
  assert.ok(scope.plans.every(p=>p.scheduled_at), "future MAE PRO planning remains intact, but PO publishing stays held");
  assert.equal(miamiCompleteFanoutReason(scope),"committed_complete_family_not_observed");
});

test("six distinct committed PRO/POs, original reels unchanged, holds retained",()=>{
  const after=completed(fixture());
  assert.equal(miamiCompleteFanoutReason(after),null);
  assert.equal(after.plans.filter(p=>p.platform_output_id).length,6);
  assert.deepEqual(after.outputs.filter(o=>[11863,11901,11902,11903].includes(o.output_number))
    .map(o=>o.airtable_record_id).sort(),DEST.filter(d=>d[3]).map(d=>d[3]).sort());
});

test("never regenerate orphaned #11903 or a Story that appeared midflight",()=>{
  for(const mutate of [
    s=>s.plans[0].platform_output_id=null,
    s=>s.outputs.push({...s.outputs[0],id:uuid(33),airtable_record_id:"rec00000000000999"}),
    s=>s.outputs[0].do_not_publish=false,
    s=>s.outputs[0].error_messages.Publish_Attempt_Count="1",
    s=>s.outputs[0].error_messages.Production_Request_Output=["recWRONG000000000"],
    s=>s.plans[1].platform_output_id=uuid(99),
    s=>s.plans[1].scheduled_at="2027-01-12T03:25:00Z",
    s=>s.plans[1].scheduled_at=null,
    s=>s.outputs.push({...s.outputs[0],id:uuid(42),platform:"Instagram",
      studio_output_type:"Story",airtable_record_id:"rec00000000000998"}),
    s=>s.request.production_job.job_id="spj-changed",
    s=>s.request.request_status="Promoted",
    s=>s.parent.content_profile_id=uuid(55),
    s=>s.idea.production_mode="manual",
  ]){
    const s=fixture();mutate(s);
    assert.ok(miamiPartialFanoutReason(s),
      "a modified, duplicated, published, unheld or already-created output must refuse");
  }
});

test("one original I3/I4 finalizer executes once, then only six-of-six canonical readback clears",async()=>{
  const before=fixture(),after=completed(before);
  let claims=0,finalized=0,reads=0;
  const receipts=[];
  const result=await recoverMiamiPartialFanout20261213({
    read:async()=>++reads===1?before:after,
    claim:async receipt=>{claims++;assert.equal(receipt.linked,4);
      assert.equal(receipt.missing,2);return true;},
    finalize:async()=>{finalized++;},
    writeReceipt:async x=>{receipts.push(x);},
    clock:()=>new Date("2026-12-13T06:20:00Z"),
  });
  assert.equal(result.status,"verified_six_of_six");
  assert.equal(result.linked,6);
  assert.equal(result.provider_calls,0);
  assert.equal(result.holds_released,0);
  assert.equal(finalized,1);
  assert.equal(claims,1);
  assert.equal(reads,2);
  assert.deepEqual(receipts,[result]);
});

test("an uncertain original request result never triggers a second fanout",async()=>{
  const before=fixture();
  let finalized=0,claims=0;
  const result=await recoverMiamiPartialFanout20261213({
    read:async()=>before,
    claim:async()=>{claims++;return true;},
    finalize:async()=>{finalized++;throw Error("transient I3/I4 return");},
    writeReceipt:async()=>{},
  });
  assert.equal(result.status,"unverified_no_automatic_repeat");
  assert.equal(result.linked,4);
  assert.equal(finalized,1);
  assert.equal(claims,1);
  const refused=await recoverMiamiPartialFanout20261213({
    read:async()=>before,claim:async()=>false,
    finalize:async()=>{throw Error("never");},writeReceipt:async()=>{},
  });
  assert.equal(refused.reason,"original_recovery_claim_already_exists");
  assert.equal(finalized,1);
});

test("Worker cron wires the exact guarded I3/I4 finalizer, never writes output status or provider",()=>{
  const source=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
  assert.match(source,/studioRecoverMiamiPartialFanout20261213\(env,ctx\)/);
  assert.match(source,/recoveryHold:true,recoveryReviewOnly:false/);
  assert.match(source,/resumeExistingProducerOnly:true/);
  assert.match(source,/finalizeProductionRequestPromotion\(env,target.request,idea,ctx,/);
  assert.match(source,/etagDoesNotMatch:"\*"/);
  assert.match(source,/new Date\(\)\.getUTCMinutes\(\)%5===3/);
});
