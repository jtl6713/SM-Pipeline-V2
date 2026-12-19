import test from "node:test";
import assert from "node:assert/strict";
import {createProductionPressureReadCoalescer,productionPressureConfig,evaluateProductionPressure,readProductionPressure,ordinaryDraftPressureCandidate,evaluateCommittedPressure,committedPressureObservation,exactReadyDraftReservation} from "./production-intake-pressure.mjs";
const asPressureRow=({output_plan,production_job,...rest})=>{
 const items=output_plan?.items, count=Array.isArray(items)?items.length:0;
 const scalar=v=>typeof v==="string"&&Buffer.byteLength(v)<=64?v:null;
 return {...rest,pressure_plan:{schema:1,count,job_empty:production_job==null||
  (!!production_job&&typeof production_job==="object"&&!Array.isArray(production_job)&&!Object.keys(production_job).length),
  items:Array.isArray(items)&&count<=32?items.map(i=>({platform:scalar(i?.platform),output_type:scalar(i?.output_type)})):null}};
};
const rows=(a,b=0)=>[...Array.from({length:a},()=>({content_profile_id:"p1"})),...Array.from({length:b},()=>({content_profile_id:"p2"}))];
const enforce=productionPressureConfig({STUDIO_4632_BACKPRESSURE_MODE:"enforce"});
test("pressure is configurable and enforces by default",()=>{
  assert.equal(productionPressureConfig().mode,"enforce");
  assert.equal(productionPressureConfig({STUDIO_4632_BACKPRESSURE_MODE:"invalid"}).mode,"enforce");
  assert.equal(evaluateProductionPressure(rows(21),"p1",productionPressureConfig({STUDIO_4632_BACKPRESSURE_MODE:"observe"})).defer,false);
  assert.equal(evaluateProductionPressure(rows(5),"p1",enforce).reason,"profile_production_pressure");
  assert.equal(evaluateProductionPressure(rows(21),"p1",enforce).defer,true);
  assert.equal(evaluateProductionPressure(rows(21),"p2",enforce).defer,true);
  assert.equal(evaluateProductionPressure(rows(20,20),"p1",enforce).defer,true);
  assert.equal(evaluateProductionPressure(rows(20,21),"p1",enforce).reason,"global_production_pressure");
  assert.equal(evaluateProductionPressure(rows(4,10),"p1",enforce).defer,false);
  assert.equal(evaluateProductionPressure(rows(4,11),"p1",enforce).reason,"global_production_pressure");
  assert.equal(evaluateProductionPressure(rows(5,9),"p1",enforce).reason,"profile_production_pressure");
  assert.equal(evaluateProductionPressure(rows(0,0),"p1",enforce).defer,false);
  assert.equal(evaluateProductionPressure(rows(4,10),"p1",enforce).projectedGlobal,20);
  assert.equal(productionPressureConfig({STUDIO_4632_GLOBAL_UNFINISHED_LIMIT:"55"}).globalLimit,55);
});
test("pressure is bounded and reopens when active inventory drains",async()=>{
  const queries=[];let n=21;
  const read=async path=>{queries.push(path);return path.startsWith("content_profiles?")?[{id:"p1"}]:path.startsWith("production_requests?")?[]:rows(n);};
  const env={STUDIO_4632_BACKPRESSURE_MODE:"enforce"};
  assert.equal((await readProductionPressure(env,"recProfile",read)).defer,true);
  assert.match(queries[1],/limit=21/);
  assert.match(queries[1],/do_not_publish=is.false/);
  assert.match(queries[1],/output_caption.is.null/);
  assert.doesNotMatch(queries[1],/render_status\.not\.in/);
  n=4;
  assert.equal((await readProductionPressure(env,"recProfile",read)).defer,false);
});
test("unknown inventory is never an all-clear, off avoids reads",async()=>{
  const bad=async()=>{throw Error("unavailable");};
  assert.equal((await readProductionPressure({STUDIO_4632_BACKPRESSURE_MODE:"enforce"},"recProfile",bad)).defer,true);
  assert.equal((await readProductionPressure({},"recProfile",bad)).defer,true);
  const observed=await readProductionPressure({STUDIO_4632_BACKPRESSURE_MODE:"observe"},"recProfile",bad);
  assert.equal(observed.known,false);assert.equal(observed.defer,false);
  let calls=0;await readProductionPressure({STUDIO_4632_BACKPRESSURE_MODE:"off"},"recProfile",async()=>{calls++;});
  assert.equal(calls,0);
});

test("submitted families consume headroom before physical fanout exists",()=>{
  const pressure=evaluateProductionPressure(rows(0),"p1",enforce);
  const pending=[{id:"a"},{id:"b"},{id:"c"}];
  const result=evaluateCommittedPressure(pressure,pending,enforce);
  assert.equal(result.reason,"committed_production_pressure");
  assert.equal(result.defer,true);
  assert.equal(result.committedBudget,18);
  assert.equal(evaluateCommittedPressure(pressure,pending.slice(0,2),enforce).defer,false);
  assert.equal(evaluateCommittedPressure(pressure,null,enforce).defer,true);
  assert.equal(evaluateCommittedPressure(pressure,[{id:"a"},{id:"a"}],enforce).known,false);
});
test("only untouched scheduled ordinary drafts require new promotion admission",()=>{
  const draft={scheduled:true,status:"Draft",mode:"automatic",source:"idea",notes:"origin=autonomous"};
  assert.equal(ordinaryDraftPressureCandidate(draft),true);
  assert.equal(ordinaryDraftPressureCandidate({...draft,status:"Ready"}),true);
  for(const patch of [{scheduled:false},{status:"Submitted"},{status:"Promoted"},{mode:"manual"},{source:"script_a_short"},{notes:"origin=prepare-to-review"},{promoted:true},{producerStep:"themes"},{ownerAccepted:true}]){
    assert.equal(ordinaryDraftPressureCandidate({...draft,...patch}),false);
  }
});
test("unlinked submitted census uses bounded canonical reads and reopens after drain",async()=>{
  let pending=[{id:"a"},{id:"b"},{id:"c"}],paths=[];
  const read=async path=>{paths.push(path);return path.startsWith("content_profiles?")?[{id:"p1"}]:path.startsWith("production_requests?")?pending.map(asPressureRow):[];};
  assert.equal((await readProductionPressure({},"recProfile",read)).reason,"committed_production_pressure");
  assert.match(paths[2],/request_status=eq.Submitted/);
  assert.match(paths[2],/promoted_content_item_id=is.null/);
  assert.match(paths[2],/limit=21/);
  assert.match(paths[2],/production_request_outputs\(id,platform,output_type,enabled,platform_output_id\)/);
  pending=[];
  assert.equal((await readProductionPressure({},"recProfile",read)).defer,false);
});

const destination=(platform,output_type)=>({platform,output_type});
const igCarousel=destination("Instagram","Carousel"),fbGallery=destination("Facebook","Multi-Image Post");
const igReel=destination("Instagram","Reel"),igStory=destination("Instagram","Story");
const ttVideo=destination("TikTok","Video Draft"),ytShort=destination("YouTube","Short");
const ttPhoto=destination("TikTok","Multi-Photo");
function committed(id,profile,items){
  return {id,output_plan_status:"Ready",output_plan:{items},idea_candidates:{content_profile_id:profile},
    production_request_outputs:[...items.map((d,i)=>({...d,id:id+i,enabled:true,platform_output_id:null})),
      {...destination("Facebook","Story"),id:id+"off",enabled:false,platform_output_id:null}]};
}
test("three exact committed Ready families reserve their nine real destinations, not eighteen",()=>{
  const pending=[committed("buckingham","p1",[igCarousel,fbGallery]),
    committed("runyon","p2",[igReel,igStory,ttVideo,ytShort]),
    committed("coney","p3",[igCarousel,fbGallery,ttPhoto])];
  const pressure=evaluateProductionPressure(rows(0,1),"p1",enforce);
  const result=evaluateCommittedPressure(pressure,pending,enforce,"p1");
  assert.equal(result.verifiedCommittedFamilies,3);
  assert.equal(result.committedBudget,9);
  assert.equal(result.committedProfileBudget,2);
  assert.equal(result.effectiveGlobal,10);
  assert.equal(result.effectiveProfile,2);
  assert.equal(result.defer,false);
  const more=[...pending,committed("another","p1",[igCarousel,fbGallery,ttPhoto])];
  assert.equal(evaluateCommittedPressure(pressure,more,enforce,"p1").reason,"committed_profile_production_pressure");
  assert.equal(evaluateCommittedPressure(evaluateProductionPressure(rows(0,6),"p1",enforce),pending,enforce,"p1").reason,"committed_production_pressure");
});
test("stale, partial, duplicate, unknown or already linked plans never reduce the reserve",()=>{
  const pressure=evaluateProductionPressure(rows(0),"p1",enforce);
  const good=committed("a","p1",[igCarousel,fbGallery]);
  const variants=[
    {...good,output_plan_status:"Draft"},
    {...good,output_plan:null},
    {...good,production_request_outputs:null},
    {...good,production_request_outputs:good.production_request_outputs.slice(0,1)},
    {...good,output_plan:{items:[igCarousel,igCarousel]}},
    {...good,production_request_outputs:[...good.production_request_outputs,good.production_request_outputs[0]]},
    {...good,production_request_outputs:good.production_request_outputs.map(x=>({...x,platform_output_id:"linked"}))},
    {...good,production_request_outputs:good.production_request_outputs.map(x=>({...x,enabled:"true"}))},
    {...good,output_plan:{items:[igCarousel,ttPhoto]}},
  ];
  for(const row of variants){
    const r=evaluateCommittedPressure(pressure,[row],enforce,"p1");
    assert.equal(r.verifiedCommittedFamilies,0);
    assert.equal(r.committedBudget,6);
  }
  const larger=committed("big","p2",[igCarousel,fbGallery,igReel,igStory,ttVideo,ytShort,ttPhoto]);
  assert.equal(evaluateCommittedPressure(pressure,[larger],enforce,"p1").committedBudget,7);
  assert.equal(evaluateCommittedPressure(pressure,[{...larger,output_plan_status:"Draft"}],enforce,"p1").committedBudget,7);
});


test("existing pressure receipt uses identical query paths and decision, no new scan or admission change",async()=>{
 const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),primary=uuid(99);
 const plan={id:uuid(1),idea_candidates:{content_profile_id:primary},output_plan_status:'Ready',output_plan:{items:[{platform:'YouTube',output_type:'Short'}]},production_request_outputs:[{id:uuid(2),platform:'YouTube',output_type:'Short',enabled:true,platform_output_id:null}]};
 const calls=[];const read=async path=>{calls.push(path);return path.startsWith('content_profiles?')?[{id:primary}]:path.startsWith('production_requests?')?[asPressureRow(plan)]:[]};
 const before=await readProductionPressure({},'recProfile',read);let observed;const first=calls.splice(0);
 const after=await readProductionPressure({},'recProfile',read,{observePending:r=>{observed=r;}});
 assert.deepEqual(before,after);assert.deepEqual(first,calls);assert.equal(calls.length,3);
 assert.deepEqual(observed.families,[{requestId:uuid(1),profileUuid:primary,reservedDestinations:1,verifiedPlan:true}]);assert.equal(observed.complete,true);
 assert.equal(committedPressureObservation(Array.from({length:21},(_,i)=>({...plan,id:uuid(i+100)})),enforce).complete,false);
 assert.equal(committedPressureObservation([{...plan,id:'bad'}],enforce),null);
 const afterThrow=await readProductionPressure({},'recProfile',read,{observePending:()=>{throw Error('telemetry unavailable');}});assert.deepEqual(afterThrow,before);
});

test("exact existing ready drafts use actual destinations, preserving global/profile caps and submitted reservations",async()=>{
  const ref="rec00000000000001";
  const plan=[igReel,igStory,ttVideo,ytShort];
  const draft={...committed("draft","p1",plan),airtable_record_id:ref,request_status:"Draft",production_notes:"origin=autonomous",
    production_job:{},promoted_content_item_id:null,master_asset_status:"Ready",variant_status:"Ready",
    idea_candidates:{content_profile_id:"p1",production_mode:"automatic",production_source:"idea",status:"Generated"}};
  const expected={recordId:ref,expectedPlan:plan};
  const pending=[committed("submitted","p2",[igReel,igStory,ttVideo,ytShort])];
  let inventory=rows(2,10),returned=draft;const paths=[];
  const read=async path=>{paths.push(path);return path.startsWith("content_profiles?")?[{id:"p1"}]:
    path.includes("airtable_record_id=eq."+ref)?[asPressureRow(returned)]:path.startsWith("production_requests?")?pending.map(asPressureRow):inventory;};
  // Actual live shape: 12 unfinished + 4 committed + 4 exact draft = 20.
  // Speculative six-output reserve would unnecessarily defer it at 22.
  const normal=await readProductionPressure({},"recProfile",read);
  assert.equal(normal.defer,true);assert.equal(normal.admissionReserve,6);
  const exact=await readProductionPressure({},"recProfile",read,{readyDraft:expected});
  assert.equal(exact.readyDraftReservationVerified,true);assert.equal(exact.admissionReserve,4);
  assert.equal(exact.effectiveGlobal,16);assert.equal(exact.defer,false);
  assert.ok(paths.some(p=>p.includes("airtable_record_id=eq."+ref)&&p.endsWith("&limit=2")));
  // Same hard cap: one more physical output defers.
  inventory=rows(2,11);
  assert.equal((await readProductionPressure({},"recProfile",read,{readyDraft:expected})).defer,true);
  inventory=rows(7,5);
  assert.equal((await readProductionPressure({},"recProfile",read,{readyDraft:expected})).reason,"profile_production_pressure");
  inventory=rows(2,10);
  for(const patch of [{request_status:"Submitted"},{promoted_content_item_id:"linked"},{production_job:{step:"stamp"}},
    {master_asset_status:"Waiting"},{variant_status:"Waiting"},{production_notes:"origin=prepare-to-review"},
    {idea_candidates:{...draft.idea_candidates,production_mode:"manual"}},{idea_candidates:{...draft.idea_candidates,content_profile_id:"p2"}},
    {idea_candidates:{...draft.idea_candidates,status:"On Hold"}},{output_plan_status:"Draft"},{production_request_outputs:[]},
    {production_request_outputs:draft.production_request_outputs.map(x=>({...x,platform_output_id:"linked"}))}]){
      returned={...draft,...patch};const result=await readProductionPressure({},"recProfile",read,{readyDraft:expected});
      assert.equal(result.readyDraftReservationVerified,false);assert.equal(result.defer,true);
  }
  returned=draft;
  assert.equal((await readProductionPressure({},"recProfile",read,{readyDraft:{...expected,expectedPlan:[igReel]}})).defer,true);
  const big={...draft,...committed("big","p1",[igCarousel,fbGallery,igReel,igStory,ttVideo,ytShort,ttPhoto]),idea_candidates:draft.idea_candidates};
  assert.deepEqual(exactReadyDraftReservation(big,"p1",{...expected,expectedPlan:big.output_plan.items},enforce),{count:7,verified:true});
  const missing=await readProductionPressure({},"recProfile",async p=>p.startsWith("content_profiles?")?[{id:"p1"}]:[],{readyDraft:expected});
  assert.equal(missing.known,false);assert.equal(missing.defer,true);
});

test("#5098 pressure transfers only scalar destinations, preserves exact receipt and rejects omitted alias",async()=>{
 const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),profile=uuid(9);
 const row={...committed(uuid(1),profile,[igCarousel]),output_plan:{items:[{...igCarousel,manifest:'m'.repeat(131072)}],unrelated:"x".repeat(131072)}};
 const projected=asPressureRow(row);
 const calls=[];let wire=projected,observed;
 const read=async path=>{calls.push(path);return path.startsWith("content_profiles?")?[{id:profile}]:path.startsWith("production_requests?")?[wire]:[]};
 const result=await readProductionPressure({},'recProfile',read,{observePending:r=>{observed=r;}});
 assert.equal(calls.length,3);assert.match(calls[2],/pressure_plan:studio_pressure_plan_5098/);
 assert.doesNotMatch(calls[2],/,output_plan,/);
 assert.equal(result.defer,false);assert.equal(result.committedBudget,1);
 assert.equal(observed.families[0].verifiedPlan,true);
 assert.ok(JSON.stringify(row).length-JSON.stringify(projected).length>260000);
 // Unknown/missing projection cannot be mistaken for a real empty plan.
 wire={id:row.id,idea_candidates:row.idea_candidates};
 const missing=await readProductionPressure({},'recProfile',read);
 assert.equal(missing.known,false);assert.equal(missing.defer,true);
 wire={...projected,pressure_plan:{schema:1,count:0,items:null,job_empty:true}};
 const malformed=await readProductionPressure({},'recProfile',read);
 assert.equal(malformed.committedBudget,6);assert.equal(malformed.verifiedCommittedFamilies,0);
});

test("#5098 concurrent per-dispatch pressure calls share only identical in-flight inventory GETs",async()=>{
  const calls=[];
  const read=createProductionPressureReadCoalescer(async path=>{
    calls.push(path);
    await new Promise(resolve=>setImmediate(resolve));
    if(path.startsWith("content_profiles?"))return [{id:path.includes("recProfileA")?"p1":"p2"}];
    if(path.startsWith("platform_outputs?"))return rows(5,0);
    if(path.startsWith("production_requests?"))return [];
    throw Error("unexpected query");
  });
  const [a,b]=await Promise.all([readProductionPressure({}, "recProfileA", read),readProductionPressure({}, "recProfileB", read)]);
  assert.equal(a.reason,"profile_production_pressure");
  assert.equal(b.defer,false);
  assert.equal(calls.filter(x=>x.startsWith("content_profiles?")).length,2);
  assert.equal(calls.filter(x=>x.startsWith("platform_outputs?")).length,1);
  assert.equal(calls.filter(x=>x.startsWith("production_requests?")).length,1);
  // Fresh sequential invocation, even with the same wrapper, cannot reuse stale data.
  await readProductionPressure({}, "recProfileB",read);
  assert.equal(calls.filter(x=>x.startsWith("platform_outputs?")).length,2);
  assert.equal(calls.filter(x=>x.startsWith("production_requests?")).length,2);
});
test("#5098 shared inventory failure is not cached, widened, or retried", async()=>{
  let calls=0;
  const path="platform_outputs?select=content_profile_id&limit=21";
  const read=createProductionPressureReadCoalescer(async()=>{calls++;throw Error("transient");});
  const pair=await Promise.allSettled([read(path),read(path)]);
  assert.equal(calls,1);assert.ok(pair.every(x=>x.status==="rejected"));
  await assert.rejects(read(path),/transient/);assert.equal(calls,2);
});

 test("#5098 compact pressure projection preserves over-limit counts and rejects forged partial summaries",async()=>{
 const profile="p1", huge=committed("overflow",profile,Array.from({length:33},(_,i)=>destination("x",String(i))));
 let wire=asPressureRow(huge);
 const read=async p=>p.startsWith("content_profiles?")?[{id:profile}]:p.startsWith("production_requests?")?[wire]:[];
 const r=await readProductionPressure({},"recProfile",read);
 assert.equal(r.known,true);assert.equal(r.committedBudget,33);assert.equal(r.verifiedCommittedFamilies,0);assert.equal(r.defer,true);
 for(const p of [{schema:1,count:5,items:null,job_empty:true},{schema:1,count:2,items:[igCarousel],job_empty:true},{schema:1,count:1,items:[{...igCarousel,manifest:"extra"}],job_empty:true}]){
  wire={...wire,pressure_plan:p};const result=await readProductionPressure({},"recProfile",read);assert.equal(result.known,false);assert.equal(result.defer,true);
 }
});
