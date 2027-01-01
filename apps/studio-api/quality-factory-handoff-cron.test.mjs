import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {
  shouldRunQualityFactoryHandoffCron,
  qualityFactoryHandoffCronReceipt,
  runQualityFactoryHandoffCron,
} from "./quality-factory-handoff-cron.mjs";

const cfg={cron:"* * * * *",source:"supabase",configured:true,disabled:false};
test("staggered read-only handoff Cron only admits 5-minute bounded cadence",()=>{
  const accepted=[];
  for(let minute=0;minute<60;minute++)
    if(shouldRunQualityFactoryHandoffCron({...cfg,minute}))accepted.push(minute);
  assert.deepEqual(accepted,[2,7,12,17,22,27,32,37,42,47,52,57]);
  for(const negative of [
    {...cfg,minute:2,source:"airtable"},
    {...cfg,minute:2,configured:false},
    {...cfg,minute:2,disabled:true},
    {...cfg,minute:2,cron:"0 * * * *"},
    {...cfg,minute:-1},
    {...cfg,minute:60},
    {...cfg,minute:"2"},
  ])assert.equal(shouldRunQualityFactoryHandoffCron(negative),false);
});

test("cron reads only bounded canonical plans/outputs, records actionable signature, no publication",async()=>{
  const contentId="11111111-1111-4111-8111-111111111111";
  const pr={airtable_record_id:"recR4EQcshFZ4fNL0",promoted_content_item_id:contentId,
    request_status:"Promoted",output_plan:{items:[
      {platform:"Instagram",output_type:"Reel"},
      {platform:"YouTube",output_type:"Short"},
    ]},production_job:{step:"done"}};
  const calls=[],logs=[];
  const receipt=await runQualityFactoryHandoffCron({
    read:async path=>{
      calls.push(path);
      assert.ok(path.startsWith("production_requests?") || path.startsWith("platform_outputs?"),"only canonical read-only table URLs allowed");
      return calls.length===1?[pr]:[];
    },logger:entry=>logs.push(entry),
  });
  assert.equal(calls.length,2);
  assert.ok(calls[0].includes("limit=4"));
  assert.ok(calls[1].includes("&limit=193"));
  assert.equal(receipt.status,"checked");
  assert.equal(receipt.scanned,1);
  assert.equal(receipt.repair_required,1);
  assert.equal(receipt.finding_count,2);
  assert.deepEqual(receipt.stages,["fanout"]);
  assert.equal(receipt.publish_actions,0);
  assert.equal(receipt.schedule_actions,0);
  assert.equal(receipt.approval_actions,0);
  assert.deepEqual(logs,[receipt]);
  // Output of the cron is a fixed key whitelist; neither URLs nor captions
  // can be accidentally included by a future diagnostic extension.
  assert.deepEqual(Object.keys(receipt).sort(),[
    "approval_actions","checked_at","finding_count","publish_actions",
    "repair_required","scanned","schedule_actions","signature","stages",
    "status","story_preview_verification","verification_required",
  ].sort());
  assert.deepEqual(receipt.story_preview_verification,{status:"no_candidate"});
});

test("incomplete Supabase reads fail closed instead of claiming zero incidents",async()=>{
  const q=qualityFactoryHandoffCronReceipt(null);
  assert.equal(q.status,"unavailable");
  assert.equal(q.outcome,"no_clearance_from_missing_evidence");
  const logs=[];
  await assert.rejects(runQualityFactoryHandoffCron({
    read:async()=>null,logger:x=>logs.push(x),
  }),/unavailable/);
  assert.equal(logs.length,0);
});

test("scheduled Worker cron has no producer/approval/publisher side effects in this detector",async()=>{
  const source=await readFile(new URL("./worker.js",import.meta.url),"utf8");
  const from=source.indexOf("// #2853: Proactive, read-only");
  const to=source.indexOf("// #2618: Old R3",from);
  assert.ok(from>=0 && to>from);
  const snippet=source.slice(from,to);
  assert.match(snippet,/shouldRunQualityFactoryHandoffCron/);
  assert.match(snippet,/QUALITY_FACTORY_HANDOFF_CRON_DISABLED/);
  assert.match(snippet,/read: path=>adminHoldSupabaseRest\(env,path\)/);
  assert.match(snippet,/runQualityFactoryHandoffCron\(\{\s*activityBucket:env\.STUDIO_MEDIA/);
  assert.doesNotMatch(snippet,/enqueueStudioProductionJob|fanoutProductionRequestOutputs|PATCH|publishNow|studioPublish|approveOutput/);
});

test("no eligible promoted requests is a real bounded empty sample, not an outage",async()=>{
  const calls=[];
  const receipt=await runQualityFactoryHandoffCron({
    read:async path=>{calls.push(path);return [];},
  });
  assert.equal(calls.length,1,"no output-table scan when zero candidate content IDs");
  assert.equal(receipt.status,"checked");
  assert.equal(receipt.scanned,0);
  assert.equal(receipt.repair_required,0);
  assert.equal(receipt.verification_required,0);
  assert.equal(receipt.publish_actions,0);
});

test("oldest failure: completed Production with no promoted Content owner is investigated, never silently zero",async()=>{
  const p={airtable_record_id:"recOriginalZero111",promoted_content_item_id:null,
    request_status:"Submitted",output_plan:{items:[
      {platform:"Instagram",output_type:"Carousel"},
      {platform:"YouTube",output_type:"Short"},
    ]},production_job:{step:"escalated"}};
  const reads=[];
  const receipt=await runQualityFactoryHandoffCron({
    read:async path=>{reads.push(path);return [p];},
  });
  assert.equal(reads.length,1,"no output enumeration when Content ownership missing");
  assert.equal(receipt.status,"checked");
  assert.equal(receipt.repair_required,1);
  assert.equal(receipt.finding_count,1);
  assert.deepEqual(receipt.stages,["fanout"]);
  assert.equal(receipt.publish_actions,0);
});

test("newly Submitted, still-active promotion is not a false failure",async()=>{
  const p={airtable_record_id:"recRunningProd001",promoted_content_item_id:null,
    request_status:"Submitted",output_plan:{items:[
      {platform:"Facebook",output_type:"Story"},
    ]},production_job:{step:"running"}};
  const result=await runQualityFactoryHandoffCron({
    read:async()=>[p],
  });
  assert.equal(result.status,"checked");
  assert.equal(result.repair_required,0);
  assert.equal(result.finding_count,1,"advisory content owner pending, not an auto repair");
  assert.equal(result.publish_actions,0);
});

test("scheduled repair is opt-in, exact-ID, signature matched and at most one per tick",async()=>{
  const contentId="11111111-1111-4111-8111-111111111111";
  const rec="recFHzU0h4f4mjgrj";
  const pr={airtable_record_id:"recR4EQcshFZ4fNL0",promoted_content_item_id:contentId,
    request_status:"Promoted",output_plan:{items:[{platform:"TikTok",output_type:"Multi-Photo"}]},
    production_job:{step:"done"}};
  const candidate={airtable_record_id:rec,content_item_id:contentId,content_profile_id:"profile",
    output_number:12345,platform:"TikTok",studio_output_type:"Multi-Photo",render_status:"Native Photo Route",
    output_status:"Ready for Review",review_status:"Review Sent",publish_status:"Not Ready",
    auto_publish_enabled:false,do_not_publish:false,tiktok_draft_status:"Waiting for Schedule",
    selected_clip_count:3,output_caption:"Verified media",
    studio_preview_url:"https://media.chicagoshining.com/a.jpg",
    thumbnail_url:"https://media.chicagoshining.com/a.jpg"};
  const read=async path=>path.startsWith("production_requests?")?[pr]:[candidate];
  let actions=0;
  const repair=async report=>{
    actions++;assert.equal(report.findings.length,1);assert.equal(report.findings[0].record_id,rec);
    return {status:"repaired"};
  };
  await runQualityFactoryHandoffCron({read,repair});
  await runQualityFactoryHandoffCron({read,repair,canaryRecordId:"recNotTheTargetABC"});
  assert.equal(actions,0);
  const receipt=await runQualityFactoryHandoffCron({read,repair,canaryRecordId:rec});
  assert.equal(actions,1);
  assert.equal(receipt.repair.status,"repaired");
  assert.equal(receipt.repair.approval_actions,0);
  assert.equal(receipt.repair.schedule_actions,0);
  assert.equal(receipt.repair.publish_actions,0);
  const uncertain=await runQualityFactoryHandoffCron({read,canaryRecordId:rec,repair:async()=>{throw Error("uncertain")}});
  assert.equal(uncertain.repair.status,"unverified");
  assert.equal(uncertain.repair.reason,"repair_requires_reconciliation");
});

test("older exact production canary is detected even outside recent plans",async()=>{
  const rec="rec8I104V9gQmiOxf";
  const candidate={airtable_record_id:rec,output_number:10857,
    content_item_id:"11111111-1111-4111-8111-111111111111",
    platform:"TikTok",studio_output_type:"Multi-Photo",render_status:"Native Photo Route",
    output_status:"Ready for Review",review_status:"Review Sent",publish_status:"Not Ready",
    auto_publish_enabled:false,do_not_publish:false,tiktok_draft_status:"Waiting for Schedule"};
  const calls=[];
  let dispatched=0;
  const result=await runQualityFactoryHandoffCron({
    canaryRecordId:rec,
    read:async path=>{
      calls.push(path);
      if(path.startsWith("production_requests?"))return [];
      assert.match(path,/^platform_outputs\?airtable_record_id=eq\.rec8I104V9gQmiOxf&/);
      assert.match(path,/&limit=2$/);
      return [candidate];
    },
    repair:async report=>{
      dispatched++;
      assert.equal(report.findings.length,1);
      assert.equal(report.findings[0].output_id,10857);
      assert.equal(report.findings[0].reason,"stale_tiktok_waiting_schedule_blocks_review");
      // Current real record is missing protected variant proof; this fixture
      // confirms detection and dispatch, not a successful production mutation.
      return {status:"skipped",reason:"missing_protected_exact_variant_receipt"};
    }
  });
  assert.equal(calls.length,2);
  assert.equal(dispatched,1);
  assert.equal(result.repair.status,"skipped");
  assert.equal(result.repair.output_id,10857);
  for(const rows of [null,[candidate,candidate],[{...candidate,scheduled_post_date:"2026-12-01"}],
    [{...candidate,test_run_id:"synthetic"}],[{...candidate,airtable_record_id:"recOther00000000"}]]){
    const blocked=await runQualityFactoryHandoffCron({
      canaryRecordId:rec,
      read:async path=>path.startsWith("production_requests?")?[]:rows,
      repair:async()=>{throw Error("must never dispatch");}
    });
    assert.notEqual(blocked.repair.reason,"repair_requires_reconciliation");
    assert.notEqual(blocked.repair.status,"repaired");
  }
});


test("exact canary publishes classified admission refusal without raw diagnostic data",async()=>{
 const rec="rec8I104V9gQmiOxf";
 const row={airtable_record_id:rec,output_number:10857,content_item_id:"11111111-1111-4111-8111-111111111111",platform:"TikTok",studio_output_type:"Multi-Photo",render_status:"Native Photo Route",output_status:"Ready for Review",review_status:"Review Sent",publish_status:"Not Ready",auto_publish_enabled:false,do_not_publish:false,tiktok_draft_status:"Waiting for Schedule"};
 for(const [reason,code,want,status] of [["capacity_or_circuit",429,"capacity_or_circuit",429],["broker_auth_denied",401,"broker_auth_denied",401],["untrusted diagnostic",1000,"unknown",null]]){
   const result=await runQualityFactoryHandoffCron({canaryRecordId:rec,read:async path=>path.startsWith("production_requests?")?[]:[row],
    repair:async()=>({status:"skipped",reason:"shared_admission_denied",admission_reason:reason,admission_http_status:code,private_data:"never expose"})});
   assert.equal(result.repair.admission_reason,want);
   assert.equal(result.repair.admission_http_status,status);
   assert.equal(result.repair.approval_actions,0);
   assert.equal(result.repair.schedule_actions,0);
   assert.equal(result.repair.publish_actions,0);
   assert.ok(!JSON.stringify(result).includes("never expose"));
 }
});


test("2853 scheduled scans include older escalated and all stalled photo-sequence production within bounded eight-request budget",async()=>{
  const contentId="11111111-1111-4111-8111-111111111111";
  const pr={airtable_record_id:"recR4EQcshFZ4fNL0",promoted_content_item_id:contentId,
    request_status:"Promoted",production_job:{step:"escalated"},output_plan:{items:[
      {platform:"Facebook",output_type:"Story"},
    ]}};
  const row={airtable_record_id:"recGIBxhrpFsFmOId",output_number:11399,content_item_id:contentId,
    content_profile_id:"22222222-2222-4222-8222-222222222222",platform:"Facebook",studio_output_type:"Story",
    output_status:"In Production",render_status:"Failed",publish_status:"Not Ready",review_status:null,
    scheduled_post_date:"2026-12-23T00:33:00Z",production_approved_at:"2026-11-26T05:38:49Z",
    auto_publish_enabled:false,do_not_publish:false};
  for(const [minute,order] of [[7,"asc"],[37,"asc"],[17,"desc"],[47,"desc"]]){
    const urls=[],logs=[];
    const receipt=await runQualityFactoryHandoffCron({minute,read:async path=>{
      urls.push(path);
      return path.startsWith("production_requests?")?[pr]:[row];
    },logger:value=>logs.push(value)});
    assert.equal(urls.length,2);
    assert.match(urls[0],/or=\(production_job->>step\.in\.\(blocked,failed,error,escalated\),and\(production_job->>step\.eq\.stamp,/);
    assert.match(urls[0],/production_job->>updated_at\.lt\./);
    assert.doesNotMatch(urls[0],/production_notes\.like\./);
    assert.match(urls[0],/production_job->>route\.eq\.uploaded%3Aphoto_sequence/);
    assert.match(urls[0],/&limit=8$/);
    assert.ok(urls[0].includes("order=updated_at."+order+",id.asc"));
    assert.equal(receipt.repair_required,1);
    assert.equal(receipt.finding_count,2);
    assert.equal(receipt.approval_actions,0);
    assert.equal(receipt.publish_actions,0);
    assert.deepEqual(logs,[receipt]);
  }
});


test("recovered Becky jobs have dedicated bounded QA ticks ordered by durable resolution, not request modification",async()=>{
  for(const [minute,order] of [[22,"asc"],[52,"desc"]]) {
    const calls=[];
    const receipt=await runQualityFactoryHandoffCron({minute,read:async path=>{calls.push(path);return [];}});
    assert.equal(calls.length,1);
    assert.ok(calls[0].includes("production_job->>step=eq.done"));
    assert.ok(calls[0].includes("production_job->heal->>resolved_at=not.is.null"));
    assert.ok(calls[0].includes("order=production_job->heal->>resolved_at."+order+",id.asc&limit=4"));
    assert.equal(receipt.approval_actions,0);
    assert.equal(receipt.publish_actions,0);
  }
});


test("completed automatic library handoff recoveries get exact bounded independent QA coverage",async()=>{
  for(const [minute,order] of [[12,"asc"],[42,"desc"]]){
    const calls=[],logs=[];
    const req={airtable_record_id:"recAAAAAAAAAAAAAA",request_status:"Promoted",promoted_content_item_id:"11111111-1111-4111-8111-111111111111",production_notes:"origin=autonomous cited_trend=library",production_job:{step:"done"},output_plan:{items:[{platform:"Instagram",output_type:"Reel"}]}};
    const receipt=await runQualityFactoryHandoffCron({minute,read:async path=>{calls.push(path);return path.startsWith("production_requests?")?[req]:[];},logger:value=>logs.push(value)});
    assert.equal(calls.length,2);
    assert.match(calls[0],/request_status=eq.Promoted/);
    assert.match(calls[0],/production_job->>step=eq.done/);
    assert.match(calls[0],/publish_status->>Studio_Approval_Recovery_Last_Attempt_At=not.is.null/);
    assert.match(calls[0],/publish_status->>Studio_Approval_Recovery_Error=is.null/);
    assert.match(calls[0],/production_notes=like.origin%3Dautonomous%20cited_trend%3Dlibrary\*/);
    assert.ok(calls[0].includes("order=publish_status->>Studio_Approval_Recovery_Last_Attempt_At."+order+",id.asc&limit=4"));
    assert.equal(receipt.scope,"completed_automatic_library_fanout_recoveries");
    assert.equal(receipt.fanout_recovery_checks.length,1);
    assert.equal(receipt.fanout_recovery_checks[0].request_id,req.airtable_record_id);
    assert.equal(receipt.fanout_recovery_checks[0].publishing_authorized,false);
    assert.equal(receipt.repair_required,1);
    assert.equal(receipt.publish_actions,0);
    assert.equal(receipt.approval_actions,0);
    assert.deepEqual(logs,[receipt]);
  }
});


test("guarded scheduler preserves all QA scope rotations and independently reads bounded R2 previews",async()=>{
  const {guardedQualityFactoryHandoffMinute,readQualityFactoryPreview}=await import("./quality-factory-handoff-cron.mjs");
  for(let minute=4;minute<60;minute+=5)assert.equal(guardedQualityFactoryHandoffMinute(minute),minute-2);
  for(const minute of [null,0,2,60,-1,4.5])assert.throws(()=>guardedQualityFactoryHandoffMinute(minute));
  for(const [minute,order] of [[14,"asc"],[44,"desc"]]){
    const paths=[];
    const receipt=await runQualityFactoryHandoffCron({minute:guardedQualityFactoryHandoffMinute(minute),read:async path=>{paths.push(path);return []}});
    assert.equal(paths.length,1);
    assert.ok(paths[0].includes("order=publish_status->>Studio_Approval_Recovery_Last_Attempt_At."+order+",id.asc&limit=4"));
    assert.equal(receipt.scope,"completed_automatic_library_fanout_recoveries");
  }
  const key="studio/previews/recAAAAAAAAAAAAAA/jobs/job-123.mp4";
  let gets=0;
  const buffer=new Uint8Array([1,2,3]).buffer;
  const media={head:async k=>{assert.equal(k,key);return {size:3,etag:"exact-etag"}},get:async(k,opts)=>{gets++;assert.equal(k,key);assert.deepEqual(opts,{onlyIf:{etagMatches:"exact-etag"}});return {size:3,body:true,arrayBuffer:async()=>buffer}}};
  assert.equal(await readQualityFactoryPreview(media,key,3),buffer);
  assert.equal(await readQualityFactoryPreview(media,"https://example.invalid/a.mp4",3),null);
  assert.equal(await readQualityFactoryPreview(media,key,33*1024*1024),null);
  assert.equal(await readQualityFactoryPreview(media,key,4),null);
  assert.equal(gets,1);
  const worker=await readFile(new URL("./worker.js",import.meta.url),"utf8");
  const start=worker.indexOf("// No exact-canary repair callback in this recovery phase.");
  const end=worker.indexOf("if (!fastQuality)",start);
  assert.ok(start>=0 && end>start);
  const guarded=worker.slice(start,end);
  assert.match(guarded,/minute: guardedQualityFactoryHandoffMinute\(collectorMinute\)/);
  assert.match(guarded,/readPreview: \(key,size\) => readQualityFactoryPreview\(env.STUDIO_MEDIA,key,size\)/);
  assert.doesNotMatch(guarded,/repair:|canaryRecordId:/);
  assert.match(guarded,/runQualityFactoryHandoffCron\(\{\s*activityBucket:env\.STUDIO_MEDIA/);
});

test("3094 claim QA uses authenticated exact preview bytes only when binding unavailable",async()=>{
  const {readClaimQualityPreview,readAuthenticatedQualityPreview}=await import("./quality-factory-handoff-cron.mjs");
  const key="studio/previews/recAAAAAAAAAAAAAA/jobs/job-123.mp4";
  const bytes=new Uint8Array([1,2,3]);
  const response=(data=bytes,headers={})=>new Response(data,{status:200,headers:{"Content-Type":"video/mp4","Content-Length":"3",...headers}});
  let calls=0,secrets=0;
  const fetcher=async(url,options)=>{
    calls++;
    const parsed=new URL(url);
    assert.equal(parsed.origin,"https://chicagoshining-r2-upload.joseph-t-logan.workers.dev");
    assert.equal(parsed.pathname,"/internal/render-preview");
    assert.equal(parsed.searchParams.get("key"),key);
    assert.equal(parsed.searchParams.get("size"),"3");
    assert.equal(options.method,"GET");
    assert.equal(options.redirect,"manual");
    assert.equal(options.headers["x-pipeline-secret"],"test-secret");
    return response();
  };
  const getSecret=async()=>{secrets++;return "test-secret"};
  const good={head:async()=>({size:3,etag:"a"}),get:async()=>({size:3,body:true,arrayBuffer:async()=>bytes.buffer})};
  assert.equal(await readClaimQualityPreview(good,key,3,{getSecret,fetcher}),bytes.buffer);
  assert.equal(calls,0);assert.equal(secrets,0);
  assert.deepEqual(new Uint8Array(await readClaimQualityPreview({head:async()=>null},key,3,{getSecret,fetcher})),bytes);
  assert.equal(calls,1);assert.equal(secrets,1);
  assert.equal(await readClaimQualityPreview(null,"https://other.invalid/file.mp4",3,{getSecret,fetcher}),null);
  assert.equal(await readClaimQualityPreview(null,key,33*1024*1024,{getSecret,fetcher}),null);
  assert.equal(calls,1);assert.equal(secrets,1);
  assert.equal(await readAuthenticatedQualityPreview(key,3,{secret:"",fetcher}),null);
  const streamed=data=>new Response(new ReadableStream({start(controller){controller.enqueue(data);controller.close();}}),{status:200,headers:{"Content-Type":"video/mp4"}});
  assert.deepEqual(new Uint8Array(await readAuthenticatedQualityPreview(key,3,{secret:"test-secret",fetcher:async()=>streamed(bytes)})),bytes);
  for(const data of [new Uint8Array([1,2]),new Uint8Array([1,2,3,4])])assert.equal(await readAuthenticatedQualityPreview(key,3,{secret:"test-secret",fetcher:async()=>streamed(data)}),null);
  for(const bad of [
    ()=>new Response(null,{status:403}),
    ()=>new Response(null,{status:302,headers:{Location:"https://untrusted.invalid/media"}}),
    ()=>response(bytes,{"Content-Type":"text/html"}),
    ()=>response(bytes,{"Content-Length":"4"}),
    ()=>response(new Uint8Array([1,2])),
    ()=>response(new Uint8Array([1,2,3,4])),
  ])assert.equal(await readAuthenticatedQualityPreview(key,3,{secret:"test-secret",fetcher:async()=>bad()}),null);
  const worker=await readFile(new URL("./worker.js",import.meta.url),"utf8");
  assert.match(worker,/readPreview:\(key,size\)=>readClaimQualityPreview/);
  assert.match(worker,/\["R2_UPLOAD_WORKER_SECRET"\],undefined,\{requireSupabase:true\}/);
});

 test("3094 QA uses actual render upload bucket before separate Studio state bucket and transport",async()=>{
  const {readClaimQualityPreview}=await import("./quality-factory-handoff-cron.mjs");
  const key="studio/previews/recAAAAAAAAAAAAAA/jobs/job-123.mp4",data=new Uint8Array([1,2,3]);
  let studioReads=0,secretReads=0,uploadReads=0;
  const upload={head:async k=>{assert.equal(k,key);return {size:3,etag:"exact"}},get:async(k,opts)=>{uploadReads++;assert.equal(k,key);assert.deepEqual(opts,{onlyIf:{etagMatches:"exact"}});return {size:3,body:true,arrayBuffer:async()=>data.buffer}}};
  const studio={head:async()=>{studioReads++;return null}};
  const opts={previewBucket:upload,getSecret:async()=>{secretReads++;throw Error("unnecessary HTTP secret")}};
  assert.equal(await readClaimQualityPreview(studio,key,3,opts),data.buffer);
  assert.equal(uploadReads,1);assert.equal(studioReads,0);assert.equal(secretReads,0);
  assert.equal(await readClaimQualityPreview(upload,key,3,{...opts,previewBucket:studio}),data.buffer);
  assert.equal(studioReads,1);assert.equal(secretReads,0);
  const worker=await readFile(new URL("./worker.js",import.meta.url),"utf8");
  assert.match(worker,/readCorrectiveBytes:\(media,key,size\)=>readClaimQualityPreview\(media,key,size,\{\s*previewBucket:env\.QA_RENDER_PREVIEWS/);
  assert.match(worker,/readPreview:\(key,size\)=>readClaimQualityPreview\(env\.STUDIO_MEDIA,key,size,\{\s*previewBucket:env\.QA_RENDER_PREVIEWS/);
 });


test("scheduled observation persists actual bounded scan, manual path doesn't emit autonomous telemetry",async()=>{
 const {readQualityFactoryActivity}=await import("./quality-factory-activity-5787.mjs");
 let value=null,etag=null,writes=0,reads=0;
 const activityBucket={async get(){return value===null?null:{etag,size:value.length,json:async()=>JSON.parse(value)}},
  async put(key,body,options){assert.deepEqual(options.onlyIf,etag?{etagMatches:etag}:{etagDoesNotMatch:"*"});value=body;etag="etag"+(++writes);return {etag}}};
 const read=async()=>{reads++;return []};
 await runQualityFactoryHandoffCron({read,minute:2});
 assert.equal(writes,0);assert.equal(reads,1);
 await runQualityFactoryHandoffCron({read,minute:2,activityBucket});
 assert.equal(writes,1);assert.equal(reads,2);
 const saved=(await readQualityFactoryActivity(activityBucket)).state;
 assert.equal(saved.lastAttempt.status,"checked");assert.equal(saved.lastScan.scanned,0);
 assert.equal(saved.governance.owner,"quality_agent");
 assert.equal(saved.governance.stages.length,12);
 assert.equal(saved.governance.agents.length,5);
 assert.equal(saved.governance.budget.supabaseReads,0);
 assert.ok(saved.governance.budget.r2Reads<=17);
 assert.equal(saved.governance.coverageComplete,false);
 assert.equal(saved.governance.savedFinish.status,"unverified");
 // The real failing read remains a failure, and cannot overwrite the earlier
 // successful scan with a synthetic fresh zero or trigger a second read.
 await new Promise(resolve=>setTimeout(resolve,5));
 await assert.rejects(runQualityFactoryHandoffCron({read:async()=>{reads++;throw Error("unavailable")},activityBucket,minute:2}));
 assert.equal(reads,3);assert.equal(writes,2);
 const unavailable=(await readQualityFactoryActivity(activityBucket)).state;
 assert.equal(unavailable.lastAttempt.status,"unavailable");assert.deepEqual(unavailable.lastScan,saved.lastScan);
 assert.equal(unavailable.governance.qualitySample.status,"unavailable");
 assert.ok(unavailable.governance.checkedAt>=saved.governance.checkedAt);
});


test("scheduled retained-case backlog replaces the same existing SQL slot and records exact review",async()=>{
 const {recordQualityFactoryActivity,readQualityFactoryActivity,QUALITY_ACTIVITY_KEY}=await import("./quality-factory-activity-5787.mjs");
 let body=null,etag=null,writes=0;
 const bucket={async get(key){return key===QUALITY_ACTIVITY_KEY&&body?{etag,size:body.length,json:async()=>JSON.parse(body)}:null},
  async put(key,v){assert.equal(key,QUALITY_ACTIVITY_KEY);body=v;etag="etag"+(++writes);return {etag}}};
 const id="recAAAAAAAAAAAAAA",contentId="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",at=Date.now()-10000;
 await recordQualityFactoryActivity(bucket,{startedAt:at,settledAt:at+2,receipt:{status:"checked"},report:{status:"ok",checked_at:new Date(at+1).toISOString(),scanned:1,reports:[{request_id:id,content_item_id:contentId,status:"repair_required",stage:"fanout"}],incomplete_count:1,verification_required_count:0,findings:[]}},at+2);
 const calls=[];await runQualityFactoryHandoffCron({minute:7,activityBucket:bucket,read:async path=>{calls.push(path);return []}});
 assert.equal(calls.length,1);assert.match(calls[0],/^production_requests\?airtable_record_id=in\.\(recAAAAAAAAAAAAAA\)/);
 assert.match(calls[0],/&limit=8$/);
 const state=(await readQualityFactoryActivity(bucket)).state;
 assert.equal(state.cases.length,1);assert.equal(state.cases[0].reinspectionStatus,"exact_identity_unverified");assert.equal(state.cases[0].reinspectionOwner,"quality_agent");
 await new Promise(resolve=>setTimeout(resolve,5));const ordinary=[];
 await runQualityFactoryHandoffCron({minute:7,activityBucket:bucket,read:async path=>{ordinary.push(path);return []}});
 assert.equal(ordinary.length,1);assert.match(ordinary[0],/request_status=in\.\(Promoted,Submitted\)/);assert.match(ordinary[0],/updated_at\.asc/);
});
