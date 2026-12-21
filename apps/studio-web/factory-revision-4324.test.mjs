import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const source=readFileSync(new URL("./assets/factory-producer-progress.js",import.meta.url),"utf8");
const requestId="recfbJmLJqm1xvK95";
const id="fpr-"+"a".repeat(32);
function harness({startedAgo=0,initialRows=null}={}){
  const list={innerHTML:"",replaceChildren(){this.innerHTML=""}};
  const panel={hidden:true};
  let saved=initialRows ? JSON.stringify(initialRows) : startedAgo?JSON.stringify([{request_id:requestId,title:"Griffith",started_at:Date.now()-startedAgo,status:"uncertain",revision_id:id,phase:0}]):"[]", record={id:requestId}, reads=0;
  const window={crypto:{randomUUID:()=>"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}};
  const context={window,document:{getElementById(key){return key==="factoryProducerProgress"?panel:key==="factoryProducerProgressList"?list:null},addEventListener(){}},localStorage:{getItem(){return saved},setItem(k,v){saved=v}},setInterval(){},fetch:async()=>{reads++;return {ok:true,json:async()=>({ok:true,record})}}};
  vm.runInNewContext(source,context);
  return {api:window.StudioFactoryProducerProgress,list,panel,rows:()=>JSON.parse(saved),setRecord:r=>record={id:requestId,...r},reads:()=>reads};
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


const creativeSource=readFileSync(new URL("./assets/app-item4-1008.js",import.meta.url),"utf8");
function remixHarness({reject=false,refreshFails=false,wrongReceipt=false}={}){
 const start=creativeSource.indexOf("  async function reviewActiveCreative(");
 const end=creativeSource.indexOf("  // Same Home definition",start);
 const calls=[],stored=new Map(),messages=[],button={dataset:{},textContent:""};
 const outputId="rec11111111111111",nonce="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
 let saved=0;
 const context={activeCreativeOutputId:outputId,creativeFeatures:{scoped_mix_4324:true,visual_timeline_v1:true},
  creativeHandoffStatus:null,crypto:{randomUUID:()=>nonce},
  $:id=>id==="creativeRequestChanges"?button:{value:""},
  creativeWatchOnly:()=>true,
  collectCreativeAudioMix:()=>({normal_volume:.3,ducked_volume:.1,voiceover_volume:1,ducking_enabled:true,duck_fade_frames:6}),
  collectCreativePayload:()=>{throw Error("Remix must not collect visual fields")},
  collectCreativeSchedulePayload:()=>{throw Error("Remix must not submit scheduling")},
  saveActiveCreative:()=>{throw Error("Remix must not save the whole creative")},
  phase6Message:(m,t)=>messages.push([m,t]),setCreativeBusy:b=>button.dataset.busy=String(b),
  phase6MarkSaved:()=>saved++,localStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)},
  api:async(path,options)=>{calls.push({path,body:options?.body?JSON.parse(options.body):null});
   if(path.endsWith("/review")){
    if(reject)throw Object.assign(Error("Selected output rejected"),{status:409});
    return {accepted:true,revision_id:wrongReceipt?"wrong":nonce,output_record_id:outputId};
   }
   if(refreshFails)throw Error("Refresh failed");
   return {handoff:null};
  },populateCreativeEditor:()=>{},renderCreativeChangeProgress:()=>{},phase6HandoffNeedsContinuation:()=>false,
  loadOutputs:async()=>{}};
 vm.runInNewContext(creativeSource.slice(start,end),context);
 return {run:()=>context.reviewActiveCreative("apply_audio_mix_single"),calls,stored,messages,saved:()=>saved};
}
test("Remix alone submits only audio with exact output and durable nonce",async()=>{
 const h=remixHarness();await h.run();
 assert.equal(h.calls.length,2);
 assert.equal(h.calls[0].body.action,"apply_audio_mix_single");
 assert.equal(h.calls[0].body.audio.normal_volume,.3);
 assert.equal(h.calls[0].body.audio.voiceover_volume,1);
 assert.deepEqual(Object.keys(h.calls[0].body).sort(),["action","audio","revision_id"]);
 assert.equal(h.saved(),1);assert.equal(h.stored.size,0);
});
test("confirmed remix remains saved even when subsequent refresh fails",async()=>{
 const h=remixHarness({refreshFails:true});await h.run();
 assert.equal(h.saved(),1);assert.equal(h.stored.size,0);
 assert.match(h.messages.at(-1)[0],/Your mix was saved/);
});
test("rejected or mismatched remix retains draft and never falsely marks saved",async()=>{
 for(const opts of [{reject:true},{wrongReceipt:true}]){
  const h=remixHarness(opts);await h.run();
  assert.equal(h.saved(),0);assert.equal(h.stored.size,1);
  assert.match(h.messages.at(-1)[0],/Remix not confirmed/);
 }
});

test("matching historical retirement automatically clears Factory activity and saved entry",async()=>{
 const h=harness({startedAgo:60*1000});
 const started=h.rows()[0].started_at;
 h.setRecord({historical_disposition:{status:"retired_unconfirmed",started_epoch_second:Math.floor(started/1000)}});
 await h.api.refresh(true);
 assert.equal(h.rows().length,0);
 assert.equal(h.panel.hidden,true);
 assert.equal(h.list.innerHTML,"");
 await h.api.refresh(true);
 assert.equal(h.reads(),1);
});
test("already-retired historical card disappears on reload without a status fetch",async()=>{
 const h=harness({initialRows:[{request_id:requestId,title:"Griffith",started_at:Date.now()-5*86400000,status:"retired_unconfirmed",phase:0}]});
 assert.equal(h.rows().length,0);
 assert.equal(h.panel.hidden,true);
 await h.api.refresh(true);
 assert.equal(h.reads(),0);
});
test("retired card cleanup preserves other active and actionable entries",()=>{
 const started_at=Date.now()-1000;
 const rows=[{request_id:requestId,status:"retired_unconfirmed",started_at},{request_id:"recNewActive",status:"queued",started_at,revision_id:id},{request_id:"recNeedsAttention",status:"needs_attention",started_at,revision_id:id},{request_id:"recComplete",status:"completed",started_at,revision_id:id}];
 const h=harness({initialRows:rows});
 assert.equal(h.panel.hidden,false);
 assert.deepEqual(h.rows().map(r=>r.request_id),rows.slice(1).map(r=>r.request_id));
 assert.doesNotMatch(h.list.innerHTML,/Closed without confirmation/);
});
test("unmatched historical retirement cannot remove a new request",async()=>{
 const h=harness({startedAgo:60*1000});
 const started=h.rows()[0].started_at;
 h.setRecord({historical_disposition:{status:"retired_unconfirmed",started_epoch_second:Math.floor(started/1000)-3600}});
 await h.api.refresh(true);
 assert.equal(h.rows()[0].status,"uncertain");
 assert.equal(h.panel.hidden,false);
 h.setRecord({historical_disposition:{status:"retired_unconfirmed",started_epoch_second:Math.floor(started/1000)},receipt:{id,producer_queued:true},revision:{id,state:"pending"}});
 await h.api.refresh(true);
 assert.equal(h.rows()[0].status,"queued");
});
