import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {promotionReadAttempts,promotionHandoffNotStarted} from "./submitted-approval-recovery.mjs";
const requestId="recR4EQcshFZ4fNL0",ideaId="recHkyoKeALlfq2jM",submittedAt="2026-12-24T00:07:57.531Z";
const source=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
const section=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i);return source.slice(i,j).replace(/^export /,"")};
class HttpError extends Error{constructor(status,message){super(message);this.status=status}}
const row=()=>({id:"r",request_status:"Submitted",promoted_content_item_id:null,submitted_at:submittedAt,idea:{airtable_record_id:ideaId,promoted:null}});
function check(change={}){
  const calls=[];const error=change.error===undefined?{handoffNotStarted:true}:change.error;
  const rest=async path=>{calls.push(path);
    if(change.fail===calls.length)throw Error("read failed");
    if(path.startsWith("production_requests?"))return change.rows||[{...row(),...change.row}];
    if(path.startsWith("content_items?production_request_id"))return change.parents||[];
    if(path.startsWith("content_items?extras"))return change.sources||[];
    throw Error(path)};
  return promotionHandoffNotStarted({rest,requestId,ideaId,submittedAt,error}).then(ok=>({ok,calls}));
}
test("an old submission is read once; a fresh or undated one keeps its full wait",()=>{
  const now=Date.parse(submittedAt);
  assert.equal(promotionReadAttempts(submittedAt,24,now+599999),24);
  assert.equal(promotionReadAttempts(submittedAt,24,now+600000),1);
  for(const bad of [null,"","nope"])assert.equal(promotionReadAttempts(bad,24,now),24);
  assert.equal(promotionReadAttempts(submittedAt,3,now-1),3);
});
test("one attempt makes one idea read and never sleeps",async()=>{
  let reads=0,sleeps=0;
  const ctx={airtableFetch:async()=>{reads++;return {fields:{}}},promotionCompleted:()=>false,setTimeout:fn=>{sleeps++;fn()}};
  const wait=vm.runInNewContext("("+section("export async function waitForPromotionResult(","/*__STUDIO_WORKER_END:waitForPromotionResult__*/")+")",ctx);
  await wait({},ideaId,1,1250);assert.deepEqual([reads,sleeps],[1,0]);
  reads=0;await wait({},ideaId,24,1250);assert.deepEqual([reads,sleeps],[24,23]);
});
test("attested refusal with no Content Item is proven in three bounded reads",async()=>{
  const {ok,calls}=await check();assert.equal(ok,true);assert.equal(calls.length,3);
  assert.ok(calls.every(p=>/limit=[12]$/.test(p)&&!/select=\*/.test(p)));
});
test("without the runner attestation nothing is read or reopened",async()=>{
  for(const error of [null,{},{handoffNotStarted:"true"},new Error("timeout")]){
    const {ok,calls}=await check({error});assert.equal(ok,false);assert.equal(calls.length,0);
  }
});
test("any committed, changed or unreadable evidence keeps the request Submitted",async()=>{
  for(const change of [{parents:[{id:"c"}]},{sources:[{id:"c"}]},{parents:{}},{rows:[]},{rows:[row(),row()]},{fail:1},{fail:2},{fail:3},
    {row:{request_status:"Promoted"}},{row:{promoted_content_item_id:"c"}},{row:{submitted_at:"2026-12-24T00:09:00Z"}},{row:{submitted_at:null}},
    {row:{idea:{airtable_record_id:"recOther000000001",promoted:null}}},{row:{idea:{airtable_record_id:ideaId,promoted:"recC"}}}])
    assert.equal((await check(change)).ok,false,JSON.stringify(change));
});
test("only the exact I3 error payload carries the attestation",async()=>{
  const run=async payload=>{
    const fn=vm.runInNewContext("("+section("export async function fetchPromotionHandoff(","/*__STUDIO_WORKER_END:fetchPromotionHandoff__*/")+")",
      {HttpError,item4PulsePipelineStage:async()=>({response:{ok:false,status:422},payload})});
    try{await fn({},new URL("https://x.test/?action=video_submit"),requestId)}catch(e){return e.handoffNotStarted===true}
  };
  const good={stage:"i3",status:"error",details:{handoff_not_started:true}};
  assert.equal(await run(good),true);
  for(const bad of [{},{...good,stage:"i4"},{...good,status:"ok"},{...good,details:{}},{...good,details:{handoff_not_started:"yes"}}])
    assert.equal(await run(bad),false);
});
test("a historical one-time resend is never reopened by this path",()=>{
  const promote=section("export async function promoteProductionRequestViaI3I4(","/*__STUDIO_WORKER_END:promoteProductionRequestViaI3I4__*/");
  assert.match(promote,/if \(!reserveStamp && await promotionHandoffNotStarted\(/);
  assert.ok(promote.indexOf("promotionHandoffNotStarted(")>promote.indexOf("promotionCompleted(persistedIdea)"));
});
