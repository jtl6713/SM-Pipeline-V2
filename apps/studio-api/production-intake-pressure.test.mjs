import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
const uuidForLabel=value=>{
  if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value))return value;
  const x=createHash("sha256").update(value).digest("hex");
  return [x.slice(0,8),x.slice(8,12),x.slice(12,16),x.slice(16,20),x.slice(20,32)].join("-");
};
const P1=uuidForLabel("p1"),P2=uuidForLabel("p2"),P3=uuidForLabel("p3");
const pendingIdentity=(id,profile=P2)=>({id:uuidForLabel(id),idea_candidates:{content_profile_id:profile}});
import {createProductionPressureReadCoalescer,productionPressureConfig,evaluateProductionPressure,readProductionPressure,ordinaryDraftPressureCandidate,evaluateCommittedPressure,committedPressureObservation,exactReadyDraftReservation} from "./production-intake-pressure.mjs";
const asPressureRow=({output_plan,production_job,...rest})=>{
 const items=output_plan?.items, count=Array.isArray(items)?items.length:0;
 const scalar=v=>typeof v==="string"&&Buffer.byteLength(v)<=64?v:null;
 return {...rest,pressure_plan:{schema:1,count,job_empty:production_job==null||
  (!!production_job&&typeof production_job==="object"&&!Array.isArray(production_job)&&!Object.keys(production_job).length),
  items:Array.isArray(items)&&count<=32?items.map(i=>({platform:scalar(i?.platform),output_type:scalar(i?.output_type)})):null}};
};
const rows=(a,b=0)=>[...Array.from({length:a},()=>({content_profile_id:P1})),...Array.from({length:b},()=>({content_profile_id:P2}))];
const enforce=productionPressureConfig({STUDIO_4632_BACKPRESSURE_MODE:"enforce"});
test("pressure is configurable and enforces by default",()=>{
  assert.equal(productionPressureConfig().mode,"enforce");
  assert.equal(productionPressureConfig({STUDIO_4632_BACKPRESSURE_MODE:"invalid"}).mode,"enforce");
  assert.equal(evaluateProductionPressure(rows(21),P1,productionPressureConfig({STUDIO_4632_BACKPRESSURE_MODE:"observe"})).defer,false);
  assert.equal(evaluateProductionPressure(rows(5),P1,enforce).reason,"profile_production_pressure");
  assert.equal(evaluateProductionPressure(rows(21),P1,enforce).defer,true);
  assert.equal(evaluateProductionPressure(rows(21),P2,enforce).defer,true);
  assert.equal(evaluateProductionPressure(rows(20,20),P1,enforce).defer,true);
  assert.equal(evaluateProductionPressure(rows(20,21),P1,enforce).reason,"global_production_pressure");
  assert.equal(evaluateProductionPressure(rows(4,10),P1,enforce).defer,false);
  assert.equal(evaluateProductionPressure(rows(4,11),P1,enforce).reason,"global_production_pressure");
  assert.equal(evaluateProductionPressure(rows(5,9),P1,enforce).reason,"profile_production_pressure");
  assert.equal(evaluateProductionPressure(rows(0,0),P1,enforce).defer,false);
  assert.equal(evaluateProductionPressure(rows(4,10),P1,enforce).projectedGlobal,20);
  assert.equal(productionPressureConfig({STUDIO_4632_GLOBAL_UNFINISHED_LIMIT:"55"}).globalLimit,55);
});
test("pressure is bounded and reopens when active inventory drains",async()=>{
  const queries=[];let n=21;
  const read=async path=>{queries.push(path);return path.startsWith("content_profiles?")?[{id:P1}]:path.startsWith("production_requests?")?[]:rows(n);};
  const env={STUDIO_4632_BACKPRESSURE_MODE:"enforce"};
  assert.equal((await readProductionPressure(env,"recProfile",read)).defer,true);
  assert.match(queries[1],/limit=29/);
  assert.match(queries[1],/do_not_publish=eq.false/);
  assert.match(queries[1],/output_caption.is.null/);
  assert.doesNotMatch(queries[1],/render_status\.not\.in/);
  n=4;
  assert.equal((await readProductionPressure(env,"recProfile",read)).defer,false);
});
test("only families that moved in the last six hours use capacity",async()=>{
  const paths=[],read=async path=>{paths.push(path);return path.startsWith("content_profiles?")?[{id:P1}]:[];};
  const nowMs=Date.parse("2026-12-27T18:03:00Z");
  assert.equal((await readProductionPressure({},"recProfile",read,{nowMs})).defer,false);
  // Inner joins: without them a filtered embed would keep the parked output.
  assert.match(paths[1],/parent:content_items!inner\(.*_fkey!inner\(id,/);
  assert.match(paths[1],/&parent\.producer\.or=\(updated_at\.gte\.2026-12-27T12%3A00%3A00Z,production_job->>updated_at\.gte\.2026-12-27T12%3A00%3A00Z\)&/);
  await readProductionPressure({},"recProfile",read,{nowMs:nowMs+60000});
  assert.equal(paths[1],paths[4]);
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
  const pressure=evaluateProductionPressure(rows(0),P1,enforce);
  const pending=[pendingIdentity("a"),pendingIdentity("b"),pendingIdentity("c")];
  const result=evaluateCommittedPressure(pressure,pending,enforce);
  assert.equal(result.reason,"committed_production_pressure");
  assert.equal(result.defer,true);
  assert.equal(result.committedBudget,18);
  assert.equal(evaluateCommittedPressure(pressure,pending.slice(0,2),enforce).defer,false);
  assert.equal(evaluateCommittedPressure(pressure,null,enforce).defer,true);
  assert.equal(evaluateCommittedPressure(pressure,[pendingIdentity("a"),pendingIdentity("a")],enforce).known,false);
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
  let pending=[pendingIdentity("a"),pendingIdentity("b"),pendingIdentity("c")],paths=[];
  const read=async path=>{paths.push(path);return path.startsWith("content_profiles?")?[{id:P1}]:path.startsWith("production_requests?")?pending.map(asPressureRow):[];};
  assert.equal((await readProductionPressure({},"recProfile",read)).reason,"committed_production_pressure");
  assert.match(paths[2],/request_status=eq.Submitted/);
  assert.match(paths[2],/promoted_content_item_id=is.null/);
  assert.match(paths[2],/limit=21/);
  assert.match(paths[2],/production_request_outputs\(id,platform,output_type,enabled,platform_output_id,content_item_id\)/);
  pending=[];
  assert.equal((await readProductionPressure({},"recProfile",read)).defer,false);
});

const destination=(platform,output_type)=>({platform,output_type});
const igCarousel=destination("Instagram","Carousel"),fbGallery=destination("Facebook","Multi-Image Post");
const igReel=destination("Instagram","Reel"),igStory=destination("Instagram","Story");
const ttVideo=destination("TikTok","Video Draft"),ytShort=destination("YouTube","Short");
const ttPhoto=destination("TikTok","Multi-Photo");
function committed(id,profile,items){
  return {id:uuidForLabel(id),output_plan_status:"Ready",output_plan:{items},idea_candidates:{content_profile_id:profile},
    production_request_outputs:[...items.map((d,i)=>({...d,id:id+i,enabled:true,platform_output_id:null})),
      {...destination("Facebook","Story"),id:id+"off",enabled:false,platform_output_id:null}]};
}
test("three exact committed Ready families reserve their nine real destinations, not eighteen",()=>{
  const pending=[committed("buckingham",P1,[igCarousel,fbGallery]),
    committed("runyon",P2,[igReel,igStory,ttVideo,ytShort]),
    committed("coney",P3,[igCarousel,fbGallery,ttPhoto])];
  const pressure=evaluateProductionPressure(rows(0,1),P1,enforce);
  const result=evaluateCommittedPressure(pressure,pending,enforce,P1);
  assert.equal(result.verifiedCommittedFamilies,3);
  assert.equal(result.committedBudget,9);
  assert.equal(result.committedProfileBudget,2);
  assert.equal(result.effectiveGlobal,10);
  assert.equal(result.effectiveProfile,2);
  assert.equal(result.defer,false);
  const more=[...pending,committed("another",P1,[igCarousel,fbGallery,ttPhoto])];
  assert.equal(evaluateCommittedPressure(pressure,more,enforce,P1).reason,"committed_profile_production_pressure");
  assert.equal(evaluateCommittedPressure(evaluateProductionPressure(rows(0,6),P1,enforce),pending,enforce,P1).reason,"committed_production_pressure");
});
test("stale, partial, duplicate, unknown or already linked plans never reduce the reserve",()=>{
  const pressure=evaluateProductionPressure(rows(0),P1,enforce);
  const good=committed("a",P1,[igCarousel,fbGallery]);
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
    const r=evaluateCommittedPressure(pressure,[row],enforce,P1);
    assert.equal(r.verifiedCommittedFamilies,0);
    assert.equal(r.committedBudget,6);
  }
  const larger=committed("big",P2,[igCarousel,fbGallery,igReel,igStory,ttVideo,ytShort,ttPhoto]);
  assert.equal(evaluateCommittedPressure(pressure,[larger],enforce,P1).committedBudget,7);
  assert.equal(evaluateCommittedPressure(pressure,[{...larger,output_plan_status:"Draft"}],enforce,P1).committedBudget,7);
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
  const draft={...committed("draft",P1,plan),airtable_record_id:ref,request_status:"Draft",production_notes:"origin=autonomous",
    production_job:{},promoted_content_item_id:null,master_asset_status:"Ready",variant_status:"Ready",
    idea_candidates:{content_profile_id:P1,production_mode:"automatic",production_source:"idea",status:"Generated"}};
  const expected={recordId:ref,expectedPlan:plan};
  const pending=[committed("submitted",P2,[igReel,igStory,ttVideo,ytShort])];
  let inventory=rows(2,10),returned=draft;const paths=[];
  const read=async path=>{paths.push(path);return path.startsWith("content_profiles?")?[{id:P1}]:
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
    {idea_candidates:{...draft.idea_candidates,production_mode:"manual"}},{idea_candidates:{...draft.idea_candidates,content_profile_id:P2}},
    {idea_candidates:{...draft.idea_candidates,status:"On Hold"}},{output_plan_status:"Draft"},{production_request_outputs:[]},
    {production_request_outputs:draft.production_request_outputs.map(x=>({...x,platform_output_id:"linked"}))}]){
      returned={...draft,...patch};const result=await readProductionPressure({},"recProfile",read,{readyDraft:expected});
      assert.equal(result.readyDraftReservationVerified,false);assert.equal(result.defer,true);
  }
  returned=draft;
  assert.equal((await readProductionPressure({},"recProfile",read,{readyDraft:{...expected,expectedPlan:[igReel]}})).defer,true);
  const big={...draft,...committed("big",P1,[igCarousel,fbGallery,igReel,igStory,ttVideo,ytShort,ttPhoto]),idea_candidates:draft.idea_candidates};
  assert.deepEqual(exactReadyDraftReservation(big,P1,{...expected,expectedPlan:big.output_plan.items},enforce),{count:7,verified:true});
  const missing=await readProductionPressure({},"recProfile",async p=>p.startsWith("content_profiles?")?[{id:P1}]:[],{readyDraft:expected});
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
    if(path.startsWith("content_profiles?"))return [{id:path.includes("recProfileA")?P1:P2}];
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
 const profile=P1, huge=committed("overflow",profile,Array.from({length:33},(_,i)=>destination("x",String(i))));
 let wire=asPressureRow(huge);
 const read=async p=>p.startsWith("content_profiles?")?[{id:profile}]:p.startsWith("production_requests?")?[wire]:[];
 const r=await readProductionPressure({},"recProfile",read);
 assert.equal(r.known,true);assert.equal(r.committedBudget,33);assert.equal(r.verifiedCommittedFamilies,0);assert.equal(r.defer,true);
 for(const p of [{schema:1,count:5,items:null,job_empty:true},{schema:1,count:2,items:[igCarousel],job_empty:true},{schema:1,count:1,items:[{...igCarousel,manifest:"extra"}],job_empty:true}]){
  wire={...wire,pressure_plan:p};const result=await readProductionPressure({},"recProfile",read);assert.equal(result.known,false);assert.equal(result.defer,true);
 }
});


test("#5098 missing or malformed canonical family identity cannot be miscounted as another profile",async()=>{
  const six=[igCarousel,fbGallery,igReel,igStory,ttVideo,ytShort];
  const same=committed("six",P1,six), different=committed("six",P2,six);
  let pending=asPressureRow(same), physical=[], profile=P1, witnessed=0;
  const calls=[];
  const read=async path=>{
    calls.push(path);
    if(path.startsWith("content_profiles?"))return [{id:profile}];
    if(path.startsWith("platform_outputs?"))return physical;
    if(path.startsWith("production_requests?"))return [pending];
    throw Error("unexpected query");
  };
  const decide=env=>readProductionPressure(env,"recProfile",read,{observePending:()=>{witnessed++;}});
  assert.equal((await decide({})).reason,"committed_profile_production_pressure");
  const selectorPaths=calls.splice(0);
  assert.equal(selectorPaths.length,3);
  pending=asPressureRow(different);
  const other=await decide({});
  assert.equal(other.known,true);assert.equal(other.defer,false);assert.equal(other.committedProfileBudget,0);
  assert.deepEqual(calls.splice(0),selectorPaths);
  const before=witnessed;
  for(const bad of [
    {...same,idea_candidates:null},{...same,idea_candidates:undefined},
    {...same,idea_candidates:{}},{...same,idea_candidates:{content_profile_id:null}},
    {...same,idea_candidates:{content_profile_id:"bad-profile"}},
    {...same,idea_candidates:{content_profile_id:[P1]}},{...same,id:"bad-request"},
  ]){
    pending=asPressureRow(bad);
    const denied=await decide({});
    assert.equal(denied.known,false);assert.equal(denied.defer,true);
    assert.equal(denied.reason,"production_inventory_unavailable");
    assert.equal(committedPressureObservation([bad],enforce),null);
    assert.deepEqual(calls.splice(0),selectorPaths);
  }
  assert.equal(witnessed,before);
  const observed=await decide({STUDIO_4632_BACKPRESSURE_MODE:"observe"});
  assert.equal(observed.known,false);assert.equal(observed.defer,false);
  assert.deepEqual(calls.splice(0),selectorPaths);
  // Fresh valid observations resume ordinary admission; no retained denial.
  pending=asPressureRow(different);
  assert.equal((await decide({})).defer,false);
  assert.deepEqual(calls.splice(0),selectorPaths);
  // Unknown physical inventory and candidate profile fail before more reads.
  physical=[{content_profile_id:"bad-profile"}];
  assert.equal((await decide({})).known,false);assert.equal(calls.splice(0).length,2);
  physical=[];profile="bad-profile";
  assert.equal((await decide({})).known,false);assert.equal(calls.splice(0).length,1);
});

test("count only exact partially materialized links already in the physical inventory",async()=>{
 const family=committed("family",P1,[ttVideo,ytShort,igReel,igStory]);
 const physical=[ttVideo,ytShort].map((d,i)=>({content_profile_id:P1,id:uuidForLabel("output"+i),
   parent:{request:family.id},platform:d.platform,studio_output_type:d.output_type}));
 family.production_request_outputs.forEach((r,i)=>{r.id=uuidForLabel("route"+i);r.platform_output_id=physical[i]?.id??null});
 const run=async (inventory,request=family)=>{
   const paths=[];let observed;
   const res=await readProductionPressure({},"recProfile",async path=>{
     paths.push(path);
     if(path.startsWith("content_profiles?"))return [{id:P1}];
     if(path.startsWith("platform_outputs?"))return inventory;
     return [asPressureRow(request)];
   },{observePending:value=>{observed=value}});
   assert.equal(paths.length,3);
   assert.match(paths[1],/parent:content_items!inner\(request:production_request_id,producer:production_requests!content_items_production_request_id_fkey!inner\(id,request_status,step:production_job->>step\)\)/);
   assert.equal(observed.families[0].reservedDestinations,res.committedBudget);
   return res;
 };
 const ok=await run(physical);
 assert.equal(ok.global,2);
 assert.equal(ok.committedBudget,2);
 assert.equal(ok.effectiveGlobal,4);
 assert.equal(ok.effectiveProfile,4);
 assert.equal(ok.defer,false);
 for(const patch of [{content_profile_id:P2},{parent:{request:P3}},{id:P2},{platform:"Facebook"},{studio_output_type:"Story"}]){
   assert.equal((await run([{...physical[0],...patch},physical[1]])).committedBudget,6);
 }
 for(const set of [[],physical.slice(1),[...physical,physical[0]]])assert.equal((await run(set)).committedBudget,6);
 const duplicate=structuredClone(family);
 duplicate.production_request_outputs[1].platform_output_id=physical[0].id;
 assert.equal((await run(physical,duplicate)).committedBudget,6);
 const busy=await run([...physical,...Array.from({length:12},(_,i)=>({id:uuidForLabel("busy"+i),content_profile_id:P2}))]);
 assert.equal(busy.defer,true);
});

test("#4874 native preparation reserves primaries and possible extras without new reads or promotion authority",async()=>{
 const selection={content_type:"Photo Set",ids:["recReadyImg000001","recReadyImg000002"],platforms:["Instagram","Facebook","TikTok"]};
 const check=async (validatedSelection,n=17,pending=[])=>{
   let calls=0;
   const result=await readProductionPressure({},"recProfile",async path=>{
     calls++;
     if(path.startsWith("content_profiles?"))return [{id:P1}];
     if(path.startsWith("platform_outputs?"))return rows(0,n);
     if(path.startsWith("production_requests?"))return pending;
     throw Error(path);
   },{validatedSelection});
   assert.equal(calls,3);
   return result;
 };
 assert.equal((await check(selection)).defer,false);
 assert.equal((await check(selection,18)).defer,true);
 assert.equal((await check(selection,17,[asPressureRow(pendingIdentity("reserved"))])).defer,true);
 const feed={...selection,content_type:"Feed Post"};
 assert.equal((await check(feed,15)).admissionReserve,5);
 assert.equal((await check(feed,15)).defer,false);
 assert.equal((await check(feed,16)).defer,true);
 for(const bad of [undefined,{...selection,ids:[]},{...selection,request_id:"existing"},
   {...selection,platforms:["TikTok","TikTok"]},{...selection,content_type:"Video"}])
   assert.equal((await check(bad)).defer,true);
});

test("#4874 separate only positively idle exceptions on a complete inventory, without extra requests",async()=>{
 const request=uuidForLabel("request"), parent={request,producer:{id:request,request_status:"Promoted",step:"escalated"}};
 const idle={id:uuidForLabel("idle"),content_profile_id:P1,output_status:"In Production",parent,
   remotion_job_id:null,open_claims:[],render_status:"Native Photo Route"};
 const run=async (patch={},count=14)=>{
   const calls=[];
   const result=await readProductionPressure({},"recProfile",async path=>{
     calls.push(path);
     if(path.startsWith("content_profiles?"))return [{id:P1}];
     if(path.startsWith("platform_outputs?"))return [...rows(0,count).map((r,i)=>({...r,id:uuidForLabel("active"+i)})),{...idle,...patch}];
     return [];
   });
   assert.equal(calls.length,3);
   assert.match(calls[1],/open_claims.state=in\.\(claimed,attached\)/);
   assert.doesNotMatch(calls[1],/select=\*|error_messages|production_job,/);
   return result;
 };
 const r=await run();
 assert.equal(r.defer,false);assert.equal(r.unfinished,15);assert.equal(r.global,14);
 assert.equal(r.idleExceptions,1);assert.equal(r.profile,0);
 assert.equal((await run({render_status:"Blocked",parent:{request,producer:{...parent.producer,step:"render"}}})).defer,false);
 for(const patch of [{remotion_job_id:"bound"},{open_claims:[{state:"attached"}]},{open_claims:[{state:"claimed"}]},
   {open_claims:null},{parent:null},{parent:{...parent,request:uuidForLabel("other")}},
   {parent:{request,producer:{...parent.producer,request_status:"Submitted"}}},
   {parent:{request,producer:{...parent.producer,step:"render"}}},{render_status:"Rendering"},
   {render_status:"Waiting in Render Queue"},{id:uuidForLabel("active0")},{output_status:"Ready for Review"}])
    assert.equal((await run(patch)).defer,true);
 assert.equal((await run({},28)).idleExceptions,0);
});

test("#4874 cap the idle allowance even with a larger inactive backlog",async()=>{
 const request=uuidForLabel("owner");
 const sample=Array.from({length:10},(_,i)=>({id:uuidForLabel("blocked"+i),content_profile_id:P1,
   output_status:"In Production",render_status:"Blocked",remotion_job_id:null,open_claims:[],
   parent:{request,producer:{id:request,request_status:"Promoted",step:"render"}}}));
 const r=await readProductionPressure({},"recProfile",async path=>path.startsWith("content_profiles?")?[{id:P1}]:
   path.startsWith("platform_outputs?")?sample:[]);
 assert.equal(r.idleExceptions,8);assert.equal(r.profile,2);assert.equal(r.global,2);
});

test("#4874 a single pre-incident stranded stamp retains global capacity and immediately counts again on progress",()=>{
 const items=["Instagram","Facebook","TikTok","YouTube"].map(platform=>({platform,output_type:"Video"}));
 const family={id:P2,request_status:"Submitted",promoted_content_item_id:null,parents:[],step:"stamp",
   stamp_at:"2026-12-17T17:09:50Z",route:"uploaded:photo_sequence",detail:"Waiting for complete committed platform destination handoff",
   idea_candidates:{content_profile_id:P1,status:"Generated",production_mode:"automatic",production_source:"idea",parent_ref:null},
   output_plan_status:"Ready",output_plan:{items},production_request_outputs:items.map((x,i)=>({...x,id:uuidForLabel("link"+i),enabled:true,content_item_id:null,platform_output_id:null}))};
 const run=(row,b=1)=>evaluateCommittedPressure(evaluateProductionPressure(rows(5,b),P1,enforce,5),[row],enforce,P1);
 const ok=run(family);assert.equal(ok.defer,false);assert.equal(ok.strandedProfileBudget,4);
 assert.equal(ok.effectiveGlobal,10);assert.equal(ok.effectiveProfile,5);
 assert.equal(run(family,7).defer,true);
 for(const patch of [{parents:[{id:P3}]},{parents:null},{stamp_at:"2026-12-20T00:00:00Z"},{step:"render"},
    {idea_candidates:{...family.idea_candidates,status:"Approved"}},{promoted_content_item_id:P3},
    {production_request_outputs:family.production_request_outputs.map(o=>({...o,content_item_id:P3}))}])
    assert.equal(run({...family,...patch}).defer,true);
});
