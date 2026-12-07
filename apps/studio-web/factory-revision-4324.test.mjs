import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const source=readFileSync(new URL("./assets/factory-producer-progress.js",import.meta.url),"utf8");
const requestId="recfbJmLJqm1xvK95";
const id="fpr-"+"a".repeat(32);
function harness(){
  const list={innerHTML:"",replaceChildren(){this.innerHTML=""}};
  const panel={hidden:true};
  let saved="[]", record={id:requestId}, reads=0;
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
