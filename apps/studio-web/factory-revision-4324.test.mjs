import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const source=readFileSync(new URL("./assets/factory-producer-progress.js",import.meta.url),"utf8");
const requestId="recfbJmLJqm1xvK95";
const id="fpr-"+"a".repeat(32);
function harness({startedAgo=0}={}){
  const list={innerHTML:"",replaceChildren(){this.innerHTML=""}};
  const panel={hidden:true};
  let saved=startedAgo?JSON.stringify([{request_id:requestId,title:"Griffith",started_at:Date.now()-startedAgo,status:"uncertain",revision_id:id,phase:0}]):"[]", record={id:requestId}, reads=0;
  const window={crypto:{randomUUID:()=>"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}};
  const context={window,document:{getElementById(key){return key==="factoryProducerProgress"?panel:key==="factoryProducerProgressList"?list:null},addEventListener(){}},localStorage:{getItem(){return saved},setItem(k,v){saved=v}},setInterval(){},fetch:async()=>{reads++;return {ok:true,json:async()=>({ok:true,record})}}};
  vm.runInNewContext(source,context);
  return {api:window.StudioFactoryProducerProgress,list,rows:()=>JSON.parse(saved),setRecord:r=>record={id:requestId,...r},reads:()=>reads};
}
test("pending and definitively rejected submissions never claim Received",async()=>{
  const h=harness();
  assert.equal(h.api.begin({requestId,title:"Griffith"}),id);
  assert.equal(h.rows()[0].phase,0);
  assert.doesNotMatch(h.list.innerHTML,/factory-producer-step is-current/);
  h.api.reject({requestId,message:"Approved sibling"});
  assert.equal(h.rows()[0].status,"rejected");
  assert.match(h.list.innerHTML,/Revision not accepted/);
  assert.doesNotMatch(h.list.innerHTML,/factory-producer-step is-current/);
  await h.api.refresh(true);
  assert.equal(h.reads(),0);
});
test("lost response reconciles exact nonce only, never earlier receipt",async()=>{
  const h=harness();
  h.api.begin({requestId,title:"Griffith"});
  h.api.uncertain({requestId,message:"timeout"});
  h.setRecord({status:"Promoted",revision:{id:"fpr-"+"b".repeat(32),state:"completed"}});
  await h.api.refresh(true);
  assert.equal(h.rows()[0].status,"uncertain");
  h.setRecord({status:"Promoted",revision:{id,state:"pending"}});
  await h.api.refresh(true);
  assert.equal(h.rows()[0].status,"queued");
  assert.equal(h.rows()[0].phase,1);
  h.setRecord({revision:{id,state:"pending"},job:{id,step:"render"}});
  await h.api.refresh(true);
  assert.equal(h.rows()[0].status,"rendering");
  h.setRecord({revision:{id,state:"completed"}});
  await h.api.refresh(true);
  assert.equal(h.rows()[0].status,"completed");
});
test("missing acknowledgement identity does not claim success",async()=>{
  const h=harness();
  h.api.begin({requestId,title:"Griffith"});
  h.api.accept({requestId,result:{producer_queued:true}});
  await h.api.refresh(true);
  assert.equal(h.rows()[0].status,"uncertain");
});
test("creative API awaits route handlers inside Worker error boundary",()=>{
  const worker=readFileSync(new URL("../studio-api/worker.js",import.meta.url),"utf8");
  for(const name of ["reviewOutputCreative","updateOutputCreative","getOutputCreative","getOutputCreativeHandoffStatus"])
    assert.ok(worker.includes("return await "+name+"("),name);
});

test("successful HTTP response with a different revision nonce is not accepted",async()=>{
  const h=harness();
  h.api.begin({requestId,title:"Griffith"});
  h.api.accept({requestId,result:{producer_queued:true,producer_revision_id:"fpr-"+"b".repeat(32)}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.rows()[0].status,"uncertain");
  assert.equal(h.rows()[0].revision_id,id);
  assert.equal(h.rows()[0].phase,0);
});
test("unconfirmed polling escalates without claiming rejection and can reconcile a late receipt",async()=>{
  const h=harness({startedAgo:16*60*1000});
  await h.api.refresh(true);
  assert.equal(h.rows()[0].status,"unconfirmed_expired");
  assert.equal(h.rows()[0].phase,0);
  assert.match(h.list.innerHTML,/No retry was submitted/);
  assert.doesNotMatch(h.list.innerHTML,/class="factory-producer-wait"/);
  const reads=h.reads();
  await h.api.refresh(true);
  assert.equal(h.reads(),reads);
  h.setRecord({revision:{id,state:"pending"}});
  await h.api.refresh(true,requestId);
  assert.equal(h.rows()[0].status,"queued");
  assert.equal(h.rows()[0].revision_id,id);
});

test("an atomic receipt is required for a new unconfirmed nonce when the server supports it",async()=>{
 const h=harness();h.api.begin({requestId,title:"Griffith"});h.api.uncertain({requestId,message:"timeout"});
 h.setRecord({receipt:null,revision:{id,state:"pending"}});
 await h.api.refresh(true);assert.equal(h.rows()[0].status,"uncertain");
 h.setRecord({receipt:{id,producer_queued:true},revision:{id,state:"pending"}});
 await h.api.refresh(true);assert.equal(h.rows()[0].status,"queued");
});
test("lost manual acknowledgement uses its exact durable receipt and does not invent a render",async()=>{
 const h=harness();h.api.begin({requestId,title:"Griffith"});h.api.uncertain({requestId,message:"timeout"});
 h.setRecord({receipt:{id,producer_queued:false},revision:null});
 await h.api.refresh(true);assert.equal(h.rows()[0].status,"manual");
 assert.equal(h.rows()[0].revision_id,id);
});
test("an accepted atomic receipt without current job evidence is an actionable reconciliation state",async()=>{
 const h=harness();h.api.begin({requestId,title:"Griffith"});h.api.uncertain({requestId,message:"timeout"});
 h.setRecord({receipt:{id,producer_queued:true},revision:null});
 await h.api.refresh(true);assert.equal(h.rows()[0].status,"needs_attention");
 assert.match(h.rows()[0].detail,/job marker is missing/);
});
